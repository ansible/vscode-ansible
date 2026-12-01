#!/usr/bin/env node
/**
 * Verify the agent plugin package produced by scripts/build-plugin.sh.
 *
 * This guards contracts that the JSON schemas do not enforce:
 *   - the two MCP configs are not interchangeable (Claude Code reads .mcp.json
 *     and expands ${CLAUDE_PLUGIN_ROOT}; Agent Plugins hosts read mcp.json and
 *     expand ${PLUGIN_ROOT}),
 *   - every host manifest names the same plugin,
 *   - every skill directory carries a SKILL.md.
 *
 * Usage: node scripts/verify-plugin-package.mjs [pluginDir]
 * Exit code 1 on any failure, with every failure reported at once.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const PLUGIN_DIR = resolve(process.argv[2] ?? 'dist/plugin');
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
for (const host of ['.plugin/plugin.json', '.cursor-plugin/plugin.json']) {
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
        fail('mcp.json uses ${CLAUDE_PLUGIN_ROOT}; the portable placeholder is ${PLUGIN_ROOT}');
    }
    if (!raw.includes('${PLUGIN_ROOT}')) {
        fail('mcp.json does not reference ${PLUGIN_ROOT}');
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
const skillsDir = join(PLUGIN_DIR, 'skills');
let skillCount = 0;
if (!existsSync(skillsDir)) {
    fail('missing skills/');
} else {
    for (const entry of readdirSync(skillsDir)) {
        const dir = join(skillsDir, entry);
        if (!statSync(dir).isDirectory()) continue;
        if (!existsSync(join(dir, 'SKILL.md'))) {
            fail(`skills/${entry} has no SKILL.md`);
            continue;
        }
        skillCount += 1;
    }
    if (skillCount === 0) fail('skills/ contains no skills');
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
