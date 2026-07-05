import app.routers.geocode as geo


def test_geocode_proxies_and_caches(client, user_token, auth_headers, monkeypatch):
    geo._geo_cache.clear()
    calls = {"n": 0}

    def fake_fetch(q):
        calls["n"] += 1
        return [{"label": "Berlin, Germany", "lat": 52.52, "lng": 13.4}]

    monkeypatch.setattr(geo, "_fetch_nominatim", fake_fetch)

    r = client.get("/geocode?q=Berlin", headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json()[0]["lat"] == 52.52

    # second call served from cache — fetch not called again
    r2 = client.get("/geocode?q=berlin", headers=auth_headers(user_token))
    assert r2.status_code == 200
    assert calls["n"] == 1


def test_geocode_blank_returns_empty(client, user_token, auth_headers):
    r = client.get("/geocode?q=", headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json() == []


def test_geocode_requires_auth(client):
    assert client.get("/geocode?q=Berlin").status_code == 401
