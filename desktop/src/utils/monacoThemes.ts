export const ZENO_MONACO_DARK_THEME = "zeno-carbon-oxide";
export const ZENO_MONACO_LIGHT_THEME = "zeno-warm-parchment";

export const ZENO_EDITOR_SETTINGS_KEY = "zeno_monaco_editor_settings";
export const ZENO_EDITOR_SETTINGS_EVENT = "zeno:editor-settings-changed";

export interface ZenoEditorSettings {
  fontSize: number;
  tabSize: number;
  fontLigatures: boolean;
  wordWrap: "on" | "off";
  minimap: boolean;
  fontFamily: string;
}

export const DEFAULT_EDITOR_SETTINGS: ZenoEditorSettings = {
  fontSize: 13,
  tabSize: 2,
  fontLigatures: true,
  wordWrap: "on",
  minimap: false,
  fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', 'Fira Code Variable', 'Fira Code', monospace"
};

export function loadEditorSettings(): ZenoEditorSettings {
  try {
    const raw = localStorage.getItem(ZENO_EDITOR_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        fontSize: typeof parsed.fontSize === "number" ? Math.min(24, Math.max(10, parsed.fontSize)) : DEFAULT_EDITOR_SETTINGS.fontSize,
        tabSize: typeof parsed.tabSize === "number" ? parsed.tabSize : DEFAULT_EDITOR_SETTINGS.tabSize,
        fontLigatures: typeof parsed.fontLigatures === "boolean" ? parsed.fontLigatures : DEFAULT_EDITOR_SETTINGS.fontLigatures,
        wordWrap: parsed.wordWrap === "off" ? "off" : "on",
        minimap: typeof parsed.minimap === "boolean" ? parsed.minimap : DEFAULT_EDITOR_SETTINGS.minimap,
        fontFamily: typeof parsed.fontFamily === "string" && parsed.fontFamily.trim() ? parsed.fontFamily : DEFAULT_EDITOR_SETTINGS.fontFamily
      };
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_EDITOR_SETTINGS };
}

