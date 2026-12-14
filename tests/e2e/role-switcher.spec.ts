import { expect, test } from "@playwright/test";
import { signIn } from "./support";

test("the demo account switches between roles and comes back", async ({ page }) => {
  await signIn(page, "demo@jet.test");
  const pill = page.getByRole("button", { name: /^Vue :/ });
  await expect(pill).toContainText("Mon compte · Jordan Fortier");

  await pill.click();
  await page.getByRole("menuitemradio", { name: /^Propriétaire/ }).click();
  await expect(page).toHaveURL("/");
  await expect(pill).toContainText("Propriétaire · Jean Tremblay");
  await expect(page.getByText(/^(Bonjour|Bon après-midi|Bonsoir), Jean/)).toBeVisible();

  await pill.click();
  await page.getByRole("menuitemradio", { name: /^Pilote/ }).click();
  await expect(page).toHaveURL("/pilot");
  await expect(pill).toContainText("Pilote · Marc-André Lévesque");

  await pill.click();
  await page.getByRole("menuitemradio", { name: /^Mon compte/ }).click();
  await expect(page).toHaveURL(/\/admin/);
  await expect(pill).toContainText("Mon compte · Jordan Fortier");
});

test("nobody else sees the switcher or can use it", async ({ page }) => {
  await signIn(page, "owner@jet.test");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Vue :/ })).toHaveCount(0);
  const refused = await page.request.post("/api/auth/switcher/assume", { data: { persona: "admin" } });
  expect(refused.status()).toBe(403);
  // Still the owner.
  await page.goto("/admin");
  await expect(page).toHaveURL("/");
});
