import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ArrowLeft, CalendarDays } from "lucide-react";

import { Page, Panel } from "@/components/layout/page.jsx";
import { EmptyState, PageLoading, QueryError } from "@/components/feedback/data-states.jsx";
import { Button } from "@/components/ui/button.jsx";
import { Label } from "@/components/ui/label.jsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.jsx";
import {
  groupLabel,
  isMovable,
  summarizeEditorClasses,
  todayAbbrev,
} from "@/components/timetable/timetable-helpers.js";
import { useApi } from "@/hooks/use-api.js";
import { getRooms } from "@/services/api/rooms.js";
import { getScheduledClasses } from "@/services/api/schedule.js";
import { EditorGrid, EditorLegend } from "./components/EditorGrid.jsx";
import { MoveDialog } from "./components/MoveDialog.jsx";
import { DetailsDialog } from "./components/DetailsDialog.jsx";

function fetchEditorData() {
  return Promise.all([getScheduledClasses(), getRooms()]).then(
    ([schedule, rooms]) => ({
      classes: schedule.classes ?? [],
      days: schedule.days ?? [],
      periods: schedule.periods ?? [],
      hasSchedule: schedule.has_schedule ?? false,
      rooms: rooms ?? [],
    })
  );
}

export function TimetableEditorPage() {
  const query = useApi(fetchEditorData, ["schedule", "rooms"]);
  const [selectedId, setSelectedId] = useState(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState("all");
  const [facultyFilter, setFacultyFilter] = useState("all");
  const [dayFilter, setDayFilter] = useState("all");
  // Informational today marker only (computed once — no timer, no refetch).
  const today = useMemo(() => todayAbbrev(), []);

  const remoteData = query.data;
  const classes = useMemo(() => remoteData?.classes ?? [], [remoteData]);
  const days = useMemo(() => remoteData?.days ?? [], [remoteData]);
  const periods = useMemo(() => remoteData?.periods ?? [], [remoteData]);
  const rooms = useMemo(() => remoteData?.rooms ?? [], [remoteData]);

  const selected = classes.find((c) => c.id === selectedId) ?? null;

  const groupOptions = useMemo(
    () => [...new Set(classes.map(groupLabel))].sort((a, b) => a.localeCompare(b)),
    [classes]
  );
  const facultyOptions = useMemo(
    () => [...new Set(classes.map((c) => c.faculty))].sort((a, b) => a.localeCompare(b)),
    [classes]
  );
  const visible = useMemo(
    () =>
      classes.filter(
        (c) =>
          (groupFilter === "all" || groupLabel(c) === groupFilter) &&
          (facultyFilter === "all" || c.faculty === facultyFilter) &&
          (dayFilter === "all" || c.day === dayFilter)
      ),
    [classes, groupFilter, facultyFilter, dayFilter]
  );
  // The day filter hides whole day columns (display-only); every move is
  // still validated against the full schedule by the backend.
  const shownDays = useMemo(
    () => (dayFilter === "all" ? days : days.filter((d) => d === dayFilter)),
    [days, dayFilter]
  );
  const summary = useMemo(() => summarizeEditorClasses(classes), [classes]);
  const hasActiveFilters = groupFilter !== "all" || facultyFilter !== "all" || dayFilter !== "all";

  function clearFilters() {
    setGroupFilter("all");
    setFacultyFilter("all");
    setDayFilter("all");
  }

  function handleSelect(cls) {
    setSelectedId(cls.id);
    if (isMovable(cls)) {
      setDetailsOpen(false);
      setMoveOpen(true);
    } else {
      setMoveOpen(false);
      setDetailsOpen(true);
    }
  }

  function closeDialogs() {
    setMoveOpen(false);
    setDetailsOpen(false);
  }

  /** Successful apply: close, clear stale selection, authoritative refetch. */
  function handleApplied() {
    closeDialogs();
    setSelectedId(null);
    query.retry();
  }

  function clearSelection() {
    closeDialogs();
    setSelectedId(null);
  }

  if (query.isLoading && !query.data) {
    return (
      <Page
        title="Timetable Editor"
        subtitle="Move classes with backend validation — nothing regenerates the timetable."
        breadcrumbs={[{ label: "Timetable", to: "/timetable" }, { label: "Editor" }]}
      >
        <PageLoading rows={8} label="Loading timetable editor…" />
      </Page>
    );
  }

  if (!query.data) {
    return (
      <Page
        title="Timetable Editor"
        subtitle="Move classes with backend validation — nothing regenerates the timetable."
        breadcrumbs={[{ label: "Timetable", to: "/timetable" }, { label: "Editor" }]}
      >
        <QueryError error={query.error} onRetry={query.retry} />
      </Page>
    );
  }

  const empty = classes.length === 0;

  return (
    <Page
      title="Timetable Editor"
      subtitle="Select a class, validate the destination with the backend, then apply. The timetable is never regenerated here."
      breadcrumbs={[{ label: "Timetable", to: "/timetable" }, { label: "Editor" }]}
      actions={
        selected ? (
          <Button variant="outline" size="sm" onClick={clearSelection}>
            Clear selection
          </Button>
        ) : null
      }
    >
      <div className="space-y-4">
        <EditorLegend />
        <p className="text-xs text-muted-foreground" role="status">
          {summary.total} {summary.total === 1 ? "class" : "classes"} · {summary.movable} movable ·{" "}
          {summary.fixed} fixed · {summary.spec} specialization
          {summary.multi > 0 ? ` · ${summary.multi} multi-period` : ""}
          {today != null && days.includes(today) ? ` · Today: ${today}` : ""}
        </p>
        {empty ? (
          <EmptyState
            icon={CalendarDays}
            title="No timetable to edit yet"
            description="No scheduled classes exist. Generate a timetable first — the editor never runs the scheduler itself."
            action={
              <Button asChild className="mt-2">
                <Link to="/timetable">Go to timetable generation</Link>
              </Button>
            }
          />
        ) : (
          <>
            <Panel
              accent="steel"
              title="View controls"
              description="Filters only change what the grid shows — every move is still validated against the full schedule by the backend."
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <Label htmlFor="editor-group-filter">Section / group</Label>
                  <Select value={groupFilter} onValueChange={setGroupFilter}>
                    <SelectTrigger id="editor-group-filter" className="mt-1.5">
                      <SelectValue placeholder="All groups" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All groups</SelectItem>
                      {groupOptions.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="editor-faculty-filter">Faculty</Label>
                  <Select value={facultyFilter} onValueChange={setFacultyFilter}>
                    <SelectTrigger id="editor-faculty-filter" className="mt-1.5">
                      <SelectValue placeholder="All faculty" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All faculty</SelectItem>
                      {facultyOptions.map((f) => (
                        <SelectItem key={f} value={f}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="editor-day-filter">Day</Label>
                  <Select value={dayFilter} onValueChange={setDayFilter}>
                    <SelectTrigger id="editor-day-filter" className="mt-1.5">
                      <SelectValue placeholder="All days" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All days</SelectItem>
                      {days.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                          {d === today ? " (today)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-2">
                  <p className="text-sm text-muted-foreground" role="status">
                    Showing {visible.length} of {classes.length}{" "}
                    {classes.length === 1 ? "class" : "classes"}
                    {days.length > 0 && periods.length > 0 ? (
                      <>
                        {" "}· {days.length} days × {periods.length} periods
                      </>
                    ) : null}
                  </p>
                  {hasActiveFilters ? (
                    <Button variant="ghost" size="sm" onClick={clearFilters}>
                      Clear
                    </Button>
                  ) : null}
                </div>
              </div>
            </Panel>
            {visible.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No classes match these filters"
                description="The timetable exists — loosen the section, faculty, or day filter to see classes again."
                action={
                  <Button variant="outline" className="mt-2" onClick={clearFilters}>
                    Clear all filters
                  </Button>
                }
              />
            ) : (
              <EditorGrid
                days={shownDays}
                periods={periods}
                classes={visible}
                selectedId={selectedId}
                onSelect={handleSelect}
                today={today}
              />
            )}
            <p className="text-xs text-muted-foreground">
              Click a class to {`move it (movable classes) or inspect it (fixed and specialization classes)`}.
              Multi-period blocks show as one card plus continuation strips — the whole block always moves together,
              and block length cannot be changed here.
            </p>
            <div>
              <Button asChild variant="outline" size="sm">
                <Link to="/timetable">
                  <ArrowLeft aria-hidden="true" />
                  Back
                </Link>
              </Button>
            </div>
          </>
        )}
      </div>

      {selected && isMovable(selected) ? (
        <MoveDialog
          key={selected.id}
          cls={selected}
          days={days}
          periods={periods}
          rooms={rooms}
          classes={classes}
          open={moveOpen}
          onOpenChange={(open) => {
            if (!open) clearSelection();
            else setMoveOpen(true);
          }}
          onApplied={handleApplied}
          onStale={query.retry}
        />
      ) : null}
      {selected && !isMovable(selected) ? (
        <DetailsDialog
          cls={selected}
          periods={periods}
          open={detailsOpen}
          onOpenChange={(open) => {
            if (!open) clearSelection();
            else setDetailsOpen(true);
          }}
        />
      ) : null}
    </Page>
  );
}
