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
from datetime import datetime, timedelta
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


def agent_count(run_id: int) -> int:
    """Count agent jobs across attempts, including superseded attempts.

    Returns:
        Number of agent jobs that received a runner or started steps.
    """
    jobs = pages(f"actions/runs/{run_id}/jobs?filter=all&per_page=100")
    return sum(
        1
        for page in jobs
        for job in page["jobs"]
        if job["name"] in {"dispatch / Code", "dispatch / Review"}
        and (job["runner_id"] or job["steps"])
    )


def reconciled_cost(key: int) -> Decimal:
    """Recover a missing cost only from a maintainer-verified charge.

    Returns:
        A positive USD amount for this run ID. Never print the secret.
    """
    raw = os.environ.get("FULLSEND_RECONCILED_COSTS") or "{}"
    try:
        charges = json.loads(raw)
    except ValueError:
        sys.exit("Invalid reconciliation settings.")
    value = charges.get(str(key)) if isinstance(charges, dict) else None
    if (
        not isinstance(value, str)
        or not re.fullmatch(r"[0-9]{1,8}(?:\.[0-9]{1,2})?", value)
        or Decimal(value) <= 0
    ):
        sys.exit(
            f"Verify the missing charge for run {key} in FULLSEND_RECONCILED_COSTS."
        )
    return Decimal(value)


def run_cost(run: Record, amounts: list[Decimal], current: int) -> Decimal:
    """Reconcile one run ID before allowing another dispatch.

    Returns:
        Verified spend for this run, including any prior attempts.
    """
    key = run["id"]
    retry = run["run_attempt"] > 1
    waiting = run["status"] in {"queued", "pending", "waiting", "requested"}
    if key == current:
        if amounts or (retry and agent_count(key)):
            sys.exit("Cannot retry after an agent has started.")
        return Decimal(0)
    if (
        not retry
        and not amounts
        and (
            waiting
            or run["conclusion"] == "skipped"
            or run.get("display_title") == "Fullsend non-command"
        )
    ):
        return Decimal(0)
    if not waiting and run["status"] != "completed":
        sys.exit(f"Hold Fullsend until run {key} is reconciled.")

    # Reports identify the run, not the attempt. Multiple executions may
    # have overwritten one another's report, so never guess their total.
    if retry or not amounts:
        count = agent_count(key)
        if count == 1 and not amounts:
            return reconciled_cost(key)
        if count != len(amounts):
            sys.exit(f"Unverified agent usage for Fullsend run {key}.")
    if len(amounts) > 1:
        sys.exit(f"Duplicate costs for Fullsend run {key}.")
    return amounts[0] if amounts else Decimal(0)


def total(runs: list[Record], comments: list[Record], current: int) -> Decimal:
    """Sum terminal costs, stopping on ambiguous usage.

    Returns:
        Total reported cost in US dollars.
    """
    costs = reported_costs(comments)
    return sum(
        (run_cost(run, costs.get(run["id"], []), current) for run in runs), Decimal(0)
    )


def check_limit(spent: Decimal, amount: str) -> None:
    """Block new commands without publishing usage or the configured limit."""
    if not re.fullmatch(r"[0-9]{1,8}(?:\.[0-9]{1,2})?", amount):
        sys.exit("Invalid FULLSEND_MONTHLY_BUDGET_USD.")
    if spent >= Decimal(amount):
        sys.exit("Fullsend dispatch paused. Contact a maintainer.")


def run_history(first: datetime, last: datetime) -> list[Record]:
    """Split inclusive UTC windows before accepting a capped GitHub result.

    Returns:
        All distinct runs in the window, or stop on an incomplete response.
    """
    window = f"{first:%Y-%m-%dT%H:%M:%SZ}..{last:%Y-%m-%dT%H:%M:%SZ}"
    history = pages(
        f"actions/workflows/fullsend.yaml/runs?created={window}&per_page=100"
    )
    runs = [item for page in history for item in page["workflow_runs"]]
    expected = history[0]["total_count"]
    if max(expected, len(runs)) >= 1000:
        if first >= last:
            sys.exit("Fullsend history exceeds the search limit in one second.")
        middle = first + timedelta(seconds=int((last - first).total_seconds()) // 2)
        runs = run_history(first, middle) + run_history(
            middle + timedelta(seconds=1), last
        )
        if len(runs) < expected:
            sys.exit("Fullsend run history is incomplete.")
    elif len(runs) != expected:
        sys.exit("Fullsend run history is incomplete.")
    if len({item["id"] for item in runs}) != len(runs):
        sys.exit("Duplicate runs in Fullsend history.")
    return runs


def main() -> None:
    """Read costs for this workflow's UTC creation month."""
    current = int(os.environ["GITHUB_RUN_ID"])
    run = pages(f"actions/runs/{current}")[0]
    first = datetime.fromisoformat(run["created_at"]).replace(
        day=1, hour=0, minute=0, second=0, microsecond=0
    )
    next_month = (first + timedelta(days=32)).replace(day=1)
    runs = run_history(first, next_month - timedelta(seconds=1))
    if current not in {item["id"] for item in runs}:
        sys.exit("Fullsend run history is incomplete.")
    start = first.date()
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
