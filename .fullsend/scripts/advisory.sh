#!/usr/bin/env bash
# Publish only a comment tied to the current commit. Omit model prose.
set -euo pipefail
python3 -I - <<'PY'
import json
import os
import re
import subprocess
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
sha = result.get("head_sha")
if not isinstance(sha, str) or not re.fullmatch("[0-9a-f]{40}", sha):
    stop()
findings = result.get("findings", [])
if not isinstance(findings, list) or not os.environ.get("REVIEW_TOKEN"):
    stop()

def api(suffix="", payload=None):
    args = ["gh", "api", f"repos/ansible/vscode-ansible/pulls/{number}{suffix}"]
    if payload:
        args.extend(["--method", "POST", "--input", "-", "--silent"])
    response = subprocess.run(
        args, input=json.dumps(payload) if payload else None,
        env={"PATH": os.environ["PATH"], "GH_TOKEN": os.environ["REVIEW_TOKEN"]},
        capture_output=True, text=True, timeout=30,
    )
    if response.returncode:
        stop()
    if not payload:
        return json.loads(response.stdout)

# Use only paths confirmed by GitHub and categories from the pinned schema.
files = {entry["filename"] for entry in api("/files?per_page=100")} if findings else set()
lines = [f"**Fullsend advisory** for `{sha}`", "", "Human review required.", ""]
if not findings:
    lines.append("No findings reported.")
for item in findings[:20]:
    if not isinstance(item, dict):
        stop()
    severity = item.get("severity")
    category = item.get("category")
    if severity not in ("critical", "high", "medium", "low", "info"):
        stop()
    if not isinstance(category, str) or not re.fullmatch("[a-z-]{1,64}", category):
        stop()
    name = item.get("file")
    location = ""
    if isinstance(name, str) and name in files and re.fullmatch(r"[a-zA-Z0-9_./-]{1,240}", name):
        line = item.get("line")
        offset = f":{line}" if type(line) is int and 0 < line < 1000000 else ""
        location = f" in `{name}{offset}`"
    lines.append(f"- **{severity}** — {category.replace('-', ' ')}{location}")
if len(findings) > 20:
    lines.append(f"Showing 20 of {len(findings)} findings.")

pr = api()
if (pr["state"] != "open" or pr["base"]["ref"] != "main"
        or (pr["head"]["repo"] or {}).get("id") != 325286676
        or pr["head"]["sha"] != sha):
    stop()
api("/reviews", {"event": "COMMENT", "commit_id": sha, "body": "\n".join(lines)})
PY
