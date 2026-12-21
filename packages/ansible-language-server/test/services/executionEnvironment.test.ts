/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import sinon from "sinon";
import { Connection } from "vscode-languageserver";
import { ExecutionEnvironment } from "@src/services/executionEnvironment.js";
import { WorkspaceFolderContext } from "@src/services/workspaceManager.js";

const mockConnection = {
  window: {
    showErrorMessage: sinon.stub(),
    createWorkDoneProgress: sinon.stub().resolves({
      begin: sinon.stub(),
      done: sinon.stub(),
    }),
  },
  console: {
    error: sinon.stub(),
    log: sinon.stub(),
    info: sinon.stub(),
  },
};
const mockContext = {
  workspaceFolder: { uri: "file:///mock-folder" },
  clientCapabilities: { window: { workDoneProgress: true } },
  documentSettings: {
    get: sinon.stub(),
  },
};

const mockSettings = {
  executionEnvironment: {
    enabled: true,
    image: "test-image",
    containerEngine: "docker",
    volumeMounts: [],
    containerOptions: "",
    pull: { policy: "always", arguments: "" },
  },
};

describe("@ee", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    mockContext.documentSettings.get.reset();
    Object.values(mockConnection.console).forEach((fn) => {
      fn.reset?.();
    });
    Object.values(mockConnection.window).forEach((fn) => {
      fn.reset?.();
    });
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe("constructor", () => {
    it("should initialize properties", () => {
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      expect(ee.isServiceInitialized).toBe(false);
    });
  });

  describe("initialize", () => {
    it("should set isServiceInitialized true if executionEnvironment is disabled", async () => {
      mockContext.documentSettings.get.resolves({
        executionEnvironment: { enabled: false },
      });
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      await ee.initialize();
      expect(ee.isServiceInitialized).toBe(true);
    });

    it("should set isServiceInitialized false if setContainerEngine fails", async () => {
      mockContext.documentSettings.get.resolves(mockSettings);
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      sandbox.stub(ee as any, "setContainerEngine").returns(false);
      await ee.initialize();
      expect(ee.isServiceInitialized).toBe(false);
    });

    it("should set isServiceInitialized false if pullContainerImage fails", async () => {
      mockContext.documentSettings.get.resolves(mockSettings);
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      sandbox.stub(ee as any, "setContainerEngine").returns(true);
      sandbox.stub(ee as any, "pullContainerImage").resolves(false);
      await ee.initialize();
      expect(ee.isServiceInitialized).toBe(false);
    });

    it("should set isServiceInitialized true if all steps succeed", async () => {
      mockContext.documentSettings.get.resolves(mockSettings);
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      sandbox.stub(ee as any, "setContainerEngine").returns(true);
      sandbox.stub(ee as any, "pullContainerImage").resolves(true);
      await ee.initialize();
      expect(ee.isServiceInitialized).toBe(true);
    });

    it("should handle errors and set isServiceInitialized false", async () => {
      mockContext.documentSettings.get.rejects(new Error("fail"));
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      await ee.initialize();
      expect(ee.isServiceInitialized).toBe(false);
      expect(mockConnection.window.showErrorMessage.called).toBe(true);
    });

    it("should reject unsafe containerOptions during initialize", async () => {
      mockContext.documentSettings.get.resolves({
        ...mockSettings,
        executionEnvironment: {
          ...mockSettings.executionEnvironment,
          containerOptions: "; touch /tmp/cve-44191",
        },
      });
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      sandbox.stub(ee as any, "setContainerEngine").returns(true);
      await ee.initialize();
      expect(ee.isServiceInitialized).toBe(false);
      expect(mockConnection.window.showErrorMessage.called).toBe(true);
    });
  });

  describe("wrapContainerArgs", () => {
    it("should return undefined if not initialized", () => {
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      const result = ee.wrapContainerArgs("echo hello");
      expect(result).toBeUndefined();
    });

    it("maps Windows mounts and config paths to Linux arguments", () => {
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        {
          ...mockContext,
          workspaceFolder: { uri: "file:///C:/my%20project" },
        } as unknown as WorkspaceFolderContext,
      );
      ee.isServiceInitialized = true;
      (ee as any)._container_engine = "docker";
      (ee as any)._container_image = "test-image";
      const config = "D:\\shared settings\\ansible.cfg";
      const args = ee.wrapContainerArgs(
        "ansible --version",
        new Set(["c:\\my project", config]),
        { ANSIBLE_CONFIG: config },
      );
      expect(args?.[args.indexOf("--workdir") + 1]).toBe("/mnt/c/my project");
      expect(args).toContain("c:\\my project:/mnt/c/my project");
      expect(args?.filter((arg) => arg === "-v")).toHaveLength(2);
      expect(args).toContain(config + ":/mnt/d/shared settings/ansible.cfg");
      expect(args).toContain(
        "ANSIBLE_CONFIG=/mnt/d/shared settings/ansible.cfg",
      );
    });

    it("normalizes service URI-path mounts before mapping and deduplication", () => {
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        {
          ...mockContext,
          workspaceFolder: { uri: "file:///C:/my%20project" },
        } as unknown as WorkspaceFolderContext,
      );
      ee.isServiceInitialized = true;
      (ee as any)._container_engine = "docker";
      (ee as any)._container_image = "test-image";
      const args = ee.wrapContainerArgs(
        "ansible --version",
        new Set(["/C:/my project", "/D:/shared settings", "/tmp"]),
      );
      expect(args).toContain("c:\\my project:/mnt/c/my project");
      expect(args).toContain("d:\\shared settings:/mnt/d/shared settings");
      expect(args).toContain("/tmp:/tmp");
      expect(args?.some((arg) => arg.startsWith("/C:"))).toBe(false);
      expect(args?.some((arg) => arg.startsWith("/D:"))).toBe(false);
      expect(args?.filter((arg) => arg === "-v")).toHaveLength(3);
    });

    it("maps document and lint config arguments to mounted destinations", () => {
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        {
          ...mockContext,
          workspaceFolder: { uri: "file:///C:/my%20project" },
        } as unknown as WorkspaceFolderContext,
      );
      ee.isServiceInitialized = true;
      (ee as any)._container_engine = "docker";
      (ee as any)._container_image = "test-image";
      const args = ee.wrapContainerArgs(
        'ansible-lint -c "/D:/shared settings/.ansible-lint" "/C:/my project/play.yml"',
        new Set(["/D:/shared settings", "/C:/my project"]),
      );
      expect(args).toContain("d:\\shared settings:/mnt/d/shared settings");
      expect(args).toContain("c:\\my project:/mnt/c/my project");
      const image = args?.indexOf("test-image") ?? -1;
      expect(args?.slice(image + 1)).toEqual([
        "ansible-lint",
        "-c",
        "/mnt/d/shared settings/.ansible-lint",
        "/mnt/c/my project/play.yml",
      ]);
    });

    it("should generate a container command string", () => {
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      ee.isServiceInitialized = true;
      (ee as any)._container_engine = "docker";
      (ee as any)._container_image = "test-image";
      (ee as any).settingsVolumeMounts = [];
      (ee as any).settingsContainerOptions = "";
      const result = ee.wrapContainerArgs("echo hello", new Set(["/tmp"]), {
        ANSIBLE_CONFIG: "/tmp/ansible.cfg",
      });
      expect(result).toBeDefined();
      expect(result?.join(" ")).toContain("docker run --rm");
      expect(result?.join(" ")).toContain("-e ANSIBLE_CONFIG=/tmp/ansible.cfg");
      expect(result).toContain("test-image");
      expect(result).toContain("echo");
      expect(result).toContain("hello");
    });
  });

  describe("getBasicContainerAndImageDetails", () => {
    it("should return basic details", () => {
      const ee = new ExecutionEnvironment(
        mockConnection as unknown as Connection,
        mockContext as unknown as WorkspaceFolderContext,
      );
      (ee as any)._container_engine = "docker";
      (ee as any)._container_image = "test-image";
      (ee as any)._container_volume_mounts = [];
      const details = ee.getBasicContainerAndImageDetails;
      expect(details.containerEngine).toBe("docker");
      expect(details.containerImage).toBe("test-image");
      expect(details.containerVolumeMounts).toEqual([]);
    });
  });
});
