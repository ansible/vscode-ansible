import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import VSCodeWorkerService from "wdio-vscode-service";
import { config } from "@root/wdio.conf";
import { PROJECT_ROOT } from "@test/setup";

type VSCodeCapability = ConstructorParameters<typeof VSCodeWorkerService>[1];

describe("WDIO VS Code launch arguments", () => {
  let storagePath: string | undefined;

  afterEach(() => {
    if (storagePath) {
      rmSync(storagePath, { recursive: true, force: true });
      storagePath = undefined;
    }
  });

  it("should override service defaults without duplicate extension arguments", async () => {
    const tmpDir = path.join(PROJECT_ROOT, "out", "tmp");
    mkdirSync(tmpDir, { recursive: true });
    storagePath = mkdtempSync(path.join(tmpDir, "wdio-launch-"));
    const capability = structuredClone(
      (config.capabilities as VSCodeCapability[])[0],
    );
    capability["wdio:vscodeOptions"] = {
      ...capability["wdio:vscodeOptions"],
      extensionPath: PROJECT_ROOT,
      storagePath,
      binary: process.execPath,
      vscodeProxyOptions: { enable: false },
    };

    const service = new VSCodeWorkerService(undefined as never, capability);
    await service.beforeSession({} as WebdriverIO.Config, capability);
    const args = capability["goog:chromeOptions"]?.args ?? [];

    expect(
      args.filter((arg) => arg.startsWith("--disable-extensions")),
    ).toEqual(["--disable-extensions=false"]);
    expect(args.filter((arg) => arg.startsWith("--extensions-dir"))).toEqual([
      `--extensions-dir=${path.join(PROJECT_ROOT, ".wdio-vscode", "extensions")}`,
    ]);
  });
});
