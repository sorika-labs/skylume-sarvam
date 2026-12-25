export function isCuaPermissionStatusAvailable(status: unknown): boolean {
  if (!status || typeof status !== "object") return false;
  return (status as { available?: unknown }).available === true;
}

export function shouldRunCuaScreenCaptureProbe(_options?: unknown): boolean {
  return false;
}
