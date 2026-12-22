import { Card } from "@/components/ui/card";
import type { Innings, Scorecard } from "./scorecard";
import { overs, rate } from "./scorecard";

const table = "w-full text-right text-[13px] sm:text-sm tabular-nums [&_th]:font-semibold [&_tr]:border-b [&_tr]:border-border/70 [&_tr>*]:px-1 [&_tr>*]:py-3 [&_tr>*:first-child]:pl-3 sm:[&_tr>*:first-child]:pl-5 [&_tr>*:first-child]:text-left [&_tr>*:last-child]:pr-3 sm:[&_tr>*:last-child]:pr-5 [&_td:nth-child(2)]:font-bold [&_thead]:bg-muted/55 [&_thead]:text-muted-foreground";

function columns(titles: string[]) {
  return <thead><tr>{titles.map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>;
}

export function PlayerTables({ card, side }: { card: Scorecard; side: Innings }) {
  const last = side.deliveries.at(-1)!;
  const players = card.teams.find(t => t.code === side.team)!.players;
  const waiting = players.filter(p => !side.batting[p.id]);
  const { wides, no_balls, byes, leg_byes } = side.extras;

  return <div className="space-y-5">
    <Card className="gap-0 rounded-2xl border border-border py-0 ring-0">
      <div className="flex items-center justify-between gap-2 px-3 py-4 sm:px-5">
        <h3 className="text-lg font-bold tracking-tight">Batting</h3>
        <span className="font-semibold">{last.score.runs}/{last.score.wickets} <span className="text-muted-foreground">({last.score.overs} ov)</span></span>
      </div>
      <div className="overflow-x-auto">
        <table aria-label="Batting scorecard" className={table}>
          {columns(["Batter", "R", "B", "4s", "6s", "SR"])}
          <tbody>
            {players.map(({ id, name }) => {
              const b = side.batting[id];
              if (!b) return null;
              const strike = id === last.next_striker_id;
              return <tr key={id}>
                <th scope="row" className="min-w-28">
                  {name}{strike && <span className="text-emerald-700 dark:text-emerald-300"> *<span className="sr-only">On strike</span></span>}
                  <span className={b.dismissal ? "block text-xs font-normal text-muted-foreground" : "block text-xs font-medium text-emerald-700 dark:text-emerald-300"}>
                    {b.dismissal?.replace("_", " ") ?? "not out"}{b.bowler && " · " + card.names[b.bowler]}
                  </span>
                </th>
                <td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td>
                <td>{rate(b.runs, b.balls, 100)}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-sm sm:px-5">
        <strong>Extras</strong><span>{wides + no_balls + byes + leg_byes}</span>
        <span className="text-xs text-muted-foreground">({byes} b, {leg_byes} lb, {wides} wd, {no_balls} nb)</span>
      </p>
      {!!waiting.length && <p className="border-t border-border px-3 py-3 text-[13px] leading-6 text-muted-foreground sm:px-5">
        <strong className="mr-2 text-foreground">{last.innings_complete ? "Did not bat" : "Yet to bat"}</strong>
        {waiting.map(p => p.name).join(", ")}
      </p>}
    </Card>
    <Card className="gap-0 rounded-2xl border border-border py-0 ring-0">
      <h3 className="px-3 py-4 text-lg font-bold tracking-tight sm:px-5">Bowling</h3>
      <div className="overflow-x-auto">
        <table aria-label="Bowling scorecard" className={table}>
          {columns(["Bowler", "O", "M", "R", "W", "Econ"])}
          <tbody>
            {Object.entries(side.bowling).map(([id, b]) => (
              <tr key={id}>
                <th scope="row">{card.names[Number(id)]}</th>
                <td>{overs(b.legal)}</td><td>{b.maidens}</td><td>{b.runs}</td>
                <td className="font-bold">{b.wickets}</td><td>{rate(b.runs, b.legal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  </div>;
}
