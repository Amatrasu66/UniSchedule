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
import { emitOnSuccess, LOCKED_BLOCK_DOMAINS } from "@/lib/propagation.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import { createLockedBlock } from "@/services/api/lockedBlocks.js";

function assignmentOptionLabel(assignment) {
  return `${assignment.faculty_name} — ${assignment.subject_name} (${assignment.group})`;
}

function isSpecializationAssignment(assignment) {
  return (
    assignment != null &&
    assignment.section_id == null &&
    assignment.lab_group_id == null
  );
}

export function CreateLockedBlockDialog({ open, onOpenChange, onCreated, options }) {
  const toast = useToast();
  const { assignments, rooms, days, periods } = options;
  const { execute, isSubmitting, error, fieldErrors } = useMutation(createLockedBlock);
  const [assignmentId, setAssignmentId] = useState(
    assignments[0] != null ? String(assignments[0].id) : ""
  );
  const [day, setDay] = useState(days[0] ?? "");
  const [startPeriod, setStartPeriod] = useState("0");
  const [length, setLength] = useState("1");
  const [roomId, setRoomId] = useState(rooms[0] != null ? String(rooms[0].id) : "");
  const [department, setDepartment] = useState("");
  const [note, setNote] = useState("");
  const selected = assignments.find((a) => String(a.id) === assignmentId) ?? null;
  const missing = [];
  if (assignments.length === 0) missing.push("teaching assignments");
  if (rooms.length === 0) missing.push("rooms");
  if (days.length === 0) missing.push("working days in Config");

  const startInt = Number(startPeriod);
  const lengthInt = Number(length);
  const localError =
    !Number.isInteger(startInt) || !Number.isInteger(lengthInt) || lengthInt < 1
      ? "Start period and block length must be whole numbers; block length must be at least 1."
      : null;

  const canSubmit =
    !isSubmitting && missing.length === 0 && assignmentId !== "" && day !== "" && localError === null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    const result = await execute({
      assignment_id: assignmentId,
      day,
      start_period: startPeriod,
      length,
      room_id: roomId,
      department: department.trim() === "" ? undefined : department.trim(),
      note: note.trim() === "" ? undefined : note.trim(),
    });
    if (result.ok) {
      toast.success(result.data.message || "Fixed block added.");
      onOpenChange(false);
      onCreated();
      // Phase 6P: config record + paired is_locked schedule row + assignment
      // display context changed. Failures emit nothing.
      emitOnSuccess(result, LOCKED_BLOCK_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not add fixed block.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={isSubmitting ? undefined : onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add fixed block</DialogTitle>
          <DialogDescription>
            Pin one teaching assignment to an exact day, period, and room. The backend validates
            every hard rule before saving; failures are listed here without saving anything.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <MutationFailure error={error} />
          {missing.length > 0 ? (
            <p className="text-sm font-medium text-signal" role="alert">
              Add {missing.join(", ")} first before creating a fixed block.
            </p>
          ) : null}
          <div>
            <Label htmlFor="locked-assignment">Teaching assignment</Label>
            <Select value={assignmentId} onValueChange={setAssignmentId} disabled={isSubmitting}>
              <SelectTrigger id="locked-assignment" className="mt-1.5">
                <SelectValue placeholder="Select an assignment" />
              </SelectTrigger>
              <SelectContent>
                {assignments.map((assignment) => (
                  <SelectItem key={assignment.id} value={String(assignment.id)}>
                    {assignmentOptionLabel(assignment)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id="locked-assignment-error" message={fieldErrors.assignment_id} />
            {selected ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Faculty, subject, and section/lab-group are taken from this assignment —{" "}
                {selected.session_type === "practical" ? "lab" : "theory"} · {selected.group} ·{" "}
                {selected.periods_per_week} periods/week.
              </p>
            ) : null}
            {selected && isSpecializationAssignment(selected) ? (
              <p className="mt-1 text-xs font-medium text-signal" role="alert">
                This looks like a specialization assignment (no section/lab group). The backend only
                pins normal section/lab teaching and will reject it — pick a regular assignment.
              </p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="locked-day">Day</Label>
              <Select value={day} onValueChange={setDay} disabled={isSubmitting}>
                <SelectTrigger id="locked-day" className="mt-1.5">
                  <SelectValue placeholder="Select a day" />
                </SelectTrigger>
                <SelectContent>
                  {days.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id="locked-day-error" message={fieldErrors.day} />
            </div>
            <div>
              <Label htmlFor="locked-start">Start period</Label>
              <Select value={startPeriod} onValueChange={setStartPeriod} disabled={isSubmitting}>
                <SelectTrigger id="locked-start" className="mt-1.5">
                  <SelectValue placeholder="Select a period" />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((label, index) => (
                    <SelectItem key={index} value={String(index)}>
                      P{index} · {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id="locked-start-error" message={fieldErrors.start_period} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="locked-length">Block length (periods)</Label>
              <Input
                id="locked-length"
                className="mt-1.5"
                type="number"
                min="1"
                required
                value={length}
                onChange={(e) => setLength(e.target.value)}
                disabled={isSubmitting}
                aria-describedby={fieldErrors.length ? "locked-length-error" : undefined}
              />
              <FieldError id="locked-length-error" message={fieldErrors.length} />
            </div>
            <div>
              <Label htmlFor="locked-room">Room</Label>
              <Select value={roomId} onValueChange={setRoomId} disabled={isSubmitting}>
                <SelectTrigger id="locked-room" className="mt-1.5">
                  <SelectValue placeholder="Select a room" />
                </SelectTrigger>
                <SelectContent>
                  {rooms.map((room) => (
                    <SelectItem key={room.id} value={String(room.id)}>
                      {room.name} · {room.room_type} · {room.capacity} seats
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id="locked-room-error" message={fieldErrors.room_id} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="locked-department">Owning department (optional)</Label>
              <Input
                id="locked-department"
                className="mt-1.5"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. Mathematics"
                disabled={isSubmitting}
              />
            </div>
            <div>
              <Label htmlFor="locked-note">Note (optional)</Label>
              <Input
                id="locked-note"
                className="mt-1.5"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Why this slot is fixed"
                disabled={isSubmitting}
              />
            </div>
          </div>
          {localError ? (
            <p className="text-xs font-medium text-signal" role="alert">
              {localError}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {isSubmitting ? "Adding…" : "Add Fixed Block"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
