from celery import Celery
from celery.schedules import crontab

from app.config import settings

celery_app = Celery(
    "test_insight",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=["app.tasks.ingest", "app.tasks.maintenance"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
    task_routes={
        "app.tasks.ingest.*": {"queue": "ingest"},
        "app.tasks.maintenance.*": {"queue": "celery"},
    },
    beat_schedule={
        "retention-daily": {
            "task": "app.tasks.maintenance.retention_sweep",
            "schedule": crontab(hour=3, minute=0),
            "options": {"expires": 3600},
        },
    },
)
