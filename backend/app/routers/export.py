import csv
import io
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.project_access import require_project_role
from app.database import get_db
from app.models.failure_group import FailureGroup
from app.models.run_failure_stat import RunFailureStat
from app.models.test_run import TestRun
from app.models.user import User

router = APIRouter()


@router.get("/csv/{run_id}")
def export_csv(
    run_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(TestRun).filter(TestRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")

    require_project_role(db, current_user, run.project_id, "viewer")

    stats = (
        db.query(FailureGroup, RunFailureStat.count)
        .join(RunFailureStat, RunFailureStat.failure_group_id == FailureGroup.id)
        .filter(RunFailureStat.run_id == run_id)
        .order_by(RunFailureStat.count.desc())
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Priority", "Count", "Classification", "Status",
        "Error Message", "AI Summary", "Fix Suggestion", "Notes", "JIRA"
    ])
    for group, count in stats:
        tickets = ", ".join(t.ticket_key for t in group.tickets)
        writer.writerow([
            group.priority, count, group.classification or "",
            group.status, group.sample_message[:200],
            group.ai_summary or "", group.fix_suggestion or "",
            group.notes or "", tickets,
        ])

    output.seek(0)
    filename = f"triage_{run.name or run_id}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
