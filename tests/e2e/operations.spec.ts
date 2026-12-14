/**
 * Phase 3 "done when": dispatch schedules and completes flights (hours follow),
 * maintenance moves aircraft in and out of service, and owners see their own
 * flights, their aircraft and when it's free, without co-owners' details.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signIn } from "./support";
import { FRENCH } from "./french";

/** "YYYY-MM-DDTHH:mm", `days` from today in Montréal (as the seed counts days), for datetime-local inputs. */
const local = (days: number, time: string) =>
  `${new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Montreal" })}T${time}`;

async function schedule(page: Page, to: string, departsAt: string) {
  await page.goto("/admin/flights/new");
  await page.getByLabel("Appareil").selectOption({ label: "C-GJTA · Pilatus PC-12 NGX" });
  await page.getByLabel("Facturé à", { exact: true }).selectOption({ label: "Jean Tremblay (25 %)" });
  await page.getByLabel("Départ", { exact: true }).fill("cyul");
  await page.getByLabel("Arrivée", { exact: true }).fill(to);
  await page.getByLabel("Heure de départ").fill(departsAt);
  const save = page.getByRole("button", { name: "Enregistrer", exact: true });
  await save.click();
  // Both projects plan the same slot: a clash with the other run's flight is shown once, then saving again keeps it.
  const saved = page.getByText("Vol enregistré.");
  const clash = page.getByText(/Ce vol chevauche quelque chose/);
  await expect(saved.or(clash)).toBeVisible();
  if (await clash.isVisible()) await save.click();
  await expect(saved).toBeVisible();
}

test("planning over another flight warns, and the dispatcher can still save", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "One run is enough to check the warning.");
  await signIn(page, "dispatch@jet.test");
  await page.goto("/admin/flights/new");
  await page.getByLabel("Appareil").selectOption({ label: "C-GJTA · Pilatus PC-12 NGX" });
  // The seeded trip to Québec leaves at 7:45, four days from now.
  await page.getByLabel("Heure de départ").fill(local(4, "08:00"));
  const warning = page.getByRole("status").filter({ hasText: "C-GJTA a déjà quelque chose de prévu" });
  await expect(warning).toContainText("CYHU → CYQB");
  await expect(warning).toContainText("Vous pouvez quand même enregistrer");
});

test("dispatch completes a flight with its flight time and the owner sees it", async ({ page, browser }, testInfo) => {
  const to = testInfo.project.name === "phone" ? "KSUN" : "KASE";
  await signIn(page, "dispatch@jet.test");
  await schedule(page, to, local(-3, "09:00"));

  await page.goto("/admin/flights?view=past");
  const row = page
    .getByRole("listitem")
    .filter({ hasText: `CYUL → ${to}` })
    .filter({ hasText: "À clôturer" })
    .first();
  await row.getByRole("button", { name: "Terminer" }).click();
  await row.getByLabel("Temps de vol").fill("1:30");
  await row.getByRole("button", { name: "Terminer" }).click();
  const done = page
    .getByRole("listitem")
    .filter({ hasText: `CYUL → ${to}` })
    .filter({ hasText: "Terminé" })
    .first();
  await expect(done).toContainText("1 h 30 de vol");

  // A future flight can't be completed by mistake.
  await schedule(page, to, local(5, "10:00"));
  const future = page
    .getByRole("listitem")
    .filter({ hasText: `CYUL → ${to}` })
    .filter({ hasText: "Prévu" })
    .first();
  await expect(future).toBeVisible();
  await expect(future.getByRole("button", { name: "Terminer" })).toHaveCount(0);

  const owner = await (await browser.newContext({ storageState: FRENCH })).newPage();
  await signIn(owner, "owner@jet.test");
  await owner.goto("/flights");
  const past = owner.getByRole("region", { name: "Passés" });
  await expect(
    past
      .getByRole("listitem")
      .filter({ hasText: `CYUL → ${to}` })
      .first(),
  ).toContainText("1 h 30");
  await expect(owner.getByRole("region", { name: "À venir" })).toContainText(`CYUL → ${to}`);
});

