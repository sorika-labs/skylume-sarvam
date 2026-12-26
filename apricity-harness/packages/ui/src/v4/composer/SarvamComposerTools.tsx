import { FileText, LoaderCircle, Mic, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { cn } from "@/components/lib/utils.js";

/**
 * Sarvam Dictate (Speech-to-Text via saaras:v4).
 * Records mic audio in browser via MediaRecorder and sends it to /api/sarvam/stt.
 */
export function SarvamDictateButton({
  disabled = false,
  onTranscript,
}: {
  disabled?: boolean;
  onTranscript: (text: string) => void;
}) {
  const [status, setStatus] = useState<"idle" | "recording" | "transcribing">("idle");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }, []);

  useEffect(() => releaseStream, [releaseStream]);

  const handleToggle = useCallback(async () => {
    if (status === "transcribing") return;
    if (status === "recording") {
      recorderRef.current?.stop();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast("Microphone access is not available in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : undefined;
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        // Sarvam /speech-to-text rejects "audio/webm;codecs=opus" MIME strings — always send clean "audio/webm".
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        releaseStream();
        if (blob.size < 400) {
          setStatus("idle");
          return;
        }
        setStatus("transcribing");
        void (async () => {
          try {
            const form = new FormData();
            form.append("file", new File([blob], "dictation.webm", { type: "audio/webm" }));
            form.append("mode", "codemix");
            const resp = await fetch("/api/sarvam/stt", { method: "POST", body: form });
            const data = (await resp.json().catch(() => ({}))) as {
              transcript?: string;
              error?: { message?: string };
            };
            if (!resp.ok) {
              toast(data.error?.message || "Could not transcribe audio.");
              return;
            }
            const text = (data.transcript ?? "").trim();
            if (text) {
              onTranscript(text);
            } else {
              toast("No speech detected.");
            }
          } catch {
            toast("Transcription failed. Please retry.");
          } finally {
            setStatus("idle");
          }
        })();
      };

      recorder.start();
      setStatus("recording");
    } catch {
      releaseStream();
      setStatus("idle");
      toast("Allow microphone access to use Dictate.");
    }
  }, [onTranscript, releaseStream, status]);

  const label =
    status === "recording"
      ? "Stop dictation"
      : status === "transcribing"
        ? "Transcribing…"
        : "Dictate (Sarvam Saaras)";

  return (
    <ControlHintTooltip title={label}>
      <Button
        type="button"
        variant={status === "recording" ? "destructive" : "ghost"}
        size="icon-md"
        disabled={disabled || status === "transcribing"}
        aria-label={label}
        data-testid="sarvam-dictate-button"
        onClick={() => void handleToggle()}
        className={cn(
          "rounded-full text-foreground-subtle hover:text-foreground",
          status === "recording" && "text-destructive-foreground",
        )}
      >
        {status === "transcribing" ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : status === "recording" ? (
          <Square className="size-3.5 fill-current" />
        ) : (
          <Mic className="size-4" />
        )}
      </Button>
    </ControlHintTooltip>
  );
}

/**
 * Sarvam Document AI button (PDF / scan / image -> Markdown via /api/sarvam/doc-ai/parse).
 */
export function SarvamDocumentAiButton({
  disabled = false,
  onParsed,
}: {
  disabled?: boolean;
  onParsed: (text: string, filename: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [parsing, setParsing] = useState(false);

  const handleFileChange = useCallback(
    async (file: File | undefined) => {
      if (!file || parsing) return;
      setParsing(true);
      try {
        const form = new FormData();
        form.append("file", file, file.name);
        const resp = await fetch("/api/sarvam/doc-ai/parse", { method: "POST", body: form });
        const data = (await resp.json().catch(() => ({}))) as {
          text?: string;
          filename?: string;
          error?: { message?: string };
        };
        if (!resp.ok || !data.text) {
          toast(data.error?.message || "Could not parse document.");
          return;
        }
        onParsed(data.text, data.filename || file.name);
        toast(`Parsed ${file.name}`);
      } catch {
        toast("Document parsing failed. Please retry.");
      } finally {
        setParsing(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [onParsed, parsing],
  );

  const label = parsing ? "Parsing document…" : "Parse PDF/scan (Sarvam Document AI)";

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void handleFileChange(event.target.files?.[0])}
      />
      <ControlHintTooltip title={label}>
        <Button
          type="button"
          variant="ghost"
          size="icon-md"
          disabled={disabled || parsing}
          aria-label={label}
          data-testid="sarvam-doc-ai-button"
          onClick={() => inputRef.current?.click()}
          className="rounded-full text-foreground-subtle hover:text-foreground"
        >
          {parsing ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <FileText className="size-4" />
          )}
        </Button>
      </ControlHintTooltip>
    </>
  );
}
