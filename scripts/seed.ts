/**
 * Demo data for local work and demos: 5 aircraft, 13 owners, a year of flights,
 * budgets, transactions and invoices, conversations with the team, and logins with
 * profile photos for most owners and the whole team (password: demo-password-2026).
 *
 *   pnpm db:seed           wipes the domain tables and reseeds
 *
 * Refuses to run against production (NODE_ENV or VERCEL_ENV). On a Vercel preview
 * with SEED_ON_BUILD=true, every build reseeds the demo database.
 */
import { createOTP } from "@better-auth/utils/otp";
import { hashPassword, symmetricEncrypt } from "better-auth/crypto";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import { and, asc, desc, eq, gt, gte, isNull, lt, ne, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import * as s from "../src/lib/db/schema";
import { zonedDay, zonedLocalToUtc } from "../src/lib/time";

config({ path: ".env.local" });
config();

// Vercel builds previews with NODE_ENV=production too: a preview may be seeded, production never.
const vercelEnv = process.env.VERCEL_ENV;
if (vercelEnv === "production" || (process.env.NODE_ENV === "production" && vercelEnv !== "preview"))
  throw new Error("Refusing to seed a production database.");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const db = drizzle(pool, { schema: s, casing: "snake_case" });

/** A small, valid one-page PDF with a few lines of text, standing in for real invoices. */
function demoPdf(lines: string[]): Buffer {
  const text = lines
    .map((l, i) => `BT /F1 ${i === 0 ? 18 : 11} Tf 56 ${770 - i * 22} Td (${l.replace(/[()\\]/g, "")}) Tj ET`)
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

const storageDir = path.resolve(process.env.LOCAL_STORAGE_DIR ?? "tmp/storage");

async function storeDemoFile(name: string, bytes: Buffer, folder: "invoices" | "receipts" = "invoices") {
  const key = `${folder}/${uuidv7()}.pdf`;
  // Staging keeps files in the database (no lasting disk on Vercel); elsewhere, the local folder.
  if (process.env.STORAGE_DRIVER === "database")
    await db.insert(s.storedFiles).values({ key, contentType: "application/pdf", bytes });
  else {
    await mkdir(path.join(storageDir, folder), { recursive: true });
    await writeFile(path.join(storageDir, key), bytes);
  }
  const [file] = await db
    .insert(s.files)
    .values({
      storageKey: key,
      contentType: "application/pdf",
      sizeBytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      originalName: name,
    })
    .returning();
  return file!.id;
}

const DEMO_PASSWORD = "demo-password-2026";
/** Shared 2FA secret for the demo staff logins (also in tests/e2e/support.ts). Never use outside demos. */
const DEMO_TOTP_SECRET = "JetDemoTotpSecretForLocalUse2026";
const DEMO_BACKUP_CODES = ["demo1-aaaaa", "demo2-bbbbb", "demo3-ccccc", "demo4-ddddd", "demo5-eeeee"];
const year = new Date().getFullYear();

// Deterministic pseudo-random numbers, so every seed produces the same fleet.
let state = 42;
const rand = () => (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Gives a demo person a profile photo from public/images/people (see its README for the sources),
 * stored and served exactly like one they uploaded: a file under avatars/, read by the avatar route.
 */
async function setDemoPhoto(userId: string, photo: string) {
  const file = await storeDemoImage("avatars", `public/images/people/${photo}.webp`, userId);
  // The same URL services/profile.ts sets on upload: the file id busts caches when the photo changes.
  await db
    .update(s.user)
    .set({ avatarFileId: file.id, image: `/avatars/${userId}?v=${file.id}` })
    .where(eq(s.user.id, userId));
}

/** Stores a demo image exactly like an upload: the bytes under `dir`/, and a row in `files`. */
async function storeDemoImage(dir: "avatars" | "photos", source: string, uploadedByUserId: string | null) {
  const bytes = await readFile(path.resolve(source));
  const key = `${dir}/${uuidv7()}.webp`;
  if (process.env.STORAGE_DRIVER === "database")
    await db.insert(s.storedFiles).values({ key, contentType: "image/webp", bytes });
  else {
    await mkdir(path.join(storageDir, dir), { recursive: true });
    await writeFile(path.join(storageDir, key), bytes);
  }
  const [file] = await db
    .insert(s.files)
    .values({
      storageKey: key,
      contentType: "image/webp",
      sizeBytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      originalName: path.basename(source),
      uploadedByUserId,
    })
    .returning();
  return file!;
}

async function createLogin(
  email: string,
  name: string,
  staffRole: s.StaffRole | null,
  withTwoFactor = false,
  { onboarded = true, photo, locale }: { onboarded?: boolean; photo?: string; locale?: "fr" | "en" } = {},
) {
  const [u] = await db
    .insert(s.user)
    .values({
      name,
      email,
      emailVerified: true,
      staffRole,
      twoFactorEnabled: withTwoFactor,
      onboardedAt: onboarded ? new Date() : null,
      ...(locale ? { locale } : {}),
    })
    .returning();
  await db.insert(s.account).values({
    userId: u.id,
    accountId: u.id,
    providerId: "credential",
    password: await hashPassword(DEMO_PASSWORD),
  });
  if (withTwoFactor) {
    // Stored exactly as Better Auth stores it: encrypted with BETTER_AUTH_SECRET.
    const key = process.env.BETTER_AUTH_SECRET!;
    await db.insert(s.twoFactor).values({
      userId: u.id,
      secret: await symmetricEncrypt({ key, data: DEMO_TOTP_SECRET }),
      backupCodes: await symmetricEncrypt({ key, data: JSON.stringify(DEMO_BACKUP_CODES) }),
      verified: true,
    });
  }
  if (photo) await setDemoPhoto(u.id, photo);
  return u;
}

async function main() {
  console.log("Clearing tables…");
  const { rows } = await pool.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
  );
  await pool.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  for (const folder of ["invoices", "receipts", "avatars"])
    await rm(path.join(storageDir, folder), { recursive: true, force: true });

  const categories = await db
    .insert(s.budgetCategories)
    .values([
      { nameFr: "Carburant", nameEn: "Fuel", accountingAccountCode: "5100", sortOrder: 1 },
      { nameFr: "Équipage", nameEn: "Crew", accountingAccountCode: "5200", sortOrder: 2 },
      { nameFr: "Maintenance", nameEn: "Maintenance", accountingAccountCode: "5300", sortOrder: 3 },
      { nameFr: "Hangar", nameEn: "Hangar", accountingAccountCode: "5400", sortOrder: 4 },
      { nameFr: "Assurance", nameEn: "Insurance", accountingAccountCode: "5500", sortOrder: 5 },
      { nameFr: "Frais d'aéroport", nameEn: "Airport fees", accountingAccountCode: "5600", sortOrder: 6 },
    ])
    .returning();
  const cat = Object.fromEntries(categories.map((c) => [c.nameEn, c.id]));

  // Each aircraft belongs to a holding company whose shareholders are its owners.
  const companies = await db
    .insert(s.holdingCompanies)
    .values([
      {
        legalName: "Gestion Aviation JTA inc.",
        registrationNumber: "1171234567",
        email: "jta@example.com",
        // Registered for GST and QST: its invoices carry both taxes.
        address: "3300, chemin de l'Aéroport\nLongueuil (Québec) J3Y 8Y9",
        gstNumber: "741852963 RT0001",
        qstNumber: "1234567890 TQ0001",
        invoicePrefix: "JTA",
        paymentTermsDays: 30,
        paymentInstructions:
          "Virement Interac à comptes@jta.example.com, ou chèque à l'ordre de Gestion Aviation JTA inc.",
        paymentInstructionsEn:
          "Interac e-Transfer to comptes@jta.example.com, or a cheque payable to Gestion Aviation JTA inc.",
      },
      { legalName: "Altitude PC-12 S.E.C.", registrationNumber: "3372345678" },
      { legalName: "Citation Québec S.E.C.", registrationNumber: "3373456789" },
      { legalName: "King Air Laurentien inc.", registrationNumber: "1174567890" },
      { legalName: "Saint-Laurent Jet Partners inc.", registrationNumber: "1175678901" },
    ])
    .returning();

  const fleet = await db
    .insert(s.aircraft)
    .values([
      {
        holdingCompanyId: companies[0]!.id,
        registration: "C-GJTA",
        model: "Pilatus PC-12 NGX",
        serialNumber: "2112",
        homeBase: "CYHU",
        status: "available",
        icaoHex: "c05a1b",
      },
      {
        holdingCompanyId: companies[1]!.id,
        registration: "C-FJTB",
        model: "Pilatus PC-12 NGX",
        serialNumber: "2087",
        homeBase: "CYHU",
        status: "maintenance",
        icaoHex: "c03b7e",
      },
      {
        holdingCompanyId: companies[2]!.id,
        registration: "C-GJTC",
        model: "Cessna Citation CJ4",
        serialNumber: "525C-0388",
        homeBase: "CYQB",
        status: "available",
        icaoHex: "c06d22",
      },
      {
        holdingCompanyId: companies[3]!.id,
        registration: "C-GUVR",
        model: "Beechcraft King Air 350i",
        serialNumber: "FL-1187",
        homeBase: "CYHU",
        status: "available",
        icaoHex: "c07b44",
      },
      {
        holdingCompanyId: companies[4]!.id,
        registration: "C-FUNV",
        model: "Bombardier Challenger 350",
        serialNumber: "20812",
        homeBase: "CYUL",
        status: "available",
        icaoHex: "c02e91",
      },
    ])
    .returning();

  // Each aircraft has its own photo, as the team would upload it: two PC-12s never share one.
  const fleetPhotos: Record<string, string> = {
    "C-GJTA": "pc12",
    "C-FJTB": "pc12-white",
    "C-GJTC": "cj4",
    "C-GUVR": "king-air",
    "C-FUNV": "challenger",
  };
  for (const plane of fleet) {
    const photo = fleetPhotos[plane.registration];
    if (!photo) continue;
    const file = await storeDemoImage("photos", `public/images/aircraft/${photo}.webp`, null);
    await db.update(s.aircraft).set({ photoFileId: file.id }).where(eq(s.aircraft.id, plane.id));
  }

  const ownerRows = await db
    .insert(s.owners)
    .values([
      { legalName: "Jean Tremblay", type: "person", email: "jean.tremblay@example.com" },
      { legalName: "Marie Gagnon", type: "person", email: "marie.gagnon@example.com" },
      { legalName: "Groupe Laurentides inc.", type: "company", email: "finances@laurentides.example.com" },
      { legalName: "Sophie Roy", type: "person", email: "sophie.roy@example.com", locale: "en" },
      { legalName: "Côté Holdings", type: "company", email: "admin@coteholdings.example.com" },
      { legalName: "Luc Bergeron", type: "person", email: "luc.bergeron@example.com" },
      { legalName: "Nadia Pelletier", type: "person", email: "nadia.pelletier@example.com" },
      { legalName: "Atlantique Capital", type: "company", email: "ops@atlantique.example.com", locale: "en" },
      { legalName: "Hélène Fortin", type: "person", email: "helene.fortin@example.com" },
      { legalName: "Philippe Lavoie", type: "person", email: "philippe.lavoie@example.com" },
      { legalName: "Groupe Boréal inc.", type: "company", email: "direction@boreal.example.com" },
      { legalName: "Isabelle Martel", type: "person", email: "isabelle.martel@example.com" },
      { legalName: "Mathieu Gendron", type: "person", email: "mathieu.gendron@example.com", locale: "en" },
    ])
    .returning();

  // Thirteen owners across the five aircraft: quarters on C-GJTA, halves on the other PC-12 and
  // the CJ4, thirds on the King Air, 60/40 on the Challenger.
  const plan: [number, number, number][] = [
    [0, 0, 2500],
    [1, 0, 2500],
    [2, 0, 2500],
    [3, 0, 2500],
    [4, 1, 5000],
    [5, 1, 5000],
    [6, 2, 5000],
    [7, 2, 5000],
    [8, 3, 3400],
    [9, 3, 3300],
    [10, 3, 3300],
    [11, 4, 6000],
    [12, 4, 4000],
  ];
  const shareRows = await db
    .insert(s.shares)
    .values(
      plan.map(([o, a, bp]) => ({
        ownerId: ownerRows[o]!.id,
        aircraftId: fleet[a]!.id,
        percentageBp: bp,
        annualHoursMinutes: (bp / 10000) * 200 * 60,
        startsOn: `${year - 1}-01-01`,
      })),
    )
    .returning();

  console.log("Flights, hours, money…");
  // What an hour costs, on Charles's numbers: about $1,400 on a PC-12, $750 of it fuel, the rest
  // set aside per component for the big jobs (an overhaul, a propeller) and the pilot.
  const pc12 = { fuel: 75_000, engine: 23_000, propeller: 8_500, airframe: 12_000, avionics: 3_500, pilot: 18_000 };
  const scale = [1, 1, 1.9, 1.3, 3]; // PC-12, PC-12, CJ4, King Air, Challenger
  await db.insert(s.aircraftRates).values(
    fleet.map((plane, i) => {
      const c = (cents: number) => Math.round((cents * scale[i]!) / 100) * 100;
      return {
        aircraftId: plane.id,
        effectiveFrom: `${year - 1}-01-01`,
        fuelCentsPerHour: c(pc12.fuel),
        engineReserveCentsPerHour: c(pc12.engine),
        propellerReserveCentsPerHour: c(pc12.propeller),
        airframeReserveCentsPerHour: c(pc12.airframe),
        avionicsReserveCentsPerHour: c(pc12.avionics),
        pilotCentsPerHour: c(pc12.pilot),
      };
    }),
  );
  // C-GJTA's company issues its invoices from the portal: its past flights are billed the same way
  // (approved report → invoice at the rate → the owner's ledger, labelled in the owner's language),
  // so one invoice per flight is the only source of that flight's costs. The other aircraft keep
  // invoices uploaded as PDFs, each with its own cost lines.
  const jta = companies[0]!;
  // One issued JTA invoice gets a part payment, so every invoice state is on show.
  let partialSeeded = false;
  const ratePerHour = { ...pc12 } as Record<keyof typeof pc12, number>;
  const lineCategory: Record<string, string | undefined> = {
    fuel: cat.Fuel,
    engine: cat.Maintenance,
    propeller: cat.Maintenance,
    airframe: cat.Maintenance,
    avionics: cat.Maintenance,
    pilot: cat.Crew,
    airport_fees: cat["Airport fees"],
  };
  let jtaSeq = 0;
  const airports = ["CYUL", "CYQB", "CYYZ", "KTEB", "KPBI", "KMIA", "MYNN", "TNCM", "CYVR", "KBOS"];
  let invoiceSeq = 1;
  for (const share of shareRows) {
    await db
      .insert(s.hourLedger)
      .values({ shareId: share.id, kind: "purchase", minutes: share.annualHoursMinutes!, note: `Bloc annuel ${year}` });

    const [budget] = await db.insert(s.budgets).values({ shareId: share.id, year, status: "published" }).returning();
    const scale = share.percentageBp / 10000;
    const planned = {
      Fuel: 420_000,
      Crew: 260_000,
      Maintenance: 300_000,
      Hangar: 90_000,
      Insurance: 120_000,
      "Airport fees": 60_000,
    };
    await db.insert(s.budgetLines).values(
      Object.entries(planned).map(([name, dollars]) => ({
        budgetId: budget!.id,
        categoryId: cat[name]!,
        plannedCents: Math.round(dollars * scale) * 100,
      })),
    );

    // Past flights this year, about one a month per share.
    const today = new Date();
    for (let month = 0; month <= today.getMonth(); month++) {
      for (let k = 0; k < (share.percentageBp >= 5000 ? 2 : 1); k++) {
        const departs = new Date(Date.UTC(year, month, 3 + Math.floor(rand() * 24), 12 + Math.floor(rand() * 8)));
        // Only flights that have landed (they last up to 3 h): none still in the air when seeded.
        if (departs.getTime() + 3 * 3_600_000 >= today.getTime()) continue;
        // The last few days belong to the fixed schedule below: no aircraft in two places at once.
        if (departs.getTime() >= today.getTime() - 4 * 86_400_000) continue;
        const from = pick(airports);
        let to = pick(airports);
        while (to === from) to = pick(airports);
        const flown = 60 + Math.floor(rand() * 120);
        const [flight] = await db
          .insert(s.flights)
          .values({
            aircraftId: share.aircraftId,
            shareId: share.id,
            fromAirport: from,
            toAirport: to,
            departsAt: departs,
            arrivesAt: new Date(departs.getTime() + flown * 60_000),
            flightMinutes: flown,
            status: "completed",
          })
          .returning();
        await db
          .insert(s.hourLedger)
          .values({ shareId: share.id, kind: "flight", minutes: -flown, flightId: flight!.id });

        const fuel = Math.round(flown * (28 + rand() * 8)) * 100;
        const crew = Math.round(flown * 10) * 100;
        const fees = Math.round(400 + rand() * 900) * 100;
        if (share.aircraftId === fleet[0]!.id) {
          const issuedOn = isoDay(new Date(departs.getTime() + 2 * 86_400_000));
          const paid = departs.getTime() < today.getTime() - 40 * 86_400_000;
          const number = `JTA-${year}-${String(++jtaSeq).padStart(4, "0")}`;
          const hourLines = (Object.keys(ratePerHour) as (keyof typeof pc12)[]).map((part) => ({
            kind: "hours" as const,
            part,
            minutes: flown,
            unitCents: ratePerHour[part],
            amountCents: Math.round((ratePerHour[part] * flown) / 60),
            description: null,
          }));
          const lines = [
            ...hourLines,
            // Fuel bought on the way is in the hourly rate: shown, not billed again.
            {
              kind: "included" as const,
              part: "fuel",
              minutes: null,
              unitCents: null,
              amountCents: 0,
              description: null,
            },
            {
              kind: "expense" as const,
              part: "airport_fees",
              minutes: null,
              unitCents: null,
              amountCents: fees,
              description: null,
            },
          ];
          const subtotal = lines.reduce((n, l) => n + l.amountCents, 0);
          const gst = Math.round(subtotal * 0.05);
          const qst = Math.round(subtotal * 0.09975);
          const [invoice] = await db
            .insert(s.invoices)
            .values({
              shareId: share.id,
              flightId: flight!.id,
              number,
              issuedOn,
              dueOn: isoDay(new Date(departs.getTime() + 32 * 86_400_000)),
              totalCents: subtotal + gst + qst,
              subtotalCents: subtotal,
              gstCents: gst,
              qstCents: qst,
              status: paid ? "paid" : "issued",
              paidOn: paid ? isoDay(new Date(departs.getTime() + 20 * 86_400_000)) : null,
              holdingCompanyId: jta.id,
              issuer: {
                legalName: jta.legalName,
                address: jta.address,
                gstNumber: jta.gstNumber,
                qstNumber: jta.qstNumber,
                paymentInstructions: jta.paymentInstructions,
                paymentInstructionsEn: jta.paymentInstructionsEn,
              },
            })
            .returning();
          await db.insert(s.invoiceLines).values(lines.map((l, i) => ({ ...l, invoiceId: invoice!.id, sortOrder: i })));
          const [report] = await db
            .insert(s.flightReports)
            .values({
              flightId: flight!.id,
              flightMinutes: flown,
              shareId: share.id,
              status: "approved",
              reviewedAt: new Date(departs.getTime() + 86_400_000),
              submittedAt: new Date(departs.getTime() + 4 * 3_600_000),
              invoiceId: invoice!.id,
            })
            .returning();
          const fuelReceipt = Math.round(flown * (11 + rand() * 2)) * 100;
          await db.insert(s.flightReportExpenses).values([
            { reportId: report!.id, category: "fuel", amountCents: fuelReceipt, amountCadCents: fuelReceipt },
            { reportId: report!.id, category: "airport_fees", amountCents: fees, amountCadCents: fees },
          ]);
          await db.insert(s.reserveLedger).values(
            hourLines
              .filter((l) => l.part !== "fuel" && l.part !== "pilot")
              .map((l) => ({
                aircraftId: fleet[0]!.id,
                component: l.part as "engine" | "propeller" | "airframe" | "avionics",
                kind: "flight" as const,
                amountCents: l.amountCents,
                occurredOn: isoDay(departs),
                invoiceId: invoice!.id,
              })),
          );
          // Ledger lines keep a label key, not text: each reader sees them in their own language.
          await db.insert(s.transactions).values([
            ...lines
              .filter((l) => l.amountCents > 0)
              .map((l) => ({
                shareId: share.id,
                occurredOn: isoDay(departs),
                categoryId: lineCategory[l.part] ?? null,
                kind: "cost" as const,
                amountCents: l.amountCents,
                invoiceId: invoice!.id,
                description: number,
                labelKey: `${l.kind === "hours" ? "hours" : "expense"}.${l.part}`,
              })),
            {
              shareId: share.id,
              occurredOn: isoDay(departs),
              categoryId: null,
              kind: "cost" as const,
              amountCents: gst + qst,
              invoiceId: invoice!.id,
              description: number,
              labelKey: "taxes",
            },
          ]);
          // Payments received: the whole amount for paid invoices, about 40 % on one open invoice.
          const received = paid
            ? invoice!.totalCents
            : !partialSeeded && (invoice!.dueOn ?? "") > isoDay(today)
              ? Math.round(invoice!.totalCents * 0.4)
              : 0;
          if (!paid && received) partialSeeded = true;
          if (received) {
            await db.insert(s.transactions).values({
              shareId: share.id,
              occurredOn: paid
                ? invoice!.paidOn!
                : isoDay(new Date(Math.min(departs.getTime() + 6 * 86_400_000, today.getTime()))),
              categoryId: null,
              kind: "payment",
              amountCents: received,
              invoiceId: invoice!.id,
              description: number,
              labelKey: paid ? "payment.interac" : "payment.transfer",
            });
          }
          continue;
        }
        const total = fuel + crew + fees;
        const number = `INV-${year}-${String(invoiceSeq++).padStart(4, "0")}`;
        const fileId = await storeDemoFile(
          `${number}.pdf`,
          demoPdf([
            `Facture ${number}`,
            `Vol ${from} - ${to}, ${isoDay(departs)}`,
            `Carburant: ${(fuel / 100).toFixed(2)} $`,
            `Equipage: ${(crew / 100).toFixed(2)} $`,
            `Frais d'aeroport: ${(fees / 100).toFixed(2)} $`,
            `Total: ${(total / 100).toFixed(2)} $ CAD`,
          ]),
        );
        const [invoice] = await db
          .insert(s.invoices)
          .values({
            shareId: share.id,
            flightId: flight!.id,
            number,
            fileId,
            issuedOn: isoDay(new Date(departs.getTime() + 2 * 86_400_000)),
            dueOn: isoDay(new Date(departs.getTime() + 32 * 86_400_000)),
            totalCents: total,
            status: departs.getTime() < today.getTime() - 40 * 86_400_000 ? "paid" : "issued",
            paidOn:
              departs.getTime() < today.getTime() - 40 * 86_400_000
                ? isoDay(new Date(departs.getTime() + 20 * 86_400_000))
                : null,
          })
          .returning();
        const occurredOn = isoDay(departs);
        if (invoice!.status === "paid") {
          await db.insert(s.transactions).values({
            shareId: share.id,
            occurredOn: invoice!.paidOn!,
            categoryId: null,
            kind: "payment",
            amountCents: total,
            invoiceId: invoice!.id,
            description: number,
            labelKey: "payment.transfer",
          });
        }
        await db.insert(s.transactions).values([
          {
            shareId: share.id,
            occurredOn,
            categoryId: cat.Fuel,
            kind: "cost",
            amountCents: fuel,
            invoiceId: invoice!.id,
            description: `Carburant ${from}–${to}`,
          },
          {
            shareId: share.id,
            occurredOn,
            categoryId: cat.Crew,
            kind: "cost",
            amountCents: crew,
            invoiceId: invoice!.id,
            description: "Équipage",
          },
          {
            shareId: share.id,
            occurredOn,
            categoryId: cat["Airport fees"],
            kind: "cost",
            amountCents: fees,
            invoiceId: invoice!.id,
            description: `Frais ${to}`,
          },
        ]);
      }
    }
    // Fixed monthly costs.
    for (let month = 0; month <= today.getMonth(); month++) {
      const occurredOn = `${year}-${String(month + 1).padStart(2, "0")}-01`;
      await db.insert(s.transactions).values([
        {
          shareId: share.id,
          occurredOn,
          categoryId: cat.Hangar,
          kind: "cost",
          amountCents: Math.round((90_000 * scale) / 12) * 100,
          description: "Hangar mensuel",
        },
        {
          shareId: share.id,
          occurredOn,
          categoryId: cat.Insurance,
          kind: "cost",
          amountCents: Math.round((120_000 * scale) / 12) * 100,
          description: "Assurance mensuelle",
        },
      ]);
    }
  }

  // The portal numbers JTA's next invoice after the ones above.
  await db
    .update(s.holdingCompanies)
    .set({ invoiceSeq: jtaSeq, invoiceSeqYear: year })
    .where(eq(s.holdingCompanies.id, jta.id));

  // Upcoming flights and maintenance per aircraft.
  const now = Date.now();
  /** A Québec wall-clock time `offset` days from today. */
  const dayAt = (offset: number, hm: string) => {
    const [y, m, dd] = zonedDay(new Date(now)).split("-").map(Number) as [number, number, number];
    const d = new Date(Date.UTC(y, m - 1, dd + offset));
    return zonedLocalToUtc(`${d.toISOString().slice(0, 10)}T${hm}`)!;
  };
  for (const [i, plane] of fleet.entries()) {
    const holders = shareRows.filter((sh) => sh.aircraftId === plane.id);
    for (let k = 1; k <= 3; k++) {
      const departs = new Date(now + (k * 6 + i) * 86_400_000);
      departs.setUTCHours(13, 30, 0, 0);
      await db.insert(s.flights).values({
        aircraftId: plane.id,
        shareId: holders[k % holders.length]!.id,
        fromAirport: plane.homeBase ?? "CYHU",
        toAirport: pick(["KPBI", "KTEB", "TNCM", "CYVR"]),
        departsAt: departs,
        status: "scheduled",
      });
    }
    // A charter: Univair sells the aircraft's time when owners aren't flying it.
    const charter = new Date(now + (9 + i) * 86_400_000);
    charter.setUTCHours(15, 0, 0, 0);
    await db.insert(s.flights).values({
      aircraftId: plane.id,
      shareId: null,
      fromAirport: plane.homeBase ?? "CYHU",
      toAirport: "CYYZ",
      departsAt: charter,
      status: "scheduled",
    });
  }

  // In the air right now, so the live map has something to show: Jean's PC-12 to Palm Beach,
  // and a charter on the Challenger. Re-seed before a demo; they land after a few hours.
  const jeanShare = shareRows.find((sh) => sh.ownerId === ownerRows[0]!.id)!;
  await db.insert(s.flights).values([
    {
      aircraftId: fleet[0]!.id,
      shareId: jeanShare.id,
      fromAirport: "CYHU",
      toAirport: "KPBI",
      departsAt: new Date(now - 70 * 60_000),
      arrivesAt: new Date(now + 3 * 3_600_000 + 50 * 60_000),
      status: "scheduled",
    },
    {
      aircraftId: fleet[4]!.id,
      shareId: null,
      fromAirport: "CYUL",
      toAirport: "KTEB",
      departsAt: new Date(now - 25 * 60_000),
      arrivesAt: new Date(now + 55 * 60_000),
      status: "scheduled",
    },
  ]);

  // A working day spread from dawn to evening, and the next two, so the dashboard's timeline
  // looks like a real operation: Québec times, done if already landed, scheduled if not yet left.
  const schedule: [number, number, string, string, string, number][] = [
    // [aircraft, day, departs, from, to, minutes]: a few a day across the five, never crowded.
    [2, 0, "06:10", "CYQB", "CYUL", 55],
    [3, 0, "09:30", "CYHU", "CYOW", 50],
    [2, 0, "15:45", "CYUL", "KBOS", 95],
    [4, 1, "08:00", "KTEB", "CYUL", 80],
    [0, 1, "11:00", "KPBI", "CYHU", 205],
    [3, 1, "16:30", "CYHU", "CYQB", 60],
    [2, 2, "07:15", "CYQB", "CYYZ", 100],
    [3, 2, "13:45", "CYQB", "CYHU", 60],
  ];
  for (const [a, day, hm, from, to, minutes] of schedule) {
    const departsAt = dayAt(day, hm);
    const arrivesAt = new Date(departsAt.getTime() + minutes * 60_000);
    const landed = arrivesAt.getTime() < now;
    // Nothing from this schedule is in the air at seeding time: the fleet's live state stays the
    // fixed two flights above whatever the hour (the e2e suite counts on it). They take off later.
    if (!landed && departsAt.getTime() <= now) continue;
    await db.insert(s.flights).values({
      aircraftId: fleet[a]!.id,
      shareId: a === 0 ? jeanShare.id : null,
      fromAirport: from,
      toAirport: to,
      departsAt,
      arrivesAt,
      flightMinutes: landed ? minutes : null,
      status: landed ? "completed" : "scheduled",
    });
  }

  console.log("Rates and flight reports…");
  // Two-step verification is recommended, not required: admin and dispatch show it set up (the
  // e2e suite tests it with them); the rest of the team signs in with a password, as most will.
  // On a Vercel preview, testers sign in without an authenticator app at all.
  const staff2fa = !process.env.VERCEL;
  // On a Vercel preview the team, pilot and manager demo accounts meet the welcome tour on first sign-in;
  // local and CI seeds skip it so the e2e helpers land straight on their pages.
  const tour = { onboarded: !process.env.VERCEL };
  // Reserves carried over from earlier years, what each is saving for, and a job paid from one.
  const opening = `${year}-01-01`;
  for (const [i, plane] of fleet.entries()) {
    const c = (cents: number) => Math.round(cents * scale[i]!);
    await db.insert(s.reserveLedger).values(
      (
        [
          ["engine", 18_400_000],
          ["propeller", 12_400_000],
          ["airframe", 6_100_000],
          ["avionics", 2_300_000],
        ] as const
      ).map(([component, cents]) => ({
        aircraftId: plane.id,
        component,
        kind: "adjustment" as const,
        amountCents: c(cents),
        occurredOn: opening,
        note: "Solde reporté",
      })),
    );
    await db.insert(s.reserveTargets).values([
      { aircraftId: plane.id, component: "engine", targetCents: c(45_000_000), label: "Révision générale du moteur" },
      { aircraftId: plane.id, component: "propeller", targetCents: c(20_000_000), label: "Révision de l'hélice" },
    ]);
  }
  await db.insert(s.reserveLedger).values({
    aircraftId: fleet[0]!.id,
    component: "avionics",
    kind: "work",
    amountCents: -1_850_000,
    occurredOn: `${year}-03-14`,
    note: "Mise à jour de la base de données et remplacement d'un écran",
  });
  // What Gestion Aviation JTA paid outside the flights, month by month.
  const months = new Date().getMonth() + 1;
  for (let m = 1; m <= months; m++) {
    const on = `${year}-${String(m).padStart(2, "0")}-01`;
    await db.insert(s.companyExpenses).values([
      {
        holdingCompanyId: companies[0]!.id,
        occurredOn: on,
        category: "pilot_pay",
        amountCents: 1_150_000,
        description: "Pilotes",
      },
      {
        holdingCompanyId: companies[0]!.id,
        occurredOn: on,
        category: "hangar",
        amountCents: 350_000,
        description: "Hangar CYHU",
      },
      {
        holdingCompanyId: companies[0]!.id,
        occurredOn: on,
        category: "insurance",
        amountCents: 410_000,
        description: "Assurance coque et responsabilité",
      },
    ]);
  }
  const pilot = await createLogin("pilote@jet.test", "Marc-André Lévesque", "pilot", false, {
    ...tour,
    photo: "marc-andre-levesque",
  });
  // The past reports were Marc-André's too: they read « Marc-André Lévesque », not an unknown pilot.
  await db.update(s.flightReports).set({ pilotUserId: pilot.id }).where(isNull(s.flightReports.pilotUserId));
  // Jean's trip to Teterboro two days ago: the pilot's report waits for finance, with its receipts.
  const tripDeparts = new Date(now - 2 * 86_400_000);
  tripDeparts.setUTCHours(13, 0, 0, 0);
  const [trip] = await db
    .insert(s.flights)
    .values({
      aircraftId: fleet[0]!.id,
      shareId: jeanShare.id,
      fromAirport: "CYHU",
      toAirport: "KTEB",
      departsAt: tripDeparts,
      arrivesAt: new Date(tripDeparts.getTime() + 105 * 60_000),
      flightMinutes: 105,
      status: "completed",
    })
    .returning();
  await db.insert(s.hourLedger).values({ shareId: jeanShare.id, kind: "flight", minutes: -105, flightId: trip!.id });
  const [report] = await db
    .insert(s.flightReports)
    .values({
      flightId: trip!.id,
      pilotUserId: pilot.id,
      flightMinutes: 105,
      fuelLitres: 640,
      notes: "Deux passagers. Dégivrage au départ de CYHU.",
      shareId: jeanShare.id,
      submittedAt: new Date(tripDeparts.getTime() + 4 * 3_600_000),
    })
    .returning();
  const receipt = (lines: string[]) => storeDemoFile("recu.pdf", demoPdf(lines), "receipts");
  await db.insert(s.flightReportExpenses).values([
    {
      reportId: report!.id,
      category: "fuel",
      amountCents: 148_960,
      paidBy: "company_card",
      receiptFileId: await receipt(["Signature Flight Support KTEB", "Jet-A 640 L", "Total: 1489.60 USD->CAD"]),
    },
    {
      reportId: report!.id,
      category: "handling",
      amountCents: 42_500,
      paidBy: "company_card",
      receiptFileId: await receipt(["Signature Flight Support KTEB", "Handling + ramp fee", "Total: 425.00"]),
    },
    {
      reportId: report!.id,
      category: "per_diem",
      amountCents: 7_500,
      paidBy: "pilot",
      note: "Repas",
    },
  ]);
  // The CJ4 came back from Palm Beach yesterday: the pilot still has to file it.
  const cj4Back = new Date(now - 30 * 3_600_000);
  await db.insert(s.flights).values({
    aircraftId: fleet[2]!.id,
    shareId: shareRows.find((sh) => sh.aircraftId === fleet[2]!.id)!.id,
    fromAirport: "KPBI",
    toAirport: "CYHU",
    departsAt: cj4Back,
    arrivesAt: new Date(cj4Back.getTime() + 170 * 60_000),
    status: "scheduled",
  });
  // And a PC-12 hop to Québec City from two and a half weeks ago that nobody reported: older than the
  // pilot's usual window, it still shows on the « Unreported flights » list until someone files it.
  const forgotten = new Date(now - 17 * 86_400_000);
  forgotten.setUTCHours(15, 0, 0, 0);
  await db.insert(s.flights).values({
    aircraftId: fleet[0]!.id,
    shareId: jeanShare.id,
    fromAirport: "CYHU",
    toAirport: "CYQB",
    departsAt: forgotten,
    arrivesAt: new Date(forgotten.getTime() + 55 * 60_000),
    status: "scheduled",
  });

  // Sophie keeps Gestion Aviation JTA's books: she issues its invoices from the portal.
  const manager = await createLogin("gestion@jet.test", "Sophie Gagnon", null, false, {
    ...tour,
    photo: "sophie-gagnon",
  });
  await db.insert(s.holdingCompanyManagers).values({ holdingCompanyId: companies[0]!.id, userId: manager.id });

  console.log("Demo logins…");
  const admin = await createLogin("admin@jet.test", "Alexandre Bouchard", "admin", staff2fa, {
    ...tour,
    photo: "alexandre-bouchard",
  });
  const dispatch = await createLogin("dispatch@jet.test", "Danielle Morin", "dispatcher", staff2fa, {
    ...tour,
    photo: "danielle-morin",
  });
  const finance = await createLogin("finance@jet.test", "Frédérique Dubé", "finance", false, {
    ...tour,
    photo: "frederique-dube",
  });
  // The product owner's own way in: the full team view, with the role switcher to see every other account.
  await createLogin("demo@jet.test", "Jordan Fortier", "admin", false);
  const owner = await createLogin("owner@jet.test", "Jean Tremblay", null, false, { photo: "jean-tremblay" });
  await db.insert(s.ownerMembers).values({ id: uuidv7(), ownerId: ownerRows[0]!.id, userId: owner.id, role: "owner" });
  // A brand-new owner (Hélène Fortin, King Air), to show the welcome tour on first sign-in.
  const newcomer = await createLogin("nouveau@jet.test", "Hélène Fortin", null, false, { onboarded: false });
  await db
    .insert(s.ownerMembers)
    .values({ id: uuidv7(), ownerId: ownerRows[8]!.id, userId: newcomer.id, role: "owner" });
  // Jean's executive assistant: sees the schedule, not the finances.
  const assistant = await createLogin("assistant@jet.test", "Julie Bérubé", null, false, { photo: "julie-berube" });
  await db
    .insert(s.ownerMembers)
    .values({ id: uuidv7(), ownerId: ownerRows[0]!.id, userId: assistant.id, role: "assistant" });

  // The rest of the team, so the team list and the inbox's assignees look like a real operation.
  const olivier = await createLogin("olivier.cloutier@jet.test", "Olivier Cloutier", "dispatcher", false, {
    ...tour,
    photo: "olivier-cloutier",
  });
  await createLogin("melanie.caron@jet.test", "Mélanie Caron", "finance", false, tour);
  const samuel = await createLogin("samuel.fournier@jet.test", "Samuel Fournier", "pilot", false, {
    ...tour,
    photo: "samuel-fournier",
  });

  // Most owners have a login: the people themselves, or the people who act for a company.
  // Atlantique Capital has none yet, and Philippe Lavoie's invitation is on its way.
  const people: [
    owner: number,
    email: string,
    name: string,
    role: (typeof s.memberRole.enumValues)[number],
    photo?: string,
  ][] = [
    [1, "marie.gagnon@jet.test", "Marie Gagnon", "owner", "marie-gagnon"],
    [2, "catherine.leblanc@jet.test", "Catherine Leblanc", "owner", "catherine-leblanc"],
    [2, "etienne.lapointe@jet.test", "Étienne Lapointe", "read_only"],
    [3, "sophie.roy@jet.test", "Sophie Roy", "owner", "sophie-roy"],
    [4, "francois.cote@jet.test", "François Côté", "owner", "francois-cote"],
    [5, "luc.bergeron@jet.test", "Luc Bergeron", "owner", "luc-bergeron"],
    [6, "nadia.pelletier@jet.test", "Nadia Pelletier", "owner", "nadia-pelletier"],
    [10, "genevieve.simard@jet.test", "Geneviève Simard", "owner", "genevieve-simard"],
    [11, "isabelle.martel@jet.test", "Isabelle Martel", "owner", "isabelle-martel"],
    [12, "mathieu.gendron@jet.test", "Mathieu Gendron", "owner", "mathieu-gendron"],
  ];
  const memberOf = new Map<number, { id: string }>();
  for (const [o, email, name, role, photo] of people) {
    const u = await createLogin(email, name, null, false, { photo, locale: ownerRows[o]!.locale });
    await db.insert(s.ownerMembers).values({ id: uuidv7(), ownerId: ownerRows[o]!.id, userId: u.id, role });
    if (!memberOf.has(o)) memberOf.set(o, u);
  }
  await db.insert(s.invitations).values({
    email: "philippe.lavoie@example.com",
    ownerId: ownerRows[9]!.id,
    memberRole: "owner",
    tokenHash: createHash("sha256").update(`demo-invitation-${uuidv7()}`).digest("hex"),
    expiresAt: new Date(now + 5 * 86_400_000),
    invitedByUserId: admin.id,
  });

  console.log("Maintenance…");
  // One job at every stage of the board, in windows where the aircraft has no flight:
  // One job per aircraft, so the board shows each plane once: C-GJTA's 600-hour inspection between
  // its trips (before Jean's holidays), C-FJTB down for a starter-generator, C-FUNV's 100-hour
  // inspection waiting for a second signature, brakes on C-GUVR signed off, and C-GJTC's next
  // inspection further out.
  const job = async (
    a: number,
    values: Omit<typeof s.maintenanceEvents.$inferInsert, "aircraftId" | "startsAt" | "endsAt">,
    startsAt: Date,
    endsAt: Date,
  ) => {
    const clash = await db
      .select({ id: s.flights.id, departsAt: s.flights.departsAt })
      .from(s.flights)
      .where(
        and(
          eq(s.flights.aircraftId, fleet[a]!.id),
          ne(s.flights.status, "cancelled"),
          lt(s.flights.departsAt, endsAt),
          gt(sql`coalesce(${s.flights.arrivesAt}, ${s.flights.departsAt} + interval '2 hours')`, startsAt),
        ),
      );
    if (clash.length) console.warn(`  ${fleet[a]!.registration}: "${values.title}" overlaps ${clash.length} flight(s)`);
    await db.insert(s.maintenanceEvents).values({ aircraftId: fleet[a]!.id, startsAt, endsAt, ...values });
  };
  await job(
    0,
    { type: "inspection", title: "Inspection de 600 heures", status: "planned" },
    dayAt(13, "08:00"),
    dayAt(16, "17:00"),
  );
  await job(
    1,
    { type: "unscheduled", title: "Remplacement de démarreur-générateur", status: "in_progress" },
    new Date(now - 86_400_000),
    new Date(now + 3 * 86_400_000),
  );
  await job(
    4,
    {
      type: "inspection",
      title: "Inspection de 100 heures",
      status: "review",
      reviewRequestedBy: olivier.id,
      reviewRequestedAt: dayAt(-2, "16:20"),
    },
    dayAt(-4, "08:00"),
    dayAt(-2, "16:00"),
  );
  await job(
    3,
    {
      type: "unscheduled",
      title: "Remplacement des plaquettes de frein",
      status: "done",
      reviewRequestedBy: dispatch.id,
      reviewRequestedAt: dayAt(-11, "15:40"),
      approvedBy: admin.id,
      approvedAt: dayAt(-11, "17:05"),
    },
    dayAt(-12, "08:00"),
    dayAt(-11, "15:30"),
  );
  await job(
    2,
    { type: "inspection", title: "Inspection de 600 heures", status: "planned" },
    dayAt(28, "08:00"),
    dayAt(31, "17:00"),
  );

  console.log("Jean's next trips, messages and notifications…");
  // Jean's own next trips on C-GJTA: a day in Québec City he asked for from the portal, and the
  // holidays in Saint-Martin once the 600-hour inspection is done.
  // Where he meets the aircraft, as dispatch writes it on each flight.
  const fbo = {
    CYHU: {
      fboName: "Hangar Univair · Aviation d'affaires",
      fboAddress: "5555 Route de l'Aéroport, Longueuil (Québec)",
    },
    CYQB: { fboName: "Aérogare d'aviation d'affaires Jean-Lesage", fboAddress: "510 Rue Principale, Québec (Québec)" },
    TNCM: {
      fboName: "Princess Juliana General Aviation Terminal",
      fboAddress: "Airport Road, Simpson Bay, Sint Maarten",
    },
  } as const;
  const jeanFlight = async (
    day: number,
    hm: string,
    from: keyof typeof fbo,
    to: string,
    minutes: number,
    passengers: number,
  ) => {
    const departsAt = dayAt(day, hm);
    const [f] = await db
      .insert(s.flights)
      .values({
        aircraftId: fleet[0]!.id,
        shareId: jeanShare.id,
        fromAirport: from,
        toAirport: to,
        departsAt,
        arrivesAt: new Date(departsAt.getTime() + minutes * 60_000),
        status: "scheduled",
        passengers,
        ...fbo[from],
      })
      .returning();
    return f!;
  };
  // Times are Québec's here; the flight page shows Sint Maarten's own (an hour ahead in winter).
  const quebec = await jeanFlight(4, "07:45", "CYHU", "CYQB", 50, 3);
  await jeanFlight(4, "17:30", "CYQB", "CYHU", 50, 3);
  await jeanFlight(22, "10:00", "CYHU", "TNCM", 300, 4);
  await jeanFlight(28, "13:00", "TNCM", "CYHU", 310, 4);
  // A day Univair holds C-GJTA for a charter client: owners see it as booked.
  await db.insert(s.availabilityBlocks).values({
    aircraftId: fleet[0]!.id,
    startsAt: dayAt(8, "08:00"),
    endsAt: dayAt(8, "18:00"),
    kind: "booked",
  });

  // Crew: each flight of the last few days and the weeks ahead gets its pilot, never two flights at
  // once (with a turnaround). Marc-André flies C-GJTA and whatever he has reported; Samuel takes the
  // rest. Charters stay « not assigned yet », as dispatch would leave them until the client confirms.
  const reportedBy = new Map(
    (await db.select().from(s.flightReports)).map((r) => [r.flightId, r.pilotUserId] as const),
  );
  const crewable = await db
    .select()
    .from(s.flights)
    .where(and(ne(s.flights.status, "cancelled"), gte(s.flights.departsAt, new Date(now - 3 * 86_400_000))))
    .orderBy(asc(s.flights.departsAt));
  const busy = new Map<string, [number, number][]>([
    [pilot.id, []],
    [samuel.id, []],
  ]);
  const turnaround = 30 * 60_000;
  for (const f of crewable) {
    if (!f.shareId && !reportedBy.has(f.id)) continue;
    const start = f.departsAt.getTime();
    const end = (f.arrivesAt?.getTime() ?? start + (f.flightMinutes ?? 120) * 60_000) + turnaround;
    const free = (id: string) => busy.get(id)!.every(([a, b]) => end <= a || start - turnaround >= b);
    const preferred =
      f.aircraftId === fleet[0]!.id || f.aircraftId === fleet[2]!.id ? [pilot.id, samuel.id] : [samuel.id, pilot.id];
    const who = reportedBy.get(f.id) ?? preferred.find(free);
    if (!who) continue;
    busy.get(who)?.push([start, end]);
    await db.update(s.flights).set({ pilotUserId: who }).where(eq(s.flights.id, f.id));
  }

  // Conversations with the team, one running thread per owner. Times are Québec office hours on
  // past days, or minutes ago for today's, so nothing is dated in the future whenever this runs.
  const ago = (days: number, hm: string) => dayAt(-days, hm);
  const minutesAgo = (m: number) => new Date(now - m * 60_000);
  type Line = { from: { id: string }; at: Date; body: string; unread?: boolean; meta?: s.MessageMeta };
  const converse = async (o: number, assignedTo: { id: string } | null, lines: Line[], { resolved = false } = {}) => {
    const [c] = await db
      .insert(s.conversations)
      .values({
        ownerId: ownerRows[o]!.id,
        assignedToUserId: assignedTo?.id ?? null,
        resolvedAt: resolved ? new Date(lines.at(-1)!.at.getTime() + 30 * 60_000) : null,
      })
      .returning();
    await db.insert(s.messages).values(
      lines.map((l, i) => ({
        conversationId: c!.id,
        senderUserId: l.from.id,
        body: l.body,
        meta: l.meta ?? null,
        createdAt: l.at,
        // Read by the other side soon after, or by the next reply.
        readAt: l.unread
          ? null
          : new Date(Math.min(l.at.getTime() + 4 * 60_000, lines[i + 1]?.at.getTime() ?? Infinity, now)),
      })),
    );
    return c!;
  };

  const marie = memberOf.get(1)!;
  const catherine = memberOf.get(2)!;
  const sophieRoy = memberOf.get(3)!;
  const francois = memberOf.get(4)!;
  const luc = memberOf.get(5)!;
  const nadia = memberOf.get(6)!;
  const genevieve = memberOf.get(10)!;
  const isabelle = memberOf.get(11)!;
  const mathieu = memberOf.get(12)!;
  const quebecDay = zonedDay(quebec.departsAt);
  const todayMessage =
    "Bon vol! Vous pouvez suivre l'avion en direct dans le portail. Pour le retour demain, la voiture vous attendra au FBO à 10\u00a0h\u00a015.";

  await converse(0, dispatch, [
    {
      from: owner,
      at: ago(33, "08:40"),
      body: "Bonjour Danielle, est-ce que l'appareil est libre la fin de semaine prochaine pour un aller-retour à Québec?",
    },
    {
      from: dispatch,
      at: ago(33, "08:52"),
      body: "Bonjour Jean! Oui, samedi et dimanche sont libres. Je vous le réserve pour samedi 9 h?",
    },
    { from: owner, at: ago(33, "09:05"), body: "Parfait, merci. On sera trois, avec deux sacs de golf." },
    { from: dispatch, at: ago(33, "09:07"), body: "C'est noté. Bonne fin de semaine d'avance!" },
    {
      from: owner,
      at: ago(12, "14:20"),
      body: "Bonjour, est-ce que mon comptable, Pierre Lajoie, pourrait recevoir mes factures lui aussi?",
    },
    {
      from: finance,
      at: ago(12, "14:41"),
      body: "Bonjour M. Tremblay, bien sûr. Donnez-moi son courriel et je le mets en copie de vos factures à partir de maintenant.",
    },
    { from: owner, at: ago(12, "15:02"), body: "pierre.lajoie@example.com. Merci Frédérique!" },
    { from: finance, at: ago(12, "15:10"), body: "C'est fait, il recevra la prochaine." },
    {
      from: assistant,
      at: ago(4, "10:15"),
      body: "Bonjour, c'est Julie, l'adjointe de M. Tremblay. Pour Teterboro, est-ce qu'on peut prévoir une voiture à l'arrivée? Il a une réunion à Manhattan à 11\u00a0h.",
    },
    {
      from: dispatch,
      at: ago(4, "10:31"),
      body: "Bonjour Julie! Oui, je réserve une berline chez Signature à KTEB pour 9\u00a0h\u00a050. Je vous envoie le nom du chauffeur la veille.",
    },
    { from: assistant, at: ago(4, "10:33"), body: "Merci beaucoup!" },
    {
      from: owner,
      at: ago(3, "08:05"),
      body: `Demande de vol · C-GJTA · CYHU → CYQB · ${quebecDay} 07:45, retour le ${quebecDay} · 3 passagers\nRéunion chez un client à Québec, retour en fin de journée.`,
      meta: {
        kind: "flight_request",
        status: "scheduled",
        shareId: jeanShare.id,
        aircraftId: fleet[0]!.id,
        registration: "C-GJTA",
        from: "CYHU",
        to: "CYQB",
        date: quebecDay,
        time: "07:45",
        returnDate: quebecDay,
        passengers: 3,
        notes: "Réunion chez un client à Québec, retour en fin de journée.",
        flightId: quebec.id,
      },
    },
    {
      from: dispatch,
      at: ago(3, "08:26"),
      body: "C'est confirmé pour Québec, départ 7\u00a0h\u00a045 de Saint-Hubert et retour à 17\u00a0h\u00a030. Bonne journée!",
    },
    {
      from: owner,
      at: ago(1, "18:05"),
      body: "Pour demain, c'est toujours bon pour Palm Beach? On sera deux, avec le chien.",
    },
    {
      from: dispatch,
      at: ago(1, "18:20"),
      body: "Tout est prêt! Marc-André sera votre pilote et l'avion sera sorti du hangar 30 minutes avant. Le chien est le bienvenu, on met une couverture à l'arrière.",
    },
    { from: owner, at: ago(1, "18:24"), body: "Super, merci Danielle." },
    { from: dispatch, at: minutesAgo(25), body: todayMessage, unread: true },
  ]);

  // Two requests waiting for dispatch, so the Requests queue on admin Flights is never empty in a demo:
  // Marie's ski weekend (a Saturday, back Sunday) and Mathieu's team trip (a Monday, back Wednesday).
  const localDay = (offset: number) => zonedDay(new Date(now + offset * 86_400_000));
  const weekdayIn = (min: number, weekday: number) => {
    for (let d = min; ; d++) if (new Date(`${localDay(d)}T12:00:00Z`).getUTCDay() === weekday) return d;
  };
  const saturday = weekdayIn(8, 6);
  const monday = weekdayIn(17, 1);
  const marieShare = shareRows.find((sh) => sh.ownerId === ownerRows[1]!.id)!;
  const mathieuShare = shareRows.find((sh) => sh.ownerId === ownerRows[12]!.id)!;
  const challenger = fleet.find((a) => a.id === mathieuShare.aircraftId)!;
  const tremblant: s.FlightRequestMeta = {
    kind: "flight_request",
    status: "requested",
    shareId: marieShare.id,
    aircraftId: marieShare.aircraftId,
    registration: "C-GJTA",
    from: "CYHU",
    to: "CYTM",
    date: localDay(saturday),
    time: "09:00",
    returnDate: localDay(saturday + 1),
    returnTime: "16:00",
    passengers: 2,
    notes: "Avec nos deux paires de skis.",
  };
  const teamTrip: s.FlightRequestMeta = {
    kind: "flight_request",
    status: "requested",
    shareId: mathieuShare.id,
    aircraftId: challenger.id,
    registration: challenger.registration,
    from: challenger.homeBase ?? "CYUL",
    to: "KTEB",
    date: localDay(monday),
    time: "07:30",
    returnDate: localDay(monday + 2),
    returnTime: "18:30",
    passengers: 8,
    notes: "Team trip, everyone with a carry-on and a garment bag.",
  };

  const waiting = [
    await converse(1, dispatch, [
      {
        from: marie,
        at: minutesAgo(18 * 60 + 12),
        body: "Bonjour Danielle! Mon mari et moi aimerions aller à Mont-Tremblant une fin de semaine ce mois-ci. Est-ce que le PC-12 peut se poser à CYFJ l'hiver?",
        unread: true,
      },
      { from: marie, at: minutesAgo(18 * 60 + 10), body: "Et est-ce qu'on peut apporter nos skis?", unread: true },
      {
        from: marie,
        at: minutesAgo(52),
        body: `Demande de vol · C-GJTA · CYHU → CYTM · ${tremblant.date} 09:00, retour le ${tremblant.returnDate} 16:00 · 2 passagers\nAvec nos deux paires de skis.`,
        meta: tremblant,
        unread: true,
      },
    ]),
    await converse(5, null, [
      {
        from: luc,
        at: minutesAgo(95),
        body: "Bonjour, j'ai vu que C-FJTB est en maintenance. Savez-vous quand il sera de retour? J'aurais besoin de l'avion jeudi prochain.",
        unread: true,
      },
    ]),
    await converse(12, olivier, [
      {
        from: mathieu,
        at: ago(5, "11:00"),
        body: "Hello, we're planning a team trip to Teterboro next month, 8 people. Does the Challenger seat that many comfortably?",
      },
      {
        from: olivier,
        at: ago(5, "11:25"),
        body: "Hi Mathieu! Yes, it seats up to 10, so 8 is comfortable with room for bags. Do you have dates in mind?",
      },
      {
        from: mathieu,
        at: minutesAgo(40),
        body: "Thinking of leaving on a Monday morning and coming back Wednesday night. Can you check what's open?",
        unread: true,
      },
      {
        from: mathieu,
        at: minutesAgo(36),
        body: `Flight request · ${teamTrip.registration} · ${teamTrip.from} → KTEB · ${teamTrip.date} 07:30, returning ${teamTrip.returnDate} 18:30 · 8 passengers\nTeam trip, everyone with a carry-on and a garment bag.`,
        meta: teamTrip,
        unread: true,
      },
    ]),
  ];
  await converse(2, finance, [
    {
      from: catherine,
      at: ago(3, "09:30"),
      body: "Bonjour, pourriez-vous nous envoyer le relevé annuel de la part de Groupe Laurentides? Notre fin d'année approche.",
    },
    {
      from: finance,
      at: ago(3, "10:02"),
      body: "Bonjour Catherine, il est dans le portail sous Finances, bouton «\u00a0Relevé annuel\u00a0». Je peux aussi vous l'envoyer en PDF si c'est plus simple.",
    },
    { from: catherine, at: ago(3, "10:15"), body: "Trouvé, merci! C'est parfait comme ça." },
    { from: finance, at: ago(3, "10:16"), body: "Avec plaisir. Bonne fin d'année!" },
  ]);
  await converse(4, dispatch, [
    {
      from: francois,
      at: minutesAgo(22 * 60),
      body: "Bonjour Danielle, merci de nous avoir prévenus pour le démarreur-générateur. Est-ce que mon vol de la semaine prochaine est compromis?",
    },
    {
      from: dispatch,
      at: minutesAgo(21 * 60 + 40),
      body: "Bonjour François! Normalement non\u00a0: la pièce arrive demain et l'avion devrait revenir en service d'ici trois jours. Je vous confirme dès que c'est fait.",
    },
  ]);
  await converse(6, dispatch, [
    {
      from: nadia,
      at: minutesAgo(20 * 60),
      body: "Allô! On est bien revenus de Palm Beach, vol impeccable. Merci à l'équipage, ils ont été aux petits soins avec ma mère.",
    },
    {
      from: dispatch,
      at: minutesAgo(19 * 60 + 30),
      body: "Ça nous fait vraiment plaisir, Nadia! Je transmets vos remerciements à l'équipage.",
      unread: true,
    },
  ]);
  await converse(11, finance, [
    {
      from: isabelle,
      at: ago(7, "14:00"),
      body: "Bonjour Frédérique, est-ce possible de payer mes factures par prélèvement automatique?",
    },
    {
      from: finance,
      at: ago(7, "14:30"),
      body: "Bonjour Isabelle! Oui, je vous envoie le formulaire par courriel aujourd'hui. Une fois signé, ce sera en place pour la facture suivante.",
    },
  ]);
  await converse(
    3,
    olivier,
    [
      {
        from: sophieRoy,
        at: ago(9, "13:20"),
        body: "Hi Olivier, quick one: can we add a third passenger to Friday's flight? My sister is joining.",
      },
      {
        from: olivier,
        at: ago(9, "13:34"),
        body: "Hi Sophie, no problem at all. I've updated the manifest. Could you send me her full name and date of birth for customs?",
      },
      { from: sophieRoy, at: ago(9, "13:50"), body: "Claire Roy, March 4, 1986. Thanks!" },
      { from: olivier, at: ago(9, "13:52"), body: "All set. Have a great trip!" },
    ],
    { resolved: true },
  );
  await converse(
    10,
    olivier,
    [
      {
        from: genevieve,
        at: ago(20, "15:00"),
        body: "Bonjour, nous aurons un nouveau directeur financier en janvier. Comment lui donner accès au portail?",
      },
      {
        from: olivier,
        at: ago(20, "15:20"),
        body: "Bonjour Geneviève! Envoyez-moi son nom et son courriel, je lui envoie une invitation. Il verra les finances seulement si vous le souhaitez.",
      },
      { from: genevieve, at: ago(20, "15:41"), body: "Parfait, je vous reviens avec ses coordonnées. Merci!" },
    ],
    { resolved: true },
  );

  // The bell. Jean's: what happened on his account lately, the newest still unread.
  const [lastInvoice] = await db
    .select()
    .from(s.invoices)
    .where(eq(s.invoices.shareId, jeanShare.id))
    .orderBy(desc(s.invoices.issuedOn))
    .limit(1);
  const inspection = dayAt(13, "08:00");
  // Raw values: each reader's language writes the date out (see notificationValues).
  const flightConfirmed = {
    type: "flight.confirmed",
    data: {
      flightId: quebec.id,
      route: "CYHU → CYQB",
      aircraft: "C-GJTA",
      when: quebec.departsAt.toISOString(),
      whenTz: "America/Montreal",
    },
    createdAt: ago(3, "08:26"),
  };
  const fromDispatch = {
    type: "message.from_dispatch",
    data: { preview: todayMessage.length > 140 ? `${todayMessage.slice(0, 137)}…` : todayMessage },
    createdAt: minutesAgo(25),
  };
  const maintenancePlanned = {
    type: "maintenance.planned",
    data: { aircraft: "C-GJTA", when: zonedDay(inspection) },
    createdAt: ago(6, "11:30"),
  };
  await db.insert(s.notifications).values([
    { userId: owner.id, ...fromDispatch },
    { userId: owner.id, ...flightConfirmed, readAt: ago(3, "09:00") },
    { userId: owner.id, ...maintenancePlanned, readAt: ago(6, "12:00") },
    ...(lastInvoice
      ? [
          {
            userId: owner.id,
            type: "invoice.issued",
            data: {
              number: lastInvoice.number,
              amount: String(lastInvoice.totalCents),
              amountCurrency: lastInvoice.currency,
              aircraft: "C-GJTA",
            },
            createdAt: zonedLocalToUtc(`${lastInvoice.issuedOn}T09:00`)!,
            readAt: zonedLocalToUtc(`${lastInvoice.issuedOn}T12:00`)!,
          },
        ]
      : []),
    {
      userId: owner.id,
      type: "budget.published",
      data: { year: String(year), aircraft: "C-GJTA" },
      createdAt: zonedLocalToUtc(`${year}-01-08T10:00`)!,
      readAt: zonedLocalToUtc(`${year}-01-08T18:00`)!,
    },
    // Julie sees the schedule and the team's messages, never the money.
    { userId: assistant.id, ...fromDispatch },
    { userId: assistant.id, ...flightConfirmed, readAt: ago(3, "09:30") },
    { userId: assistant.id, ...maintenancePlanned, readAt: ago(6, "14:00") },
  ]);
  // The team's: owners waiting for an answer, for whoever has the thread (or everyone who answers).
  const answerers = [admin, dispatch, olivier];
  for (const c of waiting) {
    const [last] = await db
      .select()
      .from(s.messages)
      .where(eq(s.messages.conversationId, c.id))
      .orderBy(desc(s.messages.createdAt))
      .limit(1);
    const [who] = await db.select().from(s.owners).where(eq(s.owners.id, c.ownerId));
    await db.insert(s.notifications).values(
      (c.assignedToUserId ? [{ id: c.assignedToUserId }] : answerers).map((u) => ({
        userId: u.id,
        type: "message.from_owner",
        data: { conversationId: c.id, messageId: last!.id, ownerName: who!.legalName, preview: last!.body },
        createdAt: last!.createdAt,
      })),
    );
  }

  const otpauth = createOTP(DEMO_TOTP_SECRET).url("Jet (demo)", "staff@jet.test");
  console.log(`\nSeeded. Sign in with any of these (password: ${DEMO_PASSWORD}):`);
  console.log("  demo@jet.test      admin + role switcher (every account below, one click away)");
  console.log("  admin@jet.test     admin       2FA on");
  console.log("  dispatch@jet.test  dispatcher  2FA on");
  console.log("  finance@jet.test   finance     2FA not set up (recommended under Settings → Security)");
  console.log("  owner@jet.test     owner of 25% of C-GJTA (in the air now)");
  console.log("  assistant@jet.test the owner's assistant: schedule, no finances");
  console.log("  nouveau@jet.test   a new owner: goes through the welcome tour");
  console.log(
    "  …and the other owners and team members as firstname.lastname@jet.test (marie.gagnon, sophie.roy, olivier.cloutier…)",
  );
  console.log(`\nDemo 2FA key for admin and dispatch (add it to an authenticator app):`);
  console.log(`  ${new URL(otpauth).searchParams.get("secret")}`);
  console.log(`  backup codes: ${DEMO_BACKUP_CODES.join(", ")}\n`);
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error(err);
    await pool.end();
    process.exit(1);
  });
