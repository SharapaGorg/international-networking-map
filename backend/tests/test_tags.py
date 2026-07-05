def test_tag_crud(client, user_token, auth_headers):
    r = client.post("/tags", json={"name": "family", "color": "#ff00ff"}, headers=auth_headers(user_token))
    assert r.status_code == 201
    tid = r.json()["id"]

    assert len(client.get("/tags", headers=auth_headers(user_token)).json()) == 1

    r = client.patch(f"/tags/{tid}", json={"name": "kin"}, headers=auth_headers(user_token))
    assert r.json()["name"] == "kin"

    assert client.delete(f"/tags/{tid}", headers=auth_headers(user_token)).status_code == 204
    assert len(client.get("/tags", headers=auth_headers(user_token)).json()) == 0


def test_tag_isolation(client, user_token, other_token, auth_headers):
    tid = client.post("/tags", json={"name": "mine"}, headers=auth_headers(user_token)).json()["id"]
    assert client.get("/tags", headers=auth_headers(other_token)).json() == []
    assert client.patch(f"/tags/{tid}", json={"name": "x"}, headers=auth_headers(other_token)).status_code == 404
