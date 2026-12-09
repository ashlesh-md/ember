from app.chat.rate_limit import TokenBucket


def test_bucket_burst_then_refill():
    now = [0.0]
    bucket = TokenBucket(capacity=2, refill_per_s=1.0, clock=lambda: now[0])
    assert bucket.try_take() and bucket.try_take()
    assert not bucket.try_take()
    now[0] = 1.0
    assert bucket.try_take()
    assert not bucket.try_take()
