from fastapi import APIRouter, Depends

from backend.app.security.supabase_auth import CurrentUser, current_user

router = APIRouter()


@router.get("/verify")
def verify(user: CurrentUser = Depends(current_user)):
    """Who the server thinks you are. Used to check the Supabase JWT setup end to end."""
    return {"user_id": user.id, "email": user.email, "role": user.role}
