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
