"""Exercise the Fullsend budget gate without calling GitHub."""

from __future__ import annotations

import os
import unittest
from decimal import Decimal
from unittest.mock import patch

import check_fullsend_budget as budget

RUN: budget.Record = {
    "id": 42,
    "status": "completed",
    "conclusion": "success",
    "run_attempt": 1,
}
COMMENT: budget.Record = {
    "performed_via_github_app": {"slug": "fullsend-ai-coder"},
    "user": {"type": "Bot", "id": 278716306},
    "body": "<!-- fullsend:agent-status:42 -->\n<!-- fullsend:status:terminal -->\nCost: $1.23",
}


class TestBudget(unittest.TestCase):
    """Verify cost accounting, stop conditions and the monthly boundary."""

    def test_both_agents(self) -> None:
        """Count both roles and ignore the current command and skipped runs."""
        review = {
            "performed_via_github_app": {"slug": "fullsend-ai-review"},
            "user": {"type": "Bot", "id": 278716355},
            "body": COMMENT["body"].replace(":42", ":43").replace("1.23", "0.10"),
        }
        runs: list[budget.Record] = [
            RUN,
            dict(RUN, id=43),
            {"id": 44},
            dict(RUN, id=45, conclusion="skipped"),
        ]
        assert budget.total(runs, [COMMENT, review], 44) == Decimal("1.33")

    def test_ambiguous_cost(self) -> None:
        """Missing, duplicate, malformed and unofficial costs block dispatch."""
        with patch.object(budget, "agent_started", return_value=True):
            for comments in (
                [],
                [COMMENT, COMMENT],
                [dict(COMMENT, body="Cost: $0.00")],
                [dict(COMMENT, user={"type": "User", "id": 1})],
                [dict(COMMENT, performed_via_github_app=None)],
            ):
                with self.subTest(comments=comments), self.assertRaises(SystemExit):
                    budget.total([RUN], comments, 99)

    def test_cancelled(self) -> None:
        """Ignore a cancelled job only if it did not start."""
        job: budget.Record = {"name": "dispatch / Code", "runner_id": None, "steps": []}
        with patch.object(budget, "pages", return_value=[{"jobs": [job]}]):
            cancelled = dict(RUN, conclusion="cancelled")
            assert budget.total([cancelled], [], 99) == 0
            job["steps"] = [{"name": "Run code agent"}]
            with self.assertRaises(SystemExit):
                budget.total([cancelled], [], 99)

    def test_unsettled(self) -> None:
        """Refuse to guess active and retried costs."""
        for run in (dict(RUN, status="in_progress"), dict(RUN, run_attempt=2)):
            with self.subTest(run=run), self.assertRaises(SystemExit):
                budget.total([run], [COMMENT], 99)

    def test_limit(self) -> None:
        """Check invalid settings and keep the configured limit out of logs."""
        for amount in ("1.23", "1.22", "0", "", "-1", "NaN"):
            with self.subTest(amount=amount), self.assertRaises(SystemExit):
                budget.check_limit(Decimal("1.23"), amount)
        with patch("builtins.print") as output:
            for amount in ("1.24", "2", "5"):
                budget.check_limit(Decimal("1.23"), amount)
            output.assert_not_called()
        with self.assertRaises(SystemExit) as blocked:
            budget.check_limit(Decimal("1.23"), "1.23")
        assert "1.23" not in str(blocked.exception)

    def test_month(self) -> None:
        """Use UTC month and reject incomplete history."""
        history = {"total_count": 1, "workflow_runs": [RUN]}
        with (
            patch.dict(
                os.environ, GITHUB_RUN_ID="42", FULLSEND_MONTHLY_BUDGET_USD="10"
            ),
            patch.object(
                budget,
                "pages",
                side_effect=[
                    [{"created_at": "2026-01-15T10:00:00Z"}],
                    [history],
                    [[COMMENT]],
                ],
            ) as api,
        ):
            budget.main()
            assert "2026-01-01" in api.call_args_list[1].args[0]
            assert "2026-01-01" in api.call_args_list[2].args[0]
            history["total_count"] = 2
            api.side_effect = [[{"created_at": "2026-01-15T10:00:00Z"}], [history]]
            with self.assertRaises(SystemExit):
                budget.main()
