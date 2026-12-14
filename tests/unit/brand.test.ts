import { describe, expect, it } from "vitest";
import { brandMessages, parseBrand } from "@/lib/brand";

describe("brand", () => {
  it("defaults to Hexstone and only knows its two brands", () => {
    expect(parseBrand(undefined)).toBe("hexstone");
    expect(parseBrand("univair")).toBe("univair");
    expect(parseBrand("other")).toBe("hexstone");
  });

  it("names the operator Hexstone in Hexstone's version, at every depth", () => {
    const messages = { a: "Univair Management", b: { c: "Talk with the Univair team", d: "No brand" } };
    expect(brandMessages(messages, "hexstone")).toEqual({
      a: "Hexstone",
      b: { c: "Talk with the Hexstone team", d: "No brand" },
    });
    expect(brandMessages(messages, "univair")).toBe(messages);
  });
});
