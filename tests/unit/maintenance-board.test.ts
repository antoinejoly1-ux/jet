import { describe, expect, it } from "vitest";
import { NEXT_STATUS } from "@/lib/services/maintenance";
import { BOARD_COLUMNS, DRAG_MOVES, dragRefusal, undoable } from "@/lib/maintenance-board";

describe("maintenance board drag rules", () => {
  it("moves forward one stage, and back from review", () => {
    expect(dragRefusal("planned", "in_progress")).toBeNull();
    expect(dragRefusal("in_progress", "review")).toBeNull();
    expect(dragRefusal("review", "done")).toBeNull();
    expect(dragRefusal("review", "in_progress")).toBeNull();
  });

  it("lets finished work skip straight to review, never to Done", () => {
    expect(dragRefusal("planned", "review")).toBeNull();
    expect(dragRefusal("planned", "done")).toEqual({ reason: "needsReview" });
    expect(dragRefusal("in_progress", "done")).toEqual({ reason: "needsReview" });
  });

  it("refuses going backwards except review → in progress", () => {
    expect(dragRefusal("in_progress", "planned")).toEqual({ reason: "noWayBack" });
    expect(dragRefusal("review", "planned")).toEqual({ reason: "noWayBack" });
    expect(dragRefusal("done", "review")).toEqual({ reason: "noWayBack" });
  });

  it("keeps four eyes: whoever sent the job to review can't approve it", () => {
    expect(dragRefusal("review", "done", true)).toEqual({ reason: "maintenance_self_review" });
    expect(dragRefusal("review", "in_progress", true)).toBeNull();
  });

  it("offers undo for every move but the approval", () => {
    expect(undoable("planned", "in_progress")).toBe(true);
    expect(undoable("review", "in_progress")).toBe(true);
    expect(undoable("review", "done")).toBe(false);
  });

  it("only ever asks the service for a transition it allows, and Done only from review", () => {
    for (const from of BOARD_COLUMNS) for (const to of DRAG_MOVES[from]) expect(NEXT_STATUS[from]).toContain(to);
    for (const from of ["planned", "in_progress"] as const) expect(NEXT_STATUS[from]).not.toContain("done");
  });
});
