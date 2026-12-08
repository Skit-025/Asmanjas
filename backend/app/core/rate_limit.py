import math
import threading
import time
import uuid
from collections import defaultdict, deque

from app.core.config import settings
from app.core.errors import RateLimitExceeded


class SlidingWindowRateLimiter:
    """Thread-safe in-memory per-user sliding-window rate limiter."""

    def __init__(self, window_seconds: int = 60) -> None:
        self._window_seconds = window_seconds
        self._lock = threading.Lock()
        self._hits: dict[uuid.UUID, deque[float]] = defaultdict(deque)

    def check_and_record(
        self, user_id: uuid.UUID, max_requests: int | None = None
    ) -> None:
        limit = (
            max_requests
            if max_requests is not None
            else settings.ai_requests_per_minute
        )
        now = time.monotonic()
        cutoff = now - self._window_seconds

        with self._lock:
            timestamps = self._hits[user_id]
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

            if len(timestamps) >= limit:
                retry_after = math.ceil(timestamps[0] + self._window_seconds - now)
                raise RateLimitExceeded(
                    "AI rate limit exceeded. Please try again shortly.",
                    retry_after=max(1, retry_after),
                )

            timestamps.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


ai_rate_limiter = SlidingWindowRateLimiter(window_seconds=60)
