import pandas as pd


def clean_orders(raw: list[dict], fx: dict[str, float]) -> pd.DataFrame:
    df = pd.DataFrame(raw)
    # Orders are updated after placement: keep only the latest version of each order.
    df = df.sort_values("updated_at").drop_duplicates("order_id", keep="last")
    df["amount_eur"] = df["amount"] * df["currency"].map(fx)
    df["is_refund"] = df["status"].isin(["refunded", "partially_refunded"])
    df["order_date"] = pd.to_datetime(df["created_at"]).dt.date
    return df[
        ["order_id", "seller_id", "category", "order_date", "amount_eur", "commission_eur", "is_refund", "updated_at"]
    ]
