import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "@test/setup";
import { describe, expect, it } from "vitest";
import { parseDocument, isMap, isSeq } from "yaml";

const workflow = parseDocument(
  readFileSync(join(PROJECT_ROOT, ".github/workflows/fullsend.yaml"), "utf8"),
);

describe("Fullsend caller", () => {
  it("authorizes new comments through a pinned read-only workflow", () => {
    expect(workflow.errors).toEqual([]);
    const trigger = workflow.get("on");
    expect(isMap(trigger) && trigger.toJSON()).toEqual({
      issue_comment: { types: ["created"] },
    });
    expect(workflow.getIn(["jobs", "authorize", "uses"])).toMatch(
      /^ansible\/team-devtools\/\.github\/workflows\/fullsend-authorize\.yml@[a-f0-9]{40}$/,
    );
    expect(workflow.hasIn(["jobs", "authorize", "secrets"])).toBe(false);
    const permissions = workflow.getIn(["jobs", "authorize", "permissions"]);
    expect(isMap(permissions) && permissions.toJSON()).toEqual({
      contents: "read",
      issues: "read",
      "pull-requests": "read",
    });
  });

  it("requires an authorized command and preserves local stop controls", () => {
    expect(workflow.getIn(["jobs", "dispatch", "needs"])).toBe("authorize");
    const condition = workflow.getIn(["jobs", "dispatch", "if"]);
    for (const guard of [
      "needs.authorize.result == 'success'",
      "vars.FULLSEND_ENABLED == 'true'",
      "vars.FULLSEND_CODER_ENABLED == 'true'",
      "vars.FULLSEND_FIX_ENABLED == 'true'",
      "vars.FIX_FULLSEND_MODEL != ''",
      "startsWith(github.event.comment.body, '/fs-fix ')",
      "needs.authorize.outputs.mode == 'fix'",
      "vars.FULLSEND_REVIEW_ENABLED == 'true'",
      "needs.authorize.outputs.mode == 'code'",
      "needs.authorize.outputs.mode == 'review'",
      "needs.authorize.outputs.mode == 'fork-comment'",
      "needs.authorize.outputs.head_sha != ''",
    ]) {
      expect(condition).toContain(guard);
    }
    expect(workflow.getIn(["jobs", "dispatch", "uses"])).toMatch(
      /^fullsend-ai\/fullsend\/\.github\/workflows\/reusable-dispatch\.yml@[a-f0-9]{40}$/,
    );
  });
});

describe("Fullsend agent configuration", () => {
  it("pins Fix and uses signed commits with a repository-selected model", () => {
    const config = parseDocument(
      readFileSync(join(PROJECT_ROOT, ".fullsend/config.yaml"), "utf8"),
    );
    const agents = config.get("agents");
    if (!isSeq(agents)) throw new Error("Missing agent list");
    const fix = agents.items.find(
      (agent) => isMap(agent) && agent.get("name") === "fix",
    );
    if (!isMap(fix)) throw new Error("Missing fix agent");
    expect(fix.get("enabled")).toBe(true);
    expect(fix.getIn(["harness", "validation_loop", "max_iterations"])).toBe(1);
    expect(fix.has("model")).toBe(false);
    expect(fix.get("source")).toMatch(
      /\/harness\/fix\.yaml#sha256=[a-f0-9]{64}$/,
    );
    expect(fix.getIn(["harness", "allow_runtime_fetch"])).toBe(false);
    expect(
      fix.getIn(["harness", "env", "runner", "GITHUB_SIGNED_COMMITS"]),
    ).toBe("true");
  });

  it("overrides the Opus reviewers without pinning the parent model", () => {
    const config = parseDocument(
      readFileSync(join(PROJECT_ROOT, ".fullsend/config.yaml"), "utf8"),
    );
    const agents = config.get("agents");
    if (!isSeq(agents)) throw new Error("Missing agent list");
    const review = agents.items.find(
      (agent) => isMap(agent) && agent.get("name") === "review",
    );
    if (!isMap(review)) throw new Error("Missing review agent");
    expect(review.has("model")).toBe(false);
    const subagents = review.get("subagents");
    if (!isMap(subagents)) throw new Error("Missing review model overrides");
    for (const name of ["correctness", "challenger", "security"]) {
      expect(subagents.get(name)).toMatch(/^anthropic-vertex\/claude-sonnet-/);
    }
  });
});
