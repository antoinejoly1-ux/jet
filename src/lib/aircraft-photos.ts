import type { StaticImageData } from "next/image";
import challenger from "../../public/images/aircraft/challenger.webp";
import cj4 from "../../public/images/aircraft/cj4.webp";
import global from "../../public/images/aircraft/global.webp";
import kingAir from "../../public/images/aircraft/king-air.webp";
import learjet from "../../public/images/aircraft/learjet.webp";
import pc12 from "../../public/images/aircraft/pc12.webp";

/**
 * A photograph of the model, on the ground, for an aircraft the team hasn't given its own photo yet
 * (see public/images/aircraft/README.md for the sources). The PC-12 is the house default.
 */
export function aircraftPhoto(model: string): StaticImageData {
  const m = model.toLowerCase();
  if (m.includes("challenger")) return challenger;
  if (m.includes("global")) return global;
  if (m.includes("king air")) return kingAir;
  if (m.includes("learjet")) return learjet;
  if (m.includes("citation") || m.includes("cj4")) return cj4;
  return pc12;
}
