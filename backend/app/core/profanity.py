"""Profanity, vulgar slang, and abusive language filter for user-submitted reviews and comments."""

import re

from app.core.errors import BadRequest

# Exact lowercase root/word terms blocked in reviews and comments
_BANNED_WORDS: frozenset[str] = frozenset(
    {
        "fuck",
        "fucker",
        "fucking",
        "fucked",
        "motherfucker",
        "shit",
        "shitty",
        "bullshit",
        "bitch",
        "bitches",
        "bitching",
        "asshole",
        "bastard",
        "dick",
        "cock",
        "pussy",
        "cunt",
        "whore",
        "slut",
        "slutty",
        "crap",
        "piss",
        "pissed",
        "douche",
        "douchebag",
        "jackass",
        "dumbass",
        "dipshit",
        "shithead",
        "retard",
        "retarded",
        "faggot",
        "fag",
        "nigger",
        "nigga",
        "chink",
        "spic",
        "kike",
        "wanker",
        "twat",
        "prick",
        "bollocks",
        "bugger",
        "suck",
        "sucks",
        "wtf",
        "stfu",
        "af",
        "bs",
        "lmfao",
        "lmao",
        "idiot",
        "moron",
        "loser",
        "scumbag",
        "trash",
        "garbage",
        "madarchod",
        "bhenchod",
        "behenchod",
        "chutiya",
        "bhosdike",
        "gaandu",
        "gandu",
        "harami",
        "kamina",
        "kamine",
        "randi",
        "lauda",
        "loda",
        "sala",
        "saala",
        "kutta",
        "kutti",
    }
)

_LEET_MAP = str.maketrans(
    {
        "@": "a",
        "4": "a",
        "3": "e",
        "1": "i",
        "!": "i",
        "0": "o",
        "$": "s",
        "5": "s",
        "7": "t",
    }
)

_NON_ALPHA_RE = re.compile(r"[^a-z]+")
_TOKEN_SPLIT_RE = re.compile(r"\s+")


def _normalize_token(token: str) -> str:
    lowered = token.lower().translate(_LEET_MAP)
    # Strip punctuation/obfuscation inside a single whitespace-delimited token (e.g., f*ck, s.h.i.t)
    return _NON_ALPHA_RE.sub("", lowered)


def contains_profanity(text: str) -> bool:
    if not text or not text.strip():
        return False
    for raw_token in _TOKEN_SPLIT_RE.split(text.strip()):
        cleaned = _normalize_token(raw_token)
        if not cleaned:
            continue
        if cleaned in _BANNED_WORDS:
            return True
        # Also catch repeated-letter elongation like "fuuuuck" -> "fuck"
        collapsed = re.sub(r"(.)\1{2,}", r"\1", cleaned)
        if collapsed in _BANNED_WORDS:
            return True
    return False


def validate_clean_text(text: str, field_label: str = "Review") -> None:
    if contains_profanity(text):
        raise BadRequest(
            f"{field_label} contains inappropriate language or slang. Please revise it."
        )
