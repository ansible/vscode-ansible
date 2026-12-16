#!/usr/bin/env bash
# Preview only. Never forward model text, labels or verdicts to GitHub.
set -euo pipefail
python3 -I - <<'PY'
import json
import os
from pathlib import Path

def stop():
    raise SystemExit("Review unavailable. Check the validated result and target.")

root = Path(os.environ["FULLSEND_VALIDATED_ITERATION_DIR"])
path = root / "agent-result.json"
if not path.exists():
    path = root / "result.json"
if path.is_symlink() or not path.is_file() or path.stat().st_size > 1024 * 1024:
    stop()
try:
    result = json.loads(path.read_bytes())
except (ValueError, RecursionError):
    stop()
if not isinstance(result, dict) or result.get("repo") != "ansible/vscode-ansible":
    stop()
if result["repo"] != os.environ["REPO_FULL_NAME"]:
    stop()
number = result.get("pr_number")
if type(number) is not int or number < 1 or str(number) != os.environ["PR_NUMBER"]:
    stop()
if result.get("action") not in ("approve", "request-changes", "comment", "reject"):
    stop()
counts = dict.fromkeys(("critical", "high", "medium", "low", "info"), 0)
findings = result.get("findings", [])
if not isinstance(findings, list):
    stop()
for item in findings:
    severity = item.get("severity") if isinstance(item, dict) else None
    if not isinstance(severity, str) or severity not in counts:
        stop()
    counts[severity] += 1
print("AI-generated advisory preview. Human review required. No decision recorded.")
print("Reported findings by severity")
for severity, count in counts.items():
    print(f"{severity} {count}")
PY
