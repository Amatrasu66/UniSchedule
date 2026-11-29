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
import { FieldError, MutationFailure } from "@/components/feedback/mutation.jsx";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import { emitOnSuccess, PREFERENCE_DOMAINS } from "@/lib/propagation.js";
import {
  createFacultyPreference,
  updateFacultyPreference,
} from "@/services/api/faculty.js";

export const PREFERENCE_KINDS = [
  { value: "TIME_WINDOW", label: "Preferred time window" },
  { value: "DAY_OFF_PREFERENCE", label: "Preferred day off" },
];

export function preferenceKindLabel(kind) {
  return PREFERENCE_KINDS.find((k) => k.value === kind)?.label ?? kind;
}

/**
 * Plain-language summary of one stored preference. Period indexes are
 * rendered with their configured time labels so administrators never
 * have to guess what "period 2" means.
 */
export function describePreference(pref, periods) {
  const days = (pref.days ?? []).join(", ") || "all working days";
  if (pref.kind === "DAY_OFF_PREFERENCE") {
    return `Prefers no teaching on ${days}.`;
  }
  const label = (index) => {
    const text = periods?.[index];
    return text ? `period ${index} (${text})` : `period ${index}`;
  };
  return `Prefers teaching ${label(pref.start_period)} – ${label(pref.end_period)} (end-exclusive) on ${days}.`;
}

