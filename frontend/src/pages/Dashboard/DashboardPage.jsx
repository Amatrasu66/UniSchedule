import { Link } from "react-router";
import {
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  DoorOpen,
  School,
  Users,
  UsersRound,
} from "lucide-react";

import { InfoDrawerButton } from "@/components/layout/InfoDrawerButton.jsx";
import { Page } from "@/components/layout/page.jsx";
import { StatCard } from "@/components/dashboard/StatCard.jsx";
import { EmptyState, PageLoading, QueryError } from "@/components/feedback/data-states.jsx";
import { Button } from "@/components/ui/button.jsx";
import { useApi } from "@/hooks/use-api.js";
import { getDashboard } from "@/services/api/dashboard.js";
import { cn } from "@/lib/utils";

const TILES = [
  { key: "rooms", label: "Rooms", to: "/rooms", icon: DoorOpen },
  { key: "faculty", label: "Faculty", to: "/faculty", icon: Users },
  { key: "programs", label: "Programs", to: "/programs", icon: School },
  { key: "enrollments", label: "Enrollments", to: "/enrollments", icon: UsersRound },
  { key: "sections", label: "Sections (auto-generated)", to: "/enrollments", icon: UsersRound },
  { key: "subjects", label: "Subjects", to: "/subjects", icon: BookOpen },
  { key: "assignments", label: "Teaching Assignments", to: "/assignments", icon: ClipboardCheck },
  { key: "scheduled", label: "Scheduled Class Blocks", to: "/timetable", icon: CalendarCheck },
];

function GettingStartedDrawer({ counts }) {
  // Step completion is derived from real counts — no fabricated progress.
  const steps = [
    { label: "Config", to: "/config", done: true, hint: "working days, periods, breaks, size limits" },
    { label: "Rooms", to: "/rooms", done: counts.rooms > 0, hint: "theory rooms and labs with capacity" },
    { label: "Faculty", to: "/faculty", done: counts.faculty > 0, hint: "roster, loads, availability" },
    { label: "Programs", to: "/programs", done: counts.programs > 0, hint: "e.g. BCA, B.Tech CSE" },
    { label: "Enrollments", to: "/enrollments", done: counts.enrollments > 0, hint: "sections auto-generated" },
    { label: "Subjects", to: "/subjects", done: counts.subjects > 0, hint: "per enrollment" },
    { label: "Teaching Assignments", to: "/assignments", done: counts.assignments > 0, hint: "who teaches what" },
    { label: "Timetable", to: "/timetable", done: counts.scheduled > 0, hint: "generate the schedule" },
  ];

  return (
    <InfoDrawerButton
      buttonLabel="Getting started"
      icon={Compass}
      title="Getting started"
      description="Follow these steps to configure your institution and generate a conflict-free timetable."
    >
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li key={step.label} className="flex items-start gap-3 text-sm">
              {step.done ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-sage" aria-label="Done" />
              ) : (
                <span
                  className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[0.65rem] font-medium text-slate-500"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
              )}
              <span className={cn(!step.done && "text-slate-600")}>
                <Link
                  to={step.to}
                  className="font-medium text-[#0F172A] underline underline-offset-4 hover:text-slate-700"
                >
                  {step.label}
                </Link>{" "}
                <span className="text-slate-500">— {step.hint}.</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-wrap gap-2 pt-2">
        <Button asChild>
          <Link to="/timetable">Go to Timetable</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/import">Or import from CSV</Link>
        </Button>
      </div>
    </InfoDrawerButton>
  );
}

export function DashboardPage() {
  const { data, error, isLoading, retry } = useApi(getDashboard, ["dashboard"]);

  if (isLoading && !data) {
    return (
      <Page title="Dashboard" subtitle="A quick look at what's been set up so far.">
        <PageLoading rows={8} label="Loading dashboard…" />
      </Page>
    );
  }

  if (error && !data) {
    return (
      <Page title="Dashboard" subtitle="A quick look at what's been set up so far.">
        <QueryError error={error} onRetry={retry} />
      </Page>
    );
  }

  const counts = data.counts ?? {};
  const tiles = TILES.map((tile) => ({ ...tile, value: counts[tile.key] ?? 0 }));

  return (
    <Page
      title="Dashboard"
      subtitle={data.session_name || "A quick look at what's been set up so far."}
      actions={<GettingStartedDrawer counts={counts} />}
    >
      {tiles.length === 0 ? (
        <EmptyState title="No dashboard data" description="The server returned no summary counts." />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {tiles.map((tile) => (
            <StatCard key={tile.key} label={tile.label} value={tile.value} icon={tile.icon} to={tile.to} />
          ))}
        </div>
      )}

      <div className="flex flex-col items-center justify-center py-16 text-center select-none sm:py-24">
        <span className="font-display text-4xl font-bold tracking-tight text-[#0F172A] sm:text-5xl">
          UniSchedule
        </span>
        <p className="mt-2 text-sm text-slate-500">University scheduling</p>
      </div>
    </Page>
  );
}
