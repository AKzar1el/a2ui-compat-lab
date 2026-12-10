"""Compare actual published Python A2UI Core decisions with TypeScript results.

Requires a2ui-core==0.5.0. This does not mock or reimplement either SDK.
"""
from __future__ import annotations

import argparse
import hashlib
from importlib.metadata import version
import json
import math
import os
from pathlib import Path
import stat
import subprocess
import sys

from a2ui.core import Catalog
from a2ui.core.validation import SchemaValidator


class ParityEvidenceError(ValueError):
    """The supplied scan cannot support a cross-SDK parity conclusion."""


MAX_SCAN_BYTES = 8 * 1024 * 1024
MAX_JSON_DEPTH = 256
SCAN_SIZE_ERROR = "TypeScript scan report must be a regular JSON file of 1 byte to 8 MiB"


def reject_non_json_constant(_value: str) -> None:
    # Python's default decoder permits NaN and Infinity, unlike JSON.parse.
    raise ValueError("Non-JSON numeric constant")


def parse_scan_float(token: str) -> float:
    # Match the saved-scan JavaScript evidence guard without losing Python's int type.
    number = float(token)
    if not math.isfinite(number):
        raise ValueError("Non-finite JSON number")
    if number == 0:
        mantissa = token.lower().split("e", 1)[0]
        if token.startswith("-") or any(digit in "123456789" for digit in mantissa):
            raise ValueError("Lossy JSON zero")
    return number


def parse_scan_int(token: str) -> int:
    parse_scan_float(token)
    return int(token)


def check_json_depth(report: object) -> None:
    stack = [(report, 1)]
    while stack:
        value, depth = stack.pop()
        if isinstance(value, (dict, list)):
            if depth > MAX_JSON_DEPTH:
                raise ValueError("Excessive JSON nesting")
            children = value.values() if isinstance(value, dict) else value
            stack.extend((child, depth + 1) for child in children if isinstance(child, (dict, list)))


def unique_json_object(pairs: list[tuple[str, object]]) -> dict:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON object member")
        result[key] = value
    return result


def parse_evidence_json(contents: str, label: str) -> object:
    try:
        data = json.loads(contents, parse_constant=reject_non_json_constant,
                          parse_float=parse_scan_float, parse_int=parse_scan_int,
                          object_pairs_hook=unique_json_object)
        check_json_depth(data)
        return data
    except (ValueError, RecursionError):
        raise ParityEvidenceError(label + " JSON is invalid; input contents omitted") from None


def read_local_evidence(path: Path, label: str) -> tuple[object, str]:
    try:
        contents = path.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        raise ParityEvidenceError(label + " JSON is invalid; input contents omitted") from None
    return parse_evidence_json(contents, label), contents


def read_scan_report(path: Path) -> tuple[dict, str]:
    # Match the saved-scan comparison limit and never expose private paths or JSON in CLI errors.
    try:
        info = path.stat()
        if not stat.S_ISREG(info.st_mode) or not 1 <= info.st_size <= MAX_SCAN_BYTES:
            raise ParityEvidenceError(SCAN_SIZE_ERROR)
        flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NONBLOCK", 0)
        fd = os.open(path, flags)
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or not 1 <= info.st_size <= MAX_SCAN_BYTES:
                raise ParityEvidenceError(SCAN_SIZE_ERROR)
            with os.fdopen(fd, "rb", closefd=False) as stream:
                data = stream.read(MAX_SCAN_BYTES + 1)
        finally:
            os.close(fd)
        if not 1 <= len(data) <= MAX_SCAN_BYTES:
            raise ParityEvidenceError(SCAN_SIZE_ERROR)
    except OSError:
        raise ParityEvidenceError("Cannot read TypeScript scan report; path omitted") from None
    try:
        contents = data.decode("utf-8")
    except UnicodeDecodeError:
        raise ParityEvidenceError("TypeScript scan JSON contains invalid UTF-8; input contents omitted") from None
    report = parse_evidence_json(contents, "TypeScript scan")
    # Hash the same bounded bytes that were parsed, not a second file read.
    return report, hashlib.sha256(data).hexdigest()


