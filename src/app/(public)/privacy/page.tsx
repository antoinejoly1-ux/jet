import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { env } from "@/lib/env";

/** The date the policy text last changed. Update it with the text. */
const POLICY_UPDATED = "2026-10-26";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("privacyPolicy"))("title") };
}

type Section = { title: string; items: string[] };

export default async function PrivacyPage() {
  const t = await getTranslations("privacyPolicy");
  const format = await getFormatter();
  const sections = t.raw("sections") as Section[];
  const operator = env.OPERATOR_LEGAL_NAME || "Univair";

  return (
    <article className="flex flex-col gap-10">
      <header>
        <h1 className="text-[32px] leading-tight font-normal tracking-[-0.015em]">{t("title")}</h1>
        <p className="text-muted mt-2 text-sm">
          {t("updated", { date: format.dateTime(new Date(`${POLICY_UPDATED}T12:00:00`), { dateStyle: "long" }) })}
        </p>
        <p className="text-muted mt-5 text-[15px] leading-relaxed">{t("intro", { operator })}</p>
      </header>

      <section aria-labelledby="officer" className="bg-surface border-border shadow-card rounded-xl border p-5">
        <h2 id="officer" className="text-[15px] font-medium">
          {t("officerTitle")}
        </h2>
        <p className="text-muted mt-1 text-sm leading-relaxed">
          {env.PRIVACY_OFFICER_NAME && env.PRIVACY_OFFICER_EMAIL
            ? t.rich("officerBody", {
                officer: env.PRIVACY_OFFICER_NAME,
                email: env.PRIVACY_OFFICER_EMAIL,
                mail: (chunks) => (
                  <a href={`mailto:${env.PRIVACY_OFFICER_EMAIL}`} className="text-accent font-medium underline">
                    {chunks}
                  </a>
                ),
              })
            : t("officerMissing")}
        </p>
      </section>

      {sections.map((s, i) => (
        <section key={i} aria-labelledby={`s-${i}`} className="border-border border-t pt-8">
          <h2 id={`s-${i}`} className="text-lg font-medium tracking-[-0.01em]">
            {s.title}
          </h2>
          <ul className="marker:text-faint mt-3 flex list-disc flex-col gap-2 pl-5 text-[15px] leading-relaxed">
            {s.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        </section>
      ))}

      <p className="border-border border-t pt-8">
        <Link href="/account#privacy" className="text-accent font-medium hover:underline">
          {t("requestCta")}
        </Link>
      </p>
    </article>
  );
}
