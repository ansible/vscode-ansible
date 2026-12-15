/// <reference types="wdio-vscode-service" />
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const testRoot = path.resolve(process.cwd(), ".wdio-vscode");
const extensionsDir = path.join(testRoot, "extensions");
const wdioStorageDir = path.resolve(process.cwd(), "out/tmp/wdio-storage");
const coverageTempDir = path.resolve(
  process.cwd(),
  "out/tmp/.v8-coverage-wdio",
);

function prepareCoverageCollection(): void {
  rmSync(wdioStorageDir, { recursive: true, force: true });
  rmSync(coverageTempDir, { recursive: true, force: true });
  mkdirSync(coverageTempDir, { recursive: true });
  process.env.NODE_V8_COVERAGE = coverageTempDir;
}

export const config: WebdriverIO.Config = {
  runner: "local",
  specs: ["./test/wdio/**/*.spec.ts"],
  maxInstances: 1,

  capabilities: [
    {
      browserName: "vscode",
      browserVersion: "stable",
      "wdio:vscodeOptions": {
        extensionPath: path.resolve(process.cwd()),
        storagePath: path.join(wdioStorageDir, String(process.pid)),
        workspacePath: path.resolve(process.cwd(), "test", "wdio", "fixtures"),
        userSettings: {
          "editor.fontSize": 14,
          "ansible.lightspeed.enabled": true,
          "ansible.validation.lint.enabled": false,
        },
        // Match the service defaults before it converts keys to CLI flags.
        // Kebab-case aliases would append duplicate flags instead of replacing
        // disableExtensions and extensionsDir.
        vscodeArgs: {
          extensionsDir,
          disableExtensions: false,
          disableGpu: true,
          noSandbox: true,
        },
      },
    },
  ],

  logLevel: "warn",
  bail: 0,
  // wdio-vscode-service waits for `.monaco-workbench` with this timeout, then
  // WDIO logs and swallows a before-hook failure. 10s is not enough on a
  // loaded macOS runner, so specs were starting before the window existed.
  waitforTimeout: 60000,
  connectionRetryTimeout: 120000,
  connectionRetryCount: 3,
  services: [
    [
      "vscode",
      {
        cachePath: testRoot,
      },
    ],
  ],
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    ui: "bdd",
    timeout: 120000,
  },
  onPrepare: prepareCoverageCollection,
  onComplete: () => {
    execFileSync("node", ["tools/wdio-coverage.mts"], {
      cwd: process.cwd(),
      stdio: "inherit",
    });
  },
};
