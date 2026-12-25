import {
  DEV_HELPER_APP_NAME,
  HELPER_APP_NAME,
  HELPER_DISPLAY_NAME,
} from "./helperConstants.js";
import { callBrokerMethod } from "./helperHealth.js";
import {
  isCuaPermissionStatusAvailable,
  shouldRunCuaScreenCaptureProbe,
} from "./ports.js";
import {
  BROKER_SOCKET_ENV,
  IN_PROCESS_BROKER_SOCKET,
  mintBrokerSocketPath,
  resolveBrokerSocketPath,
} from "./socketPath.js";

export {
  DEV_HELPER_APP_NAME,
  HELPER_APP_NAME,
  HELPER_DISPLAY_NAME,
  callBrokerMethod,
  isCuaPermissionStatusAvailable,
  shouldRunCuaScreenCaptureProbe,
  IN_PROCESS_BROKER_SOCKET,
  BROKER_SOCKET_ENV,
  mintBrokerSocketPath,
  resolveBrokerSocketPath,
};

export const BROKER_UNAVAILABLE_ENV = "APRICITY_CUA_BROKER_UNAVAILABLE";
export const HELPER_GHOST_CURSOR_OVERLAY_ARG = "--ghost-cursor-overlay";

export type BrokerErrorCode = string;
export type BrokerMethod = string;

export interface BrokerRequest {
  id?: string | number | null;
  method: BrokerMethod;
  params?: unknown;
  [key: string]: unknown;
}

export interface BrokerResponse<T = unknown> {
  id?: string | number | null;
  ok: boolean;
  result?: T;
  error?: {
    code: BrokerErrorCode;
    message: string;
    data?: unknown;
  };
  [key: string]: unknown;
}

export class BrokerError extends Error {
  readonly code: BrokerErrorCode;
  readonly data?: unknown;

  constructor(code: BrokerErrorCode, message?: string, data?: unknown, options?: ErrorOptions) {
    super(message ?? code, options);
    this.name = "BrokerError";
    this.code = code;
    if (data !== undefined) {
      this.data = data;
    }
  }
}

export type CuaHelperErrorCode = string;

export class CuaHelperError extends Error {
  readonly code: CuaHelperErrorCode;

  constructor(code: CuaHelperErrorCode, message?: string, options?: ErrorOptions) {
    super(message ?? code, options);
    this.name = "CuaHelperError";
    this.code = code;
  }
}

export function isCuaHelperError(error: unknown): error is CuaHelperError {
  return error instanceof CuaHelperError;
}

export type CuaPermissionState = "granted" | "stale" | "denied" | "unknown";

export interface CuaPermissionStatus {
  available: true;
  accessibility: CuaPermissionState;
  screenRecording: CuaPermissionState;
  grantOwner?: string;
  [key: string]: unknown;
}

export interface CuaPermissionStatusUnavailable {
  available: false;
  reason?: string;
  [key: string]: unknown;
}

export type CuaPermissionStatusResult =
  | CuaPermissionStatus
  | CuaPermissionStatusUnavailable;

export interface CuaPermissionStatusQueryOptions {
  [key: string]: unknown;
}

export interface CuaPermissionRestartOptions {
  [key: string]: unknown;
}

export interface CuaPermissionRestartResult {
  restarted: boolean;
  reason?: string;
  [key: string]: unknown;
}

export interface HelperHealth {
  ok: boolean;
  pid?: number;
  version?: string;
  reason?: string;
  [key: string]: unknown;
}

export interface ICuaPermissionService {
  [key: string]: any;
}

export type NativeAutomationBackend = unknown;

const UNAVAILABLE_MESSAGE = "Computer Use is unavailable in local mode.";

export function okResponse<T = unknown>(id: string | number | null, result: T): BrokerResponse<T> {
  return { id, ok: true, result };
}

export function errorResponse(
  id: string | number | null,
  code: BrokerErrorCode,
  message: string,
  data?: unknown,
): BrokerResponse<never> {
  return {
    id,
    ok: false,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

export function errorResponseFromException(
  id: string | number | null,
  error: unknown,
): BrokerResponse<never> {
  if (isCuaHelperError(error)) {
    return errorResponse(id, error.code, error.message);
  }
  const message = error instanceof Error ? error.message : String(error);
  return errorResponse(id, "unavailable", message);
}

export function actionUnavailable(message = UNAVAILABLE_MESSAGE): CuaHelperError {
  return new CuaHelperError("action_unavailable", message);
}

export function elementUnavailable(message = UNAVAILABLE_MESSAGE): CuaHelperError {
  return new CuaHelperError("element_unavailable", message);
}

export function foregroundRequired(message = UNAVAILABLE_MESSAGE): CuaHelperError {
  return new CuaHelperError("foreground_required", message);
}

export function notAuthorized(message = UNAVAILABLE_MESSAGE): CuaHelperError {
  return new CuaHelperError("not_authorized", message);
}

export function notSelectable(message = UNAVAILABLE_MESSAGE): CuaHelperError {
  return new CuaHelperError("not_selectable", message);
}

export function notSettable(message = UNAVAILABLE_MESSAGE): CuaHelperError {
  return new CuaHelperError("not_settable", message);
}

export function isBrokerMethod(method: unknown): method is BrokerMethod {
  return typeof method === "string" && method.length > 0;
}

export function isReadOnlyBrokerMethod(_method: unknown): boolean {
  return false;
}

export function parseRequestLine(line: string): BrokerRequest | null {
  try {
    const parsed: unknown = JSON.parse(line);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const candidate = parsed as Record<string, unknown>;
    if (!isBrokerMethod(candidate.method)) {
      return null;
    }
    return candidate as BrokerRequest;
  } catch {
    return null;
  }
}

export function serializeResponse(response: BrokerResponse): string {
  return `${JSON.stringify(response)}\n`;
}

export async function dispatchRequest(
  request: BrokerRequest,
  _backend?: unknown,
): Promise<BrokerResponse> {
  return errorResponse(request.id ?? null, "unavailable", UNAVAILABLE_MESSAGE);
}

export async function handleRequestLine(
  line: string,
  _backend?: unknown,
): Promise<string> {
  const request = parseRequestLine(line);
  if (!request) {
    return serializeResponse(errorResponse(null, "invalid_request", "Invalid broker request."));
  }
  return serializeResponse(await dispatchRequest(request));
}

export async function probeHelperHealth(
  _socketPath: string,
  _options?: unknown,
): Promise<HelperHealth> {
  return { ok: false, reason: UNAVAILABLE_MESSAGE };
}
