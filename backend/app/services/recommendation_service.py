import asyncio
import json
import math
import re
import uuid
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.book import Book
from app.models.reading import Bookmark
from app.models.preferences import UserPreferences
from app.models.publication import PublishedEdition
from app.models.recommendations import UserGenrePreference, UserInteraction
from app.models.review import Review
from app.schemas.library import LibraryBookItemOut
from app.schemas.recommendations import (
    GenrePreferencesUpdateRequest,
    InteractionCreateRequest,
    RecommendedBookOut,
)

_INTERACTION_WEIGHTS = {
    "view": 1.0,
    "read_start": 2.5,
    "bookmark": 3.0,
    "favourite": 4.0,
    "read_complete": 5.0,
}


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]{3,}", text.lower())}


def _edition_tokens(ed: PublishedEdition) -> set[str]:
    desc = str(ed.snapshot.get("description", ""))
    tags_text = " ".join(str(t) for t in (ed.tags or []))
    return _tokens(f"{ed.title} {ed.genre} {ed.author_name} {tags_text} {desc}")


_GENRE_ALIASES = {
    "sci-fi": "science fiction",
    "scifi": "science fiction",
    "historical": "historical fiction",
    "literary": "literary fiction",
    "philosophical": "philosophy",
}

_RELATED_GENRES: dict[str, set[str]] = {
    "mystery": {"thriller", "horror", "science fiction"},
    "thriller": {"mystery", "horror", "dystopian"},
    "horror": {"mystery", "thriller", "fantasy"},
    "drama": {"literary fiction", "historical fiction", "romance"},
    "literary fiction": {"drama", "historical fiction", "philosophy"},
    "historical fiction": {"literary fiction", "drama", "romance"},
    "romance": {"drama", "historical fiction", "literary fiction"},
    "science fiction": {"dystopian", "fantasy", "mystery", "thriller"},
    "dystopian": {"science fiction", "thriller", "philosophy"},
    "fantasy": {"adventure", "science fiction", "horror"},
    "philosophy": {"literary fiction", "dystopian"},
}


def _norm_genre(genre: str) -> str:
    cleaned = genre.strip().lower()
    return _GENRE_ALIASES.get(cleaned, cleaned)


def _latest_editions(db: Session) -> list[PublishedEdition]:
    ranked = (
        select(
            PublishedEdition.id.label("edition_id"),
            func.row_number()
            .over(
                partition_by=PublishedEdition.book_id,
                order_by=PublishedEdition.version.desc(),
            )
            .label("rn"),
        )
        .subquery()
    )
    return list(
        db.scalars(
            select(PublishedEdition)
            .join(Book, Book.id == PublishedEdition.book_id)
            .where(
                Book.status == "published",
                PublishedEdition.id.in_(
                    select(ranked.c.edition_id).where(ranked.c.rn == 1)
                ),
            )
        ).all()
    )


def _ratings_map(
    db: Session, book_ids: list[uuid.UUID]
) -> dict[uuid.UUID, tuple[float | None, int]]:
    if not book_ids:
        return {}
    rows = db.execute(
        select(Review.book_id, func.avg(Review.rating), func.count(Review.id))
        .where(Review.book_id.in_(book_ids))
        .group_by(Review.book_id)
    ).all()
    return {
        b_id: (round(float(avg_v), 2) if avg_v is not None else None, int(cnt))
        for b_id, avg_v, cnt in rows
    }


def _to_library_item(
    ed: PublishedEdition, ratings: dict[uuid.UUID, tuple[float | None, int]]
) -> LibraryBookItemOut:
    avg_r, cnt = ratings.get(ed.book_id, (None, 0))
    return LibraryBookItemOut(
        id=ed.book_id,
        title=ed.title,
        author_id=uuid.UUID(ed.snapshot["author_id"]),
        author_name=ed.author_name,
        genre=ed.genre,
        description=str(ed.snapshot.get("description", "")),
        cover_url=ed.cover_url,
        tags=list(ed.tags or []),
        font_family=ed.font_family or "Lora",
        version=ed.version,
        published_at=ed.published_at,
        average_rating=avg_r,
        review_count=cnt,
    )


def get_genre_preferences(db: Session, user_id: uuid.UUID) -> list[str]:
    from app.models.user import User

    rows = list(
        db.scalars(
            select(UserGenrePreference.genre)
            .where(UserGenrePreference.user_id == user_id)
            .order_by(UserGenrePreference.genre.asc())
        ).all()
    )
    if rows:
        return rows
    user = db.get(User, user_id)
    return list(user.preferred_genres or []) if user else []


