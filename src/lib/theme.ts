/** The look each person chose in Settings. Dark is the default; light and "follow the device" are the options. */
export const THEME_COOKIE = "theme";
export const THEMES = ["dark", "light", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const parseTheme = (value: string | undefined): Theme =>
  (THEMES as readonly string[]).includes(value ?? "") ? (value as Theme) : "dark";

/** The accent colour, still being chosen: the role switcher lets the team try each one on the real screens. */
export const ACCENT_COOKIE = "accent";
export const ACCENTS = ["lime", "gold", "blue", "orange", "white", "indigo"] as const;
export type Accent = (typeof ACCENTS)[number];

export const parseAccent = (value: string | undefined): Accent =>
  (ACCENTS as readonly string[]).includes(value ?? "") ? (value as Accent) : "lime";
