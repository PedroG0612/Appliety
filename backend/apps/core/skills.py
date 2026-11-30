"""Resolve free-text skill names against the taxonomy."""
from __future__ import annotations

from .models import Skill, SkillAlias, normalize_text
from .taxonomy import skill_slug


def resolve_skill(name: str) -> Skill:
    """Return the canonical skill for a name, creating an uncurated one if unknown.

    Unknown skills are kept exactly as typed (normalized) so that "Java" and
    "JavaScript" never collapse into each other: matching is by alias table only.
    """
    clean = " ".join((name or "").split())[:80]
    key = normalize_text(clean)
    if not key:
        raise ValueError("Nome de habilidade vazio.")
    alias = SkillAlias.objects.select_related("skill").filter(alias=key).first()
    if alias:
        return alias.skill
    slug = skill_slug(clean)
    skill, _ = Skill.objects.get_or_create(slug=slug, defaults={"name": clean})
    SkillAlias.objects.get_or_create(alias=key, defaults={"skill": skill})
    return skill
