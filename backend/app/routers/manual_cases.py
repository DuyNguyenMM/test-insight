"""Manual test case folders + cases; CSV/XLSX import with column mapping."""

from __future__ import annotations

import csv
import io
import json
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from openpyxl import load_workbook
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.project_access import require_project_role
from app.database import get_db
from app.models.manual_case_folder import ManualCaseFolder, ManualTestCase
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.manual_case import (
    ManualCaseFolderCreate,
    ManualCaseFolderOut,
    ManualImportColumnMap,
    ManualImportPreviewOut,
    ManualImportResult,
    ManualTestCaseCreate,
    ManualTestCaseOut,
    ManualTestCasePatch,
)

router = APIRouter(prefix="/projects/{project_id}/manual", tags=["manual-cases"])

_PRIORITY_SET = frozenset({"high", "medium", "low"})
_STATUS_SET = frozenset({"draft", "official"})


def _normalize_path(raw: str) -> str:
    p = raw.strip().replace("\\", "/").strip("/")
    while "//" in p:
        p = p.replace("//", "/")
    if not p:
        raise HTTPException(status_code=400, detail="Folder path cannot be empty")
    for seg in p.split("/"):
        if not seg or seg in (".", ".."):
            raise HTTPException(status_code=400, detail=f"Invalid folder path: {raw!r}")
    return p


def _ensure_folder_chain(db: Session, project_id: uuid.UUID, full_path: str) -> ManualCaseFolder:
    path = _normalize_path(full_path)
    parts = path.split("/")
    prefix: list[str] = []
    last: ManualCaseFolder | None = None
    for part in parts:
        prefix.append(part)
        segment = "/".join(prefix)
        row = (
            db.query(ManualCaseFolder)
            .filter(ManualCaseFolder.project_id == project_id, ManualCaseFolder.path == segment)
            .first()
        )
        if not row:
            row = ManualCaseFolder(project_id=project_id, path=segment)
            db.add(row)
            db.flush()
        last = row
    assert last is not None
    return last


def _parse_priority(val: str | None) -> str:
    if not val or not str(val).strip():
        return "medium"
    s = str(val).strip().lower()
    return s if s in _PRIORITY_SET else "medium"


def _parse_status(val: str | None) -> str:
    if not val or not str(val).strip():
        return "draft"
    s = str(val).strip().lower()
    if s in ("official", "ofical", "formal"):  # tolerate typo
        return "official"
    if s == "draft":
        return "draft"
    return "draft"


def _read_table_from_upload(upload: UploadFile) -> tuple[list[str], list[dict[str, str | None]]]:
    name = (upload.filename or "").lower()
    raw = upload.file.read()
    upload.file.seek(0)

    if name.endswith(".csv"):
        text = raw.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        headers = reader.fieldnames or []
        headers = [h or "" for h in headers]
        rows: list[dict[str, str | None]] = []
        for row in reader:
            rows.append({k: (str(v).strip() if v is not None and str(v).strip() != "" else None) for k, v in row.items()})
        return list(headers), rows

    if name.endswith(".xlsx"):
        bio = io.BytesIO(raw)
        wb = load_workbook(bio, read_only=True, data_only=True)
        try:
            ws = wb.active
            it = ws.iter_rows(values_only=True)
            header_row = next(it, None)
            if not header_row:
                return [], []
            headers = [str(c).strip() if c is not None else "" for c in header_row]
            rows = []
            for row in it:
                d: dict[str, str | None] = {}
                for i, h in enumerate(headers):
                    if not h:
                        continue
                    cell = row[i] if i < len(row) else None
                    d[h] = str(cell).strip() if cell is not None and str(cell).strip() != "" else None
                if any(v for v in d.values()):
                    rows.append(d)
            return headers, rows
        finally:
            wb.close()

    raise HTTPException(status_code=400, detail="Unsupported file type. Use .csv or .xlsx")


