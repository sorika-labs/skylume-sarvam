import type { IPlatformService } from "@apricity/shared";

type DesktopBrowserPlatformBridge = Pick<
  IPlatformService,
  | "onBrowserViewDownloadStarted"
  | "onBrowserViewReady"
  | "onBrowserViewOperation"
  | "onBrowserViewViewportChanged"
  | "onBrowserViewVisibility"
  | "onBrowserViewCloseTab"
  | "onBrowserViewSuspend"
  | "onBrowserViewRestore"
  | "browserViewLoadUrl"
  | "resolveBrowserPreviewSource"
  | "browserViewAttachGuest"
  | "browserViewDetachGuest"
  | "browserViewCloseTab"
  | "browserViewReportResidency"
  | "browserViewPromoteDraftTabs"
  | "browserViewSuspendReady"
  | "browserViewEnsureResident"
  | "browserViewRestoreTabs"
  | "browserViewUpdateViewport"
  | "importChromeBrowserData"
  | "clearEmbeddedBrowserData"
  | "getChromeExtensionBridgeStatus"
  | "onChromeExtensionBridgeStatusChanged"
  | "openChromeExtensionDirectory"
  | "openBrowserExtensionsPage"
  | "getPathForFile"
  | "saveFile"
  | "printPageToPdf"
  | "microphone"
  | "captureBrowserGuestPage"
>;

// Rebase 集成：browser bridge 若继续内联在 renderer 入口，会让入口越过 max-lines 门禁。
// 独立对象只做 preload 委托与旧 bridge 兼容兜底，不持有 Browser 业务状态。
export const desktopBrowserPlatformBridge = {
  getPathForFile: (file) => window.apricity.getPathForFile?.(file) ?? null,
  saveFile: (payload) =>
    window.apricity.saveFile?.(payload) ?? Promise.resolve({ success: false, error: "not_supported" }),
  // 条件定义而非兜底返回失败：UI 靠方法是否存在做能力检测，旧 preload 下必须保持 undefined
  printPageToPdf: window.apricity.printPageToPdf ? () => window.apricity.printPageToPdf!() : undefined,
  // 与 printPageToPdf 一样按 preload 是否提供决定能力是否存在，UI 据此决定是否显示语音输入。
  microphone:
    window.apricity.ensureMicrophoneAccess &&
    window.apricity.resetMicrophoneAccess &&
    window.apricity.openMicrophoneSettings
      ? {
          ensureAccess: () => window.apricity.ensureMicrophoneAccess!(),
          resetAccess: () => window.apricity.resetMicrophoneAccess!(),
          openSettings: (target) => window.apricity.openMicrophoneSettings!(target),
        }
      : undefined,
  onBrowserViewDownloadStarted: (handler) =>
    window.apricity.onBrowserViewDownloadStarted?.(handler) ?? (() => {}),
  captureBrowserGuestPage: window.apricity.captureBrowserGuestPage
    ? (payload) => window.apricity.captureBrowserGuestPage!(payload)
    : undefined,
  onBrowserViewReady: (handler) => window.apricity.onBrowserViewReady?.(handler) ?? (() => {}),
  onBrowserViewOperation: (handler) => window.apricity.onBrowserViewOperation?.(handler) ?? (() => {}),
  onBrowserViewViewportChanged: (handler) =>
    window.apricity.onBrowserViewViewportChanged?.(handler) ?? (() => {}),
  onBrowserViewVisibility: (handler) =>
    window.apricity.onBrowserViewVisibility?.(handler) ?? (() => {}),
  onBrowserViewCloseTab: (handler) => window.apricity.onBrowserViewCloseTab?.(handler) ?? (() => {}),
  onBrowserViewSuspend: (handler) => window.apricity.onBrowserViewSuspend?.(handler) ?? (() => {}),
  onBrowserViewRestore: (handler) => window.apricity.onBrowserViewRestore?.(handler) ?? (() => {}),
  browserViewLoadUrl: (payload) => window.apricity.browserViewLoadUrl!(payload),
  // 旧 preload 没有该通道时按「还原不了」处理：特权动作不执行，不退回到按页面地址解码。
  resolveBrowserPreviewSource: (url) =>
    window.apricity.resolveBrowserPreviewSource?.(url) ?? Promise.resolve(null),
  browserViewAttachGuest: (payload) =>
    window.apricity.browserViewAttachGuest?.(payload) ??
    Promise.resolve({ ok: false, reason: "not-found", recoveryRequested: false }),
  browserViewDetachGuest: (payload) =>
    window.apricity.browserViewDetachGuest?.(payload) ?? Promise.resolve(false),
  browserViewCloseTab: (payload) =>
    window.apricity.browserViewCloseTab?.(payload) ?? Promise.resolve(),
  browserViewReportResidency: (payload) =>
    window.apricity.browserViewReportResidency?.(payload) ?? Promise.resolve(),
  browserViewPromoteDraftTabs: (payload) =>
    window.apricity.browserViewPromoteDraftTabs?.(payload) ?? Promise.resolve([]),
  browserViewSuspendReady: (payload) =>
    window.apricity.browserViewSuspendReady?.(payload) ?? Promise.resolve(),
  browserViewEnsureResident: (payload) =>
    window.apricity.browserViewEnsureResident?.(payload) ?? Promise.resolve(),
  browserViewRestoreTabs: (payload) =>
    window.apricity.browserViewRestoreTabs?.(payload) ?? Promise.resolve([]),
  browserViewUpdateViewport: (payload) =>
    window.apricity.browserViewUpdateViewport?.(payload) ?? Promise.resolve(),
  importChromeBrowserData: (options) =>
    window.apricity.importChromeBrowserData?.(options) ??
    Promise.resolve({
      success: false,
      cookies: { imported: 0, skipped: 0, failed: 0 },
      localStorage: {
        originsImported: 0,
        entriesImported: 0,
        originsSkipped: 0,
        originsFailed: 0,
      },
      error: "unsupported",
    }),
  clearEmbeddedBrowserData: (mode) =>
    window.apricity.clearEmbeddedBrowserData?.(mode) ??
    Promise.resolve({ success: false, error: "unsupported" }),
  // 与 printPageToPdf 相同：按 preload 是否提供决定能力是否存在，设置页据此决定是否渲染 Chrome 扩展分区。
  getChromeExtensionBridgeStatus: window.apricity.getChromeExtensionBridgeStatus
    ? () => window.apricity.getChromeExtensionBridgeStatus!()
    : undefined,
  onChromeExtensionBridgeStatusChanged: window.apricity.onChromeExtensionBridgeStatusChanged
    ? (callback) => window.apricity.onChromeExtensionBridgeStatusChanged!(callback)
    : undefined,
  openChromeExtensionDirectory: window.apricity.openChromeExtensionDirectory
    ? () => window.apricity.openChromeExtensionDirectory!()
    : undefined,
  openBrowserExtensionsPage: window.apricity.openBrowserExtensionsPage
    ? (browser) => window.apricity.openBrowserExtensionsPage!(browser)
    : undefined,
} satisfies DesktopBrowserPlatformBridge;
