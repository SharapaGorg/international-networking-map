def _person(client, headers, token, name):
    return client.post("/people", json={"name": name, "lat": 1.0, "lng": 2.0},
                       headers=headers(token)).json()["id"]


def test_connection_crud(client, user_token, auth_headers):
    a = _person(client, auth_headers, user_token, "A")
    b = _person(client, auth_headers, user_token, "B")
    r = client.post("/connections", json={"from_person_id": a, "to_person_id": b, "label": "конфа"},
                    headers=auth_headers(user_token))
    assert r.status_code == 201
    cid = r.json()["id"]
    assert len(client.get("/connections", headers=auth_headers(user_token)).json()) == 1
    assert client.delete(f"/connections/{cid}", headers=auth_headers(user_token)).status_code == 204


def test_cannot_self_connect(client, user_token, auth_headers):
    a = _person(client, auth_headers, user_token, "A")
    r = client.post("/connections", json={"from_person_id": a, "to_person_id": a},
                    headers=auth_headers(user_token))
    assert r.status_code == 400


def test_cannot_connect_foreign_person(client, user_token, other_token, auth_headers):
    a = _person(client, auth_headers, user_token, "A")
    foreign = _person(client, auth_headers, other_token, "F")
    r = client.post("/connections", json={"from_person_id": a, "to_person_id": foreign},
                    headers=auth_headers(user_token))
    assert r.status_code == 404
