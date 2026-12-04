import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Layers, Plus, Trash2, UsersRound } from "lucide-react";

import { Page, Panel } from "@/components/layout/page.jsx";
import { EmptyState, PageLoading, QueryError } from "@/components/feedback/data-states.jsx";
import { Badge } from "@/components/ui/badge.jsx";
import { Button } from "@/components/ui/button.jsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.jsx";
import { DeleteConfirmDialog } from "@/components/feedback/mutation.jsx";
import { emitOnSuccess, ENROLLMENTS_DELETE_DOMAINS } from "@/lib/propagation.js";
import { useApi } from "@/hooks/use-api.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import {
  deleteEnrollment,
  getEnrollmentSections,
  getEnrollments,
} from "@/services/api/enrollments.js";
import { getRooms } from "@/services/api/rooms.js";
import { AddEnrollmentDialog } from "./components/AddEnrollmentDialog.jsx";
import { PreferredRoomControl } from "./components/PreferredRoomControl.jsx";

export function EnrollmentsPage() {
  const toast = useToast();
  const { data, error, isLoading, retry } = useApi(getEnrollments, ["enrollments"]);
  const [addOpen, setAddOpen] = useState(false);
  const [addKey, setAddKey] = useState(0);
  const [pendingDelete, setPendingDelete] = useState(null);
  const deletion = useMutation(deleteEnrollment);

  function openAddDialog() {
    setAddKey((key) => key + 1);
    setAddOpen(true);
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    const result = await deletion.execute(pendingDelete.id);
    if (result.ok) {
      toast.success(result.data.message || "Enrollment deleted.");
      setPendingDelete(null);
      retry();
      emitOnSuccess(result, ENROLLMENTS_DELETE_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not delete enrollment.");
    }
  }

  if (isLoading && !data) {
    return (
      <Page
        title="Enrollments & Sections"
        subtitle="Cohorts with auto-generated sections and lab groups."
      >
        <PageLoading rows={6} label="Loading enrollments…" />
      </Page>
    );
  }

  if (error && !data) {
    return (
      <Page
        title="Enrollments & Sections"
        subtitle="Cohorts with auto-generated sections and lab groups."
      >
        <QueryError error={error} onRetry={retry} />
      </Page>
    );
  }

  const enrollments = data.enrollments ?? [];
  const programs = data.programs ?? [];
  const deleteLabel = pendingDelete
    ? `${pendingDelete.program_name} ${pendingDelete.year_label}`
    : "";

  return (
    <Page
      title="Enrollments & Sections"
      subtitle={
        enrollments.length === 0
          ? "Cohorts with auto-generated sections and lab groups."
          : `${enrollments.length} ${enrollments.length === 1 ? "enrollment" : "enrollments"} · program → enrollment → section → lab group`
      }
      actions={
        <Button onClick={openAddDialog}>
          <Plus aria-hidden="true" />
          Add Enrollment
        </Button>
      }
    >
      {enrollments.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title="No enrollments yet"
          description={
            programs.length === 0
              ? "Add a program first, then add your first enrollment cohort."
              : "Add your first enrollment cohort to get started."
          }
          action={
            <Button onClick={openAddDialog} className="mt-2">
              <Plus aria-hidden="true" />
              Add Enrollment
            </Button>
          }
        />
      ) : (
        <Panel accent="steel" title="All enrollments">
          <Table aria-label="Enrollments">
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Program</TableHead>
                <TableHead scope="col">Year</TableHead>
                <TableHead scope="col">Total Students</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {enrollments.map((enrollment) => (
                <TableRow key={enrollment.id}>
                  <TableCell className="font-medium text-ink">{enrollment.program_name}</TableCell>
                  <TableCell>{enrollment.year_label}</TableCell>
                  <TableCell className="tabular-nums">
                    {enrollment.total_students} students
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link
                          to={`/enrollments/${enrollment.id}/sections`}
                          aria-label={`View sections for ${enrollment.program_name} ${enrollment.year_label}`}
                        >
                          <Layers aria-hidden="true" />
                          View Sections
                        </Link>
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <Link
                          to={`/enrollments/${enrollment.id}/specializations`}
                          aria-label={`Manage specializations for ${enrollment.program_name} ${enrollment.year_label}`}
                        >
                          Specializations
                        </Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPendingDelete(enrollment)}
                        aria-label={`Delete enrollment ${enrollment.program_name} ${enrollment.year_label}`}
                      >
                        <Trash2 aria-hidden="true" className="text-signal" />
                        Delete
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}

      <AddEnrollmentDialog
        key={addKey}
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreated={retry}
        programs={programs}
      />
      <DeleteConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
            deletion.reset();
          }
        }}
        title={`Delete enrollment ${deleteLabel}?`}
        description="This also deletes its sections and lab groups. This cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        isConfirming={deletion.isSubmitting}
        error={deletion.error}
      />
    </Page>
  );
}

