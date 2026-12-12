"use client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { ChevronsUpDown, LogOut } from "lucide-react";
import { toast } from "sonner";
export function UserMenu({ user }: { user: { name: string; email: string } }) {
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
      <DropdownMenuTrigger className="account">
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="min-w-0 flex-1 text-start">
          <b className="block truncate">{user.name}</b>
          <span className="block truncate text-xs text-muted-foreground">
            {user.email}
          </span>
        </span>
        <ChevronsUpDown size={15} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <div className="break-all rounded-[9px] bg-surface-4 p-2 mb-1 text-sm">
          {user.name}
          <p className="text-muted-foreground">{user.email}</p>
        </div>
        <DropdownMenuItem onSelect={signOut}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
