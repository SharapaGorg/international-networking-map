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


def test_create_person_with_places(client, user_token, auth_headers):
    places = [
        {"kind": "birth", "lat": 55.75, "lng": 37.62, "label": "Москва"},
        {"kind": "study", "lat": 59.93, "lng": 30.33, "label": "СПб"},
        {"kind": "study", "lat": 51.5, "lng": -0.12, "label": "London"},
    ]
    r = _mk(client, auth_headers, user_token, places=places)
    assert r.status_code == 201
    out = r.json()["places"]
    assert len(out) == 3
    assert sorted(p["kind"] for p in out) == ["birth", "study", "study"]
    assert all(isinstance(p["id"], int) for p in out)


def test_places_default_empty(client, user_token, auth_headers):
    r = _mk(client, auth_headers, user_token)
    assert r.json()["places"] == []


def test_update_person_replaces_places(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token,
              places=[{"kind": "birth", "lat": 1, "lng": 2, "label": "X"}]).json()["id"]
    r = client.patch(f"/people/{pid}",
                     json={"places": [{"kind": "study", "lat": 3, "lng": 4, "label": "Y"}]},
                     headers=auth_headers(user_token))
    out = r.json()["places"]
    assert len(out) == 1
    assert out[0]["kind"] == "study"
    assert out[0]["label"] == "Y"


def test_only_one_birthplace_kept(client, user_token, auth_headers):
    r = _mk(client, auth_headers, user_token, places=[
        {"kind": "birth", "lat": 1, "lng": 1, "label": "first"},
        {"kind": "birth", "lat": 2, "lng": 2, "label": "second"},
    ])
    births = [p for p in r.json()["places"] if p["kind"] == "birth"]
    assert len(births) == 1
    assert births[0]["label"] == "first"


def test_delete_person_with_places(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token,
              places=[{"kind": "birth", "lat": 1, "lng": 2, "label": "X"}]).json()["id"]
    assert client.delete(f"/people/{pid}", headers=auth_headers(user_token)).status_code == 204


def test_patch_explicit_null_is_noop(client, user_token, auth_headers):
    # explicit null for list fields must not 500 — it's a no-op (send [] to clear)
    pid = _mk(client, auth_headers, user_token).json()["id"]
    r = client.patch(f"/people/{pid}",
                     json={"contacts": None, "places": None, "tag_ids": None},
                     headers=auth_headers(user_token))
    assert r.status_code == 200
    # the pre-existing contact from _mk survives, since null means "leave as-is"
    assert len(r.json()["contacts"]) == 1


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
