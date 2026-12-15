from fastapi import APIRouter

router = APIRouter()

@router.get("/")
def list_places():
    return {"message": "Place discovery endpoint placeholder", "items": []}
