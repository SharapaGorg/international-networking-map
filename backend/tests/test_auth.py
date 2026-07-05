def test_register_login_me(client, auth_headers):
    r = client.post("/auth/register", json={"email": "x@y.z", "password": "pw12345678", "name": "X"})
    assert r.status_code == 201
    assert r.json()["email"] == "x@y.z"

    r = client.post("/auth/login", json={"email": "x@y.z", "password": "pw12345678"})
    assert r.status_code == 200
    token = r.json()["access_token"]

    r = client.get("/auth/me", headers=auth_headers(token))
    assert r.status_code == 200
    assert r.json()["name"] == "X"


def test_duplicate_email_rejected(client):
    client.post("/auth/register", json={"email": "d@d.d", "password": "pw12345678", "name": "D"})
    r = client.post("/auth/register", json={"email": "d@d.d", "password": "pw12345678", "name": "D2"})
    assert r.status_code == 400


def test_bad_login(client):
    client.post("/auth/register", json={"email": "b@b.b", "password": "pw12345678", "name": "B"})
    r = client.post("/auth/login", json={"email": "b@b.b", "password": "wrong"})
    assert r.status_code == 401


def test_me_requires_auth(client):
    assert client.get("/auth/me").status_code == 401