def write_parity_report(path: Path, report: dict) -> None:
    contents = json.dumps(report, indent=2) + "\n"
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
    except OSError:
        raise ParityEvidenceError("Cannot prepare parity report directory; path omitted") from None
    try:
        # Exclusive creation also rejects aliases to existing evidence, including the input scan.
        with path.open("x", encoding="utf-8") as stream:
            stream.write(contents)
    except FileExistsError:
        raise ParityEvidenceError("Parity report already exists; choose a new --out path") from None
    except OSError:
        raise ParityEvidenceError("Cannot write parity report; path omitted") from None


def local_fixture_fingerprints(base: Path, fixture_text: str) -> dict:
    # Use the same Node serializer as the scan, including JS number and key ordering.
    try:
        result = subprocess.run(
            ["node", str(base / "scripts" / "fixture_fingerprints.mjs")],
            input=fixture_text, encoding="utf-8", capture_output=True,
            check=True, timeout=30,
        )
        fingerprints = json.loads(result.stdout)
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        raise ParityEvidenceError("Unable to compute local fixture fingerprints with Node") from exc
    if not isinstance(fingerprints, dict):
        raise ParityEvidenceError("Invalid local fixture fingerprint evidence")
    return fingerprints


def validate_ts_report(ts: dict, cases: list, baseline: dict, ajv_version: str,
                       fingerprints: dict) -> dict:
    if not isinstance(ts, dict) or type(ts.get("reportVersion")) is not int or ts["reportVersion"] != 1:
        raise ParityEvidenceError("Expected a version-1 TypeScript scan report")
    implementations = ts.get("implementations")
    if (not isinstance(implementations, dict)
            or implementations.get("webCore") != baseline["webCoreVersion"]):
        raise ParityEvidenceError("TypeScript scan has invalid implementation provenance")
    expected_reference = f"Ajv {ajv_version} / JSON Schema Draft 2020-12, format assertions off"
    if implementations.get("reference") != expected_reference:
        raise ParityEvidenceError("TypeScript scan reference implementation does not match the local pin")
    rows = ts.get("rows")
    if not isinstance(rows, list) or type(ts.get("fixtureCount")) is not int or ts["fixtureCount"] != len(rows):
        raise ParityEvidenceError("TypeScript scan has inconsistent fixture totals")
    by_id = {}
    for row in rows:
        if (not isinstance(row, dict) or not isinstance(row.get("id"), str)
                or not row["id"] or row["id"] in by_id):
            raise ParityEvidenceError("TypeScript scan contains a malformed or duplicate fixture")
        if (any(type(row.get(field)) is not bool for field in ("referenceValid", "webCoreValid", "divergent"))
                or row["divergent"] != (row["referenceValid"] != row["webCoreValid"])):
            raise ParityEvidenceError("TypeScript scan contains contradictory or non-boolean fixture decisions")
        by_id[row["id"]] = row
    expected_ids = {case[0] for case in cases}
    if len(expected_ids) != len(cases) or by_id.keys() != expected_ids:
        raise ParityEvidenceError("TypeScript scan fixture IDs do not match the local suite")
    if (fingerprints.keys() != expected_ids
            or any(row.get("fixtureSha256") != fingerprints[id_] for id_, row in by_id.items())):
        raise ParityEvidenceError("TypeScript scan fixture fingerprint does not match the local inputs")
    # Match the strict TypeScript scan: categories must be disjoint and canonical.
    categories = {}
    for key, category in (("knownUpstreamDisagreements", "reported-upstream"),
                          ("additionalDisagreements", "additional"),
                          ("formatDependentExcluded", "format-opt-in")):
        declared = baseline.get(key)
        if not isinstance(declared, list):
            raise ParityEvidenceError("Invalid baseline fixture category: " + key)
        for id_ in declared:
            if (not isinstance(id_, str) or not id_ or id_ != id_.strip()
                    or id_ not in expected_ids or id_ in categories):
                raise ParityEvidenceError("Invalid baseline fixture category: " + key)
            categories[id_] = category
    if any(row.get("category") != categories.get(id_, "control") for id_, row in by_id.items()):
        raise ParityEvidenceError("TypeScript scan fixture category does not match the local baseline")
    observed = sorted(row["id"] for row in rows if row["divergent"])
    ids = ts.get("divergenceIds")
    if (type(ts.get("divergenceCount")) is not int or ts["divergenceCount"] != len(observed)
            or not isinstance(ids, list) or any(not isinstance(id_, str) for id_ in ids)
            or sorted(ids) != observed):
        raise ParityEvidenceError("TypeScript scan has inconsistent discrepancy totals")
    return by_id


