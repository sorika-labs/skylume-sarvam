import fs from "node:fs";

/**
 * Optional zero-dependency ImageKit media upload helper for videos & images.
 * Activates automatically when IMAGEKIT_PRIVATE_KEY is configured server-side.
 * Never exposes private keys to the browser; gracefully no-ops when unset.
 */
export interface ImageKitUploadResult {
  fileId: string;
  url: string;
  thumbnailUrl?: string;
  name: string;
}

export function isImageKitConfigured(): boolean {
  return Boolean(process.env["IMAGEKIT_PRIVATE_KEY"]?.trim());
}

export async function uploadFileToImageKit(
  filePath: string,
  fileName: string,
  folder = "/apricity/content-studio",
): Promise<ImageKitUploadResult | null> {
  const privateKey = process.env["IMAGEKIT_PRIVATE_KEY"]?.trim();
  if (!privateKey || !fs.existsSync(filePath)) return null;

  try {
    const fileBuf = fs.readFileSync(filePath);
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(fileBuf)]), fileName);
    form.append("fileName", fileName);
    form.append("folder", folder);
    form.append("useUniqueFileName", "true");

    const auth = Buffer.from(`${privateKey}:`).toString("base64");
    const resp = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
      },
      body: form,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.warn(`[imagekit] upload failed (${resp.status}): ${errText.slice(0, 180)}`);
      return null;
    }
    const data = (await resp.json()) as {
      fileId?: string;
      url?: string;
      thumbnailUrl?: string;
      name?: string;
    };
    if (!data.url || !data.fileId) return null;
    return {
      fileId: data.fileId,
      url: data.url,
      ...(data.thumbnailUrl ? { thumbnailUrl: data.thumbnailUrl } : {}),
      name: data.name ?? fileName,
    };
  } catch (err) {
    console.warn("[imagekit] upload error:", err instanceof Error ? err.message : err);
    return null;
  }
}
