import pendulum
from airflow.decorators import dag, task


@dag(schedule="0 2 * * *", start_date=pendulum.datetime(2024, 1, 1, tz="UTC"), catchup=False, max_active_runs=1)
def orders_daily():
    @task(retries=3, retry_delay=pendulum.duration(minutes=5))
    def run(data_interval_start=None):
        from pipeline.extract import fetch_orders
        from pipeline.load import load
        from pipeline.transform import clean_orders
        from config import load_fx

        raw = fetch_orders(since=data_interval_start)
        load(clean_orders(raw, load_fx()))

    run()


orders_daily()
