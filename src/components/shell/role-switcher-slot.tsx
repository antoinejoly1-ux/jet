import { getViewer } from "@/lib/auth/session";
import { getSwitcherState, PERSONAS } from "@/lib/auth/role-switcher";
import { RoleSwitcher } from "./role-switcher";

/** Renders the role switcher on every screen, for the person allowed to switch only. */
export async function RoleSwitcherSlot() {
  const viewer = await getViewer();
  if (!viewer) return null;
  const state = await getSwitcherState(viewer);
  if (!state) return null;
  return <RoleSwitcher personas={PERSONAS.map(({ key, group }) => ({ key, group }))} {...state} />;
}
