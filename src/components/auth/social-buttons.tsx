"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { authClient } from "@/lib/auth/auth-client";

export type SocialButton = { provider: "google" | "microsoft" | "facebook"; ready: boolean };

const NAMES = { google: "Google", microsoft: "Microsoft", facebook: "Facebook" } as const;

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
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[19px]">
      <path
        fill="#0866FF"
        d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07z"
      />
      <path
        fill="#fff"
        d="M16.67 15.56l.53-3.49h-3.33V9.81c0-.96.47-1.89 1.96-1.89h1.51V4.95s-1.37-.24-2.68-.24c-2.74 0-4.54 1.67-4.54 4.7v2.66H7.08v3.49h3.04V24a12.1 12.1 0 003.75 0v-8.44h2.8z"
      />
    </svg>
  );
}

/** Google, Microsoft (Outlook) and Facebook, side by side. One without keys says so instead of failing. */
export function SocialButtons({ buttons, callbackURL }: { buttons: SocialButton[]; callbackURL: string }) {
  const t = useTranslations("auth");
  const [pending, setPending] = useState<string | null>(null);
  const [soon, setSoon] = useState<SocialButton["provider"] | null>(null);
  if (!buttons.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        {buttons.map(({ provider, ready }) => (
          <button
            key={provider}
            type="button"
            aria-label={t("continueWith", { provider: NAMES[provider] })}
            disabled={pending !== null}
            onClick={async () => {
              if (!ready) return setSoon(provider);
              setSoon(null);
              setPending(provider);
              await authClient.signIn.social({ provider, callbackURL });
            }}
            className="border-border bg-surface hover:bg-surface-muted focus-visible:ring-accent flex h-11 items-center justify-center gap-2 rounded-full border text-[13px] font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60"
          >
            <Mark provider={provider} />
            <span className="max-[359px]:sr-only">{NAMES[provider]}</span>
          </button>
        ))}
      </div>
      {soon ? (
        <p role="status" className="text-muted text-xs leading-relaxed">
          {t("providerSoon", { provider: NAMES[soon] })}
        </p>
      ) : null}
    </div>
  );
}