def set_genre_preferences(
    db: Session, user_id: uuid.UUID, payload: GenrePreferencesUpdateRequest
) -> list[str]:
    from app.models.user import User

    db.query(UserGenrePreference).filter(
        UserGenrePreference.user_id == user_id
    ).delete()
    clean_genres: list[str] = []
    seen: set[str] = set()
    for g in payload.genres:
        norm = g.strip()
        if norm and norm.lower() not in seen:
            seen.add(norm.lower())
            clean_genres.append(norm)
            db.add(UserGenrePreference(user_id=user_id, genre=norm))
    user = db.get(User, user_id)
    if user is not None:
        user.preferred_genres = clean_genres
    db.commit()
    return clean_genres


def record_interaction(
    db: Session, user_id: uuid.UUID, payload: InteractionCreateRequest
) -> None:
    prefs = db.get(UserPreferences, user_id)
    if prefs is not None and not prefs.allow_recommendations:
        return
    exists = db.scalar(
        select(PublishedEdition.id)
        .where(PublishedEdition.book_id == payload.book_id)
        .limit(1)
    )
    if exists is None:
        raise NotFound("Published book not found")
    db.add(
        UserInteraction(
            user_id=user_id,
            book_id=payload.book_id,
            interaction_type=payload.interaction_type,
            weight=_INTERACTION_WEIGHTS[payload.interaction_type],
        )
    )
    db.commit()


def get_recommendations_for_user(
    db: Session, user_id: uuid.UUID, limit: int = 10
) -> list[RecommendedBookOut]:
    editions = _latest_editions(db)
    if not editions:
        return []

    ratings = _ratings_map(db, [ed.book_id for ed in editions])
    prefs = db.get(UserPreferences, user_id)
    allow_personalization = prefs.allow_recommendations if prefs else True

    if not allow_personalization:
        # Privacy opt-out: non-personalized quality ranking only
        scored = []
        for ed in editions:
            avg_r, cnt = ratings.get(ed.book_id, (None, 0))
            quality = (avg_r or 3.5) * math.log1p(cnt + 1)
            scored.append((quality, ed, "Popular in the Asmanjas library"))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            RecommendedBookOut(
                book=_to_library_item(ed, ratings),
                score=round(score, 3),
                reason=reason,
            )
            for score, ed, reason in scored[:limit]
        ]

    # Gather user signals (explicit genres + book interactions; NEVER diary!)
    preferred_genres = {
        g.lower()
        for g in db.scalars(
            select(UserGenrePreference.genre).where(
                UserGenrePreference.user_id == user_id
            )
        ).all()
    }
    user_interactions = list(
        db.scalars(
            select(UserInteraction).where(UserInteraction.user_id == user_id)
        ).all()
    )
    interacted_books: dict[uuid.UUID, float] = {}
    for inter in user_interactions:
        interacted_books[inter.book_id] = (
            interacted_books.get(inter.book_id, 0.0) + inter.weight
        )

    ed_by_book = {ed.book_id: ed for ed in editions}
    profile_tokens: set[str] = set()
    profile_genres: set[str] = set(preferred_genres)
    for b_id in interacted_books:
        if b_id in ed_by_book:
            profile_tokens |= _edition_tokens(ed_by_book[b_id])
            if ed_by_book[b_id].genre:
                profile_genres.add(ed_by_book[b_id].genre.lower())

    # Collaborative co-occurrence: other users who interacted with the same books
    collab_scores: dict[uuid.UUID, float] = {}
    if interacted_books:
        peer_users = list(
            db.scalars(
                select(UserInteraction.user_id)
                .where(
                    UserInteraction.book_id.in_(list(interacted_books.keys())),
                    UserInteraction.user_id != user_id,
                )
                .distinct()
            ).all()
        )
        if peer_users:
            for b_id, w_sum in db.execute(
                select(UserInteraction.book_id, func.sum(UserInteraction.weight))
                .where(UserInteraction.user_id.in_(peer_users))
                .group_by(UserInteraction.book_id)
            ).all():
                collab_scores[b_id] = float(w_sum or 0.0)

    ranked: list[tuple[float, PublishedEdition, str]] = []
    for ed in editions:
        avg_r, cnt = ratings.get(ed.book_id, (None, 0))
        quality_score = (avg_r or 3.5) * 0.4 + math.log1p(cnt) * 0.3

        genre_match = 1.5 if ed.genre and ed.genre.lower() in profile_genres else 0.0
        toks = _edition_tokens(ed)
        content_sim = (
            len(toks & profile_tokens) / max(1, len(toks | profile_tokens)) * 3.0
            if profile_tokens
            else 0.0
        )
        collab = math.log1p(collab_scores.get(ed.book_id, 0.0)) * 0.6

        total_score = quality_score + genre_match + content_sim + collab
        if ed.book_id in interacted_books:
            total_score *= 0.6  # encourage discovery of unread books

        if genre_match > 0:
            reason = f"Matches your interest in {ed.genre}"
        elif collab > 0.3:
            reason = "Readers with similar tastes enjoyed this"
        elif content_sim > 0.2:
            reason = "Similar themes to books you explored"
        else:
            reason = "Curated pick from the Asmanjas library"

        ranked.append((total_score, ed, reason))

    ranked.sort(key=lambda x: x[0], reverse=True)
    return [
        RecommendedBookOut(
            book=_to_library_item(ed, ratings),
            score=round(score, 3),
            reason=reason,
        )
        for score, ed, reason in ranked[:limit]
    ]


