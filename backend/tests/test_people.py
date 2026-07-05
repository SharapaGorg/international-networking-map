def _mk(client, headers, token, **over):
    body = {"name": "Bob", "lat": 52.5, "lng": 13.4, "place_label": "Berlin, DE",
            "contacts": [{"type": "telegram", "value": "@bob"}]}
    body.update(over)
    return client.post("/people", json=body, headers=headers(token))


def test_create_and_get_person(client, user_token, auth_headers):
    r = _mk(client, auth_headers, user_token)
    assert r.status_code == 201
    pid = r.json()["id"]
    assert r.json()["contacts"][0]["value"] == "@bob"

    r = client.get(f"/people/{pid}", headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json()["name"] == "Bob"


def test_list_people(client, user_token, auth_headers):
    _mk(client, auth_headers, user_token, name="A")
    _mk(client, auth_headers, user_token, name="B")
    r = client.get("/people", headers=auth_headers(user_token))
    assert len(r.json()) == 2


def test_update_person_replaces_contacts(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token).json()["id"]
    r = client.patch(f"/people/{pid}",
                     json={"name": "Bobby", "contacts": [{"type": "phone", "value": "123"}]},
                     headers=auth_headers(user_token))
    assert r.json()["name"] == "Bobby"
    assert len(r.json()["contacts"]) == 1
    assert r.json()["contacts"][0]["type"] == "phone"


def test_delete_person(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token).json()["id"]
    assert client.delete(f"/people/{pid}", headers=auth_headers(user_token)).status_code == 204
    assert client.get(f"/people/{pid}", headers=auth_headers(user_token)).status_code == 404


def test_delete_person_removes_their_connections(client, user_token, auth_headers):
    a = _mk(client, auth_headers, user_token, name="A").json()["id"]
    b = _mk(client, auth_headers, user_token, name="B").json()["id"]
    r = client.post("/connections", json={"from_person_id": a, "to_person_id": b},
                     headers=auth_headers(user_token))
    assert r.status_code == 201

    assert client.delete(f"/people/{a}", headers=auth_headers(user_token)).status_code == 204

    r = client.get("/connections", headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json() == []
