"""Gate Fullsend commands on the repository's reported monthly USD spend.

Count runs by creation month (UTC). In-flight usage and rounded status comments
make this an estimate. A single run can take the total above the configured limit.
"""

from __future__ import annotations

import json
import os
import re
import subprocess  # noqa: S404
import sys
from collections import defaultdict
from decimal import Decimal
from typing import Any

Record = dict[str, Any]
BOTS = {"fullsend-ai-coder": 278716306, "fullsend-ai-review": 278716355}
STATUS = re.compile(
    r"<!-- fullsend:agent-status:(\d+) -->\s*<!-- fullsend:status:terminal -->",
)
COST = re.compile(r"Cost: \$([0-9]+\.[0-9]{2})\s*$")


def pages(path: str) -> list[Any]:
    """Read paginated repository data with the runner's read-only token.

    Returns:
        One decoded response per page.
    """
    endpoint = f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}"
    output = subprocess.check_output(  # noqa: S603
        ["gh", "api", "--paginate", "--slurp", endpoint],  # noqa: S607
        timeout=90,
    )
    return json.loads(output)  # type: ignore[no-any-return]


def reported_costs(comments: list[Record]) -> dict[int, list[Decimal]]:
    """Accept only terminal reports from the installed Fullsend apps.

    Returns:
        Costs grouped by workflow run ID.
    """
    costs: dict[int, list[Decimal]] = defaultdict(list)
    for comment in comments:
        app = (comment.get("performed_via_github_app") or {}).get("slug")
        user = comment["user"]
        if user["type"] != "Bot" or app not in BOTS or user["id"] != BOTS[app]:
            continue
        marker = STATUS.match(comment["body"])
        cost = COST.search(comment["body"])
        if marker and cost:
            costs[int(marker[1])].append(Decimal(cost[1]))
    return costs


def agent_started(run_id: int) -> bool:
    """Distinguish pre-dispatch stops from missing agent reports.

    Returns:
        Whether an agent job received a runner or started steps.
    """
    jobs = pages(f"actions/runs/{run_id}/jobs?per_page=100")
    return any(
        job["name"] in {"dispatch / Code", "dispatch / Review"}
        and (job["runner_id"] or job["steps"])
        for page in jobs
        for job in page["jobs"]
    )


def total(runs: list[Record], comments: list[Record], current: int) -> Decimal:
    """Sum terminal costs, stopping on ambiguous usage.

    Returns:
        Total reported cost in US dollars.
    """
    costs = reported_costs(comments)
    spent = Decimal(0)
    for run in runs:
        key = run["id"]
        if key == current or run["conclusion"] == "skipped":
            continue
        if run["status"] in {"queued", "pending", "waiting", "requested"}:
            continue
        amounts = costs.get(key, [])
        if run["run_attempt"] != 1 or run["status"] != "completed":
            sys.exit(f"Hold Fullsend until run {key} is reconciled.")
        if not amounts and not agent_started(key):
            continue
        if len(amounts) != 1:
            sys.exit(f"Missing or duplicate cost for Fullsend run {key}.")
        spent += amounts[0]
    return spent


def check_limit(spent: Decimal, amount: str) -> None:
    """Block new commands without publishing usage or the configured limit."""
    if not re.fullmatch(r"[0-9]{1,8}(?:\.[0-9]{1,2})?", amount):
        sys.exit("Invalid FULLSEND_MONTHLY_BUDGET_USD.")
    if spent >= Decimal(amount):
        sys.exit("Fullsend dispatch paused. Contact a maintainer.")


def main() -> None:
    """Read costs for this workflow's UTC creation month."""
    current = int(os.environ["GITHUB_RUN_ID"])
    run = pages(f"actions/runs/{current}")[0]
    start = run["created_at"][:7] + "-01"
    history = pages(
        f"actions/workflows/fullsend.yaml/runs?created=>={start}&per_page=100",
    )
    runs = [item for page in history for item in page["workflow_runs"]]
    if (
        len(runs) >= 1000
        or len(runs) != history[0]["total_count"]
        or current not in {item["id"] for item in runs}
        or len({item["id"] for item in runs}) != history[0]["total_count"]
    ):
        sys.exit("Fullsend run history is incomplete.")
    comments = [
        item
        for page in pages(f"issues/comments?since={start}T00:00:00Z&per_page=100")
        for item in page
    ]
    check_limit(
        total(runs, comments, current), os.environ["FULLSEND_MONTHLY_BUDGET_USD"]
    )


if __name__ == "__main__":
    main()
