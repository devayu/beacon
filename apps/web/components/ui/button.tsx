import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

/*
 * Lens buttons. One `default` (vapor) button per view: the main action.
 * Everything else is `secondary` (raised dark) or `ghost`.
 * Depth comes from --lift; no outlines, no coloured fills.
 */
const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[11px] font-sans text-[13.5px] font-semibold transition-[transform,box-shadow,background-color,color] duration-150 ease-[var(--ease-out)] disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none active:scale-[0.97]",
  {
    variants: {
      variant: {
        default:
          "bg-[linear-gradient(180deg,#f4f5f6,#cfd2d6)] text-[#0b0c10] shadow-[inset_0_1px_0_#fff,0_1px_2px_rgb(0_0_0/60%),0_8px_18px_-8px_rgb(0_0_0/80%)] hover:-translate-y-px",
        secondary:
          "[background-image:var(--raised-fill)] hover:[background-image:var(--selected-fill)] text-ink shadow-[var(--lift)] hover:-translate-y-px",
        outline:
          "[background-image:var(--raised-fill)] hover:[background-image:var(--selected-fill)] text-ink shadow-[var(--lift)] hover:-translate-y-px",
        ghost: "text-ink-3 hover:bg-surface-3 hover:text-ink",
        destructive:
          "bg-surface-3 text-critical shadow-[var(--lift)] hover:bg-surface-4",
        link: "text-ink-3 underline-offset-4 hover:text-ink hover:underline",
        success: "bg-surface-3 text-ok shadow-[var(--lift)]",
      },
      size: {
        default: "h-[38px] px-4",
        sm: "h-8 px-3 text-[13px]",
        lg: "h-11 px-5 text-[15px]",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonVariants = VariantProps<typeof buttonVariants>;
function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      data-beacon-button=""
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