export function saveEditorSettings(settings: ZenoEditorSettings): void {
  try {
    localStorage.setItem(ZENO_EDITOR_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent<ZenoEditorSettings>(ZENO_EDITOR_SETTINGS_EVENT, { detail: settings }));
}

export function getZenoMonacoTheme(theme: "dark" | "light"): string {
  return theme === "light" ? ZENO_MONACO_LIGHT_THEME : ZENO_MONACO_DARK_THEME;
}

const registeredMonacoInstances = new WeakSet<object>();

/**
 * Registers unified Zeno Carbon & Oxide (dark) and Warm Parchment (light)
 * Monaco themes idempotently so multiple editor instances never overwrite each other.
 */
export function registerZenoMonacoThemes(monaco: any): void {
  if (!monaco?.editor?.defineTheme) return;
  if (typeof monaco === "object" && registeredMonacoInstances.has(monaco)) return;
  if (typeof monaco === "object") {
    registeredMonacoInstances.add(monaco);
  }

  // 1. Dark Theme: Carbon & Oxide
  monaco.editor.defineTheme(ZENO_MONACO_DARK_THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "71717A", fontStyle: "italic" },
      { token: "keyword", foreground: "F97316", fontStyle: "bold" },
      { token: "string", foreground: "10B981" },
      { token: "number", foreground: "38BDF8" },
      { token: "regexp", foreground: "FB923C" },
      { token: "type", foreground: "38BDF8" },
      { token: "class", foreground: "38BDF8" },
      { token: "function", foreground: "FB923C" },
      { token: "variable", foreground: "F4F4F6" },
      { token: "delimiter", foreground: "A1A1AA" }
    ],
    colors: {
      "editor.background": "#121217",
      "editor.foreground": "#F4F4F6",
      "editorGutter.background": "#121217",
      "editorLineNumber.foreground": "#52525B",
      "editorLineNumber.activeForeground": "#F97316",
      "editorCursor.foreground": "#F97316",
      "editor.selectionBackground": "#F9731633",
      "editor.inactiveSelectionBackground": "#262633",
      "editor.lineHighlightBackground": "#17171E",
      "editor.lineHighlightBorder": "#262633",
      "editorWhitespace.foreground": "#2E2E3B",
      "editorIndentGuide.background1": "#262633",
      "editorIndentGuide.activeBackground1": "#F9731666",
      "diffEditor.insertedTextBackground": "#10B98126",
      "diffEditor.removedTextBackground": "#EF444426",
      "diffEditor.insertedLineBackground": "#10B9811A",
      "diffEditor.removedLineBackground": "#EF44441A"
    }
  });

  // 2. Light Theme: Warm Parchment
  monaco.editor.defineTheme(ZENO_MONACO_LIGHT_THEME, {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "78716C", fontStyle: "italic" },
      { token: "keyword", foreground: "EA580C", fontStyle: "bold" },
      { token: "string", foreground: "059669" },
      { token: "number", foreground: "0284C7" },
      { token: "regexp", foreground: "C2410C" },
      { token: "type", foreground: "0284C7" },
      { token: "class", foreground: "0284C7" },
      { token: "function", foreground: "C2410C" },
      { token: "variable", foreground: "18181B" },
      { token: "delimiter", foreground: "52525B" }
    ],
    colors: {
      "editor.background": "#F5F1E8",
      "editor.foreground": "#18181B",
      "editorGutter.background": "#F5F1E8",
      "editorLineNumber.foreground": "#A8A29E",
      "editorLineNumber.activeForeground": "#EA580C",
      "editorCursor.foreground": "#EA580C",
      "editor.selectionBackground": "#EA580C26",
      "editor.inactiveSelectionBackground": "#E4DECF",
      "editor.lineHighlightBackground": "#ECE6DA",
      "editor.lineHighlightBorder": "#CFC8B8",
      "editorWhitespace.foreground": "#D6D0C4",
      "editorIndentGuide.background1": "#DDD6C7",
      "editorIndentGuide.activeBackground1": "#EA580C66",
      "diffEditor.insertedTextBackground": "#10B9812E",
      "diffEditor.removedTextBackground": "#EF44442E",
      "diffEditor.insertedLineBackground": "#10B9811A",
      "diffEditor.removedLineBackground": "#EF44441A"
    }
  });
}

export const PATCHER_LANGUAGES: Array<{ id: string; label: string; ext: string }> = [
  { id: "rust", label: "Rust", ext: "rs" },
  { id: "typescript", label: "TypeScript", ext: "ts" },
  { id: "javascript", label: "JavaScript", ext: "js" },
  { id: "python", label: "Python", ext: "py" },
  { id: "go", label: "Go", ext: "go" },
  { id: "cpp", label: "C / C++", ext: "cpp" },
  { id: "csharp", label: "C#", ext: "cs" },
  { id: "html", label: "HTML", ext: "html" },
  { id: "css", label: "CSS", ext: "css" },
  { id: "json", label: "JSON", ext: "json" },
  { id: "markdown", label: "Markdown", ext: "md" },
  { id: "sql", label: "SQL", ext: "sql" },
  { id: "yaml", label: "YAML", ext: "yaml" },
  { id: "shell", label: "Shell / Bash", ext: "sh" },
  { id: "plaintext", label: "Plain Text", ext: "txt" }
];

export function detectLanguageFromFilename(filename: string): string | null {
  const ext = filename.split(".").pop()?.toLowerCase();
  if (!ext) return null;
  switch (ext) {
    case "rs": return "rust";
    case "ts": case "tsx": return "typescript";
    case "js": case "jsx": case "mjs": case "cjs": return "javascript";
    case "py": return "python";
    case "go": return "go";
    case "cpp": case "cc": case "cxx": case "c": case "h": case "hpp": return "cpp";
    case "cs": return "csharp";
    case "html": case "htm": return "html";
    case "css": case "scss": return "css";
    case "json": return "json";
    case "md": case "markdown": return "markdown";
    case "sql": return "sql";
    case "yml": case "yaml": return "yaml";
    case "sh": case "bash": case "zsh": return "shell";
    case "txt": return "plaintext";
    default: return null;
  }
}
