import { cookies } from "next/headers";
import { getViewer } from "@/lib/auth/session";
import { getSwitcherState, PERSONAS } from "@/lib/auth/role-switcher";
import { ACCENT_COOKIE, ACCENTS, parseAccent } from "@/lib/theme";
import { RoleSwitcher } from "./role-switcher";

/** Renders the role switcher on every screen, for the person allowed to switch only. */
export async function RoleSwitcherSlot() {
  const viewer = await getViewer();
  if (!viewer) return null;
  const state = await getSwitcherState(viewer);
  if (!state) return null;
  const accent = parseAccent((await cookies()).get(ACCENT_COOKIE)?.value);
  return (
    <RoleSwitcher
      personas={PERSONAS.map(({ key, group }) => ({ key, group }))}
      accents={[...ACCENTS]}
      accent={accent}
      {...state}
    />
  );
}
