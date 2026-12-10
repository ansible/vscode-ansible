#!/usr/bin/env node
/**
 * Verify the agent plugin package produced by scripts/build-plugin.sh.
 *
 * This guards contracts that the JSON schemas do not enforce:
 *   - the portable MCP manifest uses the Agent Plugins ${PLUGIN_ROOT} token and
 *     the portable spec's $schema + type; the Cursor variant in mcp.cursor.json
 *     carries ${CURSOR_PLUGIN_ROOT}; Claude Code uses .mcp.json/${CLAUDE_PLUGIN_ROOT}.
 *     None of the three is interchangeable,
 *   - the root Agent Plugins manifest declares the schema id every
 *     spec-conformant host validates against,
 *   - the archive-root plugin.json exists, since the Agent Plugins standard puts
 *     the manifest there and a host that only reads the standard finds nothing
 *     without it,
 *   - every host manifest names the same plugin,
 *   - every skill directory carries a SKILL.md,
 *   - the skills in the package are exactly the skills in skills/ at the repo
 *     root, so a skill that silently drops out of the zip is caught.
 *
 * Usage: node scripts/verify-plugin-package.mjs [pluginDir]
 * Exit code 1 on any failure, with every failure reported at once.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_DIR = resolve(process.argv[2] ?? 'dist/plugin');
// The build copies skills/ from the repo root, so that directory is the
// inventory the package is checked against.
const SKILLS_SOURCE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills');
const failures = [];
const fail = (msg) => failures.push(msg);

const readJson = (rel) => {
    const path = join(PLUGIN_DIR, rel);
    if (!existsSync(path)) {
        fail(`missing ${rel}`);
        return undefined;
    }
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        fail(`${rel} is not valid JSON: ${error.message}`);
        return undefined;
    }
};

const EXPECTED_NAME = 'ansible-devtools';

// --- manifests agree -------------------------------------------------------
const claudeManifest = readJson('.claude-plugin/plugin.json');
if (claudeManifest && claudeManifest.name !== EXPECTED_NAME) {
    fail(`.claude-plugin/plugin.json name is ${JSON.stringify(claudeManifest.name)}, expected ${EXPECTED_NAME}`);
}
if (claudeManifest && claudeManifest.$schema !== 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json') {
    fail(`plugin.json $schema is ${JSON.stringify(claudeManifest.$schema)}, expected the Agent Plugins 1.0.0 id`);
}
for (const host of ['plugin.json', '.plugin/plugin.json', '.cursor-plugin/plugin.json']) {
    const manifest = readJson(host);
    if (manifest && claudeManifest && JSON.stringify(manifest) !== JSON.stringify(claudeManifest)) {
        fail(`${host} differs from .claude-plugin/plugin.json`);
    }
}

// --- Claude Code MCP config ------------------------------------------------
const claudeMcp = readJson('.mcp.json');
if (claudeMcp) {
    const servers = Object.values(claudeMcp.mcpServers ?? {});
    if (servers.length === 0) fail('.mcp.json declares no mcpServers');
    const raw = JSON.stringify(claudeMcp);
    if (raw.includes('${PLUGIN_ROOT}')) {
        fail('.mcp.json uses ${PLUGIN_ROOT}; Claude Code only expands ${CLAUDE_PLUGIN_ROOT}');
    }
    if (!raw.includes('${CLAUDE_PLUGIN_ROOT}')) {
        fail('.mcp.json does not reference ${CLAUDE_PLUGIN_ROOT}');
    }
}

// --- portable Agent Plugins MCP config ------------------------------------
const portableMcp = readJson('mcp.json');
if (portableMcp) {
    if (portableMcp.$schema !== 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json') {
        fail(`mcp.json $schema is ${JSON.stringify(portableMcp.$schema)}`);
    }
    const entries = Object.entries(portableMcp.mcpServers ?? {});
    if (entries.length === 0) fail('mcp.json declares no mcpServers');
    for (const [name, server] of entries) {
        if (server.type === undefined) fail(`mcp.json server ${name} has no type`);
    }
    const raw = JSON.stringify(portableMcp);
    if (raw.includes('${CLAUDE_PLUGIN_ROOT}')) {
        fail('mcp.json uses ${CLAUDE_PLUGIN_ROOT}; the portable token is ${PLUGIN_ROOT}');
    }
    if (raw.includes('${CURSOR_PLUGIN_ROOT}')) {
        fail('mcp.json uses ${CURSOR_PLUGIN_ROOT}; the portable token is ${PLUGIN_ROOT}');
    }
    if (!raw.includes('${PLUGIN_ROOT}')) {
        fail('mcp.json does not reference ${PLUGIN_ROOT}');
    }
}

// --- Cursor MCP config (shipped separately) -------------------------------
const cursorMcp = readJson('mcp.cursor.json');
if (cursorMcp) {
    if (cursorMcp.$schema !== 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json') {
        fail(`mcp.cursor.json $schema is ${JSON.stringify(cursorMcp.$schema)}`);
    }
    const entries = Object.entries(cursorMcp.mcpServers ?? {});
    if (entries.length === 0) fail('mcp.cursor.json declares no mcpServers');
    for (const [name, server] of entries) {
        if (server.type === undefined) fail(`mcp.cursor.json server ${name} has no type`);
    }
    const raw = JSON.stringify(cursorMcp);
    if (raw.includes('${PLUGIN_ROOT}')) {
        fail('mcp.cursor.json uses ${PLUGIN_ROOT}; Cursor expands ${CURSOR_PLUGIN_ROOT}');
    }
    if (!raw.includes('${CURSOR_PLUGIN_ROOT}')) {
        fail('mcp.cursor.json does not reference ${CURSOR_PLUGIN_ROOT}');
    }
}

// --- Claude Code language server config -----------------------------------
const lsp = readJson('.lsp.json');
if (lsp) {
    const raw = JSON.stringify(lsp);
    if (raw.includes('${PLUGIN_ROOT}')) {
        fail('.lsp.json uses ${PLUGIN_ROOT}; Claude Code only expands ${CLAUDE_PLUGIN_ROOT}');
    }
    if (!raw.includes('${CLAUDE_PLUGIN_ROOT}')) {
        fail('.lsp.json does not reference ${CLAUDE_PLUGIN_ROOT}');
    }
}

// --- skills and bundled servers -------------------------------------------
const skillDirs = (dir) =>
    existsSync(dir)
        ? readdirSync(dir)
              .filter((entry) => statSync(join(dir, entry)).isDirectory())
              .sort()
        : undefined;

const skillsDir = join(PLUGIN_DIR, 'skills');
let skillCount = 0;
const sourceSkills = skillDirs(SKILLS_SOURCE);
const packagedSkills = skillDirs(skillsDir);

if (sourceSkills === undefined) {
    fail(`missing the source skill inventory at ${SKILLS_SOURCE}`);
} else if (packagedSkills === undefined) {
    fail('missing skills/');
} else {
    for (const entry of packagedSkills) {
        if (!existsSync(join(skillsDir, entry, 'SKILL.md'))) {
            fail(`skills/${entry} has no SKILL.md`);
            continue;
        }
        skillCount += 1;
    }
    if (skillCount === 0) fail('skills/ contains no skills');
    // A count alone passes when one skill is dropped and another added, or when
    // a single skill is lost from a package that still has others.
    for (const entry of sourceSkills) {
        if (!packagedSkills.includes(entry)) {
            fail(`skills/${entry} exists in skills/ but is missing from the package`);
        }
    }
    for (const entry of packagedSkills) {
        if (!sourceSkills.includes(entry)) {
            fail(`skills/${entry} is in the package but not in skills/`);
        }
    }
}

for (const server of ['servers/mcp-server.js', 'servers/language-server.js']) {
    if (!existsSync(join(PLUGIN_DIR, server))) fail(`missing ${server}`);
}

// --- report ---------------------------------------------------------------
if (failures.length > 0) {
    console.error(`Plugin package verification failed (${PLUGIN_DIR}):`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
}

console.log(
    `Plugin package OK (${PLUGIN_DIR}): ${skillCount} skills, ${EXPECTED_NAME}` +
        `${claudeManifest?.version ? ` ${claudeManifest.version}` : ''}`,
);
