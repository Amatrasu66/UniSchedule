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
import { emitOnSuccess, ENROLLMENTS_DOMAINS } from "@/lib/propagation.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import { createEnrollment } from "@/services/api/enrollments.js";

export function AddEnrollmentDialog({ open, onOpenChange, onCreated, programs }) {
  const toast = useToast();
  const { execute, isSubmitting, error, fieldErrors } = useMutation(createEnrollment);
  const [programId, setProgramId] = useState(programs[0]?.id != null ? String(programs[0].id) : "");
  const [yearLabel, setYearLabel] = useState("");
  const [totalStudents, setTotalStudents] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await execute({
      program_id: programId,
      year_label: yearLabel,
      total_students: totalStudents,
    });
    if (result.ok) {
      toast.success(result.data.message || "Enrollment added.");
      onOpenChange(false);
      onCreated();
      emitOnSuccess(result, ENROLLMENTS_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not add enrollment.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={isSubmitting ? undefined : onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add enrollment</DialogTitle>
          <DialogDescription>
            Sections and lab groups are auto-generated from the student count.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <MutationFailure error={error} />
          <div>
            <Label htmlFor="enrollment-program">Program</Label>
            <Select value={programId} onValueChange={setProgramId} disabled={isSubmitting}>
              <SelectTrigger id="enrollment-program" className="mt-1.5">
                <SelectValue placeholder="Select a program" />
              </SelectTrigger>
              <SelectContent>
                {programs.map((program) => (
                  <SelectItem key={program.id} value={String(program.id)}>
                    {program.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id="enrollment-program-error" message={fieldErrors.program_id} />
          </div>
          <div>
            <Label htmlFor="enrollment-year">Year / Semester label</Label>
            <Input
              id="enrollment-year"
              className="mt-1.5"
              required
              value={yearLabel}
              onChange={(e) => setYearLabel(e.target.value)}
              placeholder="e.g. 1st Year or Sem II"
              disabled={isSubmitting}
              aria-describedby={fieldErrors.year_label ? "enrollment-year-error" : undefined}
            />
            <FieldError id="enrollment-year-error" message={fieldErrors.year_label} />
          </div>
          <div>
            <Label htmlFor="enrollment-students">Total students</Label>
            <Input
              id="enrollment-students"
              className="mt-1.5"
              type="number"
              required
              value={totalStudents}
              onChange={(e) => setTotalStudents(e.target.value)}
              disabled={isSubmitting}
              aria-describedby={fieldErrors.total_students ? "enrollment-students-error" : undefined}
            />
            <FieldError id="enrollment-students-error" message={fieldErrors.total_students} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || programs.length === 0}>
              {isSubmitting ? "Adding…" : "Add Enrollment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