export function SectionsPage() {
  const { eid } = useParams();
  const fetcher = useCallback(() => getEnrollmentSections(eid), [eid]);
  const { data, error, isLoading, retry } = useApi(fetcher, ["sections"]);
  const roomsQuery = useApi(getRooms, ["rooms"]);

  if (isLoading && !data) {
    return (
      <Page
        title="Sections"
        subtitle="Auto-generated sections and lab groups for one enrollment."
        breadcrumbs={[
          { label: "Enrollments", to: "/enrollments" },
          { label: "Sections" },
        ]}
      >
        <PageLoading rows={5} label="Loading sections…" />
      </Page>
    );
  }

  if (error && !data) {
    return (
      <Page
        title="Sections"
        subtitle="Auto-generated sections and lab groups for one enrollment."
        breadcrumbs={[
          { label: "Enrollments", to: "/enrollments" },
          { label: "Sections" },
        ]}
      >
        <QueryError error={error} onRetry={retry} />
      </Page>
    );
  }

  const enrollment = data.enrollment ?? {};
  const sections = data.sections ?? [];
  const rooms = roomsQuery.data ?? [];
  const roomsLoading = roomsQuery.isLoading && !roomsQuery.data;
  const roomsUnavailable = roomsQuery.error != null && !roomsQuery.data;
  const labGroupCount = sections.reduce(
    (total, section) => total + (section.lab_groups?.length ?? 0),
    0
  );
  const contextLabel = `${enrollment.program_name ?? "?"} · ${enrollment.year_label ?? "?"}`;

  return (
    <Page
      title={`Sections — ${contextLabel}`}
      subtitle={
        sections.length === 0
          ? "Auto-generated sections and lab groups for one enrollment."
          : `${sections.length} ${sections.length === 1 ? "section" : "sections"} · ${labGroupCount} lab ${labGroupCount === 1 ? "group" : "groups"} · ${enrollment.total_students ?? 0} students total`
      }
      breadcrumbs={[
        { label: "Enrollments", to: "/enrollments" },
        { label: contextLabel },
      ]}
      actions={
        <div className="flex gap-2">
          <Button asChild size="sm">
            <Link to={`/enrollments/${eid}/specializations`}>
              <Layers aria-hidden="true" />
              Specializations
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/enrollments">
              <ArrowLeft aria-hidden="true" />
              Back to Enrollments
            </Link>
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <Panel
          accent="brass"
          title="Enrollment"
          description="Program, year, and total students for this cohort."
        >
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">Program</dt>
              <dd className="mt-0.5 text-sm font-medium text-ink">
                {enrollment.program_name ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Year</dt>
              <dd className="mt-0.5 text-sm font-medium text-ink">
                {enrollment.year_label ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Total students</dt>
              <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">
                {enrollment.total_students ?? "—"}
              </dd>
            </div>
          </dl>
        </Panel>

        {sections.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No sections for this enrollment"
            description="Sections are auto-generated when the enrollment is created in the backend."
          />
        ) : (
          <div className="grid gap-5 xl:grid-cols-2">
            {sections.map((section) => (
              <Panel
                key={section.id}
                accent="steel"
                title={section.name}
                description={`${section.student_count} students · ${section.lab_groups?.length ?? 0} lab ${(section.lab_groups?.length ?? 0) === 1 ? "group" : "groups"}`}
              >
                {(section.lab_groups?.length ?? 0) === 0 ? (
                  <p className="text-sm text-muted-foreground">No lab groups in this section.</p>
                ) : (
                  <Table aria-label={`Lab groups in ${section.name}`}>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Lab Group</TableHead>
                        <TableHead scope="col">Students</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(section.lab_groups ?? []).map((group) => (
                        <TableRow key={group.id}>
                          <TableCell>
                            <Badge variant="secondary">{group.name}</Badge>
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {group.student_count} students
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                {roomsUnavailable ? (
                  <p className="mt-4 text-xs font-medium text-signal" role="alert">
                    Room list unavailable — preferred room cannot be changed right now.
                  </p>
                ) : (
                  <PreferredRoomControl
                    key={`${section.id}-${section.preferred_theory_room_id ?? "none"}`}
                    section={section}
                    rooms={rooms}
                    roomsLoading={roomsLoading}
                    roomsUnavailable={false}
                    onSaved={retry}
                  />
                )}
              </Panel>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
}
