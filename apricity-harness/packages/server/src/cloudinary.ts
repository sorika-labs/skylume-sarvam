import crypto from "node:crypto";
import fs from "node:fs";

/**
 * Zero-dependency Cloudinary signed upload helper for Content Studio videos & SRTs.
 * Credentials stay strictly server-side inside HF Space secrets.
 */
export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env["CLOUDINARY_CLOUD_NAME"]?.trim() &&
      process.env["CLOUDINARY_API_KEY"]?.trim() &&
      process.env["CLOUDINARY_API_SECRET"]?.trim(),
  );
}

export async function uploadFileToCloudinary(
  filePath: string,
  fileName: string,
  resourceType: "video" | "raw" | "image" = "video",
  folder = "apricity/content-studio",
): Promise<string | null> {
  const cloudName = process.env["CLOUDINARY_CLOUD_NAME"]?.trim();
  const apiKey = process.env["CLOUDINARY_API_KEY"]?.trim();
  const apiSecret = process.env["CLOUDINARY_API_SECRET"]?.trim();
  if (!cloudName || !apiKey || !apiSecret || !fs.existsSync(filePath)) return null;

  try {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const publicId = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.[^.]+$/, "");
    const paramsToSign = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}`;
    const signature = crypto
      .createHash("sha1")
      .update(`${paramsToSign}${apiSecret}`)
      .digest("hex");

    const fileBuf = fs.readFileSync(filePath);
    const mime =
      resourceType === "video"
        ? "video/mp4"
        : resourceType === "image"
          ? "image/png"
          : "text/plain; charset=utf-8";

    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(fileBuf)], { type: mime }), fileName);
    form.append("api_key", apiKey);
    form.append("timestamp", timestamp);
    form.append("signature", signature);
    form.append("folder", folder);
    form.append("public_id", publicId);

    const resp = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`,
      {
        method: "POST",
        body: form,
      },
    );
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.warn(`[cloudinary] upload failed (${resp.status}): ${txt.slice(0, 180)}`);
      return null;
    }
    const data = (await resp.json()) as { secure_url?: string; url?: string };
    return data.secure_url ?? data.url ?? null;
  } catch (err) {
    console.warn("[cloudinary] upload error:", err instanceof Error ? err.message : err);
    return null;
  }
}
