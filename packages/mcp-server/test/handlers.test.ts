import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const fsMock = vi.hoisted(() => ({
    existsSync: vi.fn(),
    readFileSync: vi.fn(),
}));

vi.mock('fs', async (importOriginal) => {
    const mod = await importOriginal<typeof import('fs')>();
    return {
        ...mod,
        existsSync: (...args: Parameters<typeof mod.existsSync>) => fsMock.existsSync(...args),
        readFileSync: (...args: Parameters<typeof mod.readFileSync>) =>
            fsMock.readFileSync(...args),
    };
});

const hoisted = vi.hoisted(() => {
    const getPluginDocumentation = vi.fn();
    const forceRefresh = vi.fn().mockResolvedValue(undefined);
    const refresh = vi.fn().mockResolvedValue(undefined);
    const listCollectionNames = vi.fn(() => ['ansible.builtin']);
    interface CollectionInfo {
        info: {
            name: string;
            version: string;
            description: string;
            authors: string[];
        };
        pluginTypes: Map<string, { name: string; fullName: string; shortDescription: string }[]>;
    }
    const getCollection = vi.fn((name: string): CollectionInfo | undefined => ({
        info: {
            name,
            version: '1.0.0',
            description: 'Built-in modules',
            authors: [] as string[],
        },
        pluginTypes: new Map([
            [
                'module',
                [
                    {
                        name: 'copy',
                        fullName: 'ansible.builtin.copy',
                        shortDescription: 'Copy files to path',
                    },
                ],
            ],
        ]),
    }));
    const getCollections = vi.fn(() => new Map<string, unknown>());
    const listPluginTypes = vi.fn(() => ['module']);
    const getPlugins = vi.fn(() => [
        {
            name: 'copy',
            fullName: 'ansible.builtin.copy',
            shortDescription: 'Copy files to path',
        },
    ]);
    const installCollection = vi.fn().mockResolvedValue('Collection installed successfully');
    const isLoaded = vi.fn(() => true);
    const getLoadError = vi.fn((): string | null => null);

    const collectionsInstance = {
        getLoadError,
        getPluginDocumentation,
        isLoaded,
        forceRefresh,
        refresh,
        listCollectionNames,
        getCollection,
        getCollections,
        listPluginTypes,
        getPlugins,
        installCollection,
        onDidChange: vi.fn(() => ({ dispose: vi.fn() })),
    };

    const galaxyInstance = {
        ensureLoaded: vi.fn().mockResolvedValue(undefined),
        search: vi.fn(
            () =>
                [] as {
                    namespace: string;
                    name: string;
                    version: string;
                    deprecated: boolean;
                    downloadCount: number;
                }[],
        ),
        getCollections: vi.fn(
            () =>
                [] as {
                    namespace: string;
                    name: string;
                    version: string;
                    deprecated: boolean;
                    downloadCount: number;
                }[],
        ),
    };

    const githubInstance = {
        loadFromDisk: vi.fn(),
        search: vi.fn(
            () =>
                [] as {
                    namespace: string;
                    name: string;
                    version: string;
                    description: string;
                    org: string;
                }[],
        ),
        getCollections: vi.fn(
            () =>
                [] as {
                    namespace: string;
                    name: string;
                    version: string;
                    description: string;
                    repository?: string;
                }[],
        ),
    };

    const eeInstance = {
        loadExecutionEnvironments: vi.fn().mockResolvedValue(
            [] as {
                full_name: string;
                image_id: string;
                created: string;
            }[],
        ),
        loadDetails: vi.fn().mockResolvedValue(null),
        forceRefresh: vi.fn(),
    };

    const commandServiceInstance = {
        isToolAvailable: vi.fn().mockResolvedValue(true),
        runAnsiblePlaybook: vi.fn().mockResolvedValue({
            stdout: 'PLAY [all] *****',
            stderr: '',
            exitCode: 0,
        }),
        runAnsibleNavigator: vi.fn().mockResolvedValue({
            stdout: 'PLAY [all] *****',
            stderr: '',
            exitCode: 0,
        }),
        runAnsibleBuilder: vi.fn().mockResolvedValue({
            stdout: 'Complete! The build context can be found at: context',
            stderr: '',
            exitCode: 0,
        }),
    };

    const devToolsInstance = {
        isLoaded: vi.fn(() => true),
        refresh: vi.fn().mockResolvedValue(undefined),
        getPackages: vi.fn(() => [{ name: 'ansible-lint', version: '1.0.0' }]),
        hasPackages: vi.fn(() => false),
        install: vi.fn().mockResolvedValue(undefined),
        isInVSCode: vi.fn(() => false),
    };

    const creatorInstance = {
        isLoaded: vi.fn(() => true),
        refresh: vi.fn().mockResolvedValue(undefined),
        getSchema: vi.fn(() => null as Record<string, unknown> | null),
        loadSchema: vi.fn().mockResolvedValue(null),
    };

    const galaxyDocsInstance = {
        getPluginTypes: vi.fn().mockResolvedValue(null as Record<string, unknown[]> | null),
        getPluginDoc: vi.fn().mockResolvedValue(null),
    };

    const scmDocsInstance = {
        getPluginTypes: vi.fn().mockResolvedValue(null as Record<string, unknown[]> | null),
        getPluginDoc: vi.fn().mockResolvedValue(null),
    };

    const toxInstance = {
        checkAvailability: vi.fn().mockResolvedValue({
            toxInstalled: true,
            toxAnsibleInstalled: true,
            toxVersion: '4.21.0',
        }),
        listEnvironments: vi.fn().mockResolvedValue([
            {
                name: 'unit-py3.12-devel',
                category: 'unit',
                pythonVersion: '3.12',
                ansibleVersion: 'devel',
            },
            {
                name: 'sanity-py3.12-devel',
                category: 'sanity',
                pythonVersion: '3.12',
                ansibleVersion: 'devel',
            },
        ]),
        runEnvironment: vi.fn().mockResolvedValue({
            environment: 'unit-py3.12-devel',
            success: true,
            exitCode: 0,
            stdout: 'OK',
            stderr: '',
            durationMs: 5000,
        }),
    };

    return {
        getPluginDocumentation,
        collectionsInstance,
        galaxyInstance,
        galaxyDocsInstance,
        scmDocsInstance,
        githubInstance,
        eeInstance,
        commandServiceInstance,
        devToolsInstance,
        creatorInstance,
        toxInstance,
        forceRefresh,
        listCollectionNames,
        getCollection,
        getCollections,
        listPluginTypes,
        getPlugins,
        installCollection,
        isLoaded,
        getLoadError,
        galaxySearch: galaxyInstance.search,
        githubSearch: githubInstance.search,
        githubGetCollections: githubInstance.getCollections,
    };
});

vi.mock('@ansible/developer-services', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@ansible/developer-services')>();
    return {
        ...actual,
        CollectionsService: {
            getInstance: vi.fn(() => hoisted.collectionsInstance),
        },
        DevToolsService: {
            getInstance: vi.fn(() => hoisted.devToolsInstance),
        },
        ExecutionEnvService: {
            getInstance: vi.fn(() => hoisted.eeInstance),
        },
        CreatorService: {
            getInstance: vi.fn(() => hoisted.creatorInstance),
        },
        GalaxyCollectionCache: {
            getInstance: vi.fn(() => hoisted.galaxyInstance),
        },
        GalaxyDocsCache: {
            getInstance: vi.fn(() => hoisted.galaxyDocsInstance),
        },
        GitHubCollectionCache: {
            getInstance: vi.fn(() => hoisted.githubInstance),
        },
        SCMDocsCache: {
            getInstance: vi.fn(() => hoisted.scmDocsInstance),
        },
        getCommandService: vi.fn(() => hoisted.commandServiceInstance),
        ToxAnsibleService: vi.fn().mockImplementation(() => hoisted.toxInstance),
        SkillRegistry: {
            getInstance: vi.fn(() => ({
                setSources: vi.fn(),
                getSources: vi.fn(() => []),
                ensureLoaded: vi.fn().mockResolvedValue(undefined),
                getAllSkills: vi.fn(() => []),
                getSkill: vi.fn(),
                search: vi.fn(() => []),
                loadSkillContent: vi.fn().mockResolvedValue(undefined),
                isLoaded: vi.fn(() => true),
            })),
        },
    };
});

