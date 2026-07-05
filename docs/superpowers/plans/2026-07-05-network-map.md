# Network Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a personal multi-user "network map" web app — a fullscreen dark world map where a user pins acquaintances (with contacts, birthday, notes, tags) and draws "who-introduced-whom" connections between them.

**Architecture:** Three docker-compose containers — FastAPI backend (SQLModel + JWT auth, REST API, avatar static files, Nominatim geocoding proxy), Nuxt 3 frontend (Leaflet dark map + Pinia), and Postgres. All user data is strictly isolated by `owner_id`. SQLModel keeps the DB layer portable so tests run against SQLite while production runs Postgres.

**Tech Stack:** Backend — Python 3.12, FastAPI, SQLModel, pydantic-settings, argon2-cffi, PyJWT, httpx, pytest. Frontend — Nuxt 3, Vue 3, TypeScript, Pinia, Leaflet, Vitest. Infra — Postgres 16, docker-compose.

## Global Constraints

- Backend Python version: **3.12**.
- Password hashing: **argon2** only (via `argon2-cffi`). Never store plaintext.
- Auth: **JWT** bearer tokens. Every endpoint except `POST /auth/register` and `POST /auth/login` requires a valid token.
- **Owner isolation:** every query for Person / Tag / Connection MUST filter by `owner_id == current_user.id`. A user must never read or mutate another user's data — cross-owner access returns 404, never 403 (don't leak existence).
- DB access via **SQLModel** only — no raw SQL, no direct SQLAlchemy engine bypass. This keeps Postgres↔SQLite swappable.
- Geocoding: client NEVER calls Nominatim directly. Only `GET /geocode` on the backend does, respecting rate limits and caching.
- Map tiles: free, keyless dark OSM layer (CartoDB `dark_matter`). No API keys anywhere.
- Design language: restrained cyberpunk — near-black cold-tinted base, sparse cyan+magenta neon only on interactive/active elements, glassmorphism panels. No visual noise.
- All backend tests run against **SQLite** (in-memory or temp file) via a FastAPI dependency override — never touch a real Postgres in tests.
- Money/secrets: `SECRET_KEY`, DB URL, etc. come from env / pydantic-settings — never hardcoded.

---

## File Structure

```
network-map/
├── docker-compose.yml
├── backend/
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py               # FastAPI app, router registration, static mount, CORS
│   │   ├── config.py             # pydantic-settings Settings
│   │   ├── db.py                 # engine, get_session, init_db
│   │   ├── models.py             # SQLModel tables: User, Person, ContactMethod, Tag, PersonTag, Connection
│   │   ├── schemas.py            # pydantic request/response DTOs
│   │   ├── security.py           # argon2 hash/verify, JWT encode/decode
│   │   ├── deps.py               # get_current_user, get_session
│   │   └── routers/
│   │       ├── __init__.py
│   │       ├── auth.py           # /auth/register, /login, /me
│   │       ├── people.py         # /people CRUD + /people/{id}/avatar
│   │       ├── tags.py           # /tags CRUD
│   │       ├── connections.py    # /connections CRUD
│   │       └── geocode.py        # /geocode proxy
│   └── tests/
│       ├── conftest.py           # SQLite test app + client + auth fixtures
│       ├── test_auth.py
│       ├── test_people.py
│       ├── test_isolation.py
│       ├── test_tags.py
│       ├── test_connections.py
│       └── test_geocode.py
└── frontend/
    ├── Dockerfile
    ├── package.json
    ├── nuxt.config.ts
    ├── tsconfig.json
    ├── vitest.config.ts
    ├── app.vue
    ├── assets/css/main.css        # design tokens, glassmorphism, grid bg
    ├── plugins/leaflet.client.ts   # Leaflet CSS/icon fix (client-only)
    ├── lib/api.ts                  # typed fetch wrapper (injects JWT)
    ├── types/index.ts              # Person, Tag, Connection, ContactMethod TS types
    ├── stores/
    │   ├── auth.ts                 # login/register/token/me
    │   ├── people.ts               # people list, CRUD, filters
    │   ├── tags.ts
    │   └── connections.ts
    ├── stores/__tests__/
    │   ├── people.spec.ts          # filter + upcoming-birthday logic
    │   └── auth.spec.ts
    ├── composables/
    │   └── useUpcomingBirthdays.ts # sort people by nearest birthday
    ├── middleware/auth.ts          # redirect to /login if no token
    ├── pages/
    │   ├── login.vue
    │   ├── register.vue
    │   └── index.vue               # the map screen
    └── components/
        ├── MapCanvas.vue           # Leaflet map, pins, connection lines
        ├── PersonPanel.vue         # right panel: full person card
        ├── PersonForm.vue          # create/edit form
        ├── LeftPanel.vue           # search, tag filter, people list, birthdays
        └── UpcomingBirthdays.vue
```

---

### Task 1: Backend scaffold + config + health endpoint

**Files:**
- Create: `backend/pyproject.toml`, `backend/app/__init__.py`, `backend/app/config.py`, `backend/app/main.py`, `backend/app/routers/__init__.py`
- Create: `backend/tests/__init__.py`, `backend/tests/conftest.py`, `backend/tests/test_health.py`

**Interfaces:**
- Produces: `app.config.Settings` (fields: `secret_key: str`, `database_url: str = "sqlite:///./network_map.db"`, `access_token_expire_minutes: int = 10080`, `nominatim_url: str = "https://nominatim.openstreetmap.org/search"`, `upload_dir: str = "uploads"`, `cors_origins: list[str] = ["http://localhost:3000"]`); `app.config.settings` singleton. `app.main.app` (FastAPI instance) with `GET /health` → `{"status": "ok"}`.

- [ ] **Step 1: Create `backend/pyproject.toml`**

```toml
[project]
name = "network-map-backend"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
    "fastapi>=0.110",
    "uvicorn[standard]>=0.29",
    "sqlmodel>=0.0.16",
    "pydantic-settings>=2.2",
    "argon2-cffi>=23.1",
    "pyjwt>=2.8",
    "httpx>=0.27",
    "python-multipart>=0.0.9",
]

[project.optional-dependencies]
dev = ["pytest>=8.0", "psycopg2-binary>=2.9"]

[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]
```

- [ ] **Step 2: Create `backend/app/__init__.py` and `backend/app/routers/__init__.py`** (both empty files) and `backend/tests/__init__.py` (empty).

- [ ] **Step 3: Create `backend/app/config.py`**

```python
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    secret_key: str = "dev-insecure-change-me"
    database_url: str = "sqlite:///./network_map.db"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days
    nominatim_url: str = "https://nominatim.openstreetmap.org/search"
    upload_dir: str = "uploads"
    cors_origins: list[str] = ["http://localhost:3000"]


settings = Settings()
```

- [ ] **Step 4: Write the failing health test — `backend/tests/test_health.py`**

```python
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}
```

- [ ] **Step 5: Run test to verify it fails**

Run: `cd backend && python -m pytest tests/test_health.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'app.main'`.

- [ ] **Step 6: Create `backend/app/main.py`**

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings

app = FastAPI(title="Network Map API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok"}
```

- [ ] **Step 7: Create minimal `backend/tests/conftest.py`** (expanded in Task 3)

```python
import pytest
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd backend && python -m pytest tests/test_health.py -v`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add backend/pyproject.toml backend/app backend/tests
git commit -m "feat(backend): scaffold FastAPI app with health endpoint and settings"
```

---

### Task 2: Data models (SQLModel) + engine/session

**Files:**
- Create: `backend/app/db.py`, `backend/app/models.py`
- Test: `backend/tests/test_models.py`

**Interfaces:**
- Consumes: `app.config.settings`.
- Produces:
  - `app.db.engine`, `app.db.get_session()` (generator yielding `Session`), `app.db.init_db()` (creates all tables).
  - `app.models`: `User(id, email, password_hash, name, created_at)`; `Person(id, owner_id, name, avatar_path, birthday, notes, lat, lng, place_label, created_at, updated_at)`; `ContactMethod(id, person_id, type, value, label)`; `Tag(id, owner_id, name, color)`; `PersonTag(person_id, tag_id)` (composite PK link table); `Connection(id, owner_id, from_person_id, to_person_id, label, created_at)`. `ContactType` str-enum: `phone, email, telegram, instagram, other`.

- [ ] **Step 1: Create `backend/app/db.py`**

```python
from collections.abc import Generator

from sqlmodel import Session, SQLModel, create_engine

from app.config import settings

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, echo=False, connect_args=connect_args)


def init_db() -> None:
    SQLModel.metadata.create_all(engine)


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session
```

- [ ] **Step 2: Create `backend/app/models.py`**

```python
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
```

- [ ] **Step 3: Write the failing test — `backend/tests/test_models.py`**

```python
from sqlmodel import Session, SQLModel, create_engine, select

from app.models import ContactType, Person, User


def test_can_create_user_and_person():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        u = User(email="a@b.c", password_hash="x", name="Me")
        s.add(u)
        s.commit()
        s.refresh(u)
        p = Person(owner_id=u.id, name="Bob", lat=52.5, lng=13.4, place_label="Berlin, DE")
        s.add(p)
        s.commit()
        rows = s.exec(select(Person).where(Person.owner_id == u.id)).all()
        assert len(rows) == 1
        assert rows[0].name == "Bob"
        assert ContactType.telegram.value == "telegram"
```

- [ ] **Step 4: Run test to verify it passes** (models already written)

Run: `cd backend && python -m pytest tests/test_models.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/db.py backend/app/models.py backend/tests/test_models.py
git commit -m "feat(backend): add SQLModel data models and DB engine/session"
```

---

### Task 3: Security (argon2 + JWT) + auth deps + test fixtures

**Files:**
- Create: `backend/app/security.py`, `backend/app/deps.py`
- Modify: `backend/tests/conftest.py` (full test harness)

**Interfaces:**
- Consumes: `app.config.settings`, `app.models.User`, `app.db.get_session`.
- Produces:
  - `app.security.hash_password(pw: str) -> str`, `verify_password(pw: str, hashed: str) -> bool`, `create_access_token(user_id: int) -> str`, `decode_token(token: str) -> int | None` (returns user id or None).
  - `app.deps.get_current_user(...) -> User` (FastAPI dependency; 401 if missing/invalid).
  - conftest fixtures: `session` (SQLite), `client` (TestClient with `get_session` overridden), `auth_headers(client)` factory, `user_token` / `other_token` pair for isolation tests.

- [ ] **Step 1: Create `backend/app/security.py`**

```python
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from app.config import settings

_ph = PasswordHasher()
_ALGO = "HS256"


def hash_password(pw: str) -> str:
    return _ph.hash(pw)


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, pw)
    except VerifyMismatchError:
        return False


def create_access_token(user_id: int) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {"sub": str(user_id), "exp": expire}
    return jwt.encode(payload, settings.secret_key, algorithm=_ALGO)


def decode_token(token: str) -> int | None:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[_ALGO])
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
```

