import { describe, expect, it } from "vitest";
import {
  canSwitch,
  decodeOrigin,
  DEMO_SWITCHER_EMAIL,
  encodeOrigin,
  SWITCHER_TTL_SECONDS,
} from "@/lib/auth/switcher-origin";

const SECRET = "x".repeat(40);

describe("role switcher origin cookie", () => {
  it("round-trips the person really switching", () => {
    expect(decodeOrigin(SECRET, encodeOrigin(SECRET, "me"))).toBe("me");
  });

  it("is refused once expired", () => {
    const now = Date.now();
    expect(decodeOrigin(SECRET, encodeOrigin(SECRET, "me", now), now + SWITCHER_TTL_SECONDS * 1000 + 1)).toBeNull();
  });

  it("is refused when tampered with or signed with another secret", () => {
    const value = encodeOrigin(SECRET, "me");
    expect(decodeOrigin(SECRET, value.replace("me.", "you."))).toBeNull();
    expect(decodeOrigin("y".repeat(40), value)).toBeNull();
    expect(decodeOrigin(SECRET, "garbage")).toBeNull();
    expect(decodeOrigin(SECRET, undefined)).toBeNull();
  });
});

describe("who may switch", () => {
  it("is the configured emails, whatever their case or spacing", () => {
    expect(canSwitch("Me@Univair.ca", " me@univair.ca , other@univair.ca", true)).toBe(true);
    expect(canSwitch("someone@univair.ca", "me@univair.ca", true)).toBe(false);
  });

  it("includes the demo account everywhere but live production", () => {
    expect(canSwitch(DEMO_SWITCHER_EMAIL, "", false)).toBe(true);
    expect(canSwitch(DEMO_SWITCHER_EMAIL, "", true)).toBe(false);
    expect(canSwitch("owner@jet.test", "", false)).toBe(false);
  });
});
