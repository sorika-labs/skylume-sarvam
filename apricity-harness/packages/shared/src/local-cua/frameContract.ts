export const OFFICIAL_CUA_FRAME_INTEGRITY_META_KEY = "apricity.officialCuaFrameIntegrity";
export const OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION = "official_cua_frame";

export function attestOfficialCuaFrameContent(
  _content: unknown,
  _protection?: unknown,
): string | undefined {
  return undefined;
}

export function containsOfficialCuaImageRefCredentialText(_text: string): boolean {
  return false;
}

export function findOfficialCuaFrameContentPair(
  _content: readonly unknown[],
): { imageIndex: number; imageRefIndex: number; image: any; imageRef: any } | undefined {
  return undefined;
}

export function isOfficialCuaImageRefText(_text: string): boolean {
  return false;
}

export async function preserveOfficialCuaFrameResult<T>(
  result: T,
  _options?: unknown,
): Promise<T> {
  return result;
}
