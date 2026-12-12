"use client";

import { AlertTriangle, CalendarCheck2, Info, Minus, Plus, Wrench, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  createContext,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SVGProps,
} from "react";
import { checkRequestDatesAction, requestFlightAction, type DateNote } from "@/app/actions/flight-requests";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { SelectField } from "@/components/ui/select";
import { TextareaField } from "@/components/ui/textarea";
import { idle, submitted, type FormState } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { AirportField } from "./airport-field";

export type RequestableShare = {
  id: string;
  label: string;
  /** Where the aircraft is based, to start the departure there. */
  homeBase: string | null;
  homeBaseLabel: string;
};

/** A request to change (with its id) or to start again from (without). */
export type RequestPrefill = {
  id?: string;
  shareId: string;
  from: string;
  to: string;
  date: string;
  time: string | null;
  returnDate: string | null;
  returnTime?: string | null;
  passengers: number;
  notes: string | null;
};

type Open = (opts?: { date?: string; request?: RequestPrefill }) => void;
const RequestFlightContext = createContext<Open | null>(null);

/** Opens the sheet from anywhere on the Client side; null when this person can't request (read-only, view-as). */
export const useRequestFlight = () => useContext(RequestFlightContext);

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * "Request a flight": where, when, how many, in one sheet (a bottom sheet on
 * phones, a dialog on wider screens). It posts a structured message to
 * dispatch, who plan the flight from it and confirm. The same sheet changes a
 * request that is still waiting.
 */
export function RequestFlightProvider({ shares, children }: { shares: RequestableShare[]; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<{ key: number; date?: string; request?: RequestPrefill }>({ key: 0 });
  const open: Open = (opts) => {
    setSession((s) => ({ key: s.key + 1, date: opts?.date, request: opts?.request }));
    dialog.current?.showModal();
  };
  // Arriving with ?request=1 (from the welcome tour) opens the sheet right away.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("request") !== "1" || !shares.length) return;
    url.searchParams.delete("request");
    window.history.replaceState(null, "", url);
    dialog.current?.showModal();
  }, [shares.length]);
  return (
    <RequestFlightContext.Provider value={shares.length ? open : null}>
      {children}
      {shares.length ? (
        <dialog
          ref={dialog}
          aria-labelledby="request-flight-title"
          className="bg-surface text-text border-border shadow-float fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border p-0 backdrop:bg-black/40 backdrop:backdrop-blur-[2px] sm:inset-0 sm:m-auto sm:max-h-[min(860px,92dvh)] sm:max-w-[560px] sm:rounded-2xl"
          onClick={(e) => {
            // A click on the backdrop (the dialog itself, outside the panel) closes it.
            if (e.target === dialog.current) dialog.current?.close();
          }}
        >
          <RequestFlightForm
            key={session.key}
            shares={shares}
            initialDate={session.date}
            request={session.request}
            onClose={() => dialog.current?.close()}
          />
        </dialog>
      ) : null}
    </RequestFlightContext.Provider>
  );
}

const NOTE_ICON: Record<DateNote["tone"], (p: SVGProps<SVGSVGElement>) => ReactNode> = {
  success: (p) => <CalendarCheck2 {...p} />,
  info: (p) => <Info {...p} />,
  warning: (p) => <AlertTriangle {...p} />,
  danger: (p) => <Wrench {...p} />,
};

/** What the calendar says about a chosen day, in one calm line under it. */
function CalendarNote({ note }: { note: DateNote | null }) {
  if (!note) return null;
  const Icon = NOTE_ICON[note.tone];
  return (
    <p
      className={cn(
        "animate-rise flex items-start gap-2 rounded-lg px-3 py-2 text-[13px] leading-5",
        note.tone === "success" && "bg-success/8 text-success",
        note.tone === "info" && "bg-surface-muted text-text",
        note.tone === "warning" && "bg-warning/10 text-warning",
        note.tone === "danger" && "bg-danger/10 text-danger",
      )}
    >
      <Icon className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} aria-hidden />
      <span>{note.text}</span>
    </p>
  );
}