function PreferenceFormFields({
  kind,
  onKindChange,
  selectedDays,
  onToggleDay,
  startPeriod,
  onStartChange,
  endPeriod,
  onEndChange,
  weight,
  onWeightChange,
  enabled,
  onEnabledChange,
  allDays,
  periods,
  fieldErrors,
  disabled,
  idPrefix,
}) {
  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor={`${idPrefix}-kind`}>Preference kind</Label>
        <Select value={kind} onValueChange={onKindChange} disabled={disabled}>
          <SelectTrigger id={`${idPrefix}-kind`} className="mt-1.5">
            <SelectValue placeholder="Select a kind" />
          </SelectTrigger>
          <SelectContent>
            {PREFERENCE_KINDS.map((k) => (
              <SelectItem key={k.value} value={k.value}>
                {k.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError id={`${idPrefix}-kind-error`} message={fieldErrors.preference} />
      </div>
      <fieldset disabled={disabled}>
        <legend className="text-sm font-medium text-ink">
          {kind === "DAY_OFF_PREFERENCE" ? "Days off (at least one)" : "Days (blank means all working days)"}
        </legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {allDays.map((day) => (
            <label
              key={day}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm"
            >
              <input
                type="checkbox"
                className="size-4 accent-[#B8873A]"
                checked={selectedDays.has(day)}
                onChange={() => onToggleDay(day)}
                aria-label={`Include ${day}`}
              />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "TIME_WINDOW" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${idPrefix}-start`}>From period</Label>
            <Select value={startPeriod} onValueChange={onStartChange} disabled={disabled}>
              <SelectTrigger id={`${idPrefix}-start`} className="mt-1.5">
                <SelectValue placeholder="Start period" />
              </SelectTrigger>
              <SelectContent>
                {periods.map((period, index) => (
                  <SelectItem key={`${period}-${index}`} value={String(index)}>
                    {index} — {period}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-end`}>To period (exclusive)</Label>
            <Select value={endPeriod} onValueChange={onEndChange} disabled={disabled}>
              <SelectTrigger id={`${idPrefix}-end`} className="mt-1.5">
                <SelectValue placeholder="End period" />
              </SelectTrigger>
              <SelectContent>
                {periods.map((period, index) => (
                  <SelectItem key={`${period}-${index}`} value={String(index)}>
                    {index} — {period}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${idPrefix}-weight`}>Weight (1–10)</Label>
          <Select value={String(weight)} onValueChange={(next) => onWeightChange(Number(next))} disabled={disabled}>
            <SelectTrigger id={`${idPrefix}-weight`} className="mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((w) => (
                <SelectItem key={w} value={String(w)}>
                  {w}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">
            Stored for future prioritization; every preference currently counts equally.
          </p>
        </div>
        <div className="flex items-end pb-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
            <input
              type="checkbox"
              className="size-4 accent-[#B8873A]"
              checked={enabled}
              onChange={(e) => onEnabledChange(e.target.checked)}
              disabled={disabled}
            />
            Enabled (disabled preferences are ignored)
          </label>
        </div>
      </div>
    </div>
  );
}

function usePreferenceDraft(initial) {
  const [kind, setKind] = useState(initial?.kind ?? "TIME_WINDOW");
  const [selectedDays, setSelectedDays] = useState(() => new Set(initial?.days ?? []));
  const [startPeriod, setStartPeriod] = useState(
    initial?.start_period == null ? "" : String(initial.start_period)
  );
  const [endPeriod, setEndPeriod] = useState(
    initial?.end_period == null ? "" : String(initial.end_period)
  );
  const [weight, setWeight] = useState(initial?.weight ?? 5);
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);

  function toggleDay(day) {
    setSelectedDays((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  function toPayload() {
    const payload = {
      kind,
      days: [...selectedDays],
      weight,
      enabled,
    };
    if (kind === "TIME_WINDOW") {
      payload.start_period = startPeriod === "" ? null : Number(startPeriod);
      payload.end_period = endPeriod === "" ? null : Number(endPeriod);
    } else {
      payload.start_period = null;
      payload.end_period = null;
    }
    return payload;
  }

  return {
    kind, setKind, selectedDays, toggleDay,
    startPeriod, setStartPeriod, endPeriod, setEndPeriod,
    weight, setWeight, enabled, setEnabled, toPayload,
  };
}

export function AddPreferenceDialog({ open, onOpenChange, facultyId, allDays, periods, onSaved }) {
  const toast = useToast();
  const { execute, isSubmitting, error, fieldErrors } = useMutation((payload) =>
    createFacultyPreference(facultyId, payload)
  );
  const draft = usePreferenceDraft(null);

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await execute(draft.toPayload());
    if (result.ok) {
      toast.success(result.data.message || "Preference saved.");
      onOpenChange(false);
      onSaved();
      // Phase 6P: preferences are configuration for future generations only;
      // the existing generated timetable is intentionally NOT invalidated.
      emitOnSuccess(result, PREFERENCE_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not save preference.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={isSubmitting ? undefined : onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add preference</DialogTitle>
          <DialogDescription>
            A soft scheduling hint for future timetable generations. It can never block a
            valid placement.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <MutationFailure error={error} />
          <PreferenceFormFields
            idPrefix="pref-add"
            kind={draft.kind}
            onKindChange={draft.setKind}
            selectedDays={draft.selectedDays}
            onToggleDay={draft.toggleDay}
            startPeriod={draft.startPeriod}
            onStartChange={draft.setStartPeriod}
            endPeriod={draft.endPeriod}
            onEndChange={draft.setEndPeriod}
            weight={draft.weight}
            onWeightChange={draft.setWeight}
            enabled={draft.enabled}
            onEnabledChange={draft.setEnabled}
            allDays={allDays}
            periods={periods}
            fieldErrors={fieldErrors}
            disabled={isSubmitting}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save Preference"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditPreferenceDialog({ preference, onOpenChange, allDays, periods, onSaved }) {
  const toast = useToast();
  const { execute, isSubmitting, error, fieldErrors } = useMutation((payload) =>
    updateFacultyPreference(preference.id, payload)
  );
  const draft = usePreferenceDraft(preference);

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await execute(draft.toPayload());
    if (result.ok) {
      toast.success(result.data.message || "Preference updated.");
      onOpenChange(false);
      onSaved();
      // Phase 6P: see above — future generations only, not the live schedule.
      emitOnSuccess(result, PREFERENCE_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not update preference.");
    }
  }

  return (
    <Dialog open={preference !== null} onOpenChange={isSubmitting ? undefined : () => onOpenChange(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit preference</DialogTitle>
          <DialogDescription>
            Changes apply to future timetable generations; the current timetable is
            unchanged.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <MutationFailure error={error} />
          <PreferenceFormFields
            idPrefix={`pref-edit-${preference.id}`}
            kind={draft.kind}
            onKindChange={draft.setKind}
            selectedDays={draft.selectedDays}
            onToggleDay={draft.toggleDay}
            startPeriod={draft.startPeriod}
            onStartChange={draft.setStartPeriod}
            endPeriod={draft.endPeriod}
            onEndChange={draft.setEndPeriod}
            weight={draft.weight}
            onWeightChange={draft.setWeight}
            enabled={draft.enabled}
            onEnabledChange={draft.setEnabled}
            allDays={allDays}
            periods={periods}
            fieldErrors={fieldErrors}
            disabled={isSubmitting}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(null)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