@router.get("/folders", response_model=list[ManualCaseFolderOut])
def list_folders(
    project_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")
    folders = (
        db.query(ManualCaseFolder)
        .filter(ManualCaseFolder.project_id == project_id)
        .order_by(ManualCaseFolder.path)
        .all()
    )
    out: list[ManualCaseFolderOut] = []
    for folder in folders:
        cnt = (
            db.query(func.count(ManualTestCase.id)).filter(ManualTestCase.folder_id == folder.id).scalar()
            or 0
        )
        out.append(
            ManualCaseFolderOut(
                id=folder.id,
                project_id=folder.project_id,
                path=folder.path,
                case_count=int(cnt),
            )
        )
    return out


@router.post("/folders", response_model=ManualCaseFolderOut)
def create_folder(
    project_id: uuid.UUID,
    body: ManualCaseFolderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "editor")
    folder = _ensure_folder_chain(db, project_id, body.path)
    db.commit()
    db.refresh(folder)
    cnt = db.query(func.count(ManualTestCase.id)).filter(ManualTestCase.folder_id == folder.id).scalar() or 0
    return ManualCaseFolderOut(
        id=folder.id, project_id=folder.project_id, path=folder.path, case_count=int(cnt)
    )


@router.delete("/folders/{folder_id}", status_code=204)
def delete_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "editor")
    folder = (
        db.query(ManualCaseFolder)
        .filter(ManualCaseFolder.id == folder_id, ManualCaseFolder.project_id == project_id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")
    base = folder.path
    sub_folders = (
        db.query(ManualCaseFolder)
        .filter(
            ManualCaseFolder.project_id == project_id,
            or_(ManualCaseFolder.path == base, ManualCaseFolder.path.startswith(base + "/")),
        )
        .order_by(ManualCaseFolder.path.desc())
        .all()
    )
    ids = [f.id for f in sub_folders]
    if ids:
        db.query(ManualTestCase).filter(ManualTestCase.folder_id.in_(ids)).delete(synchronize_session=False)
    for f in sub_folders:
        db.delete(f)
    db.commit()
    return None


@router.get("/cases", response_model=PaginatedResponse[ManualTestCaseOut])
def list_cases(
    project_id: uuid.UUID,
    folder_id: uuid.UUID | None = None,
    page: int = 1,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")
    q = db.query(ManualTestCase).filter(ManualTestCase.project_id == project_id)
    if folder_id:
        q = q.filter(ManualTestCase.folder_id == folder_id)
    total = q.count()
    rows = q.order_by(ManualTestCase.created_at.desc()).offset((page - 1) * limit).limit(limit).all()
    return PaginatedResponse(items=rows, total=total, page=page, limit=limit)


@router.post("/cases", response_model=ManualTestCaseOut)
def create_case(
    project_id: uuid.UUID,
    body: ManualTestCaseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "editor")
    folder = (
        db.query(ManualCaseFolder)
        .filter(ManualCaseFolder.id == body.folder_id, ManualCaseFolder.project_id == project_id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found for this project")
    if body.priority not in _PRIORITY_SET:
        raise HTTPException(status_code=400, detail="priority must be high, medium, or low")
    if body.status not in _STATUS_SET:
        raise HTTPException(status_code=400, detail="status must be draft or official")
    row = ManualTestCase(
        project_id=project_id,
        folder_id=body.folder_id,
        name=body.name,
        pre_condition=body.pre_condition,
        test_data=body.test_data,
        steps=body.steps,
        expected_result=body.expected_result,
        priority=body.priority,
        status=body.status,
        created_by=current_user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.patch("/cases/{case_id}", response_model=ManualTestCaseOut)
def patch_case(
    project_id: uuid.UUID,
    case_id: uuid.UUID,
    body: ManualTestCasePatch,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "editor")
    row = (
        db.query(ManualTestCase)
        .filter(ManualTestCase.id == case_id, ManualTestCase.project_id == project_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Manual test case not found")
    data = body.model_dump(exclude_unset=True)
    if "priority" in data and data["priority"] is not None and data["priority"] not in _PRIORITY_SET:
        raise HTTPException(status_code=400, detail="priority must be high, medium, or low")
    if "status" in data and data["status"] is not None and data["status"] not in _STATUS_SET:
        raise HTTPException(status_code=400, detail="status must be draft or official")
    if "folder_id" in data and data["folder_id"]:
        nf = (
            db.query(ManualCaseFolder)
            .filter(ManualCaseFolder.id == data["folder_id"], ManualCaseFolder.project_id == project_id)
            .first()
        )
        if not nf:
            raise HTTPException(status_code=404, detail="Target folder not found")
    for k, v in data.items():
        setattr(row, k, v)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/cases/{case_id}", status_code=204)
def delete_case(
    project_id: uuid.UUID,
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "editor")
    row = (
        db.query(ManualTestCase)
        .filter(ManualTestCase.id == case_id, ManualTestCase.project_id == project_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Manual test case not found")
    db.delete(row)
    db.commit()
    return None


@router.post("/import/preview", response_model=ManualImportPreviewOut)
def import_preview(
    project_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")
    headers, rows = _read_table_from_upload(file)
    sample = []
    for r in rows[:5]:
        sample.append({k: r.get(k) for k in headers if k})
    return ManualImportPreviewOut(headers=headers, sample_rows=sample)


@router.post("/import", response_model=ManualImportResult)
def import_cases(
    project_id: uuid.UUID,
    folder_id: uuid.UUID = Form(...),
    column_map_json: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "editor")
    folder = (
        db.query(ManualCaseFolder)
        .filter(ManualCaseFolder.id == folder_id, ManualCaseFolder.project_id == project_id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")

    try:
        cmap = ManualImportColumnMap.model_validate(json.loads(column_map_json))
    except (json.JSONDecodeError, ValueError) as e:
        raise HTTPException(status_code=400, detail=f"Invalid column_map_json: {e}") from e

    headers, rows = _read_table_from_upload(file)

    def cell(row: dict[str, str | None], header_label: str | None) -> str | None:
        if not header_label or header_label not in row:
            return None
        v = row.get(header_label)
        return v if v else None

    created = 0
    skipped = 0
    errors: list[str] = []
    for i, row in enumerate(rows, start=2):
        name_val = cell(row, cmap.name)
        if not name_val:
            skipped += 1
            continue
        try:
            m = ManualTestCase(
                project_id=project_id,
                folder_id=folder_id,
                name=name_val[:512],
                pre_condition=cell(row, cmap.pre_condition),
                test_data=cell(row, cmap.test_data),
                steps=cell(row, cmap.steps),
                expected_result=cell(row, cmap.expected_result),
                priority=_parse_priority(cell(row, cmap.priority)),
                status=_parse_status(cell(row, cmap.status)),
                created_by=current_user.id,
            )
            db.add(m)
            created += 1
        except Exception as ex:  # noqa: BLE001
            errors.append(f"Row {i}: {ex}")
            skipped += 1
    db.commit()
    return ManualImportResult(created_count=created, skipped_count=skipped, errors=errors[:50])
