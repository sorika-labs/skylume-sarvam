import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import { callSarvamJson } from "../../router.js";

/**
 * Coding Harness Backend Module (isolated from Work & Content Studio).
 * TODO: Wire actual sandboxed repo inspection, diff generation, and shell verification loop.
 */

export interface CodingTask {
  id: string;
  title: string;
  prompt: string;
  workspacePath: string;
  summary: string;
  steps: string[];
  targetFiles: string[];
  status: "planned" | "awaiting_harness";
  createdAt: string;
}

const tasks: CodingTask[] = [];

const CODING_PLAN_PROMPT = `You are the planning brain for a dedicated Coding Harness powered by Sarvam 105B.
Given a developer's coding task and optional workspace path, break it down into a sharp, actionable plan.
Respond ONLY with valid JSON (no markdown fences, no extra prose):
{
  "title": "short 3-6 word task title",
  "summary": "one crisp sentence describing the approach",
  "steps": ["step 1", "step 2", "step 3"],
  "targetFiles": ["likely/file/paths.ts"]
}`;

export const codingRouter = Router();

codingRouter.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true, module: "coding", taskCount: tasks.length });
});

codingRouter.get("/tasks", (_req: Request, res: Response) => {
  res.json({ tasks });
});

codingRouter.post("/tasks", async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { prompt?: unknown; workspacePath?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const workspacePath = typeof body.workspacePath === "string" ? body.workspacePath.trim() : "";

  if (!prompt) {
    return res.status(400).json({ error: { message: "Field 'prompt' is required." } });
  }

  try {
    const userPayload = workspacePath
      ? `Workspace: ${workspacePath}\nTask: ${prompt}`
      : `Task: ${prompt}`;
    const aiPlan = await callSarvamJson<{
      title?: string;
      summary?: string;
      steps?: string[];
      targetFiles?: string[];
    }>(CODING_PLAN_PROMPT, userPayload);

    const task: CodingTask = {
      id: `code_${crypto.randomUUID().slice(0, 8)}`,
      title:
        typeof aiPlan?.title === "string" && aiPlan.title.trim()
          ? aiPlan.title.trim()
          : prompt.length > 44
            ? `${prompt.slice(0, 44)}...`
            : prompt,
      prompt,
      workspacePath,
      summary:
        typeof aiPlan?.summary === "string" && aiPlan.summary.trim()
          ? aiPlan.summary.trim()
          : "Task captured. Execution harness tools (file edit / diff / shell) are queued to wire next.",
      steps:
        Array.isArray(aiPlan?.steps) && aiPlan.steps.length > 0
          ? aiPlan.steps.filter((s): s is string => typeof s === "string")
          : [
              "Inspect repository files relevant to the task",
              "Apply minimal targeted edits",
              "Run typecheck / tests to verify changes",
            ],
      targetFiles: Array.isArray(aiPlan?.targetFiles)
        ? aiPlan.targetFiles.filter((f): f is string => typeof f === "string")
        : [],
      status: "awaiting_harness",
      createdAt: new Date().toISOString(),
    };

    tasks.unshift(task);
    return res.status(201).json({ task });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to plan coding task";
    console.error("[coding/tasks error]", message);
    return res.status(502).json({ error: { message } });
  }
});

codingRouter.delete("/tasks/:id", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: { message: "Task not found." } });
  }
  tasks.splice(idx, 1);
  return res.status(204).end();
});
