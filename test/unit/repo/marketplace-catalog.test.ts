/**
 * The Claude Code marketplace catalog and the install command the docs advertise.
 *
 * The catalog is what makes `claude plugin marketplace add ansible/vscode-ansible`
 * work at all; the docs must name the same ref the catalog ships on.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = process.cwd();
const read = (rel: string): string => readFileSync(join(REPO, rel), 'utf8');
const readJson = (rel: string): Record<string, unknown> => JSON.parse(read(rel));

const PLUGIN_NAME = 'ansible-devtools';

describe('claude code marketplace catalog', () => {
    const catalogPath = '.claude-plugin/marketplace.json';

    it('exists and declares a name, owner and at least one plugin', () => {
        expect(existsSync(join(REPO, catalogPath))).toBe(true);
        const catalog = readJson(catalogPath);
        expect(typeof catalog.name).toBe('string');
        expect(catalog.owner).toBeTypeOf('object');
        expect(Array.isArray(catalog.plugins)).toBe(true);
        expect((catalog.plugins as unknown[]).length).toBeGreaterThan(0);
    });

    it('lists the same plugin name as .claude-plugin/plugin.json', () => {
        const catalog = readJson(catalogPath);
        const manifest = readJson('.claude-plugin/plugin.json');
        const plugins = catalog.plugins as { name: string }[];
        expect(plugins.map((p) => p.name)).toContain(manifest.name);
        expect(manifest.name).toBe(PLUGIN_NAME);
    });

    it('uses a remote source a git-hosted install can resolve', () => {
        const catalog = readJson(catalogPath);
        const plugins = catalog.plugins as { source: unknown }[];
        for (const plugin of plugins) {
            // A relative path is only valid for a plugin committed into the repo;
            // this repo does not commit build output, so the source must be remote.
            expect(typeof plugin.source).not.toBe('string');
            const source = plugin.source as { source: string; url?: string };
            expect(['archive', 'url', 'github']).toContain(source.source);
            if (source.source === 'archive') {
                expect(source.url).toMatch(/^https:\/\//);
                expect(source.url).not.toMatch(/(localhost|127\.0\.0\.1|169\.254\.)/);
            }
        }
    });
});

describe('documented install command', () => {
    // build-plugin.sh writes the README shipped inside the zip, so its command
    // reaches users just as the docs page does.
    const sources = [
        'docs/src/content/docs/ai/plugin.mdx',
        'docs/src/content/docs/ai/connecting-agents.mdx',
        'scripts/build-plugin.sh',
    ];

    it.each(sources)('%s points at a ref that carries the catalog', (source) => {
        const body = read(source);
        const command = 'claude plugin marketplace add ansible/vscode-ansible@plugin-catalog';
        expect(body).toContain(command);
        expect(body).not.toMatch(/claude plugin marketplace add ansible\/vscode-ansible\s*$/m);
    });
});
