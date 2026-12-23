from typing import Protocol


class ProviderUnavailable(Exception):
    pass


class Blocked(Exception):
    pass


class Classifier(Protocol):
    async def complete(self, policy: str, data: str, schema: dict) -> str: ...
