/**
 * The three-letter code travellers know (YHU, YQB, BOS) from an ICAO code. The airport data
 * has no IATA column, but Canadian CY/CZ and US K codes drop their first letter to get it.
 * Elsewhere, and for small fields without an IATA code, the ICAO code stays.
 */
export function travelCode(icao: string): string {
  const code = icao.toUpperCase();
  if (/^C[YZ][A-Z]{2}$/.test(code) || /^K[A-Z]{3}$/.test(code)) return code.slice(1);
  return code;
}
