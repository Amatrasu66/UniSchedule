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
import { Label } from "@/components/ui/label.jsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.jsx";
import { FailureList, LoadWarning, MutationError } from "@/components/feedback/mutation.jsx";
import { getFailures } from "@/lib/failures.js";
import { emitOnSuccess, SWAP_DOMAINS } from "@/lib/propagation.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import {
  swapFaculty,
  validateFacultySwap,
} from "@/services/api/assignments.js";
import { assignmentLabel } from "./assignment-helpers.js";

export function SwapFacultyDialog({ open, onOpenChange, onApplied, assignments }) {
  const toast = useToast();
  const [aId, setAId] = useState("");
  const [bId, setBId] = useState("");
  const [phase, setPhase] = useState("select");
  const [validResult, setValidResult] = useState(null);
  const validate = useMutation(({ assignmentAId, assignmentBId }) =>
    validateFacultySwap(assignmentAId, assignmentBId)
  );
  const apply = useMutation(({ assignmentAId, assignmentBId }) =>
    swapFaculty(assignmentAId, assignmentBId)
  );
  const busy = validate.isSubmitting || apply.isSubmitting;
  const failures = getFailures(validate.error);
  const applyFailures = getFailures(apply.error);
  const assignmentA = (assignments ?? []).find((a) => String(a.id) === aId) ?? null;
  const assignmentB = (assignments ?? []).find((a) => String(a.id) === bId) ?? null;
  const bOptions = (assignments ?? []).filter((a) => String(a.id) !== aId);
  const canValidate = aId !== "" && bId !== "" && aId !== bId;

  function resetToSelect() {
    setPhase("select");
    setValidResult(null);
    validate.reset();
    apply.reset();
  }

  function handleAChange(nextId) {
    setAId(nextId);
    if (nextId === bId) setBId("");
    resetToSelect();
  }

  function handleBChange(nextId) {
    setBId(nextId);
    resetToSelect();
  }

  function failuresFor(list, side) {
    return list.filter((failure) => failure.details?.swap_side === side);
  }

  function ungrouped(list) {
    return list.filter((failure) => failure.details?.swap_side == null);
  }

  async function handleValidate(event) {
    event.preventDefault();
    const result = await validate.execute({ assignmentAId: aId, assignmentBId: bId });
    if (result.ok) {
      setValidResult(result.data);
      setPhase("confirm");
    } else if (result.error) {
      toast.error(result.error.message || "Could not validate swap.");
    }
  }

  async function handleConfirm() {
    const result = await apply.execute({ assignmentAId: aId, assignmentBId: bId });
    if (result.ok) {
      toast.success(result.data.message || "Faculties swapped.");
      for (const warning of result.data?.result?.warnings ?? []) {
        if (warning?.exceeded) {
          toast.warning(warning.message || "Weekly load exceeded.", { title: "Weekly load" });
        }
      }
      onApplied();
      // Phase 6P: both ownerships + labels + loads changed (noop emits nothing).
      emitOnSuccess(result, SWAP_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not swap faculties.");
    }
  }

  function renderFailureGroups(list) {
    const sideA = failuresFor(list, "A");
    const sideB = failuresFor(list, "B");
    const rest = ungrouped(list);
    if (list.length === 0) return null;
    return (
      <div className="grid gap-2">
        {sideA.length > 0 ? (
          <FailureList failures={sideA} title={`Assignment A — ${assignmentLabel(assignmentA)}`} />
        ) : null}
        {sideB.length > 0 ? (
          <FailureList failures={sideB} title={`Assignment B — ${assignmentLabel(assignmentB)}`} />
        ) : null}
        {rest.length > 0 ? <FailureList failures={rest} /> : null}
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={busy ? undefined : onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Swap faculty</DialogTitle>
          <DialogDescription>
            Exchange the faculties of two assignments in one atomic step.
          </DialogDescription>
        </DialogHeader>
        {phase === "select" ? (
          <form onSubmit={handleValidate} className="space-y-4">
            {failures.length > 0 ? (
              renderFailureGroups(failures)
            ) : (
              <MutationError error={validate.error} />
            )}
            <div>
              <Label htmlFor="swap-a">Assignment A</Label>
              <Select value={aId} onValueChange={handleAChange} disabled={busy}>
                <SelectTrigger id="swap-a" className="mt-1.5">
                  <SelectValue placeholder="Select first assignment" />
                </SelectTrigger>
                <SelectContent>
                  {(assignments ?? []).map((assignment) => (
                    <SelectItem key={assignment.id} value={String(assignment.id)}>
                      {assignmentLabel(assignment)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="swap-b">Assignment B</Label>
              <Select value={bId} onValueChange={handleBChange} disabled={busy || aId === ""}>
                <SelectTrigger id="swap-b" className="mt-1.5">
                  <SelectValue placeholder={aId === "" ? "Select A first" : "Select second assignment"} />
                </SelectTrigger>
                <SelectContent>
                  {bOptions.map((assignment) => (
                    <SelectItem key={assignment.id} value={String(assignment.id)}>
                      {assignmentLabel(assignment)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !canValidate}>
                {validate.isSubmitting ? "Validating…" : "Validate Swap"}
              </Button>
            </DialogFooter>
          </form>
        ) : validResult?.noop ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Both assignments already use the same faculty; nothing to change.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            {applyFailures.length > 0 ? (
              renderFailureGroups(applyFailures)
            ) : (
              <MutationError error={apply.error} />
            )}
            <div className="rounded-lg border px-4 py-3 text-sm">
              <p className="font-medium text-ink">Assignment A</p>
              <p className="text-muted-foreground">{assignmentLabel(assignmentA)}</p>
              <p className="mt-1 text-muted-foreground">
                {assignmentA?.faculty_name} → {assignmentB?.faculty_name}
              </p>
            </div>
            <div className="rounded-lg border px-4 py-3 text-sm">
              <p className="font-medium text-ink">Assignment B</p>
              <p className="text-muted-foreground">{assignmentLabel(assignmentB)}</p>
              <p className="mt-1 text-muted-foreground">
                {assignmentB?.faculty_name} → {assignmentA?.faculty_name}
              </p>
            </div>
            {(validResult?.warnings ?? []).map((warning) => (
              <LoadWarning key={warning.faculty_id} warning={warning} />
            ))}
            <p className="text-xs text-muted-foreground">
              Either both faculties change or neither does. Placements stay put — the
              timetable is not regenerated.
            </p>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPhase("select")}
                disabled={busy}
              >
                Back
              </Button>
              <Button type="button" onClick={handleConfirm} disabled={busy}>
                {apply.isSubmitting ? "Swapping…" : "Confirm Swap"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

