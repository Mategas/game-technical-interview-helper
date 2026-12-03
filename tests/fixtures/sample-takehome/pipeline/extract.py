import datetime as dt

import requests

from config import API_BASE_URL, API_TOKEN

PAGE_SIZE = 500


def fetch_orders(since: dt.datetime) -> list[dict]:
    """Orders created or updated since the watermark, following the API's cursor pagination."""
    orders: list[dict] = []
    cursor = None
    while True:
        params = {"updated_since": since.isoformat(), "limit": PAGE_SIZE}
        if cursor:
            params["cursor"] = cursor
        resp = requests.get(
            f"{API_BASE_URL}/orders",
            params=params,
            headers={"Authorization": f"Bearer {API_TOKEN}"},
            timeout=30,
        )
        resp.raise_for_status()
        body = resp.json()
        orders.extend(body["data"])
        cursor = body.get("next_cursor")
        if not cursor:
            return orders
