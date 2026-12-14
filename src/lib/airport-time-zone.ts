/**
 * The time zone an airport keeps, from its ICAO code and position. The
 * airport list carries no zones, so this knows the places Univair flies
 * (Canada, the United States, the Caribbean, Mexico) by name and region and
 * falls back to the zone the longitude suggests. Pure, so it can be tested
 * without the airport data.
 */
import { OPERATOR_TIME_ZONE } from "./time";

/** Airports whose zone the region rules below would get wrong, or that are flown often enough to pin. */
const KNOWN: Record<string, string> = {
  CYGR: "America/Halifax", // Îles-de-la-Madeleine keep Atlantic time.
  CYBX: "America/Blanc-Sablon",
  CYQX: "America/St_Johns",
  CYYT: "America/St_Johns",
  CYDF: "America/St_Johns",
  CYYR: "America/Goose_Bay",
  CYXS: "America/Vancouver",
  CYXX: "America/Vancouver",
  CYXC: "America/Edmonton", // Cranbrook, in British Columbia, keeps mountain time.
  CYQT: "America/Toronto", // Thunder Bay.
  CYQK: "America/Winnipeg", // Kenora.
  CYXL: "America/Winnipeg", // Sioux Lookout.
  CYPA: "America/Regina",
  CYXE: "America/Regina",
  CYQR: "America/Regina",
  CYLL: "America/Edmonton", // Lloydminster.
  KPHX: "America/Phoenix",
  KSDL: "America/Phoenix",
  KTUS: "America/Phoenix",
  KELP: "America/Denver",
  KMKE: "America/Chicago",
  KORD: "America/Chicago",
  KMDW: "America/Chicago",
  KBNA: "America/Chicago",
  KMSY: "America/Chicago",
  KIND: "America/Indiana/Indianapolis",
  KDTW: "America/Detroit",
  KSDF: "America/Kentucky/Louisville",
  KATL: "America/New_York",
  KPNS: "America/Chicago",
  KECP: "America/Chicago",
  TNCM: "America/Lower_Princes",
  TFFJ: "America/St_Barthelemy",
  TFFR: "America/Guadeloupe",
  TFFF: "America/Martinique",
  TJSJ: "America/Puerto_Rico",
  TIST: "America/St_Thomas",
  TBPB: "America/Barbados",
  TAPA: "America/Antigua",
  TQPF: "America/Anguilla",
  TUPJ: "America/Tortola",
  TNCA: "America/Aruba",
  TNCC: "America/Curacao",
  MWCR: "America/Cayman",
  MKJS: "America/Jamaica",
  MKJP: "America/Jamaica",
  MDPC: "America/Santo_Domingo",
  MDSD: "America/Santo_Domingo",
  MUHA: "America/Havana",
  MBPV: "America/Grand_Turk",
  MMUN: "America/Cancun",
  MMMX: "America/Mexico_City",
  MMPR: "America/Mexico_City",
  MMSD: "America/Mazatlan",
  PHNL: "Pacific/Honolulu",
  PANC: "America/Anchorage",
};

/** Zones by ICAO prefix, for countries that keep one. */
const BY_PREFIX: [prefix: string, zone: string][] = [
  ["MY", "America/Nassau"],
  ["MK", "America/Jamaica"],
  ["MW", "America/Cayman"],
  ["MD", "America/Santo_Domingo"],
  ["MU", "America/Havana"],
  ["MB", "America/Grand_Turk"],
  ["TJ", "America/Puerto_Rico"],
  ["TI", "America/St_Thomas"],
  ["TB", "America/Barbados"],
  ["TN", "America/Curacao"],
  ["TF", "America/Martinique"],
  ["PH", "Pacific/Honolulu"],
  ["PA", "America/Anchorage"],
  ["LF", "Europe/Paris"],
  ["EG", "Europe/London"],
  ["EI", "Europe/Dublin"],
  ["LE", "Europe/Madrid"],
  ["LI", "Europe/Rome"],
  ["LS", "Europe/Zurich"],
  ["ED", "Europe/Berlin"],
  ["EH", "Europe/Amsterdam"],
  ["EB", "Europe/Brussels"],
  ["LP", "Europe/Lisbon"],
];

function canada(lat: number, lon: number): string {
  if (lon > -59.5 && lat > 46.5) return "America/St_Johns";
  // The Maritimes (south of the Gaspé peninsula) keep Atlantic time.
  if (lon > -67.5 && lat < 48.1) return "America/Halifax";
  if (lon > -90) return OPERATOR_TIME_ZONE;
  if (lon > -102) return "America/Winnipeg";
  if (lon > -110) return "America/Regina";
  if (lon > -120) return "America/Edmonton";
  return "America/Vancouver";
}

function unitedStates(lat: number, lon: number): string {
  if (lon > -85.5) return "America/New_York";
  if (lon > -101.5) return "America/Chicago";
  if (lon > -114.5) return lat < 37 && lon < -109 ? "America/Phoenix" : "America/Denver";
  return "America/Los_Angeles";
}

/** The IANA zone of an airport; the operator's own zone when nothing better is known. */
export function airportTimeZoneOf(icao: string, lat?: number | null, lon?: number | null): string {
  const code = icao.trim().toUpperCase();
  if (KNOWN[code]) return KNOWN[code];
  const prefixed = BY_PREFIX.find(([p]) => code.startsWith(p));
  if (prefixed) return prefixed[1];
  if (lat == null || lon == null) return OPERATOR_TIME_ZONE;
  if (code.startsWith("C")) return canada(lat, lon);
  if (code.startsWith("K")) return unitedStates(lat, lon);
  if (code.startsWith("MM")) return lon < -106 ? "America/Mazatlan" : "America/Mexico_City";
  // Elsewhere, the zone the longitude suggests: right within the hour, without a name.
  const hours = Math.round(lon / 15);
  return hours === 0 ? "UTC" : `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}`;
}
