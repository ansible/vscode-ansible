import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { PROJECT_ROOT } from "@test/setup";

interface GrammarRule {
  name: string;
  begin: string;
  end: string;
}

/**
 * Compile an Oniguruma-style regex string (supporting leading `(?x)` extended
 * mode and `vscode-textmate` backreference substitution) into a JS RegExp.
 */
function compileOniguruma(pattern: string): RegExp {
  let source = pattern;
  if (source.startsWith("(?x)")) {
    source = source.slice(4);
    let out = "";
    let inCharClass = false;
    let i = 0;
    while (i < source.length) {
      const ch = source[i];
      if (ch === "\\" && i + 1 < source.length) {
        out += ch + source[i + 1];
        i += 2;
        continue;
      }
      if (ch === "[" && !inCharClass) {
        inCharClass = true;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === "]" && inCharClass) {
        inCharClass = false;
        out += ch;
        i += 1;
        continue;
      }
      if (!inCharClass) {
        if (ch === "#") {
          while (i < source.length && source[i] !== "\n") {
            i += 1;
          }
          continue;
        }
        if (/\s/.test(ch)) {
          i += 1;
          continue;
        }
      }
      out += ch;
      i += 1;
    }
    source = out;
  }
  // In Oniguruma, `$` matches before a trailing newline without making `^` match after `\n`.
  return new RegExp(source.replace(/(?<!\\)\$/g, "(?=\\n|$)"));
}

/**
 * Substitute `\1`, `\2`, ... backreferences in `endPattern` using captures from
 * `beginMatch`, matching `vscode-textmate`'s `replaceCaptures` behavior.
 */
function expandEndPattern(
  endPattern: string,
  beginMatch: RegExpExecArray,
): RegExp {
  const expanded = endPattern.replace(/\\(\d+)/g, (_, num: string) => {
    const idx = Number(num);
    return beginMatch[idx] ?? "";
  });
  return compileOniguruma(expanded);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractNamedRules(xml: string): Map<string, GrammarRule> {
  const rules = new Map<string, GrammarRule>();
  const ruleRegex =
    /<key>name<\/key>\s*<string>(meta\.[^<]+)<\/string>[\s\S]*?<key>begin<\/key>\s*<string>([\s\S]*?)<\/string>[\s\S]*?<key>end<\/key>\s*<string>([\s\S]*?)<\/string>/g;
  let match: RegExpExecArray | null;
  while ((match = ruleRegex.exec(xml)) !== null) {
    const name = decodeXmlEntities(match[1]);
    if (!rules.has(name)) {
      rules.set(name, {
        name,
        begin: decodeXmlEntities(match[2]),
        end: decodeXmlEntities(match[3]),
      });
    }
  }
  return rules;
}

describe("jinja-conditionals TextMate grammar", () => {
  const grammarPath = path.join(
    PROJECT_ROOT,
    "syntaxes",
    "ansible",
    "generated",
    "jinja-conditionals.tmLanguage",
  );
  const xml = readFileSync(grammarPath, "utf8");
  const rules = extractNamedRules(xml);

  const conditionRuleNames = [
    "meta.flow-unquoted.ansible.condition",
    "meta.flow.ansible.condition",
    "meta.block-scalar.ansible.condition",
    "meta.block.ansible.condition",
  ] as const;

  it("terminates unquoted when/changed_when before subsequent tasks and blank lines", () => {
    const rule = rules.get("meta.flow-unquoted.ansible.condition");
    expect(rule).toBeDefined();
    const beginRe = compileOniguruma(rule!.begin);

    for (const startLine of [
      "      when: local_test\n",
      "      changed_when: true\n",
    ]) {
      const beginMatch = beginRe.exec(startLine);
      expect(beginMatch).not.toBeNull();
      const endRe = expandEndPattern(rule!.end, beginMatch!);

      // Must terminate on blank lines (empty or whitespace-only at same indent)
      expect(endRe.test("\n")).toBe(true);
      expect(endRe.test("      \n")).toBe(true);
      // Must terminate on subsequent task at smaller indent
      expect(endRe.test("    - name: Test Jinja\n")).toBe(true);
      // Must terminate on sibling key at same indent
      expect(endRe.test("      register: result\n")).toBe(true);
      // Must stay open on more-indented continuation line
      expect(endRe.test("        and other_condition\n")).toBe(false);
    }
  });

  it("terminates conditional scope inside nested block tasks", () => {
    const rule = rules.get("meta.flow-unquoted.ansible.condition");
    expect(rule).toBeDefined();
    const beginRe = compileOniguruma(rule!.begin);

    const beginMatch = beginRe.exec("          when: local_test\n");
    expect(beginMatch).not.toBeNull();
    const endRe = expandEndPattern(rule!.end, beginMatch!);

    // Subsequent task inside block (8 spaces) must close the 10-space when
    expect(endRe.test("        - name: Second task in block\n")).toBe(true);
    // Sibling key in same task (10 spaces) must close the 10-space when
    expect(endRe.test("          register: result\n")).toBe(true);
    // Continuation line (12 spaces) must remain inside the condition
    expect(endRe.test("            and extra_check\n")).toBe(false);
  });

  it("handles list-item conditionals (- when:) and all condition forms", () => {
    const samples: Record<(typeof conditionRuleNames)[number], string> = {
      "meta.flow-unquoted.ansible.condition": "    - when: local_test\n",
      "meta.flow.ansible.condition": '    - when: "local_test"\n',
      "meta.block-scalar.ansible.condition": "    - when: >\n",
      "meta.block.ansible.condition": "    - when:\n",
    };

    for (const ruleName of conditionRuleNames) {
      const rule = rules.get(ruleName);
      expect(rule, `missing rule ${ruleName}`).toBeDefined();
      const beginRe = compileOniguruma(rule!.begin);
      const beginMatch = beginRe.exec(samples[ruleName]);
      expect(beginMatch, `begin failed for ${ruleName}`).not.toBeNull();
      const endRe = expandEndPattern(rule!.end, beginMatch!);

      // Sibling key of the list item (6 spaces) must close the condition
      expect(endRe.test("      name: Next key\n")).toBe(true);
      // Next list item (4 spaces) must close the condition
      expect(endRe.test("    - name: Next task\n")).toBe(true);
      // Indented continuation (8 spaces) must stay inside the condition
      expect(endRe.test("        local_test\n")).toBe(false);
    }
  });
});
