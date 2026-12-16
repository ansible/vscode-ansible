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
BASE = 456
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
  */files*) echo '[{"filename":"src/example.ts"}]' ;;
  */reviews) cat > review ;;
  *) exit 1 ;;
esac
""",
        )
        gh.chmod(0o700)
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
        return subprocess.run(
            ["/bin/bash", "-e", "-c", script],
            cwd=self.root,
            check=False,
            env={
                "PATH": f"{self.root}:{os.environ['PATH']}",
                "GITHUB_EVENT_PATH": "event",
                "GITHUB_OUTPUT": "output",
                "FULLSEND_VALIDATED_ITERATION_DIR": str(self.root),
                "REPO_FULL_NAME": REPO,
                "PR_NUMBER": "2",
                "REVIEW_TOKEN": "offline",
            },
        ).returncode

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

    def test_wrong_target(self) -> None:
        """Reject an unexpected target even when its source and target IDs match."""
        self.target(789, base=789, name="example/other")
        assert not self.authorized()
        assert self.publish() is None
