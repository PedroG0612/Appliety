"""Load the curated skill taxonomy (idempotent; used by a data migration and setup commands).

Uses bulk operations so it costs a handful of queries even over a high-latency connection.
"""
import json
from pathlib import Path

from django.utils.text import slugify

from .models import normalize_text

TAXONOMY_FILE = Path(__file__).parent / "data" / "skills.json"


def skill_slug(name: str) -> str:
    key = normalize_text(name)
    return slugify(key.replace("+", "plus").replace("#", "sharp").replace(".", "dot"))[:90] or "skill"


def load_taxonomy(Skill, SkillAlias) -> int:
    data = json.loads(TAXONOMY_FILE.read_text(encoding="utf-8"))["skills"]
    slugs = {skill_slug(e["name"]): e for e in data}
    existing = {s.slug: s for s in Skill.objects.filter(slug__in=slugs)}
    Skill.objects.bulk_create(
        [Skill(slug=slug, name=e["name"], category=e["category"], is_curated=True) for slug, e in slugs.items() if slug not in existing],
        ignore_conflicts=True,
    )
    to_update = []
    for slug, skill in existing.items():
        e = slugs[slug]
        if (skill.name, skill.category, skill.is_curated) != (e["name"], e["category"], True):
            skill.name, skill.category, skill.is_curated = e["name"], e["category"], True
            to_update.append(skill)
    if to_update:
        Skill.objects.bulk_update(to_update, ["name", "category", "is_curated"])
    by_name = {s.name: s for s in Skill.objects.filter(slug__in=slugs)}

    aliases = {}
    for e in data:
        for alias in [e["name"], *e["aliases"]]:
            key = normalize_text(alias)
            if key:
                aliases[key] = by_name[e["name"]].id
    current = dict(SkillAlias.objects.filter(alias__in=aliases).values_list("alias", "skill_id"))
    SkillAlias.objects.bulk_create(
        [SkillAlias(alias=a, skill_id=sid) for a, sid in aliases.items() if a not in current], ignore_conflicts=True
    )
    wrong = [a for a, sid in current.items() if sid != aliases[a]]
    for alias in wrong:  # curated taxonomy wins over earlier free-text entries
        SkillAlias.objects.filter(alias=alias).update(skill_id=aliases[alias])

    Through = Skill.related.through
    pairs = set()
    for e in data:
        a = by_name[e["name"]].id
        for r in e["related"]:
            b = by_name[r].id
            pairs |= {(a, b), (b, a)}
    Through.objects.bulk_create([Through(from_skill_id=a, to_skill_id=b) for a, b in pairs], ignore_conflicts=True)
    return len(data)
