import { recordArmsCustomEventForE2E } from "@apricity/ui";
import {
  DesktopCommandIds,
  buildLocalMediaPreviewUrl,
  resolveLocaleFromLanguageTag,
  unwrapRemoteWorkspaceBindResult,
  type IPlatformService,
} from "@apricity/shared";

import { desktopBrowserPlatformBridge } from "./desktopBrowserPlatformBridge.js";
import { registerAppControlNavigationHandler } from "#src/app-control-navigation/renderer.js";
import { createDesktopPluginSandboxPlatform } from "./plugin-sandbox/desktopPluginSandboxPlatform.js";

export function createDesktopPlatform(options: {
  isLocalDevelopmentRuntime: boolean;
}): IPlatformService {
  return {
    onAppControlNavigation: (handler) =>
      registerAppControlNavigationHandler(
        {
          subscribe: (listener) => window.apricity.onAppControlNavigationMessage(listener),
          register: (generation) =>
            window.apricity.sendAppControlNavigation({ type: "register", generation }),
          unregister: (generation) =>
            window.apricity.sendAppControlNavigation({ type: "unregister", generation }),
          reply: (message) => window.apricity.sendAppControlNavigation({ type: "result", ...message }),
        },
        handler,
        crypto.randomUUID(),
      ),
    canSelectFilePath: true,
    canOpenLocalFiles: true,
    pluginSandbox: createDesktopPluginSandboxPlatform(),
    createLocalMediaPreviewUrl: buildLocalMediaPreviewUrl,
    isLocalDevelopmentRuntime: options.isLocalDevelopmentRuntime,
    selectDirectory: () => window.apricity.selectDirectory(),
    updateDataBaseDir: (dataBaseDir) => window.apricity.updateDataBaseDir(dataBaseDir),
    selectDirectories: () => window.apricity.selectDirectories(),
    selectFile: () => window.apricity.selectFile(),
    selectFiles: () => window.apricity.selectFiles?.() ?? Promise.resolve([]),
    createTempTextAttachment: (payload) => window.apricity.createTempTextAttachment(payload),
    materializeWorkflowArtifactFile: (payload) =>
      window.apricity.materializeWorkflowArtifactFile(payload),
    onRemoteConnectionLog: (handler) => window.apricity.onRemoteConnectionLog(handler),
    onRemoteSessionClosed: (handler) => window.apricity.onRemoteSessionClosed(handler),
    // Source 自动重连会替换 logical session；统一由 preload bridge 转发换代事件。
    onRemoteSessionReconnected: (handler) =>
      window.apricity.onRemoteSessionReconnected?.(handler) ?? (() => {}),
    activateOrSetWorkspace: (path) =>
      window.apricity.activateOrSetWorkspace?.(path) ?? Promise.resolve({ activated: false }),
    connectRemote: (remoteOptions, requestId, context) =>
      window.apricity.connectRemote(remoteOptions, requestId, context),
    requestSourceSettingsAttachment: (sourceServerId) =>
      window.apricity.requestSourceSettingsAttachment?.(sourceServerId) ??
      Promise.reject(new Error("Source settings attachment bridge unavailable")),
    cancelPendingRemoteConnection: (requestId) =>
      window.apricity.cancelPendingRemoteConnection?.(requestId) ?? Promise.resolve(),
    bindRemoteWorkspaceSessionContext: async (context) => {
      if (!window.apricity.bindRemoteWorkspaceSessionContext) {
        throw new Error("Desktop bindRemoteWorkspaceSessionContext bridge unavailable");
      }
      // preload 返回结构化结果，在页面一侧还原错误才能保留 code/retryable。
      return unwrapRemoteWorkspaceBindResult(
        await window.apricity.bindRemoteWorkspaceSessionContext(context),
      );
    },
    startWebRemoteControl: (context) => window.apricity.startWebRemoteControl(context),
    stopWebRemoteControl: () => window.apricity.stopWebRemoteControl(),
    getWebRemoteControlStatus: () => window.apricity.getWebRemoteControlStatus(),
    onWebRemoteControlStatusChanged: (handler) =>
      window.apricity.onWebRemoteControlStatusChanged?.(handler) ?? (() => {}),
    disposeRemoteSession: (sessionId) => window.apricity.disposeRemoteSession(sessionId),
    isDockerAvailable: () => window.apricity.isDockerAvailable(),
    listWSLDistros: () => window.apricity.listWSLDistros(),
    listDockerContainers: () => window.apricity.listDockerContainers(),
    listSSHConfigAliases: () => window.apricity.listSSHConfigAliases(),
    loadMcpFromUserDirectory: (payload) => window.apricity.loadMcpFromUserDirectory(payload),
    saveMcpToUserDirectory: (payload) => window.apricity.saveMcpToUserDirectory(payload),
    migrateLegacyCommonMcp: (payload) => window.apricity.migrateLegacyCommonMcp(payload),
    openExternal: (url) => window.apricity.openExternal(url),
    openFeedback: () => window.apricity.executeDesktopCommand(DesktopCommandIds.OpenFeedback),
    openCommunity: () => window.apricity.executeDesktopCommand(DesktopCommandIds.OpenCommunity),
    canOpenCommunity: (locale) => window.apricity.canOpenCommunity(locale),
    openInFileManager: (path) => window.apricity.openInFileManager(path),
    openExternalFile: (path) => window.apricity.openExternalFile(path),
    openCuaPermissionOnboarding: window.apricity.openCuaPermissionOnboarding
      ? (permissionOptions) =>
          window.apricity.openCuaPermissionOnboarding?.(permissionOptions) ??
          Promise.resolve({ success: false, error: "not_supported" })
      : undefined,
    prepareCuaHelperPermissionDrag: window.apricity.prepareCuaHelperPermissionDrag
      ? () =>
          window.apricity.prepareCuaHelperPermissionDrag?.() ??
          Promise.resolve({ success: false, error: "not_supported" })
      : undefined,
    startCuaHelperPermissionDrag: window.apricity.startCuaHelperPermissionDrag
      ? () => window.apricity.startCuaHelperPermissionDrag?.()
      : undefined,
    notifyWebRemoteControlAuthStateChanged: (change) =>
      window.apricity.notifyWebRemoteControlAuthStateChanged(change),
    registerOAuthState: (payload) => window.apricity.registerOAuthState(payload),
    onOAuthCallback: (callback) => window.apricity.onOAuthCallback(callback),
    onPaymentCallback: (callback) => window.apricity.onPaymentCallback(callback),
    onShareImport: (callback) => window.apricity.onShareImport?.(callback) ?? (() => {}),
    notifyRendererReady: () => window.apricity.notifyRendererReady(),
    syncTelemetryContext: (context) => window.apricity.syncTelemetryContext(context),
    reportTelemetryEvent: (payload) => window.apricity.reportTelemetryEvent(payload),
    reportArmsCustomEvent: (payload) => {
      recordArmsCustomEventForE2E(payload);
      return window.apricity.reportArmsCustomEvent(payload);
    },
    getRendererActionTraceConfig: window.apricity.getRendererActionTraceConfig
      ? () => window.apricity.getRendererActionTraceConfig!()
      : undefined,
    onRendererActionTraceConfigChanged: window.apricity.onRendererActionTraceConfigChanged
      ? (callback) => window.apricity.onRendererActionTraceConfigChanged!(callback)
      : undefined,
    reportLocalTtftBatch: (batch) => window.apricity.reportLocalTtftBatch(batch),
    reportRendererActionTraceBatch: window.apricity.reportRendererActionTraceBatch
      ? (batch) => window.apricity.reportRendererActionTraceBatch!(batch)
      : undefined,
    reportRendererHeapSample: window.apricity.reportRendererHeapSample
      ? (sample) => window.apricity.reportRendererHeapSample!(sample)
      : undefined,
    showTaskNotification: (payload) => window.apricity.showTaskNotification(payload),
    // 扩展的系统通知（§18.1 H8）：只有桌面实现；Web 与手机远控没有这两个方法，Renderer 按 unsupported 处理。
    showExtensionNotification: (payload) => window.apricity.showExtensionNotification(payload),
    onExtensionNotificationClick: (handler) => window.apricity.onExtensionNotificationClick(handler),
    syncWindowTabs: (paths) => window.apricity.syncWindowTabs(paths),
    syncWebRemoteControlWorkspaces: (workspaces) =>
      window.apricity.syncWebRemoteControlWorkspaces?.(workspaces),
    onWebRemoteControlReconnectWorkspace: (handler) =>
      window.apricity.onWebRemoteControlReconnectWorkspace?.(handler) ?? (() => {}),
    onWebRemoteControlRendererAction: (handler) =>
      window.apricity.onWebRemoteControlRendererAction?.(handler) ?? (() => {}),
    syncWindowUnreadCount: (count) => window.apricity.syncWindowUnreadCount(count),
    syncActiveTaskSession: (sessionId) => window.apricity.syncActiveTaskSession(sessionId),
    syncAppSettings: (patch) => window.apricity.syncAppSettings?.(patch),
    // 桥缺失（旧 preload 升级窗口）时按 supported 兜底，与 Windows 现状一致，设置开关可用。
    getCloseToTrayCapability: () =>
      window.apricity.getCloseToTrayCapability?.() ??
      Promise.resolve({ supported: true, gnomeLikeWithoutTray: false }),
    setShortcutRecordingActive: (active) => window.apricity.setShortcutRecordingActive?.(active),
    onFocusTab: (handler) => window.apricity.onFocusTab(handler),
    onNewTab: (handler) => window.apricity.onNewTab(handler),
    onCloseActiveContextRequest: (handler) =>
      window.apricity.onCloseActiveContextRequest?.(handler) ?? (() => {}),
    onOpenBrowserUrl: (handler) => window.apricity.onOpenBrowserUrl?.(handler) ?? (() => {}),
    onEmbeddedBrowserPermissionPrompt: (handler) =>
      window.apricity.onEmbeddedBrowserPermissionPrompt?.(handler) ?? (() => {}),
    resolveEmbeddedBrowserPermissionPrompt: (request) =>
      window.apricity.resolveEmbeddedBrowserPermissionPrompt?.(request),
    getEmbeddedBrowserSitePermissions: () =>
      window.apricity.getEmbeddedBrowserSitePermissions?.() ?? Promise.resolve({}),
    setEmbeddedBrowserSitePermission: (request) =>
      window.apricity.setEmbeddedBrowserSitePermission?.(request) ?? Promise.resolve({}),
    clearEmbeddedBrowserSitePermissions: () =>
      window.apricity.clearEmbeddedBrowserSitePermissions?.() ?? Promise.resolve({}),
    resetEmbeddedBrowserSitePermission: (request) =>
      window.apricity.resetEmbeddedBrowserSitePermission?.(request) ?? Promise.resolve({}),
    onBrowserViewScreenshotSurfacePrepare: (handler) =>
      window.apricity.onBrowserViewScreenshotSurfacePrepare?.(handler) ?? (() => {}),
    onBrowserViewScreenshotSurfaceRelease: (handler) =>
      window.apricity.onBrowserViewScreenshotSurfaceRelease?.(handler) ?? (() => {}),
    browserViewScreenshotSurfaceReady: (payload) =>
      window.apricity.browserViewScreenshotSurfaceReady?.(payload),
    ...desktopBrowserPlatformBridge,
    onNewTask: (handler) => window.apricity.onNewTask(handler),
    onOpenWorkspace: (handler) => {
      // 开发态或升级后的旧窗口可能仍运行未暴露 onOpenWorkspace 的 preload，
      // renderer 直接调用会在启动时崩溃。这里和 activateOrSetWorkspace 一样做兼容兜底，
      // 缺少该 bridge 时只禁用原生菜单回调，不影响应用继续打开。
      return window.apricity.onOpenWorkspace?.(handler) ?? (() => {});
    },
    onOpenWorkspacePath: (handler) => window.apricity.onOpenWorkspacePath?.(handler) ?? (() => {}),
    onOpenAttachmentPaths: (handler) => window.apricity.onOpenAttachmentPaths?.(handler) ?? (() => {}),
    onOpenFeedbackDialog: (handler) => window.apricity.onOpenFeedbackDialog?.(handler) ?? (() => {}),
    onOpenTicketsPanel: (handler) => window.apricity.onOpenTicketsPanel?.(handler) ?? (() => {}),
    onWindowFullscreenChanged: (handler) => window.apricity.onWindowFullscreenChanged(handler),
    getDesktopWindowChromeState: window.apricity.getDesktopWindowChromeState
      ? () => window.apricity.getDesktopWindowChromeState!()
      : undefined,
    onDesktopWindowChromeStateChanged: window.apricity.onDesktopWindowChromeStateChanged
      ? (handler) => window.apricity.onDesktopWindowChromeStateChanged!(handler)
      : undefined,
    getWindowControlsOverlayMetrics: () => window.apricity.getWindowControlsOverlayMetrics?.() ?? null,
    onWindowControlsOverlayChanged: (handler) =>
      window.apricity.onWindowControlsOverlayChanged?.(handler) ?? (() => {}),
    getDesktopZoomLevel: () =>
      window.apricity.getDesktopZoomLevel?.() ?? Promise.resolve({ zoomLevel: 0 }),
    onDesktopZoomLevelChanged: (handler) =>
      window.apricity.onDesktopZoomLevelChanged?.(handler) ?? (() => {}),
    onTaskNotificationClick: (handler) => window.apricity.onTaskNotificationClick(handler),
    exportLogs: () => window.apricity.exportLogs(),
    captureWindowScreenshot: () =>
      window.apricity.captureWindowScreenshot?.() ?? Promise.resolve(null),
    onUpdateReady: (callback) => window.apricity.onUpdateReady(callback),
    onUpdateCheckResult: (callback) => window.apricity.onUpdateCheckResult(callback),
    onUpdateStateChanged: (callback) => window.apricity.onUpdateStateChanged?.(callback) ?? (() => {}),
    getUpdateState: () =>
      window.apricity.getUpdateState?.() ?? Promise.resolve({ kind: "idle", enabled: true }),
    downloadUpdate: () => window.apricity.downloadUpdate?.() ?? Promise.resolve(),
    cancelUpdateDownload: () => window.apricity.cancelUpdateDownload?.() ?? Promise.resolve(),
    openUpdateStatusWindow: () => window.apricity.openUpdateStatusWindow?.() ?? Promise.resolve(),
    getAutoUpdatePreferences: () =>
      window.apricity.getAutoUpdatePreferences?.() ??
      Promise.resolve({ autoDownloadAndInstallUpdates: false }),
    setAutoDownloadAndInstallUpdates: (enabled) =>
      window.apricity.setAutoDownloadAndInstallUpdates?.(enabled) ?? Promise.resolve(),
    getDesktopSessionActivity: () =>
      window.apricity.getDesktopSessionActivity?.() ??
      Promise.resolve({ runningAgentSessionCount: 0 }),
    getApricityStdioTapDevState: () =>
      window.apricity.getApricityStdioTapDevState?.() ??
      Promise.resolve({ enabled: false, visible: false, logDir: "", statePath: "" }),
    executePreinstalledToolsCommand: (command) =>
      window.apricity.executePreinstalledToolsCommand!(command),
    getPreinstalledToolsState: () => window.apricity.getPreinstalledToolsState!(),
    onPreinstalledToolsState: (callback) =>
      window.apricity.onPreinstalledToolsState?.(callback) ?? (() => {}),
    onSettingsChanged: (callback) => window.apricity.onSettingsChanged?.(callback) ?? (() => {}),
    onApplicationLocaleChanged: (callback) =>
      window.apricity.onApplicationLocaleChanged?.(callback) ?? (() => {}),
    onPostUpdateReleaseNotes: (callback) => window.apricity.onPostUpdateReleaseNotes(callback),
    acknowledgePostUpdateReleaseNotes: (version) =>
      window.apricity.acknowledgePostUpdateReleaseNotes(version),
    skipUpdateVersion: (version) => window.apricity.skipUpdateVersion?.(version) ?? Promise.resolve(),
    quitAndInstallUpdate: () => window.apricity.quitAndInstallUpdate(),
    getInstalledEditors: (filePath) => window.apricity.getInstalledEditors(filePath),
    getFileApplications: (target) => window.apricity.getFileApplications(target),
    openFileWithApplication: (applicationId, target) =>
      window.apricity.openFileWithApplication(applicationId, target),
    getApplicationIcon: (bundleId) =>
      window.apricity.getApplicationIcon?.(bundleId) ?? Promise.resolve(null),
    openInEditor: (editorId, path, editorOptions) =>
      window.apricity.openInEditor(editorId, path, editorOptions),
    executeDesktopCommand: (command) => window.apricity.executeDesktopCommand(command),
    setApplicationLocale: (locale) => window.apricity.setApplicationLocale(locale),
    setReplyLanguage: (language) => window.apricity.setReplyLanguage(language),
    getSystemLocale: () =>
      window.apricity.getSystemLocale?.() ??
      Promise.resolve(resolveLocaleFromLanguageTag(navigator.language)),
    getSystemLanguageTag: () =>
      window.apricity.getSystemLanguageTag?.() ?? Promise.resolve(navigator.language || null),
    setTitleBarTheme: (theme) => window.apricity.setTitleBarTheme(theme),
    getDeviceId: () =>
      (window as Window & { __APRICITY_DEVICE_ID__?: string }).__APRICITY_DEVICE_ID__ ?? "",
  };
}
