from datetime import date, datetime

from pydantic import BaseModel, EmailStr

from app.models import ContactType, PlaceKind


class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    name: str


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: int
    email: EmailStr
    name: str


class ContactIn(BaseModel):
    type: ContactType
    value: str
    label: str | None = None


class ContactOut(BaseModel):
    id: int
    type: ContactType
    value: str
    label: str | None = None


class PlaceIn(BaseModel):
    kind: PlaceKind
    lat: float
    lng: float
    label: str = ""


class PlaceOut(BaseModel):
    id: int
    kind: PlaceKind
    lat: float
    lng: float
    label: str


class PersonIn(BaseModel):
    name: str
    birthday: date | None = None
    notes: str = ""
    lat: float
    lng: float
    place_label: str = ""
    contacts: list[ContactIn] = []
    places: list[PlaceIn] = []
    tag_ids: list[int] = []


class PersonUpdate(BaseModel):
    name: str | None = None
    birthday: date | None = None
    notes: str | None = None
    lat: float | None = None
    lng: float | None = None
    place_label: str | None = None
    contacts: list[ContactIn] | None = None
    places: list[PlaceIn] | None = None
    tag_ids: list[int] | None = None


class PersonOut(BaseModel):
    id: int
    name: str
    avatar_path: str | None
    birthday: date | None
    notes: str
    lat: float
    lng: float
    place_label: str
    contacts: list[ContactOut]
    places: list[PlaceOut]
    tag_ids: list[int]
    created_at: datetime
    updated_at: datetime


class TagIn(BaseModel):
    name: str
    color: str = "#22d3ee"


class TagUpdate(BaseModel):
    name: str | None = None
    color: str | None = None


class TagOut(BaseModel):
    id: int
    name: str
    color: str


class ConnectionIn(BaseModel):
    from_person_id: int
    to_person_id: int
    label: str | None = None


class ConnectionOut(BaseModel):
    id: int
    from_person_id: int
    to_person_id: int
    label: str | None
    created_at: datetime
