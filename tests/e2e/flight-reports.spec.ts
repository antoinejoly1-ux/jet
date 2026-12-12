/**
 * The flight report: the pilot files it from a phone with a receipt photo,
 * and finance checks it and approves it for the owner who flew.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { signIn } from "./support";
import { FRENCH } from "./french";

test("a pilot files the CJ4's report from a phone, with a receipt photo", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Pilots file from their phone; one run files the seeded flight.");
  await signIn(page, "pilote@jet.test");
  await expect(page).toHaveURL("/pilot");
  await page.getByRole("link", { name: /KPBI → CYHU/ }).click();
  await page.getByLabel("Temps de vol").fill("2 h 50");
  await page.getByLabel("Carburant ajouté (litres)").fill("1150");
  await page.getByRole("button", { name: "Ajouter une dépense" }).click();
  await page.getByLabel("Montant", { exact: true }).fill("2 310,40");
  await page.locator("input[type=file]").setInputFiles({
    name: "recu.webp",
    mimeType: "image/webp",
    buffer: readFileSync("public/images/ramp.webp"),
  });
  await expect(page.getByText("Reçu joint")).toBeVisible();
  await page.getByRole("button", { name: "Envoyer le rapport" }).click();
  await expect(page).toHaveURL("/pilot");
  await expect(page.getByText("Rapport envoyé aux finances.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Rapports envoyés" }).getByText("KPBI → CYHU")).toBeVisible();
  // A pilot has no way into the back office or the owners' side.
  await page.goto("/admin");
  await expect(page).toHaveURL("/pilot");
  await page.goto("/finances");
  await expect(page).toHaveURL("/pilot");
});

test("finance approves Jean's Teterboro report, issues the invoice, and Jean opens it", async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "One run approves and invoices the seeded report.");
  await signIn(page, "admin@jet.test");
  await page.goto("/admin/flight-reports");
  await page.getByRole("link", { name: /C-GJTA · CYHU → KTEB/ }).click();
  await expect(page.getByRole("heading", { name: "CYHU → KTEB" })).toBeVisible();
  // 1 h 45 at $1,400/h ($2,450) plus $500 of expenses at cost; the fuel receipt is covered by the rate.
  await expect(page.getByText(/2\s950,00\s\$/).first()).toBeVisible();
  await expect(page.getByText(/Carburant inclus au tarif horaire/).first()).toBeVisible();
  await expect(page.getByLabel("Facturé à (qui a volé)")).toHaveValue(/.+/);
  // Gestion Aviation JTA is registered: GST and QST on the $2,950, shown before anything is sent.
  await expect(page.getByText(/147,50\s\$/).first()).toBeVisible();
  await expect(page.getByText(/294,26\s\$/).first()).toBeVisible();
  // One step approves the report and sends the invoice, after a confirmation naming the owner.
  await page.getByRole("button", { name: "Approuver et envoyer la facture" }).click();
  await page.getByRole("button", { name: "Oui, approuver et envoyer" }).click();
  await expect(page.getByText("Rapport approuvé. Facture créée et envoyée au propriétaire.")).toBeVisible();
  await expect(page.getByText(/Facture JTA-\d{4}-\d{4} créée/)).toBeVisible();
  await page.getByRole("link", { name: "Voir la facture" }).click();
  await expect(page).toHaveURL(/\/admin\/invoices\/.+/);
  await expect(page.getByRole("heading", { name: /^JTA-\d{4}-\d{4}$/ })).toBeVisible();
  await expect(page.getByText(/3\s391,76\s\$/).first()).toBeVisible();

  const owner = await (await browser.newContext({ storageState: FRENCH })).newPage();
  await signIn(owner, "owner@jet.test");
  await owner.goto("/invoices");
  // The newest invoice, the one just issued, is listed first.
  await owner
    .getByRole("link", { name: /Voir la facture JTA-/ })
    .first()
    .click();
  await expect(owner.getByText("Gestion Aviation JTA inc.").first()).toBeVisible();
  await expect(owner.getByText(/CYHU → KTEB/).first()).toBeVisible();
  const download = owner.waitForEvent("download");
  await owner.getByRole("link", { name: "Télécharger le PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/^JTA-\d{4}-\d{4}\.pdf$/);
});

test("a company's manager lands on Billing and sees only their company's work", async ({ page }) => {
  await signIn(page, "gestion@jet.test");
  await expect(page).toHaveURL("/billing");
  await expect(page.getByRole("heading", { name: "Facturation" })).toBeVisible();
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/\/admin/);
});
