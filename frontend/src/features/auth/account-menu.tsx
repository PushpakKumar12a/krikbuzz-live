"use client";

import Avatar from "boring-avatars";
import { Bell, ChevronDown, LogOut, Settings } from "lucide-react";
import Link from "next/link";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/stores/hooks";
import { useAccount } from "./session";

const avatarColors = ["#053F36", "#25C79B", "#BCFC51", "#FFC153", "#778AFA"];

function AccountAvatar({ userId, size }: { userId: string; size: number }) {
  return <Avatar name={userId} variant="beam" size={size} colors={avatarColors} />;
}

export function AccountMenu() {
  const { user, signOut } = useAccount();
  const dark = useAppSelector(state => state.preferences.theme === "dark");
  if (!user) return null;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className="group flex h-11 items-center gap-1.5 rounded-full pr-2 pl-1.5 hover:bg-black/10 data-[state=open]:bg-black/15">
        <span aria-hidden className="shrink-0 overflow-hidden rounded-full ring-2 ring-white/75">
          <AccountAvatar userId={user.id} size={32} />
        </span>
        <span className="max-w-[9ch] truncate max-[371px]:sr-only">{user.name}</span>
        <ChevronDown aria-hidden className="size-4 transition-transform group-data-[state=open]:rotate-180" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} collisionPadding={10}
        className={cn("w-72 rounded-xl border border-border bg-card p-1.5 font-sans text-foreground shadow-xl", dark && "dark")}>
        <DropdownMenuLabel className="flex items-center gap-3 p-3">
          <span role="img" aria-label="Account avatar" className="shrink-0 overflow-hidden rounded-full">
            <AccountAvatar userId={user.id} size={48} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-base font-bold text-foreground">{user.name}</span>
            <span className="block truncate text-sm">{user.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border" />
        <DropdownMenuItem asChild className="cursor-pointer gap-2 px-3 py-2.5 font-medium focus:bg-muted focus:text-foreground">
          <Link href="/settings"><Settings aria-hidden />Settings</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer gap-2 px-3 py-2.5 font-medium focus:bg-muted focus:text-foreground">
          <Link href="/settings#notifications"><Bell aria-hidden />Notifications</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={signOut} className="cursor-pointer gap-2 px-3 py-2.5 font-medium focus:bg-muted focus:text-foreground">
          <LogOut aria-hidden />Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
