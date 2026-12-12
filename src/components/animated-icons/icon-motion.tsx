"use client";

import { useEffect } from "react";

/** What an icon animates with: hovering or keyboard-focusing one of these plays the icons inside. */
const HOST = "a, button, summary, label, .hov, .ai-trigger";

/**
 * Plays an icon's hover animation to its end. With a plain `:hover` rule the animation is torn
 * off the moment the pointer leaves, and the icon snaps back mid-gesture; here the hover only
 * starts it (`.ic-play`), and the class comes off once every animation on the icon has finished,
 * on its rest state, so there is never a visible jump. Mounted once, in the root layout.
 */
export function IconMotion() {
  useEffect(() => {
    const play = (host: Element) => {
      for (const svg of host.querySelectorAll<SVGSVGElement>("svg.ic")) {
        if (svg.classList.contains("ic-play")) continue;
        svg.classList.add("ic-play");
        const running = svg.getAnimations({ subtree: true });
        if (running.length === 0) {
          // Reduced motion (or an icon without a gesture): nothing to wait for.
          svg.classList.remove("ic-play");
          continue;
        }
        void Promise.allSettled(running.map((a) => a.finished)).then(() => svg.classList.remove("ic-play"));
      }
    };
    /** Every host around the target that the pointer or focus has just entered. */
    const enter = (target: EventTarget | null, from: EventTarget | null) => {
      let host = target instanceof Element ? target.closest(HOST) : null;
      while (host) {
        if (!(from instanceof Node && host.contains(from))) play(host);
        host = host.parentElement?.closest(HOST) ?? null;
      }
    };
    const onOver = (e: PointerEvent) => enter(e.target, e.relatedTarget);
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) enter(e.target, e.relatedTarget);
    };
    document.addEventListener("pointerover", onOver);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("focusin", onFocus);
    };
  }, []);
  return null;
}
