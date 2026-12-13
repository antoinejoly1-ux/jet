"use client";

import { AlertCircle, Check, CheckCircle2, MoreHorizontal, ShieldCheck, Undo2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/forms";
import { idle } from "@/lib/forms";
import { BOARD_COLUMNS, dragRefusal, undoable, type BoardColumn } from "@/lib/maintenance-board";
import { cn } from "@/lib/utils";
import { JobMenu, JobSheet, type JobActions, type JobInfo } from "./maintenance-job";

export type BoardItem = {
  id: string;
  status: BoardColumn;
  title: string;
  /** The aircraft, for the approval question (« C-GJTA goes back into service »). */
  registration: string;
  /** In review, sent there by this person: someone else approves it. */
  awaitingOther: boolean;
  /** This person may sign it off (in review). */
  canApprove: boolean;
  /** Entered here rather than synced from CAMP, so it can be deleted here. */
  deletable: boolean;
  /** The card's content, rendered on the server. */
  card: ReactNode;
  /** What the details sheet shows. */
  info: JobInfo;
  actions: JobActions;
};

type MoveAction = (id: string, status: BoardColumn, prev: FormState) => Promise<FormState>;
type UndoAction = (id: string, prev: FormState) => Promise<FormState>;

/** Each column's dot, in the maintenance status tones (src/lib/status.ts), never the accent. */
const DOT = { planned: "bg-faint", in_progress: "bg-info", review: "bg-warning", done: "bg-success" } as const;

/**
 * What the cards' buttons call, so a click and a drag go through the same path: the same
 * confirmation before Done, the same « Undo » after any other move.
 */
const BoardContext = createContext<{ request: (id: string, to: BoardColumn) => void } | null>(null);
export const useMaintenanceBoard = () => useContext(BoardContext);

/** How long « Undo » stays on screen after a move. */
const UNDO_MS = 6000;

type Notice =
  | { key: number; kind: "error"; text: string }
  | { key: number; kind: "done"; text: string }
  | { key: number; kind: "undo"; text: string; id: string; title: string; from: BoardColumn };
/** A touch has to rest this long on a card before it lifts, so a swipe still scrolls the board. */
const LONG_PRESS_MS = 250;
/** How far a mouse moves before a press becomes a drag (a shorter move is a click). */
const MOUSE_SLOP = 4;
/** How far a finger may wander during the long press before it counts as a scroll. */
const TOUCH_SLOP = 8;
const EDGE = 48;

type Press = {
  id: string;
  from: BoardColumn;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  el: HTMLElement;
  timer?: ReturnType<typeof setTimeout>;
  dragging: boolean;
};

type Drag = {
  id: string;
  from: BoardColumn;
  width: number;
  offsetX: number;
  offsetY: number;
  x: number;
  y: number;
};

/**
 * The maintenance board's columns, with cards that can be dragged to the next
 * column (mouse, pen or a long press on touch). A drop moves the card at once
 * and asks the server; if the service refuses, the card goes back and the
 * reason shows. Done asks first (it closes the job and puts the aircraft back
 * in service); every other move can be undone for a few seconds. The buttons
 * on each card take the same path, for keyboards and screen readers.
 */
export function MaintenanceBoard({
  items,
  canWrite,
  moveAction,
  undoAction,
}: {
  items: BoardItem[];
  canWrite: boolean;
  moveAction: MoveAction;
  undoAction: UndoAction;
}) {
  const t = useTranslations("maintenance");
  const te = useTranslations("formErrors");
  const tt = useTranslations("toasts");
  const [board, move] = useOptimistic(items, (current, m: { id: string; status: BoardColumn }) =>
    current.map((i) => (i.id === m.id ? { ...i, status: m.status } : i)),
  );
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<BoardColumn | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The job opened from its card, to read about it or to sign it off.
  const [sheet, setSheet] = useState<{ id: string; mode: "details" | "approve" } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const press = useRef<Press | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const overRef = useRef<BoardColumn | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const detach = useRef<() => void>(() => {});

  const ts = useTranslations("status");
  // The columns read exactly as the status badges do elsewhere.
  const column = useCallback((c: BoardColumn) => ts(`maintenance.${c}`), [ts]);
  const refusalText = useCallback(
    (from: BoardColumn, to: BoardColumn, awaitingOther: boolean) => {
      const r = dragRefusal(from, to, awaitingOther);
      if (!r) return null;
      if (r.reason === "noWayBack") return t("board.noWayBack", { column: column(to) });
      if (r.reason === "needsReview") return t("board.needsReview");
      return te(r.reason);
    },
    [t, te, column],
  );

  const tell = useCallback((text: string) => {
    setNotice({ key: Date.now(), kind: "error", text });
    setAnnouncement(text);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.kind === "done" ? 4000 : UNDO_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Moves a card for real: at once on screen, then on the server; back with the reason if refused. */
  const perform = useCallback(
    (item: BoardItem, to: BoardColumn) => {
      const from = item.status;
      setAnnouncement(t("board.moved", { title: item.title, column: column(to) }));
      startTransition(async () => {
        move({ id: item.id, status: to });
        const result = await moveAction(item.id, to, idle);
        if (result.status === "error") {
          const reason = result.code && te.has(result.code) ? te(result.code) : te("generic");
          tell(t("board.reverted", { title: item.title, column: column(from), reason }));
          return;
        }
        if (to === "done") {
          const text = t("board.approved", { registration: item.registration });
          setNotice({ key: Date.now(), kind: "done", text });
          setAnnouncement(text);
        } else if (undoable(from, to)) {
          const text = t("board.movedShort", { column: column(to) });
          setNotice({ key: Date.now(), kind: "undo", text, id: item.id, title: item.title, from });
        }
      });
    },
    [t, te, column, tell, move, moveAction],
  );

  const undo = useCallback(
    (n: Extract<Notice, { kind: "undo" }>) => {
      setNotice(null);
      startTransition(async () => {
        move({ id: n.id, status: n.from });
        const result = await undoAction(n.id, idle);
        if (result.status === "error") {
          const reason = result.code && te.has(result.code) ? te(result.code) : te("generic");
          tell(reason);
          return;
        }
        setAnnouncement(t("board.undone", { title: n.title, column: column(n.from) }));
      });
    },
    [t, te, column, tell, move, undoAction],
  );

  /** A move asked for by a drop or a button: refused with its reason, confirmed first if it closes the job. */
  const request = useCallback(
    (id: string, to: BoardColumn) => {
      const item = board.find((i) => i.id === id);
      if (!item || item.status === to) return;
      const refused = refusalText(item.status, to, item.awaitingOther);
      if (refused) return tell(refused);
      if (to === "done") {
        setSheet({ id: item.id, mode: "approve" });
        return;
      }
      perform(item, to);
    },
    [board, refusalText, tell, perform],
  );

  /** « Mark complete »: finished work goes to review (a colleague signs it off); in review, it is the approval. */
  const markComplete = useCallback(
    (id: string) => {
      const item = board.find((i) => i.id === id);
      if (!item) return;
      request(id, item.status === "review" ? "done" : "review");
    },
    [board, request],
  );

  const hitColumn = useCallback((x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column]");
    return (el?.dataset.column as BoardColumn | undefined) ?? null;
  }, []);

  const track = useCallback(() => {
    const { x, y } = pointer.current;
    const d = press.current;
    // The overlay is placed where the drag started; only translate it here (no re-render per move).
    if (overlay.current && d) overlay.current.style.translate = `${x - d.startX}px ${y - d.startY}px`;
    const c = hitColumn(x, y);
    if (c !== overRef.current) {
      overRef.current = c;
      setOver(c);
    }
  }, [hitColumn]);

  const end = useCallback(
    (drop: boolean) => {
      const p = press.current;
      detach.current();
      press.current = null;
      if (!p) return;
      clearTimeout(p.timer);
      if (!p.dragging) return;
      const target = overRef.current;
      overRef.current = null;
      setOver(null);
      setDrag(null);
      // The pointer is released over the card's old place: don't let that become a click on a link.
      const swallow = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);

      const item = items.find((i) => i.id === p.id);
      if (!drop || !target || target === p.from || !item) {
        setAnnouncement(t("board.dropped", { title: item?.title ?? "" }));
        return;
      }
      request(item.id, target);
    },
    [items, t, request],
  );

  const lift = useCallback(() => {
    const p = press.current;
    if (!p) return;
    p.dragging = true;
    const r = p.el.getBoundingClientRect();
    window.getSelection()?.removeAllRanges();
    setDrag({
      id: p.id,
      from: p.from,
      width: r.width,
      offsetX: p.startX - r.left,
      offsetY: p.startY - r.top,
      x: p.startX,
      y: p.startY,
    });
    overRef.current = p.from;
    setOver(p.from);
    const item = items.find((i) => i.id === p.id);
    setAnnouncement(t("board.picked", { title: item?.title ?? "" }));
  }, [items, t]);

  const begin = (e: ReactPointerEvent<HTMLElement>, item: BoardItem) => {
    if (!canWrite || item.status === "done" || press.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // The card's own buttons and menu keep working as they are; the rest of the card drags.
    if ((e.target as HTMLElement).closest("[data-no-drag], input, select, textarea, label, a, [role='dialog']")) return;
    const touch = e.pointerType === "touch";
    const p: Press = {
      id: item.id,
      from: item.status,
      pointerId: e.pointerId,
      touch,
      startX: e.clientX,
      startY: e.clientY,
      el: e.currentTarget,
      dragging: false,
    };
    press.current = p;
    pointer.current = { x: e.clientX, y: e.clientY };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== p.pointerId) return;
      pointer.current = { x: ev.clientX, y: ev.clientY };
      if (!p.dragging) {
        const dist = Math.hypot(ev.clientX - p.startX, ev.clientY - p.startY);
        if (p.touch) {
          if (dist > TOUCH_SLOP) end(false); // a swipe: let the board scroll
        } else if (dist > MOUSE_SLOP) lift();
        return;
      }
      ev.preventDefault();
      track();
    };
    const onUp = (ev: PointerEvent) => ev.pointerId === p.pointerId && end(true);
    const onCancel = (ev: PointerEvent) => ev.pointerId === p.pointerId && end(false);
    // Once a touch drag has started, the finger moves the card, not the page.
    const onTouchMove = (ev: TouchEvent) => p.dragging && ev.cancelable && ev.preventDefault();
    const onContextMenu = (ev: Event) => ev.preventDefault();
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && end(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKey);
    detach.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKey);
      detach.current = () => {};
    };
    if (touch) p.timer = setTimeout(lift, LONG_PRESS_MS);
  };

  // While dragging near the board's left or right edge (phones), scroll it.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    let frame = 0;
    const step = () => {
      const s = scroller.current;
      if (s && s.scrollWidth > s.clientWidth) {
        const r = s.getBoundingClientRect();
        const { x } = pointer.current;
        const by = x < r.left + EDGE ? -12 : x > r.right - EDGE ? 12 : 0;
        if (by) {
          s.scrollLeft += by;
          track();
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [dragging, track]);

  useEffect(() => () => detach.current(), []);

  const dragged = drag ? board.find((i) => i.id === drag.id) : undefined;
  const opened = sheet ? board.find((i) => i.id === sheet.id) : undefined;

  return (
    <BoardContext.Provider value={{ request }}>
      <div ref={scroller} className="-mx-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:px-0">
        <div className={cn("grid min-w-[1040px] grid-cols-4 gap-3 lg:min-w-0", drag && "select-none")}>
          {BOARD_COLUMNS.map((c) => {
            const rows = board.filter((r) => r.status === c).slice(0, c === "done" ? 30 : 100);
            const refusal =
              drag && dragged && c !== drag.from ? dragRefusal(drag.from, c, dragged.awaitingOther) : null;
            const allowed = !refusal;
            const target = drag && over === c && c !== drag.from && allowed;
            // Dragging finished work towards Done: the column says where approval happens instead.
            const explain = refusal?.reason === "needsReview";
            return (
              <section
                key={c}
                data-column={c}
                aria-labelledby={`col-${c}`}
                className={cn(
                  "bg-surface-sunken border-border/60 relative flex min-h-48 flex-col gap-2 rounded-xl border p-2 transition-[opacity,box-shadow,background-color] duration-150",
                  drag && !allowed && !explain && "opacity-40",
                  // Inset, so the scroller (overflow on both axes) can't crop the outline's top.
                  target && "bg-accent-soft ring-accent/60 ring-2 ring-inset",
                )}
              >
                <div className="px-2 pt-1.5 pb-1">
                  <h2 id={`col-${c}`} className="flex items-center gap-2 text-[13px] leading-5 font-medium">
                    <span className={cn("size-2 rounded-full", DOT[c])} aria-hidden />
                    {column(c)}
                    <span className="text-muted tabular text-[13px] font-normal">{rows.length}</span>
                  </h2>
                  <p className="text-muted mt-0.5 min-h-8 pl-4 text-xs leading-4 text-pretty">
                    {t(`columnHints.${c}`)}
                  </p>
                </div>
                {explain ? (
                  <div
                    role="note"
                    className="animate-rise bg-surface border-warning/40 absolute inset-x-2 top-16 z-[80] flex flex-col gap-1.5 rounded-lg border border-dashed p-3 text-xs leading-relaxed"
                  >
                    <span className="flex items-center gap-1.5 text-[13px] font-medium">
                      <ShieldCheck className="text-warning size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                      {t("board.needsReviewTitle")}
                    </span>
                    <span className="text-muted">{t("board.needsReview")}</span>
                  </div>
                ) : null}
                {rows.length === 0 ? (
                  <p className="border-border text-muted mx-0.5 rounded-lg border border-dashed px-2 py-6 text-center text-xs">
                    {t("columnEmpty")}
                  </p>
                ) : (
                  <ul className={cn("flex flex-col gap-2 transition-opacity", explain && "opacity-0")}>
                    {rows.map((r) => {
                      const draggable = canWrite && r.status !== "done";
                      return (
                        <li
                          key={r.id}
                          data-card={r.id}
                          onPointerDown={draggable ? (e) => begin(e, r) : undefined}
                          onDragStart={draggable ? (e) => e.preventDefault() : undefined}
                          className={cn(
                            "bg-surface border-border shadow-card hover:border-faint relative rounded-lg border p-3 transition-[opacity,border-color]",
                            draggable && "cursor-grab select-none [-webkit-touch-callout:none] active:cursor-grabbing",
                            !draggable && "cursor-pointer",
                            drag?.id === r.id && "opacity-40",
                            menuFor === r.id && "z-20",
                          )}
                        >
                          {/* A click anywhere on the card opens it; a press that moves drags it instead. */}
                          <button
                            type="button"
                            className="focus-visible:ring-ring absolute inset-0 z-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
                            aria-label={t("openDetails", { title: r.title })}
                            onClick={() => setSheet({ id: r.id, mode: "details" })}
                            draggable={false}
                          />
                          <div className="pointer-events-none relative">{r.card}</div>
                          {canWrite ? (
                            <button
                              type="button"
                              data-no-drag
                              data-menu-toggle
                              aria-label={t("moreActions")}
                              aria-expanded={menuFor === r.id}
                              onClick={() => setMenuFor((m) => (m === r.id ? null : r.id))}
                              className="bg-glass-strong border-glass-line absolute top-2 right-2 z-10 flex size-8 items-center justify-center rounded-full border text-white backdrop-blur-md transition-opacity hover:opacity-85"
                            >
                              <MoreHorizontal className="size-4" aria-hidden />
                            </button>
                          ) : null}
                          {canWrite && r.status === "review" && r.canApprove ? (
                            <Button
                              type="button"
                              size="sm"
                              data-no-drag
                              className="relative z-10 mt-3 h-8 w-full text-xs"
                              onClick={() => request(r.id, "done")}
                            >
                              <Check aria-hidden />
                              {t("next.done")}
                            </Button>
                          ) : null}
                          {menuFor === r.id ? (
                            <JobMenu
                              status={r.status}
                              canApprove={r.canApprove}
                              deletable={r.deletable}
                              editHref={r.info.editHref}
                              actions={r.actions}
                              onMarkComplete={() => markComplete(r.id)}
                              onClose={() => setMenuFor(null)}
                            />
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </div>
      {drag && dragged
        ? createPortal(
            <div
              ref={overlay}
              aria-hidden
              inert
              className={cn(
                "pointer-events-none fixed z-[70] cursor-grabbing transition-opacity",
                // Over a column that refuses the card, the ghost fades so the column's explanation reads.
                over && over !== drag.from && dragRefusal(drag.from, over, dragged.awaitingOther) && "opacity-25",
              )}
              style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY, width: drag.width }}
            >
              <div className="bg-surface border-border shadow-float scale-[1.02] rotate-1 rounded-lg border p-3">
                {dragged.card}
              </div>
            </div>,
            document.body,
          )
        : null}
      <p className="sr-only" aria-live="polite" aria-atomic>
        {announcement}
      </p>
      {notice ? (
        <div
          key={notice.key}
          role={notice.kind === "error" ? "alert" : "status"}
          className="animate-rise border-border bg-surface shadow-float fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-md items-center gap-3 overflow-hidden rounded-xl border py-2 pr-2 pl-4 text-sm lg:bottom-8"
        >
          {notice.kind === "error" ? (
            <AlertCircle className="text-danger size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          ) : (
            <CheckCircle2 className="text-success size-5 shrink-0" strokeWidth={1.5} aria-hidden />
          )}
          <span className="flex-1">{notice.text}</span>
          {notice.kind === "undo" ? (
            <Button type="button" size="sm" variant="secondary" onClick={() => undo(notice)}>
              <Undo2 aria-hidden />
              {t("board.undo")}
            </Button>
          ) : null}
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label={tt("close")}
            className="text-muted hover:text-text hover:bg-surface-muted flex size-9 shrink-0 items-center justify-center rounded-full"
          >
            <X className="size-4" aria-hidden />
          </button>
          {notice.kind === "undo" ? (
            // How long « Undo » stays: a hairline that drains along the bottom edge.
            <span
              aria-hidden
              className="bg-accent/50 animate-drain absolute bottom-0 left-0 h-0.5"
              style={{ animationDuration: `${UNDO_MS}ms` }}
            />
          ) : null}
        </div>
      ) : null}
      <JobSheet
        info={opened?.info ?? null}
        status={opened?.status ?? null}
        statusLabel={opened ? column(opened.status) : ""}
        mode={sheet?.mode ?? "details"}
        canWrite={canWrite}
        canApprove={opened?.canApprove ?? false}
        onClose={() => setSheet(null)}
        onAskApproval={() => opened && request(opened.id, "done")}
        onMarkComplete={() => {
          if (!opened) return;
          setSheet(null);
          markComplete(opened.id);
        }}
        onApprove={() => {
          if (!opened) return;
          setSheet(null);
          perform(opened, "done");
        }}
      />
    </BoardContext.Provider>
  );
}
