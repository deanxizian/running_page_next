import logging
import os
import time

from geopy.geocoders import Nominatim

from .privacy import public_location_for

logger = logging.getLogger(__name__)


class LocationResolver:
    """Reuse lookups within a sync and space periodic Nominatim requests."""

    def __init__(self, reverse=None, sleep=time.sleep, clock=time.monotonic):
        self.reverse = (
            reverse
            or Nominatim(
                user_agent=os.getenv(
                    "NOMINATIM_USER_AGENT",
                    "running_page_next (github.com/deanxizian/running_page_next)",
                )
            ).reverse
        )
        self.sleep = sleep
        self.clock = clock
        self.last_request = None
        self.cache = {}
        self.remaining_requests = 8

    def resolve(self, activity, current_location=None, force_refresh=False):
        fallback = public_location_for(
            current_location or getattr(activity, "location_country", "") or ""
        )
        point = getattr(activity, "start_latlng", None)
        if not point or (not force_refresh and fallback not in ("", "China")):
            return fallback
        key = (round(point.lat, 3), round(point.lon, 3))
        if key in self.cache:
            return self.cache[key] or fallback

        for _ in range(2):
            if self.remaining_requests <= 0:
                return fallback
            if self.last_request is not None:
                delay = 15 - (self.clock() - self.last_request)
                if delay > 0:
                    self.sleep(delay)
            self.remaining_requests -= 1
            self.last_request = self.clock()
            try:
                result = self.reverse(key, language="zh-CN", timeout=10)
                self.cache[key] = public_location_for(str(result)) if result else ""
                return self.cache[key] or fallback
            except Exception as exc:
                logger.warning("Reverse geocode failed (%s)", type(exc).__name__)
        self.remaining_requests = 0
        return fallback
