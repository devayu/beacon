"use client";
import { Button, ButtonVariants } from "@/components/ui/button";
import Link from "next/link";

/** Kept for existing call sites. Renders a Lens button, optionally as a link. */
const IconButton = (
  props: React.ComponentProps<"button"> &
    ButtonVariants & { iconClassName?: string; href?: string },
) => {
  const { href, iconClassName: _icon, children, ...buttonProps } = props;
  void _icon;
  return (
    <Button asChild={!!href} {...buttonProps}>
      {href ? <Link href={href}>{children}</Link> : children}
    </Button>
  );
};

export default IconButton;
