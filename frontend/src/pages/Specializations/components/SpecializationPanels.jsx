import { useMemo } from "react";
import { Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert.jsx";
import { Badge } from "@/components/ui/badge.jsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.jsx";
import { Panel } from "@/components/layout/page.jsx";

export function SessionTypeBadge({ sessionType }) {
  const isPractical = sessionType === "practical";
  return <Badge variant={isPractical ? "lab" : "theory"}>{isPractical ? "Practical" : "Theory"}</Badge>;
}

export function SyncNotice() {
  return (
    <Alert variant="info">
      <Info aria-hidden="true" />
      <AlertTitle>How specializations behave</AlertTitle>
      <AlertDescription>
        <p>
          All specializations in one enrollment share identical synchronized slots; participating
          sections are blocked from normal teaching during those slots. Changes here apply to
          future timetable generations — the current timetable is never regenerated.
        </p>
      </AlertDescription>
    </Alert>
  );
}

/**
 * Create-specialization dialog. The enrollment/cohort is fixed by the page
 * route; only the backend-required fields are collected. Block-length and
 * capacity rules stay server-side — the form only rejects trivially
 * invalid input before submitting.
 */

export function CapacityPanel({ specialization, sections }) {
  const memberships = specialization.memberships ?? [];
  const sectionById = useMemo(() => {
    const map = new Map();
    for (const section of sections) map.set(String(section.id), section);
    return map;
  }, [sections]);
  const total = specialization.total_students ?? 0;

  if (memberships.length === 0) {
    return (
      <Panel accent="steel" title="Capacity & headcount" description="How many students participate.">
        <p className="text-sm text-muted-foreground">
          No members yet — total headcount is 0. The specialization room must accommodate the total
          once sections join.
        </p>
      </Panel>
    );
  }

  return (
    <Panel
      accent="steel"
      title="Capacity & headcount"
      description={`${memberships.length} ${memberships.length === 1 ? "section participates" : "sections participate"} · ${total} students total. Room capacity is validated server-side at schedule time.`}
    >
      <Table aria-label="Membership headcounts">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Section</TableHead>
            <TableHead scope="col">Joining</TableHead>
            <TableHead scope="col">Section size</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {memberships.map((membership) => {
            const section = sectionById.get(String(membership.section_id));
            return (
              <TableRow key={membership.id ?? membership.section_id}>
                <TableCell className="font-medium text-ink">
                  {membership.section_name ?? section?.name ?? `Section ${membership.section_id}`}
                </TableCell>
                <TableCell className="tabular-nums">{membership.student_count} students</TableCell>
                <TableCell className="tabular-nums">
                  {section ? `${section.student_count} students` : "—"}
                </TableCell>
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell className="font-medium text-ink">Total</TableCell>
            <TableCell className="tabular-nums font-medium text-ink" colSpan={2}>
              {total} students
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Panel>
  );
}

export function ScheduleFootprintPanel({ specialization }) {
  const slots = specialization.slots ?? [];
  const classes = specialization.scheduled_classes ?? [];

  return (
    <Panel
      accent="brass"
      title="Schedule footprint"
      description="Synchronized slots and placed classes for this specialization (read-only)."
    >
      {slots.length === 0 && classes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Not yet scheduled. Membership changes apply to future timetable generations — nothing here
          triggers a regeneration.
        </p>
      ) : (
        <div className="space-y-4">
          {slots.length > 0 ? (
            <Table aria-label="Synchronized slots">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Day</TableHead>
                  <TableHead scope="col">Start period</TableHead>
                  <TableHead scope="col">Length</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {slots.map((slot) => (
                  <TableRow key={slot.id}>
                    <TableCell className="font-medium text-ink">{slot.day}</TableCell>
                    <TableCell className="tabular-nums">{slot.start_period}</TableCell>
                    <TableCell className="tabular-nums">{slot.length}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
          {classes.length > 0 ? (
            <Table aria-label="Scheduled specialization classes">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Subject</TableHead>
                  <TableHead scope="col">Faculty</TableHead>
                  <TableHead scope="col">Room</TableHead>
                  <TableHead scope="col">Day</TableHead>
                  <TableHead scope="col">Period</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {classes.map((cls) => (
                  <TableRow key={cls.id}>
                    <TableCell className="font-medium text-ink">{cls.subject ?? "—"}</TableCell>
                    <TableCell>{cls.faculty ?? "—"}</TableCell>
                    <TableCell>{cls.room ?? "—"}</TableCell>
                    <TableCell>{cls.day}</TableCell>
                    <TableCell className="tabular-nums">{cls.start_period}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Specialization classes cannot be moved independently — they stay synchronized across the
            enrollment. Use the timetable&apos;s manual editing only for normal classes.
          </p>
        </div>
      )}
    </Panel>
  );
}

/**
 * Enrollment-scoped specialization list: Enrollment → Sections →
 * Specializations. Create/delete live here; managing memberships lives on
 * the detail route. Never touches POST /api/schedule/run.
 */
