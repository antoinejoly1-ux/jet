"use client";

import { Paperclip, SendHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useRef, useState } from "react";
import { uploadFile } from "@/components/files/upload";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { idle, submitted, type FormState } from "@/lib/forms";

/** Message box: Enter sends, Shift+Enter adds a line; a PDF or photo can ride along. */
export function Composer({
  action,
  placeholder,
  resolveLabel,
  initialBody,
}: {
  action: (s: FormState, d: FormData) => Promise<FormState>;
  placeholder: string;
  /** Staff: a second button that sends and marks the conversation resolved. */
  resolveLabel?: string;
  /** Text to start from (« About invoice JTA-2026-0047: »), focused with the cursor at its end. */
  initialBody?: string;
}) {
  const t = useTranslations("messages");
  const tf = useTranslations("formErrors");
  const [file, setFile] = useState<{ id: string; name: string } | null>(null);
  const [state, formAction, pending] = useActionState(async (prev: FormState, data: FormData) => {
    const next = await action(prev, data);
    if (next.status === "success") setFile(null);
    return next;
  }, idle);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function onPick(picked: File | undefined) {
    if (!picked) return;
    setUploading(true);
    setUploadError(null);
    const result = await uploadFile(picked, "message");
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";
    if (!result.ok) {
      const code = result.state.status === "error" ? result.state.code : undefined;
      setUploadError(tf.has(code ?? "") ? tf(code!) : tf("upload_failed"));
      return;
    }
    setFile({ id: result.fileId, name: picked.name });
  }

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-2">
      <FormAlert state={state} />
      {uploadError ? <p className="text-danger text-sm font-medium">{uploadError}</p> : null}
      {file ? (
        <p className="bg-surface-muted inline-flex max-w-full items-center gap-2 self-start rounded-md py-1 pr-1 pl-3 text-sm">
          <Paperclip className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{file.name}</span>
          <button
            type="button"
            onClick={() => setFile(null)}
            className="hover:bg-surface inline-flex size-6 items-center justify-center rounded-full"
            aria-label={t("removeAttachment")}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </p>
      ) : null}
      <input type="hidden" name="attachmentFileId" value={file?.id ?? ""} />
      <div className="border-input-border bg-surface shadow-card focus-within:border-accent focus-within:ring-accent/15 flex items-end gap-1.5 rounded-xl border p-1.5 transition-[border-color,box-shadow] focus-within:ring-[3px]">
        <label className="hover:bg-surface-muted text-muted hover:text-text has-[:focus-visible]:ring-ring inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors has-[:focus-visible]:ring-2">
          <Paperclip className="size-[18px]" aria-hidden />
          <span className="sr-only">{t("attach")}</span>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            className="sr-only"
            onChange={(e) => onPick(e.target.files?.[0])}
          />
        </label>
        <label htmlFor="message-body" className="sr-only">
          {t("message")}
        </label>
        <textarea
          id="message-body"
          name="body"
          rows={1}
          placeholder={placeholder}
          defaultValue={state.status === "idle" ? (initialBody ?? "") : submitted(state, "body")}
          autoFocus={Boolean(initialBody)}
          onFocus={(e) => {
            const end = e.currentTarget.value.length;
            e.currentTarget.setSelectionRange(end, end);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          className="placeholder:text-faint [field-sizing:content] max-h-40 min-h-9 flex-1 resize-none bg-transparent px-1 py-1.5 text-base outline-none focus-visible:outline-none sm:py-2 sm:text-sm"
        />
        <Button type="submit" size="sm" disabled={pending || uploading} className="h-9 shrink-0 max-sm:w-9 max-sm:px-0">
          <SendHorizontal aria-hidden />
          <span className="sr-only sm:not-sr-only">{uploading ? t("uploading") : t("send")}</span>
        </Button>
      </div>
      <div className={`${resolveLabel ? "flex min-h-8" : "hidden sm:flex"} items-center justify-between gap-3`}>
        <p className="text-muted hidden px-1 text-xs sm:block">{t("enterHint")}</p>
        {resolveLabel ? (
          <Button type="submit" name="then" value="resolve" size="sm" variant="ghost" disabled={pending || uploading}>
            {resolveLabel}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
