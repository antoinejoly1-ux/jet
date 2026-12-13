"use client";

import { Check, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * The hero's corner action. On a phone it opens the share sheet; elsewhere it copies the link.
 * Without a url (the passenger's page) it shares the page itself, which is the private link.
 */
export function ShareLinkButton({ url, title }: { url?: string; title: string }) {
  const t = useTranslations("confirmation.hero");
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const link = url ?? window.location.href;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title, url: link }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(link).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button type="button" variant="secondary" size="sm" onClick={share} className="h-9 px-3.5">
      {copied ? <Check aria-hidden /> : <Link2 aria-hidden />}
      <span aria-live="polite">
        {copied ? (
          t("copied")
        ) : (
          <>
            <span className="sm:hidden">{t("shareShort")}</span>
            <span className="hidden sm:inline">{t("share")}</span>
          </>
        )}
      </span>
    </Button>
  );
}
