"""Run the model guard from the Fullsend workflow without invoking an agent."""

from __future__ import annotations

import re
import subprocess
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = (ROOT / ".github/workflows/fullsend.yaml").read_text()
STEP = WORKFLOW.split("name: Require a configured model", 1)[1]
SCRIPT = textwrap.dedent(STEP.split("run: |\n", 1)[1].split("\n\n", 1)[0])


def allowed(command: str, code: str = "", review: str = "") -> bool:
    """Check a command with the same environment as the Actions step."""
    result = subprocess.run(
        ["/bin/bash", "-e", "-c", SCRIPT],
        env={
            "COMMAND": command,
            "CODE_FULLSEND_MODEL": code,
            "REVIEW_FULLSEND_MODEL": review,
        },
        capture_output=True,
        check=False,
    )
    return result.returncode == 0


class ModelTest(unittest.TestCase):
    """Verify that each command requires its own model override."""

    def test_independent_models(self) -> None:
        """Only the requested role needs to be configured."""
        assert allowed("/fs-code", code="anthropic-vertex/example-1")
        assert allowed("/fs-review", review="google-vertex/example-2.0")
        assert not allowed("/fs-code", review="google-vertex/example")
        assert not allowed("/fs-review", code="anthropic-vertex/example")

    def test_invalid_models(self) -> None:
        """Reject missing, unqualified and malformed overrides before dispatch."""
        for value in ("", " ", "example", "google-vertex/", "google-vertex/a b", "a/b"):
            with self.subTest(value=value):
                assert not allowed("/fs-code", code=value)
                assert not allowed("/fs-review", review=value)

    def test_repository_defaults(self) -> None:
        """Keep model selection out of the repository configuration."""
        config = (ROOT / ".fullsend/config.yaml").read_text()
        assert not re.search(r"(?m)^\s*(?:model|default):", config)
