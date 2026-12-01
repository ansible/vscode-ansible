/**
 * Contracts for the AI agent plugin package and its Claude Code marketplace catalog.
 *
 * These are repo-level invariants that no schema checks for us:
 *   - the marketplace entry and the plugin manifest must name the same plugin,
 *   - Claude Code reads `.mcp.json` and expands `${CLAUDE_PLUGIN_ROOT}`, while
 *     Cursor reads `mcp.json` and expands `${CURSOR_PLUGIN_ROOT}` but not the
 *     standard's `${PLUGIN_ROOT}`; writing one and copying it to the other
 *     silently breaks the MCP server on one host,
 *   - the documented install command must match what the catalog ships.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd();
const read = (rel: string): string => readFileSync(join(REPO, rel), 'utf8');
const readJson = (rel: string): Record<string, unknown> => JSON.parse(read(rel));

describe('plugin manifests', () => {
    it('are identical for every host', () => {
        const claude = readJson('.claude-plugin/plugin.json');
        for (const other of ['plugin.json', '.plugin/plugin.json', '.cursor-plugin/plugin.json']) {
            expect(readJson(other)).toEqual(claude);
        }
    });
});

describe('mcp configuration per host', () => {
    it('keeps .mcp.json on the Claude Code placeholder only', () => {
        const raw = read('.mcp.json');
        expect(raw).toContain('${CLAUDE_PLUGIN_ROOT}');
        expect(raw).not.toContain('${PLUGIN_ROOT}');
    });

    it('keeps mcp.json on the Cursor placeholder only', () => {
        const config = readJson('mcp.json') as {
            $schema?: string;
            mcpServers?: Record<string, { type?: string }>;
        };
        expect(config.$schema).toBe('https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
        for (const server of Object.values(config.mcpServers ?? {})) {
            expect(server.type).toBe('stdio');
        }
        const raw = read('mcp.json');
        expect(raw).toContain('${CURSOR_PLUGIN_ROOT}');
        expect(raw).not.toContain('${CLAUDE_PLUGIN_ROOT}');
        expect(raw).not.toContain('${PLUGIN_ROOT}');
    });

    it('builds one file per host instead of copying one to the other', () => {
        const script = read('scripts/build-plugin.sh');
        expect(script).toContain('${CLAUDE_PLUGIN_ROOT}/servers/mcp-server.js');
        expect(script).toContain('${CURSOR_PLUGIN_ROOT}/servers/mcp-server.js');
        expect(script).not.toMatch(/cp\s+"\$PLUGIN_DIR\/\.mcp\.json"\s+"\$PLUGIN_DIR\/mcp\.json"/);
    });
});
