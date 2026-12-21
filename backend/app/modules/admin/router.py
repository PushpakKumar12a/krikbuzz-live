from fastapi import APIRouter, Depends, HTTPException

from app.modules.auth.dependencies import require_admin

router = APIRouter(tags=["admin"], dependencies=[Depends(require_admin)])


@router.post("/api/matches/{match_id}/simulate")
async def simulate(match_id: str) -> None:
    # Phase 2.2 supplies the simulator. Never acknowledge an action that did not run.
    raise HTTPException(status_code=501, detail="Simulation is not available yet")
