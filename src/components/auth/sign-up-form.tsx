"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatedIcon } from "@/components/animated-icons/AnimatedIcon";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { authClient } from "@/lib/auth/auth-client";
import { AuthHeading, EmailEntry, FinePrint, OrDivider } from "./email-entry";
import { SocialButtons, type SocialButton } from "./social-buttons";
import { PasswordField } from "./password-field";

export function SignUpForm({
  next,
  social,
  defaultEmail,
}: {
  next: string;
  /** Google, Microsoft (Outlook), Apple: the ones this deployment offers. */
  social: SocialButton[];
  defaultEmail?: string;
}) {
  const t = useTranslations("auth");
  const [error, setError] = useState<string | null>(null);
  const [tooShort, setTooShort] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  /** What was typed, kept so « Recommencer » brings it back to fix the address. */
  const [typed, setTyped] = useState({ name: "", email: defaultEmail ?? "" });
  const [pending, setPending] = useState(false);
  const invited = Boolean(defaultEmail);
  /** Providers first; email opens into an address field, then asks for a name and a password. */
  const [step, setStep] = useState<"choose" | "email" | "details">(
    invited ? "details" : social.length ? "choose" : "email",
  );
  const emailInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (step === "email") emailInput.current?.focus();
    if (step === "details" && !invited) nameInput.current?.focus();
  }, [step, invited]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = typed.email.trim();
    if (step !== "details") {
      if (!email.includes("@")) {
        setError(t("errors.emailRequired"));
        emailInput.current?.focus();
        return;
      }
      setError(null);
      setStep("details");
      return;
    }
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setTyped({ name, email });
    if (!name || !email) {
      setError(t("errors.fillAll"));
      return;
    }
    setError(null);
    setTooShort(password.length < 10);
    if (password.length < 10) return;
    setPending(true);
    const { error } = await authClient.signUp.email({ name, email, password, callbackURL: next });
    setPending(false);
    if (error) setError(error.code === "USER_ALREADY_EXISTS" ? t("errors.emailTaken") : t("errors.generic"));
    else setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <span className="bg-accent/10 text-accent flex size-12 items-center justify-center rounded-full">
          <AnimatedIcon name="mail" size={22} />
        </span>
        <h1 className="text-[28px] leading-tight font-normal tracking-[-0.01em]">{t("checkInboxTitle")}</h1>
        <p className="text-muted text-[15px] leading-relaxed">{t("checkInboxBody", { email: sentTo })}</p>
        <p className="text-muted text-sm">
          {t("wrongAddress")}{" "}
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="text-accent -my-3 inline-block py-3 font-semibold hover:underline"
          >
            {t("startOver")}
          </button>
        </p>
        <Link href="/sign-in" className="text-accent -my-3 self-start py-3 text-sm font-semibold hover:underline">
          {t("backToSignIn")}
        </Link>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading lead={t("signUpLead")} strong={t("signUpStrong")} />
      {error ? (
        <div className="mb-5">
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : null}
      <div className="flex flex-col gap-3.5">
        {invited ? null : (
          <>
            <SocialButtons buttons={social} callbackURL={next} />
            {social.length ? <OrDivider /> : null}
          </>
        )}
        <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
          <EmailEntry
            open={step !== "choose"}
            onOpen={() => setStep("email")}
            value={typed.email}
            onChange={(email) => setTyped((was) => ({ ...was, email }))}
            inputRef={emailInput}
            arrow={step === "email"}
            hint={!social.length && step === "email" ? t("emailOnlyHintSignUp") : undefined}
          />
          {step === "details" ? (
            <div className="animate-rise flex flex-col gap-5">
              <Field
                id="name"
                name="name"
                autoComplete="name"
                label={t("name")}
                ref={nameInput}
                defaultValue={typed.name}
                required
              />
              <PasswordField
                id="password"
                name="password"
                autoComplete="new-password"
                label={t("password")}
                hint={t("passwordHint")}
                error={tooShort ? t("errors.passwordTooShort") : undefined}
                required
              />
              <Button type="submit" size="lg" disabled={pending}>
                {pending ? t("creating") : t("createAccount")}
              </Button>
            </div>
          ) : null}
        </form>
      </div>
      <FinePrint>
        <p>
          {t.rich(invited ? "finePrintInvited" : "finePrintSignUp", {
            privacy: (chunks) => (
              <Link href="/privacy" className="hover:text-text underline underline-offset-2">
                {chunks}
              </Link>
            ),
          })}
        </p>
        <p>
          {t("haveAccount")}{" "}
          <Link
            href={`/sign-in?next=${encodeURIComponent(next)}`}
            className="text-accent -my-3 inline-block py-3 font-semibold hover:underline"
          >
            {t("signIn")}
          </Link>
        </p>
      </FinePrint>
    </div>
  );
}
