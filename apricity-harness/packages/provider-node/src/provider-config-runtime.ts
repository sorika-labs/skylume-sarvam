import {
  ProviderConfigService,
  type ProviderConfigLayerSnapshot,
  type ProviderConfigLayerUpdate,
} from "@apricity/provider";
import { NodeApricityBuiltinProviderConfigSource } from "./apricity-builtin-provider-config-source.js";
import {
  EndpointScopedApricityBuiltinSource,
  type EndpointScopedApricityBuiltinSourceOptions,
} from "./endpoint-scoped-apricity-builtin-source.js";
import {
  ApricityBuiltinRemoteSynchronizer,
  type ApricityBuiltinRemoteSynchronizerOptions,
  type ApricityBuiltinRefreshResult,
} from "./apricity-builtin-remote-synchronizer.js";
import {
  NodePersonalProviderConfigRepository,
  type PersonalProviderConfigRecoveryEvent,
} from "./personal-provider-config-repository.js";

export interface NodeProviderConfigRuntimeOptions {
  readonly apricityBuiltinFilePath: string;
  readonly apricityBuiltinActiveFilePath?: string;
  readonly apricityBuiltinRemote?: Omit<ApricityBuiltinRemoteSynchronizerOptions, "source">;
  readonly apricityBuiltinEnvironment?: Omit<
    EndpointScopedApricityBuiltinSourceOptions,
    "bundledFilePath"
  >;
  readonly onApricityBuiltinRefreshError?: (error: unknown) => void;
  readonly onPersonalConfigRecovery?: (event: PersonalProviderConfigRecoveryEvent) => void;
  readonly onPersonalConfigPollingError?: (error: unknown) => void;
  readonly personalFilePath: string;
  readonly personalPollingIntervalMs?: number | false;
  readonly importLegacy?: (
    apricityBuiltin: ProviderConfigLayerSnapshot,
  ) => Promise<ProviderConfigLayerUpdate | null>;
  readonly watch?: boolean;
}

/** 组装一个 Node.js 进程内共享的 Apricity Built-in/Personal Config 运行边界。 */
export class NodeProviderConfigRuntime {
  readonly configService: ProviderConfigService;
  readonly #apricityBuiltinSource:
    | NodeApricityBuiltinProviderConfigSource
    | EndpointScopedApricityBuiltinSource;
  readonly #personalRepository: NodePersonalProviderConfigRepository;
  readonly #remoteSynchronizer?: ApricityBuiltinRemoteSynchronizer;
  readonly #onRemoteRefreshError?: (error: unknown) => void;
  #startPromise: Promise<void> | null = null;
  #disposed = false;
  readonly #checkListeners = new Set<() => Promise<void>>();
  #checkTimer: ReturnType<typeof setInterval> | null = null;
  #checkInFlight: Promise<void> | null = null;

  constructor(options: NodeProviderConfigRuntimeOptions) {
    this.#apricityBuiltinSource = options.apricityBuiltinEnvironment
      ? new EndpointScopedApricityBuiltinSource({
          bundledFilePath: options.apricityBuiltinFilePath,
          ...options.apricityBuiltinEnvironment,
        })
      : new NodeApricityBuiltinProviderConfigSource({
          bundledFilePath: options.apricityBuiltinFilePath,
          activeFilePath: options.apricityBuiltinActiveFilePath,
          watch: options.watch,
        });
    this.#remoteSynchronizer =
      options.apricityBuiltinRemote &&
      this.#apricityBuiltinSource instanceof NodeApricityBuiltinProviderConfigSource
        ? new ApricityBuiltinRemoteSynchronizer({
            source: this.#apricityBuiltinSource,
            ...options.apricityBuiltinRemote,
          })
        : undefined;
    this.#onRemoteRefreshError = options.onApricityBuiltinRefreshError;
    this.#personalRepository = new NodePersonalProviderConfigRepository({
      filePath: options.personalFilePath,
      onRecovery: options.onPersonalConfigRecovery,
      onPollingError: options.onPersonalConfigPollingError,
      pollingIntervalMs: options.personalPollingIntervalMs,
      ...(options.importLegacy
        ? {
            importLegacy: async () => options.importLegacy!(await this.#apricityBuiltinSource.read()),
          }
        : {}),
    });
    this.configService = new ProviderConfigService({
      apricityBuiltinSource: this.#apricityBuiltinSource,
      personalRepository: this.#personalRepository,
    });
  }

  resolveApricityBuiltinActiveFilePath(): Promise<string> {
    return this.#apricityBuiltinSource instanceof NodeApricityBuiltinProviderConfigSource
      ? Promise.resolve(this.#apricityBuiltinSource.activeFilePath)
      : this.#apricityBuiltinSource.resolveActiveFilePath();
  }

  get personalRepository(): import("@apricity/provider").PersonalProviderConfigRepository {
    return this.#personalRepository;
  }

  /** Environment 同一周期检查中恢复未对齐依赖，不被下载 TTL 或失败挡住。 */
  onDidCheckApricityBuiltin(listener: () => Promise<void>): () => void {
    this.#checkListeners.add(listener);
    return () => this.#checkListeners.delete(listener);
  }

  start(): Promise<void> {
    if (this.#disposed) throw new Error("NodeProviderConfigRuntime has been disposed");
    if (this.#startPromise) return this.#startPromise;
    const startPromise = this.configService.read().then(() => {
      if (this.#disposed) return;
      void this.#checkBackground();
      // Managed Worker 无下载配置也无恢复 owner，不建立周期任务。
      if (
        this.#remoteSynchronizer ||
        this.#apricityBuiltinSource instanceof EndpointScopedApricityBuiltinSource ||
        this.#checkListeners.size > 0
      ) {
        this.#checkTimer = setInterval(() => {
          void this.#checkBackground();
        }, 60_000);
        this.#checkTimer.unref?.();
      }
    });
    this.#startPromise = startPromise;
    void startPromise.catch(() => {
      if (this.#startPromise === startPromise) this.#startPromise = null;
    });
    return startPromise;
  }

  refreshApricityBuiltin(options?: { readonly force?: boolean }): Promise<ApricityBuiltinRefreshResult> {
    if (this.#disposed) return Promise.resolve("disposed");
    if (this.#apricityBuiltinSource instanceof EndpointScopedApricityBuiltinSource) {
      return this.#apricityBuiltinSource.refresh(options);
    }
    return this.#remoteSynchronizer?.refresh(options) ?? Promise.resolve("skipped");
  }

  #checkBackground(): Promise<void> {
    if (this.#disposed) return Promise.resolve();
    if (this.#checkInFlight) return this.#checkInFlight;
    const check = Promise.allSettled([
      this.refreshApricityBuiltin(),
      ...[...this.#checkListeners].map((listener) => Promise.resolve().then(listener)),
    ])
      .then((results) => {
        if (this.#disposed) return;
        for (const result of results)
          if (result.status === "rejected") this.#onRemoteRefreshError?.(result.reason);
      })
      .finally(() => {
        if (this.#checkInFlight === check) this.#checkInFlight = null;
      });
    this.#checkInFlight = check;
    return check;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    if (this.#checkTimer) clearInterval(this.#checkTimer);
    this.#checkTimer = null;
    this.#checkListeners.clear();
    this.#remoteSynchronizer?.dispose();
    this.configService.dispose();
    this.#personalRepository.dispose();
    this.#apricityBuiltinSource.dispose();
  }
}

export function createNodeProviderConfigRuntime(
  options: NodeProviderConfigRuntimeOptions,
): NodeProviderConfigRuntime {
  return new NodeProviderConfigRuntime(options);
}
