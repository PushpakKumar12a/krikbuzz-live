import { SettingsPage } from "@/features/settings/settings-page";

export const metadata = { title: "Settings | Krikbuzz Live" };

export default async function SettingsRoute({
  searchParams,
}: {
  searchParams: Promise<{ match?: string | string[] }>;
}) {
  const { match } = await searchParams;
  const candidate = typeof match === "string" ? match : "";
  const matchId = /^[A-Za-z0-9_-]{1,64}$/.test(candidate) ? candidate : "demo";
  return <SettingsPage matchId={matchId} />;
}
