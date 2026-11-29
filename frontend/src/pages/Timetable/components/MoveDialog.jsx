import { useMemo, useState } from "react";
import {
  CircleCheck,
  Info,
  LoaderCircle,
  MoveRight,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert.jsx";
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
import { FailureList, MutationError } from "@/components/feedback/mutation.jsx";
import { getFailures } from "@/lib/failures.js";
import { emitOnSuccess, MOVE_DOMAINS } from "@/lib/propagation.js";
import { cn } from "@/lib/utils";
import { groupLabel, isLocked } from "@/components/timetable/timetable-helpers.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import { moveScheduledClass, validateMove } from "@/services/api/schedule.js";
import { covers } from "./editor-helpers.jsx";

function findOverlaps(classes, excludeId, day, start, length) {
  const want = new Set(covers(start, length));
  return (classes ?? []).filter((other) => {
    if (other.id === excludeId || other.day !== day) return false;
    return covers(other.start_period, other.length).some((p) => want.has(p));
  });
}

/**
 * Legend: text and icons always carry the meaning — color is secondary.
 * Extends the read-only timetable legend with editor states.
 */

function FootprintPreview({ day, start, length, periods, overlaps }) {
  const covered = new Set(covers(start, length));
  const overflow = start + length > periods.length;
  return (
    <div>
      <p className="text-xs font-medium text-ink">
        Destination footprint — {day}, {length} {length === 1 ? "period" : "periods"} from P{start}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1" role="img" aria-label={`Periods ${covers(start, length).join(", ")} highlighted on ${day}`}>
        {periods.map((label, period) => {
          const hit = covered.has(period);
          const occupied = hit && overlaps.some((o) => covers(o.start_period, o.length).includes(period));
          return (
            <span
              key={period}
              title={`P${period} · ${label}`}
              className={cn(
                "rounded border px-1.5 py-1 text-[0.65rem] tabular-nums",
                hit
                  ? occupied
                    ? "border-signal/60 bg-signal-tint font-semibold text-signal"
                    : "border-[#0F172A] bg-slate-100 font-semibold text-[#0F172A]"
                  : "border-line bg-muted/40 text-muted-foreground"
              )}
            >
              P{period}
            </span>
          );
        })}
      </div>
      {overflow ? (
        <p className="mt-1 text-xs font-medium text-signal" role="alert">
          This footprint extends past the last configured period — the backend will reject it.
          Pick an earlier start period.
        </p>
      ) : overlaps.length > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Informational: {overlaps.length} other {overlaps.length === 1 ? "class overlaps" : "classes overlap"} this
          footprint ({overlaps.map((o) => `${o.subject} · ${groupLabel(o)} · Room ${o.room}`).join("; ")}). Only the
          backend validation below decides whether the move is allowed.
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          No other class starts or continues in this footprint.
        </p>
      )}
    </div>
  );
}

