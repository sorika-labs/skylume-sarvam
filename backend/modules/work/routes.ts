import { Router, type Request, type Response } from "express";
import { routeIntent } from "../../router.js";

/**
 * Work Backend Module (isolated from Coding & Content Studio).
 * Handles general chat routing, document summarization, and research workflows.
 */

export const workRouter = Router();

workRouter.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true, module: "work" });
});

workRouter.post("/route", async (req: Request, res: Response) => {
  const rawText = (req.body as { text?: unknown })?.text;
  const text = typeof rawText === "string" ? rawText.trim() : "";
  if (!text) {
    return res.status(400).json({ error: { message: "Field 'text' is required." } });
  }
  try {
    const result = await routeIntent(text);
    return res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Work intent routing failed";
    return res.status(502).json({ error: { message } });
  }
});