def get_similar_books(
    db: Session, book_id: uuid.UUID, limit: int = 6
) -> list[RecommendedBookOut]:
    editions = _latest_editions(db)
    target = next((ed for ed in editions if ed.book_id == book_id), None)
    if target is None:
        raise NotFound("Published book not found")

    ratings = _ratings_map(db, [ed.book_id for ed in editions])
    target_tokens = _edition_tokens(target)

    scored: list[tuple[float, PublishedEdition, str]] = []
    for ed in editions:
        if ed.book_id == book_id:
            continue
        toks = _edition_tokens(ed)
        jaccard = len(toks & target_tokens) / max(1, len(toks | target_tokens))
        genre_bonus = 0.5 if ed.genre and ed.genre.lower() == target.genre.lower() else 0.0
        score = jaccard * 2.0 + genre_bonus
        reason = (
            f"Same genre: {ed.genre}"
            if genre_bonus > 0
            else f"Similar themes to {target.title}"
        )
        scored.append((score, ed, reason))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [
        RecommendedBookOut(
            book=_to_library_item(ed, ratings),
            score=round(score, 3),
            reason=reason,
        )
        for score, ed, reason in scored[:limit]
    ]


def get_contextual_suggestions(
    db: Session,
    *,
    user_id: uuid.UUID | None,
    book_id: uuid.UUID | None = None,
    sentiment: Literal["positive", "negative", "neutral"] = "neutral",
    limit: int = 4,
    exclude_ids: set[uuid.UUID] | None = None,
) -> list[RecommendedBookOut]:
    editions = _latest_editions(db)
    if not editions:
        return []

    target: PublishedEdition | None = None
    if book_id is not None:
        target = next((ed for ed in editions if ed.book_id == book_id), None)
        if target is None:
            raise NotFound("Published book not found")

    ratings = _ratings_map(db, [ed.book_id for ed in editions])

    user_genres: set[str] = set()
    user_tags: set[str] = set()
    user_tokens: set[str] = set()
    interacted_ids: set[uuid.UUID] = set()
    disliked_ids: set[uuid.UUID] = set()

    if user_id is not None:
        prefs = db.get(UserPreferences, user_id)
        allow_personalization = prefs.allow_recommendations if prefs else True
        if allow_personalization:
            from app.models.user import User

            user_genres = {
                _norm_genre(g)
                for g in db.scalars(
                    select(UserGenrePreference.genre).where(
                        UserGenrePreference.user_id == user_id
                    )
                ).all()
                if g and g.strip()
            }
            if not user_genres:
                u = db.get(User, user_id)
                if u and u.preferred_genres:
                    user_genres = {_norm_genre(g) for g in u.preferred_genres if g and g.strip()}

            ed_by_book = {ed.book_id: ed for ed in editions}
            for b_id in db.scalars(
                select(UserInteraction.book_id).where(UserInteraction.user_id == user_id)
            ).all():
                interacted_ids.add(b_id)
                if b_id in ed_by_book:
                    user_tags.update(t.lower() for t in (ed_by_book[b_id].tags or []))
                    user_tokens |= _edition_tokens(ed_by_book[b_id])
            for b_id in db.scalars(
                select(Bookmark.book_id).where(Bookmark.user_id == user_id)
            ).all():
                interacted_ids.add(b_id)
                if b_id in ed_by_book:
                    user_tags.update(t.lower() for t in (ed_by_book[b_id].tags or []))
                    user_tokens |= _edition_tokens(ed_by_book[b_id])
            for b_id, rating_val in db.execute(
                select(Review.book_id, Review.rating).where(Review.user_id == user_id)
            ).all():
                if rating_val >= 4 and b_id in ed_by_book:
                    user_tags.update(t.lower() for t in (ed_by_book[b_id].tags or []))
                    if ed_by_book[b_id].genre:
                        user_genres.add(_norm_genre(ed_by_book[b_id].genre))
                elif rating_val <= 3:
                    disliked_ids.add(b_id)

    target_genre = _norm_genre(target.genre) if target and target.genre else ""
    target_tags = {t.lower() for t in (target.tags or [])} if target else set()
    target_tokens = _edition_tokens(target) if target else set()
    target_related = _RELATED_GENRES.get(target_genre, set())
    user_related: set[str] = set()
    for ug in user_genres:
        user_related |= _RELATED_GENRES.get(ug, set())

    ranked: list[tuple[float, PublishedEdition, str]] = []
    for ed in editions:
        if book_id is not None and ed.book_id == book_id:
            continue
        if ed.book_id in disliked_ids:
            continue
        if exclude_ids and ed.book_id in exclude_ids:
            continue

        ed_genre = _norm_genre(ed.genre) if ed.genre else ""
        ed_tags = {t.lower() for t in (ed.tags or [])}
        ed_tokens = _edition_tokens(ed)
        avg_r, cnt = ratings.get(ed.book_id, (None, 0))
        quality = (avg_r or 3.5) * 0.4 + math.log1p(cnt) * 0.25

        shared_target_tags = ed_tags & target_tags
        shared_user_tags = ed_tags & user_tags
        in_user_genres = bool(ed_genre and ed_genre in user_genres)
        in_user_related = bool(ed_genre and ed_genre in user_related)
        same_as_target_genre = bool(target_genre and ed_genre == target_genre)
        related_to_target = bool(ed_genre and ed_genre in target_related)
        tag_matches_genre = len(ed_tags & (user_genres | ({target_genre} if target_genre else set())))

        if sentiment == "negative" and target is not None:
            genre_score = (
                3.2
                if (in_user_genres and not same_as_target_genre)
                else (
                    -1.8
                    if same_as_target_genre
                    else (-0.5 if related_to_target else (1.5 if in_user_related else 1.0))
                )
            )
            tag_score = len(shared_user_tags) * 1.6 - len(shared_target_tags) * 0.8
            score = quality + genre_score + tag_score
            if ed.book_id in interacted_ids:
                score *= 0.65

            if in_user_genres and not same_as_target_genre:
                reason = f"Fresh {ed.genre} pick from your profile genres"
            elif shared_user_tags:
                tag_preview = ", ".join(f"#{t}" for t in sorted(shared_user_tags)[:2])
                reason = f"Matches your preferred tags ({tag_preview})"
            elif ed_genre and not same_as_target_genre:
                reason = f"Different style to try: {ed.genre}"
            else:
                reason = "Top-rated alternative in the Asmanjas library"
        else:
            ref_tokens = target_tokens | user_tokens
            tok_sim = (
                len(ed_tokens & ref_tokens) / max(1, len(ed_tokens | ref_tokens)) * 2.2
                if ref_tokens
                else 0.0
            )
            tag_score = (
                len(shared_target_tags) * 2.4
                + len(shared_user_tags) * 1.3
                + tag_matches_genre * 1.1
            )
            genre_score = (
                (2.0 if same_as_target_genre else (1.1 if related_to_target else 0.0))
                + (1.8 if in_user_genres else (0.8 if in_user_related else 0.0))
            )
            score = quality + genre_score + tag_score + tok_sim
            if ed.book_id in interacted_ids:
                score *= 0.7

            if shared_target_tags:
                tag_preview = ", ".join(f"#{t}" for t in sorted(shared_target_tags)[:2])
                reason = f"Shares {tag_preview} with your current read"
            elif same_as_target_genre and in_user_genres:
                reason = f"Matches {ed.genre} & your profile preferences"
            elif same_as_target_genre:
                reason = f"Similar {ed.genre} story to {target.title}"
            elif in_user_genres:
                reason = f"Matches your profile genre: {ed.genre}"
            elif related_to_target and target is not None:
                reason = f"{ed.genre} pairs well with {target.title}"
            elif shared_user_tags:
                tag_preview = ", ".join(f"#{t}" for t in sorted(shared_user_tags)[:2])
                reason = f"Matches your tags ({tag_preview})"
            else:
                reason = "AI-curated pick from the Asmanjas library"

        ranked.append((score, ed, reason))

    ranked.sort(key=lambda x: x[0], reverse=True)
    if not ranked:
        return []
    max_picks = min(limit, 4)
    # Keep strongly relevant picks (above baseline quality) while guaranteeing at least 1
    strong = [
        item
        for item in ranked
        if item[0] >= (ratings.get(item[1].book_id, (None, 0))[0] or 3.5) * 0.4 + 1.0
    ]
    selected = strong[:max_picks] if strong else ranked[:1]
    return [
        RecommendedBookOut(
            book=_to_library_item(ed, ratings),
            score=round(score, 3),
            reason=reason,
        )
        for score, ed, reason in selected
    ]


