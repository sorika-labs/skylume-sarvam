/**
 * Clean, soft floating caption templates — NO background boxes.
 * Crisp text + delicate drop shadow (or gentle soft glow for Soft Glow).
 */

export type CaptionTemplateId =
  | "minimal_glass"
  | "warm_podcast"
  | "editorial_highlight"
  | "soft_focus"
  | "soft_glow"
  | "cinema_stack"
  | "raj_serif_glow"
  | "editorial_kinetic";

export interface CaptionTemplate {
  id: CaptionTemplateId;
  name: string;
  tagline: string;
  fontFamily: string;
  fontSizePx: number;
  textColor: string;
  accentColor: string;
  bgColor: string;
  pillRadius: number;
  maxWordsPerLine: number;
  position: "bottom" | "middle";
  animation:
    | "fade"
    | "karaoke"
    | "highlight"
    | "lift"
    | "glow"
    | "cinema_stack"
    | "raj_serif_glow"
    | "editorial_kinetic";
  glow?: boolean;
  recommended?: boolean;
  sampleLine: string;
  sampleEmphasis: string;
}

export const CAPTION_TEMPLATES: CaptionTemplate[] = [
  {
    id: "raj_serif_glow",
    name: "Serif Glow",
    tagline: "Glowing yellow italic serif over crisp white sans, smooth fade-in",
    fontFamily: "Georgia, serif",
    fontSizePx: 19,
    textColor: "#FFFFFF",
    accentColor: "#FFE44D",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 6,
    position: "middle",
    animation: "raj_serif_glow",
    glow: true,
    recommended: true,
    sampleLine: "Talentless person in the room",
    sampleEmphasis: "Talentless",
  },
  {
    id: "editorial_kinetic",
    name: "Editorial Kinetic",
    tagline: "Mixed-font editorial stack, italic word pops & yellow/red accents",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizePx: 18,
    textColor: "#FFFFFF",
    accentColor: "#FFE600",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 5,
    position: "middle",
    animation: "editorial_kinetic",
    glow: false,
    recommended: true,
    sampleLine: "build this on BLINDERS",
    sampleEmphasis: "BLINDERS",
  },
  {
    id: "cinema_stack",
    name: "Cinema Stack",
    tagline: "Soft white word reveal + giant glowing red/yellow hero words",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizePx: 18,
    textColor: "#FFFFFF",
    accentColor: "#FF3B3B",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 5,
    position: "bottom",
    animation: "cinema_stack",
    glow: true,
    sampleLine: "Apne aap JEEVAN mein",
    sampleEmphasis: "JEEVAN",
  },
  {
    id: "soft_glow",
    name: "Soft Glow",
    tagline: "Floating white with subtle glow & warm yellow active aura",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizePx: 19,
    textColor: "#FFFFFF",
    accentColor: "#FFE066",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 4,
    position: "bottom",
    animation: "glow",
    glow: true,
    sampleLine: "Make every single frame count",
    sampleEmphasis: "single",
  },
  {
    id: "minimal_glass",
    name: "Minimal Clean",
    tagline: "Pure floating white text, calm fade, zero box",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizePx: 18,
    textColor: "#FFFFFF",
    accentColor: "#F3F4F6",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 5,
    position: "bottom",
    animation: "fade",
    sampleLine: "Good systems feel effortless to use",
    sampleEmphasis: "effortless",
  },
  {
    id: "warm_podcast",
    name: "Warm Podcast",
    tagline: "Floating paper white with soft amber active word",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizePx: 19,
    textColor: "#F7F3EA",
    accentColor: "#F3C669",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 4,
    position: "bottom",
    animation: "karaoke",
    sampleLine: "So I need to outwork",
    sampleEmphasis: "need",
  },
  {
    id: "editorial_highlight",
    name: "Editorial Sage",
    tagline: "Floating text with crisp soft-sage word emphasis",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizePx: 19,
    textColor: "#F8FAFC",
    accentColor: "#9AE6B4",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 4,
    position: "middle",
    animation: "highlight",
    sampleLine: "Build the routing brain first",
    sampleEmphasis: "routing brain",
  },
  {
    id: "soft_focus",
    name: "Soft Focus",
    tagline: "Gentle upward glide with muted sky focus word",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizePx: 18,
    textColor: "#F8FAFC",
    accentColor: "#93C5FD",
    bgColor: "transparent",
    pillRadius: 0,
    maxWordsPerLine: 5,
    position: "bottom",
    animation: "lift",
    sampleLine: "Start small and ship something real",
    sampleEmphasis: "something real",
  },
];

export function getTemplateById(id: string | undefined): CaptionTemplate {
  return CAPTION_TEMPLATES.find((t) => t.id === id) ?? CAPTION_TEMPLATES[0];
}
