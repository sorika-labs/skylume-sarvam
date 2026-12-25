// 由各 bundler 通过 define 注入，避免运行时 JSON import 的跨 bundler 兼容问题。
// 非构建环境（如 e2e 测试的 mocha）下 define 不存在，
// 用 typeof 检查 + fallback 避免 ReferenceError。
declare const __APRICITY_VERSION__: string;
declare const __APRICITY_COMMIT__: string;
declare const __APRICITY_BUILD_TIME__: string;

export const APRICITY_VERSION: string =
  typeof __APRICITY_VERSION__ !== "undefined" ? __APRICITY_VERSION__ : "0.0.0-dev";
export const APRICITY_COMMIT: string =
  typeof __APRICITY_COMMIT__ !== "undefined" ? __APRICITY_COMMIT__ : "unknown";
export const APRICITY_BUILD_TIME: string =
  typeof __APRICITY_BUILD_TIME__ !== "undefined" ? __APRICITY_BUILD_TIME__ : "unknown";