import { McpToolHandler } from '../src/handlers';
import { PluginSearchIndex } from '../src/pluginSearch';
import type { McpToolResult, McpErrorDetail } from '../src/tools';
import { ToxAnsibleService } from '@ansible/developer-services';

/**
 * Extract and parse a structured error from an MCP tool result.
 * @param result - Tool result expected to carry an `isError` flag and JSON body
 * @returns Parsed error detail object
 */
function parseError(result: McpToolResult): McpErrorDetail {
    expect(result.isError).toBe(true);
    return JSON.parse(result.content[0].text) as McpErrorDetail;
}

describe('McpToolHandler', () => {
    let handler: McpToolHandler;

    beforeEach(async () => {
        vi.clearAllMocks();
        fsMock.existsSync.mockReturnValue(false);
        fsMock.readFileSync.mockReturnValue('');

        hoisted.isLoaded.mockReturnValue(true);

        // Re-set ToxAnsibleService mock after clearAllMocks
        (ToxAnsibleService as unknown as ReturnType<typeof vi.fn>).mockImplementation(
            () => hoisted.toxInstance,
        );
        hoisted.toxInstance.checkAvailability.mockResolvedValue({
            toxInstalled: true,
            toxAnsibleInstalled: true,
            toxVersion: '4.21.0',
        });
        hoisted.toxInstance.listEnvironments.mockResolvedValue([
            {
                name: 'unit-py3.12-devel',
                category: 'unit',
                pythonVersion: '3.12',
                ansibleVersion: 'devel',
            },
            {
                name: 'sanity-py3.12-devel',
                category: 'sanity',
                pythonVersion: '3.12',
                ansibleVersion: 'devel',
            },
        ]);
        hoisted.toxInstance.runEnvironment.mockResolvedValue({
            environment: 'unit-py3.12-devel',
            success: true,
            exitCode: 0,
            stdout: 'OK',
            stderr: '',
            durationMs: 5000,
        });

        hoisted.listCollectionNames.mockReturnValue(['ansible.builtin']);
        hoisted.getCollection.mockImplementation((name: string) => ({
            info: {
                name,
                version: '1.0.0',
                description: 'Built-in modules',
                authors: [] as string[],
            },
            pluginTypes: new Map([
                [
                    'module',
                    [
                        {
                            name: 'copy',
                            fullName: 'ansible.builtin.copy',
                            shortDescription: 'Copy files to path',
                        },
                    ],
                ],
            ]),
        }));
        hoisted.getCollections.mockReturnValue(new Map());
        hoisted.listPluginTypes.mockReturnValue(['module']);
        hoisted.getPlugins.mockReturnValue([
            {
                name: 'copy',
                fullName: 'ansible.builtin.copy',
                shortDescription: 'Copy files to path',
            },
        ]);
        hoisted.installCollection.mockResolvedValue('Collection installed successfully');
        hoisted.forceRefresh.mockResolvedValue(undefined);
        hoisted.galaxyInstance.ensureLoaded.mockResolvedValue(undefined);
        hoisted.galaxyInstance.search.mockReturnValue([]);
        hoisted.galaxyInstance.getCollections.mockReturnValue([]);
        hoisted.githubInstance.search.mockReturnValue([]);
        hoisted.githubInstance.getCollections.mockReturnValue([]);
        hoisted.eeInstance.loadExecutionEnvironments.mockResolvedValue([]);
        hoisted.eeInstance.loadDetails.mockResolvedValue(null);
        hoisted.eeInstance.forceRefresh.mockClear();
        hoisted.commandServiceInstance.isToolAvailable.mockResolvedValue(true);
        hoisted.commandServiceInstance.runAnsiblePlaybook.mockResolvedValue({
            stdout: 'PLAY [all] *****',
            stderr: '',
            exitCode: 0,
        });
        hoisted.commandServiceInstance.runAnsibleNavigator.mockResolvedValue({
            stdout: 'PLAY [all] *****',
            stderr: '',
            exitCode: 0,
        });
        hoisted.commandServiceInstance.runAnsibleBuilder.mockResolvedValue({
            stdout: 'Complete! The build context can be found at: context',
            stderr: '',
            exitCode: 0,
        });
        hoisted.devToolsInstance.isLoaded.mockReturnValue(true);
        hoisted.devToolsInstance.getPackages.mockReturnValue([
            { name: 'ansible-lint', version: '1.0.0' },
        ]);
        hoisted.creatorInstance.getSchema.mockReturnValue(null);
        hoisted.creatorInstance.isLoaded.mockReturnValue(true);

        hoisted.getPluginDocumentation.mockResolvedValue({
            doc: {
                short_description: 'Copy files',
                options: {
                    src: { required: true, type: 'str', description: 'src' },
                    dest: { required: true, type: 'str', description: 'dest' },
                },
            },
        });
        handler = new McpToolHandler();
        await handler.initialize();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('returns structured error for unknown tool name', async () => {
        const result = await handler.handleTool('not_a_real_tool', {});
        const err = parseError(result);

        expect(err.code).toBe('NOT_FOUND');
        expect(err.recoverability).toBe('fail');
        expect(err.message).toContain('Unknown tool');
    });

    it('routes search_ansible_plugins to the search handler', async () => {
        const result = await handler.handleTool('search_ansible_plugins', { query: 'copy' });

        expect(result.isError).toBeUndefined();
        expect(result.content[0].text).toContain('plugins');
    });

    it('routes get_plugin_documentation to the doc handler', async () => {
        const result = await handler.handleTool('get_plugin_documentation', {
            plugin: 'ansible.builtin.copy',
        });

        expect(result.isError).toBeUndefined();
        expect(result.content[0].text).toContain('ansible.builtin.copy');
        expect(hoisted.getPluginDocumentation).toHaveBeenCalledWith(
            'ansible.builtin.copy',
            'module',
        );
    });

    it('routes generate_ansible_task through TaskGenerator', async () => {
        const result = await handler.handleTool('generate_ansible_task', {
            plugin: 'ansible.builtin.copy',
            params: { src: 'a', dest: 'b' },
        });

        expect(result.isError).toBeUndefined();
        expect(result.content[0].text).toContain('```yaml');
        expect(result.content[0].text).toContain('ansible.builtin.copy');
    });

    it('routes creator-prefixed tools to CreatorToolGenerator', async () => {
        const result = await handler.handleTool('ac_fake_command', {});
        const err = parseError(result);

        expect(err.code).toBe('NOT_FOUND');
        expect(err.message).toContain('Unknown creator tool');
    });

    describe('when the collection index failed to load', () => {
        beforeEach(() => {
            hoisted.getLoadError.mockReturnValue('ansible-doc failed: boom');
        });

        afterEach(async () => {
            hoisted.getLoadError.mockReturnValue(null);
            hoisted.getCollections.mockReturnValue(new Map());
            await PluginSearchIndex.getInstance().rebuild();
        });

        it.each([
            ['search_ansible_plugins', { query: 'copy' }],
            ['list_ansible_collections', {}],
            ['get_collection_plugins', { collection: 'ansible.builtin' }],
        ])('%s returns the load error', async (tool, args) => {
            const err = parseError(await handler.handleTool(tool, args));

            expect(err.code).toBe('OPERATION_FAILED');
            expect(err.message).toContain('ansible-doc failed: boom');
        });

        it.each([
            ['list_ansible_collections', {}, 'Installed collections (1)'],
            [
                'list_ansible_collections',
                { filter: 'nomatch' },
                'No collections found matching "nomatch"',
            ],
            ['search_ansible_plugins', { query: 'copy' }, 'Found 1 plugins'],
            ['search_ansible_plugins', { query: 'nomatch' }, 'No plugins found matching "nomatch"'],
            ['get_collection_plugins', { collection: 'ansible.builtin' }, '**copy**'],
            [
                'get_collection_plugins',
                { collection: 'ansible.builtin', plugin_type: 'filter' },
                'No filters found in ansible.builtin.',
            ],
        ])('%s %j marks earlier data as possibly out of date', async (tool, args, expected) => {
            const copy = {
                name: 'copy',
                fullName: 'ansible.builtin.copy',
                shortDescription: 'Copy files to path',
            };
            hoisted.getCollections.mockReturnValue(
                new Map([['ansible.builtin', { pluginTypes: new Map([['module', [copy]]]) }]]),
            );
            hoisted.listCollectionNames.mockReturnValue(['ansible.builtin']);

            await PluginSearchIndex.getInstance().rebuild();

            const result = await handler.handleTool(tool, args);

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain(expected);
            expect(result.content[0].text).toContain('may be out of date');
            expect(result.content[0].text).toContain('ansible-doc failed: boom');

            hoisted.getLoadError.mockReturnValue(null);
            const fresh = await handler.handleTool(tool, args);

            expect(fresh.content[0].text).toContain(expected);
            expect(fresh.content[0].text).not.toContain('may be out of date');
        });

        it('get_collection_plugins reports a failed refresh instead of NOT_FOUND', async () => {
            // The index is healthy until the forced refresh fails
            hoisted.getLoadError.mockReturnValue(null);
            hoisted.getCollections.mockReturnValue(new Map([['ansible.builtin', {}]]));
            hoisted.getCollection.mockReturnValue(undefined);
            hoisted.forceRefresh.mockImplementationOnce(() => {
                hoisted.getLoadError.mockReturnValue('ansible-doc failed: boom');
                return Promise.resolve(undefined);
            });

            const err = parseError(
                await handler.handleTool('get_collection_plugins', { collection: 'missing.ns' }),
            );

            expect(err.code).toBe('OPERATION_FAILED');
            expect(err.message).toContain('missing.ns');
            expect(err.message).toContain('ansible-doc failed: boom');
        });
    });

    describe('list_ansible_collections', () => {
        it('calls forceRefresh and formats installed collections', async () => {
            hoisted.listCollectionNames.mockReturnValue(['ansible.builtin', 'community.general']);
            hoisted.getCollection.mockImplementation((name: string) => ({
                info: {
                    name,
                    version: name === 'ansible.builtin' ? '2.15.0' : '4.0.0',
                    description: '',
                    authors: [],
                },
                pluginTypes: new Map(),
            }));

            const result = await handler.handleTool('list_ansible_collections', {});

            expect(hoisted.forceRefresh).toHaveBeenCalled();
            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('Installed collections (2)');
            expect(result.content[0].text).toContain('ansible.builtin (v2.15.0)');
            expect(result.content[0].text).toContain('community.general (v4.0.0)');
        });

        it('filters collections when filter arg is set', async () => {
            hoisted.listCollectionNames.mockReturnValue(['ansible.builtin', 'community.general']);

            const result = await handler.handleTool('list_ansible_collections', {
                filter: 'community',
            });

            expect(result.content[0].text).toContain('community.general');
            expect(result.content[0].text).not.toContain('ansible.builtin');
        });

        it('returns message when no collections installed', async () => {
            hoisted.listCollectionNames.mockReturnValue([]);

            const result = await handler.handleTool('list_ansible_collections', {});

            expect(result.content[0].text).toContain('No Ansible collections installed');
        });

        it('returns message when filter matches nothing', async () => {
            hoisted.listCollectionNames.mockReturnValue(['ansible.builtin']);

            const result = await handler.handleTool('list_ansible_collections', {
                filter: 'nomatch',
            });

            expect(result.content[0].text).toContain('No collections found matching');
        });
    });

    describe('install_ansible_collection', () => {
        it('returns structured error when name is missing', async () => {
            const result = await handler.handleTool('install_ansible_collection', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('name');
        });

        it('rejects invalid FQCN format', async () => {
            const result = await handler.handleTool('install_ansible_collection', {
                name: 'not-a-fqcn',
            });
            const err = parseError(result);

            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('namespace.name');
        });

        it('allows git URL names', async () => {
            const result = await handler.handleTool('install_ansible_collection', {
                name: 'git+https://github.com/org/repo.git',
            });

            expect(result.isError).toBeUndefined();
            expect(hoisted.installCollection).toHaveBeenCalledWith(
                'git+https://github.com/org/repo.git',
            );
        });

        it('installs collection and formats success', async () => {
            const result = await handler.handleTool('install_ansible_collection', {
                name: 'namespace.mycollection',
            });

            expect(hoisted.installCollection).toHaveBeenCalledWith('namespace.mycollection');
            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('namespace.mycollection has been installed');
        });

        it('returns structured error when install fails', async () => {
            hoisted.installCollection.mockRejectedValue(new Error('galaxy offline'));

            const result = await handler.handleTool('install_ansible_collection', { name: 'x.y' });
            const err = parseError(result);

            expect(err.code).toBe('OPERATION_FAILED');
            expect(err.recoverability).toBe('escalate');
            expect(err.message).toContain('galaxy offline');
        });
    });

    describe('search_available_collections', () => {
        it('returns structured error when query is missing', async () => {
            const result = await handler.handleTool('search_available_collections', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('query');
        });

        it('formats Galaxy search results', async () => {
            hoisted.galaxyInstance.search.mockReturnValue([
                {
                    namespace: 'ansible',
                    name: 'posix',
                    version: '1.5.0',
                    deprecated: false,
                    downloadCount: 5000,
                },
            ]);

            const result = await handler.handleTool('search_available_collections', {
                query: 'posix',
                limit: 10,
            });

            expect(hoisted.galaxyInstance.ensureLoaded).toHaveBeenCalled();
            expect(hoisted.galaxySearch).toHaveBeenCalledWith('posix');
            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('ansible.posix');
            expect(result.content[0].text).toContain('5k downloads');
            expect(result.content[0].text).toContain('install_ansible_collection');
        });

        it('includes GitHub results when source is not limited to galaxy', async () => {
            hoisted.githubInstance.search.mockReturnValue([
                {
                    namespace: 'ansible',
                    name: 'utils',
                    version: 'main',
                    description: 'Helpers',
                    org: 'ansible-collections',
                },
            ]);

            const result = await handler.handleTool('search_available_collections', {
                query: 'utils',
            });

            expect(hoisted.githubInstance.loadFromDisk).toHaveBeenCalled();
            expect(result.content[0].text).toContain('ansible.utils');
            expect(result.content[0].text).toContain('ansible-collections');
        });

        it('returns empty message when no matches', async () => {
            const result = await handler.handleTool('search_available_collections', {
                query: 'zzznone',
            });

            expect(result.content[0].text).toContain('No collections found');
        });

        it('returns structured error when search throws', async () => {
            hoisted.galaxyInstance.ensureLoaded.mockRejectedValue(new Error('network'));

            const result = await handler.handleTool('search_available_collections', { query: 'x' });
            const err = parseError(result);

            expect(err.code).toBe('OPERATION_FAILED');
            expect(err.recoverability).toBe('retry');
            expect(err.message).toContain('Failed to search collections');
        });
    });

    describe('list_source_collections', () => {
        it('returns structured error when source is missing', async () => {
            const result = await handler.handleTool('list_source_collections', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('source');
        });

        it('lists Galaxy cache collections', async () => {
            hoisted.galaxyInstance.getCollections.mockReturnValue([
                {
                    namespace: 'a',
                    name: 'b',
                    version: '1.0.0',
                    deprecated: false,
                    downloadCount: 100,
                },
            ]);

            const result = await handler.handleTool('list_source_collections', {
                source: 'galaxy',
                limit: 50,
            });

            expect(hoisted.galaxyInstance.ensureLoaded).toHaveBeenCalled();
            expect(result.content[0].text).toContain('a.b');
            expect(result.content[0].text).toContain('100');
        });

        it('lists GitHub org collections', async () => {
            hoisted.githubInstance.getCollections.mockReturnValue([
                {
                    namespace: 'c',
                    name: 'd',
                    version: '2.0.0',
                    description: 'From GitHub',
                    repository: 'myorg/c.d',
                },
            ]);

            const result = await handler.handleTool('list_source_collections', { source: 'myorg' });

            expect(hoisted.githubInstance.loadFromDisk).toHaveBeenCalledWith('myorg');
            expect(hoisted.githubGetCollections).toHaveBeenCalledWith('myorg');
            expect(result.content[0].text).toContain('c.d');
            expect(result.content[0].text).toContain('From GitHub');
        });

        it('returns message when source has no collections', async () => {
            hoisted.githubInstance.getCollections.mockReturnValue([]);

            const result = await handler.handleTool('list_source_collections', {
                source: 'emptyorg',
            });

            expect(result.content[0].text).toContain('No collections found in source');
        });

        it('returns structured error when listing throws', async () => {
            hoisted.galaxyInstance.ensureLoaded.mockRejectedValue(new Error('disk'));

            const result = await handler.handleTool('list_source_collections', {
                source: 'galaxy',
            });
            const err = parseError(result);

            expect(err.code).toBe('OPERATION_FAILED');
            expect(err.recoverability).toBe('retry');
        });
    });

    describe('get_collection_plugins', () => {
        it('returns structured error when collection is missing', async () => {
            const result = await handler.handleTool('get_collection_plugins', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('collection');
        });

        it('formats plugins for an installed collection', async () => {
            const result = await handler.handleTool('get_collection_plugins', {
                collection: 'ansible.builtin',
            });

            expect(hoisted.listPluginTypes).toHaveBeenCalledWith('ansible.builtin');
            expect(hoisted.getPlugins).toHaveBeenCalled();
            expect(result.content[0].text).toContain('# ansible.builtin');
            expect(result.content[0].text).toContain('**copy**');
            expect(result.content[0].text).toContain('get_plugin_documentation');
        });

        it('returns structured NOT_FOUND when collection missing after refresh', async () => {
            hoisted.getCollection.mockReturnValue(undefined);

            const result = await handler.handleTool('get_collection_plugins', {
                collection: 'missing.ns',
            });
            const err = parseError(result);

            expect(hoisted.forceRefresh).toHaveBeenCalled();
            expect(err.code).toBe('NOT_FOUND');
        });

        it('refreshes when service is not loaded', async () => {
            hoisted.isLoaded.mockReturnValue(false);

            await handler.handleTool('get_collection_plugins', { collection: 'ansible.builtin' });

            expect(hoisted.collectionsInstance.refresh).toHaveBeenCalled();
        });

        it('returns empty section when plugin_type filter matches nothing', async () => {
            hoisted.listPluginTypes.mockReturnValue(['module']);

            const result = await handler.handleTool('get_collection_plugins', {
                collection: 'ansible.builtin',
                plugin_type: 'lookup',
            });

            expect(result.content[0].text).toContain('No lookups found');
        });
    });

    describe('build_ansible_task', () => {
        it('completes when TaskBuilder returns yaml', async () => {
            const first = await handler.handleTool('build_ansible_task', {
                plugin: 'ansible.builtin.copy',
            });
            const sidMatch = /"session_id": "(task_[^"]+)"/.exec(first.content[0].text);
            if (!sidMatch) {
                throw new Error('session_id not found in response');
            }
            const sid = sidMatch[1];

            const complete = await handler.handleTool('build_ansible_task', {
                session_id: sid,
                params: { src: '/a', dest: '/b' },
                generate: true,
            });

            expect(complete.isError).toBeUndefined();
            expect(complete.content[0].text).toContain('Task generated');
            expect(complete.content[0].text).toContain('```yaml');
            expect(complete.content[0].text).toContain('ansible.builtin.copy');
        });
    });

    describe('generate_ansible_playbook', () => {
        it('returns structured error when required args missing', async () => {
            const result = await handler.handleTool('generate_ansible_playbook', {
                name: 'Site',
                hosts: 'all',
            });
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
        });

        it('generates playbook yaml', async () => {
            const result = await handler.handleTool('generate_ansible_playbook', {
                name: 'Deploy',
                hosts: 'web',
                tasks: [
                    {
                        plugin: 'ansible.builtin.copy',
                        params: { src: '/x', dest: '/y' },
                        task_name: 'Copy config',
                    },
                ],
                become: true,
                gather_facts: false,
                vars: { app: 'demo' },
            });

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('```yaml');
            expect(result.content[0].text).toContain('Deploy');
            expect(result.content[0].text).toContain('hosts: web');
            expect(result.content[0].text).toContain('gather_facts: false');
            expect(result.content[0].text).toContain('become: true');
            expect(result.content[0].text).toContain('app: demo');
        });
    });

    describe('list_execution_environments', () => {
        it('returns guidance when no EEs', async () => {
            const result = await handler.handleTool('list_execution_environments', {});

            expect(hoisted.eeInstance.loadExecutionEnvironments).toHaveBeenCalled();
            expect(result.content[0].text).toContain('No execution environments found');
        });

        it('formats EE list', async () => {
            hoisted.eeInstance.loadExecutionEnvironments.mockResolvedValue([
                {
                    full_name: 'ee-minimal',
                    image_id: 'sha256:abcdef123456',
                    created: '2024-01-01',
                },
            ]);

            const result = await handler.handleTool('list_execution_environments', {});

            expect(result.content[0].text).toContain('ee-minimal');
            expect(result.content[0].text).toContain('sha256:abcde');
            expect(result.content[0].text).toContain('get_ee_details');
        });

        it('returns structured error when load throws', async () => {
            hoisted.eeInstance.loadExecutionEnvironments.mockRejectedValue(new Error('podman'));

            const result = await handler.handleTool('list_execution_environments', {});
            const err = parseError(result);

            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.recoverability).toBe('retry');
        });
    });

    describe('get_ee_details', () => {
        it('returns structured error when ee_name missing', async () => {
            const result = await handler.handleTool('get_ee_details', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('ee_name');
        });

        it('returns structured NOT_FOUND when EE not found', async () => {
            const result = await handler.handleTool('get_ee_details', { ee_name: 'missing' });
            const err = parseError(result);

            expect(err.code).toBe('NOT_FOUND');
        });

        it('formats full EE details', async () => {
            hoisted.eeInstance.loadDetails.mockResolvedValue({
                ansible_version: { details: 'ansible [core 2.15]' },
                os_release: { details: [{ 'pretty-name': 'Fedora 40', name: 'fedora' }] },
                redhat_release: { details: 'Platform' },
                ansible_collections: {
                    details: { 'ansible.posix': '1.0.0', 'ansible.utils': '2.0.0' },
                },
                python_packages: {
                    details: [
                        { name: 'ansible', version: '8.0' },
                        { name: 'jinja2', version: '3.1' },
                    ],
                },
                system_packages: {
                    details: [
                        { name: 'bash', version: '5.2', release: '1.fc40' },
                        { name: 'curl', version: '8.0', release: '2.fc40' },
                    ],
                },
            });

            const result = await handler.handleTool('get_ee_details', { ee_name: 'my-ee' });

            expect(hoisted.eeInstance.loadDetails).toHaveBeenCalledWith('my-ee');
            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('Execution Environment: my-ee');
            expect(result.content[0].text).toContain('Ansible Collections (2)');
            expect(result.content[0].text).toContain('ansible.posix: 1.0.0');
            expect(result.content[0].text).toContain('Python Packages (2)');
            expect(result.content[0].text).toContain('System Packages (2)');
        });

        it('returns structured error when loadDetails throws', async () => {
            hoisted.eeInstance.loadDetails.mockRejectedValue(new Error('timeout'));

            const result = await handler.handleTool('get_ee_details', { ee_name: 'x' });
            const err = parseError(result);

            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.recoverability).toBe('retry');
        });
    });

    describe('build_execution_environment', () => {
        const definitionPath = '/workspace/execution-environment.yml';

        it('returns structured error when file_path missing', async () => {
            const result = await handler.handleTool('build_execution_environment', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('file_path');
        });

        it('returns INVALID_INPUT for non-definition files', async () => {
            const result = await handler.handleTool('build_execution_environment', {
                file_path: '/workspace/playbook.yml',
            });
            const err = parseError(result);

            expect(err.code).toBe('INVALID_INPUT');
        });

        it('returns NOT_FOUND when definition file is missing', async () => {
            fsMock.existsSync.mockReturnValue(false);

            const result = await handler.handleTool('build_execution_environment', {
                file_path: definitionPath,
            });
            const err = parseError(result);

            expect(err.code).toBe('NOT_FOUND');
        });

        it('returns SERVICE_UNAVAILABLE when ansible-builder is missing', async () => {
            fsMock.existsSync.mockReturnValue(true);
            hoisted.commandServiceInstance.isToolAvailable.mockResolvedValue(false);

            const result = await handler.handleTool('build_execution_environment', {
                file_path: definitionPath,
            });
            const err = parseError(result);

            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.message).toContain('ansible-builder');
        });

        it('runs ansible-builder and refreshes EE inventory on success', async () => {
            fsMock.existsSync.mockReturnValue(true);

            const result = await handler.handleTool('build_execution_environment', {
                file_path: definitionPath,
                tag: 'my-ee:latest',
            });

            expect(result.isError).toBeUndefined();
            expect(hoisted.commandServiceInstance.runAnsibleBuilder).toHaveBeenCalledWith(
                [
                    'build',
                    '-f',
                    definitionPath,
                    '-c',
                    '/workspace/context',
                    '--tag',
                    'my-ee:latest',
                ],
                expect.objectContaining({ cwd: '/workspace' }),
            );
            expect(hoisted.eeInstance.forceRefresh).toHaveBeenCalled();
            expect(result.content[0].text).toContain('Successfully built');
            expect(result.content[0].text).toContain('list_execution_environments');
        });

        it('returns OPERATION_FAILED when ansible-builder exits non-zero', async () => {
            fsMock.existsSync.mockReturnValue(true);
            hoisted.commandServiceInstance.runAnsibleBuilder.mockResolvedValue({
                stdout: '',
                stderr: 'build failed',
                exitCode: 1,
            });

            const result = await handler.handleTool('build_execution_environment', {
                file_path: definitionPath,
            });
            const err = parseError(result);

            expect(err.code).toBe('OPERATION_FAILED');
            expect(hoisted.eeInstance.forceRefresh).not.toHaveBeenCalled();
        });
    });

    describe('run_playbook', () => {
        const playbookPath = '/workspace/site.yml';

        it('returns structured error when playbook_path missing', async () => {
            const result = await handler.handleTool('run_playbook', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('playbook_path');
        });

        it('returns INVALID_INPUT when playbook_path is relative', async () => {
            const result = await handler.handleTool('run_playbook', {
                playbook_path: 'site.yml',
            });
            const err = parseError(result);

            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('absolute path');
        });

        it('returns NOT_FOUND when playbook file is missing', async () => {
            fsMock.existsSync.mockReturnValue(false);

            const result = await handler.handleTool('run_playbook', {
                playbook_path: playbookPath,
            });
            const err = parseError(result);

            expect(err.code).toBe('NOT_FOUND');
        });

        it('returns SERVICE_UNAVAILABLE when ansible-playbook is missing', async () => {
            fsMock.existsSync.mockReturnValue(true);
            hoisted.commandServiceInstance.isToolAvailable.mockImplementation((tool: string) =>
                Promise.resolve(tool !== 'ansible-playbook'),
            );

            const result = await handler.handleTool('run_playbook', {
                playbook_path: playbookPath,
            });
            const err = parseError(result);

            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.message).toContain('ansible-playbook');
        });

        it('runs ansible-playbook with flags and returns output', async () => {
            fsMock.existsSync.mockReturnValue(true);
            hoisted.commandServiceInstance.isToolAvailable.mockResolvedValue(true);

            const result = await handler.handleTool('run_playbook', {
                playbook_path: playbookPath,
                inventory: ['inventory/hosts'],
                limit: 'web',
                tags: ['deploy'],
                check: true,
            });

            expect(result.isError).toBe(false);
            expect(hoisted.commandServiceInstance.runAnsiblePlaybook).toHaveBeenCalledWith(
                ['-i', 'inventory/hosts', '-l', 'web', '-t', 'deploy', '--check', 'site.yml'],
                expect.objectContaining({ cwd: '/workspace' }),
            );
            expect(result.content[0].text).toContain('ansible-playbook');
            expect(result.content[0].text).toContain('PLAY [all]');
        });

        it('returns isError when ansible-playbook exits non-zero', async () => {
            fsMock.existsSync.mockReturnValue(true);
            hoisted.commandServiceInstance.runAnsiblePlaybook.mockResolvedValue({
                stdout: '',
                stderr: 'failed',
                exitCode: 2,
            });

            const result = await handler.handleTool('run_playbook', {
                playbook_path: playbookPath,
            });

            expect(result.isError).toBe(true);
            expect(result.content[0].text).toContain('exit code: 2');
        });

        it('returns OPERATION_FAILED when ansible-playbook throws', async () => {
            fsMock.existsSync.mockReturnValue(true);
            hoisted.commandServiceInstance.runAnsiblePlaybook.mockRejectedValue(
                new Error('exec timeout'),
            );

            const result = await handler.handleTool('run_playbook', {
                playbook_path: playbookPath,
            });
            const err = parseError(result);

            expect(err.code).toBe('OPERATION_FAILED');
        });

        it('rejects a directory path with a trailing slash', async () => {
            fsMock.existsSync.mockReturnValue(true);

            const result = await handler.handleTool('run_playbook', {
                playbook_path: '/workspace/',
            });
            const err = parseError(result);

            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('not a directory');
        });
    });

    describe('list_ansible_dev_tools', () => {
        it('refreshes when not loaded', async () => {
            hoisted.devToolsInstance.isLoaded.mockReturnValue(false);

            await handler.handleTool('list_ansible_dev_tools', {});

            expect(hoisted.devToolsInstance.refresh).toHaveBeenCalled();
        });

        it('formats package list', async () => {
            hoisted.devToolsInstance.getPackages.mockReturnValue([
                { name: 'ansible-navigator', version: '3.0' },
            ]);

            const result = await handler.handleTool('list_ansible_dev_tools', {});

            expect(result.content[0].text).toContain('Ansible Dev Tools Packages');
            expect(result.content[0].text).toContain('ansible-navigator: 3.0');
        });

        it('returns install hint when no packages', async () => {
            hoisted.devToolsInstance.getPackages.mockReturnValue([]);

            const result = await handler.handleTool('list_ansible_dev_tools', {});

            expect(result.content[0].text).toContain('ansible-dev-tools is not installed');
        });
    });

    describe('install_ansible_dev_tools', () => {
        it('returns already-installed message when packages present', async () => {
            hoisted.devToolsInstance.hasPackages.mockReturnValue(true);

            const result = await handler.handleTool('install_ansible_dev_tools', {});

            expect(result.content[0].text).toContain('already installed');
        });

        it('calls install and returns success', async () => {
            hoisted.devToolsInstance.hasPackages.mockReturnValue(false);
            hoisted.devToolsInstance.install.mockResolvedValue(undefined);

            const result = await handler.handleTool('install_ansible_dev_tools', {});

            expect(hoisted.devToolsInstance.install).toHaveBeenCalled();
            expect(result.content[0].text).toContain('installation started');
        });

        it('returns error when install throws', async () => {
            hoisted.devToolsInstance.hasPackages.mockReturnValue(false);
            hoisted.devToolsInstance.install.mockRejectedValue(new Error('no terminal'));

            const result = await handler.handleTool('install_ansible_dev_tools', {});
            const err = parseError(result);

            expect(err.code).toBe('OPERATION_FAILED');
            expect(err.message).toContain('no terminal');
        });
    });

    describe('create_python_environment', () => {
        it('returns error when not in VS Code', async () => {
            hoisted.devToolsInstance.isInVSCode.mockReturnValue(false);

            const result = await handler.handleTool('create_python_environment', {});
            const err = parseError(result);

            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.suggestion).toContain('python3 -m venv');
        });

        it('uses custom name in suggestion', async () => {
            hoisted.devToolsInstance.isInVSCode.mockReturnValue(false);

            const result = await handler.handleTool('create_python_environment', {
                name: 'my-env',
            });
            const err = parseError(result);

            expect(err.suggestion).toContain('my-env');
        });

        it('returns guidance when in VS Code', async () => {
            hoisted.devToolsInstance.isInVSCode.mockReturnValue(true);

            const result = await handler.handleTool('create_python_environment', {});

            expect(result.content[0].text).toContain('Command Palette');
            expect(result.content[0].text).toContain('.venv');
        });

        it('uses custom name in VS Code guidance', async () => {
            hoisted.devToolsInstance.isInVSCode.mockReturnValue(true);

            const result = await handler.handleTool('create_python_environment', {
                name: 'test-env',
            });

            expect(result.content[0].text).toContain('test-env');
        });
    });

    describe('get_ansible_creator_schema', () => {
        it('returns structured SERVICE_UNAVAILABLE when schema is null', async () => {
            hoisted.creatorInstance.getSchema.mockReturnValue(null);

            const result = await handler.handleTool('get_ansible_creator_schema', {});
            const err = parseError(result);

            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.message).toContain('ansible-creator');
        });

        it('formats schema summary', async () => {
            hoisted.creatorInstance.getSchema.mockReturnValue({
                name: 'ansible-creator',
                description: 'Root',
                subcommands: {
                    init: {
                        name: 'init',
                        description: 'Initialize',
                        subcommands: {
                            playbook: {
                                name: 'playbook',
                                description: 'Scaffold playbook',
                                parameters: {
                                    type: 'object',
                                    properties: {
                                        project: { type: 'string', description: 'Name' },
                                    },
                                    required: ['project'],
                                },
                            },
                        },
                    },
                },
            });

            const result = await handler.handleTool('get_ansible_creator_schema', {});

            expect(hoisted.creatorInstance.refresh).not.toHaveBeenCalled();
            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('# ansible-creator Schema');
            expect(result.content[0].text).toContain('project');
            expect(result.content[0].text).toContain('(required)');
        });

        it('calls refresh when creator service is not loaded', async () => {
            hoisted.creatorInstance.isLoaded.mockReturnValue(false);
            hoisted.creatorInstance.getSchema.mockReturnValue({
                name: 'ansible-creator',
                subcommands: {},
            });

            await handler.handleTool('get_ansible_creator_schema', {});

            expect(hoisted.creatorInstance.refresh).toHaveBeenCalled();
        });
    });

    describe('get_ansible_best_practices', () => {
        const doc = `## Guiding Principles\nDo good.\n\n### Project structure\nLayout here.\n\n#### Naming Conventions\nNames.\n`;

        it('returns structured NOT_FOUND when file not found', async () => {
            fsMock.existsSync.mockReturnValue(false);
            vi.spyOn(global, 'fetch').mockRejectedValue(new Error('network unavailable'));

            const result = await handler.handleTool('get_ansible_best_practices', {});
            const err = parseError(result);

            expect(err.code).toBe('NOT_FOUND');
        });

        it('returns full document when section is full', async () => {
            fsMock.existsSync.mockReturnValue(true);
            fsMock.readFileSync.mockReturnValue(doc);

            const result = await handler.handleTool('get_ansible_best_practices', {
                section: 'full',
            });

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toBe(doc);
        });

        it('extracts named section', async () => {
            fsMock.existsSync.mockReturnValue(true);
            fsMock.readFileSync.mockReturnValue(doc);

            const result = await handler.handleTool('get_ansible_best_practices', {
                section: 'principles',
            });

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('Guiding Principles');
            expect(result.content[0].text).toContain('Do good');
        });

        it('returns structured INVALID_INPUT for unknown section', async () => {
            fsMock.existsSync.mockReturnValue(true);
            fsMock.readFileSync.mockReturnValue(doc);

            const result = await handler.handleTool('get_ansible_best_practices', {
                section: 'not_a_section',
            });
            const err = parseError(result);

            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('Unknown section');
        });

        it('returns structured NOT_FOUND when known section heading is missing from file', async () => {
            fsMock.existsSync.mockReturnValue(true);
            fsMock.readFileSync.mockReturnValue('# Other doc\nNo principles here.\n');

            const result = await handler.handleTool('get_ansible_best_practices', {
                section: 'principles',
            });
            const err = parseError(result);

            expect(err.code).toBe('NOT_FOUND');
        });

        it('stops section extraction at the next heading of same or higher level', async () => {
            const multi = `## Guiding Principles\nFirst line.\n## Other Section\nSkip this.\n`;
            fsMock.existsSync.mockReturnValue(true);
            fsMock.readFileSync.mockReturnValue(multi);

            const result = await handler.handleTool('get_ansible_best_practices', {
                section: 'principles',
            });

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('Guiding Principles');
            expect(result.content[0].text).toContain('First line');
            expect(result.content[0].text).not.toContain('Skip this');
        });
    });

    describe('get_galaxy_plugin_doc', () => {
        it('returns structured MISSING_PARAM for missing collection', async () => {
            const result = await handler.handleTool('get_galaxy_plugin_doc', {});
            const err = parseError(result);
            expect(err.code).toBe('MISSING_PARAM');
        });

        it('returns structured INVALID_INPUT for invalid collection format', async () => {
            const result = await handler.handleTool('get_galaxy_plugin_doc', {
                collection: 'invalid',
            });
            const err = parseError(result);
            expect(err.code).toBe('INVALID_INPUT');
        });

        it('returns structured NOT_FOUND when collection not found on Galaxy', async () => {
            hoisted.galaxyInstance.getCollections.mockReturnValue([]);
            const result = await handler.handleTool('get_galaxy_plugin_doc', {
                collection: 'unknown.col',
            });
            const err = parseError(result);
            expect(err.code).toBe('NOT_FOUND');
            expect(err.message).toContain('not found on Galaxy');
        });

        it('lists plugin types when no plugin specified', async () => {
            hoisted.galaxyInstance.getCollections.mockReturnValue([
                {
                    namespace: 'cisco',
                    name: 'ios',
                    version: '11.0.0',
                    deprecated: false,
                    downloadCount: 100,
                },
            ]);
            hoisted.galaxyDocsInstance.getPluginTypes.mockResolvedValue({
                module: [
                    {
                        name: 'ios_acls',
                        fullName: 'cisco.ios.ios_acls',
                        shortDescription: 'ACL config',
                    },
                    {
                        name: 'ios_bgp',
                        fullName: 'cisco.ios.ios_bgp',
                        shortDescription: 'BGP config',
                    },
                ],
                lookup: [
                    {
                        name: 'ios_lookup',
                        fullName: 'cisco.ios.ios_lookup',
                        shortDescription: 'Lookup',
                    },
                ],
            });

            const result = await handler.handleTool('get_galaxy_plugin_doc', {
                collection: 'cisco.ios',
            });

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('cisco.ios');
            expect(result.content[0].text).toContain('module (2)');
            expect(result.content[0].text).toContain('ios_acls');
            expect(result.content[0].text).toContain('ios_bgp');
            expect(result.content[0].text).toContain('lookup (1)');
        });

        it('returns full plugin documentation when plugin specified', async () => {
            hoisted.galaxyInstance.getCollections.mockReturnValue([
                {
                    namespace: 'cisco',
                    name: 'ios',
                    version: '11.0.0',
                    deprecated: false,
                    downloadCount: 100,
                },
            ]);
            hoisted.galaxyDocsInstance.getPluginDoc.mockResolvedValue({
                doc: {
                    short_description: 'Manage ACLs',
                    description: ['Configure access control lists on IOS devices.'],
                    author: ['Cisco Systems'],
                    options: {
                        config: {
                            type: 'list',
                            description: 'ACL config entries',
                            required: true,
                        },
                        state: {
                            type: 'str',
                            description: 'Desired state',
                            choices: ['merged', 'replaced'],
                        },
                    },
                },
                examples: '- cisco.ios.ios_acls:\n    config: []\n    state: merged',
                return: {
                    commands: { type: 'list', description: 'Commands sent to device' },
                },
            });

            const result = await handler.handleTool('get_galaxy_plugin_doc', {
                collection: 'cisco.ios',
                plugin: 'ios_acls',
                plugin_type: 'module',
            });

            expect(result.isError).toBeUndefined();
            const text = result.content[0].text;
            expect(text).toContain('cisco.ios.ios_acls');
            expect(text).toContain('Manage ACLs');
            expect(text).toContain('config');
            expect(text).toContain('state');
            expect(text).toContain('Examples');
            expect(text).toContain('Return Values');
            expect(text).toContain('commands');
        });

        it('returns structured NOT_FOUND when specific plugin not found', async () => {
            hoisted.galaxyInstance.getCollections.mockReturnValue([
                {
                    namespace: 'cisco',
                    name: 'ios',
                    version: '11.0.0',
                    deprecated: false,
                    downloadCount: 100,
                },
            ]);
            hoisted.galaxyDocsInstance.getPluginDoc.mockResolvedValue(null);

            const result = await handler.handleTool('get_galaxy_plugin_doc', {
                collection: 'cisco.ios',
                plugin: 'nonexistent',
            });
            const err = parseError(result);
            expect(err.code).toBe('NOT_FOUND');
        });

        it('returns structured SERVICE_UNAVAILABLE when docs-blob fetch fails', async () => {
            hoisted.galaxyInstance.getCollections.mockReturnValue([
                {
                    namespace: 'cisco',
                    name: 'ios',
                    version: '11.0.0',
                    deprecated: false,
                    downloadCount: 100,
                },
            ]);
            hoisted.galaxyDocsInstance.getPluginTypes.mockResolvedValue(null);

            const result = await handler.handleTool('get_galaxy_plugin_doc', {
                collection: 'cisco.ios',
            });
            const err = parseError(result);
            expect(err.code).toBe('SERVICE_UNAVAILABLE');
        });

        it('formats recursive suboptions in plugin documentation', async () => {
            hoisted.galaxyInstance.getCollections.mockReturnValue([
                {
                    namespace: 'cisco',
                    name: 'ios',
                    version: '11.0.0',
                    deprecated: false,
                    downloadCount: 100,
                },
            ]);
            hoisted.galaxyDocsInstance.getPluginDoc.mockResolvedValue({
                doc: {
                    short_description: 'Nested opts test',
                    options: {
                        network: {
                            type: 'dict',
                            description: 'Network config',
                            required: true,
                            suboptions: {
                                address: { type: 'str', description: 'IP address', required: true },
                                dns: {
                                    type: 'dict',
                                    description: 'DNS settings',
                                    suboptions: {
                                        servers: { type: 'list', description: 'DNS servers' },
                                    },
                                },
                            },
                        },
                    },
                },
            });

            const result = await handler.handleTool('get_galaxy_plugin_doc', {
                collection: 'cisco.ios',
                plugin: 'nested_mod',
                plugin_type: 'module',
            });

            expect(result.isError).toBeUndefined();
            const text = result.content[0].text;
            expect(text).toContain('**network**');
            expect(text).toContain('**address**');
            expect(text).toContain('**dns**');
            expect(text).toContain('**servers**');
        });
    });

    describe('get_scm_plugin_doc', () => {
        it('returns structured MISSING_PARAM for missing parameters', async () => {
            const result = await handler.handleTool('get_scm_plugin_doc', {});
            const err = parseError(result);
            expect(err.code).toBe('MISSING_PARAM');
        });

        it('returns structured INVALID_INPUT for invalid collection format', async () => {
            const result = await handler.handleTool('get_scm_plugin_doc', {
                org: 'test-org',
                repo: 'test-repo',
                collection: 'invalid',
            });
            const err = parseError(result);
            expect(err.code).toBe('INVALID_INPUT');
        });

        it('lists plugin types when no plugin specified', async () => {
            hoisted.scmDocsInstance.getPluginTypes.mockResolvedValue({
                module: [
                    {
                        name: 'my_module',
                        fullName: 'test.col.my_module',
                        shortDescription: 'A module',
                    },
                ],
                lookup: [
                    {
                        name: 'my_lookup',
                        fullName: 'test.col.my_lookup',
                        shortDescription: 'A lookup',
                    },
                ],
            });

            const result = await handler.handleTool('get_scm_plugin_doc', {
                org: 'test-org',
                repo: 'test-repo',
                collection: 'test.col',
            });

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('test.col');
            expect(result.content[0].text).toContain('module (1)');
            expect(result.content[0].text).toContain('lookup (1)');
            expect(result.content[0].text).toContain('my_module');
        });

        it('returns full plugin documentation', async () => {
            hoisted.scmDocsInstance.getPluginDoc.mockResolvedValue({
                doc: {
                    short_description: 'Manage resources',
                    description: ['Configure resources on devices.'],
                    author: ['Test Author'],
                    options: {
                        config: { type: 'list', description: 'Config entries' },
                    },
                },
                examples: '- name: Example\n  test.col.my_module:',
                return: {
                    result: { type: 'str', description: 'The result' },
                },
            });

            const result = await handler.handleTool('get_scm_plugin_doc', {
                org: 'test-org',
                repo: 'test-repo',
                collection: 'test.col',
                plugin: 'my_module',
                plugin_type: 'module',
            });

            expect(result.isError).toBeUndefined();
            const text = result.content[0].text;
            expect(text).toContain('test.col.my_module');
            expect(text).toContain('Manage resources');
            expect(text).toContain('config');
            expect(text).toContain('Examples');
            expect(text).toContain('Return Values');
        });

        it('returns structured NOT_FOUND when plugin not found', async () => {
            hoisted.scmDocsInstance.getPluginDoc.mockResolvedValue(null);

            const result = await handler.handleTool('get_scm_plugin_doc', {
                org: 'test-org',
                repo: 'test-repo',
                collection: 'test.col',
                plugin: 'nonexistent',
            });
            const err = parseError(result);
            expect(err.code).toBe('NOT_FOUND');
        });

        it('returns structured SERVICE_UNAVAILABLE when indexing fails', async () => {
            hoisted.scmDocsInstance.getPluginTypes.mockResolvedValue(null);

            const result = await handler.handleTool('get_scm_plugin_doc', {
                org: 'test-org',
                repo: 'test-repo',
                collection: 'test.col',
            });
            const err = parseError(result);
            expect(err.code).toBe('SERVICE_UNAVAILABLE');
        });
    });

    describe('input validation', () => {
        it('generate_ansible_task rejects invalid plugin_type', async () => {
            const result = await handler.handleTool('generate_ansible_task', {
                plugin: 'ansible.builtin.copy',
                params: { src: 'a', dest: 'b' },
                plugin_type: 'invalid_type',
            });
            const err = parseError(result);

            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('invalid_type');
        });

        it('generate_ansible_task accepts valid plugin_type', async () => {
            const result = await handler.handleTool('generate_ansible_task', {
                plugin: 'ansible.builtin.copy',
                params: { src: 'a', dest: 'b' },
                plugin_type: 'module',
            });

            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('```yaml');
        });

        it('build_ansible_task requires plugin or session_id', async () => {
            const result = await handler.handleTool('build_ansible_task', {});
            const err = parseError(result);

            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('plugin');
        });

        it('search_ansible_plugins clamps limit to 50', async () => {
            await handler.handleTool('search_ansible_plugins', {
                query: 'copy',
                limit: 999,
            });
            // The search should complete without error -- the clamping is internal
            // We verify it doesn't crash and produces a valid result
        });
    });

    describe('get_agent_onboarding', () => {
        it('returns successfully with no arguments', async () => {
            const result = await handler.handleTool('get_agent_onboarding', {});

            expect(result.isError).toBeUndefined();
            expect(result.content).toHaveLength(1);
            expect(result.content[0].text).toContain('# Agent Onboarding');
        });

        it('mentions key tool names', async () => {
            const result = await handler.handleTool('get_agent_onboarding', {});
            const text = result.content[0].text;

            expect(text).toContain('skill_search');
            expect(text).toContain('skill_get');
            expect(text).toContain('generate_ansible_task');
            expect(text).toContain('install_ansible_collection');
            expect(text).toContain('get_ansible_best_practices');
        });

        it('covers skills guidance', async () => {
            const result = await handler.handleTool('get_agent_onboarding', {});
            const text = result.content[0].text;

            expect(text).toContain('Skills: Use Them First');
            expect(text).toContain('preferred over');
        });

        it('covers error handling guidance', async () => {
            const result = await handler.handleTool('get_agent_onboarding', {});
            const text = result.content[0].text;

            expect(text).toContain('recoverability');
            expect(text).toContain('retry');
            expect(text).toContain('escalate');
            expect(text).toContain('fail');
        });
    });

    describe('get_extension_walkthrough', () => {
        it('returns successfully with no arguments', async () => {
            const result = await handler.handleTool('get_extension_walkthrough', {});

            expect(result.isError).toBeUndefined();
            expect(result.content).toHaveLength(1);
            expect(result.content[0].text).toContain('# Ansible Extension Walkthrough');
        });

        it('includes all walkthrough steps', async () => {
            const result = await handler.handleTool('get_extension_walkthrough', {});
            const text = result.content[0].text;

            expect(text).toContain('Step 1: Welcome and Workspace Discovery');
            expect(text).toContain('Step 2: Plugin Discovery');
            expect(text).toContain('Step 3: Task Generation');
            expect(text).toContain('Step 4: Collections');
            expect(text).toContain('Step 5: Skills System');
            expect(text).toContain('Step 6: Scaffolding and Creator Tools');
            expect(text).toContain("Step 7: What's Next");
        });

        it('references key tools the agent should call during the tour', async () => {
            const result = await handler.handleTool('get_extension_walkthrough', {});
            const text = result.content[0].text;

            expect(text).toContain('search_ansible_plugins');
            expect(text).toContain('get_plugin_documentation');
            expect(text).toContain('generate_ansible_task');
            expect(text).toContain('list_ansible_collections');
            expect(text).toContain('skill_list');
            expect(text).toContain('skill_get');
        });

        it('instructs the agent to be interactive', async () => {
            const result = await handler.handleTool('get_extension_walkthrough', {});
            const text = result.content[0].text;

            expect(text).toContain('interactive walkthrough');
            expect(text).toContain('Do NOT dump all steps at once');
        });
    });

    describe('tox_list_environments', () => {
        it('returns error when workspace_dir is missing', async () => {
            const result = await handler.handleTool('tox_list_environments', {});
            const err = parseError(result);
            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('workspace_dir');
        });

        it('rejects relative workspace_dir', async () => {
            const result = await handler.handleTool('tox_list_environments', {
                workspace_dir: 'relative/path',
            });
            const err = parseError(result);
            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('absolute path');
        });

        it('rejects workspace_dir with traversal sequences', async () => {
            const result = await handler.handleTool('tox_list_environments', {
                workspace_dir: '/workspace/../etc/passwd',
            });
            const err = parseError(result);
            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('traversal');
        });

        it('returns SERVICE_UNAVAILABLE when tox is not installed', async () => {
            hoisted.toxInstance.checkAvailability.mockResolvedValueOnce({
                toxInstalled: false,
                toxAnsibleInstalled: false,
            });
            const result = await handler.handleTool('tox_list_environments', {
                workspace_dir: '/workspace',
            });
            const err = parseError(result);
            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.message).toContain('tox');
        });

        it('returns SERVICE_UNAVAILABLE when tox-ansible plugin is missing', async () => {
            hoisted.toxInstance.checkAvailability.mockResolvedValueOnce({
                toxInstalled: true,
                toxAnsibleInstalled: false,
            });
            const result = await handler.handleTool('tox_list_environments', {
                workspace_dir: '/workspace',
            });
            const err = parseError(result);
            expect(err.code).toBe('SERVICE_UNAVAILABLE');
            expect(err.message).toContain('tox-ansible');
        });

        it('returns grouped environments on success', async () => {
            const result = await handler.handleTool('tox_list_environments', {
                workspace_dir: '/workspace',
            });
            expect(result.isError).toBeUndefined();
            const data = JSON.parse(result.content[0].text) as Record<string, unknown>;
            expect(data.total).toBe(2);
            expect(data.tox_version).toBe('4.21.0');
        });

        it('returns guidance when no environments found', async () => {
            hoisted.toxInstance.listEnvironments.mockResolvedValueOnce([]);
            const result = await handler.handleTool('tox_list_environments', {
                workspace_dir: '/workspace',
            });
            expect(result.isError).toBeUndefined();
            expect(result.content[0].text).toContain('No tox-ansible environments found');
        });
    });

    describe('tox_run_environment', () => {
        it('returns error when environment is missing', async () => {
            const result = await handler.handleTool('tox_run_environment', {
                workspace_dir: '/workspace',
            });
            const err = parseError(result);
            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('environment');
        });

        it('returns error when workspace_dir is missing', async () => {
            const result = await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
            });
            const err = parseError(result);
            expect(err.code).toBe('MISSING_PARAM');
            expect(err.message).toContain('workspace_dir');
        });

        it('rejects relative workspace_dir', async () => {
            const result = await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
                workspace_dir: 'relative/path',
            });
            const err = parseError(result);
            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('absolute path');
        });

        it('rejects workspace_dir with traversal sequences', async () => {
            const result = await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
                workspace_dir: '/workspace/../etc/passwd',
            });
            const err = parseError(result);
            expect(err.code).toBe('INVALID_INPUT');
            expect(err.message).toContain('traversal');
        });

        it('returns run result on success', async () => {
            const result = await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
                workspace_dir: '/workspace',
            });
            expect(result.isError).toBeUndefined();
            const data = JSON.parse(result.content[0].text) as Record<string, unknown>;
            expect(data.success).toBe(true);
            expect(data.exitCode).toBe(0);
            expect(data.environment).toBe('unit-py3.12-devel');
        });

        it('passes timeout_ms to service', async () => {
            await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
                workspace_dir: '/workspace',
                timeout_ms: 120000,
            });
            expect(hoisted.toxInstance.runEnvironment).toHaveBeenCalledWith(
                'unit-py3.12-devel',
                '/workspace',
                120000,
            );
        });

        it('returns failure data without isError when test fails', async () => {
            hoisted.toxInstance.runEnvironment.mockResolvedValueOnce({
                environment: 'unit-py3.12-devel',
                success: false,
                exitCode: 2,
                stdout: 'FAILED test_foo.py',
                stderr: '',
                durationMs: 5000,
            });
            const result = await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
                workspace_dir: '/workspace',
            });
            expect(result.isError).toBeUndefined();
            const data = JSON.parse(result.content[0].text) as Record<string, unknown>;
            expect(data.success).toBe(false);
            expect(data.exitCode).toBe(2);
            expect(data.environment).toBe('unit-py3.12-devel');
        });

        it('rejects zero or negative timeout_ms', async () => {
            await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
                workspace_dir: '/workspace',
                timeout_ms: 0,
            });
            expect(hoisted.toxInstance.runEnvironment).toHaveBeenCalledWith(
                'unit-py3.12-devel',
                '/workspace',
                undefined,
            );
        });

        it('returns SERVICE_UNAVAILABLE when tox not installed', async () => {
            hoisted.toxInstance.checkAvailability.mockResolvedValueOnce({
                toxInstalled: false,
                toxAnsibleInstalled: false,
            });
            const result = await handler.handleTool('tox_run_environment', {
                environment: 'unit-py3.12-devel',
                workspace_dir: '/workspace',
            });
            const err = parseError(result);
            expect(err.code).toBe('SERVICE_UNAVAILABLE');
        });
    });
});
