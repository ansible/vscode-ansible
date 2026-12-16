"""Exercise the Fullsend budget gate without calling GitHub."""

from __future__ import annotations

import os
import unittest
from datetime import UTC, datetime, timedelta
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
            dict(RUN, id=44),
            dict(RUN, id=45, conclusion="skipped"),
        ]
        assert budget.total(runs, [COMMENT, review], 44) == Decimal("1.33")

    def test_ambiguous_cost(self) -> None:
        """Missing, duplicate, malformed and unofficial costs block dispatch."""
        with patch.object(budget, "agent_count", return_value=1):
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

    def test_recovery(self) -> None:
        """Retrying a failed precheck must not poison later commands."""
        retry = dict(RUN, run_attempt=2)
        skipped: budget.Record = {
            "name": "dispatch / Code",
            "runner_id": None,
            "steps": [],
        }
        jobs = [skipped]
        with patch.object(budget, "pages", return_value=[{"jobs": jobs}]) as api:
            assert budget.total([retry], [], 99) == 0
            assert budget.total([retry], [], 42) == 0
            jobs.append(dict(skipped, runner_id=17))
            assert budget.total([retry], [COMMENT], 99) == Decimal("1.23")
            assert "filter=all" in api.call_args.args[0]
            with self.assertRaises(SystemExit):
                budget.total([retry], [], 99)
            with self.assertRaises(SystemExit):
                budget.total([retry], [COMMENT], 42)
            jobs.append(dict(skipped, runner_id=18))
            with self.assertRaises(SystemExit):
                budget.total([retry], [COMMENT], 99)

    def test_waiting(self) -> None:
        """Preserve earlier charges while another attempt waits or is skipped."""
        with patch.object(budget, "agent_count", return_value=1):
            for state in ("queued", "pending", "waiting", "requested", "completed"):
                run = dict(
                    RUN,
                    status=state,
                    conclusion="skipped" if state == "completed" else None,
                )
                assert budget.total([run], [], 99) == 0
                assert budget.total([run], [COMMENT], 99) == Decimal("1.23")
                retry = dict(run, run_attempt=2)
                assert budget.total([retry], [COMMENT], 99) == Decimal("1.23")
                with self.assertRaises(SystemExit):
                    budget.total([retry], [], 99)

    def test_active_comments(self) -> None:
        """Only a known non-command can be ignored while running."""
        active = dict(RUN, status="in_progress", conclusion=None)
        other = dict(active, display_title="Fullsend non-command")
        assert budget.total([other], [], 99) == 0
        with self.assertRaises(SystemExit):
            budget.total([active], [], 99)

    def test_reconciliation(self) -> None:
        """Only a positive verified charge can replace an unknown cost."""
        cancelled = dict(RUN, conclusion="cancelled")
        terminal = dict(COMMENT, body=COMMENT["body"].split("Cost:")[0])
        with patch.object(budget, "agent_count", return_value=1):
            for invalid in ("", "bad", '{"42":"0"}', '{"43":"1.21"}'):
                with (
                    patch.dict(os.environ, FULLSEND_RECONCILED_COSTS=invalid),
                    self.assertRaises(SystemExit),
                ):
                    budget.total([cancelled], [terminal], 99)
            with patch.dict(os.environ, FULLSEND_RECONCILED_COSTS='{"42":"1.21"}'):
                assert budget.total([cancelled], [terminal], 99) == Decimal("1.21")
                assert budget.total([cancelled], [COMMENT], 99) == Decimal("1.23")

    def test_split_history(self) -> None:
        """Split capped windows without overlaps and reject missing or duplicate runs."""
        first = datetime(2026, 1, 1, tzinfo=UTC)
        last = first + timedelta(seconds=1)
        capped = [{"total_count": 1000, "workflow_runs": []}]
        left = [{"total_count": 500, "workflow_runs": [{"id": i} for i in range(500)]}]
        right = [
            {"total_count": 501, "workflow_runs": [{"id": i} for i in range(500, 1001)]}
        ]
        with patch.object(budget, "pages", side_effect=[capped, left, right]) as api:
            assert len(budget.run_history(first, last)) == 1001
            assert "00:00:00Z..2026-01-01T00:00:00Z" in api.call_args_list[1].args[0]
            assert "00:00:01Z..2026-01-01T00:00:01Z" in api.call_args_list[2].args[0]
            for responses in ([capped, left, left], [capped, capped]):
                api.side_effect = responses
                with self.assertRaises(SystemExit):
                    budget.run_history(first, last)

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
                    [[]],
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
