import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, BookOpen, Plus, Trash2, UsersRound } from "lucide-react";

import { Page, Panel } from "@/components/layout/page.jsx";
import { EmptyState, PageLoading, QueryError } from "@/components/feedback/data-states.jsx";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert.jsx";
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
import { DeleteConfirmDialog, FailureList } from "@/components/feedback/mutation.jsx";
import { getFailures } from "@/lib/failures.js";
import { emitOnSuccess, MEMBERSHIP_DOMAINS, SPECIALIZATION_DELETE_DOMAINS, SPECIALIZATION_DOMAINS } from "@/lib/propagation.js";
import { useApi } from "@/hooks/use-api.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import {
  deleteMembership,
  deleteSpecialization,
  getSpecialization,
  getSpecializations,
} from "@/services/api/specializations.js";
import { getEnrollmentSections } from "@/services/api/enrollments.js";
import {
  CreateSpecializationDialog,
  MembershipDialog,
} from "./components/SpecializationDialogs.jsx";
import {
  CapacityPanel,
  ScheduleFootprintPanel,
  SessionTypeBadge,
  SyncNotice,
} from "./components/SpecializationPanels.jsx";

export function SpecializationsPage() {
  const { eid } = useParams();
  const toast = useToast();
  const specsQuery = useApi(getSpecializations, ["specializations"]);
  const sectionsFetcher = useCallback(() => getEnrollmentSections(eid), [eid]);
  const sectionsQuery = useApi(sectionsFetcher, ["sections"]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createKey, setCreateKey] = useState(0);
  const [pendingDelete, setPendingDelete] = useState(null);
  const deletion = useMutation(deleteSpecialization);

  function refetchAll() {
    specsQuery.retry();
    sectionsQuery.retry();
  }

  function openCreateDialog() {
    setCreateKey((key) => key + 1);
    setCreateOpen(true);
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    const result = await deletion.execute(pendingDelete.id);
    if (result.ok) {
      toast.success(result.data.message || "Specialization deleted.");
      setPendingDelete(null);
      refetchAll();
      emitOnSuccess(result, SPECIALIZATION_DELETE_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not delete specialization.");
    }
  }

  const loading = (specsQuery.isLoading && !specsQuery.data) || (sectionsQuery.isLoading && !sectionsQuery.data);
  const loadError = !specsQuery.data ? specsQuery.error : !sectionsQuery.data ? sectionsQuery.error : null;

  if (loading) {
    return (
      <Page
        title="Specializations"
        subtitle="Cross-section groups within one enrollment."
        breadcrumbs={[
          { label: "Enrollments", to: "/enrollments" },
          { label: "Sections", to: `/enrollments/${eid}/sections` },
          { label: "Specializations" },
        ]}
      >
        <PageLoading rows={5} label="Loading specializations…" />
      </Page>
    );
  }

  if (loadError) {
    return (
      <Page
        title="Specializations"
        subtitle="Cross-section groups within one enrollment."
        breadcrumbs={[
          { label: "Enrollments", to: "/enrollments" },
          { label: "Sections", to: `/enrollments/${eid}/sections` },
          { label: "Specializations" },
        ]}
      >
        <QueryError error={loadError} onRetry={refetchAll} />
      </Page>
    );
  }

  const enrollment = sectionsQuery.data.enrollment ?? {};
  const allSpecs = specsQuery.data.specializations ?? [];
  const specs = allSpecs.filter((spec) => String(spec.enrollment_id) === String(eid));
  const contextLabel = `${enrollment.program_name ?? "?"} · ${enrollment.year_label ?? "?"}`;
  const deleteFailures = getFailures(deletion.error);

  return (
    <Page
      title={`Specializations — ${contextLabel}`}
      subtitle={
        specs.length === 0
          ? "Cross-section groups within one enrollment."
          : `${specs.length} ${specs.length === 1 ? "specialization" : "specializations"} · synchronized across this enrollment`
      }
      breadcrumbs={[
        { label: "Enrollments", to: "/enrollments" },
        { label: contextLabel, to: `/enrollments/${eid}/sections` },
        { label: "Specializations" },
      ]}
      actions={
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`/enrollments/${eid}/sections`}>
              <ArrowLeft aria-hidden="true" />
              Back to Sections
            </Link>
          </Button>
          <Button onClick={openCreateDialog}>
            <Plus aria-hidden="true" />
            Add Specialization
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <SyncNotice />
        {specs.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No specializations yet"
            description="A specialization is a cross-section group (e.g. Cyber Security) whose classes run in synchronized slots for every participating section. Add your first one to get started — sections join afterwards as members."
            action={
              <Button onClick={openCreateDialog} className="mt-2">
                <Plus aria-hidden="true" />
                Add Specialization
              </Button>
            }
          />
        ) : (
          <Panel accent="steel" title="All specializations in this enrollment">
            <Table aria-label="Specializations">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Name</TableHead>
                  <TableHead scope="col">Type</TableHead>
                  <TableHead scope="col">Sections</TableHead>
                  <TableHead scope="col">Students</TableHead>
                  <TableHead scope="col">Schedule</TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {specs.map((spec) => {
                  const memberCount = spec.memberships?.length ?? 0;
                  const scheduled = (spec.slots?.length ?? 0) > 0 || (spec.scheduled_classes?.length ?? 0) > 0;
                  return (
                    <TableRow key={spec.id}>
                      <TableCell className="font-medium text-ink">{spec.name}</TableCell>
                      <TableCell>
                        <SessionTypeBadge sessionType={spec.session_type} />
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {memberCount} {memberCount === 1 ? "section" : "sections"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {spec.total_students ?? 0} students
                      </TableCell>
                      <TableCell>
                        <Badge variant={scheduled ? "secondary" : "outline"}>
                          {scheduled ? "Scheduled" : "Unscheduled"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button asChild variant="outline" size="sm">
                            <Link
                              to={`/enrollments/${eid}/specializations/${spec.id}`}
                              aria-label={`Manage specialization ${spec.name}`}
                            >
                              <UsersRound aria-hidden="true" />
                              Manage
                            </Link>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPendingDelete(spec)}
                            aria-label={`Delete specialization ${spec.name}`}
                          >
                            <Trash2 aria-hidden="true" className="text-signal" />
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Panel>
        )}
      </div>

      <CreateSpecializationDialog
        key={createKey}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={refetchAll}
        enrollmentId={eid}
      />
      <DeleteConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
            deletion.reset();
          }
        }}
        title={pendingDelete ? `Delete specialization ${pendingDelete.name}?` : "Delete specialization?"}
        description="This also removes its section memberships, synchronized slots, scheduled classes, and specialization assignments. Normal teaching is untouched. This cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        isConfirming={deletion.isSubmitting}
        error={deletion.error && deleteFailures.length === 0 ? deletion.error : null}
      />
      {deleteFailures.length > 0 && pendingDelete !== null ? (
        <div className="mt-4">
          <FailureList failures={deleteFailures} />
        </div>
      ) : null}
    </Page>
  );
}

/**
 * Manage one specialization: identity, memberships (add/update/remove),
 * capacity/headcount, and the read-only schedule footprint. Every mutation
 * refetches the authoritative GET payload before rendering. Never calls
 * POST /api/schedule/run.
 */
export function SpecializationDetailPage() {
  const { eid, sid } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const specFetcher = useCallback(() => getSpecialization(sid), [sid]);
  const specQuery = useApi(specFetcher, ["specializations"]);
  const sectionsFetcher = useCallback(() => getEnrollmentSections(eid), [eid]);
  const sectionsQuery = useApi(sectionsFetcher, ["sections"]);
  const [membershipOpen, setMembershipOpen] = useState(false);
  const [membershipKey, setMembershipKey] = useState(0);
  const [pendingRemove, setPendingRemove] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(false);
  const removal = useMutation(({ sectionId }) => deleteMembership(sid, sectionId));
  const deletion = useMutation(deleteSpecialization);

  function refetchAll() {
    specQuery.retry();
    sectionsQuery.retry();
  }

  function openMembershipDialog() {
    setMembershipKey((key) => key + 1);
    setMembershipOpen(true);
  }

  async function handleRemove() {
    if (!pendingRemove) return;
    const result = await removal.execute({ sectionId: pendingRemove.section_id });
    if (result.ok) {
      toast.success(result.data.message || "Membership removed.");
      setPendingRemove(null);
      refetchAll();
      emitOnSuccess(result, MEMBERSHIP_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not remove membership.");
    }
  }

  async function handleDelete() {
    const result = await deletion.execute(sid);
    if (result.ok) {
      toast.success(result.data.message || "Specialization deleted.");
      setPendingDelete(false);
      // Phase 6P: the list page remounts fresh on navigation; still emit so
      // any other mounted specialization consumer refreshes too.
      emitOnSuccess(result, SPECIALIZATION_DOMAINS);
      navigate(`/enrollments/${eid}/specializations`);
    } else if (result.error) {
      toast.error(result.error.message || "Could not delete specialization.");
    }
  }

  const loading = (specQuery.isLoading && !specQuery.data) || (sectionsQuery.isLoading && !sectionsQuery.data);
  const loadError = !specQuery.data ? specQuery.error : !sectionsQuery.data ? sectionsQuery.error : null;

  if (loading) {
    return (
      <Page
        title="Specialization"
        subtitle="Memberships, capacity, and schedule footprint."
        breadcrumbs={[
          { label: "Enrollments", to: "/enrollments" },
          { label: "Sections", to: `/enrollments/${eid}/sections` },
          { label: "Specializations", to: `/enrollments/${eid}/specializations` },
          { label: "Manage" },
        ]}
      >
        <PageLoading rows={6} label="Loading specialization…" />
      </Page>
    );
  }

  if (loadError) {
    return (
      <Page
        title="Specialization"
        subtitle="Memberships, capacity, and schedule footprint."
        breadcrumbs={[
          { label: "Enrollments", to: "/enrollments" },
          { label: "Sections", to: `/enrollments/${eid}/sections` },
          { label: "Specializations", to: `/enrollments/${eid}/specializations` },
          { label: "Manage" },
        ]}
      >
        <QueryError error={loadError} onRetry={refetchAll} />
      </Page>
    );
  }

  const spec = specQuery.data.specialization;
  const enrollment = sectionsQuery.data.enrollment ?? {};
  const sections = sectionsQuery.data.sections ?? [];
  const memberships = spec.memberships ?? [];
  const contextLabel = `${enrollment.program_name ?? "?"} · ${enrollment.year_label ?? "?"}`;
  const removeFailures = getFailures(removal.error);
  const deleteFailures = getFailures(deletion.error);
  const cohortMismatch = String(spec.enrollment_id) !== String(eid);

  return (
    <Page
      title={`Specialization — ${spec.name}`}
      subtitle={`${contextLabel} · ${spec.periods_per_week} periods/week · ${spec.block_length}-period blocks`}
      breadcrumbs={[
        { label: "Enrollments", to: "/enrollments" },
        { label: contextLabel, to: `/enrollments/${eid}/sections` },
        { label: "Specializations", to: `/enrollments/${eid}/specializations` },
        { label: spec.name },
      ]}
      actions={
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`/enrollments/${eid}/specializations`}>
              <ArrowLeft aria-hidden="true" />
              Back to Specializations
            </Link>
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setPendingDelete(true)}>
            <Trash2 aria-hidden="true" />
            Delete
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {cohortMismatch ? (
          <Alert variant="destructive">
            <AlertTitle>Wrong enrollment</AlertTitle>
            <AlertDescription>
              <p>
                This specialization belongs to enrollment {spec.enrollment_id}, not the enrollment in
                the URL. Membership changes are still validated server-side.
              </p>
            </AlertDescription>
          </Alert>
        ) : null}
        <SyncNotice />

        <Panel
          accent="brass"
          title="Identity"
          description="Configuration for this specialization. Applies to future timetable generations."
        >
          <dl className="grid gap-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Name</dt>
              <dd className="mt-0.5 text-sm font-medium text-ink">{spec.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Session type</dt>
              <dd className="mt-0.5">
                <SessionTypeBadge sessionType={spec.session_type} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Periods / week</dt>
              <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">{spec.periods_per_week}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Block length</dt>
              <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">
                {spec.block_length} {spec.block_length === 1 ? "period" : "periods"}
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel
          accent="steel"
          title="Participating sections"
          description={
            memberships.length === 0
              ? "No sections participate yet. Add sections below — the backend validates cohort and capacity."
              : `${memberships.length} ${memberships.length === 1 ? "section participates" : "sections participate"} · ${spec.total_students ?? 0} students total.`
          }
          actions={
            <Button size="sm" onClick={openMembershipDialog} disabled={sections.length === 0}>
              <Plus aria-hidden="true" />
              Add Section
            </Button>
          }
        >
          {memberships.length === 0 ? (
            <EmptyState
              icon={UsersRound}
              title="No participating sections"
              description="Add sections from this enrollment. Each membership records how many of the section's students join — the backend enforces cohort match and per-section capacity."
              action={
                <Button size="sm" onClick={openMembershipDialog} disabled={sections.length === 0} className="mt-2">
                  <Plus aria-hidden="true" />
                  Add Section
                </Button>
              }
            />
          ) : (
            <Table aria-label="Participating sections">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Section</TableHead>
                  <TableHead scope="col">Students joining</TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {memberships.map((membership) => (
                  <TableRow key={membership.id ?? membership.section_id}>
                    <TableCell className="font-medium text-ink">
                      {membership.section_name ?? `Section ${membership.section_id}`}
                    </TableCell>
                    <TableCell className="tabular-nums">{membership.student_count} students</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={openMembershipDialog}>
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPendingRemove(membership)}
                          aria-label={`Remove ${membership.section_name ?? membership.section_id} from ${spec.name}`}
                        >
                          <Trash2 aria-hidden="true" className="text-signal" />
                          Remove
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>

        <CapacityPanel specialization={spec} sections={sections} />
        <ScheduleFootprintPanel specialization={spec} />

        <Panel
          accent="steel"
          title="Teaching assignments"
          description="Classes for this specialization are taught through specialization assignments."
        >
          <p className="text-sm text-muted-foreground">
            Assignments with this specialization teach the whole group at once and cannot be moved
            independently — they stay synchronized across the enrollment. Create and manage them on
            the{" "}
            <Link to="/assignments" className="text-steel underline-offset-4 hover:underline">
              Teaching Assignments
            </Link>{" "}
            page, where specialization classes are labelled with this specialization&apos;s name.
          </p>
        </Panel>
      </div>

      <MembershipDialog
        key={membershipKey}
        open={membershipOpen}
        onOpenChange={setMembershipOpen}
        onSaved={refetchAll}
        specialization={spec}
        sections={sections}
      />
      <DeleteConfirmDialog
        open={pendingRemove !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingRemove(null);
            removal.reset();
          }
        }}
        title={
          pendingRemove
            ? `Remove ${pendingRemove.section_name ?? "section"} from ${spec.name}?`
            : "Remove membership?"
        }
        description="The section keeps its normal teaching. This only withdraws its students from the specialization and applies to future timetable generations."
        confirmLabel="Remove"
        onConfirm={handleRemove}
        isConfirming={removal.isSubmitting}
        error={removal.error && removeFailures.length === 0 ? removal.error : null}
      />
      {removeFailures.length > 0 && pendingRemove !== null ? (
        <div className="mt-4">
          <FailureList failures={removeFailures} />
        </div>
      ) : null}
      <DeleteConfirmDialog
        open={pendingDelete}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(false);
            deletion.reset();
          }
        }}
        title={`Delete specialization ${spec.name}?`}
        description="This also removes its section memberships, synchronized slots, scheduled classes, and specialization assignments. Normal teaching is untouched. This cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        isConfirming={deletion.isSubmitting}
        error={deletion.error && deleteFailures.length === 0 ? deletion.error : null}
      />
      {deleteFailures.length > 0 && pendingDelete ? (
        <div className="mt-4">
          <FailureList failures={deleteFailures} />
        </div>
      ) : null}
    </Page>
  );
}
