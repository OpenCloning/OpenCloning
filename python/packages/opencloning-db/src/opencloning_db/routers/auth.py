"""Current user endpoint, and guest accounts for public demo instances."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from opencloning_db.apimodels import GuestToken, UserPublic
from opencloning_db.auth.oidc import create_guest_token
from opencloning_db.config import Config, get_config
from opencloning_db.deps import get_current_user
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
def create_guest(config: Annotated[Config, Depends(get_config)]) -> GuestToken:
    """Token for a new guest user (only in guest mode). The user and its demo workspace are created on first use."""
    if not config.oidc_config.guest_mode:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Not Found')
    return GuestToken(token=create_guest_token(config.oidc_config))
