/**
 * One table for every status the app shows, so the same state looks and reads the same on the
 * owner's side and the team's. Tones are fixed meanings, never the brand accent (which the
 * client can change): `info` is upcoming or waiting on someone else, `warning` needs a person
 * to act, `success` went well (or is live, with a blinking dot), `danger` is late or broken,
 * `neutral` is over or switched off. Labels live under `status.<kind>.<status>` in messages.
 */

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

export const STATUS_TONES = {
  flight: {
    scheduled: "info",
    in_flight: "success",
    to_close: "warning",
    completed: "success",
    cancelled: "neutral",
  },
  request: {
    pending: "warning",
    scheduled: "info",
    declined: "neutral",
    withdrawn: "neutral",
  },
  invoice: {
    issued: "info",
    overdue: "danger",
    partial: "warning",
    paid: "success",
    void: "neutral",
  },
  report: {
    submitted: "info",
    returned: "warning",
    approved: "success",
  },
  maintenance: {
    planned: "neutral",
    in_progress: "info",
    review: "warning",
    done: "success",
    cancelled: "neutral",
  },
  aircraft: {
    available: "success",
    flying: "success",
    maintenance: "warning",
    inactive: "neutral",
  },
  budget: {
    draft: "warning",
    published: "success",
  },
  invitation: {
    valid: "info",
    accepted: "success",
    expired: "neutral",
    revoked: "neutral",
    not_found: "neutral",
  },
} as const satisfies Record<string, Record<string, StatusTone>>;

export type StatusKind = keyof typeof STATUS_TONES;
export type StatusOf<K extends StatusKind> = keyof (typeof STATUS_TONES)[K] & string;

/** States that are happening right now: their badge carries the blinking live dot. */
const LIVE: Partial<Record<StatusKind, readonly string[]>> = {
  flight: ["in_flight"],
  aircraft: ["flying"],
};

export function statusTone<K extends StatusKind>(kind: K, status: StatusOf<K>): StatusTone {
  return (STATUS_TONES[kind] as Record<string, StatusTone>)[status] ?? "neutral";
}

export function isLiveStatus(kind: StatusKind, status: string): boolean {
  return LIVE[kind]?.includes(status) ?? false;
}
