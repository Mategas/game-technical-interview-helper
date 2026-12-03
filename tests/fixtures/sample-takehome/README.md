# Marketplace orders pipeline (take-home)

**Task:** Build a daily batch pipeline that ingests marketplace orders from the partner API,
cleans them, and publishes a `daily_gmv` table with GMV, net revenue and take rate per seller
category. Orders can be updated after they are placed (refunds, cancellations).

## My solution

- `pipeline/extract.py` pulls orders updated since the last watermark (paginated API).
- `pipeline/transform.py` de-duplicates by `order_id`, keeping the latest `updated_at`, converts
  currencies to EUR and flags refunds.
- `pipeline/load.py` upserts into Postgres (`orders_clean`), then rebuilds `daily_gmv` for the
  affected days.
- `dags/orders_daily.py` runs it daily at 02:00 UTC with Airflow.

Trade-offs: a full rebuild of the affected days instead of incremental aggregates; FX rates
from a daily snapshot, not the rate at order time.
