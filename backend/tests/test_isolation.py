def _mk(client, headers, token, name="Bob"):
    return client.post("/people",
                       json={"name": name, "lat": 1.0, "lng": 2.0},
                       headers=headers(token))


def test_other_user_cannot_see_my_people(client, user_token, other_token, auth_headers):
    _mk(client, auth_headers, user_token, "Mine")
    r = client.get("/people", headers=auth_headers(other_token))
    assert r.json() == []


def test_other_user_cannot_get_my_person(client, user_token, other_token, auth_headers):
    pid = _mk(client, auth_headers, user_token).json()["id"]
    assert client.get(f"/people/{pid}", headers=auth_headers(other_token)).status_code == 404


def test_other_user_cannot_update_my_person(client, user_token, other_token, auth_headers):
    pid = _mk(client, auth_headers, user_token).json()["id"]
    r = client.patch(f"/people/{pid}", json={"name": "Hacked"}, headers=auth_headers(other_token))
    assert r.status_code == 404


def test_other_user_cannot_delete_my_person(client, user_token, other_token, auth_headers):
    pid = _mk(client, auth_headers, user_token).json()["id"]
    assert client.delete(f"/people/{pid}", headers=auth_headers(other_token)).status_code == 404
