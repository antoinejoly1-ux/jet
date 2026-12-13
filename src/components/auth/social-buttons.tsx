"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { authClient } from "@/lib/auth/auth-client";

export type SocialButton = { provider: "google" | "microsoft" | "apple"; ready: boolean };

/** Microsoft shows as Outlook: the name owners know their mailbox by. It covers Hotmail and Microsoft 365 too. */
const NAMES = { google: "Google", microsoft: "Outlook", apple: "Apple" } as const;

/** Each provider's own mark, in its brand colours (the one place colours aren't tokens). */
function Mark({ provider }: { provider: SocialButton["provider"] }) {
  if (provider === "google")
    return (
      <svg viewBox="0 0 24 24" aria-hidden className="size-[18px]">
        <path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
        />
      </svg>
    );
  if (provider === "microsoft")
    return (
      <svg viewBox="0 0 24 24" aria-hidden className="size-[17px]">
        <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
        <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
        <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
        <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
      </svg>
    );
  // Apple's mark is drawn in the text colour, as Apple asks: black on light, white on dark.
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="-mt-0.5 size-[19px]" fill="currentColor">
      <path d="M16.37 12.73c-.02-2.3 1.88-3.41 1.97-3.46-1.07-1.57-2.74-1.78-3.33-1.8-1.42-.14-2.77.84-3.49.84-.72 0-1.83-.82-3.01-.8-1.55.02-2.98.9-3.78 2.29-1.61 2.8-.41 6.94 1.16 9.21.77 1.11 1.68 2.36 2.88 2.31 1.16-.05 1.59-.75 2.99-.75 1.4 0 1.79.75 3.01.72 1.24-.02 2.03-1.13 2.79-2.25.88-1.29 1.24-2.54 1.26-2.6-.03-.01-2.42-.93-2.45-3.71zM14.08 5.98c.64-.77 1.07-1.85.95-2.92-.92.04-2.03.61-2.69 1.38-.59.68-1.11 1.78-.97 2.83 1.02.08 2.07-.52 2.71-1.29z" />
    </svg>
  );
}

/**
 * Google, Outlook (Microsoft) and Apple, one full-width button each: the way in we suggest
 * first, since the password stays with the provider. A provider not set up yet still shows;
 * pressing it says so and points to email, instead of failing.
 */
export function SocialButtons({ buttons, callbackURL }: { buttons: SocialButton[]; callbackURL: string }) {
  const t = useTranslations("auth");
  const [pending, setPending] = useState<string | null>(null);
  const [notReady, setNotReady] = useState<SocialButton["provider"] | null>(null);
  if (!buttons.length) return null;
  return (
    <div className="flex flex-col gap-2.5">
      {buttons.map(({ provider, ready }) => (
        <button
          key={provider}
          type="button"
          disabled={pending !== null}
          aria-busy={pending === provider}
          onClick={async () => {
            if (!ready) {
              setNotReady(provider);
              return;
            }
            setNotReady(null);
            setPending(provider);
            const { error } = await authClient.signIn.social({ provider, callbackURL });
            if (error) setPending(null);
          }}
          className="border-border bg-surface hover:bg-surface-muted focus-visible:ring-accent flex h-12 w-full items-center justify-center gap-3 rounded-xl border text-[15px] font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60"
        >
          <Mark provider={provider} />
          {t("continueWith", { provider: NAMES[provider] })}
        </button>
      ))}
      <p role="status" className="text-muted min-h-0 text-center text-[13px] leading-5 empty:hidden">
        {notReady ? t("socialSoon", { provider: NAMES[notReady] }) : null}
      </p>
    </div>
  );
}
