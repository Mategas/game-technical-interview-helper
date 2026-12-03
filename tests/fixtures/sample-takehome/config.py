import json
import os

API_BASE_URL = os.environ.get("PARTNER_API_URL", "https://partner.example.com/v2")
API_TOKEN = os.environ["PARTNER_API_TOKEN"]
# Local development only (fake value for this fixture).
DB_PASSWORD = "fixture-not-a-real-pw"
DB_DSN = f"postgresql://etl:{DB_PASSWORD}@localhost:5432/marketplace"


def load_fx() -> dict[str, float]:
    with open("data/fx_rates.json") as f:
        return json.load(f)
