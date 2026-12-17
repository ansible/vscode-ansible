"""Test the trusted review publisher with offline GitHub responses."""

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / ".fullsend/scripts/advisory.sh"
REPO = "ansible/vscode-ansible"
REPO_ID = 325286676
COMMIT = "a" * 40
FILE = "packages/ansible-language-server/src/services/executionEnvironment.ts"


class PublisherTest(unittest.TestCase):
    """Exercise the publisher independently from command routing."""

    def setUp(self) -> None:
        """Supply a clean review of an open pull request."""
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        gh = self.root / "gh"
        gh.write_text(
            """#!/bin/sh
case "$2" in
    */pulls/42/files*) cat files.json ;;
    */pulls/42) cat target.json ;;
    */pulls/42/reviews) cat > posted.json ;;
    *) exit 1 ;;
esac
"""
        )
        gh.chmod(0o700)
        self.result = {
            "repo": REPO,
            "pr_number": 42,
            "action": "approve",
            "head_sha": COMMIT,
            "risk_assessment": {"score": 1, "level": "low"},
            "body": "Looks good.",
        }
        self.target = {
            "base": {"ref": "main", "repo": {"id": REPO_ID, "full_name": REPO}},
            "head": {"sha": COMMIT, "repo": {"id": REPO_ID}},
            "state": "open",
            "changed_files": 1,
            "draft": False,
        }
        (self.root / "files.json").write_text(json.dumps([{"filename": FILE}]))

    def publish(self, expected: str, **extra: str) -> None:
        """Require an exact diagnostic or a single commit-specific event."""
        posted = self.root / "posted.json"
        posted.unlink(missing_ok=True)
        (self.root / "agent-result.json").write_text(json.dumps(self.result))
        (self.root / "target.json").write_text(json.dumps(self.target))
        run = subprocess.run(
            ["/bin/bash", str(SCRIPT)],
            cwd=self.root,
            env={
                "PATH": f"{self.root}:{os.environ['PATH']}",
                "FULLSEND_VALIDATED_ITERATION_DIR": str(self.root),
                "REPO_FULL_NAME": REPO,
                "PR_NUMBER": "42",
                "REVIEW_TOKEN": "offline",
                **extra,
            },
            text=True,
            capture_output=True,
            check=False,
        )
        if expected in {"COMMENT", "APPROVE"}:
            assert run.returncode == 0, run.stderr
            payload = json.loads(posted.read_text())
            assert payload["event"] == expected
            assert payload["commit_id"] == COMMIT
        else:
            assert run.returncode != 0
            assert not posted.exists()
            assert run.stderr.strip() == f"Review unavailable: {expected}"

    def test_changed_path(self) -> None:
        """Allow complete public paths in review explanations."""
        self.result.update(
            action="comment", body=f"Check the return value in `{FILE}`."
        )
        self.publish("COMMENT")

    def test_approval_scope(self) -> None:
        """Reserve approvals for the same repository."""
        self.publish("APPROVE")
        self.target["head"] = {
            "sha": COMMIT,
            "repo": {"id": 17, "fork": True, "private": False},
        }
        self.publish("COMMENT")

    def test_stale_target(self) -> None:
        """Reject a changed commit."""
        self.target["head"] = {"sha": "b" * 40, "repo": {"id": REPO_ID}}
        self.publish("stale-target")

    def test_wrong_target(self) -> None:
        """Bind the result to the requested PR and repository."""
        self.result.update(pr_number=43)
        self.publish("wrong-target")
        self.result.update(pr_number=42, repo="example/other")
        self.publish("wrong-target")

    def test_partial_agent(self) -> None:
        """Stop on an interrupted run even with a valid approval."""
        self.publish("agent-incomplete", FULLSEND_AGENT_EXIT_CODE="1")
        self.publish("agent-incomplete", FULLSEND_AGENT_EXIT_REASON="error_max_turns")
        self.result.update(action="failure")
        self.publish("agent-incomplete")

    def test_unknown_action(self) -> None:
        """Reject unexpected agent output."""
        self.result.update(action="unknown")
        self.publish("unsupported-action")

    def test_unsafe_text(self) -> None:
        """Keep private and unverified values out of reviews and logs."""
        for body in (
            FILE + "other",
            "x" * 60,
            "[REDACTED]",
            "https://example.internal",
        ):
            with self.subTest(body=body):
                self.result.update(body=body)
                self.publish("unsafe-text")

    def test_api_error(self) -> None:
        """Hide invalid GitHub response bodies."""
        (self.root / "files.json").write_text("unexpected response")
        self.publish("github-api")

    def test_unavailable_source(self) -> None:
        """Reject deleted and private forks."""
        self.target["head"] = {"sha": COMMIT, "repo": None}
        self.publish("stale-target")
        self.target["head"] = {
            "sha": COMMIT,
            "repo": {"id": 17, "fork": True, "private": True},
        }
        self.publish("invalid-source")

    def test_sensitive_remediation(self) -> None:
        """Check the suggested fix as well as the summary."""
        self.result.update(
            action="request-changes",
            findings=[
                {
                    "severity": "medium",
                    "category": "missing-test",
                    "file": FILE,
                    "description": "Add a regression test.",
                    "remediation": "https://example.internal",
                }
            ],
        )
        self.publish("unsafe-text")
