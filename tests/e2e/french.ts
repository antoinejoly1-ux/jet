/** The app opens in English; the suite reads it in French, the language most of its people use. */
export const FRENCH = {
  cookies: [
    {
      name: "locale",
      value: "fr",
      domain: "localhost",
      path: "/",
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: "Lax" as const,
    },
  ],
  origins: [],
};
