"""Resolve Google News RSS article links to the publisher's own URL.

Google News RSS entries link to ``news.google.com/rss/articles/<id>``, a page
that redirects to the article from JavaScript. An article extractor fetching
that URL gets no text at all, so every Google News item reached the analyzer as
its headline plus the publisher's name.

The article page carries the same two parameters Google's own decoder uses;
exchanging them for the article id returns the publisher URL, which the
extractor can read. Resolution is best-effort: when Google answers with
something unexpected the caller keeps the original link.
"""

from __future__ import annotations

import json
import logging
import re
from urllib.parse import urlsplit

import httpx

logger = logging.getLogger(__name__)

_ARTICLE_PATH = re.compile(r"^/rss/articles/([A-Za-z0-9_\-]+)")
_SIGNATURE = re.compile(r'data-n-a-sg="([^"]+)"')
_TIMESTAMP = re.compile(r'data-n-a-ts="([^"]+)"')
_RESOLVED_URL = re.compile(r'garturlres\\",\\"(.*?)\\"')
_DECODER_URL = "https://news.google.com/_/DotsSplashUi/data/batchexecute"
_TIMEOUT = httpx.Timeout(15.0, connect=10.0)
# The locale block Google's decoder sends; "US:en" is what its own pages use.
_DECODE_REQUEST = [
    "garturlreq",
    [
        ["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1,
         None, None, None, None, None, 0, 1],
        "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0,
    ],
]


def google_news_article_id(url: str) -> str | None:
    """Return the article id of a Google News RSS link, or None for any other URL."""
    parsed = urlsplit(url)
    host = (parsed.hostname or "").lower()
    if not host.startswith("news.google."):
        return None
    match = _ARTICLE_PATH.match(parsed.path)
    return match.group(1) if match else None


async def resolve_google_news_url(
    client: httpx.AsyncClient,
    url: str,
    *,
    cache: dict[str, str | None] | None = None,
) -> str | None:
    """Return the publisher URL behind a Google News link, or None if it cannot be read.

    ``cache`` keeps one resolution per article for the whole run: the same article
    can arrive through several saved searches.
    """
    article_id = google_news_article_id(url)
    if article_id is None:
        return None
    if cache is not None and article_id in cache:
        return cache[article_id]

    resolved = await _resolve(client, article_id)
    if cache is not None:
        cache[article_id] = resolved
    return resolved


async def _resolve(client: httpx.AsyncClient, article_id: str) -> str | None:
    try:
        page = await client.get(
            f"https://news.google.com/rss/articles/{article_id}",
            timeout=_TIMEOUT,
            follow_redirects=True,
        )
        page.raise_for_status()
        signature = _SIGNATURE.search(page.text)
        timestamp = _TIMESTAMP.search(page.text)
        if signature is None or timestamp is None:
            logger.info("Google News article %s carries no decode parameters", article_id)
            return None

        request = json.dumps(
            [*_DECODE_REQUEST, article_id, timestamp.group(1), signature.group(1)],
            ensure_ascii=False,
        )
        body = "f.req=" + json.dumps([[["Fbv4je", request, None, "generic"]]])
        response = await client.post(
            _DECODER_URL,
            content=body.encode("utf-8"),
            timeout=_TIMEOUT,
            follow_redirects=True,
            headers={"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"},
        )
        response.raise_for_status()
    except (httpx.HTTPError, ValueError) as exc:
        logger.info("Could not resolve Google News article %s: %s", article_id, exc)
        return None

    match = _RESOLVED_URL.search(response.text)
    if match is None:
        logger.info("Google News returned no publisher URL for %s", article_id)
        return None
    url = match.group(1).replace("\\u003d", "=").replace("\\u0026", "&")
    if not url.startswith("http") or google_news_article_id(url) is not None:
        logger.info("Google News returned an unusable URL for %s", article_id)
        return None
    return url
