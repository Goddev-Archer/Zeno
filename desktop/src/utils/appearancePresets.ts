export type ZenoDensity = "compact" | "standard" | "comfortable";

export interface ZenoUiPreferences {
  presetId: string;
  density: ZenoDensity;
  chatFontSize: number;
  islandGap: number;
  islandRadius: number;
  reducedMotion: boolean;
}

export interface ZenoThemePreset {
  id: string;
  name: string;
  subtitle: string;
  mode: "dark" | "light";
  canvasColor: string;
  islandColor: string;
  islandAltColor: string;
  elevatedColor: string;
  borderColor: string;
  accentColor: string;
  glowColor: string;
  textPrimary: string;
  textSecondary: string;
  islandOpacity: number;
  islandBlur: number;
  buttonRadius: string;
  islandRadius: number;
}

export const ZENO_UI_PREFS_KEY = "zeno_ui_preferences_v1";

export const DEFAULT_UI_PREFERENCES: ZenoUiPreferences = {
  presetId: "carbon-oxide",
  density: "standard",
  chatFontSize: 13,
  islandGap: 8,
  islandRadius: 12,
  reducedMotion: false
};

export const ZENO_THEME_PRESETS: ZenoThemePreset[] = [
  {
    id: "carbon-oxide",
    name: "Carbon & Oxide",
    subtitle: "Offizielles Zeno Dark-Design",
    mode: "dark",
    canvasColor: "#08080B",
    islandColor: "#121217",
    islandAltColor: "#17171E",
    elevatedColor: "#1F1F29",
    borderColor: "#262633",
    accentColor: "#F97316",
    glowColor: "#38BDF8",
    textPrimary: "#F4F4F6",
    textSecondary: "#A1A1AA",
    islandOpacity: 0.88,
    islandBlur: 14,
    buttonRadius: "6px",
    islandRadius: 12
  },
  {
    id: "warm-parchment",
    name: "Warm Parchment",
    subtitle: "Augenschonendes Tageslicht-Theme",
    mode: "light",
    canvasColor: "#DFD9CE",
    islandColor: "#F5F1E8",
    islandAltColor: "#ECE6DA",
    elevatedColor: "#E4DECF",
    borderColor: "#CFC8B8",
    accentColor: "#EA580C",
    glowColor: "#0284C7",
    textPrimary: "#18181B",
    textSecondary: "#52525B",
    islandOpacity: 0.92,
    islandBlur: 12,
    buttonRadius: "6px",
    islandRadius: 12
  },
  {
    id: "oled-pitch",
    name: "OLED Pitch",
    subtitle: "Tiefschwarz für maximalen Kontrast",
    mode: "dark",
    canvasColor: "#000000",
    islandColor: "#09090D",
    islandAltColor: "#101016",
    elevatedColor: "#16161F",
    borderColor: "#22222E",
    accentColor: "#00FF87",
    glowColor: "#00FF87",
    textPrimary: "#F8FAFC",
    textSecondary: "#94A3B8",
    islandOpacity: 0.94,
    islandBlur: 16,
    buttonRadius: "6px",
    islandRadius: 10
  },
  {
    id: "nordic-slate",
    name: "Nordic Slate",
    subtitle: "Kühles, fokussiertes Entwickler-Blaugrau",
    mode: "dark",
    canvasColor: "#11161D",
    islandColor: "#18202B",
    islandAltColor: "#1E2836",
    elevatedColor: "#253142",
    borderColor: "#304056",
    accentColor: "#38BDF8",
    glowColor: "#60A5FA",
    textPrimary: "#E6EDF3",
    textSecondary: "#94A3B8",
    islandOpacity: 0.86,
    islandBlur: 14,
    buttonRadius: "8px",
    islandRadius: 12
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk",
    subtitle: "Neon-Kontrast mit Violett & Crimson",
    mode: "dark",
    canvasColor: "#090614",
    islandColor: "#130E24",
    islandAltColor: "#1A1331",
    elevatedColor: "#231A42",
    borderColor: "#3B2866",
    accentColor: "#F43F5E",
    glowColor: "#A855F7",
    textPrimary: "#F8FAFC",
    textSecondary: "#C4B5FD",
    islandOpacity: 0.84,
    islandBlur: 18,
    buttonRadius: "4px",
    islandRadius: 10
  }
];

export function loadUiPreferences(): ZenoUiPreferences {
  try {
    const raw = localStorage.getItem(ZENO_UI_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        presetId: typeof parsed.presetId === "string" ? parsed.presetId : DEFAULT_UI_PREFERENCES.presetId,
        density: parsed.density === "compact" || parsed.density === "comfortable" ? parsed.density : "standard",
        chatFontSize: typeof parsed.chatFontSize === "number" ? Math.min(18, Math.max(11, parsed.chatFontSize)) : DEFAULT_UI_PREFERENCES.chatFontSize,
        islandGap: typeof parsed.islandGap === "number" ? Math.min(16, Math.max(4, parsed.islandGap)) : DEFAULT_UI_PREFERENCES.islandGap,
        islandRadius: typeof parsed.islandRadius === "number" ? Math.min(20, Math.max(4, parsed.islandRadius)) : DEFAULT_UI_PREFERENCES.islandRadius,
        reducedMotion: Boolean(parsed.reducedMotion)
      };
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_UI_PREFERENCES };
}

export function saveUiPreferences(prefs: ZenoUiPreferences): void {
  try {
    localStorage.setItem(ZENO_UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function applyUiPreferencesToDom(prefs: ZenoUiPreferences): void {
  const root = document.documentElement;
  root.setAttribute("data-density", prefs.density);
  root.setAttribute("data-reduced-motion", prefs.reducedMotion ? "true" : "false");
  root.style.setProperty("--chat-font-size", `${prefs.chatFontSize}px`);
  root.style.setProperty("--island-gap", `${prefs.islandGap}px`);
  root.style.setProperty("--island-radius", `${prefs.islandRadius}px`);
}
