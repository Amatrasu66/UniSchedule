import { Link } from "react-router";
import { Lock, Sparkles } from "lucide-react";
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
import { isLocked } from "@/components/timetable/timetable-helpers.js";
import { CurrentPlacement } from "./editor-helpers.jsx";

export function DetailsDialog({ cls, periods, open, onOpenChange }) {
  const locked = isLocked(cls);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {locked ? <Lock aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
            {cls.subject}
          </DialogTitle>
          <DialogDescription>
            {locked
              ? "This class cannot be manually moved."
              : "This class belongs to a specialization cohort."}
          </DialogDescription>
        </DialogHeader>
        <CurrentPlacement cls={cls} periods={periods} />
        {locked ? (
          <Alert variant="warning">
            <Lock aria-hidden="true" />
            <AlertTitle>Fixed by a locked scheduling constraint</AlertTitle>
            <AlertDescription>
              This class is pinned by an interdepartment / fixed-block constraint (locked block{" "}
              {cls.locked_block_id ?? "—"}). The timetable editor never moves it, and the backend rejects any
              direct move request for it.
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="info">
            <Sparkles aria-hidden="true" />
            <AlertTitle>Synchronized specialization placement</AlertTitle>
            <AlertDescription>
              {cls.specialization ? (
                <p>
                  Part of specialization <strong>{cls.specialization}</strong>: the cohort shares one synchronized
                  time window.
                </p>
              ) : null}
              <p className="mt-1">
                Moving one session independently would break cohort synchronization, so the backend prohibits it.
                Specialization timing is managed through the specializations workflow, not here.
              </p>
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          {locked ? (
            <Button asChild variant="outline">
              <Link to="/timetable/locked-blocks">View Fixed Blocks</Link>
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