- [ ] **Step 2: Create `backend/app/deps.py`**

```python
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel import Session

from app.db import get_session
from app.models import User
from app.security import decode_token

_bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    session: Session = Depends(get_session),
) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if creds is None:
        raise unauthorized
    user_id = decode_token(creds.credentials)
    if user_id is None:
        raise unauthorized
    user = session.get(User, user_id)
    if user is None:
        raise unauthorized
    return user
```

- [ ] **Step 3: Replace `backend/tests/conftest.py` with the full harness**

```python
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from app.db import get_session
from app.main import app


@pytest.fixture
def session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


@pytest.fixture
def client(session):
    def _override():
        yield session

    app.dependency_overrides[get_session] = _override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _register_and_login(client, email, name="User", password="pw12345678"):
    client.post("/auth/register", json={"email": email, "password": password, "name": name})
    resp = client.post("/auth/login", json={"email": email, "password": password})
    return resp.json()["access_token"]


@pytest.fixture
def user_token(client):
    return _register_and_login(client, "me@example.com", "Me")


@pytest.fixture
def other_token(client):
    return _register_and_login(client, "other@example.com", "Other")


@pytest.fixture
def auth_headers():
    def _make(token):
        return {"Authorization": f"Bearer {token}"}

    return _make
```

- [ ] **Step 4: Write the failing security unit test — `backend/tests/test_security.py`**

```python
from app.security import create_access_token, decode_token, hash_password, verify_password


def test_password_roundtrip():
    h = hash_password("secret123")
    assert h != "secret123"
    assert verify_password("secret123", h) is True
    assert verify_password("wrong", h) is False


def test_token_roundtrip():
    token = create_access_token(42)
    assert decode_token(token) == 42
    assert decode_token("garbage") is None
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && python -m pytest tests/test_security.py -v`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/app/security.py backend/app/deps.py backend/tests/conftest.py backend/tests/test_security.py
git commit -m "feat(backend): add argon2 hashing, JWT, auth dependency, test harness"
```

---

### Task 4: Auth router (register / login / me)

**Files:**
- Create: `backend/app/schemas.py`, `backend/app/routers/auth.py`
- Modify: `backend/app/main.py` (register router + `init_db()` on startup)
- Test: `backend/tests/test_auth.py`

**Interfaces:**
- Consumes: `app.security.*`, `app.deps.get_current_user`, `app.db.get_session`, `app.models.User`.
- Produces:
  - `app.schemas`: `RegisterIn(email, password, name)`, `LoginIn(email, password)`, `TokenOut(access_token, token_type="bearer")`, `UserOut(id, email, name)`.
  - Router at prefix `/auth`: `POST /register` → `UserOut` (400 if email taken), `POST /login` → `TokenOut` (401 on bad creds), `GET /me` → `UserOut`.
  - `app.main` calls `init_db()` in a startup handler and includes all routers.

- [ ] **Step 1: Create `backend/app/schemas.py`** (auth DTOs; extended in later tasks)

```python
from pydantic import BaseModel, EmailStr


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
```

Note: `EmailStr` needs `email-validator`. Add `"email-validator>=2.1"` to `pyproject.toml` dependencies, then reinstall.

- [ ] **Step 2: Create `backend/app/routers/auth.py`**

```python
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.deps import get_current_user
from app.models import User
from app.schemas import LoginIn, RegisterIn, TokenOut, UserOut
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(data: RegisterIn, session: Session = Depends(get_session)):
    existing = session.exec(select(User).where(User.email == data.email)).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(email=data.email, password_hash=hash_password(data.password), name=data.name)
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, session: Session = Depends(get_session)):
    user = session.exec(select(User).where(User.email == data.email)).first()
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return TokenOut(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserOut)
def me(current: User = Depends(get_current_user)):
    return current
```

- [ ] **Step 3: Update `backend/app/main.py`** to register the router and init DB

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import init_db
from app.routers import auth

app = FastAPI(title="Network Map API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup():
    init_db()


app.include_router(auth.router)


@app.get("/health")
def health():
    return {"status": "ok"}
```

- [ ] **Step 4: Write the failing test — `backend/tests/test_auth.py`**

```python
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_auth.py -v`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/app/schemas.py backend/app/routers/auth.py backend/app/main.py backend/pyproject.toml backend/tests/test_auth.py
git commit -m "feat(backend): auth endpoints register/login/me with JWT"
```

---

### Task 5: People CRUD + contacts

**Files:**
- Create: `backend/app/routers/people.py`
- Modify: `backend/app/schemas.py` (Person DTOs), `backend/app/main.py` (include router)
- Test: `backend/tests/test_people.py`

**Interfaces:**
- Consumes: `get_current_user`, `get_session`, models `Person, ContactMethod, PersonTag, Tag`.
- Produces:
  - `app.schemas`: `ContactIn(type: ContactType, value: str, label: str | None = None)`, `ContactOut(id, type, value, label)`, `PersonIn(name, birthday, notes="", lat, lng, place_label="", contacts: list[ContactIn] = [], tag_ids: list[int] = [])`, `PersonUpdate` (all optional, same fields), `PersonOut(id, name, avatar_path, birthday, notes, lat, lng, place_label, contacts: list[ContactOut], tag_ids: list[int], created_at, updated_at)`.
  - `app.routers.people._person_out(session, person) -> PersonOut` helper (assembles contacts + tag_ids) — reused by avatar task.
  - Router prefix `/people`: `GET /` → `list[PersonOut]`, `POST /` → `PersonOut` (201), `GET /{id}` → `PersonOut`, `PATCH /{id}` → `PersonOut`, `DELETE /{id}` → 204. All scoped to `owner_id`; missing/foreign → 404.

- [ ] **Step 1: Extend `backend/app/schemas.py`** — append

```python
from datetime import date, datetime

from app.models import ContactType


class ContactIn(BaseModel):
    type: ContactType
    value: str
    label: str | None = None


class ContactOut(BaseModel):
    id: int
    type: ContactType
    value: str
    label: str | None = None


class PersonIn(BaseModel):
    name: str
    birthday: date | None = None
    notes: str = ""
    lat: float
    lng: float
    place_label: str = ""
    contacts: list[ContactIn] = []
    tag_ids: list[int] = []


class PersonUpdate(BaseModel):
    name: str | None = None
    birthday: date | None = None
    notes: str | None = None
    lat: float | None = None
    lng: float | None = None
    place_label: str | None = None
    contacts: list[ContactIn] | None = None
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
    tag_ids: list[int]
    created_at: datetime
    updated_at: datetime
```

- [ ] **Step 2: Create `backend/app/routers/people.py`**

```python
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.deps import get_current_user
from app.models import ContactMethod, Person, PersonTag, Tag, User
from app.schemas import PersonIn, PersonOut, PersonUpdate

router = APIRouter(prefix="/people", tags=["people"])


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
    if "contacts" in payload:
        _set_contacts(session, person.id, data.contacts)
    if "tag_ids" in payload:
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
    _set_tags(session, person.id, [])
    session.delete(person)
    session.commit()
```

- [ ] **Step 3: Include router in `backend/app/main.py`** — add `from app.routers import auth, people` and `app.include_router(people.router)`.

- [ ] **Step 4: Write the failing test — `backend/tests/test_people.py`**

```python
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_people.py -v`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/app/routers/people.py backend/app/schemas.py backend/app/main.py backend/tests/test_people.py
git commit -m "feat(backend): people CRUD with contacts and tags"
```

---

### Task 6: Owner isolation tests

**Files:**
- Test: `backend/tests/test_isolation.py`

**Interfaces:**
- Consumes: existing `/people` endpoints, `user_token` + `other_token` fixtures.
- Produces: nothing new — this task hardens the isolation guarantee. If any test fails, the bug is in the router's `owner_id` filtering (fix the router, not the test).

- [ ] **Step 1: Write the failing/guard test — `backend/tests/test_isolation.py`**

```python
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
```

- [ ] **Step 2: Run tests**

Run: `cd backend && python -m pytest tests/test_isolation.py -v`
Expected: PASS (4 tests). If any FAIL, fix `owner_id` filtering in `app/routers/people.py`, then re-run.

- [ ] **Step 3: Commit**

```bash
git add backend/tests/test_isolation.py
git commit -m "test(backend): owner isolation for people endpoints"
```

---

### Task 7: Avatar upload + static serving

**Files:**
- Create: (uses `uploads/` at runtime — gitignored)
- Modify: `backend/app/routers/people.py` (add `POST /{id}/avatar`), `backend/app/main.py` (mount static)
- Test: `backend/tests/test_avatar.py`

**Interfaces:**
- Consumes: `_owned_person`, `_person_out`, `settings.upload_dir`.
- Produces: `POST /people/{id}/avatar` (multipart field `file`) → `PersonOut` with `avatar_path` set to `/uploads/<filename>`. Static mount serves `settings.upload_dir` at `/uploads`.

- [ ] **Step 1: Mount static in `backend/app/main.py`** — after app creation add:

```python
import os
from fastapi.staticfiles import StaticFiles

os.makedirs(settings.upload_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.upload_dir), name="uploads")
```

- [ ] **Step 2: Add avatar endpoint to `backend/app/routers/people.py`** — append imports and route:

```python
import os
import uuid

from fastapi import File, UploadFile

from app.config import settings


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
    fname = f"{uuid.uuid4().hex}{ext}"
    os.makedirs(settings.upload_dir, exist_ok=True)
    dest = os.path.join(settings.upload_dir, fname)
    with open(dest, "wb") as out:
        out.write(file.file.read())
    person.avatar_path = f"/uploads/{fname}"
    session.add(person)
    session.commit()
    session.refresh(person)
    return _person_out(session, person)
```

- [ ] **Step 3: Write the failing test — `backend/tests/test_avatar.py`**

```python
import io


def _mk(client, headers, token):
    return client.post("/people", json={"name": "Bob", "lat": 1.0, "lng": 2.0},
                       headers=headers(token)).json()["id"]


def test_upload_avatar_sets_path(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token)
    files = {"file": ("a.png", io.BytesIO(b"fakepng"), "image/png")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json()["avatar_path"].startswith("/uploads/")
    assert r.json()["avatar_path"].endswith(".png")


def test_reject_bad_extension(client, user_token, auth_headers):
    pid = _mk(client, auth_headers, user_token)
    files = {"file": ("a.exe", io.BytesIO(b"x"), "application/octet-stream")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(user_token))
    assert r.status_code == 400


def test_other_user_cannot_upload(client, user_token, other_token, auth_headers):
    pid = _mk(client, auth_headers, user_token)
    files = {"file": ("a.png", io.BytesIO(b"x"), "image/png")}
    r = client.post(f"/people/{pid}/avatar", files=files, headers=auth_headers(other_token))
    assert r.status_code == 404
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_avatar.py -v`
Expected: PASS (3 tests). Clean up any files created under `uploads/` after (gitignored).

