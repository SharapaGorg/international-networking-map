from app.security import create_access_token, decode_token, hash_password, verify_password


def test_password_roundtrip():
    h = hash_password("secret123")
    assert h != "secret123"
    assert verify_password("secret123", h) is True
    assert verify_password("wrong", h) is False


def test_verify_password_on_garbage_hash_is_false():
    # a malformed/garbage stored hash must return False, not raise
    assert verify_password("secret123", "not-a-real-hash") is False
    assert verify_password("secret123", "") is False


def test_token_roundtrip():
    token = create_access_token(42)
    assert decode_token(token) == 42
    assert decode_token("garbage") is None
