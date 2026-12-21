import { MarkdownString, Uri, workspace } from "vscode";
import * as os from "os";
import * as path from "path";

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

function formatMetadataValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

function escapeMarkdown(value: string): string {
  return escapeHtml(value).replace(
    /[\\`*_{}[\]()<>#+\-.!|~]/g,
    (character) => `\\${character}`,
  );
}

function formatInlineCode(value: string): string {
  const longestBacktickRun = Math.max(
    0,
    ...(value.match(/`+/g) ?? []).map((match) => match.length),
  );
  const delimiter = "`".repeat(longestBacktickRun + 1);
  return `${delimiter} ${value} ${delimiter}`;
}

function createMarkdownString(value: string): MarkdownString {
  const markdown = new MarkdownString(value, true);
  markdown.supportHtml = true;
  markdown.isTrusted = false;
  return markdown;
}

function formatPathLink(value: string): string {
  const resolvedPath =
    process.platform === "win32"
      ? path.win32.resolve(value)
      : path.posix.resolve(value);
  const uri = escapeHtml(Uri.file(resolvedPath).toString());
  const label = escapeHtml(getTildePath(value));
  return `<a href="${uri}">${label}</a>`;
}

export interface FormattedAnsibleMetaData {
  metaData: Record<string, unknown>;
  markdown: MarkdownString;
  ansiblePresent: boolean;
  ansibleLintPresent: boolean;
  eeEnabled?: boolean;
}

export function formatAnsibleMetaData(
  ansibleMetaData: unknown,
): FormattedAnsibleMetaData {
  let mdString = "";
  let ansiblePresent = true;
  let ansibleLintPresent = true;
  let eeEnabled = false;

  const WARNING_COLOR = "#FFEF4A";
  const WARNING_STYLE = `style="color:${WARNING_COLOR};"`;

  // check if ansible is missing
  const ansibleInfo = asRecord(
    asRecord(ansibleMetaData)["ansible information"],
  );
  if (Object.keys(ansibleInfo).length === 0) {
    ansiblePresent = false;
    mdString += "#### $(close) Ansible not found in the environment\n";

    // if python exists
    const pythonInfo = asRecord(
      asRecord(ansibleMetaData)["python information"],
    );
    if (Object.keys(pythonInfo).length !== 0) {
      const obj = pythonInfo;
      mdString += `Python version used: ${formatInlineCode(
        String(obj["version"]),
      )} from ${formatInlineCode(String(obj["location"]))}`;
    }

    const markdown = createMarkdownString(mdString);

    return {
      metaData: asRecord(ansibleMetaData),
      markdown,
      ansiblePresent,
      ansibleLintPresent,
    };
  }

  const metaDataRoot = asRecord(ansibleMetaData);

  // check if ee is enabled or not
  if (metaDataRoot["execution environment information"]) {
    eeEnabled = true;
  }

  // check is ansible-lint is missing
  if (
    Object.keys(asRecord(metaDataRoot["ansible-lint information"])).length === 0
  ) {
    ansibleLintPresent = false;
  }

  mdString += eeEnabled
    ? `### Ansible meta data (in Execution Environment)\n`
    : `### Ansible meta data\n`;
  mdString += `\n<hr>\n`;
  mdString += `<hr>\n`;
  mdString += `<hr>\n`;

  // check if ansible-lint is enabled or not
  const lintEnabled = workspace
    .getConfiguration("ansible.validation.lint")
    .get("enabled");

  const root = metaDataRoot;
  Object.keys(root).forEach((mainKey) => {
    const section = asRecord(root[mainKey]);
    if (Object.keys(section).length === 0) {
      return;
    }
    // put a marker stating ansible-lint setting is disabled
    if (mainKey === "ansible-lint information" && !lintEnabled) {
      mdString += `\n**${escapeMarkdown(mainKey)}:** `;
      mdString += `*<span ${WARNING_STYLE}>(disabled)*\n`;
    } else {
      mdString += `\n**${escapeMarkdown(mainKey)}:** \n`;
    }

    const valueObj = section;
    Object.keys(valueObj).forEach((key) => {
      if (key === "upgrade status") {
        const value = valueObj[key] as string | number | boolean | null;
        if (value != null && String(value).trim().toLowerCase() !== "nil") {
          mdString += ` <span ${WARNING_STYLE}>${escapeMarkdown(
            String(value),
          )}</span>`;
        }
        return;
      }
      mdString += `\n   - ${escapeMarkdown(key)}: `;
      const value: unknown = valueObj[key];
      if (Array.isArray(value)) {
        value.forEach((val: unknown, index: number) => {
          if (val && val !== "None") {
            const formattedVal = formatMetadataValue(val);
            const formattedValue = key.includes("path")
              ? formatPathLink(formattedVal)
              : escapeMarkdown(getTildePath(formattedVal));
            mdString += `\n       ${index + 1}. ${formattedValue}`;
          }
          if (index === value.length - 1) {
            mdString += `\n`;
          }
        });
      } else {
        if (key.includes("path")) {
          const pathValue = formatMetadataValue(value);
          mdString += formatPathLink(pathValue);
        } else if (key.includes("version")) {
          const versionInfo = formatMetadataValue(value).split(/\r?\n/);
          mdString += `${formatInlineCode(versionInfo[0])}\n`;
          if (versionInfo[1]) {
            mdString += `*<span style="color:${WARNING_COLOR};">${escapeMarkdown(
              versionInfo[1],
            )}*\n`;
          }
        } else if (key.includes("location")) {
          mdString += `${escapeMarkdown(
            getTildePath(formatMetadataValue(value)),
          )}\n`;
        } else {
          mdString += `${escapeMarkdown(formatMetadataValue(value))}\n`;
        }
      }
    });
    mdString += `\n<hr>\n`;
    mdString += `<hr>\n`;
    mdString += `<hr>\n`;
  });

  // markdown conversion
  const markdown = createMarkdownString(mdString);

  if (!ansibleLintPresent) {
    markdown.appendMarkdown(
      `\n<p><span ${WARNING_STYLE}>$(warning) Warning(s):</p></h5>`,
    );
    markdown.appendMarkdown(`Ansible lint is missing in the environment`);
  }

  return {
    metaData: metaDataRoot,
    markdown,
    ansiblePresent,
    ansibleLintPresent,
    eeEnabled,
  };
}

function getTildePath(absolutePath: string) {
  if (process.platform === "win32") {
    return path.win32.resolve(absolutePath);
  }
  const home = os.homedir();
  const dirPath = path.posix.resolve(absolutePath);

  if (dirPath === home) {
    return "~";
  }
  const homeWithTrailingSlash = `${home}/`;

  if (dirPath.startsWith(homeWithTrailingSlash)) {
    return dirPath.replace(homeWithTrailingSlash, "~/");
  }

  return dirPath;
}
