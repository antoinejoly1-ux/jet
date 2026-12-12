import Link from "next/link";
import type { ReactNode } from "react";
import { LogoHorizontal } from "@/components/brand/logo";

/** Pages anyone can read, signed in or not: a calm single column under the wordmark. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-surface text-text min-h-dvh">
      <header className="border-border border-b">
        <div className="mx-auto flex h-16 max-w-2xl items-center px-5 sm:px-6">
          <Link href="/" className="-m-1 p-1">
            <LogoHorizontal className="h-[18px] w-auto" title="Univair Management" />
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-2xl px-5 py-12 sm:px-6 sm:py-16">
        {children}
      </main>
    </div>
  );
}
