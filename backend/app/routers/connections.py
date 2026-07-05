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
