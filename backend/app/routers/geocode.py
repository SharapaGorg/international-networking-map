import httpx
from fastapi import APIRouter, Depends, Query

from app.config import settings
from app.deps import get_current_user
from app.models import User

router = APIRouter(prefix="/geocode", tags=["geocode"])

_geo_cache: dict[str, list[dict]] = {}


def _fetch_nominatim(q: str) -> list[dict]:
    resp = httpx.get(
        settings.nominatim_url,
        params={"q": q, "format": "json", "limit": 5},
        headers={"User-Agent": "network-map/0.1"},
        timeout=10.0,
    )
    resp.raise_for_status()
    out = []
    for item in resp.json():
        out.append(
            {
                "label": item["display_name"],
                "lat": float(item["lat"]),
                "lng": float(item["lon"]),
            }
        )
    return out


@router.get("", response_model=list[dict])
def geocode(q: str = Query(default=""), user: User = Depends(get_current_user)):
    key = q.strip().lower()
    if not key:
        return []
    if key in _geo_cache:
        return _geo_cache[key]
    results = _fetch_nominatim(q.strip())
    _geo_cache[key] = results
    return results
