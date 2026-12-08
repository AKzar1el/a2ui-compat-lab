"""Offline regression tests using the real pinned TypeScript and Python SDKs."""

import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from scripts.python_parity import run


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


if __name__ == "__main__":
    unittest.main()
