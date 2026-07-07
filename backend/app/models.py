from datetime import date, datetime, timezone
from enum import Enum

from sqlmodel import Field, SQLModel


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ContactType(str, Enum):
    phone = "phone"
    email = "email"
    telegram = "telegram"
    instagram = "instagram"
    other = "other"


class PlaceKind(str, Enum):
    birth = "birth"
    study = "study"


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True)
    password_hash: str
    name: str
    created_at: datetime = Field(default_factory=_utcnow)


class Person(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(index=True, foreign_key="user.id")
    name: str
    avatar_path: str | None = None
    birthday: date | None = None
    notes: str = ""
    lat: float
    lng: float
    place_label: str = ""
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)


class ContactMethod(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    person_id: int = Field(index=True, foreign_key="person.id")
    type: ContactType
    value: str
    label: str | None = None


class Place(SQLModel, table=True):
    """A point in a person's life besides where they live now: birthplace or a
    place they studied. The person's current residence stays on Person.lat/lng."""

    id: int | None = Field(default=None, primary_key=True)
    person_id: int = Field(index=True, foreign_key="person.id")
    kind: PlaceKind
    lat: float
    lng: float
    label: str = ""
    ord: int = 0


class Tag(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(index=True, foreign_key="user.id")
    name: str
    color: str = "#22d3ee"


class PersonTag(SQLModel, table=True):
    person_id: int = Field(foreign_key="person.id", primary_key=True)
    tag_id: int = Field(foreign_key="tag.id", primary_key=True)


class Connection(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(index=True, foreign_key="user.id")
    from_person_id: int = Field(foreign_key="person.id")
    to_person_id: int = Field(foreign_key="person.id")
    label: str | None = None
    created_at: datetime = Field(default_factory=_utcnow)
