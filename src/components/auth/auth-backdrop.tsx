"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import { scenes, type Scene } from "@/lib/imagery";
import { cn } from "@/lib/utils";

/** How long each photograph of the story stays up. */
const SLIDE_MS = 6500;

/** Sign-in and sign-up tell what the portal does, one photograph at a time, like stories. */
const STORY: [scene: Scene, key: string][] = [
  ["hangarBright", "hangar"],
  ["boarding", "live"],
  ["cabinLifestyle", "finances"],
];

/** Every other account screen keeps its own photograph and line. */
const SCENE: [prefix: string, scene: Scene, line: string][] = [
  ["/invite", "boarding", "invite"],
  ["/forgot-password", "rampDusk", "password"],
  ["/reset-password", "rampDusk", "password"],
  ["/two-factor", "cockpit", "security"],
  ["/setup-2fa", "cockpit", "security"],
  ["/pending", "terminal", "pending"],
];

type Slide = { scene: Scene; title: string; body: string };

/** With reduced motion, the story waits for a click instead of playing on its own. */
const REDUCED = "(prefers-reduced-motion: reduce)";
const prefersStill = () => window.matchMedia(REDUCED).matches;
function onMotionPreference(change: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

/**
 * The photographs beside the account screens: a tall rounded panel on the left on a
 * desktop, a banner across the top on a phone. Sign-in and sign-up play a short story
 * with progress bars; a click moves to the next photograph. Decorative, so hidden from
 * screen readers: the form beside it says everything that matters.
 */
export function AuthPhoto() {
  const t = useTranslations("authFrame");
  const pathname = usePathname();
  const single = SCENE.find(([p]) => pathname.startsWith(p));
  const slides: Slide[] = single
    ? [{ scene: single[1], title: `${t(`${single[2]}.light`)} ${t(`${single[2]}.strong`)}`, body: "" }]
    : STORY.map(([scene, key]) => ({ scene, title: t(`story.${key}.title`), body: t(`story.${key}.body`) }));

  const [index, setIndex] = useState(0);
  const still = useSyncExternalStore(onMotionPreference, prefersStill, () => false);
  const current = Math.min(index, slides.length - 1);
  const story = slides.length > 1;

  useEffect(() => {
    if (!story || still) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % slides.length), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [current, story, still, slides.length]);

  return (
    <div className="relative h-[248px] sm:h-[300px] lg:sticky lg:top-0 lg:h-dvh lg:p-3" aria-hidden>
      <div
        className={cn("theme-dark relative isolate h-full overflow-hidden lg:rounded-2xl", story && "cursor-pointer")}
        onClick={story ? () => setIndex((current + 1) % slides.length) : undefined}
      >
        {slides.map((slide, i) => (
          <Image
            key={slide.scene}
            src={scenes[slide.scene]}
            alt=""
            fill
            priority={i === 0}
            // A landscape photograph fills a panel taller than it is wide: it is cropped to the height.
            sizes="(min-width: 1024px) 150vh, 100vw"
            placeholder="blur"
            className={cn(
              "object-cover transition-opacity duration-1000",
              i === current ? "animate-ken-burns opacity-100" : "opacity-0",
            )}
          />
        ))}
        {/* Darker at the top for the progress bars, and at the foot for the words. */}
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

        {story ? (
          <div className="absolute inset-x-5 top-4 flex gap-1.5 sm:inset-x-8 lg:inset-x-10 lg:top-10">
            {slides.map((slide, i) => (
              <span key={slide.scene} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                <span
                  key={i === current ? `on-${current}` : "off"}
                  className={cn(
                    "block h-full rounded-full bg-white",
                    i < current ? "w-full" : i > current ? "w-0" : still ? "w-full" : "animate-story-fill",
                  )}
                  style={i === current && !still ? { animationDuration: `${SLIDE_MS}ms` } : undefined}
                />
              </span>
            ))}
          </div>
        ) : null}

        <div
          key={current}
          className="animate-rise absolute inset-x-5 bottom-6 max-w-lg text-white sm:inset-x-8 sm:bottom-8 lg:inset-x-10 lg:bottom-12"
        >
          <p className="text-[24px] leading-[1.15] font-normal tracking-[-0.015em] text-balance sm:text-[28px] lg:text-[36px]">
            {slides[current]!.title}
          </p>
          {slides[current]!.body ? (
            <p className="mt-3 hidden max-w-md text-[15px] leading-relaxed text-white/75 lg:block">
              {slides[current]!.body}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
