import { cn } from "@/lib/utils";

export function LogoMark({ onLight, className }: { onLight: boolean; className: string }) {
  return (
    <span aria-hidden="true" data-slot="logo" className={cn(
      "relative shrink-0 bg-[url('/logo.png')] bg-size-[170%_auto] bg-position-[47%_52%] bg-no-repeat",
      // Darken only the white ball on light backgrounds, keeping the green trail.
      onLight && "after:absolute after:inset-0 after:[background:inherit] after:[clip-path:inset(0_0_0_48%)] after:invert after:hue-rotate-180 after:brightness-90",
      className,
    )} />
  );
}
