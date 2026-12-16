"""Check that Fullsend can match the shared codespell hook to uv."""

from __future__ import annotations

import unittest
from pathlib import Path

import yaml  # type: ignore[import-untyped]

ROOT = Path(__file__).resolve().parents[1]


class FullsendToolsTest(unittest.TestCase):
    """Check dependencies that the runner cannot infer from remote hook entries."""

    def test_codespell(self) -> None:
        """Require a matching uv installer for the configured codespell hook."""
        hooks = yaml.safe_load((ROOT / ".pre-commit-config.yaml").read_text())
        registry = yaml.safe_load((ROOT / ".pre-commit-tools.yaml").read_text())
        repos = {
            repo["repo"]
            for repo in hooks["repos"]
            for hook in repo["hooks"]
            if hook["id"] == "codespell"
        }
        installers = [
            tool["install"]
            for tool in registry["tools"]
            if tool["repo"] in repos and tool["hook_id"] == "codespell"
        ]
        assert len(installers) == 1
        installer = installers[0]
        assert installer["name"] == "uv"
        assert installer["binary_name"] == "uv"
        for arch in ("x86_64", "aarch64"):
            assert len(bytes.fromhex(installer["checksums"][arch])) == 32
