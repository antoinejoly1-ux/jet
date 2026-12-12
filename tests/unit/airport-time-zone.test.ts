import { describe, expect, it } from "vitest";
import { airportTimeZoneOf } from "@/lib/airport-time-zone";
import { flightIcs } from "@/lib/ics";

describe("airport time zones", () => {
  it("knows the islands and Europe by name or prefix", () => {
    expect(airportTimeZoneOf("TNCM", 18.04, -63.11)).toBe("America/Lower_Princes");
    expect(airportTimeZoneOf("MYNN", 25.04, -77.47)).toBe("America/Nassau");
    expect(airportTimeZoneOf("LFPB", 48.97, 2.44)).toBe("Europe/Paris");
  });

  it("places Canada and the US by longitude, with Québec on the operator's own zone", () => {
    expect(airportTimeZoneOf("CYHU", 45.52, -73.42)).toBe("America/Montreal");
    expect(airportTimeZoneOf("CYYZ", 43.68, -79.63)).toBe("America/Montreal");
    expect(airportTimeZoneOf("CYHZ", 44.88, -63.51)).toBe("America/Halifax");
    expect(airportTimeZoneOf("CYVR", 49.19, -123.18)).toBe("America/Vancouver");
    expect(airportTimeZoneOf("KPBI", 26.68, -80.1)).toBe("America/New_York");
    expect(airportTimeZoneOf("KASE", 39.22, -106.87)).toBe("America/Denver");
    expect(airportTimeZoneOf("KSDL", 33.62, -111.91)).toBe("America/Phoenix");
  });

  it("falls back to the operator's zone, or the longitude's offset", () => {
    expect(airportTimeZoneOf("ZZZZ")).toBe("America/Montreal");
    expect(airportTimeZoneOf("SBGR", -23.43, -46.47)).toBe("Etc/GMT+3");
  });
});

describe("calendar file", () => {
  const ics = flightIcs({
    uid: "flight-1@univair",
    start: new Date("2026-12-16T12:45:00Z"),
    end: new Date("2026-12-16T13:35:00Z"),
    title: "Flight CYHU → CYQB, C-GJTA",
    location: "Hangar Univair; 5555 Route de l'Aéroport, Longueuil",
    description: "Captain Marc-André Lévesque\nMeet at the FBO, 30 minutes before. ".repeat(3),
    url: "https://example.com/flights/1",
    now: new Date("2026-12-12T00:00:00Z"),
  });

  it("writes the times in UTC and escapes text", () => {
    expect(ics).toContain("DTSTART:20261216T124500Z\r\n");
    expect(ics).toContain("DTEND:20261216T133500Z\r\n");
    expect(ics).toContain("LOCATION:Hangar Univair\\; 5555 Route de l'Aéroport\\, Longueuil");
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("folds long lines at 75 octets", () => {
    const encoder = new TextEncoder();
    for (const line of ics.split("\r\n")) expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    expect(ics).toMatch(/\r\n [^\r]/);
  });
});
