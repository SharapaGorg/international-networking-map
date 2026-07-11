import io

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32  # valid PNG signature + filler


def _mk(client, headers, token):
    return client.post("/people", json={"name": "Bob", "lat": 1.0, "lng": 2.0},
                       headers=headers(token)).json()["id"]


def test_upload_avatar_sets_path(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token)
    files = {"file": ("a.png", io.BytesIO(PNG), "image/png")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json()["avatar_path"].startswith("/uploads/")
    assert r.json()["avatar_path"].endswith(".png")


def test_reject_bad_extension(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token)
    files = {"file": ("a.exe", io.BytesIO(b"x"), "application/octet-stream")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(user_token))
    assert r.status_code == 400


def test_reject_non_image_bytes(client, user_token, auth_headers):
    # a .png extension but the bytes aren't an image → rejected on content, not name
    pid = _mk(client, auth_headers, user_token)
    files = {"file": ("a.png", io.BytesIO(b"MZ\x90not an image"), "image/png")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(user_token))
    assert r.status_code == 400


def test_reject_oversized_avatar(client, user_token, auth_headers):
    from app.config import settings
    pid = _mk(client, auth_headers, user_token)
    big = PNG + b"\x00" * (settings.max_avatar_bytes + 1)
    files = {"file": ("a.png", io.BytesIO(big), "image/png")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(user_token))
    assert r.status_code == 413


def test_other_user_cannot_upload(client, user_token, other_token, auth_headers):
    pid = _mk(client, auth_headers, user_token)
    files = {"file": ("a.png", io.BytesIO(PNG), "image/png")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(other_token))
    assert r.status_code == 404
