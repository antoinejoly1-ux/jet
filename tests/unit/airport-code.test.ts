import { describe, expect, it } from "vitest";
import { travelCode } from "@/lib/airport-code";

describe("travelCode", () => {
  it("drops the leading letter of Canadian and US codes", () => {
    expect(travelCode("CYHU")).toBe("YHU");
    expect(travelCode("CYQB")).toBe("YQB");
    expect(travelCode("CZBF")).toBe("ZBF");
    expect(travelCode("KBOS")).toBe("BOS");
  });

  it("keeps the ICAO code where there is no simple IATA code", () => {
    expect(travelCode("CSE4")).toBe("CSE4");
    expect(travelCode("LFPB")).toBe("LFPB");
    expect(travelCode("K2W6")).toBe("K2W6");
  });
});
