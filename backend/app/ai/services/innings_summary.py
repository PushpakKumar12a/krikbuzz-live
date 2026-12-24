"""Grounded three-highlight innings summaries with deterministic fallback."""

import re
from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field

from app.ai.exceptions import InvalidStructuredOutput
from app.ai.prompts.base import encode_untrusted
from app.ai.prompts.summary import SUMMARY_PROMPT
from app.ai.providers.base import LLMProvider
from app.ai.schemas import generate_structured
from app.ai.tools.match_stats import MatchSnapshot
from app.modules.scoring.domain import BALLS_PER_OVER, format_overs

_NUMBER_RE = re.compile(r"\d+(?:\.\d+)?")
_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True, slots=True)
class InningsFacts:
    innings: int
    batting_team: str
    bowling_team: str
    runs: int
    wickets: int
    overs: str
    run_rate: str
    extras_total: int
    total_fours: int
    total_sixes: int
    target: int | None
    result_text: str | None
    result_margin: int | None
    top_batter: dict | None
    top_bowler: dict | None
    most_economical: dict | None
    biggest_over: dict | None

    def as_prompt_data(self) -> dict:
        data: dict = {
            "innings": self.innings,
            "batting_team": self.batting_team,
            "bowling_team": self.bowling_team,
            "score": f"{self.runs}/{self.wickets}",
            "overs": self.overs,
            "run_rate": self.run_rate,
            "extras": self.extras_total,
            "fours": self.total_fours,
            "sixes": self.total_sixes,
        }
        if self.target is not None:
            data["target"] = self.target
        if self.result_text:
            data["result"] = self.result_text
        if self.top_batter:
            data["top_batter"] = self.top_batter
        if self.top_bowler:
            data["top_bowler"] = self.top_bowler
        if self.most_economical:
            data["most_economical"] = self.most_economical
        if self.biggest_over:
            data["biggest_over"] = self.biggest_over
        return data


