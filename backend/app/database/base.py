from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

SCHEMA = "krikbuzz"


class Base(DeclarativeBase):
    metadata = MetaData(schema=SCHEMA)
