"""Skill taxonomy shared by candidate profiles, jobs and the matching engine."""
import re
import unicodedata

from django.db import models


def normalize_text(value: str) -> str:
    """Lowercase, strip accents and collapse punctuation: 'Node.JS ' -> 'node.js'."""
    value = unicodedata.normalize("NFKD", value or "").encode("ascii", "ignore").decode()
    value = value.lower().strip()
    value = re.sub(r"[\s_]+", " ", value)
    return re.sub(r"[^a-z0-9+#./ -]", "", value).strip()


class Skill(models.Model):
    name = models.CharField(max_length=80)
    slug = models.SlugField(max_length=90, unique=True)
    category = models.CharField(max_length=40, blank=True)
    is_curated = models.BooleanField(default=False, help_text="Faz parte da taxonomia revisada.")
    related = models.ManyToManyField("self", symmetrical=True, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class SkillAlias(models.Model):
    """Normalized spellings that map to the same canonical skill (e.g. 'reactjs' -> React)."""

    skill = models.ForeignKey(Skill, on_delete=models.CASCADE, related_name="aliases")
    alias = models.CharField(max_length=90, unique=True)

    def __str__(self):
        return f"{self.alias} → {self.skill.name}"
