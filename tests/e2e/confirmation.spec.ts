/**
 * The flight confirmation: the owner opens it from one of their flights, sees their hours,
 * and sends the link; whoever opens the link sees the same flight without an account and
 * without the owner's hours.
 */
import { expect, test } from "@playwright/test";
import { signIn } from "./support";

test("an owner sends their confirmation, and the link opens it without an account", async ({ page }) => {
  await signIn(page, "owner@jet.test");
  await page.goto("/flights");
  // The seed's round trip to Québec City, with the terminal and passengers filled in.
  await page
    .getByRole("link", { name: /Saint-Hubert → Québec/ })
    .first()
    .click();
  await page.getByRole("link", { name: "Confirmation" }).click();
  await expect(page).toHaveURL(/\/flights\/[\w-]+\/confirmation$/);

  const sheet = page.getByRole("article", { name: "Confirmation" });
  await expect(page.getByRole("heading", { level: 1, name: "Préparez-vous pour votre vol." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Parlez à l'équipe" })).toBeVisible();
  // The cities under the heading, with the codes travellers know.
  await expect(page.locator("h1 + p")).toContainText(/Saint-Hubert\s*YHU/);
  await expect(page.locator("h1 + p")).toContainText(/Québec\s*YQB/);
  await expect(page.getByRole("link", { name: /Nous écrire/ })).toHaveAttribute("href", "/messages");
  await expect(sheet.getByText(/^UVR-[A-Z0-9]{6}$/).first()).toBeVisible();
  await expect(sheet.getByText("Hangar Univair · Aviation d'affaires")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Vos heures" })).toBeVisible();

  const link = await page.getByRole("textbox", { name: "Lien vers cette confirmation" }).inputValue();
  expect(link).toMatch(/\/c\/[\w-]+\.[\w-]+$/);
  const path = new URL(link).pathname;

  // Signed out, same browser language.
  await page.context().clearCookies({ name: /session/ });
  await page.goto(path);
  await expect(page).toHaveURL(path);
  await expect(page.getByRole("heading", { level: 1, name: "Préparez-vous pour votre vol." })).toBeVisible();
  await expect(page.getByRole("article", { name: "Confirmation" }).getByText("Jean Tremblay")).toBeVisible();
  await expect(page.getByRole("button", { name: /Partager/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Nous écrire/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Vos heures" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ajouter au calendrier" })).toHaveAttribute("href", `${path}/calendar`);
  const ics = await page.request.get(`${path}/calendar`);
  expect(ics.status()).toBe(200);
  expect(await ics.text()).toContain("BEGIN:VEVENT");

  // A forged or broken link opens nothing.
  await page.goto(`${path.slice(0, -2)}xx`);
  await expect(page.getByRole("heading", { name: "Ce lien a expiré" })).toBeVisible();
});
