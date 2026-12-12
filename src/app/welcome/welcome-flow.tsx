"use client";

import { ArrowLeft, ArrowRight, Check, Loader2, ShieldCheck } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { finishWelcomeAction, saveProfileAction } from "@/app/actions/profile";
import { AvatarPicker } from "@/components/account/avatar-picker";
import { LogoHorizontal } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { WelcomeAudience } from "@/lib/auth/welcome";
import { scenes, type Scene } from "@/lib/imagery";
import { cn } from "@/lib/utils";

const STEPS = ["welcome", "name", "tour", "team", "ready"] as const;
type Step = (typeof STEPS)[number];

/** What the platform holds for each kind of person, one photograph each. */
/**
 * What the platform holds for each kind of person. Each slide shows the real
 * screen it talks about (captured from the demo by scripts/capture-tour-shots.mjs),
 * over its photograph: on a desktop for the office, on a phone for the pilot.
 */
type Slide = { key: string; scene: Scene; shot: string; phone?: boolean; finance?: boolean };
const TOURS: Record<WelcomeAudience, Slide[]> = {
  owner: [
    { key: "live", scene: "cockpit", shot: "owner-live" },
    { key: "hours", scene: "rampDusk", shot: "owner-hours" },
    { key: "finances", scene: "cabinDoor", shot: "owner-finances", finance: true },
    { key: "flights", scene: "boarding", shot: "owner-flights" },
  ],
  staff: [
    { key: "todo", scene: "hangarBright", shot: "staff-todo" },
    { key: "fleet", scene: "hangar", shot: "staff-fleet" },
    { key: "ops", scene: "hangarCrew", shot: "staff-ops" },
    { key: "billing", scene: "terminal", shot: "staff-billing", finance: true },
  ],
  pilot: [
    { key: "report", scene: "cockpit", shot: "pilot-report", phone: true },
    { key: "receipts", scene: "pilot", shot: "pilot-receipts", phone: true },
    { key: "returned", scene: "hangarPilot", shot: "pilot-returned", phone: true },
  ],
  manager: [
    { key: "approved", scene: "terminal", shot: "manager-approved" },
    { key: "taxes", scene: "cabinDoor", shot: "manager-taxes" },
    { key: "results", scene: "rampDusk", shot: "manager-results" },
  ],
};

const STEP_SCENE: Record<Exclude<Step, "tour" | "ready">, Scene> = {
  welcome: "hangar",
  name: "cabinWindow",
  team: "hangarCrew",
};

