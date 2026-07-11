import os
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlmodel import Session, select

from app.config import settings
from app.db import get_session
from app.deps import get_current_user
from app.models import Connection, ContactMethod, Person, PersonTag, Place, PlaceKind, Tag, User
from app.schemas import PersonIn, PersonOut, PersonUpdate

router = APIRouter(prefix="/people", tags=["people"])

_IMAGE_SIGNATURES = (
    b"\x89PNG\r\n\x1a\n",  # png
    b"\xff\xd8\xff",       # jpeg
    b"GIF87a",
    b"GIF89a",
)


def _looks_like_image(data: bytes) -> bool:
    # trust the bytes, not the filename: a .png full of executable is still rejected
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return True
    return any(data.startswith(sig) for sig in _IMAGE_SIGNATURES)


def _owned_person(session: Session, person_id: int, user: User) -> Person:
    person = session.get(Person, person_id)
    if person is None or person.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Person not found")
    return person


def _valid_tag_ids(session: Session, tag_ids: list[int], user: User) -> list[int]:
    if not tag_ids:
        return []
    rows = session.exec(
        select(Tag.id).where(Tag.owner_id == user.id, Tag.id.in_(tag_ids))
    ).all()
    return list(rows)


def _person_out(session: Session, person: Person) -> PersonOut:
    contacts = session.exec(
        select(ContactMethod).where(ContactMethod.person_id == person.id)
    ).all()
    places = session.exec(
        select(Place).where(Place.person_id == person.id).order_by(Place.ord, Place.id)
    ).all()
    tag_ids = session.exec(
        select(PersonTag.tag_id).where(PersonTag.person_id == person.id)
    ).all()
    return PersonOut(
        id=person.id,
        name=person.name,
        avatar_path=person.avatar_path,
        birthday=person.birthday,
        notes=person.notes,
        lat=person.lat,
        lng=person.lng,
        place_label=person.place_label,
        contacts=[
            {"id": c.id, "type": c.type, "value": c.value, "label": c.label} for c in contacts
        ],
        places=[
            {"id": p.id, "kind": p.kind, "lat": p.lat, "lng": p.lng, "label": p.label}
            for p in places
        ],
        tag_ids=list(tag_ids),
        created_at=person.created_at,
        updated_at=person.updated_at,
    )


def _set_contacts(session: Session, person_id: int, contacts) -> None:
    existing = session.exec(
        select(ContactMethod).where(ContactMethod.person_id == person_id)
    ).all()
    for c in existing:
        session.delete(c)
    for c in contacts:
        session.add(ContactMethod(person_id=person_id, type=c.type, value=c.value, label=c.label))


def _set_places(session: Session, person_id: int, places) -> None:
    existing = session.exec(select(Place).where(Place.person_id == person_id)).all()
    for p in existing:
        session.delete(p)
    seen_birth = False
    ordinal = 0
    for p in places:
        if p.kind == PlaceKind.birth:
            if seen_birth:  # at most one birthplace
                continue
            seen_birth = True
        session.add(Place(person_id=person_id, kind=p.kind, lat=p.lat, lng=p.lng, label=p.label, ord=ordinal))
        ordinal += 1


def _set_tags(session: Session, person_id: int, tag_ids: list[int]) -> None:
    existing = session.exec(
        select(PersonTag).where(PersonTag.person_id == person_id)
    ).all()
    for pt in existing:
        session.delete(pt)
    for tid in tag_ids:
        session.add(PersonTag(person_id=person_id, tag_id=tid))


@router.get("", response_model=list[PersonOut])
def list_people(user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    people = session.exec(select(Person).where(Person.owner_id == user.id)).all()
    return [_person_out(session, p) for p in people]


@router.post("", response_model=PersonOut, status_code=status.HTTP_201_CREATED)
def create_person(
    data: PersonIn,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    person = Person(
        owner_id=user.id,
        name=data.name,
        birthday=data.birthday,
        notes=data.notes,
        lat=data.lat,
        lng=data.lng,
        place_label=data.place_label,
    )
    session.add(person)
    session.commit()
    session.refresh(person)
    _set_contacts(session, person.id, data.contacts)
    _set_places(session, person.id, data.places)
    _set_tags(session, person.id, _valid_tag_ids(session, data.tag_ids, user))
    session.commit()
    return _person_out(session, person)


@router.get("/{person_id}", response_model=PersonOut)
def get_person(
    person_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return _person_out(session, _owned_person(session, person_id, user))


@router.patch("/{person_id}", response_model=PersonOut)
def update_person(
    person_id: int,
    data: PersonUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    person = _owned_person(session, person_id, user)
    payload = data.model_dump(exclude_unset=True)
    for field in ("name", "birthday", "notes", "lat", "lng", "place_label"):
        if field in payload:
            setattr(person, field, payload[field])
    # explicit null (contacts: null) is a no-op, not a crash; send [] to clear
    if payload.get("contacts") is not None:
        _set_contacts(session, person.id, data.contacts)
    if payload.get("places") is not None:
        _set_places(session, person.id, data.places)
    if payload.get("tag_ids") is not None:
        _set_tags(session, person.id, _valid_tag_ids(session, data.tag_ids, user))
    person.updated_at = datetime.now(timezone.utc)
    session.add(person)
    session.commit()
    session.refresh(person)
    return _person_out(session, person)


@router.delete("/{person_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_person(
    person_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    person = _owned_person(session, person_id, user)
    _set_contacts(session, person.id, [])
    _set_places(session, person.id, [])
    _set_tags(session, person.id, [])
    for conn in session.exec(
        select(Connection).where(
            (Connection.from_person_id == person.id) | (Connection.to_person_id == person.id)
        )
    ).all():
        session.delete(conn)
    session.delete(person)
    session.commit()


@router.post("/{person_id}/avatar", response_model=PersonOut)
def upload_avatar(
    person_id: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    person = _owned_person(session, person_id, user)
    ext = os.path.splitext(file.filename or "")[1].lower() or ".png"
    if ext not in {".png", ".jpg", ".jpeg", ".webp", ".gif"}:
        raise HTTPException(status_code=400, detail="Unsupported file type")
    # read at most the cap + 1 byte so an oversized upload is rejected, not buffered whole
    data = file.file.read(settings.max_avatar_bytes + 1)
    if len(data) > settings.max_avatar_bytes:
        raise HTTPException(status_code=413, detail="Avatar too large")
    if not _looks_like_image(data):
        raise HTTPException(status_code=400, detail="File is not a valid image")
    fname = f"{uuid.uuid4().hex}{ext}"
    os.makedirs(settings.upload_dir, exist_ok=True)
    dest = os.path.join(settings.upload_dir, fname)
    with open(dest, "wb") as out:
        out.write(data)
    person.avatar_path = f"/uploads/{fname}"
    session.add(person)
    session.commit()
    session.refresh(person)
    return _person_out(session, person)
