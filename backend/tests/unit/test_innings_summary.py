import asyncio
import json
import os
from unittest.mock import AsyncMock

import pytest

from app.ai.exceptions import InvalidStructuredOutput, ProviderUnavailable
from app.ai.factory import create_provider
from app.ai.services.innings_summary import (
    extract_innings_facts,
    fallback_highlights,
    generate_summary,
)
from app.ai.tools.match_stats import DeliveryRecord, build_snapshot
from app.core.config import Settings
from app.modules.scoring.domain import Team


def _completed_snapshot():
    home = Team("MBR", tuple(range(1, 12)))
    away = Team("BLZ", tuple(range(12, 23)))
    names = {
        1: "Kabir Rao",
        2: "Amar Nair",
        **{i: f"Home {i}" for i in range(3, 12)},
        12: "Ishan Varma",
        **{i: f"Away {i}" for i in range(13, 23)},
    }
    records = [
        DeliveryRecord(1, 1, "MBR", 12, 4, 0, 0, 0, 0, None, None),
        DeliveryRecord(1, 1, "MBR", 12, 6, 0, 0, 0, 0, None, None),
        DeliveryRecord(1, 1, "MBR", 12, 0, 0, 0, 0, 0, "bowled", 1),
        DeliveryRecord(1, 1, "MBR", 12, 1, 0, 0, 0, 0, None, None),
        DeliveryRecord(1, 1, "MBR", 12, 0, 0, 0, 0, 0, None, None),
        DeliveryRecord(1, 1, "MBR", 12, 0, 0, 0, 0, 0, None, None),
    ]
    return build_snapshot(
        cycle=1,
        home=home,
        away=away,
        overs_limit=1,
        team_names={"MBR": "Mumbai Breakers", "BLZ": "Bengaluru Blaze"},
        player_names=names,
        records=records,
    )


def test_fallback_highlights_always_returns_three_grounded_lines():
    facts = extract_innings_facts(_completed_snapshot(), 1)
    assert facts is not None
    lines = fallback_highlights(facts)
    assert len(lines) == 3
    assert "Mumbai Breakers" in lines[0] and "11/1" in lines[0]
    assert "Kabir Rao" in lines[1] and "10" in lines[1]
    assert "Ishan Varma" in lines[2] and "1 wicket" in lines[2]


def test_generate_summary_enforces_three_lines_and_numeric_grounding():
    facts = extract_innings_facts(_completed_snapshot(), 1)
    assert facts is not None

    async def check():
        provider = AsyncMock()
        valid = [
            "Mumbai Breakers posted 11/1 in 1.0 overs (RR 11.00).",
            "Kabir Rao top-scored with 10 runs off 3 balls.",
            "Ishan Varma took 1 wicket for 11 runs.",
        ]
        provider.complete.return_value = json.dumps({"highlights": valid})
        assert await generate_summary(provider, facts) == valid

        # Wrong count (2 instead of 3) must fail.
        provider.complete.return_value = json.dumps({"highlights": valid[:2]})
        with pytest.raises(InvalidStructuredOutput):
            await generate_summary(provider, facts)

        # Fabricated stat number must fail.
        bad = [valid[0], "A 50-run partnership powered the innings.", valid[2]]
        provider.complete.return_value = json.dumps({"highlights": bad})
        with pytest.raises(InvalidStructuredOutput):
            await generate_summary(provider, facts)

        with pytest.raises(ProviderUnavailable):
            await generate_summary(None, facts)

    asyncio.run(check())


@pytest.mark.skipif(os.getenv("LIVE_GROQ_TEST") != "1", reason="Explicit Groq smoke test only")
def test_live_groq_innings_summary():
    facts = extract_innings_facts(_completed_snapshot(), 1)
    assert facts is not None

    async def check():
        provider = create_provider(Settings())
        assert provider is not None, "Configure GROQ_API_KEY"
        try:
            highlights = await generate_summary(provider, facts)
            assert len(highlights) == 3
            assert all(line and "\n" not in line and len(line) <= 220 for line in highlights)
        finally:
            await provider.aclose()

    asyncio.run(check())