export function WelcomeFlow({
  firstName: initialFirst,
  lastName: initialLast,
  locale: initialLocale,
  image,
  audience,
  needsTwoFactor,
  offerTwoFactor = false,
  seesFinances,
  aircraft,
  finalPhoto,
  team,
  contact,
}: {
  firstName: string;
  lastName: string;
  locale: "fr" | "en";
  image: string | null;
  audience: WelcomeAudience;
  /** Staff and pilots who still have to set up a sign-in code: the last step says so. */
  needsTwoFactor: boolean;
  /** Staff without a sign-in code where it isn't required: the last step recommends one, as a choice. */
  offerTwoFactor?: boolean;
  seesFinances: boolean;
  aircraft: { registration: string; model: string } | null;
  finalPhoto: StaticImageData;
  team: ReactNode;
  contact: ReactNode;
}) {
  const t = useTranslations("welcome");
  const router = useRouter();
  const [step, setStep] = useState<Step>("welcome");
  const [slide, setSlide] = useState(0);
  const [first, setFirst] = useState(initialFirst);
  const [last, setLast] = useState(initialLast);
  const [locale, setLocale] = useState(initialLocale);
  const [avatar, setAvatar] = useState<string | null>(image);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const tour = TOURS[audience].filter((s) => !s.finance || seesFinances);
  /** The team and pilots work with the people shown; owners and managers are served by them. */
  const colleague = audience === "staff" || audience === "pilot";
  const tk = (key: string) => (audience === "owner" ? key : `${key}${audience[0]!.toUpperCase()}${audience.slice(1)}`);
  const index = STEPS.indexOf(step);
  const go = (to: Step) => {
    setError(null);
    setStep(to);
    window.scrollTo({ top: 0 });
  };
  const next = () => go(STEPS[Math.min(STEPS.length - 1, index + 1)]!);
  const back = () => (step === "tour" && slide > 0 ? setSlide((s) => s - 1) : go(STEPS[Math.max(0, index - 1)]!));

  // Arrow keys move through the tour's slides.
  useEffect(() => {
    if (step !== "tour") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === "ArrowRight") setSlide((s) => Math.min(tour.length - 1, s + 1));
      if (e.key === "ArrowLeft") setSlide((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, tour.length]);

  const photo: StaticImageData =
    step === "tour" ? scenes[tour[slide]!.scene] : step === "ready" ? finalPhoto : scenes[STEP_SCENE[step]];

  function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (!first.trim()) {
      setError(t("name.required"));
      return;
    }
    startTransition(async () => {
      const result = await saveProfileAction({ firstName: first, lastName: last, locale });
      if (result.status === "error") setError(t("name.failed"));
      else next();
    });
  }

  function chooseLocale(l: "fr" | "en") {
    setLocale(l);
    // The whole tour switches language at once.
    startTransition(async () => {
      await saveProfileAction({ firstName: first || initialFirst || "—", lastName: last, locale: l });
      router.refresh();
    });
  }

  return (
    <div className="bg-surface text-text flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* The photograph: a rounded panel to the right of the content on desktop, a band on top on phones. */}
      <div
        className={cn(
          "relative overflow-hidden lg:sticky lg:order-2",
          // On a phone the band shrinks on the steps with a form or a list, so their button stays in view.
          step === "welcome" || step === "ready" ? "h-[30vh] min-h-52" : "h-[20vh] min-h-40",
          "lg:top-0 lg:m-3 lg:h-[calc(100dvh-1.5rem)] lg:min-h-0 lg:rounded-2xl",
        )}
      >
        <div className="absolute inset-0">
          <Image
            key={photo.src}
            src={photo}
            alt=""
            fill
            priority
            // The panel is taller than it is wide: a landscape photo is cropped to fill its height.
            sizes="(min-width: 1024px) 180vh, 100vw"
            placeholder="blur"
            className="animate-photo-in object-cover"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" aria-hidden />
        {step === "tour" ? <TourShot slide={tour[slide]!} /> : null}
        {step === "tour" ? (
          <p
            key={slide}
            className="animate-rise absolute inset-x-6 bottom-5 text-white sm:bottom-6 lg:inset-x-10 lg:bottom-10"
          >
            <span className="block max-w-sm text-lg leading-snug font-normal tracking-[-0.01em] lg:text-2xl">
              {t(`tour.${tour[slide]!.key}.caption`)}
            </span>
          </p>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col px-5 py-5 sm:px-10 lg:min-h-dvh lg:px-14 xl:px-20">
        <header className="hidden min-h-11 items-center lg:flex">
          <LogoHorizontal className="text-text h-[18px] w-auto" title="Univair Management" />
        </header>
        {/* Progress: the step in words, thin segments, and "Passer" straight to the end. */}
        <div className="mx-auto flex w-full max-w-md items-center gap-4 lg:mt-10">
          <p aria-hidden className="text-muted shrink-0 text-[13px] font-medium tabular-nums">
            {t("progress", { n: index + 1, total: STEPS.length })}
          </p>
          <ol className="flex flex-1 gap-1" aria-label={t("progress", { n: index + 1, total: STEPS.length })}>
            {STEPS.map((s, i) => (
              <li
                key={s}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors duration-500",
                  i <= index ? "bg-accent" : "bg-surface-muted",
                )}
              />
            ))}
          </ol>
          {/* Not on the name step: skipping there would silently drop what was typed. */}
          {step !== "welcome" && step !== "name" && step !== "ready" ? (
            <button
              type="button"
              onClick={() => go("ready")}
              className="text-muted hover:text-text -my-2 h-11 shrink-0 px-2 text-sm"
            >
              {t("skip")}
            </button>
          ) : null}
        </div>

        <div
          key={step}
          className="animate-rise mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8 lg:py-12"
        >
          {step === "welcome" ? (
            <div className="max-w-md">
              <p className="text-accent text-sm font-medium">{t("welcome.eyebrow")}</p>
              <h1 className="mt-3 text-[34px] leading-[1.12] font-normal tracking-[-0.02em] sm:text-[40px]">
                {t(tk("welcome.title") as "welcome.title", { name: initialFirst })}
              </h1>
              <p className="text-muted mt-4 text-base leading-relaxed">{t(tk("welcome.body") as "welcome.body")}</p>
              <p className="text-muted mt-3 text-sm">{t("welcome.time")}</p>
              <Button className="mt-8 w-full sm:w-auto" size="lg" onClick={next}>
                {t("welcome.start")}
                <ArrowRight aria-hidden />
              </Button>
            </div>
          ) : null}

          {step === "name" ? (
            <form onSubmit={saveName} className="flex max-w-md flex-col gap-6" noValidate>
              <div>
                <p className="text-accent text-sm font-medium">{t("name.eyebrow")}</p>
                <h1 className="mt-3 text-[28px] leading-tight font-normal tracking-[-0.01em]">{t("name.title")}</h1>
                <p className="text-muted mt-2 text-[15px] leading-relaxed">{t("name.body")}</p>
              </div>
              {/* The face first: the team will recognize them. A photo is optional. */}
              <AvatarPicker
                initialImage={avatar}
                initials={`${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase()}
                onSaved={setAvatar}
                size="md"
                align="start"
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  id="firstName"
                  label={t("name.first")}
                  value={first}
                  onChange={(e) => setFirst(e.target.value)}
                  autoComplete="given-name"
                  autoFocus
                  required
                  error={error ?? undefined}
                />
                <Field
                  id="lastName"
                  label={t("name.last")}
                  value={last}
                  onChange={(e) => setLast(e.target.value)}
                  autoComplete="family-name"
                />
              </div>
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium">{t("name.language")}</legend>
                <div className="track h-10">
                  {(["fr", "en"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={locale === l}
                      onClick={() => chooseLocale(l)}
                      className="text-muted aria-pressed:accent-fill h-full rounded-full px-4 text-sm font-medium transition-colors"
                    >
                      {l === "fr" ? "Français" : "English"}
                    </button>
                  ))}
                </div>
              </fieldset>
              <Nav onBack={back} pending={pending} submit label={t("continue")} backLabel={t("back")} />
            </form>
          ) : null}

          {step === "tour" ? (
            <div className="flex max-w-md flex-col gap-8">
              <div key={slide} className="animate-rise">
                <p className="text-accent text-sm font-medium">{t(colleague ? "tour.eyebrowStaff" : "tour.eyebrow")}</p>
                <h1 className="mt-3 text-[28px] leading-tight font-normal tracking-[-0.01em]">
                  {t(`tour.${tour[slide]!.key}.title`)}
                </h1>
                <p className="text-muted mt-2 text-[15px] leading-relaxed">{t(`tour.${tour[slide]!.key}.body`)}</p>
                <ul className="border-border mt-6 flex flex-col gap-3 border-t pt-5">
                  {(["a", "b"] as const).map((k) => (
                    <li key={k} className="flex items-start gap-3 text-sm">
                      <span className="bg-accent-soft text-accent mt-px flex size-5 shrink-0 items-center justify-center rounded-full">
                        <Check className="size-3" strokeWidth={2} aria-hidden />
                      </span>
                      {t(`tour.${tour[slide]!.key}.${k}`)}
                    </li>
                  ))}
                </ul>
              </div>
              <Nav
                onBack={back}
                onNext={() => (slide < tour.length - 1 ? setSlide((s) => s + 1) : next())}
                label={slide < tour.length - 1 ? t("next") : t("continue")}
                backLabel={t("back")}
              />
            </div>
          ) : null}

          {step === "team" ? (
            <div className="flex flex-col gap-8">
              <div>
                <p className="text-accent text-sm font-medium">{t(colleague ? "team.eyebrowStaff" : "team.eyebrow")}</p>
                <h1 className="mt-3 text-[28px] leading-tight font-normal tracking-[-0.01em]">
                  {t(colleague ? "team.titleStaff" : "team.title")}
                </h1>
                <p className="text-muted mt-2 text-[15px] leading-relaxed">
                  {t(colleague ? "team.bodyStaff" : "team.body")}
                </p>
              </div>
              {team}
              {colleague ? null : (
                <div className="flex flex-col gap-3">
                  {contact}
                  <p className="text-muted text-sm">{t("team.inApp")}</p>
                </div>
              )}
              <Nav onBack={back} onNext={next} label={t("continue")} backLabel={t("back")} />
            </div>
          ) : null}

          {step === "ready" ? (
            <form action={finishWelcomeAction} className="flex max-w-md flex-col gap-8">
              <div className="border-surface ring-border relative size-20 overflow-hidden rounded-full border-2 ring-1">
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar} alt="" className="size-full object-cover" />
                ) : (
                  <span className="bg-surface-muted flex size-full items-center justify-center text-2xl font-medium">
                    {`${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase()}
                  </span>
                )}
              </div>
              <div>
                <p className="text-accent text-sm font-medium">{t("ready.eyebrow")}</p>
                <h1 className="mt-3 text-[34px] leading-[1.12] font-normal tracking-[-0.02em] sm:text-[40px]">
                  {t("ready.title", { name: first || initialFirst })}
                </h1>
                <p className="text-muted mt-4 text-base leading-relaxed">
                  {needsTwoFactor
                    ? t("ready.bodySecurity")
                    : audience === "owner" && aircraft
                      ? t("ready.bodyAircraft", { registration: aircraft.registration })
                      : t(tk("ready.body") as "ready.body")}
                </p>
                {offerTwoFactor && !needsTwoFactor ? (
                  <p className="text-muted mt-3 text-sm leading-relaxed">{t("ready.securityOptional")}</p>
                ) : null}
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <EnterButton label={needsTwoFactor ? t("ready.secure") : t(tk("ready.enter") as "ready.enter")} />
                {audience === "owner" && aircraft ? (
                  <Button type="submit" name="then" value="request" variant="outline" size="lg">
                    {t("ready.request")}
                  </Button>
                ) : null}
                {offerTwoFactor && !needsTwoFactor ? (
                  <Button type="submit" name="then" value="secure" variant="outline" size="lg">
                    <ShieldCheck aria-hidden />
                    {t("ready.secure")}
                  </Button>
                ) : null}
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Nav({
  onBack,
  onNext,
  label,
  backLabel,
  pending = false,
  submit = false,
  quiet = false,
}: {
  onBack: () => void;
  onNext?: () => void;
  label: string;
  backLabel: string;
  pending?: boolean;
  submit?: boolean;
  quiet?: boolean;
}) {
  return (
    // On a phone the buttons stay at the foot of the screen, clear of the home indicator.
    <div className="bg-surface sticky bottom-0 z-10 -mx-5 flex items-center gap-3 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:pt-2 sm:pb-0 sm:backdrop-blur-none">
      <Button type="button" variant="outline" size="icon" className="size-10" onClick={onBack} aria-label={backLabel}>
        <ArrowLeft aria-hidden />
      </Button>
      <Button
        type={submit ? "submit" : "button"}
        variant={quiet ? "secondary" : "primary"}
        className="h-10 flex-1 px-5 sm:flex-none"
        onClick={onNext}
        disabled={pending}
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {label}
        {pending ? null : <ArrowRight aria-hidden />}
      </Button>
    </div>
  );
}

function EnterButton({ label }: { label: string }) {
  const [entering, setEntering] = useState(false);
  return (
    <Button type="submit" size="lg" onClick={() => setEntering(true)} className="w-full sm:w-auto">
      {entering ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {label}
      {entering ? null : <ArrowRight aria-hidden />}
    </Button>
  );
}

/**
 * The real screen the slide talks about, framed like the window it lives in:
 * a browser on a desktop, a phone for the pilot's side. On a phone's short band
 * it fills the band, top first.
 */
function TourShot({ slide }: { slide: Slide }) {
  // Captured in each language (scripts/capture-tour-shots.mjs), so the screen reads like the caption.
  const locale = useLocale() === "fr" ? "fr" : "en";
  const src = `/images/tour/${locale}/${slide.shot}.jpg`;
  return (
    <div key={slide.shot} className="animate-photo-in absolute inset-0 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-md" aria-hidden />
      {/* Phone band: the screen itself, cropped to its top. */}
      <div className="absolute inset-x-4 top-14 bottom-0 overflow-hidden rounded-t-xl shadow-2xl lg:hidden">
        <Image src={src} alt="" fill sizes="100vw" className="object-cover object-top" />
      </div>
      {/* Desktop: the screen in its frame, centred above the caption. */}
      <div
        className={cn(
          "relative hidden -translate-y-8 lg:block",
          slide.phone ? "aspect-[390/844] h-[66%]" : "aspect-[1440/900] w-[90%]",
        )}
      >
        <div
          className={cn(
            "border-glass-line bg-background absolute inset-0 overflow-hidden border shadow-2xl",
            slide.phone ? "border-text rounded-[34px] border-[6px]" : "rounded-xl",
          )}
        >
          {slide.phone ? null : (
            <div className="bg-surface-muted flex h-6 items-center gap-1.5 px-3" aria-hidden>
              <span className="bg-muted/40 size-2 rounded-full" />
              <span className="bg-muted/40 size-2 rounded-full" />
              <span className="bg-muted/40 size-2 rounded-full" />
            </div>
          )}
          <div className={cn("relative", slide.phone ? "h-full" : "h-[calc(100%-1.5rem)]")}>
            <Image src={src} alt="" fill sizes="(min-width: 1024px) 45vw, 1px" className="object-cover object-top" />
          </div>
        </div>
      </div>
    </div>
  );
}
