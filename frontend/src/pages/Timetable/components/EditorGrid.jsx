import { useMemo } from "react";
import { Lock, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge.jsx";
import { cn } from "@/lib/utils";
import {
  groupLabel,
  isLocked,
  isSpecialization,
} from "@/components/timetable/timetable-helpers.js";
import { covers, placementLabel } from "./editor-helpers.jsx";

export function EditorLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-label="Legend">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] bg-steel" aria-hidden="true" />
        Theory
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] bg-sage" aria-hidden="true" />
        Lab / Practical
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Lock className="size-3" aria-hidden="true" />
        Fixed (locked, cannot move)
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Sparkles className="size-3" aria-hidden="true" />
        Specialization (backend moves only as a cohort)
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] border-2 border-[#0F172A] bg-transparent" aria-hidden="true" />
        Selected
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] bg-slate-200" aria-hidden="true" />
        Destination footprint
      </span>
    </div>
  );
}

export function ClassBadges({ cls }) {
  const practical = cls.session_type === "practical";
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      <Badge variant={practical ? "lab" : "theory"}>{practical ? "Lab" : "Theory"}</Badge>
      {isLocked(cls) ? (
        <Badge variant="danger">
          <Lock aria-hidden="true" />
          Fixed
        </Badge>
      ) : null}
      {isSpecialization(cls) ? (
        <Badge variant="secondary">
          <Sparkles aria-hidden="true" />
          Spec
        </Badge>
      ) : null}
      {cls.length > 1 ? <Badge variant="outline">× {cls.length} periods</Badge> : null}
    </span>
  );
}

/**
 * One scheduled class as a keyboard-focusable button. Locked and
 * specialization classes are selectable for details but never enter move
 * mode — the dialog explains why and offers no destination controls.
 */
function ClassCardButton({ cls, periods, selected, onSelect }) {
  const locked = isLocked(cls);
  const spec = !locked && isSpecialization(cls);
  return (
    <button
      type="button"
      onClick={() => onSelect(cls)}
      aria-pressed={selected}
      aria-label={`${locked ? "Fixed class" : spec ? "Specialization class" : "Movable class"}: ${cls.subject}, ${cls.faculty}, ${groupLabel(cls)}, Room ${cls.room}, ${placementLabel(cls, periods)}. Activate to ${locked || spec ? "view details" : "move"}.`}
      className={cn(
        "w-full rounded-md border p-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        cls.session_type === "practical"
          ? "border-sage/40 bg-sage-tint/40 hover:bg-sage-tint"
          : "border-steel/30 bg-steel-tint/40 hover:bg-steel-tint",
        selected && "border-[#0F172A] ring-2 ring-[#0F172A]",
        locked && "border-dashed opacity-90"
      )}
    >
      <span className="block text-sm leading-snug font-semibold text-ink" title={cls.subject}>
        {locked ? (
          <Lock className="mr-1 inline size-3" aria-hidden="true" />
        ) : spec ? (
          <Sparkles className="mr-1 inline size-3" aria-hidden="true" />
        ) : null}
        {cls.subject}
      </span>
      <ClassBadges cls={cls} />
      <span className="mt-1 block truncate text-xs text-ink" title={cls.faculty}>{cls.faculty}</span>
      <span
        className="block truncate text-xs text-muted-foreground"
        title={`${groupLabel(cls)} | Room ${cls.room}`}
      >
        {groupLabel(cls)} | Room {cls.room}
      </span>
    </button>
  );
}

/**
 * Day × period grid derived from the backend/config schedule structure
 * (never hardcoded). Rows are periods, columns are working days. A class
 * starts in its start-period cell; the tail periods it covers render a
 * slim continuation strip so a multi-period block visibly occupies its
 * whole footprint while keeping single-ScheduledClass semantics.
 */
export function EditorGrid({ days, periods, classes, selectedId, onSelect, today }) {
  const starters = useMemo(() => {
    const map = new Map();
    for (const cls of classes) {
      const key = `${cls.day}|${cls.start_period}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(cls);
    }
    return map;
  }, [classes]);

  const tails = useMemo(() => {
    const map = new Map();
    for (const cls of classes) {
      for (const p of covers(cls.start_period, cls.length).slice(1)) {
        const key = `${cls.day}|${p}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(cls);
      }
    }
    return map;
  }, [classes]);

  const selectedFootprint = useMemo(() => {
    const sel = classes.find((c) => c.id === selectedId);
    if (!sel) return new Set();
    return new Set(covers(sel.start_period, sel.length).map((p) => `${sel.day}|${p}`));
  }, [classes, selectedId]);

  const columns = `110px repeat(${days.length}, minmax(150px, 1fr))`;
  const minWidth = `calc(110px + ${days.length} * 150px)`;

  return (
    <div className="overflow-x-auto rounded-lg border border-line" role="grid" aria-label="Editable timetable grid">
      <div className="grid gap-px bg-line" style={{ gridTemplateColumns: columns, minWidth }} role="row">
        <div role="columnheader" className="sticky left-0 z-20 bg-muted px-2 py-2 text-xs font-semibold text-ink">
          Period / Day
        </div>
        {days.map((day) => {
          const isToday = today != null && day === today;
          return (
            <div
              key={day}
              role="columnheader"
              aria-label={isToday ? `${day} (today)` : day}
              className={cn(
                "bg-muted px-2 py-2 text-center text-xs font-semibold text-ink",
                isToday && "bg-slate-200/70"
              )}
            >
              {day}
              {isToday ? " · Today" : null}
            </div>
          );
        })}
      </div>
      {periods.map((label, period) => (
        <div
          key={period}
          role="row"
          aria-label={`Period ${period}`}
          className="grid gap-px border-t border-line bg-line"
          style={{ gridTemplateColumns: columns, minWidth }}
        >
          <div
            role="rowheader"
            className="sticky left-0 z-10 bg-steel-tint px-2 py-2 text-xs font-semibold text-ink tabular-nums"
          >
            P{period}
            <span className="block text-[0.65rem] font-normal whitespace-normal">{label}</span>
          </div>
          {days.map((day) => {
            const key = `${day}|${period}`;
            const cards = starters.get(key) ?? [];
            const continuations = tails.get(key) ?? [];
            const isDest = selectedFootprint.has(key);
            return (
              <div
                key={key}
                role="gridcell"
                aria-label={`${day} period ${period}${cards.length === 0 ? ": no class starts here" : `: ${cards.length} class${cards.length === 1 ? "" : "es"}`}`}
                className={cn("min-h-[5rem] space-y-1.5 bg-panel p-1.5", isDest && "bg-slate-100")}
              >
                {cards.map((cls) => (
                  <ClassCardButton
                    key={cls.id}
                    cls={cls}
                    periods={periods}
                    selected={cls.id === selectedId}
                    onSelect={onSelect}
                  />
                ))}
                {continuations.map((cls) => (
                  <div
                    key={`tail-${cls.id}`}
                    aria-hidden="true"
                    title={`Continued: ${cls.subject} (${cls.length} periods from P${cls.start_period})`}
                    className={cn(
                      "rounded-sm border-l-4 px-1.5 py-0.5 text-[0.65rem] text-muted-foreground",
                      cls.session_type === "practical"
                        ? "border-sage bg-sage-tint/50"
                        : "border-steel bg-steel-tint/50"
                    )}
                  >
                    ↳ {cls.subject} (cont.)
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/**
 * Mini destination-footprint strip: every period of the destination day,
 * with the covered footprint highlighted and other overlapping classes
 * named. Informational only — the backend decides validity.
 */
