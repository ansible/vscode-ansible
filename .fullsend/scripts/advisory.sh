#!/usr/bin/env bash
# Publish a commit-specific review. Only clean, low-risk changes can be approved.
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

# Render model text as fenced code blocks. Stop on signs of private material.
def explanation(text, limit):
    if not isinstance(text, str) or not text.strip():
        stop()
    if re.search(
        r"(?i)atlassian\.net|\bjira\b|\b(?-i:[A-Z]{2,12})-[0-9]{3,}\b|"
        r"\.(?:internal|corp)\b|/(?:Users|home)/|-----BEGIN [^-]*PRIVATE KEY|"
        r"\b(?:authorization|password|secret|token|api[_-]?key)\s*[:=]|"
        # cspell:ignore pousr AKIA
        r"\bBearer\s+|\b(?:gh[pousr]_|github_pat_|AIza|AKIA|ya29\.)[\w.-]+|"
        r"[A-Za-z0-9_+/=-]{48,}", text,
    ):
        stop()
    value = text.strip().replace("@", "＠")
    if len(value) > limit:
        value = value[:limit] + "…"
    fence = "~" * max(3, 1 + max(map(len, re.findall(r"~+", value)), default=0))
    return f"{fence}\n{value}\n{fence}"

changes = api("/files?per_page=100")
files = {entry["filename"] for entry in changes}
lines = [f"**Fullsend AI review** for `{sha}`", "", explanation(result.get("body"), 2400), ""]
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
    lines.extend(["", explanation(item.get("description"), 1000), ""])
    if item.get("remediation"):
        lines.extend(["Suggested fix", "", explanation(item["remediation"], 600), ""])
if len(findings) > 20:
    lines.append(f"Showing 20 of {len(findings)} findings.")

pr = api()
base_repo = pr["base"]["repo"]
head_id = (pr["head"]["repo"] or {}).get("id")
if (pr["state"] != "open" or pr["base"]["ref"] != "main"
        or base_repo["full_name"] != result["repo"] or not head_id
        or pr["head"]["sha"] != sha):
    stop()
risk = result.get("risk_assessment") or {}
protected = (".github/", ".fullsend/", ".pre-commit", "AGENTS.md", "CODEOWNERS")
may_approve = (
    head_id == base_repo["id"] and result["action"] == "approve" and not findings
    and not result.get("risk_gated") and not result.get("dispositions")
    and risk.get("level") == "low" and risk.get("score") == 1 and "degraded" not in risk
    and pr.get("draft") is False and 0 < len(files) == pr.get("changed_files")
    and not any(entry.get(key, "").startswith(protected)
                for entry in changes for key in ("filename", "previous_filename"))
)
event = "APPROVE" if may_approve else "COMMENT"
lines.append("A human code owner must still review this change.")
api("/reviews", {"event": event, "commit_id": sha, "body": "\n".join(lines)})
PY
