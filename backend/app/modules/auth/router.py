from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.modules.auth.dependencies import check_attempts, current_user, get_auth_service
from app.modules.auth.schemas import AuthResponse, Login, Profile, Signup
from app.modules.auth.service import AuthService


def prevent_caching(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/auth", tags=["auth"], dependencies=[Depends(prevent_caching)])
Service = Annotated[AuthService, Depends(get_auth_service)]


@router.post("/signup", dependencies=[Depends(check_attempts)])
async def signup(credentials: Signup, service: Service) -> AuthResponse:
    return await service.authenticate(credentials)


@router.post("/login", dependencies=[Depends(check_attempts)])
async def login(credentials: Login, service: Service) -> AuthResponse:
    return await service.authenticate(credentials)


@router.get("/me")
async def me(user: Annotated[Profile, Depends(current_user)]) -> Profile:
    return user