- [ ] **Step 5: Commit**

```bash
git add backend/app/routers/people.py backend/app/main.py backend/tests/test_avatar.py
git commit -m "feat(backend): avatar upload and static serving"
```

---

### Task 8: Tags CRUD

**Files:**
- Create: `backend/app/routers/tags.py`
- Modify: `backend/app/schemas.py` (Tag DTOs), `backend/app/main.py`
- Test: `backend/tests/test_tags.py`

**Interfaces:**
- Produces:
  - `app.schemas`: `TagIn(name: str, color: str = "#22d3ee")`, `TagUpdate(name: str | None = None, color: str | None = None)`, `TagOut(id, name, color)`.
  - Router `/tags`: `GET /` → `list[TagOut]`, `POST /` → `TagOut` (201), `PATCH /{id}` → `TagOut`, `DELETE /{id}` → 204 (also removes `PersonTag` links). All scoped by `owner_id`; foreign → 404.

- [ ] **Step 1: Extend `backend/app/schemas.py`** — append

```python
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
```

- [ ] **Step 2: Create `backend/app/routers/tags.py`**

```python
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.deps import get_current_user
from app.models import PersonTag, Tag, User
from app.schemas import TagIn, TagOut, TagUpdate

router = APIRouter(prefix="/tags", tags=["tags"])


def _owned_tag(session: Session, tag_id: int, user: User) -> Tag:
    tag = session.get(Tag, tag_id)
    if tag is None or tag.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Tag not found")
    return tag


@router.get("", response_model=list[TagOut])
def list_tags(user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    return session.exec(select(Tag).where(Tag.owner_id == user.id)).all()


@router.post("", response_model=TagOut, status_code=status.HTTP_201_CREATED)
def create_tag(data: TagIn, user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    tag = Tag(owner_id=user.id, name=data.name, color=data.color)
    session.add(tag)
    session.commit()
    session.refresh(tag)
    return tag


@router.patch("/{tag_id}", response_model=TagOut)
def update_tag(tag_id: int, data: TagUpdate, user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    tag = _owned_tag(session, tag_id, user)
    payload = data.model_dump(exclude_unset=True)
    for k, v in payload.items():
        setattr(tag, k, v)
    session.add(tag)
    session.commit()
    session.refresh(tag)
    return tag


@router.delete("/{tag_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tag(tag_id: int, user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    tag = _owned_tag(session, tag_id, user)
    links = session.exec(select(PersonTag).where(PersonTag.tag_id == tag_id)).all()
    for link in links:
        session.delete(link)
    session.delete(tag)
    session.commit()
```

- [ ] **Step 3: Include router in `main.py`** — add `tags` to the import and `app.include_router(tags.router)`.

- [ ] **Step 4: Write the failing test — `backend/tests/test_tags.py`**

```python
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_tags.py -v`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/app/routers/tags.py backend/app/schemas.py backend/app/main.py backend/tests/test_tags.py
git commit -m "feat(backend): tags CRUD with owner isolation"
```

---

### Task 9: Connections CRUD

**Files:**
- Create: `backend/app/routers/connections.py`
- Modify: `backend/app/schemas.py` (Connection DTOs), `backend/app/main.py`
- Test: `backend/tests/test_connections.py`

**Interfaces:**
- Produces:
  - `app.schemas`: `ConnectionIn(from_person_id: int, to_person_id: int, label: str | None = None)`, `ConnectionOut(id, from_person_id, to_person_id, label, created_at)`.
  - Router `/connections`: `GET /` → `list[ConnectionOut]`, `POST /` → `ConnectionOut` (201, 404 if either person isn't owned, 400 if from==to), `DELETE /{id}` → 204. All scoped by `owner_id`.

- [ ] **Step 1: Extend `backend/app/schemas.py`** — append

```python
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
```

- [ ] **Step 2: Create `backend/app/routers/connections.py`**

```python
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, select

from app.db import get_session
from app.deps import get_current_user
from app.models import Connection, Person, User
from app.schemas import ConnectionIn, ConnectionOut

router = APIRouter(prefix="/connections", tags=["connections"])


def _assert_owned_person(session: Session, person_id: int, user: User) -> None:
    person = session.get(Person, person_id)
    if person is None or person.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Person not found")


