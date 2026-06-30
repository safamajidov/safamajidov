"""Pagination + search helpers for list endpoints.
Usage:
    skip, limit, q = parse_paging(request)
    pipeline_or_filter = build_filter(q, ["asset_id", "description"])
    items = await db.assets.find(filter).skip(skip).limit(limit).to_list(limit)
    total = await db.assets.count_documents(filter)
"""
import re
from typing import List, Optional


def parse_paging(query_params) -> tuple:
    """Returns (skip, limit, q). limit is capped to 500."""
    try:
        skip = max(0, int(query_params.get("skip", 0)))
    except (ValueError, TypeError):
        skip = 0
    try:
        limit = int(query_params.get("limit", 100))
    except (ValueError, TypeError):
        limit = 100
    limit = max(1, min(limit, 500))
    q = (query_params.get("q") or "").strip()
    # Clamp q length to mitigate regex DoS via pathological inputs
    if len(q) > 64:
        q = q[:64]
    return skip, limit, q


def build_filter(q: str, fields: List[str], base: Optional[dict] = None) -> dict:
    """Build a Mongo filter with a case-insensitive search across `fields`.
    If `q` is empty, returns `base` (or empty dict)."""
    base = dict(base or {})
    if not q:
        return base
    escaped = re.escape(q)
    or_clauses = [{f: {"$regex": escaped, "$options": "i"}} for f in fields]
    if "$or" in base:
        base = {"$and": [base, {"$or": or_clauses}]}
    else:
        base["$or"] = or_clauses
    return base
