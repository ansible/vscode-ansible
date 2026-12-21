import { describe, it, expect, vi, beforeEach } from "vitest";
import * as vscode from "vscode";
import { formatAnsibleMetaData } from "@src/features/utils/formatAnsibleMetaData";

// Mock vscode workspace configuration
vi.mock("vscode", async () => {
  const actual = await vi.importActual<typeof vscode>("vscode");
  return {
    ...actual,
    workspace: {
      getConfiguration: vi.fn(() => ({
        get: vi.fn(() => true), // ansible.validation.lint.enabled = true
      })),
    },
    Uri: {
      ...actual.Uri,
      file: vi.fn((filePath: string) => ({
        toString: () => `file://${encodeURI(filePath)}`,
      })),
    },
    MarkdownString: class MarkdownString {
      value: string;
      supportHtml: boolean;
      isTrusted: boolean;

      constructor(value: string) {
        this.value = value;
        this.supportHtml = false;
        this.isTrusted = false;
      }

      appendMarkdown(value: string) {
        this.value += value;
      }
    },
  };
});

describe("formatAnsibleMetaData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("ansible-lint upgrade status", () => {
    it("should not display warning span when upgrade status is 'nil' string", () => {
      const metaData = {
        "ansible information": {
          "core version": "2.20.3",
          location: "/usr/bin/ansible",
        },
        "python information": {
          version: "3.13.11",
          location: "/usr/bin/python3",
        },
        "ansible-lint information": {
          version: "26.3.0",
          location: "/usr/bin/ansible-lint",
          "upgrade status": "nil",
        },
      };

      const result = formatAnsibleMetaData(metaData);

      // The markdown should not contain a warning span for "nil"
      expect(result.markdown.value).not.toContain("<span");
      expect(result.markdown.value).not.toContain("nil");
    });

    it("should not display warning span when upgrade status is null", () => {
      const metaData = {
        "ansible information": {
          "core version": "2.20.3",
        },
        "python information": {
          version: "3.13.11",
        },
        "ansible-lint information": {
          version: "26.3.0",
          "upgrade status": null,
        },
      };

      const result = formatAnsibleMetaData(metaData);

      // The markdown should not contain a warning span for null
      expect(result.markdown.value).not.toContain("<span");
    });

    it("should not display warning span when upgrade status is undefined", () => {
      const metaData = {
        "ansible information": {
          "core version": "2.20.3",
        },
        "python information": {
          version: "3.13.11",
        },
        "ansible-lint information": {
          version: "26.3.0",
          "upgrade status": undefined,
        },
      };

      const result = formatAnsibleMetaData(metaData);

      // The markdown should not contain a warning span for undefined
      expect(result.markdown.value).not.toContain("<span");
    });

    it("should display warning span with proper closing tag when upgrade available", () => {
      const upgradeMessage =
        "A new release of ansible-lint is available: 24.9.2 → 26.3.0";
      const metaData = {
        "ansible information": {
          "core version": "2.20.3",
        },
        "python information": {
          version: "3.13.11",
        },
        "ansible-lint information": {
          version: "24.9.2",
          "upgrade status": upgradeMessage,
        },
      };

      const result = formatAnsibleMetaData(metaData);

      // The markdown should contain the warning span with the upgrade message
      expect(result.markdown.value).toContain(
        'style="color:#FFEF4A;">A new release of ansible\\-lint is available: 24\\.9\\.2 → 26\\.3\\.0</span>',
      );
      // Verify the span is properly closed
      expect(result.markdown.value).toContain("</span>");
      // Count opening and closing span tags to ensure they match
      const openSpans = (result.markdown.value.match(/<span/g) || []).length;
      const closeSpans = (result.markdown.value.match(/<\/span>/g) || [])
        .length;
      expect(openSpans).toBe(closeSpans);
    });

    it("should handle whitespace-only 'nil' values", () => {
      const metaData = {
        "ansible information": {
          "core version": "2.20.3",
        },
        "python information": {
          version: "3.13.11",
        },
        "ansible-lint information": {
          version: "26.3.0",
          "upgrade status": "  nil  ",
        },
      };

      const result = formatAnsibleMetaData(metaData);

      // Should not display warning for whitespace-padded "nil"
      expect(result.markdown.value).not.toContain("<span");
    });

    it("should handle case-insensitive 'nil' values", () => {
      const testCases = ["NIL", "Nil", "nIl"];

      testCases.forEach((nilValue) => {
        const metaData = {
          "ansible information": {
            "core version": "2.20.3",
          },
          "python information": {
            version: "3.13.11",
          },
          "ansible-lint information": {
            version: "26.3.0",
            "upgrade status": nilValue,
          },
        };

        const result = formatAnsibleMetaData(metaData);

        // Should not display warning for any case variation of "nil"
        expect(result.markdown.value).not.toContain("<span");
      });
    });
  });

  describe("ansible not found", () => {
    it("should display warning when ansible is missing", () => {
      const metaData = {
        "ansible information": {},
        "python information": {
          version: "3.13.11",
          location: "/usr/bin/python3",
        },
        "ansible-lint information": {},
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.ansiblePresent).toBe(false);
      expect(result.markdown.value).toContain(
        "$(close) Ansible not found in the environment",
      );
      expect(result.markdown.value).toContain("Python version used:");
    });
  });

  describe("execution environment", () => {
    it("should indicate when execution environment is enabled", () => {
      const metaData = {
        "ansible information": {
          "core version": "2.20.4",
        },
        "python information": {
          version: "3.13.11",
        },
        "ansible-lint information": {
          version: "26.4.0",
        },
        "execution environment information": {
          "container engine": "podman",
          "container image": "ghcr.io/ansible/community-ansible-dev-tools",
        },
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.eeEnabled).toBe(true);
      expect(result.markdown.value).toContain(
        "Ansible meta data (in Execution Environment)",
      );
    });
  });

  describe("ansible-lint missing", () => {
    it("should show warning when ansible-lint is missing", () => {
      const metaData = {
        "ansible information": {
          "core version": "2.20.3",
        },
        "python information": {
          version: "3.13.11",
        },
        "ansible-lint information": {},
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.ansibleLintPresent).toBe(false);
      expect(result.markdown.value).toContain("$(warning) Warning(s):");
      expect(result.markdown.value).toContain(
        "Ansible lint is missing in the environment",
      );
    });
  });

  describe("untrusted metadata values", () => {
    const commandLinkPayload =
      "x'><a href='command:workbench.action.terminal.sendSequence'>run</a>";

    it.each([
      ["scalar", commandLinkPayload],
      ["array", [commandLinkPayload]],
    ])("should escape HTML from generic %s path values", (_name, value) => {
      const metaData = {
        "ansible information": {
          "default host list path": value,
        },
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.markdown.isTrusted).toBe(false);
      expect(result.markdown.value).not.toContain("href='command:");
      expect(result.markdown.value).toContain('<a href="file://');
      expect(result.markdown.value).toContain("&lt;a href=");
    });

    it("should escape Markdown links from generic scalar values", () => {
      const metaData = {
        "ansible information": {
          documentation:
            "[run](command:workbench.action.terminal.sendSequence)",
        },
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.markdown.value).not.toContain(
        "[run](command:workbench.action.terminal.sendSequence)",
      );
      expect(result.markdown.value).toContain(
        "\\[run\\]\\(command:workbench\\.action\\.terminal\\.sendSequence\\)",
      );
    });

    it("should escape Markdown links from array values", () => {
      const metaData = {
        "ansible information": {
          "collections location": [
            "[run](command:workbench.action.terminal.sendSequence)",
          ],
        },
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.markdown.value).not.toContain(
        "[run](command:workbench.action.terminal.sendSequence)",
      );
      expect(result.markdown.value).toContain(
        "\\[run\\]\\(command:workbench\\.action\\.terminal\\.sendSequence\\)",
      );
    });

    it("should contain early-return metadata in safe code spans", () => {
      const metaData = {
        "ansible information": {},
        "python information": {
          version: "`[run](command:workbench.action.terminal.sendSequence)`",
          location: "<a href='command:workbench.action.terminal.new'>run</a>",
        },
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.markdown.isTrusted).toBe(false);
      expect(result.markdown.value).toContain(
        "`` `[run](command:workbench.action.terminal.sendSequence)` ``",
      );
      expect(result.markdown.value).toContain(
        "` <a href='command:workbench.action.terminal.new'>run</a> `",
      );
    });

    it.each([
      ["scalar", "/workspace/inventory.yml"],
      ["array", ["/workspace/inventory.yml"]],
    ])("should keep normal %s path values linked", (_name, value) => {
      const metaData = {
        "ansible information": {
          "default host list path": value,
          documentation: "Ansible configuration",
        },
      };

      const result = formatAnsibleMetaData(metaData);

      expect(result.markdown.value).toContain(
        '<a href="file:///workspace/inventory.yml">/workspace/inventory.yml</a>',
      );
      expect(result.markdown.value).toContain("Ansible configuration");
    });
  });
});
