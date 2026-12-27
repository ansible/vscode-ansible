import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import {
  PythonEnvironmentService,
  showPetWarningDialog,
} from "@src/services/PythonEnvironmentService";
import { PythonExtension } from "@vscode/python-extension";
import { PYTHON_ENVS_EXTENSION_ID } from "@src/types/pythonEnvApi";

vi.mock("fs", () => ({
  existsSync: vi.fn(),
}));

describe("PythonEnvironmentService", function () {
  let service: PythonEnvironmentService;
  let mockGetExtension: ReturnType<typeof vi.fn>;
  let mockGetConfiguration: ReturnType<typeof vi.fn>;
  let mockShowWarningMessage: ReturnType<typeof vi.fn>;
  let mockShowInformationMessage: ReturnType<typeof vi.fn>;
  let mockExecuteCommand: ReturnType<typeof vi.fn>;
  let mockExistsSync: ReturnType<typeof vi.fn>;
  let mockPythonExtApi: ReturnType<typeof vi.fn>;

  const makeMockContext = (
    globalStateOverrides: Record<string, unknown> = {},
  ) => {
    const store = new Map<string, unknown>(
      Object.entries(globalStateOverrides),
    );
    return {
      globalState: {
        get: vi.fn((key: string) => store.get(key)),
        update: vi.fn((key: string, value: unknown) => {
          store.set(key, value);
          return Promise.resolve();
        }),
      },
    } as unknown as import("vscode").ExtensionContext;
  };

  const resetSingleton = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (PythonEnvironmentService as any)._instance = undefined;
  };

  const makeMockEnvsApi = (overrides = {}) => ({
    getEnvironment: vi.fn(),
    getEnvironments: vi.fn(),
    createTerminal: vi.fn(),
    onDidChangeEnvironment: vi.fn().mockReturnValue({ dispose: vi.fn() }),
    ...overrides,
  });

  const makeMockPythonExtApi = (overrides = {}) => ({
    ready: Promise.resolve(),
    environments: {
      getActiveEnvironmentPath: vi.fn().mockReturnValue({
        id: "fallback-env",
        path: "/usr/bin/python3",
      }),
      resolveEnvironment: vi.fn().mockResolvedValue({
        id: "fallback-env",
        path: "/usr/bin/python3",
        executable: {
          uri: { fsPath: "/usr/bin/python3" },
          bitness: "64-bit",
          sysPrefix: "/usr",
        },
        environment: {
          type: "VirtualEnvironment",
          name: "myenv",
          folderUri: { fsPath: "/home/user/myenv" },
          workspaceFolder: undefined,
        },
        version: {
          major: 3,
          minor: 11,
          micro: 5,
          release: { level: "final", serial: 0 },
          sysVersion: "3.11.5",
        },
        tools: ["Venv"],
      }),
      onDidChangeActiveEnvironmentPath: vi
        .fn()
        .mockReturnValue({ dispose: vi.fn() }),
      known: [],
      refreshEnvironments: vi.fn(),
      ...overrides,
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    resetSingleton();

    mockGetExtension = vi.mocked(vscode.extensions.getExtension);
    mockGetConfiguration = vi.mocked(vscode.workspace.getConfiguration);
    mockShowWarningMessage = vi.mocked(vscode.window.showWarningMessage);
    mockShowInformationMessage = vi.mocked(
      vscode.window.showInformationMessage,
    );
    mockExecuteCommand = vi.mocked(vscode.commands.executeCommand);
    mockExistsSync = vi.mocked(fs.existsSync);
    mockPythonExtApi = vi.mocked(PythonExtension.api);

    service = PythonEnvironmentService.getInstance();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    service.dispose();
    resetSingleton();
  });

  describe("getInstance", function () {
    it("should return singleton instance", function () {
      const instance1 = PythonEnvironmentService.getInstance();
      const instance2 = PythonEnvironmentService.getInstance();
      expect(instance1).toBe(instance2);
    });

    it("should create new instance after reset", function () {
      const instance1 = PythonEnvironmentService.getInstance();
      resetSingleton();
      const instance2 = PythonEnvironmentService.getInstance();
      expect(instance1).not.toBe(instance2);
    });
  });

  describe("initialize — primary path (PET available)", function () {
    it("should use Environments API when PET binary exists", async function () {
      const mockApi = makeMockEnvsApi();
      const fallbackApi = makeMockPythonExtApi();
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: mockApi,
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const result = await service.initialize();

      expect(result).toBe(true);
      expect(service.isAvailable()).toBe(true);
      expect(service.hasFullApi()).toBe(true);
      expect(service.getApi()).toBe(mockApi);
      expect(mockPythonExtApi).toHaveBeenCalledTimes(1);
    });

    it("should use the Environments API when PET ships with the Python extension", async function () {
      const mockApi = makeMockEnvsApi();
      const fallbackApi = makeMockPythonExtApi();
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: mockApi,
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return {
            isActive: true,
            extensionPath: "/python/ext/path",
            activate: vi.fn(),
          };
        }
        return undefined;
      });
      // The binary is absent from the Environments extension and present in
      // ms-python.python, which is the layout that extension ships.
      const pythonExtPetPath = path.join(
        "/python/ext/path",
        "python-env-tools",
        "bin",
        process.platform === "win32" ? "pet.exe" : "pet",
      );
      mockExistsSync.mockImplementation(
        (filePath: fs.PathLike) => String(filePath) === pythonExtPetPath,
      );
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const result = await service.initialize();

      expect(result).toBe(true);
      expect(service.hasFullApi()).toBe(true);
      expect(service.getApi()).toBe(mockApi);
      expect(mockShowWarningMessage).not.toHaveBeenCalled();
    });

    it("should warn and skip the secondary reader when ms-python.python is not installed", async function () {
      const mockApi = makeMockEnvsApi();
      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => undefined);

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: mockApi,
            activate: vi.fn(),
          };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(true);

      const result = await service.initialize();

      expect(result).toBe(true);
      expect(service.hasFullApi()).toBe(true);
      expect(service.getApi()).toBe(mockApi);
      expect(mockPythonExtApi).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          "Python extension (ms-python.python) not installed",
        ),
      );
    });

    it("should skip duplicate Python extension init when already initialized", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: {},
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());
      mockShowWarningMessage.mockResolvedValue(undefined);

      await service.initialize();

      expect(mockPythonExtApi).toHaveBeenCalledTimes(1);
    });

    it("should activate extension if not active", async function () {
      const mockActivate = vi.fn();
      const mockApi = makeMockEnvsApi();

      mockGetExtension.mockReturnValue({
        isActive: false,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: mockActivate,
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();

      expect(mockActivate).toHaveBeenCalled();
    });

    it("should subscribe to environment change events", async function () {
      const mockOnDidChange = vi.fn().mockReturnValue({ dispose: vi.fn() });
      const mockApi = makeMockEnvsApi({
        onDidChangeEnvironment: mockOnDidChange,
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();

      expect(mockOnDidChange).toHaveBeenCalled();
    });

    it("should not subscribe to fallback change events when envs API is active", async function () {
      const fallbackApi = makeMockPythonExtApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: makeMockEnvsApi(),
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();

      expect(
        fallbackApi.environments.onDidChangeActiveEnvironmentPath,
      ).not.toHaveBeenCalled();
    });

    it("should subscribe to fallback events when envs API has no event", async function () {
      const fallbackApi = makeMockPythonExtApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: makeMockEnvsApi({ onDidChangeEnvironment: undefined }),
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();

      expect(
        fallbackApi.environments.onDidChangeActiveEnvironmentPath,
      ).toHaveBeenCalled();
    });

    it("should not reinitialize if already initialized", async function () {
      const mockApi = makeMockEnvsApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const callsAfterFirst = mockGetExtension.mock.calls.length;
      await service.initialize();

      // Second call must not trigger any additional extension lookups
      expect(mockGetExtension.mock.calls).toHaveLength(callsAfterFirst);
    });
  });

  describe("initialize — PET missing fallback", function () {
    it("should initialize while the PET warning remains open", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return { isActive: true, extensionPath: "/ext/path" };
        }
        if (id === "ms-python.python") {
          return { isActive: true };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());
      let dismissWarning!: () => void;
      mockShowWarningMessage.mockReturnValue(
        new Promise<undefined>((resolve) => {
          dismissWarning = () => resolve(undefined);
        }),
      );

      const initializing = service.initialize();
      try {
        await vi.waitUntil(() => service.isAvailable());
        expect(await initializing).toBe(true);
      } finally {
        dismissWarning();
        await initializing;
      }
    });

    it("should warn when PET is missing from both extensions", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return {
            isActive: true,
            extensionPath: "/python/ext/path",
            activate: vi.fn(),
          };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      await service.initialize();

      const petBinary = process.platform === "win32" ? "pet.exe" : "pet";
      expect(mockExistsSync).toHaveBeenCalledWith(
        path.join("/ext/path", "python-env-tools", "bin", petBinary),
      );
      expect(mockExistsSync).toHaveBeenCalledWith(
        path.join("/python/ext/path", "python-env-tools", "bin", petBinary),
      );
      expect(mockShowWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining("PET binary missing"),
        "Don't show again",
        "Learn More",
      );
    });

    it("should fall back to Python extension when PET is missing", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);

      const fallbackApi = makeMockPythonExtApi();
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const result = await service.initialize();

      expect(result).toBe(true);
      expect(service.isAvailable()).toBe(true);
      expect(service.hasFullApi()).toBe(false);
      expect(service.getApi()).toBeUndefined();
    });

    it("should forward fallback environment change events", async function () {
      let onChange: (() => void) | undefined;
      const fallbackApi = makeMockPythonExtApi({
        onDidChangeActiveEnvironmentPath: vi.fn((listener) => {
          onChange = listener;
          return { dispose: vi.fn() };
        }),
      });
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);
      const emitter = (
        service as unknown as {
          _onDidChangeEnvironment: { fire: (event: unknown) => void };
        }
      )._onDidChangeEnvironment;
      const fire = vi.spyOn(emitter, "fire");

      await service.initialize();
      expect(
        fallbackApi.environments.onDidChangeActiveEnvironmentPath,
      ).toHaveBeenCalled();
      expect(onChange).toBeDefined();
      onChange?.();

      expect(fire).toHaveBeenCalledWith({});
    });

    it("should show PET warning notification once", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      await service.initialize();

      expect(mockShowWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining("PET binary missing"),
        "Don't show again",
        "Learn More",
      );
    });

    it("should open link when Learn More is selected on PET warning", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue("Learn More");
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      const mockOpenExternal = vi.mocked(vscode.env.openExternal);
      await service.initialize();

      expect(mockOpenExternal).toHaveBeenCalled();
    });

    it("should not show warning again if already shown in current session", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      await service.initialize();
      expect(mockShowWarningMessage).toHaveBeenCalledTimes(1);

      // Reset initialized flag to allow a second initialize() call on the same
      // instance, keeping _petWarningShown=true to exercise the early-return path.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (service as any)._initialized = false;
      await service.initialize();

      expect(mockShowWarningMessage).toHaveBeenCalledTimes(1);
    });

    it("should disable environments extension when that button is selected", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(
        "Disable Environments Extension",
      );
      mockShowInformationMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      const mockConfig = {
        get: vi.fn().mockReturnValue(true),
        update: vi.fn().mockResolvedValue(undefined),
      };
      mockGetConfiguration.mockReturnValue(mockConfig);

      await service.initialize();

      expect(mockConfig.update).toHaveBeenCalledWith(
        "useEnvironmentsExtension",
        false,
        vscode.ConfigurationTarget.Global,
      );
      expect(mockShowInformationMessage).toHaveBeenCalledWith(
        expect.stringContaining("Reload"),
        "Reload Now",
      );
    });

    it("should reload window when Reload Now selected after disabling environments extension", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(
        "Disable Environments Extension",
      );
      mockShowInformationMessage.mockResolvedValue("Reload Now");
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      const mockConfig = {
        get: vi.fn().mockReturnValue(true),
        update: vi.fn().mockResolvedValue(undefined),
      };
      mockGetConfiguration.mockReturnValue(mockConfig);

      await service.initialize();

      expect(mockExecuteCommand).toHaveBeenCalledWith(
        "workbench.action.reloadWindow",
      );
    });
  });

  describe("showPetWarningDialog", function () {
    it("should show warning and persist when Don't show again clicked", async function () {
      const ctx = makeMockContext();
      mockShowWarningMessage.mockResolvedValue("Don't show again");
      mockGetConfiguration.mockReturnValue({
        get: vi.fn().mockReturnValue(false),
      });

      await showPetWarningDialog(ctx);

      expect(mockShowWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining("PET binary missing"),
        "Don't show again",
        "Learn More",
      );
      expect(
        ctx.globalState.update as ReturnType<typeof vi.fn>,
      ).toHaveBeenCalledWith("ansible.petWarningShown", true);
    });

    it("should not persist when dismissed without action", async function () {
      const ctx = makeMockContext();
      mockShowWarningMessage.mockResolvedValue(undefined);

      await showPetWarningDialog(ctx);

      expect(
        ctx.globalState.update as ReturnType<typeof vi.fn>,
      ).not.toHaveBeenCalled();
    });

    it("should open external link when Learn More is selected", async function () {
      mockGetConfiguration.mockReturnValue({
        get: vi.fn().mockReturnValue(false),
      });
      mockShowWarningMessage.mockResolvedValue("Learn More");

      const mockOpenExternal = vi.mocked(vscode.env.openExternal);
      await showPetWarningDialog(makeMockContext());

      expect(mockOpenExternal).toHaveBeenCalled();
    });

    it("should include Disable button when useEnvironmentsExtension is enabled", async function () {
      const mockConfig = {
        get: vi.fn().mockReturnValue(true),
        update: vi.fn().mockResolvedValue(undefined),
      };
      mockGetConfiguration.mockReturnValue(mockConfig);
      mockShowWarningMessage.mockResolvedValue(
        "Disable Environments Extension",
      );
      mockShowInformationMessage.mockResolvedValue(undefined);

      await showPetWarningDialog(makeMockContext());

      expect(mockShowWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining("Disabling the Environments extension"),
        "Disable Environments Extension",
        "Don't show again",
        "Learn More",
      );
      expect(mockConfig.update).toHaveBeenCalledWith(
        "useEnvironmentsExtension",
        false,
        vscode.ConfigurationTarget.Global,
      );
    });

    it("should reload window when Reload Now selected after disabling", async function () {
      const mockConfig = {
        get: vi.fn().mockReturnValue(true),
        update: vi.fn().mockResolvedValue(undefined),
      };
      mockGetConfiguration.mockReturnValue(mockConfig);
      mockShowWarningMessage.mockResolvedValue(
        "Disable Environments Extension",
      );
      mockShowInformationMessage.mockResolvedValue("Reload Now");

      await showPetWarningDialog(makeMockContext());

      expect(mockExecuteCommand).toHaveBeenCalledWith(
        "workbench.action.reloadWindow",
      );
    });

    it("should handle undefined context gracefully", async function () {
      mockGetConfiguration.mockReturnValue({
        get: vi.fn().mockReturnValue(false),
      });
      mockShowWarningMessage.mockResolvedValue("Don't show again");

      await showPetWarningDialog(undefined);

      expect(mockShowWarningMessage).toHaveBeenCalled();
    });
  });

  describe("initialize — PET warning globalState persistence", function () {
    it("should skip warning when globalState already set", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/envs/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      const ctx = makeMockContext({ "ansible.petWarningShown": true });
      await service.initialize(ctx);

      expect(mockShowWarningMessage).not.toHaveBeenCalled();
    });

    it("should still fall back to Python extension even when warning suppressed", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/envs/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      const ctx = makeMockContext({ "ansible.petWarningShown": true });
      const result = await service.initialize(ctx);

      expect(result).toBe(true);
      expect(service.hasFullApi()).toBe(false);
    });
  });

  describe("initialize — no extensions", function () {
    it("should return false when no Python extensions are installed", async function () {
      mockGetExtension.mockReturnValue(undefined);
      mockPythonExtApi.mockRejectedValue(new Error("Extension not found"));

      const result = await service.initialize();

      expect(result).toBe(false);
      expect(service.isAvailable()).toBe(false);
    });

    it("should handle activation errors gracefully", async function () {
      mockGetExtension.mockReturnValue({
        isActive: false,
        extensionPath: "/ext/path",
        exports: undefined,
        activate: vi.fn().mockRejectedValue(new Error("Activation failed")),
      });
      mockExistsSync.mockReturnValue(true);

      const result = await service.initialize();

      expect(result).toBe(false);
    });
  });

  describe("_isPetAvailable", function () {
    it("should check for pet binary on linux/mac", async function () {
      const originalPlatform = process.platform;
      try {
        Object.defineProperty(process, "platform", {
          value: "linux",
          configurable: true,
        });

        mockGetExtension.mockReturnValue({
          isActive: true,
          extensionPath: "/ext/path",
          exports: makeMockEnvsApi(),
          activate: vi.fn(),
        });
        mockExistsSync.mockReturnValue(true);

        await service.initialize();

        expect(mockExistsSync).toHaveBeenCalledWith(
          expect.stringContaining("pet"),
        );
        expect(mockExistsSync).not.toHaveBeenCalledWith(
          expect.stringContaining("pet.exe"),
        );
      } finally {
        Object.defineProperty(process, "platform", {
          value: originalPlatform,
          configurable: true,
        });
      }
    });
  });

  describe("getEnvironment — fallback path", function () {
    it("should resolve environment via Python extension fallback", async function () {
      const fallbackApi = makeMockPythonExtApi();

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const result = await service.initialize();
      expect(result).toBe(true);

      const env = await service.getEnvironment();

      expect(env).toBeDefined();
      expect(env?.execInfo.run.executable).toBe("/usr/bin/python3");
      expect(env?.version).toBe("3.11.5");
    });

    it("should return undefined and log when fallback resolveEnvironment throws", async function () {
      const fallbackApi = makeMockPythonExtApi({
        resolveEnvironment: vi
          .fn()
          .mockRejectedValue(new Error("resolve boom")),
      });

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      await service.initialize();
      const env = await service.getEnvironment();

      expect(env).toBeUndefined();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Error getting environment (python ext)"),
      );
    });

    it("should return undefined when fallback resolves to nothing", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);

      const fallbackApi = makeMockPythonExtApi({
        resolveEnvironment: vi.fn().mockResolvedValue(undefined),
      });
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();
      const env = await service.getEnvironment();

      expect(env).toBeUndefined();
    });

    it("should default to first workspace folder when using fallback API", async function () {
      const mockGetActiveEnvPath = vi.fn().mockReturnValue({
        id: "workspace-env",
        path: "/workspace/venv/bin/python",
      });

      const fallbackApi = makeMockPythonExtApi({
        getActiveEnvironmentPath: mockGetActiveEnvPath,
        resolveEnvironment: vi.fn().mockResolvedValue({
          id: "workspace-env",
          executable: {
            uri: { fsPath: "/workspace/venv/bin/python" },
          },
          version: { major: 3, minor: 11, micro: 5 },
        }),
      });

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const workspaceUri = vscode.Uri.file("/workspace");
      Object.defineProperty(vscode.workspace, "workspaceFolders", {
        value: [{ uri: workspaceUri } as vscode.WorkspaceFolder],
        configurable: true,
      });

      await service.initialize();
      await service.getEnvironment(undefined);

      // Should pass workspace URI to getActiveEnvironmentPath
      expect(mockGetActiveEnvPath).toHaveBeenCalledWith(workspaceUri);
    });

    it("should use explicit scope with fallback API", async function () {
      const mockGetActiveEnvPath = vi.fn().mockReturnValue({
        id: "explicit-env",
        path: "/explicit/venv/bin/python",
      });

      const fallbackApi = makeMockPythonExtApi({
        getActiveEnvironmentPath: mockGetActiveEnvPath,
      });

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const explicitScope = vscode.Uri.file("/explicit/workspace");
      Object.defineProperty(vscode.workspace, "workspaceFolders", {
        value: [
          {
            uri: vscode.Uri.file("/default/workspace"),
          } as vscode.WorkspaceFolder,
        ],
        configurable: true,
      });

      // Mock getWorkspaceFolder to return a folder for the explicit scope
      const mockGetWorkspaceFolder = vi.fn().mockReturnValue({
        uri: explicitScope,
        name: "explicit",
        index: 0,
      });
      Object.defineProperty(vscode.workspace, "getWorkspaceFolder", {
        value: mockGetWorkspaceFolder,
        configurable: true,
      });

      await service.initialize();
      await service.getEnvironment(explicitScope);

      // Should use explicit scope, not default workspace
      expect(mockGetActiveEnvPath).toHaveBeenCalledWith(explicitScope);
    });
  });

  describe("getEnvironment — primary path", function () {
    it("should call API getEnvironment with scope", async function () {
      const mockEnv = {
        envId: { id: "test", managerId: "test" },
        name: "Python 3.11",
        displayName: "Python 3.11.0",
        version: "3.11.0",
        execInfo: { run: { executable: "/usr/bin/python3" } },
      };

      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(mockEnv),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.getEnvironment();

      expect(result).toEqual(mockEnv);
    });

    it("should not fall back when envs API returns null", async function () {
      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(null),
      });
      const fallbackApi = makeMockPythonExtApi();

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: mockApi,
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();
      const result = await service.getEnvironment();

      expect(result).toBeNull();
      expect(
        fallbackApi.environments.getActiveEnvironmentPath,
      ).not.toHaveBeenCalled();
    });

    it("should fall back when envs API returns undefined", async function () {
      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(undefined),
      });
      const fallbackApi = makeMockPythonExtApi();

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: mockApi,
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();
      const result = await service.getEnvironment();

      expect(result?.execInfo.run.executable).toBe("/usr/bin/python3");
      expect(
        fallbackApi.environments.getActiveEnvironmentPath,
      ).toHaveBeenCalled();
    });

    it("should fall back when envs API throws", async function () {
      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockRejectedValue(new Error("API error")),
      });
      const fallbackApi = makeMockPythonExtApi();

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: mockApi,
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();
      const result = await service.getEnvironment();

      expect(result).toBeDefined();
      expect(result?.execInfo.run.executable).toBe("/usr/bin/python3");
    });
  });

  describe("getEnvironment — scope resolution", function () {
    it("should use provided scope when explicitly passed", async function () {
      const mockGetEnvironment = vi.fn().mockResolvedValue({
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/workspace/venv/bin/python" } },
      });

      const mockApi = makeMockEnvsApi({
        getEnvironment: mockGetEnvironment,
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      const explicitScope = vscode.Uri.file("/explicit/workspace");
      Object.defineProperty(vscode.workspace, "workspaceFolders", {
        value: [
          {
            uri: vscode.Uri.file("/default/workspace"),
          } as vscode.WorkspaceFolder,
        ],
        configurable: true,
      });

      // Mock getWorkspaceFolder to return a folder for the explicit scope (file is inside workspace)
      const mockGetWorkspaceFolder = vi.fn().mockReturnValue({
        uri: explicitScope,
        name: "explicit",
        index: 0,
      });
      Object.defineProperty(vscode.workspace, "getWorkspaceFolder", {
        value: mockGetWorkspaceFolder,
        configurable: true,
      });

      await service.initialize();
      await service.getEnvironment(explicitScope);

      // Should pass the explicit scope, not the workspace folder
      expect(mockGetEnvironment).toHaveBeenCalledWith(explicitScope);
    });

    it("should default to first workspace folder when scope is undefined", async function () {
      const mockGetEnvironment = vi.fn().mockResolvedValue({
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/workspace/venv/bin/python" } },
      });

      const mockApi = makeMockEnvsApi({
        getEnvironment: mockGetEnvironment,
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      const workspaceUri = vscode.Uri.file("/workspace");
      Object.defineProperty(vscode.workspace, "workspaceFolders", {
        value: [{ uri: workspaceUri } as vscode.WorkspaceFolder],
        configurable: true,
      });

      await service.initialize();
      await service.getEnvironment(undefined);

      // Should use first workspace folder as scope
      expect(mockGetEnvironment).toHaveBeenCalledWith(workspaceUri);
    });

    it("should pass undefined to API when no scope and no workspace folders", async function () {
      const mockGetEnvironment = vi.fn().mockResolvedValue({
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/usr/bin/python" } },
      });

      const mockApi = makeMockEnvsApi({
        getEnvironment: mockGetEnvironment,
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      Object.defineProperty(vscode.workspace, "workspaceFolders", {
        value: undefined,
        configurable: true,
      });

      await service.initialize();
      await service.getEnvironment(undefined);

      // Should pass undefined when no workspace folders
      expect(mockGetEnvironment).toHaveBeenCalledWith(undefined);
    });

    it("should default to first workspace in multi-workspace setup", async function () {
      const mockGetEnvironment = vi.fn().mockResolvedValue({
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/workspace1/venv/bin/python" } },
      });

      const mockApi = makeMockEnvsApi({
        getEnvironment: mockGetEnvironment,
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      const workspace1Uri = vscode.Uri.file("/workspace1");
      const workspace2Uri = vscode.Uri.file("/workspace2");
      Object.defineProperty(vscode.workspace, "workspaceFolders", {
        value: [
          { uri: workspace1Uri } as vscode.WorkspaceFolder,
          { uri: workspace2Uri } as vscode.WorkspaceFolder,
        ],
        configurable: true,
      });

      await service.initialize();
      await service.getEnvironment(undefined);

      // Should use first workspace folder in multi-workspace
      expect(mockGetEnvironment).toHaveBeenCalledWith(workspace1Uri);
    });

    it("should use workspace folder for files outside workspace", async function () {
      const mockGetEnvironment = vi.fn().mockResolvedValue({
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/workspace/venv/bin/python" } },
      });

      const mockApi = makeMockEnvsApi({
        getEnvironment: mockGetEnvironment,
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      const workspaceUri = vscode.Uri.file("/workspace");
      const outsideFileUri = vscode.Uri.file("/tmp/outside_workspace.yml");

      Object.defineProperty(vscode.workspace, "workspaceFolders", {
        value: [{ uri: workspaceUri } as vscode.WorkspaceFolder],
        configurable: true,
      });

      // Mock getWorkspaceFolder to return undefined for files outside workspace
      const mockGetWorkspaceFolder = vi.fn().mockReturnValue(undefined);
      Object.defineProperty(vscode.workspace, "getWorkspaceFolder", {
        value: mockGetWorkspaceFolder,
        configurable: true,
      });

      await service.initialize();
      await service.getEnvironment(outsideFileUri);

      // Should use workspace folder instead of the file URI
      expect(mockGetWorkspaceFolder).toHaveBeenCalledWith(outsideFileUri);
      expect(mockGetEnvironment).toHaveBeenCalledWith(workspaceUri);
    });
  });

  describe("getEnvironments", function () {
    it("should return empty array when no API available", async function () {
      mockGetExtension.mockReturnValue(undefined);
      mockPythonExtApi.mockRejectedValue(new Error("no ext"));

      const result = await service.getEnvironments();

      expect(result).toEqual([]);
    });

    it("should return empty array and log when fallback resolveEnvironment throws", async function () {
      const fallbackApi = makeMockPythonExtApi({
        known: [{ id: "env-1", path: "/usr/bin/python3" }],
        resolveEnvironment: vi.fn().mockRejectedValue(new Error("list boom")),
      });

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      await service.initialize();
      const result = await service.getEnvironments();

      expect(result).toEqual([]);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Error getting environments (python ext)"),
      );
    });

    it("should call API getEnvironments with scope", async function () {
      const mockEnvs = [
        { envId: { id: "1" }, name: "Python 3.11" },
        { envId: { id: "2" }, name: "Python 3.12" },
      ];

      const mockApi = makeMockEnvsApi({
        getEnvironments: vi.fn().mockResolvedValue(mockEnvs),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.getEnvironments("all");

      expect(result).toEqual(mockEnvs);
    });
  });

  describe("getExecutablePath", function () {
    it("should return undefined when no environment", async function () {
      mockGetExtension.mockReturnValue(undefined);
      mockPythonExtApi.mockRejectedValue(new Error("no ext"));

      const result = await service.getExecutablePath();

      expect(result).toBeUndefined();
    });

    it("should return executable path from environment", async function () {
      const mockEnv = {
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/usr/bin/python3.11" } },
      };

      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(mockEnv),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.getExecutablePath();

      expect(result).toBe("/usr/bin/python3.11");
    });
  });

  describe("selectEnvironment", function () {
    it("should execute python-envs.set when Environments API available", async function () {
      const mockApi = makeMockEnvsApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);
      mockExecuteCommand.mockResolvedValue(undefined);

      await service.initialize();
      await service.selectEnvironment();

      expect(mockExecuteCommand).toHaveBeenCalledWith("python-envs.set");
    });

    it("should fall back to python.setInterpreter when python-envs.set fails", async function () {
      const mockApi = makeMockEnvsApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      mockExecuteCommand
        .mockRejectedValueOnce(new Error("Command not found"))
        .mockResolvedValueOnce(undefined);

      await service.initialize();
      await service.selectEnvironment();

      expect(mockExecuteCommand).toHaveBeenCalledWith("python.setInterpreter");
    });

    it("should use python.setInterpreter when only fallback is active", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());
      mockExecuteCommand.mockResolvedValue(undefined);

      await service.initialize();
      await service.selectEnvironment();

      expect(mockExecuteCommand).toHaveBeenCalledWith("python.setInterpreter");
    });
  });

  describe("hasFullApi", function () {
    it("should return false before initialization", function () {
      expect(service.hasFullApi()).toBe(false);
    });

    it("should return true with Environments API", async function () {
      const mockApi = makeMockEnvsApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();

      expect(service.hasFullApi()).toBe(true);
    });

    it("should return false with only fallback API", async function () {
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());

      await service.initialize();

      expect(service.hasFullApi()).toBe(false);
    });
  });

  describe("showExtensionNotInstalledWarning", function () {
    it("should show warning message", function () {
      mockShowWarningMessage.mockResolvedValue(undefined);

      service.showExtensionNotInstalledWarning();

      expect(mockShowWarningMessage).toHaveBeenCalledWith(
        expect.stringContaining(
          "Python Environments extension is not installed",
        ),
        "Install Extension",
      );
    });

    it("should execute install command when Install Extension selected", async function () {
      mockShowWarningMessage.mockResolvedValue("Install Extension");

      service.showExtensionNotInstalledWarning();

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mockExecuteCommand).toHaveBeenCalledWith(
        "workbench.extensions.installExtension",
        PYTHON_ENVS_EXTENSION_ID,
      );
    });
  });

  describe("dispose", function () {
    it("should dispose all subscriptions", async function () {
      const mockDispose = vi.fn();
      const mockOnDidChange = vi.fn().mockReturnValue({
        dispose: mockDispose,
      });

      const mockApi = makeMockEnvsApi({
        onDidChangeEnvironment: mockOnDidChange,
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      service.dispose();

      expect(mockDispose).toHaveBeenCalled();
    });
  });

  describe("_checkAndPromptForSetting", function () {
    it("continues initialization when the settings warning fails", async function () {
      mockGetConfiguration.mockReturnValue({
        get: vi.fn().mockReturnValue(false),
      });
      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: undefined,
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(true);
      const error = new Error("Warning failed");
      mockShowWarningMessage.mockRejectedValue(error);
      mockPythonExtApi.mockResolvedValue(makeMockPythonExtApi());
      const warn = vi.spyOn(console, "warn");

      expect(await service.initialize()).toBe(true);
      expect(warn).toHaveBeenCalledWith(
        "[Ansible] Failed to prompt for Python setting:",
        error,
      );
      expect(service.isAvailable()).toBe(true);
    });

    it("should enable setting when user selects Enable Setting", async function () {
      const mockConfig = {
        get: vi.fn().mockReturnValue(false),
        update: vi.fn().mockResolvedValue(undefined),
      };
      mockGetConfiguration.mockReturnValue(mockConfig);
      mockShowWarningMessage.mockResolvedValue("Enable Setting");
      mockShowInformationMessage.mockResolvedValue(undefined);

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: undefined,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();

      expect(mockConfig.update).toHaveBeenCalledWith(
        "useEnvironmentsExtension",
        true,
        2,
      );
    });

    it("should not prompt when setting is already enabled", async function () {
      const mockConfig = {
        get: vi.fn().mockReturnValue(true),
        update: vi.fn(),
      };
      mockGetConfiguration.mockReturnValue(mockConfig);

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: undefined,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();

      expect(mockShowWarningMessage).not.toHaveBeenCalled();
    });
  });

  describe("getVersion", function () {
    it("should return version from environment", async function () {
      const mockEnv = {
        envId: { id: "test", managerId: "test" },
        version: "3.11.5",
        execInfo: { run: { executable: "/usr/bin/python3" } },
      };

      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(mockEnv),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.getVersion();

      expect(result).toBe("3.11.5");
    });

    it("should return undefined when no environment", async function () {
      mockGetExtension.mockReturnValue(undefined);
      mockPythonExtApi.mockRejectedValue(new Error("no ext"));

      const result = await service.getVersion();

      expect(result).toBeUndefined();
    });
  });

  describe("getDisplayName", function () {
    it("should return displayName from environment", async function () {
      const mockEnv = {
        envId: { id: "test", managerId: "test" },
        displayName: "Python 3.11.5 (myenv)",
        execInfo: { run: { executable: "/usr/bin/python3" } },
      };

      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(mockEnv),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.getDisplayName();

      expect(result).toBe("Python 3.11.5 (myenv)");
    });

    it("should return undefined when no environment", async function () {
      mockGetExtension.mockReturnValue(undefined);
      mockPythonExtApi.mockRejectedValue(new Error("no ext"));

      const result = await service.getDisplayName();

      expect(result).toBeUndefined();
    });
  });

  describe("resolveInterpreterPath", function () {
    it("should return user-configured path when provided and valid", async function () {
      const mockApi = makeMockEnvsApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.resolveInterpreterPath(
        "/custom/python3",
        vscode.Uri.file("/workspace"),
      );

      expect(result).toBe("/custom/python3");
    });

    it("should fall back to getExecutablePath when no user path provided", async function () {
      const mockEnv = {
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/usr/bin/python3.11" } },
      };

      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(mockEnv),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.resolveInterpreterPath(undefined);

      expect(result).toBe("/usr/bin/python3.11");
    });

    it("should fall back to getExecutablePath when user path is empty", async function () {
      const mockEnv = {
        envId: { id: "test", managerId: "test" },
        execInfo: { run: { executable: "/usr/bin/python3.11" } },
      };

      const mockApi = makeMockEnvsApi({
        getEnvironment: vi.fn().mockResolvedValue(mockEnv),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.resolveInterpreterPath("   ");

      expect(result).toBe("/usr/bin/python3.11");
    });

    it("should expand user path when tilde is missing a slash", async function () {
      const mockApi = makeMockEnvsApi();
      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);

      await service.initialize();
      const result = await service.resolveInterpreterPath(
        "~.miniconda/envs/ansible/bin/python",
      );

      expect(result).toBe(
        path.join(os.homedir(), ".miniconda/envs/ansible/bin/python"),
      );
    });
  });

  describe("getEnvironments — error handling", function () {
    it("should return fallback results when envs API throws", async function () {
      const fallbackApi = makeMockPythonExtApi({
        known: [],
      });

      const mockApi = makeMockEnvsApi({
        getEnvironments: vi.fn().mockRejectedValue(new Error("API error")),
      });

      mockGetExtension.mockReturnValue({
        isActive: true,
        extensionPath: "/ext/path",
        exports: mockApi,
        activate: vi.fn(),
      });
      mockExistsSync.mockReturnValue(true);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      await service.initialize();
      const result = await service.getEnvironments();

      expect(result).toEqual([]);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Error getting environments (envs API)"),
      );
    });
  });

  describe("getEnvironmentsFromPythonExt — with known environments", function () {
    it("should resolve and adapt known environments from fallback API", async function () {
      const mockKnownEnv = { id: "known-env", path: "/usr/bin/python3" };
      const mockResolvedEnv = {
        id: "known-env",
        path: "/usr/bin/python3",
        executable: {
          uri: { fsPath: "/usr/bin/python3" },
          sysPrefix: "/usr",
        },
        environment: {
          type: "VirtualEnvironment",
          name: "myenv",
        },
        version: {
          major: 3,
          minor: 11,
          micro: 5,
        },
      };

      const fallbackApi = makeMockPythonExtApi({
        known: [mockKnownEnv],
        resolveEnvironment: vi.fn().mockResolvedValue(mockResolvedEnv),
      });

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();
      const result = await service.getEnvironments();

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe("myenv");
      expect(result[0].version).toBe("3.11.5");
      expect(result[0].execInfo.run.executable).toBe("/usr/bin/python3");
    });

    it("should skip environments that fail to resolve", async function () {
      const mockKnownEnv1 = { id: "env-1", path: "/usr/bin/python3" };
      const mockKnownEnv2 = { id: "env-2", path: "/usr/bin/python3.12" };

      const fallbackApi = makeMockPythonExtApi({
        known: [mockKnownEnv1, mockKnownEnv2],
        resolveEnvironment: vi
          .fn()
          .mockResolvedValueOnce(undefined)
          .mockResolvedValueOnce({
            id: "env-2",
            executable: {
              uri: { fsPath: "/usr/bin/python3.12" },
              sysPrefix: "/usr",
            },
            environment: { type: "System", name: "system" },
            version: { major: 3, minor: 12, micro: 0 },
          }),
      });

      mockGetExtension.mockImplementation((id: string) => {
        if (id === PYTHON_ENVS_EXTENSION_ID) {
          return {
            isActive: true,
            extensionPath: "/ext/path",
            exports: makeMockEnvsApi(),
            activate: vi.fn(),
          };
        }
        if (id === "ms-python.python") {
          return { isActive: true, activate: vi.fn() };
        }
        return undefined;
      });
      mockExistsSync.mockReturnValue(false);
      mockShowWarningMessage.mockResolvedValue(undefined);
      mockPythonExtApi.mockResolvedValue(fallbackApi);

      await service.initialize();
      const result = await service.getEnvironments();

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe("system");
    });
  });
});
