"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { scenes, type Scene } from "@/lib/imagery";

/** Each account screen has its own photograph and line, like the pages of a brochure. */
const SCENE: [prefix: string, scene: Scene, line: string][] = [
  ["/sign-up", "cabinLifestyle", "signUp"],
  ["/invite", "boarding", "invite"],
  ["/forgot-password", "rampDusk", "password"],
  ["/reset-password", "rampDusk", "password"],
  ["/two-factor", "cockpit", "security"],
  ["/setup-2fa", "cockpit", "security"],
  ["/pending", "terminal", "pending"],
  ["/sign-in", "hangar", "signIn"],
];

/**
 * The screen's photograph, in a quiet rounded panel to the right of the form
 * on a desktop, with one short line at its foot. Phones show the form only.
 */
export function AuthPhoto() {
  const t = useTranslations("authFrame");
  const pathname = usePathname();
  const [, scene, line] = SCENE.find(([p]) => pathname.startsWith(p)) ?? SCENE[SCENE.length - 1]!;
  return (
    <div className="sticky top-0 hidden h-dvh p-3 lg:block" aria-hidden>
      <div className="relative isolate h-full overflow-hidden rounded-2xl">
        <Image
          key={scene}
          src={scenes[scene]}
          alt=""
          fill
          priority
          // The panel is taller than it is wide: a landscape photo is cropped to fill its height.
          sizes="180vh"
          placeholder="blur"
          className="object-cover"
        />
        {/* A soft scrim at the foot only, so the line reads without dimming the photograph. */}
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/60 to-transparent" />
        <div className="animate-rise absolute inset-x-10 bottom-10 max-w-sm text-white" key={line}>
          <p className="text-[13px] font-medium text-white/70">{t(`${line}.eyebrow`)}</p>
          <p className="mt-2 text-2xl leading-snug font-normal tracking-[-0.01em]">
            {t(`${line}.light`)} {t(`${line}.strong`)}
          </p>
        </div>
      </div>
    </div>
  );
}
