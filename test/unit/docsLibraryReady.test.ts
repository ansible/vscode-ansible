import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import {
  makeDocsLibraryReadyHandler,
  type DocsLibraryReadyParams,
} from "@src/extension";

describe("makeDocsLibraryReadyHandler", () => {
  let resolve: Mock<() => void>;
  let setReady: Mock<() => void>;
  let handler: (payload: DocsLibraryReadyParams) => void;

  beforeEach(() => {
    resolve = vi.fn<() => void>();
    setReady = vi.fn<() => void>();
    handler = makeDocsLibraryReadyHandler({ resolve, setReady });
  });

  it("resolves the gate and marks ready when success is true", () => {
    handler({ success: true, modulesCount: 42 });
    expect(setReady).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("does not resolve the gate and does not mark ready when success is false", () => {
    handler({ success: false, modulesCount: 0 });
    expect(setReady).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();
  });

  it("resolves the gate when modulesCount is non-zero and success is true", () => {
    handler({ success: true, modulesCount: 10 });
    expect(setReady).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("does not resolve the gate when success is false regardless of modulesCount", () => {
    handler({ success: false, modulesCount: 5 });
    expect(setReady).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();
  });
});
