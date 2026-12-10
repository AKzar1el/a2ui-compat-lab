"""Offline regression tests using the real pinned TypeScript and Python SDKs."""

import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from scripts.python_parity import run, validate_ts_report


class PythonParityEvidenceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.path = Path(cls.temp.name) / "scan.json"
        root = Path(__file__).resolve().parent.parent
        subprocess.run(
            ["node", str(root / "src" / "cli.mjs"), "scan", "--strict", "--out", str(cls.path)],
            cwd=root, check=True, capture_output=True, timeout=30,
        )
        cls.valid = json.loads(cls.path.read_text(encoding="utf-8"))

    def run_report(self, report):
        path = Path(self.temp.name) / "candidate.json"
        path.write_text(json.dumps(report), encoding="utf-8")
        return run(path)

    def test_real_pinned_scan_matches(self):
        result = self.run_report(self.valid)
        self.assertTrue(result["baselineMatches"])
        self.assertEqual(result["cases"], 25)
        self.assertEqual(len(result["crossSdkDisagreements"]), 9)
        self.assertEqual(result["pythonCoreVersion"], "0.5.0")

    def test_local_fixture_baseline_and_manifest_reject_lossy_evidence(self):
        original_read = Path.read_text
        for name, old, new in (
            ("catalog-cases.json", '"type":"object"', '"type":"private-marker","type":"object"'),
            ("expected.json", '"cases": 25', '"cases": 99,"cases": 25'),
            ("package.json", '"ajv": "8.20.0"', '"ajv":"private-marker","ajv": "8.20.0"'),
            ("expected.json", '"cases": 25', '"cases":25,"extra":1e-400'),
            ("expected.json", '"cases": 25', '"cases":25,"extra":-0'),
            ("expected.json", '"cases": 25', '"cases":25,"extra":1e400'),
        ):
            with self.subTest(name=name, replacement=new):
                def read_candidate(path, *args, **kwargs):
                    contents = original_read(path, *args, **kwargs)
                    if path.name == name:
                        self.assertIn(old, contents)
                        return contents.replace(old, new, 1)
                    return contents

                with patch.object(Path, "read_text", read_candidate):
                    with self.assertRaisesRegex(ValueError, "Local .* JSON is invalid; input contents omitted"):
                        self.run_report(self.valid)

    def test_report_records_exact_source_scan_and_fixture_provenance(self):
        path = Path(self.temp.name) / "source-provenance.json"
        raw = json.dumps(self.valid).encode("utf-8")
        path.write_bytes(raw)
        first = run(path)
        self.assertEqual(first["sourceScanSha256"], hashlib.sha256(raw).hexdigest())
        self.assertEqual(first["webCoreVersion"], self.valid["implementations"]["webCore"])
        self.assertEqual(first["referenceImplementation"], self.valid["implementations"]["reference"])
        self.assertEqual({row["id"]: row["fixtureSha256"] for row in first["rows"]},
                         {row["id"]: row["fixtureSha256"] for row in self.valid["rows"]})
        reformatted = raw + b"\n"
        path.write_bytes(reformatted)
        second = run(path)
        self.assertEqual(second["sourceScanSha256"], hashlib.sha256(reformatted).hexdigest())
        self.assertNotEqual(first["sourceScanSha256"], second["sourceScanSha256"])
        self.assertEqual(first["rows"], second["rows"])
        self.assertTrue(second["baselineMatches"])

    def test_duplicate_unexpected_and_missing_fixture_ids_are_rejected(self):
        for kind in ("duplicate", "unexpected", "missing"):
            with self.subTest(kind=kind):
                candidate = copy.deepcopy(self.valid)
                control = next(row for row in candidate["rows"] if not row["divergent"])
                if kind == "duplicate":
                    candidate["rows"].append(copy.deepcopy(control))
                elif kind == "unexpected":
                    candidate["rows"].append(dict(control, id="unexpected-control"))
                else:
                    candidate["rows"].remove(control)
                candidate["fixtureCount"] = len(candidate["rows"])
                with self.assertRaisesRegex(ValueError, "fixture"):
                    self.run_report(candidate)

    def test_invalid_decisions_totals_and_sdk_provenance_are_rejected(self):
        for kind in ("decision", "divergent", "total", "ids", "version", "reportVersion"):
            with self.subTest(kind=kind):
                candidate = copy.deepcopy(self.valid)
                if kind == "decision":
                    candidate["rows"][0]["webCoreValid"] = int(candidate["rows"][0]["webCoreValid"])
                elif kind == "divergent":
                    candidate["rows"][0]["divergent"] = not candidate["rows"][0]["divergent"]
                elif kind == "total":
                    candidate["divergenceCount"] = 0
                elif kind == "ids":
                    candidate["divergenceIds"] = []
                elif kind == "version":
                    candidate["implementations"]["webCore"] = "0.0.0"
                else:
                    candidate["reportVersion"] = True
                with self.assertRaises(ValueError):
                    self.run_report(candidate)

    def test_wrong_installed_python_sdk_version_is_rejected(self):
        with patch("scripts.python_parity.version", create=True, return_value="0.0.0"):
            with self.assertRaisesRegex(ValueError, "Python A2UI Core version"):
                self.run_report(self.valid)

    def test_reference_validator_provenance_must_match_the_local_pin(self):
        reference = self.valid["implementations"]["reference"]
        for changed in ("unrelated validator", "Ajv 0.0.0 / " + reference.split(" / ", 1)[1],
                        reference.replace("format assertions off", "format assertions on"),
                        reference.replace("Ajv ", "Other ")):
            with self.subTest(reference=changed):
                candidate = copy.deepcopy(self.valid)
                candidate["implementations"]["reference"] = changed
                with self.assertRaisesRegex(ValueError, "reference implementation"):
                    self.run_report(candidate)

    def test_fixture_categories_must_match_the_local_baseline(self):
        for category in ("reported-upstream", "additional", "format-opt-in", "control"):
            with self.subTest(category=category):
                candidate = copy.deepcopy(self.valid)
                row = next(row for row in candidate["rows"] if row["category"] == category)
                row["category"] = "control" if category != "control" else "additional"
                with self.assertRaisesRegex(ValueError, "fixture category"):
                    self.run_report(candidate)
        candidate = copy.deepcopy(self.valid)
        del candidate["rows"][0]["category"]
        with self.assertRaisesRegex(ValueError, "fixture category"):
            self.run_report(candidate)

    def test_baseline_category_declarations_must_be_unambiguous(self):
        root = Path(__file__).resolve().parent.parent
        baseline = json.loads((root / "baselines" / "expected.json").read_text(encoding="utf-8"))
        cases = json.loads((root / "fixtures" / "catalog-cases.json").read_text(encoding="utf-8"))
        manifest = json.loads((root / "package.json").read_text(encoding="utf-8"))
        fingerprints = {row["id"]: row["fixtureSha256"] for row in self.valid["rows"]}
        field = "formatDependentExcluded"
        excluded = baseline[field][0]
        for invalid in (
            [excluded, *baseline[field]],
            [*baseline[field], baseline["knownUpstreamDisagreements"][0]],
            [*baseline[field], "unknown-fixture"],
            [*baseline[field], []],
            [*baseline[field], " " + excluded],
            excluded,
            None,
        ):
            with self.subTest(declaration=invalid):
                candidate = copy.deepcopy(baseline)
                candidate[field] = invalid
                with self.assertRaisesRegex(ValueError, "baseline fixture category"):
                    validate_ts_report(self.valid, cases, candidate, manifest["dependencies"]["ajv"], fingerprints)

    def test_fixture_fingerprints_must_match_the_local_inputs(self):
        for kind in ("missing", "malformed", "changed", "swapped"):
            with self.subTest(kind=kind):
                candidate = copy.deepcopy(self.valid)
                first, second = candidate["rows"][:2]
                if kind == "missing":
                    del first["fixtureSha256"]
                elif kind == "malformed":
                    first["fixtureSha256"] = "not-a-hash"
                elif kind == "changed":
                    first["fixtureSha256"] = "0" * 64
                else:
                    first["fixtureSha256"], second["fixtureSha256"] = (
                        second["fixtureSha256"], first["fixtureSha256"])
                with self.assertRaisesRegex(ValueError, "fixture fingerprint"):
                    self.run_report(candidate)

    def test_cli_rejects_unreadable_or_malformed_scan_without_leaking_input(self):
        root = Path(__file__).resolve().parent.parent
        private = Path(self.temp.name) / "PRIVATE_SCAN_PATH"
        private.mkdir()
        inputs = [
            (private / "missing.json", "Cannot read TypeScript scan report"),
            (private, "regular JSON file of 1 byte to 8 MiB"),
        ]
        for name, content, message in (
            ("empty", b"", "regular JSON file of 1 byte to 8 MiB"),
            ("large", b" " * (8 * 1024 * 1024 + 1), "regular JSON file of 1 byte to 8 MiB"),
            ("encoding", b"\xffPRIVATE_SCAN_CONTENT", "invalid UTF-8"),
            ("syntax", b'{"PRIVATE_SCAN_CONTENT":}', "JSON is invalid"),
            ("nested", b"[" * 2000, "JSON is invalid"),
            ("non-json-number", b'{"PRIVATE_SCAN_CONTENT":NaN}', "JSON is invalid"),
        ):
            path = private / (name + ".json")
            path.write_bytes(content)
            inputs.append((path, message))
        for path, message in inputs:
            with self.subTest(case=path.name):
                result = subprocess.run(
                    [sys.executable, str(root / "scripts" / "python_parity.py"), "--ts", str(path)],
                    cwd=root, capture_output=True, text=True, timeout=30,
                )
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertEqual(result.stdout, "")
                self.assertIn(message, result.stderr)
                self.assertNotIn("PRIVATE_SCAN_", result.stderr)
                self.assertNotIn("Traceback", result.stderr)

    def test_scan_at_byte_limit_is_accepted(self):
        path = Path(self.temp.name) / "exact-limit.json"
        raw = json.dumps(self.valid).encode("utf-8")
        path.write_bytes(raw + b" " * (8 * 1024 * 1024 - len(raw)))
        self.assertTrue(run(path)["baselineMatches"])

    def test_cli_rejects_duplicate_json_members_even_when_last_value_is_valid(self):
        root = Path(__file__).resolve().parent.parent
        raw = json.dumps(self.valid)
        path = Path(self.temp.name) / "PRIVATE_SCAN_DUPLICATES.json"
        for label, candidate in (
            ("root", '{"reportVersion": 0, ' + raw[1:]),
            ("nested", raw.replace('"webCore":', '"webCore": "PRIVATE_SCAN_VALUE", "webCore":', 1)),
            ("escaped", raw.replace('"webCore":', r'"web\u0043ore": "PRIVATE_SCAN_VALUE", "webCore":', 1)),
            ("identical", '{"reportVersion": 1, ' + raw[1:]),
        ):
            with self.subTest(case=label):
                self.assertNotEqual(candidate, raw)
                output = Path(self.temp.name) / f"duplicate-output-{label}.json"
                path.write_text(candidate, encoding="utf-8")
                result = subprocess.run(
                    [sys.executable, str(root / "scripts" / "python_parity.py"),
                     "--ts", str(path), "--out", str(output)],
                    cwd=root, capture_output=True, text=True, timeout=30,
                )
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertEqual(result.stdout, "")
                self.assertIn("JSON is invalid", result.stderr)
                self.assertNotIn("PRIVATE_SCAN_", result.stderr)
                self.assertFalse(output.exists())

    def test_cli_rejects_lossy_numbers_and_deep_scan_evidence(self):
        root = Path(__file__).resolve().parent.parent
        raw = json.dumps(self.valid)
        path = Path(self.temp.name) / "PRIVATE_SCAN_NUMBERS.json"
        for label, token in (
            ("overflow", "1e309"),
            ("integer-overflow", "9" * 309),
            ("underflow", "1e-400"),
            ("negative-underflow", "-1e-400"),
            ("negative-zero", "-0"),
            ("negative-float-zero", "-0.0e2"),
            ("depth", "[" * 256 + "0" + "]" * 256),
        ):
            with self.subTest(case=label):
                path.write_text('{"PRIVATE_SCAN_VALUE": ' + token + ', ' + raw[1:], encoding="utf-8")
                output = Path(self.temp.name) / f"lossy-output-{label}.json"
                result = subprocess.run(
                    [sys.executable, str(root / "scripts" / "python_parity.py"),
                     "--ts", str(path), "--out", str(output)],
                    cwd=root, capture_output=True, text=True, timeout=30,
                )
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertEqual(result.stdout, "")
                self.assertIn("JSON is invalid", result.stderr)
                self.assertNotIn("PRIVATE_SCAN_", result.stderr)
                self.assertFalse(output.exists())

    def test_scan_accepts_finite_numbers_and_depth_boundary(self):
        raw = json.dumps(self.valid)
        path = Path(self.temp.name) / "finite-scan.json"
        extra = ('{"extra": [0, 0e-400, 5e-324, -5e-324, 1e308, "-0 { [ 1e309", '
                 + "[" * 254 + "0" + "]" * 254 + '], ')
        path.write_text(extra + raw[1:], encoding="utf-8")
        self.assertTrue(run(path)["baselineMatches"])

    def test_cli_output_never_overwrites_or_leaks_paths(self):
        root = Path(__file__).resolve().parent.parent
        private = Path(self.temp.name) / "PRIVATE_OUTPUT_PATH"
        private.mkdir()
        scan = private / "scan.json"
        scan.write_bytes(self.path.read_bytes())
        prior = private / "prior.json"
        prior.write_bytes(b"previous evidence")
        for output, message in (
            (scan, "already exists"),
            (prior, "already exists"),
            (private, "report"),
            (prior / "child.json", "Cannot prepare parity report directory"),
        ):
            with self.subTest(output=output.name):
                scan.write_bytes(self.path.read_bytes())
                prior.write_bytes(b"previous evidence")
                result = subprocess.run(
                    [sys.executable, str(root / "scripts" / "python_parity.py"),
                     "--ts", str(scan), "--out", str(output)],
                    cwd=root, capture_output=True, text=True, timeout=30,
                )
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertEqual(result.stdout, "")
                self.assertIn(message, result.stderr)
                self.assertNotIn("PRIVATE_OUTPUT_PATH", result.stderr)
                self.assertNotIn("Traceback", result.stderr)
                self.assertEqual(scan.read_bytes(), self.path.read_bytes())
                self.assertEqual(prior.read_bytes(), b"previous evidence")

    def test_cli_creates_new_output_with_full_report(self):
        root = Path(__file__).resolve().parent.parent
        output = Path(self.temp.name) / "new-output" / "parity.json"
        result = subprocess.run(
            [sys.executable, str(root / "scripts" / "python_parity.py"),
             "--ts", str(self.path), "--out", str(output)],
            cwd=root, capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(output.read_text(encoding="utf-8"))
        self.assertTrue(report["baselineMatches"])
        self.assertEqual(len(report["rows"]), 25)
        self.assertEqual(json.loads(result.stdout),
                         {key: value for key, value in report.items() if key != "rows"})


if __name__ == "__main__":
    unittest.main()
