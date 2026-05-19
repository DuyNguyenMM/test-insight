from __future__ import annotations

import json
import logging

from app.config import settings

logger = logging.getLogger(__name__)

CLASSIFICATION_VALUES = ["app_bug", "test_bug", "env_issue", "flaky", "data_issue", "unknown"]


def _get_client():
    from openai import OpenAI
    return OpenAI(api_key=settings.openai_api_key)


def analyze_failure_group(
    sample_messages: list[str],
    suite_name: str,
    stack_trace: str | None = None,
) -> dict:
    """
    Send top sample_messages to GPT and return:
    {
        "classification": "app_bug" | "test_bug" | "env_issue" | "flaky" | "data_issue" | "unknown",
        "ai_summary": "<2-sentence plain-English root cause>",
        "fix_suggestion": "<3-5 bullet points on how to fix>"
    }
    Returns a safe default dict on any error.
    """
    if not settings.openai_api_key:
        return _empty_analysis()

    messages_text = "\n---\n".join(sample_messages[:5])
    stack_text = f"\n\nStack trace sample:\n{stack_trace}" if stack_trace else ""

    prompt = f"""You are a test automation expert analyzing automated test failures.

Suite: {suite_name}

Error messages (up to 5 samples):
{messages_text}{stack_text}

Respond ONLY with a JSON object with these exact keys:
- "classification": one of {CLASSIFICATION_VALUES}
- "ai_summary": 1-2 sentences explaining the root cause in plain English
- "fix_suggestion": a string with 3-5 bullet points (use \\n• prefix for each)

JSON only, no markdown, no extra text."""

    try:
        client = _get_client()
        response = client.chat.completions.create(
            model=settings.openai_model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2,
            max_tokens=400,
            response_format={"type": "json_object"},
        )
        raw = response.choices[0].message.content or "{}"
        result = json.loads(raw)
        if result.get("classification") not in CLASSIFICATION_VALUES:
            result["classification"] = "unknown"
        return result
    except Exception as e:
        logger.warning("AI analysis failed: %s", e)
        return _empty_analysis()


def generate_run_summary(
    run_name: str,
    total: int,
    passed: int,
    failed: int,
    top_groups: list[dict],
) -> str:
    """
    Generate a 5-bullet executive summary for a completed test run.
    Returns an empty string on error.
    """
    if not settings.openai_api_key:
        return ""

    groups_text = "\n".join(
        f"- [{g.get('priority', 'P3')}] {g.get('sample_message', '')[:120]} ({g.get('count', 0)} cases)"
        for g in top_groups[:5]
    )
    pass_rate = round(passed / total * 100, 1) if total else 0

    prompt = f"""You are a QA lead summarizing a test run for stakeholders.

Run: {run_name}
Results: {total} total, {passed} passed ({pass_rate}%), {failed} failed

Top failure groups:
{groups_text}

Write a 5-bullet executive summary. Be concise, factual, and actionable.
Start each bullet with •"""

    try:
        client = _get_client()
        response = client.chat.completions.create(
            model=settings.openai_model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3,
            max_tokens=300,
        )
        return response.choices[0].message.content or ""
    except Exception as e:
        logger.warning("Run summary generation failed: %s", e)
        return ""


def get_embedding(text: str) -> list[float] | None:
    """Get text embedding vector for semantic similarity clustering."""
    if not settings.openai_api_key:
        return None
    try:
        client = _get_client()
        response = client.embeddings.create(
            model=settings.openai_embedding_model,
            input=text[:8000],
        )
        return response.data[0].embedding
    except Exception as e:
        logger.warning("Embedding generation failed: %s", e)
        return None


def _empty_analysis() -> dict:
    return {"classification": "unknown", "ai_summary": None, "fix_suggestion": None}
