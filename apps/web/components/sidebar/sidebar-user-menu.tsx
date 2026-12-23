"use client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { useSwitchTheme } from "@/components/theme-toggle";
import { ChevronsUpDown, Keyboard, LogOut, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
export function UserMenu({
  user,
  compact = false,
  onShortcuts,
}: {
  user: { name: string; email: string };
  compact?: boolean;
  onShortcuts: () => void;
}) {
  const switchTheme = useSwitchTheme();
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  async function signOut() {
    try {
      const { error } = await authClient.signOut();
      if (error) throw error;
      window.location.assign("/sign-in");
    } catch {
      toast.error("Could not sign out. Check your connection and try again.", {
        duration: Infinity,
      });
    }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="account"
        data-compact={compact}
        aria-label={`Account for ${user.name}`}
        title={user.name}
      >
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        {!compact && (
          <>
            <span className="min-w-0">
              <b className="block truncate">{user.name}</b>
              <span className="block truncate text-[13px] text-ink-3">
                {user.email}
              </span>
            </span>
            <ChevronsUpDown
              size={15}
              className="ms-auto shrink-0"
              aria-hidden
            />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <div className="break-all rounded-sm bg-surface-4 p-2 mb-1 text-sm">
          {user.name}
          <p className="text-muted-foreground">{user.email}</p>
        </div>
        <DropdownMenuItem onSelect={switchTheme}>
          <Sun className="hidden dark:block" />
          <Moon className="dark:hidden" />
          <span className="hidden dark:inline">Light mode</span>
          <span className="dark:hidden">Dark mode</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onShortcuts}>
          <Keyboard />
          Keyboard shortcuts
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
