"""Write a daily digest as a Jekyll post for GitHub Pages."""

import html
import json
import re
from pathlib import Path

from ..ai.localization import is_rtl
from ..storage.manager import safe_output_path


_JEKYLL_ENDRAW_RE = re.compile(r"\{%-?\s*endraw\s*-?%\}", re.IGNORECASE)

_ARABIC_MONTHS = (
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
)
_DIGEST_TITLES = {"ar": "النشرة اليومية — {day} {month} {year}"}


def pages_title(date: str, lang: str) -> str:
    """The page title, in the digest's own language rather than in English."""
    template = _DIGEST_TITLES.get(lang)
    if template:
        try:
            year, month, day = (int(part) for part in date.split("-"))
            return template.format(day=day, month=_ARABIC_MONTHS[month - 1], year=year)
        except (ValueError, IndexError):
            pass
    return f"Horizon Summary: {date} ({lang.upper()})"


def _escape_jekyll_liquid(content: str) -> str:
    """Wrap the body in raw tags, rendering embedded endraw tags literally."""
    if not content:
        return content
    escaped = _JEKYLL_ENDRAW_RE.sub(
        lambda match: "{% endraw %}{{ '{%' }}" + match.group(0)[2:] + "{% raw %}",
        content,
    )
    return "{% raw %}\n" + escaped + "\n{% endraw %}\n"


def _pages_post_body(content: str, language: str) -> str:
    """The body of a GitHub Pages post, laid out right to left when the language needs it."""
    body = _escape_jekyll_liquid(content)
    if not is_rtl(language):
        return body
    # markdown="1" makes kramdown keep parsing Markdown inside the block.
    return f'<div dir="rtl" lang="{html.escape(language)}" markdown="1">\n\n{body}\n</div>\n'


def save_pages_post(summary: str, date: str, lang: str) -> Path:
    posts = Path("docs/_posts")
    posts.mkdir(parents=True, exist_ok=True)
    path = safe_output_path(posts, f"{date}-summary-{lang}.md")
    front_matter = (
        "---\n"
        "layout: default\n"
        f'title: "{pages_title(date, lang)}"\n'
        f"date: {date}\n"
        f'lang: "{lang}"\n'  # The quotes stop YAML from reading Norwegian "no" as false.
        "---\n\n"
    )

    # Jekyll already displays the title from the front matter.
    heading, newline, body = summary.partition("\n")
    if newline and heading.startswith("# "):
        summary = body.strip()
    path.write_text(front_matter + _pages_post_body(summary, lang), encoding="utf-8")
    return path


def save_run_diagnostics(payload: dict) -> Path:
    """Record what the run scored, so a short or empty digest can be explained.

    Kept under docs/_data: GitHub Pages deploys it with the digest but Jekyll does
    not publish it, and it is small (one row per analyzed item).
    """
    data_dir = Path("docs/_data")
    data_dir.mkdir(parents=True, exist_ok=True)
    path = data_dir / "last-run.json"
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path
