import { describe, expect, it } from "vitest";
import { confirmationCode, readConfirmationToken, signConfirmationToken } from "@/lib/confirmation-link";

const id = "01a26ff8-8bf2-7689-a8b3-5e683519e990";
const now = new Date("2026-12-13T12:00:00Z");
const later = new Date("2027-01-20T12:00:00Z");

describe("confirmation codes", () => {
  it("are stable per flight, readable and distinct", () => {
    expect(confirmationCode(id)).toBe(confirmationCode(id));
    expect(confirmationCode(id)).toMatch(/^UVR-[A-HJ-NP-Z2-9]{6}$/);
    expect(confirmationCode(id)).not.toBe(confirmationCode(id.replace(/0$/, "1")));
  });
});

describe("confirmation links", () => {
  it("open their flight until they expire", () => {
    const token = signConfirmationToken(id, later);
    expect(readConfirmationToken(token, now)).toBe(id);
    expect(readConfirmationToken(token, new Date(later.getTime() + 1000))).toBeNull();
  });

  it("can't be tampered with or stretched", () => {
    const token = signConfirmationToken(id, later);
    const [encoded, sig] = token.split(".") as [string, string];
    const other = Buffer.from(`${id.replace(/0$/, "1")}.${(2_000_000_000).toString(36)}`).toString("base64url");
    expect(readConfirmationToken(`${other}.${sig}`, now)).toBeNull();
    expect(readConfirmationToken(`${encoded}.${sig.slice(0, -1)}x`, now)).toBeNull();
    expect(readConfirmationToken("garbage", now)).toBeNull();
    expect(readConfirmationToken("", now)).toBeNull();
  });
});
