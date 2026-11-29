import { useState } from "react";
import { Button } from "@/components/ui/button.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.jsx";
import { Input } from "@/components/ui/input.jsx";
import { Label } from "@/components/ui/label.jsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.jsx";
import { FieldError, MutationFailure } from "@/components/feedback/mutation.jsx";
import { emitOnSuccess, MEMBERSHIP_DOMAINS, SPECIALIZATION_DOMAINS } from "@/lib/propagation.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import {
  createSpecialization,
  saveMembership,
} from "@/services/api/specializations.js";

export function CreateSpecializationDialog({ open, onOpenChange, onCreated, enrollmentId }) {
  const toast = useToast();
  const { execute, isSubmitting, error, fieldErrors } = useMutation(createSpecialization);
  const [name, setName] = useState("");
  const [sessionType, setSessionType] = useState("theory");
  const [blockLength, setBlockLength] = useState("1");
  const [periodsPerWeek, setPeriodsPerWeek] = useState("2");

  const localError =
    name.trim() === ""
      ? null
      : Number.isInteger(Number(blockLength)) &&
          Number.isInteger(Number(periodsPerWeek)) &&
          Number(blockLength) >= 1 &&
          Number(periodsPerWeek) >= 1 &&
          Number(blockLength) <= Number(periodsPerWeek)
        ? null
        : "Block length must be at least 1 and cannot exceed periods/week.";

  async function handleSubmit(event) {
    event.preventDefault();
    if (name.trim() === "" || localError) return;
    const result = await execute({
      name: name.trim(),
      enrollment_id: enrollmentId,
      session_type: sessionType,
      block_length: blockLength,
      periods_per_week: periodsPerWeek,
    });
    if (result.ok) {
      toast.success(result.data.message || "Specialization added.");
      onOpenChange(false);
      onCreated();
      emitOnSuccess(result, SPECIALIZATION_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not add specialization.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={isSubmitting ? undefined : onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add specialization</DialogTitle>
          <DialogDescription>
            A cross-section group within this enrollment. Sections join afterwards as members.
            Applies to future timetable generations only.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <MutationFailure error={error} />
          <div>
            <Label htmlFor="spec-name">Name</Label>
            <Input
              id="spec-name"
              className="mt-1.5"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Cyber Security"
              disabled={isSubmitting}
              aria-describedby={fieldErrors.name ? "spec-name-error" : undefined}
            />
            <FieldError id="spec-name-error" message={fieldErrors.name} />
          </div>
          <div>
            <Label htmlFor="spec-type">Session type</Label>
            <Select value={sessionType} onValueChange={setSessionType} disabled={isSubmitting}>
              <SelectTrigger id="spec-type" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="theory">Theory</SelectItem>
                <SelectItem value="practical">Practical</SelectItem>
              </SelectContent>
            </Select>
            <FieldError id="spec-type-error" message={fieldErrors.session_type} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="spec-periods">Periods/week</Label>
              <Input
                id="spec-periods"
                className="mt-1.5"
                type="number"
                min="1"
                required
                value={periodsPerWeek}
                onChange={(e) => setPeriodsPerWeek(e.target.value)}
                disabled={isSubmitting}
                aria-describedby={fieldErrors.periods_per_week ? "spec-periods-error" : undefined}
              />
              <FieldError id="spec-periods-error" message={fieldErrors.periods_per_week} />
            </div>
            <div>
              <Label htmlFor="spec-block">Block length</Label>
              <Input
                id="spec-block"
                className="mt-1.5"
                type="number"
                min="1"
                required
                value={blockLength}
                onChange={(e) => setBlockLength(e.target.value)}
                disabled={isSubmitting}
                aria-describedby={fieldErrors.block_length ? "spec-block-error" : undefined}
              />
              <FieldError id="spec-block-error" message={fieldErrors.block_length} />
            </div>
          </div>
          {localError && name.trim() !== "" ? (
            <p className="text-xs font-medium text-signal" role="alert">
              {localError}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || name.trim() === "" || localError !== null}>
              {isSubmitting ? "Adding…" : "Add Specialization"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Add-or-update membership dialog. Any section of the enrollment can be
 * picked; picking a section that already participates updates its headcount
 * (the backend upserts). Cohort, duplicate, and capacity rules are enforced
 * server-side and surfaced as structured failures.
 */
export function MembershipDialog({ open, onOpenChange, onSaved, specialization, sections }) {
  const toast = useToast();
  const memberships = specialization.memberships ?? [];
  const memberIds = new Set(memberships.map((m) => String(m.section_id)));
  const [sectionId, setSectionId] = useState(
    sections[0] != null ? String(sections[0].id) : ""
  );
  const selectedSection = sections.find((s) => String(s.id) === sectionId) ?? null;
  const existing = memberships.find((m) => String(m.section_id) === sectionId) ?? null;
  const [studentCount, setStudentCount] = useState("");
  const { execute, isSubmitting, error } = useMutation(({ sectionId: sid, studentCount: count }) =>
    saveMembership(specialization.id, { sectionId: sid, studentCount: count })
  );

  function handleSectionChange(nextId) {
    setSectionId(nextId);
    setStudentCount("");
  }

  const effectiveCount =
    studentCount !== "" ? studentCount : selectedSection ? String(selectedSection.student_count) : "";

  async function handleSubmit(event) {
    event.preventDefault();
    if (!sectionId || effectiveCount === "") return;
    const result = await execute({ sectionId, studentCount: effectiveCount });
    if (result.ok) {
      toast.success(result.data.message || "Membership saved.");
      onOpenChange(false);
      onSaved();
      // Phase 6P: membership is configuration; persisted schedule output
      // changes only at the next generation, so only config domains emit.
      emitOnSuccess(result, MEMBERSHIP_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not save membership.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={isSubmitting ? undefined : onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{existing ? "Update membership" : "Add section"}</DialogTitle>
          <DialogDescription>
            {specialization.name} · headcount per originating section. Defaults to the section&apos;s
            full size; the backend enforces cohort and capacity rules.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <MutationFailure error={error} />
          {sections.length === 0 ? (
            <p className="text-sm font-medium text-signal" role="alert">
              No sections exist in this enrollment yet.
            </p>
          ) : (
            <div>
              <Label htmlFor="membership-section">Section</Label>
              <Select value={sectionId} onValueChange={handleSectionChange} disabled={isSubmitting}>
                <SelectTrigger id="membership-section" className="mt-1.5">
                  <SelectValue placeholder="Select a section" />
                </SelectTrigger>
                <SelectContent>
                  {sections.map((section) => (
                    <SelectItem key={section.id} value={String(section.id)}>
                      {section.name} ({section.student_count} students)
                      {memberIds.has(String(section.id)) ? " · already a member" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div>
            <Label htmlFor="membership-count">Students joining</Label>
            <Input
              id="membership-count"
              className="mt-1.5"
              type="number"
              min="1"
              required
              value={effectiveCount}
              onChange={(e) => setStudentCount(e.target.value)}
              disabled={isSubmitting}
              placeholder={selectedSection ? String(selectedSection.student_count) : ""}
            />
            {selectedSection ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {selectedSection.name} has {selectedSection.student_count} students
                {existing ? ` · currently contributing ${existing.student_count}` : ""}.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || !sectionId || effectiveCount === ""}>
              {isSubmitting ? "Saving…" : existing ? "Update Membership" : "Add Section"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

