/**
 * The moves a card may make on the maintenance board by drag and drop. Work moves
 * forward one stage at a time (Planned may skip straight to review for work already
 * finished); Done only comes from review, signed off by a second person; the only way
 * back is from review to whoever is doing the work. The service has the final word (it
 * re-checks the transition and the four-eyes rule); this lets the board refuse a drop
 * before it calls the server, and say why.
 */
export const BOARD_COLUMNS = ["planned", "in_progress", "review", "done"] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export const DRAG_MOVES: Record<BoardColumn, readonly BoardColumn[]> = {
  planned: ["in_progress", "review"],
  in_progress: ["review"],
  // Approve, or send back to whoever is doing the work.
  review: ["done", "in_progress"],
  done: [],
};

export type DragRefusal = { reason: "noWayBack" } | { reason: "needsReview" } | { reason: "maintenance_self_review" };

/** Why a card can't go from `from` to `to`, or null when it can. */
export function dragRefusal(from: BoardColumn, to: BoardColumn, awaitingOther = false): DragRefusal | null {
  if (from === to) return null;
  if (to === "done" && from !== "review") return { reason: "needsReview" };
  if (from === "review" && to === "done" && awaitingOther) return { reason: "maintenance_self_review" };
  if (DRAG_MOVES[from].includes(to)) return null;
  return { reason: "noWayBack" };
}

/** Moves that can be taken back for a few seconds after they're made (Done is confirmed instead). */
export const undoable = (from: BoardColumn, to: BoardColumn) => to !== "done" && from !== "done";
