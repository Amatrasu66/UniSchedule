import { useState } from "react";
import { cn } from "@/lib/utils.js";

/**
 * Reusable password input with an inline `show` / `hide` text toggle
 * inside the right edge, matching the minimal reference style.
 */
export function PasswordInput({
  id,
  className,
  disabled,
  showLabel = "Show password",
  hideLabel = "Hide password",
  ...props
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? "text" : "password"}
        disabled={disabled}
        className={cn(
          "w-full h-11 rounded-lg border border-slate-300 bg-white px-3.5 pr-14 text-sm text-slate-900 placeholder:text-slate-400 transition",
          "focus:outline-none focus:ring-2 focus:ring-[#14213D]/20 focus:border-[#14213D]",
          "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500",
          className
        )}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        disabled={disabled}
        aria-label={visible ? hideLabel : showLabel}
        aria-pressed={visible}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14213D]/30 cursor-pointer disabled:pointer-events-none disabled:opacity-50"
      >
        {visible ? "hide" : "show"}
      </button>
    </div>
  );
}
