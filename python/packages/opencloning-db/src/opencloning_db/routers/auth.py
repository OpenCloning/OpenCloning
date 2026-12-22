"""Current user endpoint, and guest accounts for public demo instances."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from opencloning_db.apimodels import GuestToken, UserPublic
from opencloning_db.auth.oidc import create_guest_token
from opencloning_db.auth.provisioning import create_guest_user
from opencloning_db.config import Config, get_config
from opencloning_db.deps import get_current_user, get_db
from opencloning_db.models import User

router = APIRouter(prefix='/auth', tags=['auth'])


@router.get('/me', response_model=UserPublic)
def read_me(
    current_user: Annotated[User, Depends(get_current_user)],
) -> UserPublic:
    return UserPublic(
        id=current_user.id,
        email=current_user.email,
        display_name=current_user.display_name,
        is_instance_admin=current_user.is_instance_admin,
    )


@router.post('/guest', response_model=GuestToken)
def create_guest(
    config: Annotated[Config, Depends(get_config)],
    session: Annotated[Session, Depends(get_db)],
) -> GuestToken:
    """Create a guest user with a demo workspace, and return its token (only in guest mode)."""
    # Not async: filling the workspace takes a while, so it must run in a thread, not on the event loop
    if not config.oidc_config.guest_mode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Not Found')
    identity = create_guest_user(session, config)
    return GuestToken(token=create_guest_token(identity, config.oidc_config))
