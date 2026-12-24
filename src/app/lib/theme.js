export const THEME_MODES = ["light", "dark", "system"];

export function resolveTheme(mode, systemDark) {
  return mode === "dark" || (mode === "system" && Boolean(systemDark)) ? "dark" : "light";
}

export function nextThemeMode(mode) {
  const index = THEME_MODES.indexOf(mode);
  return THEME_MODES[(index + 1) % THEME_MODES.length];
}

export function applyTheme(mode, { storage, documentElement, systemDark = false } = {}) {
  if (!THEME_MODES.includes(mode)) throw new Error("Unsupported theme mode.");
  storage?.setItem("mycart-theme", mode);
  const theme = resolveTheme(mode, systemDark);
  if (documentElement) {
    documentElement.dataset.theme = theme;
    documentElement.style.colorScheme = theme;
  }
  return theme;
}
