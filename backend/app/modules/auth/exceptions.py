class AuthError(Exception):
    """An authentication failure with a safe, client-facing message."""

    def __init__(self, status: int, detail: str, retry_after: int | None = None):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        self.retry_after = retry_after


class AuthUnavailable(AuthError):
    def __init__(self) -> None:
        super().__init__(503, "Authentication temporarily unavailable")
