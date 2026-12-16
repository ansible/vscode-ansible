"""Exercise the manual review workflow and publisher with a local GitHub stub."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "ansible/vscode-ansible"
BASE = 325286676
SHA = "a" * 40


class ReviewTest(unittest.TestCase):
    """Check caller permissions and the final review event independently."""

    def setUp(self) -> None:
        """Provide local API responses and capture any submitted review."""
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        gh = self.root / "gh"
        gh.write_text(
            """#!/bin/sh
case "$2" in
  */permission) cat access ;;
  */comments/1) cat comment ;;
  */pulls/2) cat pr ;;
  */files*) cat files ;;
  */reviews) cat > review ;;
  *) exit 1 ;;
esac
""",
        )
        gh.chmod(0o700)
        self.write("files", [{"filename": "src/example.ts"}])
        self.agent_env: dict[str, str] = {}
        actor = {"type": "User", "login": "example", "id": 3}
        comment = {"id": 1, "body": "/fs-review", "user": actor, "updated_at": "now"}
        issue = {"number": 2, "state": "open", "pull_request": {}}
        self.write("comment", comment)
        self.write(
            "event",
            {
                "sender": actor,
                "comment": comment,
                "issue": issue,
                "repository": {"id": BASE},
            },
        )
        self.write("access", {"role_name": "maintain"})
        self.write(
            "agent-result.json",
            {
                "repo": REPO,
                "pr_number": 2,
                "head_sha": SHA,
                "body": "Looks good",
                "action": "approve",
                "risk_assessment": {"level": "low", "score": 1},
            },
        )

    def write(self, name: str, value: object) -> None:
        """Store a JSON fixture."""
        (self.root / name).write_text(json.dumps(value))

    def target(
        self, repo: int | None, sha: str = SHA, *, base: int = BASE, name: str = REPO
    ) -> None:
        """Set the live pull request head."""
        self.write(
            "pr",
            {
                "state": "open",
                "draft": False,
                "changed_files": 1,
                "base": {"repo": {"id": base, "full_name": name}, "ref": "main"},
                "head": {"repo": {"id": repo} if repo else None, "sha": sha},
            },
        )

    def run_script(self, script: str) -> int:
        """Run the trusted script with only fixture data."""
        result = subprocess.run(
            ["/bin/bash", "-e", "-c", script],
            cwd=self.root,
            check=False,
            capture_output=True,
            text=True,
            env={
                "PATH": f"{self.root}:{os.environ['PATH']}",
                "GITHUB_EVENT_PATH": "event",
                "GITHUB_OUTPUT": "output",
                "FULLSEND_VALIDATED_ITERATION_DIR": str(self.root),
                "REPO_FULL_NAME": REPO,
                "PR_NUMBER": "2",
                "REVIEW_TOKEN": "offline",
                **self.agent_env,
            },
        )
        self.diagnostic = result.stderr.strip()
        return result.returncode

    def authorized(self) -> bool:
        """Run the workflow's inline authorization step."""
        workflow = (ROOT / ".github/workflows/fullsend.yaml").read_text()
        script = workflow.split("run: |\n", 1)[1].split("\n          PY\n", 1)[0]
        output = self.root / "output"
        output.write_text("")
        assert self.run_script(textwrap.dedent(script) + "\nPY\n") == 0
        return output.read_text().strip() == "approved=true"

    def publish(self) -> str | None:
        """Return the submitted review event or verify publication stopped."""
        review = self.root / "review"
        review.unlink(missing_ok=True)
        status = self.run_script((ROOT / ".fullsend/scripts/advisory.sh").read_text())
        if status:
            assert not review.exists()
            return None
        payload = json.loads(review.read_text())
        assert payload["commit_id"] == SHA
        return str(payload["event"])

    def test_fork(self) -> None:
        """Allow maintainers and admins while limiting approval to the base repo."""
        self.target(123)
        assert self.authorized()
        assert self.publish() == "COMMENT"
        self.write("access", {"role_name": "admin"})
        assert self.authorized()
        self.write("access", {"role_name": "write"})
        assert not self.authorized()

    def test_same_repository(self) -> None:
        """Preserve low-risk approvals."""
        self.target(BASE)
        assert self.authorized()
        assert self.publish() == "APPROVE"

    def test_missing_or_changed_head(self) -> None:
        """Reject deleted forks and stale reviews."""
        self.target(None)
        assert not self.authorized()
        assert self.publish() is None
        self.target(123, "b" * 40)
        assert self.publish() is None
        assert self.diagnostic == "Review unavailable: stale-target"

    def test_wrong_target(self) -> None:
        """Reject an unexpected target even when its source and target IDs match."""
        self.target(789, base=789, name="example/other")
        assert not self.authorized()
        assert self.publish() is None

    def change_result(self, **fields: object) -> None:
        """Update the validated result fixture."""
        path = self.root / "agent-result.json"
        self.write(path.name, {**json.loads(path.read_text()), **fields})

    def test_public_path(self) -> None:
        """A verified changed filename can appear in an explanation."""
        self.target(BASE)
        path = "packages/ansible-language-server/src/services/executionEnvironment.ts"
        self.write("files", [{"filename": path}])
        self.change_result(
            action="comment", body=f"Review `{path}` for error handling."
        )
        assert self.publish() == "COMMENT"
        assert path in (self.root / "review").read_text()

    def test_incomplete_agent(self) -> None:
        """Never publish a partial result even if it contains an approval."""
        self.target(BASE)
        for key, value in (
            ("FULLSEND_AGENT_EXIT_CODE", "1"),
            ("FULLSEND_AGENT_EXIT_REASON", "error_max_turns"),
        ):
            self.agent_env = {key: value}
            assert self.publish() is None
            assert self.diagnostic == "Review unavailable: agent-incomplete"
        self.agent_env = {}
        self.change_result(action="failure", reason="unpublished details")
        assert self.publish() is None
        assert self.diagnostic == "Review unavailable: agent-incomplete"

    def test_private_or_unverified_text(self) -> None:
        """Refuse unsafe content without echoing it to the workflow log."""
        self.target(BASE)
        for text in (
            "x" * 60,
            "unverified/" + "a" * 52 + ".ts",
            "password: private example",
            "[REDACTED]",
            "https://example.internal",
        ):
            self.change_result(body=text)
            assert self.publish() is None
            assert self.diagnostic == "Review unavailable: unsafe-text"

    def test_invalid_output(self) -> None:
        """Reject unsupported actions and mismatched review targets."""
        self.target(BASE)
        self.change_result(action="unexpected")
        assert self.publish() is None
        assert self.diagnostic == "Review unavailable: unsupported-action"
        self.change_result(action="comment", pr_number=3)
        assert self.publish() is None
        assert self.diagnostic == "Review unavailable: wrong-target"
        self.change_result(pr_number=2, repo="example/other")
        assert self.publish() is None
        assert self.diagnostic == "Review unavailable: wrong-target"

    def test_sensitive_finding(self) -> None:
        """Do not render private material within a suggested fix."""
        self.target(BASE)
        finding = {
            "severity": "high",
            "category": "missing-test",
            "file": "src/example.ts",
            "description": "Add a regression test.",
            "remediation": "https://example.internal",
        }
        self.change_result(action="request-changes", findings=[finding])
        assert self.publish() is None
        assert self.diagnostic == "Review unavailable: unsafe-text"

    def test_invalid_response(self) -> None:
        """A failed API read cannot cause a review or leak the response."""
        self.target(BASE)
        (self.root / "files").write_text("invalid response")
        assert self.publish() is None
        assert self.diagnostic == "Review unavailable: github-api"
