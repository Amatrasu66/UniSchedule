import { useState } from "react";
import { Lock, Plus, Trash2 } from "lucide-react";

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
import { DeleteConfirmDialog, FailureList } from "@/components/feedback/mutation.jsx";
import { getFailures } from "@/lib/failures.js";
import { emitOnSuccess, LOCKED_BLOCK_DELETE_DOMAINS } from "@/lib/propagation.js";
import { useApi } from "@/hooks/use-api.js";
import { useMutation } from "@/hooks/use-mutation.js";
import { useToast } from "@/hooks/use-toast.js";
import { deleteLockedBlock, getLockedBlocks } from "@/services/api/lockedBlocks.js";
import { getAssignments } from "@/services/api/assignments.js";
import { getRooms } from "@/services/api/rooms.js";
import { getConfig } from "@/services/api/config.js";
import { FixedBlocksInfoDrawer } from "./components/FixedBlocksInfoDrawer.jsx";
import { CreateLockedBlockDialog } from "./components/CreateLockedBlockDialog.jsx";

/**
 * Single stable fetcher composing every read the page needs. Locked blocks
 * carry IDs only, so assignments (names/context), rooms (names/capacity),
 * and config (day/period labels) are loaded alongside for display.
 */
function fetchLockedBlocksPage() {
  return Promise.all([getLockedBlocks(), getAssignments(), getRooms(), getConfig()]).then(
    ([blocks, assignments, rooms, config]) => ({
      blocks: blocks.lockedBlocks,
      assignments: assignments.assignments,
      rooms,
      days: config.days ?? [],
      periods: config.periods_list ?? [],
    })
  );
}

function assignmentOptionLabel(assignment) {
  return `${assignment.faculty_name} — ${assignment.subject_name} (${assignment.group})`;
}

function SessionTypeBadge({ sessionType }) {
  const isPractical = sessionType === "practical";
  return <Badge variant={isPractical ? "lab" : "theory"}>{isPractical ? "Lab" : "Theory"}</Badge>;
}


function formatPlacement(block, periods) {
  const label = periods[block.start_period] ?? `Period ${block.start_period}`;
  const plural = block.length === 1 ? "period" : "periods";
  return `${block.day} · P${block.start_period} (${label}) × ${block.length} ${plural}`;
}

export function LockedBlocksPage() {
  const toast = useToast();
  const query = useApi(fetchLockedBlocksPage, ["lockedBlocks", "assignments", "rooms", "config"]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createKey, setCreateKey] = useState(0);
  const [pendingDelete, setPendingDelete] = useState(null);
  const deletion = useMutation(deleteLockedBlock);
  const deleteFailures = getFailures(deletion.error);

  function openCreateDialog() {
    setCreateKey((key) => key + 1);
    setCreateOpen(true);
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    const result = await deletion.execute(pendingDelete.id);
    if (result.ok) {
      toast.success(result.data.message || "Fixed block removed.");
      setPendingDelete(null);
      query.retry();
      emitOnSuccess(result, LOCKED_BLOCK_DELETE_DOMAINS);
    } else if (result.error) {
      toast.error(result.error.message || "Could not remove fixed block.");
    }
  }

  if (query.isLoading && !query.data) {
    return (
      <Page
        title="Fixed Blocks"
        subtitle="Interdepartment classes pinned to an exact day, period, and room."
        breadcrumbs={[{ label: "Timetable", to: "/timetable" }, { label: "Fixed Blocks" }]}
      >
        <PageLoading rows={5} label="Loading fixed blocks…" />
      </Page>
    );
  }

  if (!query.data) {
    return (
      <Page
        title="Fixed Blocks"
        subtitle="Interdepartment classes pinned to an exact day, period, and room."
        breadcrumbs={[{ label: "Timetable", to: "/timetable" }, { label: "Fixed Blocks" }]}
      >
        <QueryError error={query.error} onRetry={query.retry} />
      </Page>
    );
  }

  const { blocks, assignments, rooms, periods } = query.data;
  const assignmentById = new Map(assignments.map((a) => [String(a.id), a]));
  const roomById = new Map(rooms.map((r) => [String(r.id), r]));
  const subtitle =
    blocks.length === 0
      ? "Interdepartment classes pinned to an exact day, period, and room."
      : `${blocks.length} ${blocks.length === 1 ? "fixed block constrains" : "fixed blocks constrain"} future schedule generations`;

  return (
    <Page
      title="Fixed Blocks"
      subtitle={subtitle}
      breadcrumbs={[{ label: "Timetable", to: "/timetable" }, { label: "Fixed Blocks" }]}
      actions={
        <div className="flex items-center gap-2">
          <FixedBlocksInfoDrawer />
          <Button onClick={openCreateDialog}>
            <Plus aria-hidden="true" />
            Add Fixed Block
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {blocks.length === 0 ? (
          <EmptyState
            icon={Lock}
            title="No fixed blocks yet"
            description="Pin teaching assignments to exact days, periods, and rooms for external constraints."
            action={
              <Button onClick={openCreateDialog} className="mt-2">
                <Plus aria-hidden="true" />
                Add Fixed Block
              </Button>
            }
          />
        ) : (
          <Panel
            accent="steel"
            title="All fixed blocks"
            description="Blocks cannot be edited in place — delete and recreate a block to change it. Deleting only removes the constraint; it never regenerates the timetable."
          >
            <Table aria-label="Fixed interdepartment blocks">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Assignment</TableHead>
                  <TableHead scope="col">Type</TableHead>
                  <TableHead scope="col">Placement</TableHead>
                  <TableHead scope="col">Room</TableHead>
                  <TableHead scope="col">Source</TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {blocks.map((block) => {
                  const assignment = assignmentById.get(String(block.assignment_id)) ?? null;
                  const room = roomById.get(String(block.room_id)) ?? null;
                  return (
                    <TableRow key={block.id}>
                      <TableCell className="font-medium text-ink">
                        {assignment ? (
                          <>
                            {assignment.subject_name} · {assignment.faculty_name}
                            <span className="block text-xs font-normal text-muted-foreground">
                              {assignment.group}
                            </span>
                          </>
                        ) : (
                          `Assignment ${block.assignment_id}`
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="danger">
                            <Lock aria-hidden="true" />
                            Fixed
                          </Badge>
                          {assignment ? <SessionTypeBadge sessionType={assignment.session_type} /> : null}
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums">{formatPlacement(block, periods)}</TableCell>
                      <TableCell>{room ? `${room.name} (${room.capacity} seats)` : `Room ${block.room_id}`}</TableCell>
                      <TableCell>{block.department || "—"}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPendingDelete(block)}
                          aria-label={`Delete fixed block for ${assignment ? assignmentOptionLabel(assignment) : `assignment ${block.assignment_id}`} on ${block.day}`}
                        >
                          <Trash2 aria-hidden="true" className="text-signal" />
                          Delete
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Panel>
        )}
      </div>

      <CreateLockedBlockDialog
        key={createKey}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={query.retry}
        options={query.data}
      />
      <DeleteConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
            deletion.reset();
          }
        }}
        title="Remove this fixed block?"
        description="This removes the fixed scheduling constraint and its locked timetable row. The current timetable is not regenerated — the change only affects future schedule generations. This cannot be undone."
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
