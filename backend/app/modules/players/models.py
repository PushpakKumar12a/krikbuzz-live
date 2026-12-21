from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base
from app.modules.teams.models import Team


class Player(Base):
    __tablename__ = "players"
    __table_args__ = (
        UniqueConstraint("team_code", "batting_order", name="team_batting_order"),
        CheckConstraint("batting_order BETWEEN 1 AND 11", name="valid_batting_order"),
        CheckConstraint("btrim(name) <> ''", name="player_name_present"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    team_code: Mapped[str] = mapped_column(ForeignKey(Team.code))
    name: Mapped[str] = mapped_column(String(80))
    batting_order: Mapped[int]
