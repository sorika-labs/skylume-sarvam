export type InterfaceMode = "office" | "coding";

export const INTERFACE_MODE_STORAGE_KEY = "apricity-interface-mode";

export function isDesktopRuntime(): boolean {
  if (typeof document === "undefined") return false;
  const cls = document.documentElement.classList;
  return (
    cls.contains("platform-mac-desktop") ||
    cls.contains("platform-windows-desktop") ||
    cls.contains("platform-linux-desktop")
  );
}

export function normalizeInterfaceMode(value: unknown): InterfaceMode {
  // Web is strictly Work mode only; Desktop supports both Work and Code modes.
  if (!isDesktopRuntime()) {
    return "office";
  }
  // Map legacy stored names ("general"/"concise") to "office" (Work mode).
  if (value === "office" || value === "general" || value === "concise") {
    return "office";
  }
  if (value === "coding") {
    return "coding";
  }
  return "coding";
}
