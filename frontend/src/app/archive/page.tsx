import { finals } from "@/features/dashboard/archive";
import { ResultCard } from "@/features/dashboard/score-strip";
import { SectionTitle } from "@/features/matches/shared";

export const metadata = { title: "Archive | Krikbuzz Live" };

export default function Archive() {
  return (
    <>
      <SectionTitle>Match archive</SectionTitle>
      <p className="my-5 text-muted-foreground">Selected international finals with reports and video from the ICC.</p>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {finals.map(final => <ResultCard key={final.date} final={final} />)}
      </div>
    </>
  );
}
