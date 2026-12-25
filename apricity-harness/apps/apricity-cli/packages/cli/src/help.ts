import { getApricityCopy, type SupportedLocale, type UiLocale } from "@apricity/i18n";

export function formatCliHelp(
  version: string,
  locale?: UiLocale,
  detectedLocale?: SupportedLocale,
): string {
  return getApricityCopy(locale, detectedLocale).cli.help(version);
}
