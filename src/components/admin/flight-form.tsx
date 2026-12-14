"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { checkFlightConflictsAction, type ConflictView } from "@/app/(admin)/admin/flights/actions";
import { Button } from "@/components/ui/button";
import { AirportField } from "@/components/flights/airport-field";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { SelectField } from "@/components/ui/select";
import { idle, submitted, type FormState } from "@/lib/forms";
import { FlightConflicts } from "./flight-conflicts";
import { FieldRow, FormActions, FormSection } from "./page-parts";

export type AircraftOption = { id: string; label: string };
export type FlightShareOption = { id: string; aircraftId: string; label: string };
export type PilotOption = { id: string; label: string };
export type FlightDefaults = {
  aircraftId: string;
  shareId: string;
  fromAirport: string;
  toAirport: string;
  departsAt: string;
  arrivesAt: string;
  pilotUserId?: string;
  passengers?: string;
  fboName?: string;
  fboAddress?: string;
};

/** The fields a clash depends on, read off the form as it is now. */
const conflictKey = (form: HTMLFormElement | null) => {
  if (!form) return "";
  const d = new FormData(form);
  const v = (k: string) => String(d.get(k) ?? "");
  if (!v("aircraftId") || !v("departsAt")) return "";
  return JSON.stringify({
    aircraftId: v("aircraftId"),
    departsAt: v("departsAt"),
    arrivesAt: v("arrivesAt"),
    pilotUserId: v("pilotUserId"),
  });
};

