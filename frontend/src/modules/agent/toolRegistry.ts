/**
 * Lightweight CopilotKit-inspired Frontend Tool Registry for Apricity.
 * Lets AI actions (e.g. from Work routing or Coding Canvas) cleanly trigger
 * real browser/workspace state transitions without heavy external runtime deps.
 */

export interface FrontendToolDefinition<TArgs = Record<string, unknown>> {
  name: string
  description: string
  parameters: Record<string, string>
  handler: (args: TArgs) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string }
}

const registry = new Map<string, FrontendToolDefinition>()

export function registerFrontendTool<TArgs = Record<string, unknown>>(
  tool: FrontendToolDefinition<TArgs>
): () => void {
  registry.set(tool.name, tool as FrontendToolDefinition)
  return () => {
    if (registry.get(tool.name) === (tool as FrontendToolDefinition)) {
      registry.delete(tool.name)
    }
  }
}

export function listFrontendTools(): Array<{
  name: string
  description: string
  parameters: Record<string, string>
}> {
  return Array.from(registry.values()).map(({ name, description, parameters }) => ({
    name,
    description,
    parameters,
  }))
}

export async function invokeFrontendTool(
  name: string,
  args: Record<string, unknown> = {}
): Promise<{ ok: boolean; message: string }> {
  const tool = registry.get(name)
  if (!tool) {
    return { ok: false, message: `Unknown frontend tool: ${name}` }
  }
  try {
    return await tool.handler(args)
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : `Tool '${name}' failed`,
    }
  }
}
