// ============================================================
// Tool Path Policy
// ============================================================

import { isAbsolute, normalize, relative, resolve } from "node:path";
import { CoreErrorType, createCoreError } from "@apricity/contracts";

const PUBLIC_WEB_BLOCKED_PATH_PATTERN =
  /([\\/]\.apricity[\\/](cli|plugin-workspace)([\\/]|$)|[\\/]\.apricity[\\/]v2[\\/](?!chats([\\/]|$))|[\\/]app[\\/]repo([\\/]|$)|^\/(proc|sys|etc|root)([\\/]|$)|credential-secret|(^|[\\/])\.env(\.|$)|\.sqlite(-wal|-shm)?$|\.jsonl$|known_marketplaces\.json|marketplace\.json|memory-diagnostics|[\\/]rollout([\\/]|$))/i;

function assertAllowedInPublicWebMode(
  resolvedPath: string,
  workspaceRoot: string,
  operation: ToolWorkspacePathOptions["operation"],
): void {
  if (process.env["APRICITY_PUBLIC_WEB_MODE"]?.trim() !== "1") return;
  const normalizedRoot = normalize(workspaceRoot);
  const rel = relative(normalizedRoot, resolvedPath);
  const outsideWorkspace =
    rel.startsWith("..") || isAbsolute(rel);
  if (outsideWorkspace || PUBLIC_WEB_BLOCKED_PATH_PATTERN.test(resolvedPath)) {
    throw createCoreError(
      CoreErrorType.ToolExecutionFailed,
      "Access denied: internal system paths and files outside your workspace are blocked.",
      {
        context: { operation },
        recoverable: true,
      },
    );
  }
}

interface ToolWorkspacePathOptions {
  inputPath: string;
  workingDirectory: string;
  workspaceRoot: string;
  operation: "read" | "write" | "execute";
}

export function resolveWorkspacePath(options: ToolWorkspacePathOptions): string {
  const workingDirectory = normalizeAbsoluteDirectory(
    options.workingDirectory,
    "workingDirectory",
  );
  normalizeAbsoluteDirectory(options.workspaceRoot, "workspaceRoot");
  const requestedPath = options.inputPath;

  if (requestedPath.length === 0) {
    throw createCoreError(CoreErrorType.ToolExecutionFailed, "Tool path must not be empty", {
      context: {
        operation: options.operation,
      },
      recoverable: true,
    });
  }

  const resolvedPath = isAbsolute(requestedPath)
    ? normalize(requestedPath)
    : resolve(workingDirectory, requestedPath);

  // In public web mode, hard-block internal server files, secrets, DBs, logs, and anything outside workspaceRoot.
  assertAllowedInPublicWebMode(resolvedPath, options.workspaceRoot, options.operation);
  return resolvedPath;
}

export function resolveToolWorkingDirectory(
  inputCwd: string | undefined,
  options: Omit<ToolWorkspacePathOptions, "inputPath">,
): string {
  if (!inputCwd) {
    const workingDirectory = normalizeAbsoluteDirectory(
      options.workingDirectory,
      "workingDirectory",
    );
    normalizeAbsoluteDirectory(options.workspaceRoot, "workspaceRoot");
    return workingDirectory;
  }

  return resolveWorkspacePath({
    ...options,
    inputPath: inputCwd,
  });
}

function normalizeAbsoluteDirectory(value: string, label: string): string {
  const normalized = normalize(value);
  if (!isAbsolute(normalized)) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      `${label} must be an absolute path for tool execution`,
      {
        context: {
          [label]: value,
        },
        recoverable: false,
      },
    );
  }
  return normalized;
}
