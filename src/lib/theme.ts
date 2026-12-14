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

/**
 * A whole look for staging, on top of the theme and accent: `navy` is a dark navy page with a
 * blue accent, tried on the real screens before choosing it. Opened from /look/navy.
 */
export const LOOK_COOKIE = "look";
export const LOOKS = ["standard", "navy"] as const;
export type Look = (typeof LOOKS)[number];

export const parseLook = (value: string | undefined): Look =>
  (LOOKS as readonly string[]).includes(value ?? "") ? (value as Look) : "standard";
