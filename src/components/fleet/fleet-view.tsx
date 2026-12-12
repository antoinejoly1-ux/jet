"use client";

import { LayoutGrid, List } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FLEET_VIEW_COOKIE, type FleetLayout } from "./fleet-view-cookie";

const Ctx = createContext<{ view: FleetLayout; setView: (v: FleetLayout) => void } | null>(null);

/** Holds the fleet's layout for the toggle in the header and the list below it. */
export function FleetViewProvider({ initial, children }: { initial: FleetLayout; children: ReactNode }) {
  const [view, setState] = useState(initial);
  const setView = (v: FleetLayout) => {
    setState(v);
    document.cookie = `${FLEET_VIEW_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
  };
  return <Ctx.Provider value={{ view, setView }}>{children}</Ctx.Provider>;
}

function useFleetView() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("FleetViewProvider missing");
  return ctx;
}

/** List or grid: a two-stop track, the current stop in the accent fill. */
export function FleetViewToggle({
  label,
  listLabel,
  gridLabel,
}: {
  label: string;
  listLabel: string;
  gridLabel: string;
}) {
  const { view, setView } = useFleetView();
  const stops = [
    { value: "list" as const, label: listLabel, Icon: List },
    { value: "grid" as const, label: gridLabel, Icon: LayoutGrid },
  ];
  return (
    <div role="group" aria-label={label} className="track">
      {stops.map(({ value, label: stopLabel, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          aria-label={stopLabel}
          title={stopLabel}
          onClick={() => setView(value)}
          className={cn(
            "inline-flex h-[26px] w-8 items-center justify-center rounded-full transition-colors",
            view === value ? "accent-fill" : "text-muted hover:text-text",
          )}
        >
          <Icon className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      ))}
    </div>
  );
}

/** Shows the layout chosen: both are drawn on the server, only one is in the page. */
export function FleetViewSwitch({ list, grid }: { list: ReactNode; grid: ReactNode }) {
  return useFleetView().view === "grid" ? grid : list;
}
