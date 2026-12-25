import { z } from "zod";

/**
 * Apricity agent 提供方的单一真源。
 *
 * 类型 ApricityProvider、运行时 schema apricityProviderSchema 都从这里派生,
 * 避免各处内联 z.enum([...]) 副本随新增/删除 provider 漂移。
 * 本模块只依赖 zod(叶子),可被 validation / apricity-protocol 等无环引用。
 */
export const APRICITY_PROVIDERS = ["glm"] as const;

export const apricityProviderSchema = z.enum(APRICITY_PROVIDERS);

export type ApricityProvider = (typeof APRICITY_PROVIDERS)[number];
