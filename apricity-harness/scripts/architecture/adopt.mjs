/**
 * architecture:adopt —— 把一个目录登记为 managed 模块。
 *
 * 设计目的：unmanaged-new-file 规则要求新代码必须落在 managed 模块内，那么"登记一个模块"
 * 必须比"绕过规则"更便宜。本命令一次完成：
 *   1. 从实际 import 反推 requires（可与 --requires 合并）
 *   2. 生成缺失的四件套骨架（module.ts / contract.ts / contract.example.ts / CONTRACT.md）
 *   3. 在 architecture-policy.yaml 登记（保留注释；已存在则置 managed: true，不重复添加）
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";

import {
  discoverFiles,
  importsOf,
  loadPolicy,
  moduleForFile,
  posix,
  resolveImport,
} from "./policy.mjs";
import { loadWorkspace } from "./resolver.mjs";

const ARTIFACTS = ["module.ts", "contract.ts", "contract.example.ts", "CONTRACT.md"];

function camel(id) {
  return id.replace(/[-_](\w)/g, (_, c) => c.toUpperCase());
}

function templates({ id, requires, layer }) {
  const name = camel(id);
  return {
    "module.ts": `/**
 * ${id} module manifest (architecture-governance managed module).
 * Layer: ${layer}. Keep architecture-policy.yaml in sync when editing requires (verified by checker).
 */
export const ${name}Module = {
  id: "${id}",
  requires: [${requires.map((item) => `"${item}"`).join(", ")}],
  provides: ["${id}"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
`,
    "contract.ts": `/**
 * ${id} public contract: everything callers must know lives here; everything else is private.
 * Document each method's pre/post-conditions, idempotency, emitted events, and persistence guarantees.
 */
export type ${name[0].toUpperCase() + name.slice(1)}Id = string & { readonly __brand: "${name[0].toUpperCase() + name.slice(1)}Id" };

export interface ${name[0].toUpperCase() + name.slice(1)}Contract {
  // TODO(${id}): One method per intent, at most 8 methods.
}
`,
    "contract.example.ts": `/**
 * ${id} canonical usage example for callers and agents to follow.
 */
import type { ${name[0].toUpperCase() + name.slice(1)}Contract } from "./contract.js";

export function example${name[0].toUpperCase() + name.slice(1)}(_contract: ${name[0].toUpperCase() + name.slice(1)}Contract): void {
  // TODO(${id}): Demonstrate the most common complete call.
}
`,
    "CONTRACT.md": `# ${id}

Keep under one page. Only record what types and tests cannot express: module intent, invariants, and cross-module hook points.

Invariants:

- TODO
`,
  };
}

export async function adoptModule({
  cwd = process.cwd(),
  id,
  roots,
  layer = "adapters",
  owner = null,
  requires = [],
  publicEntrypoints = null,
}) {
  if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`Invalid module id: ${id}`);
  if (!Array.isArray(roots) || roots.length === 0) throw new Error("At least one --root is required");
  const absoluteRoots = roots.map((root) => path.resolve(cwd, root));
  for (const root of absoluteRoots) {
    const stat = await fs.stat(root).catch(() => null);
    if (!stat?.isDirectory()) throw new Error(`root is not a directory: ${root}`);
  }

  const policyPath = path.join(cwd, "architecture-policy.yaml");
  const doc = parseDocument(await fs.readFile(policyPath, "utf8"));
  const modules = doc.get("modules");
  if (!modules || typeof modules.items === "undefined")
    throw new Error("architecture-policy.yaml is missing the modules sequence");
  const existing = modules.items.find((item) => item.get?.("id") === id);
  const primaryRoot = posix(path.relative(cwd, absoluteRoots[0]));
  const entrypoints = publicEntrypoints ?? [
    `${primaryRoot}/index.ts`,
    `${primaryRoot}/contract.ts`,
  ];

  // 先用"假设已登记"的策略视图反推 requires，避免新模块的文件被算成它所在的 legacy 模块。
  const currentPolicy = await loadPolicy(cwd);
  const virtualModule = {
    id,
    roots: absoluteRoots,
    managed: true,
    requires: [],
    publicEntrypoints: entrypoints,
    layers: { [layer]: "." },
    layerOrder: [layer],
    owner,
  };
  const virtualPolicy = {
    ...currentPolicy,
    modules: [...currentPolicy.modules.filter((module) => module.id !== id), virtualModule],
  };
  const workspace = await loadWorkspace(cwd);
  const files = await discoverFiles(virtualPolicy);
  const knownFiles = new Set(files);
  const inferred = new Set(requires);
  for (const file of files) {
    if (moduleForFile(file, virtualPolicy)?.id !== id) continue;
    const source = await fs.readFile(file, "utf8");
    for (const specifier of importsOf(file, source)) {
      const target = resolveImport(file, specifier, knownFiles, workspace);
      const targetModule = target && moduleForFile(target, virtualPolicy);
      if (targetModule && targetModule.id !== id) inferred.add(targetModule.id);
    }
  }
  const finalRequires = [...inferred].sort();

  const created = [];
  const rendered = templates({ id, requires: finalRequires, layer });
  for (const artifact of ARTIFACTS) {
    const target = path.join(absoluteRoots[0], artifact);
    const exists = await fs.stat(target).catch(() => null);
    if (exists) continue;
    await fs.writeFile(target, rendered[artifact]);
    created.push(posix(path.relative(cwd, target)));
  }

  let registered = false;
  if (existing) {
    existing.set("managed", true);
    if (!existing.has("requires")) existing.set("requires", finalRequires);
    if (!existing.has("publicEntrypoints")) existing.set("publicEntrypoints", entrypoints);
    if (!existing.has("layers")) existing.set("layers", { [layer]: "." });
    if (owner && !existing.has("owner")) existing.set("owner", owner);
  } else {
    const node = doc.createNode({
      id,
      roots: absoluteRoots.map((root) => posix(path.relative(cwd, root))),
      managed: true,
      requires: finalRequires,
      publicEntrypoints: entrypoints,
      layers: { [layer]: "." },
      ...(owner ? { owner } : {}),
    });
    node.commentBefore = ` ${id}: registered by architecture:adopt`;
    modules.add(node);
    registered = true;
  }
  await fs.writeFile(policyPath, doc.toString({ lineWidth: 0 }));
  await loadPolicy(cwd);
  return {
    id,
    roots: absoluteRoots.map((root) => posix(path.relative(cwd, root))),
    requires: finalRequires,
    created,
    registered,
  };
}
