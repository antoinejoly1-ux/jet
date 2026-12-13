"use client";

import { Check, Copy, Link2, Mail, MessageSquareText, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Copies `value`, and says so for two seconds. */
export function CopyButton({
  value,
  label,
  done,
  className,
}: {
  value: string;
  label: string;
  done: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(value).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{copied ? done : label}</span>
    </Button>
  );
}

/**
 * The owner's link for their passengers: the phone's own share sheet where there is one,
 * else copy; email and text message as plain links, prefilled.
 */
export function ShareCard({ url, city, date }: { url: string; city: string; date: string }) {
  const t = useTranslations("confirmation.share");
  const [copied, setCopied] = useState(false);
  const subject = t("subject", { city, date });
  const message = t("message", { city, date, url });

  const copy = async () => {
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const send = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: subject, text: message, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy();
  };

  return (
    <section
      aria-labelledby="share-title"
      className="bg-surface border-border shadow-float rounded-2xl border p-5 sm:p-6"
    >
      <div className="flex items-start gap-3.5">
        <span className="accent-fill flex size-10 shrink-0 items-center justify-center rounded-xl" aria-hidden>
          <Send className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 id="share-title" className="text-[15px] font-semibold tracking-[-0.01em]">
            {t("title")}
          </h2>
          <p className="text-muted mt-0.5 text-sm leading-relaxed">{t("body")}</p>
        </div>
      </div>
      <div className="border-border bg-background mt-4 flex items-center gap-2 rounded-xl border p-1.5 pl-3">
        <Link2 className="text-faint size-4 shrink-0" aria-hidden />
        <input
          readOnly
          value={url}
          aria-label={t("title")}
          onFocus={(e) => e.currentTarget.select()}
          className="text-muted min-w-0 flex-1 truncate bg-transparent text-[13px] outline-none"
        />
        <Button type="button" size="sm" variant="secondary" onClick={copy} className="shrink-0">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
        <Button type="button" onClick={send}>
          <Send aria-hidden />
          {t("send")}
        </Button>
        <Button asChild variant="secondary">
          <a href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}>
            <Mail aria-hidden />
            {t("email")}
          </a>
        </Button>
        <Button asChild variant="secondary">
          <a href={`sms:?&body=${encodeURIComponent(message)}`}>
            <MessageSquareText aria-hidden />
            {t("sms")}
          </a>
        </Button>
      </div>
      <p className="text-faint mt-3 text-xs">{t("expires")}</p>
    </section>
  );
}
