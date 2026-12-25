import type { Locale } from "@apricity/shared";
import enUS from "./locales/en-US.js";
import jaJP from "./locales/ja-JP.js";
import ruRU from "./locales/ru-RU.js";
import koKR from "./locales/ko-KR.js";
import esES from "./locales/es-ES.js";
import ptBR from "./locales/pt-BR.js";
import idID from "./locales/id-ID.js";
import hiIN from "./locales/hi-IN.js";
import trTR from "./locales/tr-TR.js";

/** Locale -> messages map (zh-CN removed; falls back cleanly to en-US). */
export const LOCALE_MESSAGES: Record<Locale, Record<string, string>> = {
  "zh-CN": enUS,
  "en-US": enUS,
  "ja-JP": { ...enUS, ...jaJP },
  "ko-KR": { ...enUS, ...koKR },
  "es-ES": { ...enUS, ...esES },
  "pt-BR": { ...enUS, ...ptBR },
  "ru-RU": { ...enUS, ...ruRU },
  "id-ID": { ...enUS, ...idID },
  "hi-IN": { ...enUS, ...hiIN },
  "tr-TR": { ...enUS, ...trTR },
};
