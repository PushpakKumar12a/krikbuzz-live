"""Grounded one-line commentary generation with deterministic fallback."""

import re
from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field

from app.ai.exceptions import InvalidStructuredOutput
from app.ai.prompts.base import encode_untrusted
from app.ai.prompts.commentary import COMMENTARY_PROMPT
from app.ai.providers.base import LLMProvider
from app.ai.schemas import generate_structured

_NUMBER_RE = re.compile(r"\d+(?:\.\d+)?")
_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True, slots=True)
class BallFacts:
    match_id: str
    seq: int
    cycle: int
    innings: int
    over: int
    batting_team: str
    striker: str
    bowler: str
    dismissed: str | None
    bat_runs: int
    total_runs: int
    wides: int
    no_balls: int
    byes: int
    leg_byes: int
    wicket: str | None
    legal: bool
    free_hit: bool
    over_complete: bool
    over_runs: int
    score_runs: int
    score_wickets: int
    overs: str
    legal_balls: int
    target: int | None
    innings_complete: bool
    result: dict | None

    def as_prompt_data(self) -> dict:
        data = {
            "innings": self.innings,
            "over": self.over,
            "overs": self.overs,
            "batting_team": self.batting_team,
            "striker": self.striker,
            "bowler": self.bowler,
            "bat_runs": self.bat_runs,
            "total_runs": self.total_runs,
            "extras": {
                "wides": self.wides,
                "no_balls": self.no_balls,
                "byes": self.byes,
                "leg_byes": self.leg_byes,
            },
            "legal": self.legal,
            "free_hit": self.free_hit,
            "over_complete": self.over_complete,
            "over_runs": self.over_runs,
            "score": f"{self.score_runs}/{self.score_wickets}",
            "innings_complete": self.innings_complete,
        }
        if self.wicket:
            data["wicket"] = self.wicket.replace("_", " ")
        if self.dismissed:
            data["dismissed"] = self.dismissed
        if self.target is not None:
            data["target"] = self.target
        if self.result:
            data["result"] = self.result
        return data


class CommentaryLine(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    line: str = Field(min_length=1, max_length=240)


def _allowed_numbers(facts: BallFacts) -> set[str]:
    values: set[str] = {
        str(facts.innings),
        str(facts.over),
        str(facts.bat_runs),
        str(facts.total_runs),
        str(facts.wides),
        str(facts.no_balls),
        str(facts.byes),
        str(facts.leg_byes),
        str(facts.over_runs),
        str(facts.score_runs),
        str(facts.score_wickets),
        str(facts.legal_balls),
        facts.overs,
    }
    values.update(facts.overs.split("."))
    if facts.target is not None:
        values.add(str(facts.target))
        if facts.score_runs < facts.target:
            values.add(str(facts.target - facts.score_runs))
    if facts.result:
        for key in ("by_runs", "by_wickets"):
            val = facts.result.get(key)
            if isinstance(val, int) and val > 0:
                values.add(str(val))
    return values


def _verify_line(raw: str, facts: BallFacts) -> str:
    if _CONTROL_RE.search(raw):
        raise InvalidStructuredOutput
    line = " ".join(raw.split())
    if not line or len(line) > 240:
        raise InvalidStructuredOutput
    allowed = _allowed_numbers(facts)
    for token in _NUMBER_RE.findall(line):
        if token not in allowed:
            raise InvalidStructuredOutput
    return line


def fallback_commentary(facts: BallFacts) -> str:
    """Deterministic one-line commentary using only verified delivery fields."""
    score = f"{facts.batting_team} {facts.score_runs}/{facts.score_wickets} ({facts.overs} ov)"
    if facts.wicket:
        kind = facts.wicket.replace("_", " ")
        out = facts.dismissed or facts.striker
        action = f"WICKET! {out} out ({kind}) off {facts.bowler}."
    elif facts.wides:
        action = f"Wide from {facts.bowler}, {facts.total_runs} added."
    elif facts.no_balls:
        extra = f", {facts.bat_runs} off the bat" if facts.bat_runs else ""
        action = f"No-ball from {facts.bowler}{extra} ({facts.total_runs} total)."
    elif facts.byes:
        unit = "bye" if facts.byes == 1 else "byes"
        action = f"{facts.byes} {unit} off {facts.bowler}."
    elif facts.leg_byes:
        unit = "leg bye" if facts.leg_byes == 1 else "leg byes"
        action = f"{facts.leg_byes} {unit} off {facts.bowler}."
    elif facts.bat_runs == 6:
        action = f"SIX! {facts.striker} hits {facts.bowler} for 6."
    elif facts.bat_runs == 4:
        action = f"FOUR! {facts.striker} strikes {facts.bowler} for 4."
    elif facts.bat_runs == 0:
        action = f"Dot ball from {facts.bowler} to {facts.striker}."
    else:
        unit = "run" if facts.bat_runs == 1 else "runs"
        action = f"{facts.striker} takes {facts.bat_runs} {unit} off {facts.bowler}."

    suffix = ""
    if facts.result is not None:
        winner = facts.result.get("winner")
        by_runs = facts.result.get("by_runs") or 0
        by_wickets = facts.result.get("by_wickets") or 0
        if not winner:
            suffix = " Match tied."
        elif by_runs > 0:
            unit = "run" if by_runs == 1 else "runs"
            suffix = f" {winner} win by {by_runs} {unit}."
        elif by_wickets > 0:
            unit = "wicket" if by_wickets == 1 else "wickets"
            suffix = f" {winner} win by {by_wickets} {unit}."
        else:
            suffix = f" {winner} win."
    elif facts.innings_complete:
        suffix = " End of the innings."
    elif facts.over_complete:
        suffix = f" End of over {facts.over} ({facts.over_runs} runs)."

    return f"{action} {score}.{suffix}"[:280]


async def generate_commentary(provider: LLMProvider | None, facts: BallFacts) -> str:
    parsed = await generate_structured(
        provider,
        policy=COMMENTARY_PROMPT.system,
        data=encode_untrusted(facts.as_prompt_data()),
        schema=CommentaryLine,
        config=COMMENTARY_PROMPT.config,
    )
    return _verify_line(parsed.line, facts)
