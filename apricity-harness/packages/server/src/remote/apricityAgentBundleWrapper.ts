// 远端 Apricity Agent 以「独立 node + 编译产物 apricity.cjs」的形态运行，而不是各平台内嵌 node 的原生二进制。
// 远端部署时本来就有一份独立 node（用于跑 apricity-server.cjs），agent 复用它执行 apricity.cjs 即可。
//
// 部署布局：把 apricity.cjs 放到 agents/<provider>/apricity.cjs，再写一个同名 wrapper —— 就是 resolver
// 期望找到的可执行入口（如 agents/glm/apricity-agent）—— 由它用远端 node 执行 apricity.cjs。
// 这样 provider runtime resolver 不需要区分原生/JS，照旧找 apricity-agent 这个可执行文件即可。
// 开发态与生产态共用同一份 wrapper 语义。

export const REMOTE_AGENT_BUNDLE_NAME = "apricity.cjs";

export function buildRemoteAgentBundleWrapper(runtimeResourceDir: string): string {
  return [
    "#!/bin/sh",
    "set -eu",
    'runtime_root="${APRICITY_SERVER_RUNTIME_ROOT:-$HOME/.apricity/server}"',
    `exec "$runtime_root/node" "$HOME/.apricity/server/agents/${runtimeResourceDir}/${REMOTE_AGENT_BUNDLE_NAME}" "$@"`,
    "",
  ].join("\n");
}

export function isRemoteAgentBundleWrapperCurrent(
  content: string,
  runtimeResourceDir: string,
): boolean {
  return content.replace(/\r\n/g, "\n") === buildRemoteAgentBundleWrapper(runtimeResourceDir);
}
