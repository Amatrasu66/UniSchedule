import { useState } from "react";
import { Button } from "@/components/ui/button.jsx";
import { Label } from "@/components/ui/label.jsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.jsx";
import { MutationFailure } from "@/components/feedback/mutation.jsx";
import { emitOnSuccess, PREFERRED_ROOM_DOMAINS } from "@/lib/propagation.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import { setPreferredTheoryRoom } from "@/services/api/enrollments.js";

function roomLabel(room) {
  return `${room.name} (cap ${room.capacity})`;
}

export function PreferredRoomControl({ section, rooms, roomsLoading, roomsUnavailable, onSaved }) {
  const toast = useToast();
  const { execute, isSubmitting, error } = useMutation(({ sectionId, roomId }) =>
    setPreferredTheoryRoom(sectionId, roomId)
  );
  const current = section.preferred_theory_room_id ?? null;
  const [selected, setSelected] = useState(current == null ? "none" : String(current));
  const [touched, setTouched] = useState(false);
  const stale =
    current != null && !(rooms ?? []).some((room) => String(room.id) === String(current));
  // A stale (dangling) preference displays as "No preferred room" with an
  // explanatory note above until the user picks a value; it is never
  // silently replaced.
  const effectiveValue = !touched && stale ? "none" : selected;
  const normalized = effectiveValue === "none" ? null : Number(effectiveValue);
  const unchanged = normalized === current;
  const disabled = isSubmitting || roomsLoading || roomsUnavailable || (rooms ?? []).length === 0;

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await execute({ sectionId: section.id, roomId: normalized });
    if (result.ok) {
      toast.success(result.data.message || "Preferred room saved.");
      const warning = result.data.warning;
      if (warning) {
        toast.warning(warning.message || "Room saved with a warning.", {
          title: "Preferred room",
        });
      }
      onSaved();
      // Phase 6P: a section preference for future generations only; the
      // existing generated timetable is intentionally NOT invalidated.
      emitOnSuccess(result, PREFERRED_ROOM_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not save preferred room.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3 border-t pt-4">
      <div>
        <Label htmlFor={`preferred-room-${section.id}`}>Preferred theory room</Label>
        {stale ? (
          <p className="mt-1 text-xs font-medium text-signal" role="alert">
            Previously set room (ID {current}) is no longer available. Pick a room or
            save “No preferred room” to clear it.
          </p>
        ) : null}
        <Select
          value={effectiveValue}
          onValueChange={(next) => {
            setSelected(next);
            setTouched(true);
          }}
          disabled={disabled}
        >
          <SelectTrigger id={`preferred-room-${section.id}`} className="mt-1.5">
            <SelectValue placeholder={roomsLoading ? "Loading rooms…" : "Select a room"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No preferred room</SelectItem>
            {(rooms ?? []).map((room) => (
              <SelectItem key={room.id} value={String(room.id)}>
                {roomLabel(room)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <MutationFailure error={error} />
      <p className="text-xs text-muted-foreground">
        Preferred room is a scheduling preference. If it is unavailable or
        incompatible, the scheduler may use another valid room. Applies to future
        timetable generations; the current timetable is unchanged.
      </p>
      <div>
        <Button type="submit" size="sm" disabled={disabled || unchanged}>
          {isSubmitting ? "Saving…" : "Save Preferred Room"}
        </Button>
      </div>
    </form>
  );
}

