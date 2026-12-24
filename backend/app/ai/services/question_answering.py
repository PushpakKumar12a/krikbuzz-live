"""Grounded Ask the Match service with allowlisted tools and deterministic rendering."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.ai.prompts.base import encode_untrusted
from app.ai.prompts.match_qa import MATCH_QA_PROMPT
from app.ai.providers.base import LLMProvider
from app.ai.schemas import generate_structured
from app.ai.tools.match_stats import (
    MatchSnapshot,
    answer_most_economical,
    answer_over_summary,
    answer_player_boundaries,
    answer_player_stats,
    answer_run_rate,
    answer_runs_needed,
    answer_score_summary,
    answer_top_scorer,
    answer_top_wicket_taker,
    answer_wickets_fallen,
)

REFUSAL_MESSAGE = (
    "I can only answer questions using the verified statistics from this match "
    "(scores, run rates, wickets, overs, bowlers, and player stats)."
)

IntentName = Literal[
    "score_summary",
    "top_scorer",
    "wickets_fallen",
    "run_rate",
    "most_economical",
    "top_wicket_taker",
    "player_boundaries",
    "player_stats",
    "runs_needed",
    "over_summary",
    "unsupported",
]


class MatchQuestionIntent(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    intent: IntentName
    innings: Literal["any", "1", "2"]
    player_name: str = Field(max_length=80)
    over_number: int = Field(ge=0, le=100)


def execute_intent(snapshot: MatchSnapshot, classified: MatchQuestionIntent) -> str:
    """Dispatch only allowlisted statistical tools and return deterministically rendered text."""
    intent = classified.intent
    if intent == "score_summary":
        return answer_score_summary(snapshot, classified.innings)
    if intent == "top_scorer":
        return answer_top_scorer(snapshot, classified.innings)
    if intent == "wickets_fallen":
        return answer_wickets_fallen(snapshot, classified.innings)
    if intent == "run_rate":
        return answer_run_rate(snapshot, classified.innings)
    if intent == "most_economical":
        return answer_most_economical(snapshot, classified.innings)
    if intent == "top_wicket_taker":
        return answer_top_wicket_taker(snapshot, classified.innings)
    if intent == "player_boundaries":
        return answer_player_boundaries(snapshot, classified.player_name, classified.innings)
    if intent == "player_stats":
        return answer_player_stats(snapshot, classified.player_name, classified.innings)
    if intent == "runs_needed":
        return answer_runs_needed(snapshot)
    if intent == "over_summary":
        return answer_over_summary(snapshot, classified.innings, classified.over_number)
    return REFUSAL_MESSAGE


async def answer_question(
    provider: LLMProvider | None,
    snapshot: MatchSnapshot,
    question: str,
) -> str:
    payload = encode_untrusted(
        {
            "question": question,
            "teams": list(snapshot.team_names.values()),
            "players": list(snapshot.player_names.values()),
        }
    )
    classified = await generate_structured(
        provider,
        policy=MATCH_QA_PROMPT.system,
        data=payload,
        schema=MatchQuestionIntent,
        config=MATCH_QA_PROMPT.config,
    )
    return execute_intent(snapshot, classified)
