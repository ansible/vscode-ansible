import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const runToolMock = vi.hoisted(() => vi.fn());
const getBinDirMock = vi.hoisted(() => vi.fn());

vi.mock('../../src/CommandService', () => ({
    getCommandService: vi.fn(() => ({
        runTool: runToolMock,
        getBinDir: getBinDirMock,
    })),
}));

import { CollectionsService } from '../../src/CollectionsService';

/** Clears the CollectionsService singleton so each test starts with a fresh instance. */
function resetCollectionsSingleton(): void {
    (CollectionsService as unknown as { _instance: CollectionsService | undefined })._instance =
        undefined;
}

describe('CollectionsService', () => {
    let tmpDir: string;
    let cwdSpy: ReturnType<typeof vi.spyOn>;

    const adeInspectStdout = JSON.stringify({
        'ansible.builtin': {
            path: '/collections/ansible/builtin',
            collection_info: {
                version: '1.0.0',
                authors: ['Ansible'],
                description: 'Built-in collection',
            },
        },
    });

    const copyPluginData = {
        doc: {
            collection: 'ansible.builtin',
            plugin_name: 'ansible.builtin.copy',
            short_description: 'Copy files to remote locations',
            description: [
                'The copy module copies a file from the local or remote machine to a location on the remote machine.',
            ],
            author: ['Ansible Core Team'],
            options: {
                src: { description: ['Local path to a file to copy'], type: 'path' },
                dest: { description: ['Remote absolute path'], type: 'path', required: true },
            },
        },
        examples:
            '- name: Copy file\n  ansible.builtin.copy:\n    src: /srv/myfile\n    dest: /etc/myfile',
        return: {
            dest: { description: 'Destination file path', returned: 'success', type: 'str' },
        },
    };

    const ansibleDocMetadata = JSON.stringify({
        all: {
            module: {
                'ansible.builtin.copy': copyPluginData,
            },
        },
    });

    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ansible-coll-svc-'));
        cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(tmpDir);
        getBinDirMock.mockResolvedValue(null);
        runToolMock.mockImplementation((toolName: string) => {
            if (toolName === 'ade') {
                return { exitCode: 0, stdout: adeInspectStdout, stderr: '' };
            }
            if (toolName === 'ansible-doc') {
                return { exitCode: 0, stdout: ansibleDocMetadata, stderr: '' };
            }
            return { exitCode: 1, stdout: '', stderr: 'unknown tool' };
        });
        resetCollectionsSingleton();
    });

    afterEach(() => {
        cwdSpy.mockRestore();
        fs.rmSync(tmpDir, { recursive: true, force: true });
        resetCollectionsSingleton();
        runToolMock.mockReset();
        getBinDirMock.mockReset();
    });

    it('getInstance returns the same singleton', () => {
        const a = CollectionsService.getInstance();
        const b = CollectionsService.getInstance();
        expect(a).toBe(b);
    });

    it('forceRefresh loads collection and plugin metadata from mocked ansible-doc output', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();

        expect(svc.isLoaded()).toBe(true);
        const coll = svc.getCollection('ansible.builtin');
        expect(coll).toBeDefined();
        if (!coll) {
            return;
        }
        expect(coll.info).toMatchObject({
            name: 'ansible.builtin',
            version: '1.0.0',
            authors: ['Ansible'],
            description: 'Built-in collection',
            path: '/collections/ansible/builtin',
        });

        const plugins = svc.getPlugins('ansible.builtin', 'module');
        expect(plugins).toHaveLength(1);
        expect(plugins[0]).toMatchObject({
            name: 'copy',
            fullName: 'ansible.builtin.copy',
            shortDescription: 'Copy files to remote locations',
        });
    });

    it('searchPlugins matches name, fullName, and shortDescription', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();

        const byName = svc.searchPlugins('copy');
        expect(byName.some((r) => r.plugin.name === 'copy')).toBe(true);

        const byFqcn = svc.searchPlugins('ansible.builtin.copy');
        expect(byFqcn.length).toBeGreaterThan(0);

        const byDesc = svc.searchPlugins('remote');
        expect(byDesc.length).toBeGreaterThan(0);
    });

    it('listCollectionNames and listPluginTypes expose loaded structure', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();

        expect(svc.listCollectionNames()).toContain('ansible.builtin');
        expect(svc.listPluginTypes('ansible.builtin')).toContain('module');
    });

    it('getCollections returns the live map of loaded collections', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        const m = svc.getCollections();
        expect(m).toBeInstanceOf(Map);
        expect(m).toBe(svc.getCollections());
        expect(m.has('ansible.builtin')).toBe(true);
    });

    it('getCollection returns undefined for unknown collection', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        expect(svc.getCollection('no.such.collection')).toBeUndefined();
    });

    it('getPlugins returns empty array for unknown collection or type', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        expect(svc.getPlugins('missing', 'module')).toEqual([]);
        expect(svc.getPlugins('ansible.builtin', 'lookup')).toEqual([]);
    });

    it('collects all plugin FQCNs from getCollections', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        const fqdns: string[] = [];
        for (const [, data] of svc.getCollections()) {
            for (const plugins of data.pluginTypes.values()) {
                for (const p of plugins) {
                    fqdns.push(p.fullName);
                }
            }
        }
        expect(fqdns).toContain('ansible.builtin.copy');
    });

    it('installCollection calls ade and forceRefreshes on success', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        runToolMock.mockImplementation((toolName: string, args: string[]) => {
            if (toolName === 'ade' && args[0] === 'install') {
                return { exitCode: 0, stdout: 'installed', stderr: '' };
            }
            if (toolName === 'ade') {
                return { exitCode: 0, stdout: adeInspectStdout, stderr: '' };
            }
            if (toolName === 'ansible-doc') {
                return { exitCode: 0, stdout: ansibleDocMetadata, stderr: '' };
            }
            return { exitCode: 1, stdout: '', stderr: 'err' };
        });
        const out = await svc.installCollection('community.docker', '3.0.0', true);
        expect(out).toMatch(/community\.docker|installed/);
        expect(runToolMock).toHaveBeenCalledWith(
            'ade',
            expect.arrayContaining(['install', 'community.docker:3.0.0', '--force']),
        );
    });

    it('installCollection throws when ade fails', async () => {
        const svc = CollectionsService.getInstance();
        runToolMock.mockImplementation((toolName: string) => {
            if (toolName === 'ade') {
                return { exitCode: 1, stdout: '', stderr: 'pip exploded' };
            }
            return { exitCode: 0, stdout: '{}', stderr: '' };
        });
        await expect(svc.installCollection('x.y')).rejects.toThrow(/pip exploded/);
    });

    it('listInstalledCollections parses ansible-galaxy JSON with path keys', async () => {
        const galaxyJson = {
            '/some/path': {
                'community.general': { version: '1.0.0' },
                'ansible.builtin': { version: '2.0.0' },
                'ansible._something': { version: '0.0.1' },
            },
        };
        runToolMock.mockImplementation((toolName: string, args: string[]) => {
            if (toolName === 'ansible-galaxy' && args.includes('list')) {
                return {
                    exitCode: 0,
                    stdout: `DEPRECATION WARNING\n${JSON.stringify(galaxyJson)}`,
                    stderr: '',
                };
            }
            if (toolName === 'ade') {
                return { exitCode: 0, stdout: '{}', stderr: '' };
            }
            if (toolName === 'ansible-doc') {
                return { exitCode: 0, stdout: '{"all":{}}', stderr: '' };
            }
            return { exitCode: 1, stdout: '', stderr: '' };
        });
        const svc = CollectionsService.getInstance();
        const list = await svc.listInstalledCollections();
        const names = list.map((c) => c.name).sort();
        expect(names).toContain('community.general');
        expect(names).toContain('ansible.builtin');
        expect(names.some((n) => n.startsWith('ansible._'))).toBe(false);
    });

    it('listInstalledCollections falls back to line parsing when JSON parse fails', async () => {
        runToolMock.mockImplementation((toolName: string) => {
            if (toolName === 'ansible-galaxy') {
                return {
                    exitCode: 0,
                    stdout: 'noise\n{"broken": true,}\ncommunity.docker 3.4.5\n',
                    stderr: '',
                };
            }
            if (toolName === 'ade') {
                return { exitCode: 0, stdout: '{}', stderr: '' };
            }
            if (toolName === 'ansible-doc') {
                return { exitCode: 0, stdout: '{"all":{}}', stderr: '' };
            }
            return { exitCode: 1, stdout: '', stderr: '' };
        });
        const svc = CollectionsService.getInstance();
        const list = await svc.listInstalledCollections();
        expect(list.some((c) => c.name === 'community.docker' && c.version === '3.4.5')).toBe(true);
    });

    it('allows a metadata dump as large as the full ansible package produces', async () => {
        await CollectionsService.getInstance().forceRefresh();

        const call = runToolMock.mock.calls.find(([tool]) => tool === 'ansible-doc');
        const options = call?.[2] as { maxBuffer: number };
        expect(options.maxBuffer).toBeGreaterThan(160_000_000);
    });

    describe('failed loads', () => {
        const cacheFile = () =>
            path.join(tmpDir, '.cache', 'ansible-environments', 'collections-metadata.json');

        /**
         * Makes ansible-doc return the given result while ade keeps working.
         * @param result - Fields overriding a successful, empty ansible-doc result.
         */
        function mockAnsibleDoc(result: Record<string, unknown>): void {
            runToolMock.mockImplementation((toolName: string) =>
                toolName === 'ade'
                    ? { exitCode: 0, stdout: adeInspectStdout, stderr: '' }
                    : { exitCode: 0, stdout: '', stderr: '', ...result },
            );
        }

        it.each([
            ['truncated JSON', { stdout: ansibleDocMetadata.slice(0, -10) }],
            ['no JSON', { stdout: 'no json here' }],
            ['JSON without plugin data', { stdout: '{}' }],
            ['a non-zero exit code', { exitCode: 1, stderr: 'boom' }],
        ])('refresh does not load or cache %s', async (_name, result) => {
            mockAnsibleDoc(result);
            const svc = CollectionsService.getInstance();
            await svc.refresh();

            expect(svc.isLoaded()).toBe(false);
            expect(svc.isLoading()).toBe(false);
            expect(svc.getLoadError()).toContain('ansible-doc');
            expect(fs.existsSync(cacheFile())).toBe(false);
        });

        it('reports the cause without the surrounding Ansible warnings', async () => {
            mockAnsibleDoc({
                exitCode: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',
                stdout: '{ "all": {',
                stderr: 'stdout maxBuffer length exceeded\n[WARNING]: a\n[DEPRECATION WARNING]: b',
            });
            const svc = CollectionsService.getInstance();
            await svc.forceRefresh();

            expect(svc.getLoadError()).toBe('ansible-doc failed: stdout maxBuffer length exceeded');
        });

        it('forceRefresh keeps loaded data and its cache, then clears the error', async () => {
            const svc = CollectionsService.getInstance();
            await svc.forceRefresh();
            const cached = fs.readFileSync(cacheFile(), 'utf8');

            const working = runToolMock.getMockImplementation();
            mockAnsibleDoc({ stdout: '{ not valid json' });
            await svc.forceRefresh();

            expect(svc.getLoadError()).not.toBeNull();
            expect(svc.isLoaded()).toBe(true);
            expect(svc.listCollectionNames()).toEqual(['ansible.builtin']);
            expect(fs.readFileSync(cacheFile(), 'utf8')).toBe(cached);

            runToolMock.mockImplementation(working as () => unknown);
            await svc.forceRefresh();
            expect(svc.getLoadError()).toBeNull();
        });

        it('background refresh keeps cached data', async () => {
            await CollectionsService.getInstance().forceRefresh();
            const cached = fs.readFileSync(cacheFile(), 'utf8');
            resetCollectionsSingleton();

            mockAnsibleDoc({ stdout: '{ not valid json' });
            const svc = CollectionsService.getInstance();
            await svc.refresh();
            await vi.waitUntil(() => svc.getLoadError() !== null, { timeout: 3000 });

            expect(svc.listCollectionNames()).toEqual(['ansible.builtin']);
            expect(fs.readFileSync(cacheFile(), 'utf8')).toBe(cached);
        });

        it('same-count background refresh replaces the map and clears the error without a change event', async () => {
            const svc = CollectionsService.getInstance();
            await svc.forceRefresh();
            mockAnsibleDoc({ stdout: '{ not valid json' });
            await svc.forceRefresh();
            expect(svc.getLoadError()).not.toBeNull();

            mockAnsibleDoc({
                stdout: ansibleDocMetadata.replaceAll('builtin.copy', 'builtin.stat'),
            });
            await svc.refresh();
            const fromCache = svc.getCollections();
            const listener = vi.fn();
            (svc.onDidChange as (listener: () => void) => unknown)(listener);
            await vi.waitUntil(() => svc.getLoadError() === null, { timeout: 3000 });

            // PluginSearchIndex relies on the new map to notice the replaced data
            expect(svc.getCollections()).not.toBe(fromCache);
            expect(svc.getPlugins('ansible.builtin', 'module')[0].name).toBe('stat');
            expect(listener).not.toHaveBeenCalled();
        });

        it('refresh ignores an empty cache written by an earlier failed load', async () => {
            fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
            fs.writeFileSync(
                cacheFile(),
                JSON.stringify({ timestamp: new Date().toISOString(), collections: [] }),
            );
            const svc = CollectionsService.getInstance();
            await svc.refresh();

            expect(svc.listCollectionNames()).toEqual(['ansible.builtin']);
        });
    });

    it('persists collections-metadata.json cache with plugin docs after forceRefresh', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        const cacheFile = path.join(
            tmpDir,
            '.cache',
            'ansible-environments',
            'collections-metadata.json',
        );
        expect(fs.existsSync(cacheFile)).toBe(true);
        const raw = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as {
            collections: { name: string }[];
            pluginDocs: Record<string, { doc: { short_description: string } }>;
        };
        expect(Array.isArray(raw.collections)).toBe(true);
        expect(raw.collections.some((c) => c.name === 'ansible.builtin')).toBe(true);
        expect(raw.pluginDocs).toBeDefined();
        expect(raw.pluginDocs['ansible.builtin.copy:module']).toBeDefined();
        expect(raw.pluginDocs['ansible.builtin.copy:module'].doc.short_description).toBe(
            'Copy files to remote locations',
        );
    });

    it('refresh loads from disk cache immediately when file exists', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        resetCollectionsSingleton();
        const svc2 = CollectionsService.getInstance();
        const callsBefore = runToolMock.mock.calls.length;
        await svc2.refresh();
        expect(svc2.isLoaded()).toBe(true);
        expect(svc2.listCollectionNames()).toContain('ansible.builtin');
        // Background refresh uses CommandService after refresh() returns; wait so afterEach does not reset the mock mid-flight.
        await vi.waitUntil(() => runToolMock.mock.calls.length >= callsBefore + 2, {
            timeout: 3000,
        });
    });

    it('getPluginDocumentation returns cached docs without subprocess call', async () => {
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();

        const callsBefore = runToolMock.mock.calls.length;
        const doc = await svc.getPluginDocumentation('ansible.builtin.copy', 'module');

        expect(doc).not.toBeNull();
        if (!doc) {
            return;
        }
        expect(doc.doc?.short_description).toBe('Copy files to remote locations');
        expect(doc.doc?.author).toEqual(['Ansible Core Team']);
        expect(doc.examples).toContain('Copy file');
        expect(doc.return).toBeDefined();
        expect(doc.return?.dest).toMatchObject({ type: 'str', returned: 'success' });
        // No additional subprocess calls after forceRefresh
        expect(runToolMock.mock.calls.length).toBe(callsBefore);
    });

    it('getPluginDocumentation falls back to subprocess on cache miss', async () => {
        const fallbackPayload = {
            doc: { short_description: 'Fallback module' },
            examples: '- name: fallback',
        };
        runToolMock.mockImplementation((toolName: string, args: string[]) => {
            if (toolName === 'ansible-doc' && args.join(' ').includes('--metadata-dump')) {
                return { exitCode: 0, stdout: ansibleDocMetadata, stderr: '' };
            }
            if (toolName === 'ansible-doc') {
                return {
                    exitCode: 0,
                    stdout: JSON.stringify({ 'community.general.unknown_plugin': fallbackPayload }),
                    stderr: '',
                };
            }
            if (toolName === 'ade') {
                return { exitCode: 0, stdout: adeInspectStdout, stderr: '' };
            }
            return { exitCode: 1, stdout: '', stderr: '' };
        });

        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();

        const doc = await svc.getPluginDocumentation('community.general.unknown_plugin', 'module');
        expect(doc).not.toBeNull();
        if (!doc) {
            return;
        }
        expect(doc.doc?.short_description).toBe('Fallback module');
    });

    it('getPluginDocumentation subprocess fallback skips leading warnings', async () => {
        const fallbackPayload = {
            doc: { short_description: 'Warned module' },
            examples: '- name: warned',
        };
        runToolMock.mockImplementation((toolName: string, args: string[]) => {
            if (toolName === 'ansible-doc' && args.join(' ').includes('--metadata-dump')) {
                return { exitCode: 0, stdout: ansibleDocMetadata, stderr: '' };
            }
            if (toolName === 'ansible-doc') {
                return {
                    exitCode: 0,
                    stdout: `[WARNING]: some deprecation notice\nother noise\n${JSON.stringify({
                        'community.general.warned_plugin': fallbackPayload,
                    })}`,
                    stderr: '',
                };
            }
            if (toolName === 'ade') {
                return { exitCode: 0, stdout: adeInspectStdout, stderr: '' };
            }
            return { exitCode: 1, stdout: '', stderr: '' };
        });

        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();

        const doc = await svc.getPluginDocumentation('community.general.warned_plugin', 'module');
        expect(doc).not.toBeNull();
        if (!doc) {
            return;
        }
        expect(doc.doc?.short_description).toBe('Warned module');
    });

    it('getPluginDocumentation returns null when subprocess stdout has no JSON', async () => {
        runToolMock.mockImplementation((toolName: string, args: string[]) => {
            if (toolName === 'ansible-doc' && args.join(' ').includes('--metadata-dump')) {
                return { exitCode: 0, stdout: ansibleDocMetadata, stderr: '' };
            }
            if (toolName === 'ansible-doc') {
                return { exitCode: 0, stdout: 'no json here', stderr: '' };
            }
            if (toolName === 'ade') {
                return { exitCode: 0, stdout: adeInspectStdout, stderr: '' };
            }
            return { exitCode: 1, stdout: '', stderr: '' };
        });
        const svc = CollectionsService.getInstance();
        await svc.forceRefresh();
        // Request a plugin NOT in the metadata-dump to trigger subprocess fallback
        const doc = await svc.getPluginDocumentation('community.missing.plugin', 'module');
        expect(doc).toBeNull();
    });

    it('isInVSCode is false in test (standalone) environment', () => {
        expect(CollectionsService.getInstance().isInVSCode()).toBe(false);
    });
});
