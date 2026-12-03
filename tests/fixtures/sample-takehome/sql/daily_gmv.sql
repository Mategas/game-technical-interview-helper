INSERT INTO daily_gmv (order_date, category, gmv_eur, net_revenue_eur, take_rate)
SELECT
  order_date,
  category,
  SUM(amount_eur) AS gmv_eur,
  SUM(CASE WHEN is_refund THEN 0 ELSE commission_eur END) AS net_revenue_eur,
  SUM(CASE WHEN is_refund THEN 0 ELSE commission_eur END) / NULLIF(SUM(amount_eur), 0) AS take_rate
FROM orders_clean
WHERE order_date = %(day)s
GROUP BY order_date, category;
