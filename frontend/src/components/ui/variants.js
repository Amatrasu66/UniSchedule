import { cva } from "class-variance-authority";

/**
 * Shared class-variance-authority variant definitions.
 * Kept in a component-free module so Fast Refresh stays reliable
 * (see eslint react-refresh/only-export-components).
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[#0F172A] text-white font-medium hover:bg-[#1E293B]",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50",
        secondary: "bg-slate-100 text-slate-900 hover:bg-slate-200/70",
        ghost: "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
        link: "text-[#0F172A] underline underline-offset-4 hover:text-slate-700",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors overflow-hidden",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        destructive: "border-transparent bg-destructive text-destructive-foreground",
        outline: "text-foreground",
        // UniSchedule domain badges
        theory: "border-transparent bg-steel-tint text-steel",
        lab: "border-transparent bg-sage-tint text-sage",
        danger: "border-transparent bg-signal-tint text-signal",
        free: "border-transparent bg-free text-free-ink",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);