def run(ts_report_path: Path) -> dict:
    base = Path(__file__).resolve().parent.parent
    cases, fixture_text = read_local_evidence(base / "fixtures" / "catalog-cases.json", "Local fixture")
    baseline, _ = read_local_evidence(base / "baselines" / "expected.json", "Local baseline")
    manifest, _ = read_local_evidence(base / "package.json", "Local manifest")
    python_version = version("a2ui-core")
    if python_version != baseline["pythonCoreVersion"]:
        raise ParityEvidenceError("Installed Python A2UI Core version does not match the baseline")
    ts, source_sha256 = read_scan_report(ts_report_path)
    fingerprints = local_fixture_fingerprints(base, fixture_text)
    ts_by_id = validate_ts_report(ts, cases, baseline, manifest["dependencies"]["ajv"], fingerprints)
    results = []
    for id_, schema, value in cases:
        cat = Catalog.from_json({
            "catalogId": "https://example.com/a2ui-compat-lab-catalog",
            "protocolVersion": "1.0",
            "components": {},
            "functions": [{"name": "check", "parameters": schema, "returnType": "string"}],
        })
        api = cat.functions["check"]
        python_valid = SchemaValidator(api.schema["parameters"]).is_valid(value)
        row = ts_by_id[id_]
        results.append({
            "id": id_,
            "fixtureSha256": row["fixtureSha256"],
            "pythonCoreValid": python_valid,
            "webCoreValid": row["webCoreValid"],
            "referenceValid": row["referenceValid"],
            "pythonMatchesReference": python_valid == row["referenceValid"],
            "pythonDiffersFromWebCore": python_valid != row["webCoreValid"],
        })
    diff_ids = sorted(row["id"] for row in results if row["pythonDiffersFromWebCore"])
    ref_mismatches = [row["id"] for row in results if not row["pythonMatchesReference"]]
    expected = sorted(baseline["knownUpstreamDisagreements"] + baseline["additionalDisagreements"])
    ok = len(results) == baseline["cases"] and diff_ids == expected and not ref_mismatches
    return {
        "reportVersion": 1,
        "sourceScanSha256": source_sha256,
        "pythonCoreVersion": python_version,
        "webCoreVersion": ts["implementations"]["webCore"],
        "referenceImplementation": ts["implementations"]["reference"],
        "cases": len(results),
        "crossSdkDisagreements": diff_ids,
        "pythonReferenceMismatches": ref_mismatches,
        "baselineMatches": ok,
        "rows": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ts", required=True, type=Path, help="JSON report from node src/cli.mjs scan --out FILE")
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()
    try:
        report = run(args.ts)
        if args.out:
            write_parity_report(args.out, report)
    except ParityEvidenceError as exc:
        parser.error(str(exc))
    print(json.dumps({key: value for key, value in report.items() if key != "rows"}, indent=2))
    return 0 if report["baselineMatches"] else 1


if __name__ == "__main__":
    sys.exit(main())
