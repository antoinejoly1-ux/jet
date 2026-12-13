"use client";

import { Check, Copy, Link2, Mail, MessageSquareText, Share } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const noop = () => () => {};

/**
 * The owner's link for their passengers, as Mercury shares an invoice: the link in a field,
 * copy it in one click, or hand it to the phone's share sheet, an email or a text, prefilled.
 */
export function ShareCard({ url, city, date }: { url: string; city: string; date: string }) {
  const t = useTranslations("confirmation.share");
  const [copied, setCopied] = useState(false);
  const subject = t("subject", { city, date });
  const message = t("message", { city, date, url });

  // The phone's own share sheet, where the browser has one (none while rendering on the server).
  const canShare = useSyncExternalStore(
    noop,
    () => typeof navigator.share === "function",
    () => false,
  );

  const copy = async () => {
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section aria-labelledby="share-title" className="bg-surface border-border shadow-card rounded-xl border p-5">
      <CardHeader id="share-title" title={t("title")} description={t("body")} className="mb-4" />
      <label className="text-muted text-xs" htmlFor="share-link">
        {t("link")}
      </label>
      <Input
        id="share-link"
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="text-muted mt-1 truncate sm:text-[13px]"
      />
      <div className="mt-3 flex flex-col gap-2">
        <Button type="button" className="w-full" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
        </Button>
        <div className="grid grid-cols-2 gap-2">
          {canShare ? (
            <Button
              type="button"
              variant="secondary"
              className="col-span-2"
              onClick={() => navigator.share({ title: subject, text: message, url }).catch(() => undefined)}
            >
              <Share aria-hidden />
              {t("send")}
            </Button>
          ) : null}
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
      </div>
      <p className="text-muted mt-3 text-[13px]">{t("expires")}</p>
    </section>
  );
}

/**
 * The private link in the confirmation's top corner: the phone's share sheet where there is
 * one, else copied in one click.
 */
export function ShareLinkButton({ url, city, date }: { url: string; city: string; date: string }) {
  const t = useTranslations("confirmation");
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(
    noop,
    () => typeof navigator.share === "function",
    () => false,
  );
  const subject = t("share.subject", { city, date });
  const message = t("share.message", { city, date, url });
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="shrink-0"
      onClick={async () => {
        if (canShare) {
          await navigator.share({ title: subject, text: message, url }).catch(() => undefined);
          return;
        }
        await navigator.clipboard.writeText(url).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check aria-hidden /> : <Link2 aria-hidden />}
      <span aria-live="polite">{copied ? t("linkCopied") : t("shareLink")}</span>
    </Button>
  );
}
