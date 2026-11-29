import { useState } from "react";

import { Button } from "@/components/ui/button.jsx";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer.jsx";

export function InfoSpecCard({ title, badge, action, children }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:border-slate-300">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="font-display text-sm font-semibold text-slate-900">{title}</h4>
        {action ? (
          action
        ) : badge ? (
          <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700">
            {badge}
          </span>
        ) : null}
      </div>
      <div className="space-y-1.5 text-xs leading-relaxed text-slate-600">{children}</div>
    </div>
  );
}

export function InfoDrawerButton({
  title,
  description,
  buttonLabel = "Information",
  icon: CustomIcon = null,
  children,
}) {
  const [open, setOpen] = useState(false);

  return (
    <Drawer open={open} onOpenChange={setOpen} direction="right">
      <DrawerTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer gap-2 rounded-md border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {CustomIcon ? (
            <CustomIcon className="size-3.5 text-slate-600" aria-hidden="true" />
          ) : (
            <span
              className="flex size-4 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-700"
              aria-hidden="true"
            >
              i
            </span>
          )}
          <span>{buttonLabel}</span>
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
        </DrawerHeader>
        <div className="flex-1 space-y-3.5 overflow-y-auto p-6">{children}</div>
        <DrawerFooter>
          <DrawerClose asChild>
            <Button variant="outline" className="w-full sm:w-auto">
              Close
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
