from pipeline.transform import clean_orders


def test_keeps_latest_version_of_each_order():
    raw = [
        {"order_id": "o1", "seller_id": "s1", "category": "books", "created_at": "2024-03-01T10:00:00Z",
         "updated_at": "2024-03-01T10:00:00Z", "amount": 10.0, "currency": "EUR", "commission_eur": 1.0, "status": "paid"},
        {"order_id": "o1", "seller_id": "s1", "category": "books", "created_at": "2024-03-01T10:00:00Z",
         "updated_at": "2024-03-02T10:00:00Z", "amount": 10.0, "currency": "EUR", "commission_eur": 1.0, "status": "refunded"},
    ]
    df = clean_orders(raw, {"EUR": 1.0})
    assert len(df) == 1
    assert bool(df.iloc[0]["is_refund"])
