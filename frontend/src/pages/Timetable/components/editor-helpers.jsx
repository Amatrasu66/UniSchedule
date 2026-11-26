import { groupLabel, isLocked, isSpecialization } from "@/components/timetable/timetable-helpers.js";

export function placementLabel(cls, periods) {
  const time = periods[cls.start_period] ?? `Period ${cls.start_period}`;
  const plural = cls.length === 1 ? "period" : "periods";
  return `${cls.day} · P${cls.start_period} (${time}) × ${cls.length} ${plural}`;
}

export function covers(start, length) {
  return Array.from({ length }, (_, i) => start + i);
}

export function findOverlaps(classes, excludeId, day, start, length) {
  const want = new Set(covers(start, length));
  return (classes ?? []).filter((other) => {
    if (other.id === excludeId || other.day !== day) return false;
    return covers(other.start_period, other.length).some((p) => want.has(p));
  });
}

export function CurrentPlacement({ cls, periods }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/40 p-3 text-sm sm:grid-cols-4">
      <div>
        <dt className="text-xs text-muted-foreground">Placement</dt>
        <dd className="font-medium text-ink">{placementLabel(cls, periods)}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Room</dt>
        <dd className="font-medium text-ink">{cls.room}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Faculty</dt>
        <dd className="font-medium text-ink">{cls.faculty}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Group</dt>
        <dd className="font-medium text-ink">
          {groupLabel(cls)}
          {isSpecialization(cls) ? " · Specialization" : ""}
          {isLocked(cls) ? " · Fixed" : ""}
        </dd>
      </div>
    </dl>
  );
}
