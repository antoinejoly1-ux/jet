"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/auth-client";
import { fullPageLoad } from "@/lib/full-page-load";
import { AuthHeading, EmailEntry, FinePrint, OrDivider } from "./email-entry";
import { SocialButtons, type SocialButton } from "./social-buttons";
import { PasswordField } from "./password-field";

/** The address last used to sign in on this device, so returning people only type their password. */
const LAST_EMAIL = "um:last-email";

/** Why someone landed here: a link that no longer works, or a password just changed. */
export type SignInNotice = "linkUsed" | "linkExpired" | "resetDone";

function readLastEmail(): string | null {
  try {
    return localStorage.getItem(LAST_EMAIL);
  } catch {
    return null;
  }
}
const noSubscription = () => () => {};

/**
 * Google, Outlook and Apple first; email is the quiet way in below them. It opens into an
 * address field, then asks for the password, with a one-click link by email as the other choice.
 * A deployment without provider keys shows only the email field, open and ready.
 */
export function SignInForm({
  next,
  social,
  defaultEmail,
  notice: arrival = null,
}: {
  next: string;
  /** Google, Microsoft (Outlook), Apple: the ones this deployment offers. */
  social: SocialButton[];
  defaultEmail?: string;
  notice?: SignInNotice | null;
}) {
  const t = useTranslations("auth");
  const router = useRouter();
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  // Someone who used email here before finds the field open with their address in it.
  const last = useSyncExternalStore(noSubscription, readLastEmail, () => null);
  const [chosen, setStep] = useState<"choose" | "email" | "password" | null>(
    defaultEmail ? "password" : arrival ? "email" : null,
  );
  // With no provider configured, email is the only way in: its field is open from the start.
  const emailOnly = social.length === 0;
  const step = chosen ?? (last || emailOnly ? "email" : "choose");
  const [typed, setEmail] = useState<string | null>(defaultEmail ?? null);
  const email = typed ?? last ?? "";
  const [error, setError] = useState<string | null>(
    arrival === "linkUsed" ? t("errors.linkUsed") : arrival === "linkExpired" ? t("errors.linkExpired") : null,
  );
  const [notice, setNotice] = useState<string | null>(arrival === "resetDone" ? t("resetSuccess") : null);
  const [pending, setPending] = useState<"password" | "link" | null>(null);

  // Each step puts the cursor where the next thing is typed.
  useEffect(() => {
    if (step === "email") emailInput.current?.focus();
    if (step === "password") passwordInput.current?.focus();
  }, [step]);

  const typedEmail = () => email.trim();
  const remember = (address: string) => {
    try {
      localStorage.setItem(LAST_EMAIL, address);
    } catch {}
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = typedEmail();
    if (step !== "password") {
      if (!address.includes("@")) {
        setError(t("errors.emailRequired"));
        emailInput.current?.focus();
        return;
      }
      setError(null);
      setStep("password");
      return;
    }
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    if (!address || !password) {
      setError(t("errors.fillBoth"));
      return;
    }
    setPending("password");
    setError(null);
    setNotice(null);
    const { data, error } = await authClient.signIn.email({ email: address, password, callbackURL: next });
    setPending(null);
    if (error) {
      setError(error.status === 403 ? t("errors.unverified") : t("errors.invalidCredentials"));
      return;
    }
    remember(address);
    // Accounts with 2FA continue to the code screen, then to where they were going.
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      fullPageLoad(`/two-factor?next=${encodeURIComponent(next)}`);
      return;
    }
    fullPageLoad(next);
  }

  async function onMagicLink() {
    const address = typedEmail();
    if (!address) {
      setError(t("errors.emailRequired"));
      emailInput.current?.focus();
      return;
    }
    setPending("link");
    setError(null);
    setNotice(null);
    // A used or expired link comes back to this screen, which then says so.
    const { error } = await authClient.signIn.magicLink({
      email: address,
      callbackURL: next,
      errorCallbackURL: `/sign-in?link=magic&next=${encodeURIComponent(next)}`,
    });
    setPending(null);
    if (error) setError(t("errors.generic"));
    else {
      remember(address);
      setNotice(t("magicLinkSent", { email: address }));
    }
  }

  return (
    <div>
      <AuthHeading lead={t("signInLead")} strong={t("signInStrong")} />
      {error || notice ? (
        <div className="mb-5 flex flex-col gap-2">
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {notice ? <Alert tone="success">{notice}</Alert> : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-3.5">
        <SocialButtons buttons={social} callbackURL={next} />
        {social.length ? <OrDivider /> : null}
        <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
          <EmailEntry
            open={step !== "choose"}
            onOpen={() => setStep("email")}
            value={email}
            onChange={setEmail}
            inputRef={emailInput}
            arrow={step === "email"}
            hint={emailOnly && step === "email" ? t("emailOnlyHint") : undefined}
          />
          {step === "password" ? (
            <div className="animate-rise flex flex-col gap-5">
              <PasswordField
                id="password"
                name="password"
                autoComplete="current-password"
                label={t("password")}
                ref={passwordInput}
                required
                aside={
                  <Link
                    href="/forgot-password"
                    onClick={(e) => {
                      // Carries the typed address over, so it isn't typed twice.
                      const address = typedEmail();
                      if (!address) return;
                      e.preventDefault();
                      router.push(`/forgot-password?email=${encodeURIComponent(address)}`);
                    }}
                    className="text-accent -my-3.5 inline-block py-3.5 text-xs font-medium hover:underline"
                  >
                    {t("forgotPassword")}
                  </Link>
                }
              />
              <Button type="submit" size="lg" disabled={pending !== null}>
                {pending === "password" ? t("signingIn") : t("signIn")}
              </Button>
              <button
                type="button"
                onClick={onMagicLink}
                disabled={pending !== null}
                className="text-muted hover:text-text -my-2 self-center py-2 text-sm font-medium underline-offset-4 hover:underline disabled:opacity-60"
              >
                {pending === "link" ? t("sending") : t("emailMeALink")}
              </button>
            </div>
          ) : null}
        </form>
      </div>
      <FinePrint>
        <p>
          {t.rich("finePrintSignIn", {
            privacy: (chunks) => (
              <Link href="/privacy" className="hover:text-text underline underline-offset-2">
                {chunks}
              </Link>
            ),
          })}
        </p>
        <p>
          {t("noAccount")}{" "}
          <Link
            href={`/sign-up?next=${encodeURIComponent(next)}`}
            className="text-accent -my-3 inline-block py-3 font-semibold hover:underline"
          >
            {t("createAccount")}
          </Link>
        </p>
      </FinePrint>
    </div>
  );
}