@router.get("", response_model=list[ConnectionOut])
def list_connections(user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    return session.exec(select(Connection).where(Connection.owner_id == user.id)).all()


@router.post("", response_model=ConnectionOut, status_code=status.HTTP_201_CREATED)
def create_connection(data: ConnectionIn, user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    if data.from_person_id == data.to_person_id:
        raise HTTPException(status_code=400, detail="Cannot connect a person to themselves")
    _assert_owned_person(session, data.from_person_id, user)
    _assert_owned_person(session, data.to_person_id, user)
    conn = Connection(
        owner_id=user.id,
        from_person_id=data.from_person_id,
        to_person_id=data.to_person_id,
        label=data.label,
    )
    session.add(conn)
    session.commit()
    session.refresh(conn)
    return conn


@router.delete("/{connection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_connection(connection_id: int, user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    conn = session.get(Connection, connection_id)
    if conn is None or conn.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Connection not found")
    session.delete(conn)
    session.commit()
```

- [ ] **Step 3: Include router in `main.py`.**

- [ ] **Step 4: Write the failing test — `backend/tests/test_connections.py`**

```python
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_connections.py -v`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/app/routers/connections.py backend/app/schemas.py backend/app/main.py backend/tests/test_connections.py
git commit -m "feat(backend): connections CRUD with owner and validity checks"
```

---

### Task 10: Geocoding proxy (Nominatim) with in-memory cache

**Files:**
- Create: `backend/app/routers/geocode.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_geocode.py`

**Interfaces:**
- Consumes: `settings.nominatim_url`, `get_current_user`, `httpx`.
- Produces:
  - `app.routers.geocode._geo_cache: dict[str, list[dict]]` (module-level, simple cache), `app.routers.geocode._fetch_nominatim(q: str) -> list[dict]` (isolated for mocking).
  - `GET /geocode?q=<str>` → `list[{label: str, lat: float, lng: float}]` (empty list if `q` blank; requires auth; caches by lowercased query).

- [ ] **Step 1: Create `backend/app/routers/geocode.py`**

```python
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
```

- [ ] **Step 2: Include router in `main.py`.**

- [ ] **Step 3: Write the failing test — `backend/tests/test_geocode.py`** (mocks `_fetch_nominatim`, never hits network)

```python
import app.routers.geocode as geo


def test_geocode_proxies_and_caches(client, user_token, auth_headers, monkeypatch):
    geo._geo_cache.clear()
    calls = {"n": 0}

    def fake_fetch(q):
        calls["n"] += 1
        return [{"label": "Berlin, Germany", "lat": 52.52, "lng": 13.4}]

    monkeypatch.setattr(geo, "_fetch_nominatim", fake_fetch)

    r = client.get("/geocode?q=Berlin", headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json()[0]["lat"] == 52.52

    # second call served from cache — fetch not called again
    r2 = client.get("/geocode?q=berlin", headers=auth_headers(user_token))
    assert r2.status_code == 200
    assert calls["n"] == 1


def test_geocode_blank_returns_empty(client, user_token, auth_headers):
    r = client.get("/geocode?q=", headers=auth_headers(user_token))
    assert r.status_code == 200
    assert r.json() == []


def test_geocode_requires_auth(client):
    assert client.get("/geocode?q=Berlin").status_code == 401
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_geocode.py -v`
Expected: PASS (3 tests).

- [ ] **Step 5: Run the full backend suite**

Run: `cd backend && python -m pytest -v`
Expected: ALL PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/app/routers/geocode.py backend/app/main.py backend/tests/test_geocode.py
git commit -m "feat(backend): geocoding proxy to Nominatim with caching"
```

---

### Task 11: Frontend scaffold + design tokens + Pinia

**Files:**
- Create: `frontend/package.json`, `frontend/nuxt.config.ts`, `frontend/tsconfig.json`, `frontend/app.vue`, `frontend/assets/css/main.css`, `frontend/types/index.ts`, `frontend/vitest.config.ts`
- Create: `frontend/lib/api.ts`

**Interfaces:**
- Produces:
  - `frontend/types/index.ts`: TS interfaces `ContactMethod {id, type, value, label}`, `Person {id, name, avatar_path, birthday, notes, lat, lng, place_label, contacts, tag_ids, created_at, updated_at}`, `Tag {id, name, color}`, `Connection {id, from_person_id, to_person_id, label, created_at}`, `GeoResult {label, lat, lng}`.
  - `frontend/lib/api.ts`: `api<T>(path: string, opts?: { method?, body?, token?, isForm? }) => Promise<T>` — prefixes `useRuntimeConfig().public.apiBase`, sets `Authorization` when `token`, JSON-encodes body unless `isForm`.
  - Runtime config `public.apiBase` (default `http://localhost:8000`), Pinia + `@pinia/nuxt` registered.

- [ ] **Step 1: Create `frontend/package.json`**

```json
{
  "name": "network-map-frontend",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "nuxt dev",
    "build": "nuxt build",
    "preview": "nuxt preview",
    "test": "vitest run"
  },
  "dependencies": {
    "@pinia/nuxt": "^0.5.1",
    "leaflet": "^1.9.4",
    "nuxt": "^3.11.0",
    "pinia": "^2.1.7",
    "vue": "^3.4.0"
  },
  "devDependencies": {
    "@types/leaflet": "^1.9.8",
    "@vue/test-utils": "^2.4.4",
    "happy-dom": "^14.0.0",
    "vitest": "^1.4.0"
  }
}
```

- [ ] **Step 2: Create `frontend/nuxt.config.ts`**

```typescript
export default defineNuxtConfig({
  modules: ["@pinia/nuxt"],
  css: ["~/assets/css/main.css", "leaflet/dist/leaflet.css"],
  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || "http://localhost:8000",
    },
  },
  ssr: false,
  devtools: { enabled: true },
});
```

- [ ] **Step 3: Create `frontend/tsconfig.json`**

```json
{
  "extends": "./.nuxt/tsconfig.json"
}
```

- [ ] **Step 4: Create `frontend/vitest.config.ts`**

```typescript
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    environment: "happy-dom",
  },
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./", import.meta.url)),
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
});
```

- [ ] **Step 5: Create `frontend/types/index.ts`**

```typescript
export interface ContactMethod {
  id: number;
  type: "phone" | "email" | "telegram" | "instagram" | "other";
  value: string;
  label: string | null;
}

export interface Person {
  id: number;
  name: string;
  avatar_path: string | null;
  birthday: string | null;
  notes: string;
  lat: number;
  lng: number;
  place_label: string;
  contacts: ContactMethod[];
  tag_ids: number[];
  created_at: string;
  updated_at: string;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
}

export interface Connection {
  id: number;
  from_person_id: number;
  to_person_id: number;
  label: string | null;
  created_at: string;
}

export interface GeoResult {
  label: string;
  lat: number;
  lng: number;
}
```

- [ ] **Step 6: Create `frontend/lib/api.ts`**

```typescript
interface ApiOpts {
  method?: string;
  body?: unknown;
  token?: string | null;
  isForm?: boolean;
}

export async function api<T>(path: string, opts: ApiOpts = {}): Promise<T> {
  const config = useRuntimeConfig();
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: BodyInit | undefined;
  if (opts.isForm) {
    body = opts.body as FormData;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${config.public.apiBase}${path}`, {
    method: opts.method || "GET",
    headers,
    body,
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.detail || `Request failed: ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
```

- [ ] **Step 7: Create `frontend/assets/css/main.css`** (design tokens — restrained cyberpunk)

```css
:root {
  --bg: #0a0e14;
  --bg-grid: rgba(64, 224, 255, 0.04);
  --panel: rgba(16, 22, 32, 0.72);
  --panel-border: rgba(120, 160, 200, 0.14);
  --text: #dbe4ee;
  --text-dim: #8493a8;
  --neon-cyan: #22d3ee;
  --neon-magenta: #e14bd6;
  --radius: 14px;
  --blur: 16px;
}

* { box-sizing: border-box; }

html, body, #__nuxt {
  margin: 0;
  height: 100%;
  background: var(--bg);
  color: var(--text);
  font-family: "Inter", system-ui, -apple-system, sans-serif;
  -webkit-font-smoothing: antialiased;
}

body {
  background-image:
    linear-gradient(var(--bg-grid) 1px, transparent 1px),
    linear-gradient(90deg, var(--bg-grid) 1px, transparent 1px);
  background-size: 40px 40px;
}

.glass {
  background: var(--panel);
  border: 1px solid var(--panel-border);
  backdrop-filter: blur(var(--blur));
  -webkit-backdrop-filter: blur(var(--blur));
  border-radius: var(--radius);
}

.neon-btn {
  background: transparent;
  border: 1px solid var(--neon-cyan);
  color: var(--neon-cyan);
  border-radius: 10px;
  padding: 8px 14px;
  cursor: pointer;
  transition: box-shadow 0.2s, background 0.2s;
}
.neon-btn:hover {
  background: rgba(34, 211, 238, 0.08);
  box-shadow: 0 0 14px rgba(34, 211, 238, 0.35);
}

.input {
  width: 100%;
  background: rgba(8, 12, 18, 0.6);
  border: 1px solid var(--panel-border);
  border-radius: 10px;
  padding: 9px 12px;
  color: var(--text);
  outline: none;
}
.input:focus { border-color: var(--neon-cyan); }
```

- [ ] **Step 8: Create `frontend/app.vue`**

```vue
<template>
  <NuxtPage />
</template>
```

- [ ] **Step 9: Install deps and verify build config**

Run: `cd frontend && npm install`
Expected: installs without error. Then `npx nuxi prepare` generates `.nuxt/` so `tsconfig` resolves.

- [ ] **Step 10: Commit**

```bash
git add frontend/package.json frontend/nuxt.config.ts frontend/tsconfig.json frontend/vitest.config.ts frontend/types frontend/lib frontend/assets frontend/app.vue frontend/package-lock.json
git commit -m "feat(frontend): Nuxt scaffold, design tokens, api client, types"
```

---

### Task 12: Auth store + login/register pages + middleware

**Files:**
- Create: `frontend/stores/auth.ts`, `frontend/middleware/auth.ts`, `frontend/pages/login.vue`, `frontend/pages/register.vue`
- Test: `frontend/stores/__tests__/auth.spec.ts`

**Interfaces:**
- Consumes: `lib/api.ts`, `types`.
- Produces:
  - `useAuthStore` (Pinia): state `{ token: string | null, user: UserOut | null }`; actions `login(email, password)`, `register(email, password, name)`, `fetchMe()`, `logout()`; getter `isAuthenticated`. Token persisted to `localStorage` under key `nm_token` (guarded by `import.meta.client`).
  - `UserOut` type `{ id: number; email: string; name: string }` (add to `types/index.ts`).
  - `middleware/auth.ts`: route middleware redirecting to `/login` when not authenticated.

- [ ] **Step 1: Add `UserOut` to `frontend/types/index.ts`** — append

```typescript
export interface UserOut {
  id: number;
  email: string;
  name: string;
}
```

- [ ] **Step 2: Create `frontend/stores/auth.ts`**

```typescript
import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { UserOut } from "~/types";

const TOKEN_KEY = "nm_token";

export const useAuthStore = defineStore("auth", {
  state: () => ({
    token: (import.meta.client ? localStorage.getItem(TOKEN_KEY) : null) as string | null,
    user: null as UserOut | null,
  }),
  getters: {
    isAuthenticated: (s) => !!s.token,
  },
  actions: {
    _setToken(token: string | null) {
      this.token = token;
      if (import.meta.client) {
        if (token) localStorage.setItem(TOKEN_KEY, token);
        else localStorage.removeItem(TOKEN_KEY);
      }
    },
    async login(email: string, password: string) {
      const res = await api<{ access_token: string }>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      this._setToken(res.access_token);
      await this.fetchMe();
    },
    async register(email: string, password: string, name: string) {
      await api("/auth/register", { method: "POST", body: { email, password, name } });
      await this.login(email, password);
    },
    async fetchMe() {
      this.user = await api<UserOut>("/auth/me", { token: this.token });
    },
    logout() {
      this._setToken(null);
      this.user = null;
    },
  },
});
```

- [ ] **Step 3: Create `frontend/middleware/auth.ts`**

```typescript
export default defineNuxtRouteMiddleware(() => {
  const auth = useAuthStore();
  if (!auth.isAuthenticated) {
    return navigateTo("/login");
  }
});
```

- [ ] **Step 4: Create `frontend/pages/login.vue`**

```vue
<template>
  <div class="auth-wrap">
    <form class="glass auth-card" @submit.prevent="submit">
      <h1>Вход</h1>
      <input v-model="email" class="input" type="email" placeholder="email" required />
      <input v-model="password" class="input" type="password" placeholder="пароль" required />
      <p v-if="error" class="err">{{ error }}</p>
      <button class="neon-btn" type="submit">Войти</button>
      <NuxtLink to="/register" class="link">Нет аккаунта? Регистрация</NuxtLink>
    </form>
  </div>
</template>

<script setup lang="ts">
const auth = useAuthStore();
const email = ref("");
const password = ref("");
const error = ref("");

async function submit() {
  error.value = "";
  try {
    await auth.login(email.value, password.value);
    await navigateTo("/");
  } catch (e) {
    error.value = (e as Error).message;
  }
}
</script>

<style scoped>
.auth-wrap { display: flex; height: 100vh; align-items: center; justify-content: center; }
.auth-card { display: flex; flex-direction: column; gap: 14px; padding: 32px; width: 340px; }
h1 { margin: 0 0 8px; font-weight: 600; }
.err { color: var(--neon-magenta); font-size: 13px; margin: 0; }
.link { color: var(--text-dim); font-size: 13px; text-decoration: none; }
.link:hover { color: var(--neon-cyan); }
</style>
```

- [ ] **Step 5: Create `frontend/pages/register.vue`** (same shell, adds name field)

```vue
<template>
  <div class="auth-wrap">
    <form class="glass auth-card" @submit.prevent="submit">
      <h1>Регистрация</h1>
      <input v-model="name" class="input" placeholder="имя" required />
      <input v-model="email" class="input" type="email" placeholder="email" required />
      <input v-model="password" class="input" type="password" placeholder="пароль (мин. 8)" required />
      <p v-if="error" class="err">{{ error }}</p>
      <button class="neon-btn" type="submit">Создать аккаунт</button>
      <NuxtLink to="/login" class="link">Уже есть аккаунт? Вход</NuxtLink>
    </form>
  </div>
</template>

<script setup lang="ts">
const auth = useAuthStore();
const name = ref("");
const email = ref("");
const password = ref("");
const error = ref("");

async function submit() {
  error.value = "";
  try {
    await auth.register(email.value, password.value, name.value);
    await navigateTo("/");
  } catch (e) {
    error.value = (e as Error).message;
  }
}
</script>

<style scoped>
.auth-wrap { display: flex; height: 100vh; align-items: center; justify-content: center; }
.auth-card { display: flex; flex-direction: column; gap: 14px; padding: 32px; width: 340px; }
h1 { margin: 0 0 8px; font-weight: 600; }
.err { color: var(--neon-magenta); font-size: 13px; margin: 0; }
.link { color: var(--text-dim); font-size: 13px; text-decoration: none; }
.link:hover { color: var(--neon-cyan); }
</style>
```

- [ ] **Step 6: Write the failing store test — `frontend/stores/__tests__/auth.spec.ts`**

```typescript
import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";

vi.stubGlobal("useRuntimeConfig", () => ({ public: { apiBase: "" } }));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const { useAuthStore } = await import("~/stores/auth");

describe("auth store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchMock.mockReset();
    localStorage.clear();
  });

  it("logs in and stores token", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ access_token: "tok" }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 1, email: "a@b.c", name: "A" }) });
    const store = useAuthStore();
    await store.login("a@b.c", "pw12345678");
    expect(store.token).toBe("tok");
    expect(store.isAuthenticated).toBe(true);
    expect(store.user?.name).toBe("A");
    expect(localStorage.getItem("nm_token")).toBe("tok");
  });

  it("logout clears token", () => {
    const store = useAuthStore();
    store._setToken("x");
    store.logout();
    expect(store.token).toBeNull();
    expect(localStorage.getItem("nm_token")).toBeNull();
  });
});
```

Note: the store uses Nuxt auto-imports (`ref`, `useRuntimeConfig`). For Vitest, `useRuntimeConfig` is stubbed above; `defineStore`/`api` are explicitly imported in the store file. If `import.meta.client` is undefined under Vitest, treat it as falsy — guard already uses truthiness, so `localStorage` writes are skipped unless the test sets `import.meta.client`. To exercise persistence, the test sets nothing extra; adjust the store guard to `typeof localStorage !== "undefined"` if needed so the test passes.

- [ ] **Step 7: Adjust store persistence guard for testability** — in `stores/auth.ts` replace `import.meta.client` checks with `typeof localStorage !== "undefined"` in `_setToken` and initial state so both Nuxt-client and Vitest environments persist. Final guard:

```typescript
const hasStorage = () => typeof localStorage !== "undefined";
```
and use `hasStorage()` in state init and `_setToken`.

- [ ] **Step 8: Run the test to verify it passes**

Run: `cd frontend && npm test -- auth`
Expected: PASS (2 tests).

- [ ] **Step 9: Commit**

```bash
git add frontend/stores/auth.ts frontend/middleware/auth.ts frontend/pages/login.vue frontend/pages/register.vue frontend/stores/__tests__/auth.spec.ts frontend/types/index.ts
git commit -m "feat(frontend): auth store, login/register pages, route guard"
```

---

### Task 13: Data stores (people, tags, connections) + upcoming-birthdays composable

**Files:**
- Create: `frontend/stores/people.ts`, `frontend/stores/tags.ts`, `frontend/stores/connections.ts`, `frontend/composables/useUpcomingBirthdays.ts`
- Test: `frontend/stores/__tests__/people.spec.ts`

**Interfaces:**
- Consumes: `lib/api.ts`, `useAuthStore`, `types`.
- Produces:
  - `usePeopleStore`: state `{ people: Person[], search: string, activeTagId: number | null, selectedId: number | null }`; actions `fetchAll()`, `create(payload)`, `update(id, payload)`, `remove(id)`, `uploadAvatar(id, file)`, `select(id|null)`; getters `filtered` (by search name + activeTagId), `selected` (Person|null), `byId(id)`.
  - `useTagsStore`: `{ tags: Tag[] }`, `fetchAll()`, `create(name, color)`, `update(id, patch)`, `remove(id)`, getter `colorFor(tagId)`.
  - `useConnectionsStore`: `{ connections: Connection[] }`, `fetchAll()`, `create(from, to, label)`, `remove(id)`, getter `forPerson(personId)`.
  - `useUpcomingBirthdays(people: Ref<Person[]>, limit = 5)` → computed list of `{ person, nextDate: Date, daysUntil: number }` sorted ascending by `daysUntil`. `daysUntil` computed from a reference "today" (accept optional `today` arg for testability, default `new Date()`).

- [ ] **Step 1: Create `frontend/stores/people.ts`**

```typescript
import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { Person } from "~/types";

interface PersonPayload {
  name: string;
  birthday?: string | null;
  notes?: string;
  lat: number;
  lng: number;
  place_label?: string;
  contacts?: { type: string; value: string; label?: string | null }[];
  tag_ids?: number[];
}

export const usePeopleStore = defineStore("people", {
  state: () => ({
    people: [] as Person[],
    search: "",
    activeTagId: null as number | null,
    selectedId: null as number | null,
  }),
  getters: {
    byId: (s) => (id: number) => s.people.find((p) => p.id === id) || null,
    selected: (s) => s.people.find((p) => p.id === s.selectedId) || null,
    filtered: (s) =>
      s.people.filter((p) => {
        const matchName = p.name.toLowerCase().includes(s.search.toLowerCase());
        const matchTag = s.activeTagId === null || p.tag_ids.includes(s.activeTagId);
        return matchName && matchTag;
      }),
  },
  actions: {
    _token() {
      return useAuthStore().token;
    },
    async fetchAll() {
      this.people = await api<Person[]>("/people", { token: this._token() });
    },
    async create(payload: PersonPayload) {
      const p = await api<Person>("/people", { method: "POST", body: payload, token: this._token() });
      this.people.push(p);
      return p;
    },
    async update(id: number, payload: Partial<PersonPayload>) {
      const p = await api<Person>(`/people/${id}`, { method: "PATCH", body: payload, token: this._token() });
      const idx = this.people.findIndex((x) => x.id === id);
      if (idx >= 0) this.people[idx] = p;
      return p;
    },
    async remove(id: number) {
      await api(`/people/${id}`, { method: "DELETE", token: this._token() });
      this.people = this.people.filter((p) => p.id !== id);
      if (this.selectedId === id) this.selectedId = null;
    },
    async uploadAvatar(id: number, file: File) {
      const form = new FormData();
      form.append("file", file);
      const p = await api<Person>(`/people/${id}/avatar`, { method: "POST", body: form, isForm: true, token: this._token() });
      const idx = this.people.findIndex((x) => x.id === id);
      if (idx >= 0) this.people[idx] = p;
      return p;
    },
    select(id: number | null) {
      this.selectedId = id;
    },
  },
});
```

- [ ] **Step 2: Create `frontend/stores/tags.ts`**

```typescript
import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { Tag } from "~/types";

export const useTagsStore = defineStore("tags", {
  state: () => ({ tags: [] as Tag[] }),
  getters: {
    colorFor: (s) => (tagId: number | undefined) =>
      s.tags.find((t) => t.id === tagId)?.color || "#22d3ee",
  },
  actions: {
    _token() {
      return useAuthStore().token;
    },
    async fetchAll() {
      this.tags = await api<Tag[]>("/tags", { token: this._token() });
    },
    async create(name: string, color = "#22d3ee") {
      const t = await api<Tag>("/tags", { method: "POST", body: { name, color }, token: this._token() });
      this.tags.push(t);
      return t;
    },
    async update(id: number, patch: Partial<Pick<Tag, "name" | "color">>) {
      const t = await api<Tag>(`/tags/${id}`, { method: "PATCH", body: patch, token: this._token() });
      const idx = this.tags.findIndex((x) => x.id === id);
      if (idx >= 0) this.tags[idx] = t;
    },
    async remove(id: number) {
      await api(`/tags/${id}`, { method: "DELETE", token: this._token() });
      this.tags = this.tags.filter((t) => t.id !== id);
    },
  },
});
```

- [ ] **Step 3: Create `frontend/stores/connections.ts`**

```typescript
import { defineStore } from "pinia";
import { api } from "~/lib/api";
import type { Connection } from "~/types";

export const useConnectionsStore = defineStore("connections", {
  state: () => ({ connections: [] as Connection[] }),
  getters: {
    forPerson: (s) => (personId: number) =>
      s.connections.filter((c) => c.from_person_id === personId || c.to_person_id === personId),
  },
  actions: {
    _token() {
      return useAuthStore().token;
    },
    async fetchAll() {
      this.connections = await api<Connection[]>("/connections", { token: this._token() });
    },
    async create(from_person_id: number, to_person_id: number, label: string | null) {
      const c = await api<Connection>("/connections", {
        method: "POST",
        body: { from_person_id, to_person_id, label },
        token: this._token(),
      });
      this.connections.push(c);
      return c;
    },
    async remove(id: number) {
      await api(`/connections/${id}`, { method: "DELETE", token: this._token() });
      this.connections = this.connections.filter((c) => c.id !== id);
    },
  },
});
```

- [ ] **Step 4: Create `frontend/composables/useUpcomingBirthdays.ts`**

```typescript
import { computed, type Ref } from "vue";
import type { Person } from "~/types";

export interface UpcomingBirthday {
  person: Person;
  nextDate: Date;
  daysUntil: number;
}

export function nextBirthday(birthday: string, today: Date): { nextDate: Date; daysUntil: number } {
  const [, month, day] = birthday.split("-").map(Number);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let next = new Date(today.getFullYear(), month - 1, day);
  if (next < t) next = new Date(today.getFullYear() + 1, month - 1, day);
  const daysUntil = Math.round((next.getTime() - t.getTime()) / 86400000);
  return { nextDate: next, daysUntil };
}

export function useUpcomingBirthdays(people: Ref<Person[]>, limit = 5, today: Date = new Date()) {
  return computed<UpcomingBirthday[]>(() =>
    people.value
      .filter((p) => !!p.birthday)
      .map((p) => ({ person: p, ...nextBirthday(p.birthday as string, today) }))
      .sort((a, b) => a.daysUntil - b.daysUntil)
      .slice(0, limit),
  );
}
```

- [ ] **Step 5: Write the failing test — `frontend/stores/__tests__/people.spec.ts`**

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { ref } from "vue";
import { setActivePinia, createPinia } from "pinia";
import { nextBirthday, useUpcomingBirthdays } from "~/composables/useUpcomingBirthdays";
import type { Person } from "~/types";

function person(over: Partial<Person>): Person {
  return {
    id: 1, name: "X", avatar_path: null, birthday: null, notes: "",
    lat: 0, lng: 0, place_label: "", contacts: [], tag_ids: [],
    created_at: "", updated_at: "", ...over,
  };
}

describe("upcoming birthdays", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("computes days until next birthday", () => {
    const today = new Date(2026, 6, 5); // 2026-07-05
    const r = nextBirthday("1990-07-10", today);
    expect(r.daysUntil).toBe(5);
  });

  it("rolls over to next year when birthday passed", () => {
    const today = new Date(2026, 6, 5);
    const r = nextBirthday("1990-07-01", today);
    expect(r.daysUntil).toBe(361);
  });

  it("sorts people by nearest birthday and respects limit", () => {
    const today = new Date(2026, 6, 5);
    const people = ref<Person[]>([
      person({ id: 1, name: "Far", birthday: "1990-12-25" }),
      person({ id: 2, name: "Soon", birthday: "1990-07-06" }),
      person({ id: 3, name: "NoBday", birthday: null }),
    ]);
    const list = useUpcomingBirthdays(people, 5, today);
    expect(list.value.map((u) => u.person.name)).toEqual(["Soon", "Far"]);
  });
});

describe("people store filtering", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("filters by search and tag", async () => {
    const { usePeopleStore } = await import("~/stores/people");
    const store = usePeopleStore();
    store.people = [
      person({ id: 1, name: "Alice", tag_ids: [10] }),
      person({ id: 2, name: "Bob", tag_ids: [20] }),
    ];
    store.search = "ali";
    expect(store.filtered.map((p) => p.name)).toEqual(["Alice"]);
    store.search = "";
    store.activeTagId = 20;
    expect(store.filtered.map((p) => p.name)).toEqual(["Bob"]);
  });
});
```

Note: `people.ts` references `useAuthStore` (Nuxt auto-import). In the store test above, `_token()` is not invoked (no network calls), so no stub needed. If the import of `~/stores/people` eagerly needs `useAuthStore`, add `vi.stubGlobal("useAuthStore", () => ({ token: null }))` at top of the test file.

- [ ] **Step 6: Run the test to verify it passes**

Run: `cd frontend && npm test -- people`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add frontend/stores/people.ts frontend/stores/tags.ts frontend/stores/connections.ts frontend/composables/useUpcomingBirthdays.ts frontend/stores/__tests__/people.spec.ts
git commit -m "feat(frontend): people/tags/connections stores + birthdays composable"
```

---

### Task 14: Map canvas (Leaflet dark) with pins and connection lines

**Files:**
- Create: `frontend/plugins/leaflet.client.ts`, `frontend/components/MapCanvas.vue`, `frontend/pages/index.vue`
- Modify: `frontend/pages/index.vue` uses `definePageMeta({ middleware: "auth" })`

**Interfaces:**
- Consumes: `usePeopleStore`, `useTagsStore`, `useConnectionsStore`, Leaflet, `types`.
- Produces:
  - `MapCanvas.vue` — mounts a Leaflet map with CartoDB `dark_matter` tiles; renders one circle-marker per person (color = first tag color via `tags.colorFor(p.tag_ids[0])`, fallback cyan); renders polylines for connections between the two persons' lat/lng; emits `@pin-click="(id: number)"`; exposes prop `pendingPin: { lat: number; lng: number } | null` shown as a magenta temp marker; emits `@map-click="({lat, lng})"`.
  - `pages/index.vue` — the app shell: loads all stores on mount, wires `MapCanvas` selection to the people store's `select()`.

- [ ] **Step 1: Create `frontend/plugins/leaflet.client.ts`** (fixes default marker icon paths under bundlers)

```typescript
import L from "leaflet";
import iconRetina from "leaflet/dist/images/marker-icon-2x.png";
import icon from "leaflet/dist/images/marker-icon.png";
import shadow from "leaflet/dist/images/marker-shadow.png";

export default defineNuxtPlugin(() => {
  // @ts-expect-error private API cleanup
  delete L.Icon.Default.prototype._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: iconRetina,
    iconUrl: icon,
    shadowUrl: shadow,
  });
});
```

- [ ] **Step 2: Create `frontend/components/MapCanvas.vue`**

```vue
<template>
  <div ref="mapEl" class="map"></div>
</template>

<script setup lang="ts">
import L from "leaflet";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";

const props = defineProps<{ pendingPin: { lat: number; lng: number } | null }>();
const emit = defineEmits<{ (e: "pin-click", id: number): void; (e: "map-click", pos: { lat: number; lng: number }): void }>();

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();

const mapEl = ref<HTMLDivElement | null>(null);
let map: L.Map | null = null;
let markerLayer: L.LayerGroup | null = null;
let lineLayer: L.LayerGroup | null = null;
let pendingMarker: L.CircleMarker | null = null;

function render() {
  if (!map || !markerLayer || !lineLayer) return;
  markerLayer.clearLayers();
  lineLayer.clearLayers();
  for (const c of connections.connections) {
    const a = people.byId(c.from_person_id);
    const b = people.byId(c.to_person_id);
    if (!a || !b) continue;
    L.polyline([[a.lat, a.lng], [b.lat, b.lng]], {
      color: "#e14bd6", weight: 1.5, opacity: 0.5,
    }).addTo(lineLayer);
  }
  for (const p of people.people) {
    const color = tags.colorFor(p.tag_ids[0]);
    const marker = L.circleMarker([p.lat, p.lng], {
      radius: 7, color, fillColor: color, fillOpacity: 0.85, weight: 2,
    });
    marker.on("click", () => emit("pin-click", p.id));
    marker.addTo(markerLayer);
  }
}

watch(
  () => [people.people, connections.connections, tags.tags],
  () => render(),
  { deep: true },
);

watch(
  () => props.pendingPin,
  (pin) => {
    if (!map) return;
    if (pendingMarker) { pendingMarker.remove(); pendingMarker = null; }
    if (pin) {
      pendingMarker = L.circleMarker([pin.lat, pin.lng], {
        radius: 8, color: "#e14bd6", fillColor: "#e14bd6", fillOpacity: 0.6, weight: 2,
      }).addTo(map);
      map.setView([pin.lat, pin.lng], Math.max(map.getZoom(), 6));
    }
  },
);

onMounted(() => {
  map = L.map(mapEl.value as HTMLElement, { zoomControl: false }).setView([30, 10], 3);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    attribution: "&copy; OpenStreetMap, &copy; CARTO",
    subdomains: "abcd",
    maxZoom: 19,
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  lineLayer = L.layerGroup().addTo(map);
  map.on("click", (e: L.LeafletMouseEvent) => emit("map-click", { lat: e.latlng.lat, lng: e.latlng.lng }));
  render();
});

onBeforeUnmount(() => {
  map?.remove();
  map = null;
});
</script>

<style scoped>
.map { position: absolute; inset: 0; z-index: 0; }
:deep(.leaflet-container) { background: var(--bg); }
</style>
```

- [ ] **Step 3: Create `frontend/pages/index.vue`** (shell — panels added in later tasks; for now map + selection)

```vue
<template>
  <div class="app">
    <MapCanvas :pending-pin="pendingPin" @pin-click="onPinClick" @map-click="onMapClick" />
  </div>
</template>

<script setup lang="ts">
import MapCanvas from "~/components/MapCanvas.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";

definePageMeta({ middleware: "auth" });

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();
const auth = useAuthStore();

const pendingPin = ref<{ lat: number; lng: number } | null>(null);

function onPinClick(id: number) {
  people.select(id);
}
function onMapClick(pos: { lat: number; lng: number }) {
  // wired to add-person flow in Task 15
  pendingPin.value = pos;
}

onMounted(async () => {
  if (!auth.user) await auth.fetchMe().catch(() => auth.logout());
  await Promise.all([people.fetchAll(), tags.fetchAll(), connections.fetchAll()]);
});
</script>

<style scoped>
.app { position: fixed; inset: 0; overflow: hidden; }
</style>
```

- [ ] **Step 4: Manual verification (no unit test — Leaflet needs a real DOM/browser)**

Run backend, then `cd frontend && npm run dev`. Register a user, log in, land on `/`. Expected: fullscreen dark map with CartoDB tiles, no console errors. Since no people exist yet, no pins — clicking the map drops a magenta temp pin. Confirm the temp pin appears and the map is dark.

- [ ] **Step 5: Commit**

```bash
git add frontend/plugins/leaflet.client.ts frontend/components/MapCanvas.vue frontend/pages/index.vue
git commit -m "feat(frontend): Leaflet dark map with pins and connection lines"
```

---

### Task 15: Right panel — person card + add/edit form + geocode search + connections UI

**Files:**
- Create: `frontend/components/PersonPanel.vue`, `frontend/components/PersonForm.vue`
- Modify: `frontend/pages/index.vue` (mount panel + add button + geocode search + connect action)

**Interfaces:**
- Consumes: `usePeopleStore`, `useTagsStore`, `useConnectionsStore`, `lib/api` (for `/geocode`), `useAuthStore`, `types`.
- Produces:
  - `PersonForm.vue` — props `{ initial?: Person | null, lat: number, lng: number, placeLabel?: string }`; emits `@save(payload)` and `@cancel`. Renders name, birthday, notes, contacts (add/remove rows), tag multi-select. Payload matches `PersonPayload` shape from Task 13.
  - `PersonPanel.vue` — props `{ person: Person }`; shows avatar (upload), name, place, contacts (clickable — `tel:`/`mailto:`/`https:`), birthday, notes, tags (colored chips), connections list with "связать с…" action and delete. Emits `@close`, `@edit`, `@deleted`.
  - `pages/index.vue` — "+" button opens add mode; a geocode search box (calls `GET /geocode`) drops a pending pin; selecting a person opens `PersonPanel`.

- [ ] **Step 1: Create `frontend/components/PersonForm.vue`**

```vue
<template>
  <form class="glass form" @submit.prevent="save">
    <h2>{{ initial ? "Редактировать" : "Новый человек" }}</h2>
    <label>Имя<input v-model="name" class="input" required /></label>
    <label>День рождения<input v-model="birthday" class="input" type="date" /></label>
    <label>Заметки<textarea v-model="notes" class="input" rows="3" /></label>

    <div class="contacts">
      <div class="row-head"><span>Контакты</span><button type="button" class="mini" @click="addContact">+</button></div>
      <div v-for="(c, i) in contacts" :key="i" class="crow">
        <select v-model="c.type" class="input sel">
          <option value="phone">phone</option>
          <option value="email">email</option>
          <option value="telegram">telegram</option>
          <option value="instagram">instagram</option>
          <option value="other">other</option>
        </select>
        <input v-model="c.value" class="input" placeholder="значение" />
        <button type="button" class="mini" @click="contacts.splice(i, 1)">×</button>
      </div>
    </div>

    <div class="tags">
      <span class="row-head">Теги</span>
      <div class="chips">
        <button
          v-for="t in tags.tags" :key="t.id" type="button"
          class="chip" :class="{ active: selectedTags.includes(t.id) }"
          :style="{ borderColor: t.color, color: selectedTags.includes(t.id) ? '#0a0e14' : t.color, background: selectedTags.includes(t.id) ? t.color : 'transparent' }"
          @click="toggleTag(t.id)"
        >{{ t.name }}</button>
      </div>
    </div>

    <div class="actions">
      <button class="neon-btn" type="submit">Сохранить</button>
      <button class="neon-btn ghost" type="button" @click="$emit('cancel')">Отмена</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { useTagsStore } from "~/stores/tags";
import type { Person } from "~/types";

const props = defineProps<{ initial?: Person | null; lat: number; lng: number; placeLabel?: string }>();
const emit = defineEmits<{ (e: "save", payload: any): void; (e: "cancel"): void }>();

const tags = useTagsStore();
const name = ref(props.initial?.name ?? "");
const birthday = ref(props.initial?.birthday ?? "");
const notes = ref(props.initial?.notes ?? "");
const contacts = ref(props.initial ? props.initial.contacts.map((c) => ({ type: c.type, value: c.value, label: c.label })) : [] as { type: string; value: string; label?: string | null }[]);
const selectedTags = ref<number[]>(props.initial ? [...props.initial.tag_ids] : []);

function addContact() { contacts.value.push({ type: "telegram", value: "" }); }
function toggleTag(id: number) {
  const i = selectedTags.value.indexOf(id);
  if (i >= 0) selectedTags.value.splice(i, 1);
  else selectedTags.value.push(id);
}
function save() {
  emit("save", {
    name: name.value,
    birthday: birthday.value || null,
    notes: notes.value,
    lat: props.lat,
    lng: props.lng,
    place_label: props.placeLabel ?? props.initial?.place_label ?? "",
    contacts: contacts.value.filter((c) => c.value.trim()),
    tag_ids: selectedTags.value,
  });
}
</script>

<style scoped>
.form { display: flex; flex-direction: column; gap: 12px; padding: 20px; }
label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--text-dim); }
.row-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--text-dim); }
.crow { display: grid; grid-template-columns: 110px 1fr 32px; gap: 6px; margin-top: 6px; }
.sel { padding: 6px; }
.mini { background: transparent; border: 1px solid var(--panel-border); color: var(--text); border-radius: 8px; cursor: pointer; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { border: 1px solid; border-radius: 20px; padding: 4px 12px; font-size: 12px; cursor: pointer; background: transparent; }
.actions { display: flex; gap: 8px; margin-top: 4px; }
.ghost { border-color: var(--panel-border); color: var(--text-dim); }
</style>
```

- [ ] **Step 2: Create `frontend/components/PersonPanel.vue`**

```vue
<template>
  <aside class="glass panel">
    <button class="close" @click="$emit('close')">×</button>
    <div class="head">
      <label class="avatar" :title="'Загрузить фото'">
        <img v-if="person.avatar_path" :src="apiBase + person.avatar_path" alt="" />
        <span v-else>{{ person.name.charAt(0) }}</span>
        <input type="file" accept="image/*" hidden @change="onAvatar" />
      </label>
      <div>
        <h2>{{ person.name }}</h2>
        <p class="place">{{ person.place_label }}</p>
      </div>
    </div>

    <div class="chips">
      <span v-for="tid in person.tag_ids" :key="tid" class="chip"
            :style="{ background: tags.colorFor(tid), color: '#0a0e14' }">
        {{ tagName(tid) }}
      </span>
    </div>

    <p v-if="person.birthday" class="line">🎂 {{ person.birthday }}</p>

    <ul class="contacts">
      <li v-for="c in person.contacts" :key="c.id">
        <a :href="contactHref(c)" target="_blank">{{ c.type }}: {{ c.value }}</a>
      </li>
    </ul>

    <p v-if="person.notes" class="notes">{{ person.notes }}</p>

    <section class="conns">
      <div class="row-head">
        <span>Связи</span>
        <button class="mini" @click="showConnect = !showConnect">связать с…</button>
      </div>
      <div v-if="showConnect" class="connect">
        <select v-model="connectTarget" class="input">
          <option :value="null" disabled>выбрать человека</option>
          <option v-for="o in others" :key="o.id" :value="o.id">{{ o.name }}</option>
        </select>
        <input v-model="connectLabel" class="input" placeholder="подпись (напр. познакомил на конфе)" />
        <button class="neon-btn" :disabled="!connectTarget" @click="addConnection">+</button>
      </div>
      <ul>
        <li v-for="c in personConnections" :key="c.id" class="cline">
          {{ otherName(c) }} <span v-if="c.label" class="lbl">— {{ c.label }}</span>
          <button class="mini" @click="connections.remove(c.id)">×</button>
        </li>
      </ul>
    </section>

    <div class="foot">
      <button class="neon-btn" @click="$emit('edit')">Редактировать</button>
      <button class="neon-btn ghost" @click="del">Удалить</button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";
import type { ContactMethod, Connection, Person } from "~/types";

const props = defineProps<{ person: Person }>();
const emit = defineEmits<{ (e: "close"): void; (e: "edit"): void; (e: "deleted"): void }>();

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();
const apiBase = useRuntimeConfig().public.apiBase;

const showConnect = ref(false);
const connectTarget = ref<number | null>(null);
const connectLabel = ref("");

const personConnections = computed(() => connections.forPerson(props.person.id));
const others = computed(() => people.people.filter((p) => p.id !== props.person.id));

function tagName(tid: number) { return tags.tags.find((t) => t.id === tid)?.name ?? ""; }
function otherName(c: Connection) {
  const otherId = c.from_person_id === props.person.id ? c.to_person_id : c.from_person_id;
  return people.byId(otherId)?.name ?? "?";
}
function contactHref(c: ContactMethod) {
  if (c.type === "phone") return `tel:${c.value}`;
  if (c.type === "email") return `mailto:${c.value}`;
  if (c.type === "telegram") return `https://t.me/${c.value.replace(/^@/, "")}`;
  if (c.type === "instagram") return `https://instagram.com/${c.value.replace(/^@/, "")}`;
  return c.value;
}
async function onAvatar(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) await people.uploadAvatar(props.person.id, file);
}
async function addConnection() {
  if (!connectTarget.value) return;
  await connections.create(props.person.id, connectTarget.value, connectLabel.value || null);
  connectTarget.value = null;
  connectLabel.value = "";
  showConnect.value = false;
}
async function del() {
  await people.remove(props.person.id);
  emit("deleted");
}
</script>