export function FlightForm({
  action,
  aircraft,
  shares,
  pilots,
  defaults,
  flightId,
  requestId,
  leg,
  returnFirst = false,
  allowReturn = false,
}: {
  action: (s: FormState, d: FormData) => Promise<FormState>;
  aircraft: AircraftOption[];
  shares: FlightShareOption[];
  pilots: PilotOption[];
  defaults?: FlightDefaults;
  /** Editing: the flight itself is no clash. */
  flightId?: string;
  /** Planning an owner's request: saving closes it and tells the owner. */
  requestId?: string;
  /** Which leg of the request this flight is. */
  leg?: "outbound" | "return";
  /** A round-trip request: planning the return next is the main action. */
  returnFirst?: boolean;
  /** New flights offer "Enregistrer et planifier le retour". */
  allowReturn?: boolean;
}) {
  const t = useTranslations("flights");
  const tf = useTranslations("formErrors");
  const [state, formAction, pending] = useActionState(action, idle);
  const [aircraftId, setAircraftId] = useState(submitted(state, "aircraftId", defaults?.aircraftId));
  // A field's error goes away as soon as it's changed; a new submit brings back whatever still fails.
  const [cleared, setCleared] = useState<{ for: FormState; fields: string[] }>({ for: state, fields: [] });
  const fixed = cleared.for === state ? cleared.fields : [];
  const err = (f: string) =>
    state.status === "error" && state.fields?.[f] && !fixed.includes(f) ? tf(`fields.${f}`) : undefined;
  const planeShares = shares.filter((s) => s.aircraftId === aircraftId);

  // Clashes are looked up as the dispatcher types, a beat after the last change.
  const form = useRef<HTMLFormElement>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ for: string; conflicts: ConflictView[] }>({ for: "", conflicts: [] });
  const refresh = useCallback(() => setQuery(conflictKey(form.current)), []);
  useEffect(refresh, [refresh, state]);
  useEffect(() => {
    if (!query) return;
    let live = true;
    const timer = setTimeout(async () => {
      const conflicts = await checkFlightConflictsAction({ ...JSON.parse(query), excludeFlightId: flightId }).catch(
        () => [],
      );
      if (live) setFound({ for: query, conflicts });
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, flightId]);
  const conflicts = query && found.for === query ? found.conflicts : [];
  const registration = aircraft.find((a) => a.id === aircraftId)?.label.split(" · ")[0];
  // Who pays: the saved choice for this aircraft, the only share, convoyage when the aircraft has no
  // shares, else nothing until someone picks (« Choisir qui paie les heures »).
  const shareDefault =
    defaults?.shareId && aircraftId === defaults.aircraftId
      ? defaults.shareId
      : planeShares.length === 1
        ? planeShares[0]!.id
        : aircraftId && planeShares.length === 0
          ? "none"
          : "";

  return (
    <form
      ref={form}
      action={formAction}
      className="flex flex-col gap-5 sm:gap-6"
      noValidate
      onChange={(e) => {
        refresh();
        const target = e.target as unknown as HTMLInputElement;
        // Airport pickers type into an unnamed box: their wrapper says which field it is.
        const name = target.name || target.closest<HTMLElement>("[data-field]")?.dataset.field;
        if (name && !fixed.includes(name)) setCleared({ for: state, fields: [...fixed, name] });
      }}
    >
      <FormAlert state={state} />
      {requestId ? <input type="hidden" name="requestId" value={requestId} /> : null}
      {requestId && leg ? <input type="hidden" name="leg" value={leg} /> : null}
      {/* The clashes shown are the ones the dispatcher saw: saving keeps the flight as planned. */}
      {/* Saving again keeps the flight: the clash was shown, either live below or by the last save. */}
      {conflicts.length || (state.status === "error" && state.code === "schedule_conflict") ? (
        <input type="hidden" name="conflictsSeen" value="1" />
      ) : null}
      <FormSection title={t("formSections.aircraft")} description={t("formSections.aircraftBody")}>
        <FieldRow>
          <SelectField
            id="aircraftId"
            name="aircraftId"
            label={t("aircraft")}
            defaultValue={aircraftId}
            onChange={(e) => setAircraftId(e.target.value)}
            error={err("aircraftId")}
          >
            <option value="" disabled>
              {t("chooseAircraft")}
            </option>
            {aircraft.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </SelectField>
          {/* Keyed on the aircraft so switching planes resets the owner choice. */}
          <SelectField
            key={aircraftId}
            id="shareId"
            name="shareId"
            label={t("share")}
            defaultValue={submitted(state, "shareId", shareDefault)}
            error={err("shareId")}
            disabled={!aircraftId}
            required
          >
            <option value="" disabled>
              {t("chooseShare")}
            </option>
            <option value="none">{t("noShare")}</option>
            {planeShares.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </SelectField>
        </FieldRow>
      </FormSection>
      <FormSection title={t("formSections.route")}>
        <FieldRow>
          <div data-field="fromAirport">
            <AirportField
              name="fromAirport"
              label={t("from")}
              defaultValue={submitted(state, "fromAirport", defaults?.fromAirport)}
              error={err("fromAirport")}
              required
            />
          </div>
          <div data-field="toAirport">
            <AirportField
              name="toAirport"
              label={t("to")}
              defaultValue={submitted(state, "toAirport", defaults?.toAirport)}
              error={err("toAirport")}
              required
            />
          </div>
        </FieldRow>
      </FormSection>
      <FormSection title={t("formSections.schedule")}>
        <FieldRow>
          <Field
            id="departsAt"
            name="departsAt"
            type="datetime-local"
            label={t("departsAt")}
            hint={t("localTimeHint")}
            defaultValue={submitted(state, "departsAt", defaults?.departsAt)}
            error={err("departsAt")}
            required
          />
          <Field
            id="arrivesAt"
            name="arrivesAt"
            type="datetime-local"
            label={t("arrivesAt")}
            defaultValue={submitted(state, "arrivesAt", defaults?.arrivesAt)}
            error={err("arrivesAt")}
          />
        </FieldRow>
        <FieldRow>
          <SelectField
            id="pilotUserId"
            name="pilotUserId"
            label={t("pilot")}
            defaultValue={submitted(state, "pilotUserId", defaults?.pilotUserId)}
            error={err("pilotUserId")}
          >
            <option value="">{t("noPilot")}</option>
            {pilots.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </SelectField>
          <Field
            id="passengers"
            name="passengers"
            type="number"
            inputMode="numeric"
            min={1}
            max={30}
            label={t("passengers")}
            defaultValue={submitted(state, "passengers", defaults?.passengers)}
            error={err("passengers")}
          />
        </FieldRow>
        <FlightConflicts conflicts={conflicts} registration={registration} />
      </FormSection>
      <FormSection title={t("formSections.trip")} description={t("formSections.tripBody")}>
        <FieldRow>
          <Field
            id="fboName"
            name="fboName"
            label={t("fboName")}
            placeholder={t("fboNamePlaceholder")}
            defaultValue={submitted(state, "fboName", defaults?.fboName)}
            error={err("fboName")}
          />
          <Field
            id="fboAddress"
            name="fboAddress"
            label={t("fboAddress")}
            placeholder={t("fboAddressPlaceholder")}
            defaultValue={submitted(state, "fboAddress", defaults?.fboAddress)}
            error={err("fboAddress")}
          />
        </FieldRow>
      </FormSection>
      <FormActions>
        {returnFirst ? (
          <>
            <Button type="submit" name="then" value="return" disabled={pending}>
              {t("saveAndReturn")}
            </Button>
            <Button type="submit" variant="secondary" disabled={pending}>
              {t("saveOutboundOnly")}
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" disabled={pending}>
              {pending ? t("saving") : t("save")}
            </Button>
            {/* Most trips come back: save this leg and open the return, reversed and ready. */}
            {allowReturn ? (
              <Button type="submit" name="then" value="return" variant="secondary" disabled={pending}>
                {t("saveAndReturn")}
              </Button>
            ) : null}
          </>
        )}
        <Button asChild variant="ghost">
          <Link href="/admin/flights">{t("cancel")}</Link>
        </Button>
      </FormActions>
    </form>
  );
}
