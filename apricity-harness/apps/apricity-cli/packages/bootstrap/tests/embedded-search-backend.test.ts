import { describe, expect, it } from "vitest";
import { resolveDefaultEmbeddedSearchBackend } from "../src/app/embedded-search-backend.js";

describe("resolveDefaultEmbeddedSearchBackend", () => {
  it("uses bundled bfs, ugrep, and ripgrep paths by default", () => {
    expect(
      resolveDefaultEmbeddedSearchBackend({
        env: {
          APRICITY_BFS_BINARY: "/opt/apricity/tools/bfs/bfs",
          APRICITY_RG_BINARY: "/opt/apricity/tools/ripgrep/rg",
          APRICITY_UGREP_BINARY: "/opt/apricity/tools/ugrep/ugrep",
        },
      }),
    ).toEqual({
      kind: "native-binaries",
      findCommand: "/opt/apricity/tools/bfs/bfs",
      grepCommand: "/opt/apricity/tools/ugrep/ugrep",
      rgCommand: "/opt/apricity/tools/ripgrep/rg",
    });
  });

  it("falls back to bfs, ugrep, and rg command names when bundled paths are unavailable", () => {
    expect(resolveDefaultEmbeddedSearchBackend({ env: {} })).toEqual({
      kind: "native-binaries",
      findCommand: "bfs",
      grepCommand: "ugrep",
      rgCommand: "rg",
    });
  });

  it("preserves the explicit internal CLI compatibility override", () => {
    expect(
      resolveDefaultEmbeddedSearchBackend({
        env: { APRICITY_EMBEDDED_SEARCH_COMMAND: "/tmp/apricity-test" },
      }),
    ).toEqual({
      kind: "internal-cli",
      command: "/tmp/apricity-test",
      args: ["__internal-search"],
    });
  });
});