class InningsHighlights(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    highlights: list[str] = Field(min_length=3, max_length=3)


def extract_innings_facts(snapshot: MatchSnapshot, innings_no: int) -> InningsFacts | None:
    if innings_no < 1 or innings_no > len(snapshot.innings):
        return None
    inn = snapshot.innings[innings_no - 1]
    result_text: str | None = None
    result_margin: int | None = None
    if inn.result is not None:
        if inn.result.winner is None:
            result_text = "Match tied"
        else:
            winner = snapshot.team_name(inn.result.winner)
            if inn.result.by_runs:
                unit = "run" if inn.result.by_runs == 1 else "runs"
                result_text = f"{winner} won by {inn.result.by_runs} {unit}"
                result_margin = inn.result.by_runs
            elif inn.result.by_wickets:
                unit = "wicket" if inn.result.by_wickets == 1 else "wickets"
                result_text = f"{winner} won by {inn.result.by_wickets} {unit}"
                result_margin = inn.result.by_wickets
            else:
                result_text = f"{winner} won"

    batters = sorted(inn.batting, key=lambda b: (-b.runs, b.balls, b.player_id))
    top_batter = None
    if batters and batters[0].runs > 0:
        b = batters[0]
        top_batter = {
            "name": snapshot.player_name(b.player_id),
            "runs": b.runs,
            "balls": b.balls,
            "fours": b.fours,
            "sixes": b.sixes,
        }

    bowlers_w = sorted(
        (bw for bw in inn.bowling if bw.wickets > 0),
        key=lambda bw: (-bw.wickets, bw.runs, -bw.legal_balls, bw.player_id),
    )
    top_bowler = None
    if bowlers_w:
        bw = bowlers_w[0]
        top_bowler = {
            "name": snapshot.player_name(bw.player_id),
            "wickets": bw.wickets,
            "runs": bw.runs,
            "overs": format_overs(bw.legal_balls),
        }

    qualified = [bw for bw in inn.bowling if bw.legal_balls >= BALLS_PER_OVER]
    most_economical = None
    if qualified:
        bw = min(
            qualified,
            key=lambda x: (x.runs / x.legal_balls, -x.wickets, x.player_id),
        )
        econ = round(bw.runs * BALLS_PER_OVER / bw.legal_balls, 2)
        most_economical = {
            "name": snapshot.player_name(bw.player_id),
            "economy": f"{econ:.2f}",
            "overs": format_overs(bw.legal_balls),
            "runs": bw.runs,
            "wickets": bw.wickets,
        }

    innings_overs = [ov for ov in snapshot.overs if ov.innings == innings_no]
    biggest_over = None
    if innings_overs:
        ov = max(innings_overs, key=lambda o: (o.runs, o.wickets, -o.over))
        biggest_over = {
            "over": ov.over,
            "bowler": snapshot.player_name(ov.bowler_id),
            "runs": ov.runs,
            "wickets": ov.wickets,
        }

    return InningsFacts(
        innings=innings_no,
        batting_team=snapshot.team_name(inn.batting_team.code),
        bowling_team=snapshot.team_name(inn.bowling_team.code),
        runs=inn.runs,
        wickets=inn.wickets,
        overs=inn.overs,
        run_rate=f"{inn.current_rate:.2f}" if inn.current_rate is not None else "0.00",
        extras_total=inn.extras.total,
        total_fours=sum(b.fours for b in inn.batting),
        total_sixes=sum(b.sixes for b in inn.batting),
        target=inn.target,
        result_text=result_text,
        result_margin=result_margin,
        top_batter=top_batter,
        top_bowler=top_bowler,
        most_economical=most_economical,
        biggest_over=biggest_over,
    )


def _allowed_numbers(facts: InningsFacts) -> set[str]:
    values: set[str] = {
        str(facts.innings),
        str(facts.runs),
        str(facts.wickets),
        facts.overs,
        facts.run_rate,
        str(facts.extras_total),
        str(facts.total_fours),
        str(facts.total_sixes),
    }
    values.update(facts.overs.split("."))
    values.update(facts.run_rate.split("."))
    if facts.target is not None:
        values.add(str(facts.target))
    if facts.result_margin is not None:
        values.add(str(facts.result_margin))
    for group in (facts.top_batter, facts.top_bowler, facts.most_economical, facts.biggest_over):
        if not group:
            continue
        for val in group.values():
            if isinstance(val, int):
                values.add(str(val))
            elif isinstance(val, str) and re.fullmatch(r"\d+(?:\.\d+)?", val):
                values.add(val)
                values.update(val.split("."))
    return values


def _verify_highlights(lines: list[str], facts: InningsFacts) -> list[str]:
    if len(lines) != 3:
        raise InvalidStructuredOutput
    allowed = _allowed_numbers(facts)
    verified: list[str] = []
    for raw in lines:
        if _CONTROL_RE.search(raw):
            raise InvalidStructuredOutput
        cleaned = " ".join(raw.split())
        if not cleaned or len(cleaned) > 220:
            raise InvalidStructuredOutput
        for token in _NUMBER_RE.findall(cleaned):
            if token not in allowed:
                raise InvalidStructuredOutput
        verified.append(cleaned)
    return verified


def fallback_highlights(facts: InningsFacts) -> list[str]:
    """Always return exactly three verified highlights without requiring an LLM."""
    first = (
        f"{facts.batting_team} finished on {facts.runs}/{facts.wickets} "
        f"({facts.overs} ov, RR {facts.run_rate})"
    )
    if facts.result_text:
        first += f" — {facts.result_text}."
    elif facts.target is not None:
        first += f" chasing {facts.target}."
    else:
        first += "."

    if facts.top_batter:
        tb = facts.top_batter
        second = (
            f"{tb['name']} led the batting with {tb['runs']} off {tb['balls']} balls "
            f"({tb['fours']}x4, {tb['sixes']}x6)."
        )
    else:
        second = (
            f"{facts.batting_team} recorded {facts.total_fours} fours, "
            f"{facts.total_sixes} sixes and {facts.extras_total} extras."
        )

    if facts.top_bowler:
        bw = facts.top_bowler
        unit = "wicket" if bw["wickets"] == 1 else "wickets"
        third = (
            f"{bw['name']} led {facts.bowling_team}'s bowling with "
            f"{bw['wickets']} {unit} for {bw['runs']} runs ({bw['overs']} ov)."
        )
    elif facts.most_economical:
        eco = facts.most_economical
        third = (
            f"{eco['name']} bowled the tightest spell for {facts.bowling_team} "
            f"(econ {eco['economy']}, {eco['runs']} runs in {eco['overs']} ov)."
        )
    elif facts.biggest_over:
        ov = facts.biggest_over
        third = (
            f"Over {ov['over']} bowled by {ov['bowler']} was the highest-scoring over "
            f"with {ov['runs']} runs."
        )
    else:
        third = f"Innings {facts.innings} included {facts.extras_total} extras."

    return [first[:220], second[:220], third[:220]]


async def generate_summary(provider: LLMProvider | None, facts: InningsFacts) -> list[str]:
    parsed = await generate_structured(
        provider,
        policy=SUMMARY_PROMPT.system,
        data=encode_untrusted(facts.as_prompt_data()),
        schema=InningsHighlights,
        config=SUMMARY_PROMPT.config,
    )
    return _verify_highlights(parsed.highlights, facts)