function RequestFlightForm({
  shares,
  initialDate,
  request,
  onClose,
}: {
  shares: RequestableShare[];
  initialDate?: string;
  request?: RequestPrefill;
  onClose: () => void;
}) {
  const t = useTranslations("requestFlight");
  const tf = useTranslations("formErrors");
  const router = useRouter();
  const pathname = usePathname();
  const editing = Boolean(request?.id);
  const [state, action, pending] = useActionState<FormState, FormData>(requestFlightAction, idle);
  const value = (f: string, fallback?: string | null) => submitted(state, f, fallback);
  const startShare = request && shares.some((s) => s.id === request.shareId) ? request.shareId : shares[0]!.id;
  const [shareId, setShareId] = useState(value("shareId", startShare));
  const [roundTrip, setRoundTrip] = useState(Boolean(value("returnDate", request?.returnDate)));
  const [passengers, setPassengers] = useState(Number(value("passengers", String(request?.passengers ?? 2))) || 2);
  const [from, setFrom] = useState(value("from", request?.from ?? shares[0]!.homeBase));
  const [to, setTo] = useState(value("to", request?.to));
  const [when, setWhen] = useState({
    date: value("date", request?.date ?? initialDate),
    time: value("time", request?.time),
    returnDate: value("returnDate", request?.returnDate),
    returnTime: value("returnTime", request?.returnTime),
  });
  const [notes, setNotes] = useState<{ outbound: DateNote | null; return: DateNote | null }>({
    outbound: null,
    return: null,
  });
  const share = shares.find((s) => s.id === shareId) ?? shares[0]!;

  // A field's error goes away as soon as it's edited; the banner goes once every flagged field is.
  const [edited, setEdited] = useState<{ after: FormState; fields: string[] }>({ after: state, fields: [] });
  const fresh = edited.after === state ? edited.fields : [];
  const err = (f: string) =>
    state.status === "error" && state.fields?.[f] && !fresh.includes(f) ? tf(`fields.${f}`) : undefined;
  const alertState: FormState =
    state.status === "error" &&
    (state.fields ? Object.keys(state.fields).every((f) => fresh.includes(f)) : fresh.length > 0)
      ? idle
      : state;
  const markEdited = (e: React.FormEvent<HTMLFormElement>) => {
    const field = (e.target as HTMLElement).closest<HTMLElement>("[data-field]")?.dataset.field;
    const name = field ?? (e.target as HTMLInputElement).name;
    if (name && !fresh.includes(name)) setEdited({ after: state, fields: [...fresh, name] });
  };

  // Ask the aircraft's calendar about the chosen days, a moment after they settle.
  const { date, time, returnDate, returnTime } = when;
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!date) return setNotes({ outbound: null, return: null });
      setNotes(
        await checkRequestDatesAction({
          shareId,
          date,
          time,
          returnDate: roundTrip ? returnDate : undefined,
          returnTime: roundTrip ? returnTime : undefined,
        }),
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [shareId, date, time, returnDate, returnTime, roundTrip]);
  const blocked = notes.outbound?.tone === "danger" || (roundTrip && notes.return?.tone === "danger");

  // Sent: the sheet closes and the confirmation shows over the page, which now lists the request.
  const done = useRef(false);
  useEffect(() => {
    if (state.status !== "success" || done.current) return;
    done.current = true;
    onClose();
    if (pathname !== "/" && pathname !== "/flights") router.push("/flights");
  }, [state, onClose, pathname, router]);

  const setDay = (k: keyof typeof when) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setWhen((w) => ({ ...w, [k]: e.target.value }));

  return (
    <form action={action} onInput={markEdited} className="flex flex-col" noValidate>
      <div className="flex flex-col gap-5 px-5 pt-6 pb-6 sm:px-8 sm:pt-8">
        {/* A grabber on phones, where the sheet rises from the bottom. */}
        <span aria-hidden className="bg-border -mt-3 mb-1 h-1 w-10 self-center rounded-full sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="request-flight-title" className="text-xl leading-7 font-normal tracking-[-0.01em]">
              {editing ? t("editTitle") : t("title")}
            </h2>
            <p className="text-muted mt-1 text-sm leading-relaxed">{editing ? t("editBody") : t("body")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="text-muted hover:text-text hover:bg-surface-muted -mt-1.5 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full transition-colors"
          >
            <X className="size-[18px]" strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        <FormAlert state={alertState} />
        {request?.id ? <input type="hidden" name="requestId" value={request.id} /> : null}

        {shares.length > 1 ? (
          <SelectField
            id="rf-share"
            name="shareId"
            label={t("aircraft")}
            value={shareId}
            onChange={(e) => {
              setShareId(e.target.value);
              setFrom(shares.find((s) => s.id === e.target.value)?.homeBase ?? "");
            }}
          >
            {shares.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </SelectField>
        ) : (
          <input type="hidden" name="shareId" value={shareId} />
        )}

        <div role="radiogroup" aria-label={t("tripType")} className="track grid h-10 grid-cols-2 self-stretch sm:w-72">
          {([false, true] as const).map((rt) => (
            <button
              key={String(rt)}
              type="button"
              role="radio"
              aria-checked={roundTrip === rt}
              onClick={() => setRoundTrip(rt)}
              className={cn(
                "h-full rounded-full px-4 text-[13px] font-medium",
                roundTrip === rt ? "accent-fill" : "text-muted hover:text-text",
              )}
            >
              {rt ? t("roundTrip") : t("oneWay")}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <AirportField
            key={share.id}
            name="from"
            label={t("from")}
            defaultValue={from}
            defaultLabel={from && from === share.homeBase ? share.homeBaseLabel : ""}
            error={err("from")}
            onCodeChange={setFrom}
            required
          />
          <AirportField
            name="to"
            label={t("to")}
            defaultValue={to}
            placeholder={t("toPlaceholder")}
            error={err("to")}
            onCodeChange={setTo}
            required
          />
        </div>

        <div role="group" aria-labelledby="rf-out-legend" className="flex flex-col gap-3">
          <p id="rf-out-legend" className="eyebrow">
            {roundTrip ? t("outbound") : t("departure")}
          </p>
          <div className="grid grid-cols-2 gap-4">
            <Field
              id="rf-date"
              name="date"
              type="date"
              label={t("date")}
              min={today()}
              value={date}
              onChange={setDay("date")}
              error={err("date")}
              required
            />
            <Field
              id="rf-time"
              name="time"
              type="time"
              step={900}
              label={t("time")}
              value={time}
              onChange={setDay("time")}
              error={err("time")}
            />
          </div>
          <p className="text-muted -mt-1 text-xs">{from ? t("localTimeAt", { code: from }) : t("localTime")}</p>
          <CalendarNote note={date ? notes.outbound : null} />
        </div>

        {roundTrip ? (
          <div role="group" aria-labelledby="rf-ret-legend" className="animate-rise flex flex-col gap-3">
            <p id="rf-ret-legend" className="eyebrow">
              {t("return")}
            </p>
            <div className="grid grid-cols-2 gap-4">
              <Field
                id="rf-return"
                name="returnDate"
                type="date"
                label={t("returnDate")}
                min={date || today()}
                value={returnDate}
                onChange={setDay("returnDate")}
                error={err("returnDate")}
              />
              <Field
                id="rf-return-time"
                name="returnTime"
                type="time"
                step={900}
                label={t("time")}
                value={returnTime}
                onChange={setDay("returnTime")}
                error={err("returnTime")}
              />
            </div>
            <p className="text-muted -mt-1 text-xs">{to ? t("localTimeAt", { code: to }) : t("localTime")}</p>
            <CalendarNote note={returnDate ? notes.return : null} />
          </div>
        ) : null}
        <p className="text-muted -mt-2 text-xs">{t("timeHint")}</p>

        <div className="border-border flex items-center justify-between gap-4 border-t pt-5">
          <div>
            <span id="rf-pax-label" className="block text-[13px] font-medium">
              {t("passengers")}
            </span>
            {err("passengers") ? <span className="text-danger text-xs">{err("passengers")}</span> : null}
          </div>
          <div role="group" aria-labelledby="rf-pax-label" className="track h-10">
            <button
              type="button"
              onClick={() => setPassengers((p) => Math.max(1, p - 1))}
              disabled={passengers <= 1}
              aria-label={t("fewer")}
              className="pebble flex size-8 items-center justify-center rounded-full disabled:opacity-40"
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <output aria-live="polite" className="tabular w-9 text-center text-[15px]">
              {passengers}
            </output>
            <button
              type="button"
              onClick={() => setPassengers((p) => Math.min(19, p + 1))}
              disabled={passengers >= 19}
              aria-label={t("more")}
              className="pebble flex size-8 items-center justify-center rounded-full disabled:opacity-40"
            >
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
          <input type="hidden" name="passengers" value={passengers} />
        </div>

        <TextareaField
          id="rf-notes"
          name="notes"
          label={t("notes")}
          placeholder={t("notesPlaceholder")}
          rows={3}
          defaultValue={value("notes", request?.notes)}
        />
      </div>

      {/* The send button stays in reach while the sheet scrolls on a phone. */}
      <div className="bg-surface/95 border-border sticky bottom-0 flex flex-col-reverse gap-2 border-t px-5 py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-end sm:px-8">
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button type="submit" size="lg" disabled={pending || blocked} className="sm:h-10 sm:px-5">
          {pending ? t("sending") : editing ? t("saveChanges") : t("send")}
        </Button>
      </div>
    </form>
  );
}

/** A button that opens the sheet; renders nothing for people who can't request. */
export function RequestFlightButton({
  date,
  request,
  children,
  variant = "primary",
  size,
  className,
}: {
  date?: string;
  /** Opens the sheet on this request: to change it (with its id) or to ask again (without). */
  request?: RequestPrefill;
  children: ReactNode;
  variant?: "primary" | "secondary" | "accent" | "ghost" | "glass";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const open = useRequestFlight();
  if (!open) return null;
  return (
    <Button type="button" variant={variant} size={size} className={className} onClick={() => open({ date, request })}>
      {children}
    </Button>
  );
}
