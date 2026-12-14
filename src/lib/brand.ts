/**
 * Whose portal this is. Hexstone shows it as its own product (portal.hexstone.app); Univair's
 * own version, with its star and name, opens from /univair and stays on for that browser.
 */
export const BRAND_COOKIE = "brand";
export const BRANDS = ["hexstone", "univair"] as const;
export type Brand = (typeof BRANDS)[number];

export const parseBrand = (value: string | undefined): Brand =>
  (BRANDS as readonly string[]).includes(value ?? "") ? (value as Brand) : "hexstone";

export const BRAND_NAME: Record<Brand, string> = { hexstone: "Hexstone", univair: "Univair Management" };

type Messages = { [key: string]: string | Messages };

/**
 * The strings are written for Univair, the operator the portal was built with. For Hexstone the
 * operator's name becomes Hexstone's, so one set of strings serves both versions.
 */
export function brandMessages<T extends Messages>(messages: T, brand: Brand): T {
  if (brand === "univair") return messages;
  const swap = (node: string | Messages): string | Messages =>
    typeof node === "string"
      ? node.replaceAll("Univair Management", "Hexstone").replaceAll("Univair", "Hexstone")
      : Object.fromEntries(Object.entries(node).map(([key, value]) => [key, swap(value)]));
  return swap(messages) as T;
}
