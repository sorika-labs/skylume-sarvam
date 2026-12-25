export type ApricityAgentBinaryKind = "native-binary";

export interface ApricityAgentRuntimeDescriptor {
  binaryKind: ApricityAgentBinaryKind;
  binaryEnvVar: string;
  bundledResourceDir: string;
  version: string;
  spawnArgs: string[];
  nativeConfigDir: string;
  nativeConfigFileName: string;
  missingBinaryMessage: string;
  resolveEntrySegments(platform: string): string[];
  /**
   * 桌面端把 agent 的 JS bundle（apricity.cjs）打进 resources/glm，由 app 内置的 Electron Node runtime
   * （ELECTRON_RUN_AS_NODE）直接执行，避免再随包内置一份独立 Node 二进制。
   * 这里只放纯 JS 入口文件名，平台无关（与 resolveEntrySegments 的原生二进制路径平行）。
   */
  nodeBundleEntryFile: string;
  resolveNodeBundleSegments(): string[];
}

export function resolvePlatformBinaryName(binaryName: string, platform: string): string {
  return platform === "win32" ? `${binaryName}.exe` : binaryName;
}

export const APRICITY_AGENT_RUNTIME: ApricityAgentRuntimeDescriptor = {
  binaryKind: "native-binary",
  binaryEnvVar: "APRICITY_BINARY_PATH",
  bundledResourceDir: "glm",
  version: "0.13.3",
  spawnArgs: ["app-server", "--stdio"],
  nativeConfigDir: ".apricity/cli",
  nativeConfigFileName: "config.json",
  missingBinaryMessage:
    "[Apricity Agent] glm binary not found; set APRICITY_AGENT_WORKDIR or APRICITY_BINARY_PATH, or prepare GLM runtime assets first",
  resolveEntrySegments: (platform) => [resolvePlatformBinaryName("apricity-agent", platform)],
  nodeBundleEntryFile: "apricity.cjs",
  resolveNodeBundleSegments() {
    return [this.nodeBundleEntryFile];
  },
};

export function getApricityAgentRuntime(): ApricityAgentRuntimeDescriptor {
  return APRICITY_AGENT_RUNTIME;
}
