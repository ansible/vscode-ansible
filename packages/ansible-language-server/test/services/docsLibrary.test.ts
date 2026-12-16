import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sinon from "sinon";
import { Connection } from "vscode-languageserver";
import { DocsLibrary } from "@src/services/docsLibrary.js";
import { WorkspaceFolderContext } from "@src/services/workspaceManager.js";

vi.mock("@src/utils/docsFinder.js", () => ({
  findDocumentation: vi.fn().mockReturnValue([]),
  findPluginRouting: vi.fn().mockResolvedValue(new Map()),
}));

const mockConnection = {
  sendNotification: sinon.stub(),
  window: {
    showErrorMessage: sinon.stub(),
    showWarningMessage: sinon.stub(),
  },
  console: {
    error: sinon.stub(),
    warn: sinon.stub(),
    log: sinon.stub(),
    info: sinon.stub(),
  },
};

const mockAnsibleConfig = {
  ansible_location: "/usr/bin/ansible",
  module_locations: [],
  collections_paths: [],
};

const mockContext = {
  workspaceFolder: { uri: "file:///mock-folder" },
  documentSettings: {
    get: sinon.stub(),
  },
  get ansibleConfig() {
    return Promise.resolve(mockAnsibleConfig);
  },
  get executionEnvironment() {
    return Promise.resolve({ fetchPluginDocs: sinon.stub().resolves() });
  },
};

describe("DocsLibrary", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    mockConnection.sendNotification.reset();
    mockConnection.window.showWarningMessage.reset();
    mockConnection.window.showErrorMessage.reset();
    mockConnection.console.warn.reset();
    mockContext.documentSettings.get.reset();
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe("initialize", () => {
    it("sends success:true when EE is disabled", async () => {
      mockContext.documentSettings.get.resolves({
        executionEnvironment: { enabled: false },
      });
      const lib = new DocsLibrary(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      await lib.initialize();
      expect(mockConnection.sendNotification.calledOnce).toBe(true);
      const [event, payload] = mockConnection.sendNotification.firstCall.args;
      expect(event).toBe("ansible/docsLibraryReady");
      expect(payload.success).toBe(true);
    });

    it("sends success:false and warns when EE is enabled but no modules indexed", async () => {
      mockContext.documentSettings.get.resolves({
        executionEnvironment: { enabled: true },
      });
      const lib = new DocsLibrary(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      await lib.initialize();
      expect(mockConnection.sendNotification.calledOnce).toBe(true);
      const [event, payload] = mockConnection.sendNotification.firstCall.args;
      expect(event).toBe("ansible/docsLibraryReady");
      expect(payload.success).toBe(false);
      expect(payload.modulesCount).toBe(0);
      expect(mockConnection.console.warn.calledOnce).toBe(true);
      expect(mockConnection.window.showWarningMessage.calledOnce).toBe(true);
    });
  });
});
