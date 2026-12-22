import { Lineups } from "@/features/matches/lineups";
import { SectionTitle } from "@/features/matches/shared";

export const metadata = { title: "Teams | Krikbuzz Live" };

export default function TeamsPage() {
  return <>
    <SectionTitle>Teams</SectionTitle>
    <Lineups />
  </>;
}
