import psycopg

from config import DB_DSN

UPSERT = """
INSERT INTO orders_clean (order_id, seller_id, category, order_date, amount_eur, commission_eur, is_refund, updated_at)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
ON CONFLICT (order_id) DO UPDATE SET
  amount_eur = EXCLUDED.amount_eur,
  commission_eur = EXCLUDED.commission_eur,
  is_refund = EXCLUDED.is_refund,
  updated_at = EXCLUDED.updated_at
WHERE orders_clean.updated_at < EXCLUDED.updated_at
"""


def load(df) -> set:
    with psycopg.connect(DB_DSN) as conn, conn.cursor() as cur:
        cur.executemany(UPSERT, df.itertuples(index=False))
        days = set(df["order_date"])
        for day in days:
            cur.execute("DELETE FROM daily_gmv WHERE order_date = %s", (day,))
            cur.execute(open("sql/daily_gmv.sql").read(), {"day": day})
    return days