<style scoped>
.panel { position: absolute; top: 16px; right: 16px; bottom: 16px; width: 340px; z-index: 10; padding: 20px; overflow-y: auto; }
.close { position: absolute; top: 10px; right: 12px; background: transparent; border: none; color: var(--text-dim); font-size: 22px; cursor: pointer; }
.head { display: flex; gap: 12px; align-items: center; }
.avatar { width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; overflow: hidden; background: rgba(34,211,238,0.12); border: 1px solid var(--neon-cyan); cursor: pointer; font-size: 22px; }
.avatar img { width: 100%; height: 100%; object-fit: cover; }
h2 { margin: 0; font-size: 18px; }
.place { margin: 2px 0 0; color: var(--text-dim); font-size: 12px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
.chip { border-radius: 20px; padding: 3px 10px; font-size: 11px; }
.line { font-size: 14px; }
.contacts, .conns ul { list-style: none; padding: 0; margin: 10px 0; }
.contacts a { color: var(--neon-cyan); text-decoration: none; font-size: 13px; }
.notes { color: var(--text-dim); font-size: 13px; white-space: pre-wrap; }
.row-head { display: flex; justify-content: space-between; align-items: center; color: var(--text-dim); font-size: 12px; }
.connect { display: flex; flex-direction: column; gap: 6px; margin: 8px 0; }
.cline { display: flex; align-items: center; gap: 6px; font-size: 13px; padding: 3px 0; }
.lbl { color: var(--text-dim); }
.mini { background: transparent; border: 1px solid var(--panel-border); color: var(--text); border-radius: 8px; cursor: pointer; padding: 2px 8px; }
.foot { display: flex; gap: 8px; margin-top: 16px; }
.ghost { border-color: var(--panel-border); color: var(--text-dim); }
</style>
```

- [ ] **Step 3: Wire panel + add flow + geocode into `frontend/pages/index.vue`**

```vue
<template>
  <div class="app">
    <MapCanvas :pending-pin="pendingPin" @pin-click="onPinClick" @map-click="onMapClick" />

    <div class="topbar glass">
      <button class="neon-btn" @click="startAdd">+ человек</button>
      <div class="search">
        <input v-model="geoQuery" class="input" placeholder="поиск города…" @keyup.enter="runGeocode" />
        <ul v-if="geoResults.length" class="geo-list glass">
          <li v-for="(g, i) in geoResults" :key="i" @click="pickGeo(g)">{{ g.label }}</li>
        </ul>
      </div>
      <button class="neon-btn ghost" @click="logout">выйти</button>
    </div>

    <PersonForm
      v-if="formMode"
      :initial="editing"
      :lat="formLat"
      :lng="formLng"
      :place-label="formPlace"
      class="right-slot"
      @save="onSave"
      @cancel="closeForm"
    />
    <PersonPanel
      v-else-if="people.selected"
      :person="people.selected"
      class="right-slot"
      @close="people.select(null)"
      @edit="startEdit"
      @deleted="people.select(null)"
    />

    <LeftPanel @select="onPinClick" />
  </div>
</template>

<script setup lang="ts">
import MapCanvas from "~/components/MapCanvas.vue";
import PersonPanel from "~/components/PersonPanel.vue";
import PersonForm from "~/components/PersonForm.vue";
import LeftPanel from "~/components/LeftPanel.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";
import { useConnectionsStore } from "~/stores/connections";
import { api } from "~/lib/api";
import type { GeoResult, Person } from "~/types";

definePageMeta({ middleware: "auth" });

const people = usePeopleStore();
const tags = useTagsStore();
const connections = useConnectionsStore();
const auth = useAuthStore();

const pendingPin = ref<{ lat: number; lng: number } | null>(null);
const formMode = ref(false);
const editing = ref<Person | null>(null);
const formLat = ref(0);
const formLng = ref(0);
const formPlace = ref("");
const geoQuery = ref("");
const geoResults = ref<GeoResult[]>([]);

function onPinClick(id: number) {
  formMode.value = false;
  people.select(id);
}
function onMapClick(pos: { lat: number; lng: number }) {
  if (!formMode.value || editing.value) return;
  pendingPin.value = pos;
  formLat.value = pos.lat;
  formLng.value = pos.lng;
  formPlace.value = "";
}
function startAdd() {
  people.select(null);
  editing.value = null;
  formLat.value = 0; formLng.value = 0; formPlace.value = "";
  pendingPin.value = null;
  formMode.value = true;
}
function startEdit() {
  editing.value = people.selected;
  if (editing.value) { formLat.value = editing.value.lat; formLng.value = editing.value.lng; }
  formMode.value = true;
}
function closeForm() {
  formMode.value = false;
  editing.value = null;
  pendingPin.value = null;
}
async function onSave(payload: any) {
  if (editing.value) {
    await people.update(editing.value.id, payload);
    people.select(editing.value.id);
  } else {
    const p = await people.create(payload);
    people.select(p.id);
  }
  closeForm();
}
async function runGeocode() {
  if (!geoQuery.value.trim()) return;
  geoResults.value = await api<GeoResult[]>(`/geocode?q=${encodeURIComponent(geoQuery.value)}`, { token: auth.token });
}
function pickGeo(g: GeoResult) {
  pendingPin.value = { lat: g.lat, lng: g.lng };
  formLat.value = g.lat; formLng.value = g.lng; formPlace.value = g.label;
  formMode.value = true;
  editing.value = null;
  geoResults.value = [];
  geoQuery.value = g.label;
}
function logout() {
  auth.logout();
  navigateTo("/login");
}

onMounted(async () => {
  if (!auth.user) await auth.fetchMe().catch(() => auth.logout());
  await Promise.all([people.fetchAll(), tags.fetchAll(), connections.fetchAll()]);
});
</script>

<style scoped>
.app { position: fixed; inset: 0; overflow: hidden; }
.topbar { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); z-index: 20; display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; }
.search { position: relative; }
.geo-list { list-style: none; margin: 6px 0 0; padding: 6px; position: absolute; width: 320px; max-height: 240px; overflow-y: auto; }
.geo-list li { padding: 6px 8px; font-size: 12px; cursor: pointer; border-radius: 8px; }
.geo-list li:hover { background: rgba(34,211,238,0.1); }
.right-slot { }
.ghost { border-color: var(--panel-border); color: var(--text-dim); }
</style>
```

Note: `LeftPanel` is created in Task 16 — if executing strictly in order, temporarily comment its import+usage until Task 16, then re-enable. (Preferred: do Task 16 immediately after so the app compiles.)

- [ ] **Step 4: Manual verification**

With backend running and `npm run dev`: click "+ человек", click the map → temp pin + form; fill name + a telegram contact + pick/create a tag → save. Expected: pin appears in the tag's color, clicking it opens the card, contact link is clickable, "связать с…" creates a line to another person. Search a city → dropdown → pick → pending pin jumps there.

- [ ] **Step 5: Commit**

```bash
git add frontend/components/PersonPanel.vue frontend/components/PersonForm.vue frontend/pages/index.vue
git commit -m "feat(frontend): person card, add/edit form, geocode search, connections UI"
```

---

### Task 16: Left panel — search, tag filter, people list, upcoming birthdays

**Files:**
- Create: `frontend/components/LeftPanel.vue`, `frontend/components/UpcomingBirthdays.vue`

**Interfaces:**
- Consumes: `usePeopleStore`, `useTagsStore`, `useUpcomingBirthdays`, `types`.
- Produces:
  - `LeftPanel.vue` — search input bound to `people.search`; tag filter chips setting `people.activeTagId`; list of `people.filtered` (click emits `@select(id)`); embeds `UpcomingBirthdays`. Emits `@select(id: number)`.
  - `UpcomingBirthdays.vue` — shows top-5 nearest birthdays via `useUpcomingBirthdays(computed(() => people.people))`, each row clickable → emits `@select(id)`.

- [ ] **Step 1: Create `frontend/components/UpcomingBirthdays.vue`**

```vue
<template>
  <div class="bdays">
    <h3>Ближайшие ДР</h3>
    <p v-if="!upcoming.length" class="empty">пока нет дат</p>
    <ul>
      <li v-for="u in upcoming" :key="u.person.id" @click="$emit('select', u.person.id)">
        <span class="nm">{{ u.person.name }}</span>
        <span class="days">{{ u.daysUntil === 0 ? "сегодня!" : `через ${u.daysUntil} д.` }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { usePeopleStore } from "~/stores/people";
import { useUpcomingBirthdays } from "~/composables/useUpcomingBirthdays";

defineEmits<{ (e: "select", id: number): void }>();
const people = usePeopleStore();
const upcoming = useUpcomingBirthdays(computed(() => people.people), 5);
</script>

<style scoped>
.bdays { margin-top: 18px; }
h3 { font-size: 12px; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.08em; margin: 0 0 8px; }
ul { list-style: none; padding: 0; margin: 0; }
li { display: flex; justify-content: space-between; padding: 6px 8px; border-radius: 8px; cursor: pointer; font-size: 13px; }
li:hover { background: rgba(225,75,214,0.1); }
.days { color: var(--neon-magenta); font-size: 12px; }
.empty { color: var(--text-dim); font-size: 12px; }
</style>
```

- [ ] **Step 2: Create `frontend/components/LeftPanel.vue`**

```vue
<template>
  <aside class="glass panel">
    <input v-model="people.search" class="input" placeholder="поиск по имени…" />
    <div class="chips">
      <button class="chip" :class="{ active: people.activeTagId === null }" @click="people.activeTagId = null">все</button>
      <button
        v-for="t in tags.tags" :key="t.id" class="chip"
        :class="{ active: people.activeTagId === t.id }"
        :style="{ borderColor: t.color, color: people.activeTagId === t.id ? '#0a0e14' : t.color, background: people.activeTagId === t.id ? t.color : 'transparent' }"
        @click="people.activeTagId = t.id"
      >{{ t.name }}</button>
    </div>
    <ul class="list">
      <li v-for="p in people.filtered" :key="p.id" @click="$emit('select', p.id)">
        <span class="dot" :style="{ background: tags.colorFor(p.tag_ids[0]) }"></span>
        {{ p.name }}
      </li>
    </ul>
    <UpcomingBirthdays @select="(id) => $emit('select', id)" />
  </aside>
</template>

<script setup lang="ts">
import UpcomingBirthdays from "~/components/UpcomingBirthdays.vue";
import { usePeopleStore } from "~/stores/people";
import { useTagsStore } from "~/stores/tags";

defineEmits<{ (e: "select", id: number): void }>();
const people = usePeopleStore();
const tags = useTagsStore();
</script>

<style scoped>
.panel { position: absolute; top: 16px; left: 16px; bottom: 16px; width: 260px; z-index: 10; padding: 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { border: 1px solid var(--panel-border); border-radius: 20px; padding: 3px 10px; font-size: 11px; cursor: pointer; background: transparent; color: var(--text-dim); }
.chip.active { background: var(--neon-cyan); color: #0a0e14; border-color: var(--neon-cyan); }
.list { list-style: none; padding: 0; margin: 0; flex: 1; }
.list li { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 8px; cursor: pointer; font-size: 14px; }
.list li:hover { background: rgba(34,211,238,0.08); }
.dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
</style>
```

- [ ] **Step 3: Ensure `LeftPanel` import in `index.vue` is active** (uncomment if it was disabled in Task 15).

- [ ] **Step 4: Run the full frontend test suite**

Run: `cd frontend && npm test`
Expected: all specs PASS.

- [ ] **Step 5: Manual verification**

Reload `/`. Expected: left panel lists people; typing filters; tag chips filter; "ближайшие ДР" shows nearest birthdays sorted; clicking any entry opens that person's card.

- [ ] **Step 6: Commit**

```bash
git add frontend/components/LeftPanel.vue frontend/components/UpcomingBirthdays.vue frontend/pages/index.vue
git commit -m "feat(frontend): left panel with search, tag filter, list, upcoming birthdays"
```

---

### Task 17: Docker Compose (3 containers) + Dockerfiles

**Files:**
- Create: `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`
- Create: `backend/.dockerignore`, `frontend/.dockerignore`

**Interfaces:**
- Consumes: everything above.
- Produces: `docker compose up` bringing up `db` (Postgres 16 + named volume `postgres-data`), `backend` (uvicorn on :8000, `DATABASE_URL` → Postgres, `uploads` volume, `SECRET_KEY` env), `frontend` (Nuxt preview on :3000, `NUXT_PUBLIC_API_BASE` → backend). No secrets committed — `SECRET_KEY` read from env with a documented default warning.

- [ ] **Step 1: Create `backend/Dockerfile`**

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml .
RUN pip install --no-cache-dir . && pip install --no-cache-dir psycopg2-binary
COPY app ./app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

- [ ] **Step 2: Create `backend/.dockerignore`**

```
tests/
__pycache__/
*.pyc
.env
uploads/
network_map.db
```

- [ ] **Step 3: Create `frontend/Dockerfile`**

```dockerfile
FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-slim
WORKDIR /app
COPY --from=build /app/.output ./.output
EXPOSE 3000
ENV NITRO_HOST=0.0.0.0 NITRO_PORT=3000
CMD ["node", ".output/server/index.mjs"]
```

Note: with `ssr: false` Nuxt still builds a Nitro server that serves the SPA; `node .output/server/index.mjs` is correct.

- [ ] **Step 4: Create `frontend/.dockerignore`**

```
node_modules/
.nuxt/
.output/
dist/
```

- [ ] **Step 5: Create `docker-compose.yml`**

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: netmap
      POSTGRES_PASSWORD: netmap
      POSTGRES_DB: netmap
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U netmap"]
      interval: 5s
      timeout: 3s
      retries: 5

  backend:
    build: ./backend
    environment:
      DATABASE_URL: postgresql+psycopg2://netmap:netmap@db:5432/netmap
      SECRET_KEY: ${SECRET_KEY:-change-me-in-production}
      CORS_ORIGINS: '["http://localhost:3000"]'
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "8000:8000"
    volumes:
      - uploads:/app/uploads

  frontend:
    build: ./frontend
    environment:
      NUXT_PUBLIC_API_BASE: http://localhost:8000
    depends_on:
      - backend
    ports:
      - "3000:3000"

volumes:
  postgres-data:
  uploads:
```

Note: `Settings.cors_origins` is a `list[str]`; pydantic-settings parses the JSON-array env string `CORS_ORIGINS`. Confirm `config.py` field name matches env (`cors_origins` ← `CORS_ORIGINS`).

- [ ] **Step 6: Verify compose config parses**

Run: `docker compose config`
Expected: prints merged config with no errors. (Full `docker compose up --build` optional if Docker available — verify `db` healthy, backend `/health` returns ok at `localhost:8000/health`, frontend loads at `localhost:3000`.)

- [ ] **Step 7: Commit**

```bash
git add docker-compose.yml backend/Dockerfile backend/.dockerignore frontend/Dockerfile frontend/.dockerignore
git commit -m "feat(infra): docker-compose with backend, frontend, postgres"
```

---

## Self-Review

**1. Spec coverage:**

| Spec section | Task(s) |
|---|---|
| Multi-user + auth (argon2, JWT) | 3, 4 |
| Three containers (docker-compose) | 17 |
| Backend: FastAPI + SQLModel | 1, 2 |
| Geocoding via backend proxy (Nominatim, cache) | 10 |
| SQLModel Postgres↔SQLite portability | 2, conftest (SQLite tests), 17 (Postgres prod) |
| Owner isolation | 5, 6, 8, 9 (checks) + 6 (dedicated tests) |
| User / Person / ContactMethod / Tag / PersonTag / Connection models | 2 |
| Auth API (register/login/me) | 4 |
| People API (CRUD + avatar) | 5, 7 |
| Tags API | 8 |
| Connections API | 9 |
| Geocode API | 10 |
| Frontend: Nuxt + Pinia + Leaflet dark | 11, 12, 13, 14 |
| Pins colored by first tag | 14 |
| Right panel person card (contacts clickable, birthday, notes, tags, connections) | 15 |
| Add person via map click OR city search | 15 |
| Connections UI (lines + "связать с…") | 14 (lines), 15 (action) |
| Left panel (search, tag filter, list, upcoming birthdays) | 16 |
| Auth pages (dark style) | 12 |
| Design language (cyberpunk, glass, sparse neon) | 11 (tokens), applied 12/15/16 |
| Backend tests (auth, CRUD, isolation, geocode mock) | 4, 5, 6, 8, 9, 10 |
| Frontend tests (Pinia store, form/logic) | 12, 13 |

All spec sections map to tasks. In-scope. Out-of-scope items (email/push, public sharing, contact import, native mobile) are correctly absent.

**2. Placeholder scan:** No "TBD"/"add error handling"/"similar to Task N". Every code step shows full code. The only forward references are explicitly-flagged compile-order notes (LeftPanel in Task 15 → resolved in Task 16), not missing content.

**3. Type consistency:** `PersonOut`/`PersonIn`/`PersonUpdate`, `_person_out`, `_owned_person`, `colorFor`, `byId`, `filtered`, `forPerson`, `nextBirthday`, `useUpcomingBirthdays`, `api<T>` signatures are consistent across backend routers, frontend stores, and components. `contacts` shape (`{type, value, label}`) matches between form payload, `PersonIn`, and `ContactMethod`. `cors_origins`/`CORS_ORIGINS` alignment noted in Task 17.

---

## Notes for the executor

- Run backend tests from `backend/` (`python -m pytest`), frontend tests from `frontend/` (`npm test`).
- `email-validator` is required by `EmailStr` — added in Task 4 Step 1 note; ensure it's in `pyproject.toml` before running auth tests.
- Tasks 14–16 have manual verification instead of unit tests (Leaflet/DOM-heavy); the testable logic (birthday math, filtering, auth) is covered by Vitest in Tasks 12–13.
- Commit after every task. Each task leaves the tree in a working, testable state.
