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
