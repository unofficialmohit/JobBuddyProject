"""Name handling and learning a company's email format.

A company usually builds every address from one template (``first.last``, ``flast`` ...). The
ranking starts from how common each template is, then is updated with the named addresses seen
for the domain, so the best template is tried first when guessing.
"""

import math
import re
import unicodedata

# ---- RULES: tweak here -----------------------------------------------------------
# (template, prior weight), most common first
TEMPLATES = [
    ("{first}.{last}", 0.30), ("{f}{last}", 0.18), ("{first}", 0.14), ("{first}{last}", 0.10),
    ("{f}.{last}", 0.06), ("{first}_{last}", 0.04), ("{first}{l}", 0.025), ("{last}", 0.04),
    ("{last}.{first}", 0.03), ("{first}.{l}", 0.02), ("{f}{l}", 0.01), ("{last}{f}", 0.015),
    ("{first}-{last}", 0.03), ("{last}{first}", 0.01),
]
STRONG = 2.0   # log-weight added per matching named address (split when several templates match)
WEAK = 0.3     # count credited per unnamed personal address, split over the templates of its shape
PARTICLES = {"van", "von", "de", "der", "da", "di", "del", "den", "ter", "la", "le"}
# ---------------------------------------------------------------------------------


def ascii_part(text):
    """Lowercase ASCII a-z0-9 only ("Zoë O'Neil" -> "zoeoneil")."""
    plain = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", plain.lower())


def name_pairs(full):
    """``[(first, last)]`` spellings for a full name (ASCII). Particles give a second variant
    ("Anna van der Berg": last ``berg`` and ``vanderberg``). Empty when there is no surname."""
    words = [w for w in re.split(r"[\s,]+", full or "") if w]
    if len(words) < 2:
        return []
    first = ascii_part(words[0])
    tail = [ascii_part(w) for w in words[1:]]
    last = tail[-1]
    out = []
    if first and last:
        out.append((first, last))
        joined = "".join(tail)
        if joined != last and all(w.lower() in PARTICLES for w in words[1:-1]):
            out.append((first, joined))
    return out


def render(template, first, last):
    return template.format(first=first, last=last, f=first[0], l=last[0])


def matching_templates(local, full):
    """Templates that render ``local`` from the person's name."""
    local = local.lower()
    return {t for first, last in name_pairs(full) for t, _ in TEMPLATES if render(t, first, last) == local}


def shape_templates(local):
    """Templates an unnamed personal address could come from, judged by its shape alone."""
    local = local.lower()
    if "." in local:
        a, _, b = local.partition(".")
        if len(a) == 1:
            return ["{f}.{last}"]
        if len(b) == 1:
            return ["{first}.{l}"]
        return ["{first}.{last}", "{last}.{first}"]
    if "_" in local:
        return ["{first}_{last}"]
    if "-" in local:
        return ["{first}-{last}"]
    if len(local) <= 3:
        return ["{f}{l}"]
    return ["{f}{last}", "{first}{last}", "{first}", "{last}"]


def rank(named=(), unnamed=()):
    """Templates ordered best first as ``[(template, probability)]``.

    ``named``: ``[(local, full_name)]`` addresses whose owner is known. ``unnamed``: personal-looking
    locals with no name (weaker evidence).
    """
    counts = {t: 0.0 for t, _ in TEMPLATES}
    for local, full in named:
        hits = matching_templates(local, full)
        for t in hits:
            counts[t] += 1.0 / len(hits)
    for local in unnamed:
        hits = shape_templates(local)
        for t in hits:
            counts[t] += WEAK / len(hits)
    weights = {t: prior * math.exp(STRONG * counts[t]) for t, prior in TEMPLATES}
    total = sum(weights.values())
    order = {t: i for i, (t, _) in enumerate(TEMPLATES)}
    return sorted(((t, w / total) for t, w in weights.items()), key=lambda x: (-x[1], order[x[0]]))
