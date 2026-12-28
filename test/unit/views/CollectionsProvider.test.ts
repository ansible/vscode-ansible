import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
    onDidChange: vi.fn(() => ({ dispose: vi.fn() })),
    refresh: vi.fn().mockResolvedValue(undefined),
    isLoading: vi.fn(() => false),
    isLoaded: vi.fn(() => false),
    getLoadError: vi.fn((): string | null => null),
    getCollections: vi.fn(() => new Map()),
}));

vi.mock('vscode', () => ({
    EventEmitter: class {
        event = vi.fn();
        fire = vi.fn();
        dispose = vi.fn();
    },
    TreeItem: class {
        label: string;
        /**
         * Creates a minimal tree item.
         * @param label - Text shown for the item.
         */
        constructor(label: string) {
            this.label = label;
        }
    },
    ThemeIcon: vi.fn(),
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
}));

vi.mock('@ansible/developer-services', () => ({
    CollectionsService: { getInstance: () => service },
}));

vi.mock('@src/extension', () => ({ log: vi.fn() }));

import { CollectionsProvider } from '@src/views/CollectionsProvider';

describe('CollectionsProvider root nodes', () => {
    let provider: CollectionsProvider;

    beforeEach(() => {
        service.isLoading.mockReturnValue(false);
        service.isLoaded.mockReturnValue(false);
        service.getLoadError.mockReturnValue(null);
        provider = new CollectionsProvider({
            initialize: vi.fn().mockResolvedValue(true),
            onDidChangeEnvironment: vi.fn(() => ({ dispose: vi.fn() })),
        });
    });

    it('shows the load error instead of an endless loading node', async () => {
        service.getLoadError.mockReturnValue('ansible-doc failed: boom');

        const nodes = await provider.getChildren();

        expect(nodes).toEqual([{ type: 'error', message: 'ansible-doc failed: boom' }]);
        const item = provider.getTreeItem(nodes[0]);
        expect(item.label).toBe('Could not index collections');
        expect(item.tooltip).toBe('ansible-doc failed: boom');
    });

    it('shows the loading node before the first load and during a retry', async () => {
        expect(await provider.getChildren()).toEqual([{ type: 'loading' }]);

        service.getLoadError.mockReturnValue('ansible-doc failed: boom');
        service.isLoading.mockReturnValue(true);
        expect(await provider.getChildren()).toEqual([{ type: 'loading' }]);
    });

    it('keeps showing earlier collections when a later refresh fails', async () => {
        service.isLoaded.mockReturnValue(true);
        service.getLoadError.mockReturnValue('ansible-doc failed: boom');
        service.getCollections.mockReturnValue(
            new Map([['ansible.builtin', { info: {}, pluginTypes: new Map() }]]),
        );

        expect(await provider.getChildren()).toMatchObject([
            { type: 'collection', name: 'ansible.builtin' },
        ]);
    });
});
