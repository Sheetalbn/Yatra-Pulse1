from fastapi import APIRouter, Depends

from backend.app.services.grounded import SummaryRequest, summarize
from backend.app.services.ratelimit import limit

router = APIRouter()


@router.post("/summary", dependencies=[Depends(limit("access_summary", 60, 3600))])
def access_summary(req: SummaryRequest):
    """Grounded summary of accessibility reports for one place (plan §6.2). Until reports are stored on
    the server, the app sends the reports it holds; the answer cites report ids and dates and always
    returns the structured facts beside the summary."""
    return summarize(req)