async def get_contextual_suggestions_ai(
    db: Session,
    *,
    user_id: uuid.UUID | None,
    book_id: uuid.UUID | None = None,
    sentiment: Literal["positive", "negative", "neutral"] = "neutral",
    limit: int = 4,
    exclude_ids: set[uuid.UUID] | None = None,
) -> list[RecommendedBookOut]:
    max_picks = min(limit, 4)
    candidates = get_contextual_suggestions(
        db,
        user_id=user_id,
        book_id=book_id,
        sentiment=sentiment,
        limit=12,
        exclude_ids=exclude_ids,
    )
    if len(candidates) <= 1:
        return candidates[:max_picks]

    from app.core.config import settings
    from app.services import ai_service

    has_google = bool(settings.google_api_key.strip())
    has_secondary = bool(settings.ai_api_key.strip())
    if not has_google and not has_secondary:
        return candidates[:limit]

    user_genres = get_genre_preferences(db, user_id) if user_id else []
    target_ed = (
        db.scalar(
            select(PublishedEdition)
            .where(PublishedEdition.book_id == book_id)
            .order_by(PublishedEdition.version.desc())
            .limit(1)
        )
        if book_id
        else None
    )

    catalog = [
        {
            "book_id": str(c.book.id),
            "title": c.book.title,
            "genre": c.book.genre,
            "tags": c.book.tags,
            "rating": c.book.average_rating,
            "summary": (c.book.description or "")[:120],
        }
        for c in candidates
    ]
    context_obj = {
        "user_preferred_genres": user_genres,
        "sentiment": sentiment,
        "current_book": (
            {
                "title": target_ed.title,
                "genre": target_ed.genre,
                "tags": target_ed.tags,
            }
            if target_ed
            else None
        ),
        "candidates": catalog,
        "min_picks": 1,
        "max_picks": max_picks,
    }
    system_prompt = (
        "You are a literary recommendation assistant. Given the user's preferred genres, "
        "current book (if any), and review sentiment ('positive', 'negative', or 'neutral'), "
        f"select between 1 and {max_picks} genuinely strong matches from the provided candidates "
        "(you do NOT need to return all 4 if fewer books truly fit). "
        "When sentiment is 'positive' or 'neutral' and current_book is present, prioritize candidates "
        "that share tags, genre, or themes with current_book while also respecting user_preferred_genres. "
        "When sentiment is 'negative', avoid candidates with current_book's genre/tags and choose "
        "fresh books aligned with user_preferred_genres or high-rated alternatives. "
        "Return ONLY valid JSON: an array of objects [{\"book_id\": \"...\", \"reason\": \"...\"}], "
        "where reason is 1 concise sentence (max 14 words) explaining why this book fits."
    )

    try:
        caller = (
            ai_service.call_google_gemini
            if has_google
            else ai_service._call_secondary_gateway
        )
        raw = await asyncio.wait_for(
            caller(system_prompt, json.dumps(context_obj)),
            timeout=5.0,
        )
        match = re.search(r"\[.*\]", raw, re.DOTALL)
        if not match:
            return candidates[:limit]
        parsed = json.loads(match.group(0))
        if not isinstance(parsed, list):
            return candidates[:limit]

        by_id = {str(c.book.id): c for c in candidates}
        picked: list[RecommendedBookOut] = []
        seen_ids: set[str] = set()
        for entry in parsed:
            if not isinstance(entry, dict):
                continue
            bid = str(entry.get("book_id", "")).strip()
            reason = str(entry.get("reason", "")).strip()
            if bid in by_id and bid not in seen_ids:
                seen_ids.add(bid)
                item = by_id[bid]
                picked.append(
                    RecommendedBookOut(
                        book=item.book,
                        score=item.score,
                        reason=reason or item.reason,
                    )
                )
                if len(picked) >= max_picks:
                    break
        return picked if picked else candidates[:1]
    except Exception:
        return candidates[:max_picks]
