import { FlapRoute, type FlapTone } from "./route-codes";
import { placeName } from "@/lib/airports";

/**
 * A route as people say it, « Saint-Hubert → Québec », with the ICAO codes
 * after it as departure-board tiles. Server only (the airport list
 * stays on the server).
 */
export function RouteLabel({
  from,
  to,
  codes = true,
  tone = "ink",
  muted = false,
}: {
  from: string;
  to: string;
  codes?: boolean;
  /** The codes' tiles: `lime` for a flight in the air. */
  tone?: FlapTone;
  muted?: boolean;
}) {
  return (
    <>
      {placeName(from)} <span className="text-muted">→</span> {placeName(to)}
      {codes ? (
        <>
          {" "}
          {/* On a phone the tiles get a line of their own; wider, they follow the names. */}
          <FlapRoute
            from={from}
            to={to}
            tone={tone}
            muted={muted}
            className="mt-1.5 flex w-fit font-normal md:mt-0 md:ml-1 md:inline-flex"
          />
        </>
      ) : null}
    </>
  );
}

/** The plain-text form, for titles and labels. */
export const routeText = (from: string, to: string) => `${placeName(from)} → ${placeName(to)}`;
