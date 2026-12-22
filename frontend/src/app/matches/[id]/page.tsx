import { MatchDetails } from "@/features/matches/lineups";

export const metadata = { title: "Match details | Krikbuzz Live" };

export default async function MatchPage({ params }: PageProps<"/matches/[id]">) {
  const { id } = await params;
  return <MatchDetails id={id} />;
}
