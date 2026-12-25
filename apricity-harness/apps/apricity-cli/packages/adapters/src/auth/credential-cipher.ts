import {
  createLegacyCredentialCipher,
  type CredentialCipher,
} from "@apricity/shared/credential-security";
export type ApricityCredentialCipher = CredentialCipher;
export interface ApricityCredentialCipherOptions {
  env?: Record<string, string | undefined>;
}
/** 仅兼容旧格式；正式凭据仓库默认使用系统安全存储。 */
export function createApricityCredentialCipher(options: ApricityCredentialCipherOptions = {}) {
  return createLegacyCredentialCipher(options.env);
}
export function isEncryptedApricityCredentialValue(value: string): boolean {
  return value.startsWith("enc:");
}
