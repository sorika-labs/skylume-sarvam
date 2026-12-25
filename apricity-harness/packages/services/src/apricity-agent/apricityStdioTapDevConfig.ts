import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ApricityStdioTapDevState } from "@apricity/shared";
import { getAppConfigDir } from "#src/paths.js";
import { isEffectiveDevelopmentNodeEnv } from "#src/runtime-tools/nodeEnv.js";

interface ApricityStdioTapStateFile {
  enabled?: boolean;
}

export function isApricityStdioTapDevVisible(): boolean {
  return isEffectiveDevelopmentNodeEnv();
}

export function getApricityStdioTapDevDir(): string {
  return join(getAppConfigDir(), "dev");
}

export function getApricityStdioTapDevLogDir(): string {
  return join(getApricityStdioTapDevDir(), "stdio-traffic");
}

export function getApricityStdioTapDevStatePath(): string {
  return join(getApricityStdioTapDevDir(), "apricity-stdio-tap.json");
}

function readStateFile(path: string): ApricityStdioTapStateFile {
  if (!existsSync(path)) {
    return {};
  }

  try {
    const parsed = JSON.parse(readFileSync(path, "utf-8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as ApricityStdioTapStateFile) : {};
  } catch {
    return {};
  }
}

export function readApricityStdioTapDevState(): ApricityStdioTapDevState {
  const visible = isApricityStdioTapDevVisible();
  const statePath = getApricityStdioTapDevStatePath();
  const fileState = readStateFile(statePath);
  return {
    enabled: visible && fileState.enabled === true,
    visible,
    logDir: getApricityStdioTapDevLogDir(),
    statePath,
  };
}

export function setApricityStdioTapDevEnabled(enabled: boolean): ApricityStdioTapDevState {
  const visible = isApricityStdioTapDevVisible();
  const statePath = getApricityStdioTapDevStatePath();
  mkdirSync(getApricityStdioTapDevDir(), { recursive: true });
  writeFileSync(
    statePath,
    `${JSON.stringify(
      {
        // 开发态 stdio 抓包是高频原始协议帧，只能通过显式开关写旁路文件，避免误进生产日志。
        enabled: visible && enabled,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
  return readApricityStdioTapDevState();
}