function CurrentPlacement({ cls, periods }) {
  const rows = [
    ["Subject", cls.subject],
    ["Faculty", cls.faculty],
    ["Section / group", groupLabel(cls)],
    ["Room", cls.room],
    ["Day", cls.day],
    ["Start period", `P${cls.start_period} (${periods[cls.start_period] ?? "?"})`],
    ["Duration", `${cls.length} ${cls.length === 1 ? "period" : "periods"} (cannot be resized here)`],
  ];
  if (cls.specialization) rows.push(["Specialization", cls.specialization]);
  if (isLocked(cls)) rows.push(["Fixed block", `Locked (block ${cls.locked_block_id ?? "—"})`]);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="font-medium text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Move dialog: validate-before-apply against the backend, then an
 * authoritative refetch. The exact validated payload is stored and reused
 * for the mutation; any destination change resets validation.
 */
export function MoveDialog({ cls, days, periods, rooms, classes, open, onOpenChange, onApplied, onStale }) {
  const toast = useToast();
  const [destDay, setDestDay] = useState(cls.day);
  const [destStart, setDestStart] = useState(String(cls.start_period));
  const [destRoom, setDestRoom] = useState(String(cls.room_id));
  const [phase, setPhase] = useState("idle");
  const [revalidateHint, setRevalidateHint] = useState(false);
  const [validData, setValidData] = useState(null);
  const [validatedPayload, setValidatedPayload] = useState(null);
  const [staleConflict, setStaleConflict] = useState(false);
  const validation = useMutation((payload) => validateMove(cls.id, payload));
  const apply = useMutation((payload) => moveScheduledClass(cls.id, payload));

  const startInt = Number(destStart);
  const roomInt = Number(destRoom);
  const localError = !Number.isInteger(startInt)
    ? "Start period must be a whole number."
    : !Number.isInteger(roomInt)
      ? "A destination room is required."
      : null;
  const busy = validation.isSubmitting || apply.isSubmitting;
  const canValidate = !busy && localError === null && destDay !== "";

  const destinationPayload =
    localError === null && destDay !== ""
      ? { day: destDay, start_period: startInt, room_id: roomInt }
      : null;

  const overlapDay = destinationPayload?.day;
  const overlapStart = destinationPayload?.start_period;
  const overlaps = useMemo(
    () =>
      overlapDay != null && overlapStart != null
        ? findOverlaps(classes, cls.id, overlapDay, overlapStart, cls.length)
        : [],
    [classes, cls.id, cls.length, overlapDay, overlapStart]
  );
  const validationFailures = getFailures(validation.error);
  const applyFailures = getFailures(apply.error);
  const destRoomName = rooms.find((r) => String(r.id) === destRoom)?.name ?? `Room ${destRoom}`;
  const roomChanged = String(cls.room_id) !== destRoom;

  function handleDestinationChange(setter) {
    return (value) => {
      setter(value);
      // The validated payload no longer matches: force re-validation and
      // say so explicitly — the previous result must not look reusable.
      if (phase !== "idle") setRevalidateHint(true);
      setPhase("idle");
      setValidData(null);
      setValidatedPayload(null);
      validation.reset();
      apply.reset();
    };
  }

  async function handleValidate() {
    if (!canValidate || !destinationPayload) return;
    apply.reset();
    setRevalidateHint(false);
    const result = await validation.execute(destinationPayload);
    if (result.ok) {
      if (result.data.noop) {
        setPhase("noop");
      } else {
        setPhase("valid");
      }
      setValidData(result.data);
      // Snapshot the exact payload the backend approved.
      setValidatedPayload({ ...destinationPayload });
      if (!result.data.noop) {
        toast.success("Move is valid. Review and apply it when ready.", { title: "Validation passed" });
      }
    } else if (result.error) {
      setPhase("invalid");
      setValidData(null);
      setValidatedPayload(null);
      toast.error(result.error.message || "This move is not valid.", { title: "Validation failed" });
    }
  }

  async function handleApply() {
    if (phase !== "valid" || !validatedPayload || busy) return;
    setStaleConflict(false);
    const result = await apply.execute({
      ...validatedPayload,
      ...(cls.version !== undefined ? { version: cls.version } : {}),
    });
    if (result.ok) {
      if (result.data.noop) {
        toast.success("No changes needed — the class is already there.");
      } else {
        toast.success(result.data.message || "Class moved.", { title: "Move applied" });
      }
      onApplied();
      // Phase 6P: placement changed. A true noop writes nothing and emits
      // nothing; validation and apply-failures never reach here.
      emitOnSuccess(result, MOVE_DOMAINS);
    } else if (result.error) {
      if (result.error.status === 409 || result.error.code === "STALE_VERSION") {
        setStaleConflict(true);
        toast.error(
          result.error.message || "This class was modified by another user. Refresh and try again.",
          { title: "Schedule out of date" }
        );
      } else {
        toast.error(result.error.message || "The move could not be applied.", { title: "Apply failed" });
        onStale();
      }
    }
  }

  const showInvalid = phase === "invalid" && validationFailures.length > 0;
  const showApplyInvalid = apply.error && applyFailures.length > 0;

  return (
    <Dialog open={open} onOpenChange={busy ? undefined : onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Move — {cls.subject}</DialogTitle>
          <DialogDescription>
            Validate the destination with the backend first, then apply. Nothing moves until you apply.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {staleConflict ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>Schedule out of date</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>Another staff member modified this class. Refresh the timetable before moving it.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onStale();
                    onOpenChange(false);
                  }}
                >
                  Refresh schedule
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <section aria-label="Current placement">
            <h3 className="mb-1.5 text-sm font-semibold text-ink">Current</h3>
            <CurrentPlacement cls={cls} periods={periods} />
          </section>

          <section aria-label="Destination" className="space-y-3">
            <h3 className="text-sm font-semibold text-ink">
              Destination — {cls.length} {cls.length === 1 ? "period" : "periods"} block (moves together, cannot be resized)
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="move-day">Day</Label>
                <Select value={destDay} onValueChange={handleDestinationChange(setDestDay)} disabled={busy}>
                  <SelectTrigger id="move-day" className="mt-1.5">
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
              </div>
              <div>
                <Label htmlFor="move-start">Start period</Label>
                <Select value={destStart} onValueChange={handleDestinationChange(setDestStart)} disabled={busy}>
                  <SelectTrigger id="move-start" className="mt-1.5">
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
              </div>
              <div>
                <Label htmlFor="move-room">Room</Label>
                <Select value={destRoom} onValueChange={handleDestinationChange(setDestRoom)} disabled={busy}>
                  <SelectTrigger id="move-room" className="mt-1.5">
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
              </div>
            </div>
            {localError ? (
              <p className="text-xs font-medium text-signal" role="alert">
                {localError}
              </p>
            ) : null}
            {revalidateHint ? (
              <p className="text-xs font-medium text-amber-800" role="status">
                Destination changed — the previous validation no longer applies. Choose Validate Move again.
              </p>
            ) : null}
            {destinationPayload ? (
              <FootprintPreview
                day={destinationPayload.day}
                start={destinationPayload.start_period}
                length={cls.length}
                periods={periods}
                overlaps={overlaps}
              />
            ) : null}
          </section>

          <section aria-label="Validation" aria-live="polite" className="space-y-3">
            {phase === "idle" ? (
              <MutationError error={validation.error && validationFailures.length === 0 ? validation.error : null} />
            ) : null}
            {showInvalid ? (
              <>
                <FailureList failures={validationFailures} title="Move is not valid — nothing was changed" />
                <p className="text-xs text-muted-foreground">
                  What to try next: pick a different day, start period, or room — then choose Validate
                  Move again. The backend decides; this preview never moves anything.
                </p>
              </>
            ) : null}
            {phase === "valid" && validData ? (
              <Alert variant="success">
                <CircleCheck aria-hidden="true" />
                <AlertTitle>Move is valid</AlertTitle>
                <AlertDescription>
                  <p className="flex flex-wrap items-center gap-1 font-medium">
                    {cls.day} · P{cls.start_period}
                    <MoveRight className="size-4" aria-hidden="true" />
                    {validatedPayload.day} · P{validatedPayload.start_period}
                    {roomChanged ? (
                      <span>
                        · Room {cls.room} <MoveRight className="inline size-4" aria-hidden="true" /> {destRoomName}
                      </span>
                    ) : (
                      <span>· Room {cls.room} (unchanged)</span>
                    )}
                    <span>· {cls.length} {cls.length === 1 ? "period" : "periods"}</span>
                  </p>
                  <p className="mt-1 text-xs">
                    Approved by the backend dry-run. Applying sends this exact destination — change anything and
                    validation runs again.
                  </p>
                </AlertDescription>
              </Alert>
            ) : null}
            {phase === "noop" ? (
              <Alert variant="info">
                <Info aria-hidden="true" />
                <AlertTitle>No changes needed</AlertTitle>
                <AlertDescription>
                  {validData?.message || "The class is already at the requested day, period, and room."}
                </AlertDescription>
              </Alert>
            ) : null}
            {showApplyInvalid ? (
              <FailureList failures={applyFailures} title="Apply failed — schedule refetched, nothing assumed" />
            ) : apply.error && !showApplyInvalid ? (
              <MutationError error={apply.error} />
            ) : null}
          </section>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          {phase === "valid" ? (
            <Button onClick={handleApply} disabled={busy}>
              {apply.isSubmitting ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                  Applying…
                </>
              ) : (
                "Apply Move"
              )}
            </Button>
          ) : (
            <Button onClick={handleValidate} disabled={!canValidate}>
              {validation.isSubmitting ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                  Validating…
                </>
              ) : (
                "Validate Move"
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Details-only dialog for locked / specialization classes: no move mode. */