test("a blocked period shows to the owner as booked, and co-owners' flights by name", async ({
  page,
  browser,
}, testInfo) => {
  const day = testInfo.project.name === "phone" ? 40 : 41;
  const start = local(day, "08:00");
  const month = start.slice(0, 7);
  await signIn(page, "admin@jet.test");
  await page.goto("/admin/aircraft");
  await page
    .getByRole("link", { name: /C-GJTA/ })
    .first()
    .click();
  await page.getByLabel("Du", { exact: true }).fill(start);
  await page.getByLabel("Au", { exact: true }).fill(local(day, "18:00"));
  await page.getByLabel("Affiché comme").selectOption("booked");
  await page.getByRole("button", { name: "Bloquer" }).click();
  await expect(page.getByText("Période bloquée.")).toBeVisible();

  const owner = await (await browser.newContext({ storageState: FRENCH })).newPage();
  await signIn(owner, "owner@jet.test");
  await owner.goto(`/availability?month=${month}`);
  await expect(owner.getByRole("heading", { name: "Calendrier" })).toBeVisible();
  const taken = owner.getByRole("region", { name: /^(Périodes occupées|À venir)$/ });
  await expect(taken).toContainText("Réservé");
  // Co-owners know each other: their flights on C-GJTA show as booked with their name.
  // The seed's first co-owner flight is six days out, so it's in this month or the next.
  const now = new Date();
  let seen = "";
  for (const d of [now, new Date(now.getFullYear(), now.getMonth() + 1, 1)]) {
    await owner.goto(`/availability?month=${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    seen += await owner.getByRole("region", { name: /^(Périodes occupées|À venir)$/ }).innerText();
  }
  expect(seen).toContain("Réservé · Marie Gagnon");

  await owner.goto("/aircraft");
  await expect(owner.getByRole("heading", { name: "C-GJTA" })).toBeVisible();
  // Owners see when the aircraft is in maintenance, not what the work is.
  await expect(owner.getByText(/^Maintenance du /).first()).toBeVisible();
  await expect(owner.locator("main")).not.toContainText("Inspection de 600 heures");
});

test("starting and finishing maintenance takes the aircraft out of service and back", async ({ page }, testInfo) => {
  const title = `Inspection e2e ${testInfo.project.name} ${Date.now()}`;
  await signIn(page, "dispatch@jet.test");
  await page.goto("/admin/maintenance/new");
  await page.getByLabel("Appareil").selectOption({ label: "C-GJTC · Cessna Citation CJ4" });
  await page.getByLabel("Travaux").fill(title);
  await page.getByLabel("Début").fill(local(1, "08:00"));
  await page.getByLabel("Fin", { exact: true }).fill(local(2, "17:00"));
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Maintenance enregistrée.")).toBeVisible();

  // The board: a card is dragged to start the work, and the server has the move once the page reloads.
  const card = () => page.getByRole("listitem").filter({ hasText: title });
  await dragTo(page, card().getByText(title), page.getByRole("region", { name: /^En cours/ }));
  await expect(page.getByRole("region", { name: /^En cours/ })).toContainText(title);
  await saved(page, () =>
    expect(page.getByRole("region", { name: /^En cours/ })).toContainText(title, { timeout: 2000 }),
  );
  await page.goto("/admin/aircraft");
  await expect(page.getByRole("listitem").filter({ hasText: "C-GJTC" })).toContainText("En maintenance");

  // « ⋯ » opens a small menu over the card; « Marquer comme terminé » sends the work to review.
  await page.goto("/admin/maintenance");
  await card().getByRole("button", { name: "Autres actions" }).click();
  await card().getByRole("button", { name: "Marquer comme terminé" }).click();
  await expect(page.getByRole("region", { name: /^En vérification/ })).toContainText(title);
  await saved(page, () =>
    expect(page.getByRole("region", { name: /^En vérification/ })).toContainText(title, { timeout: 2000 }),
  );
  // Someone else approves: whoever sent the job to review can't sign it off.
  await expect(card().getByRole("button", { name: "Approuver" })).toHaveCount(0);
  await page.context().clearCookies({ name: /session_token|session_data/ });
  await signIn(page, "admin@jet.test");
  await page.goto("/admin/maintenance");
  // Approving opens the job: the aircraft, the work, who sent it; then it asks once, since it closes the job.
  await card().getByRole("button", { name: "Approuver" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("C-GJTC");
  await expect(sheet).toContainText("Danielle Morin");
  await sheet.getByRole("button", { name: "Approuver et fermer" }).click();
  await expect(page.getByRole("region", { name: /^Terminée/ })).toContainText(title);
  // Clicking the finished card opens it, with who signed it off.
  await saved(page, () =>
    expect(page.getByRole("region", { name: /^Terminée/ })).toContainText(title, { timeout: 2000 }),
  );
  await page
    .getByRole("region", { name: /^Terminée/ })
    .getByRole("button", { name: new RegExp(`^Ouvrir\\W+${title}\\W*$`) })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Alexandre Bouchard");
  await page.getByRole("dialog").getByRole("button", { name: "Fermer" }).click();
  await page.goto("/admin/aircraft");
  await expect(page.getByRole("listitem").filter({ hasText: "C-GJTC" })).toContainText("Disponible");
});

/** Reloads until `check` passes: a move is shown at once, and saved a moment later. */
async function saved(page: Page, check: () => Promise<void>) {
  await expect(async () => {
    await page.reload();
    await check();
  }).toPass({ timeout: 15_000 });
}

/** Presses on `from`, moves in small steps to `to` (a point inside it) and lets go, as a mouse would. */
async function dragTo(page: Page, from: Locator, to: Locator) {
  await from.scrollIntoViewIfNeeded();
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  const width = page.viewportSize()?.width ?? 1440;
  if (!a || !b) throw new Error("drag: element not visible");
  // On a phone the next column is only partly on screen: aim at its visible part.
  const x = Math.min(b.x + b.width / 2, width - 60);
  // Columns are as tall as the longest one: stay level with the card so the point is on screen.
  const y = Math.min(Math.max(a.y + 20, b.y + 20), b.y + b.height - 20);
  await page.mouse.move(a.x + a.width / 2, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + 24, { steps: 3 });
  await page.mouse.move(x, y, { steps: 15 });
  await page.mouse.up();
}

test("dragging a card from Prévue to En cours starts the job", async ({ page }, testInfo) => {
  const title = `Glisser e2e ${testInfo.project.name} ${Date.now()}`;
  await signIn(page, "dispatch@jet.test");
  await page.goto("/admin/maintenance/new");
  await page.getByLabel("Appareil").selectOption({ label: "C-GUVR · Beechcraft King Air 350i" });
  await page.getByLabel("Travaux").fill(title);
  await page.getByLabel("Début").fill(local(20, "08:00"));
  await page.getByLabel("Fin", { exact: true }).fill(local(21, "17:00"));
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Maintenance enregistrée.")).toBeVisible();

  const planned = page.getByRole("region", { name: /^Prévue/ });
  const inProgress = page.getByRole("region", { name: /^En cours/ });
  const card = planned.getByRole("listitem").filter({ hasText: title });
  await expect(card).toBeVisible();

  await dragTo(page, card.getByText(title), inProgress);
  await expect(inProgress).toContainText(title);
  await expect(planned).not.toContainText(title);

  if (testInfo.project.name === "desktop") {
    // Started work can't go back to Prévue: refused, with the reason, and the card stays put.
    await dragTo(page, inProgress.getByRole("listitem").filter({ hasText: title }).getByText(title), planned);
    await expect(page.getByRole("alert").filter({ hasText: "ne peuvent pas revenir" })).toBeVisible();
    await expect(inProgress).toContainText(title);
  }
  // It sticks: the server moved it, not only the screen.
  await page.reload();
  await expect(page.getByRole("region", { name: /^En cours/ })).toContainText(title);

  // Leave the aircraft as it was for the other tests.
  await page
    .getByRole("region", { name: /^En cours/ })
    .getByRole("listitem")
    .filter({ hasText: title })
    .getByRole("button", { name: "Autres actions" })
    .click();
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Annuler les travaux" }).click();
  await page.getByRole("button", { name: "Annuler les travaux" }).last().click();
  await expect(page.getByRole("region", { name: /^En cours/ })).not.toContainText(title);
});

test("planning from the board's sheet; finished work goes to review, never straight to Done, and Undo puts it back", async ({
  page,
}, testInfo) => {
  const title = `Déjà fait e2e ${testInfo.project.name} ${Date.now()}`;
  await signIn(page, "dispatch@jet.test");
  await page.goto("/admin/maintenance");
  // « Planifier » opens the form over the board rather than another page.
  await page.getByRole("link", { name: "Planifier", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Planifier une maintenance" });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/maintenance$/);
  await sheet.getByLabel("Appareil").selectOption({ label: "C-GUVR · Beechcraft King Air 350i" });
  await sheet.getByLabel("Travaux").fill(title);
  await sheet.getByLabel("Début").fill(local(25, "08:00"));
  await sheet.getByLabel("Fin", { exact: true }).fill(local(26, "17:00"));
  await sheet.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("Maintenance enregistrée.")).toBeVisible();

  const planned = page.getByRole("region", { name: /^Prévue/ });
  const review = page.getByRole("region", { name: /^En vérification/ });
  const done = page.getByRole("region", { name: /^Terminée/ });
  const card = () => planned.getByRole("listitem").filter({ hasText: title });
  await expect(planned).toContainText(title);
  if (testInfo.project.name === "desktop") {
    // On a phone, Terminée is three columns away, off screen: the drags themselves are checked on desktop.
    // Done needs a second person: dropped there, the card stays put and the board says where approval happens.
    await dragTo(page, card().getByText(title), done);
    await expect(page.getByRole("alert").filter({ hasText: "Envoyez d’abord le travail" })).toBeVisible();
    await expect(planned).toContainText(title);
    await expect(done).not.toContainText(title);

    // Work already finished goes straight to review instead, and « Annuler » takes it back for a few seconds.
    await dragTo(page, card().getByText(title), review);
    await expect(review).toContainText(title);
    await page.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect(planned).toContainText(title);
    // The undo saves in the background: reload until the server has it.
    await saved(page, () =>
      expect(page.getByRole("region", { name: /^Prévue/ })).toContainText(title, { timeout: 2_000 }),
    );
  }
  // Leave the aircraft as it was for the other tests.
  await card().getByRole("button", { name: "Autres actions" }).click();
  await card().getByRole("button", { name: "Annuler les travaux" }).click();
  await page.getByRole("button", { name: "Annuler les travaux" }).last().click();
  await expect(planned).not.toContainText(title);
});

test("deleting a job from its « ⋯ » menu", async ({ page }, testInfo) => {
  const title = `À supprimer e2e ${testInfo.project.name} ${Date.now()}`;
  await signIn(page, "dispatch@jet.test");
  await page.goto("/admin/maintenance/new");
  await page.getByLabel("Appareil").selectOption({ label: "C-GUVR · Beechcraft King Air 350i" });
  await page.getByLabel("Travaux").fill(title);
  await page.getByLabel("Échéance").fill(local(40, "08:00").slice(0, 10));
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Maintenance enregistrée.")).toBeVisible();

  const card = page.getByRole("listitem").filter({ hasText: title });
  await card.getByRole("button", { name: "Autres actions" }).click();
  await card.getByRole("button", { name: "Supprimer", exact: true }).click();
  await card.getByRole("group", { name: "Supprimer ces travaux?" }).getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Maintenance supprimée.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
  await page.reload();
  await expect(page.locator("main")).not.toContainText(title);
});
