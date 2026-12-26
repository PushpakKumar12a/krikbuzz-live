"use client";

import Avatar from "boring-avatars";
import { cn } from "@/lib/utils";

const playerPalette = [
  "#00372f",
  "#006b48",
  "#0ea5e9",
  "#f59e0b",
  "#7c3aed",
  "#e11d48",
  "#14b8a6",
  "#bcfc51",
];

export function PlayerAvatar({
  name,
  size = 32,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 overflow-hidden rounded-full ring-1 ring-border",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <Avatar name={name} variant="beam" size={size} colors={playerPalette} />
    </span>
  );
}
