from datetime import datetime, timezone


SUITE_WEIGHT = {"P0": 3.0, "P1": 2.0, "P2": 1.0}
PRIORITY_THRESHOLDS = [
    (0.75, "P0"),
    (0.50, "P1"),
    (0.25, "P2"),
    (0.00, "P3"),
]
FLAKY_MIN_RATE = 0.2
FLAKY_MAX_RATE = 0.8
FLAKY_MIN_RUNS = 3


def compute_priority_score(
    occurrence_count: int,
    suite_priority: str,
    last_seen_at: datetime,
    affected_runs_count: int,
    total_runs_with_group: int,
) -> float:
    """
    priority_score = (
        occurrence_weight × 0.35
        + suite_weight    × 0.25
        + recency_score   × 0.25
        + consistency     × 0.15
    )
    Each component is normalized 0.0 – 1.0 before weighting.
    """
    # Occurrence: log-scale, cap at 50 cases = max score
    occ = min(occurrence_count / 50.0, 1.0)

    # Suite weight
    raw_suite = SUITE_WEIGHT.get(suite_priority, 1.0)
    suite = (raw_suite - 1.0) / 2.0  # maps 1→0, 2→0.5, 3→1.0

    # Recency: 1.0 if seen today, decays to 0.0 after 30 days
    now = datetime.now(timezone.utc)
    if last_seen_at.tzinfo is None:
        last_seen_at = last_seen_at.replace(tzinfo=timezone.utc)
    days_ago = (now - last_seen_at).days
    recency = max(1.0 - (days_ago / 30.0), 0.0)

    # Consistency: how reliably does this group appear across runs
    if total_runs_with_group > 0:
        consistency = min(affected_runs_count / total_runs_with_group, 1.0)
    else:
        consistency = 0.0

    score = (occ * 0.35) + (suite * 0.25) + (recency * 0.25) + (consistency * 0.15)
    return round(score, 4)


def score_to_priority(
    score: float,
    flakiness_score: float | None,
    total_runs: int,
) -> str:
    """Convert numeric score to P0/P1/P2/P3/Flaky label."""
    if (
        flakiness_score is not None
        and total_runs >= FLAKY_MIN_RUNS
        and FLAKY_MIN_RATE <= flakiness_score <= FLAKY_MAX_RATE
    ):
        return "Flaky"

    for threshold, label in PRIORITY_THRESHOLDS:
        if score >= threshold:
            return label

    return "P3"
