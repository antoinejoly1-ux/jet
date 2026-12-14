import type { Metadata, Viewport } from "next";
import { Inter, Montserrat, Roboto_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { BRAND_COOKIE, BRAND_NAME, parseBrand } from "@/lib/brand";
import { localeTag } from "@/lib/locale";
import { ACCENT_COOKIE, LOOK_COOKIE, parseAccent, parseLook, parseTheme, THEME_COOKIE } from "@/lib/theme";
import "./globals.css";
import "@/components/animated-icons/animated-icons.css";
import { IconMotion } from "@/components/animated-icons/icon-motion";
import { RoleSwitcherSlot } from "@/components/shell/role-switcher-slot";

// Inter is the portal's face, as in Mercury; Montserrat stays for the few brand moments (font-brand).
const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-montserrat",
  display: "swap",
  preload: false,
});
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// The departure-board tiles of airport codes (font-mono).
const robotoMono = Roboto_Mono({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-roboto-mono",
  display: "swap",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  const name = BRAND_NAME[parseBrand((await cookies()).get(BRAND_COOKIE)?.value)];
  return {
    title: { default: name, template: `%s · ${name}` },
    description: (await getTranslations("brand"))("description"),
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  // Set on the server so the chosen look paints from the first frame, with no flash.
  const jar = await cookies();
  const brand = parseBrand(jar.get(BRAND_COOKIE)?.value);
  // Univair's version wears the navy look unless this browser picked another at /look/….
  const chosenLook = jar.get(LOOK_COOKIE)?.value;
  const look = chosenLook ? parseLook(chosenLook) : brand === "univair" ? "navy" : "standard";
  // The navy look is a dark one: it keeps the page dark whatever theme was chosen.
  const theme = look === "navy" ? "dark" : parseTheme(jar.get(THEME_COOKIE)?.value);
  const accent = parseAccent(jar.get(ACCENT_COOKIE)?.value);
  return (
    <html
      lang={localeTag(locale)}
      data-theme={theme}
      data-accent={accent}
      data-look={look}
      data-brand={brand}
      className={`${montserrat.variable} ${inter.variable} ${robotoMono.variable} h-full`}
    >
      <body className="min-h-full">
        <NextIntlClientProvider>
          {children}
          <RoleSwitcherSlot />
          <IconMotion />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
