import crypto from "node:crypto";
import dotenv from "dotenv";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { createCorsMiddleware, resolveTrustProxyHops, securityHeaders } from "./http-hardening.js";
import { codingRouter } from "./modules/coding/routes.js";
import { contentStudioRouter } from "./modules/content-studio/routes.js";
import { workRouter } from "./modules/work/routes.js";
import { routeIntent, streamSarvamChat, type ChatTurn } from "./router.js";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 4001;

app.set("trust proxy", resolveTrustProxyHops());
app.use(securityHeaders);
app.use(createCorsMiddleware());
app.use(express.json({ limit: "2mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const uploadedFiles = new Map<string, { id: string; filename: string; mime_type: string; size_bytes: number; created_at: string }>();

function extractChatHistory(body: unknown): ChatTurn[] {
  if (!body || typeof body !== "object") return [];
  const messages = (body as { messages?: unknown }).messages;
  if (!Array.isArray(messages)) return [];

  const history: ChatTurn[] = [];
  for (const raw of messages) {
    const msg = raw as { role?: string; content?: unknown };
    if (msg?.role !== "user" && msg?.role !== "assistant") continue;
    let text = "";
    if (typeof msg.content === "string") {
      text = msg.content;
    } else if (Array.isArray(msg.content)) {
      text = msg.content
        .map((block) =>
          block && typeof block === "object" && (block as { type?: string }).type === "text"
            ? String((block as { text?: unknown }).text ?? "")
            : ""
        )
        .filter(Boolean)
        .join("\n");
    }
    if (text.trim()) {
      history.push({ role: msg.role, content: text.trim() });
    }
  }
  return history;
}

function sendSse(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

app.get("/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: "universal-execution-agent-orchestrator",
    sarvam_configured: Boolean(process.env.SARVAM_API_KEY?.trim()),
  });
});

app.get("/models", (_req: Request, res: Response) => {
  res.json({
    data: [
      {
        id: process.env.SARVAM_MODEL || "sarvam-105b",
        object: "model",
        owned_by: "sarvam",
      },
    ],
  });
});

app.post("/route", async (req: Request, res: Response) => {
  const rawText = (req.body as { text?: unknown })?.text;
  const text = typeof rawText === "string" ? rawText.trim() : "";

  if (!text) {
    return res.status(400).json({ error: { message: "Field 'text' is required." } });
  }

  try {
    const result = await routeIntent(text);
    return res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Intent routing failed";
    console.error("[/route error]", message);
    return res.status(502).json({ error: { message } });
  }
});

// Anthropic-compatible SSE bridge streaming natural Sarvam 105B responses to the chat UI.
// Programmatic strict-JSON classification remains available at POST /route.
app.post("/anthropic/v1/messages", async (req: Request, res: Response) => {
  const history = extractChatHistory(req.body);
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const userText = lastUser?.content ?? "";
  if (!userText) {
    return res.status(400).json({ error: { message: "User message text is required." } });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const messageId = `msg_${crypto.randomUUID()}`;
  const model = process.env.SARVAM_MODEL || "sarvam-105b";
  const title = userText.length > 40 ? `${userText.slice(0, 40)}...` : userText;

  try {
    sendSse(res, "message_start", {
      type: "message_start",
      message: {
        id: messageId,
        type: "message",
        role: "assistant",
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    });
    sendSse(res, "content_block_start", {
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" },
    });

    await streamSarvamChat(history, (text) => {
      sendSse(res, "content_block_delta", {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text },
      });
    });

    sendSse(res, "content_block_stop", { type: "content_block_stop", index: 0 });
    sendSse(res, "message_delta", {
      type: "message_delta",
      delta: {
        stop_reason: "end_turn",
        stop_sequence: null,
        title,
      },
      usage: { output_tokens: 0 },
    });
    sendSse(res, "message_stop", { type: "message_stop" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chat stream failed";
    sendSse(res, "error", { error: { message } });
  } finally {
    res.end();
  }
});

// Minimal local file upload stubs so attachments in the UI do not 404.
app.post("/anthropic/v1/files", upload.single("file"), (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ error: { message: "No file provided." } });
  }
  const id = `file_${crypto.randomUUID()}`;
  const record = {
    id,
    filename: file.originalname,
    mime_type: file.mimetype || "application/octet-stream",
    size_bytes: file.size,
    created_at: new Date().toISOString(),
  };
  uploadedFiles.set(id, record);
  return res.json(record);
});

app.delete("/anthropic/v1/files/:file_id", (req: Request, res: Response) => {
  uploadedFiles.delete(String(req.params.file_id));
  return res.status(204).end();
});

// Isolated workspace module routers
app.use("/api/coding", codingRouter);
app.use("/api/work", workRouter);
app.use("/api/content-studio", contentStudioRouter);

app.post(["/api/speech", "/v1/tools/tts", "/api/transcribe", "/v1/tools/asr"], (_req: Request, res: Response) => {
  return res.status(501).json({
    error: { message: "Speech endpoints are not wired on Day 0 (planned for later layer)." },
  });
});

app.use((_req: Request, res: Response) => {
  return res.status(404).json({ error: { message: "Not found" } });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[server error]", err);
  return res.status(500).json({ error: { message: "Internal server error" } });
});

app.listen(PORT, () => {
  console.log(`[orchestrator] Listening on http://localhost:${PORT}`);
  console.log(`[orchestrator] Sarvam API key configured: ${Boolean(process.env.SARVAM_API_KEY?.trim())}`);
});
