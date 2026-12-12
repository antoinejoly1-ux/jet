/**
 * "Demander un vol": an owner asks from Home, dispatch plans it from the
 * Requests queue on Flights with everything filled in, and the owner sees it
 * confirmed.
 */
import { expect, test } from "@playwright/test";
import { signIn } from "./support";
import { FRENCH } from "./french";

test("an owner requests a flight and dispatch plans it from the Requests queue", async ({
  page,
  browser,
}, testInfo) => {
  // Each project gets its own date and destination so runs never collide.
  const days = testInfo.project.name === "phone" ? 40 : 30;
  const d = new Date(Date.now() + days * 86_400_000);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const [search, code] = testInfo.project.name === "phone" ? ["Boston", "KBOS"] : ["Teterboro", "KTEB"];

  const owner = await (await browser.newContext({ storageState: FRENCH })).newPage();
  await signIn(owner, "owner@jet.test");
  await owner.getByRole("button", { name: "Demander un vol" }).first().click();
  const sheet = owner.getByRole("dialog", { name: "Demander un vol" });
  await expect(sheet.getByText(/Saint-Hubert/)).toBeVisible();
  await sheet.getByRole("combobox", { name: "Destination" }).fill(search);
  await sheet.getByRole("option", { name: new RegExp(code) }).click();
  await sheet.getByLabel("Date", { exact: true }).fill(date);
  await sheet.getByLabel("Heure souhaitée").fill("09:15");
  await sheet.getByRole("button", { name: "Un passager de plus" }).click();
  await sheet.getByRole("textbox", { name: "Précisions (facultatif)" }).fill("Deux valises par personne");
  // The aircraft's calendar answers under the date (free, or booked with a warning).
  await expect(sheet.getByText(/ce jour-là|Réservé/)).toBeVisible();
  await sheet.getByRole("button", { name: "Envoyer la demande" }).click();
  // The sheet closes and a confirmation says what happens next.
  await expect(owner.getByRole("status").filter({ hasText: "Demande envoyée" })).toBeVisible();
  await expect(sheet).toBeHidden();
  // Heard, not yet confirmed: visible on Flights with its status.
  await owner.goto("/flights");
  const mine = owner.locator("#requests li").filter({ hasText: `CYHU → ${code}` });
  await expect(mine.first()).toBeVisible();
  await expect(mine.first().getByText("Demandé", { exact: true }).filter({ visible: true })).toBeVisible();

  await signIn(page, "dispatch@jet.test");
  await page.goto("/admin/flights");
  const queued = page
    .locator("#requests li")
    .filter({ hasText: `CYHU → ${code}` })
    .filter({ hasText: "Jean Tremblay" });
  await queued.first().getByRole("link", { name: "Planifier" }).click();
  await expect(page).toHaveURL(/\/admin\/flights\/new\?request=/);
  await expect(page.getByText("Deux valises par personne")).toBeVisible();
  await expect(page.getByLabel("Départ", { exact: true })).toHaveValue("CYHU");
  await expect(page.getByLabel("Arrivée", { exact: true })).toHaveValue(code);
  await page.getByLabel("Heure d'arrivée (facultatif)").fill(`${date}T11:00`);
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/flights\?/);

  await owner.goto("/flights");
  const upcoming = owner.getByRole("region", { name: "À venir" });
  await expect(upcoming.getByText(`CYHU → ${code}`).first()).toBeVisible();
  await owner.goto("/notifications");
  await expect(owner.getByText(new RegExp(`Vol confirmé\\s:\\sCYHU → ${code}`)).first()).toBeVisible();
});
