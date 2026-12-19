"""Address quality: flags (role, free-mail, disposable, gibberish) and a 0-100 score."""

import re

# ---- RULES: tweak here -----------------------------------------------------------
FREE_MAIL = {"gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "outlook.com",
             "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "aol.com", "proton.me",
             "protonmail.com", "gmx.com", "gmx.net", "mail.com", "zoho.com", "yandex.com", "yandex.ru",
             "rediffmail.com", "qq.com", "163.com"}
DISPOSABLE = {"mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org",
              "trashmail.com", "yopmail.com", "sharklasers.com", "getnada.com", "dispostable.com",
              "maildrop.cc", "throwawaymail.com", "fakeinbox.com", "mintemail.com", "mohmal.com",
              "emailondeck.com", "tempr.email", "burnermail.io"}
ROLE_LOCALS = {"hr", "hiring", "careers", "career", "jobs", "job", "recruitment", "recruiting", "recruiter",
               "talent", "people", "apply", "info", "hello", "contact", "hi", "team", "office", "mail",
               "enquiry", "enquiries", "inquiries", "inquiry", "general", "support", "sales", "billing",
               "admin", "press", "legal", "help", "abuse", "security", "privacy", "marketing", "accounts",
               "finance", "webmaster", "postmaster", "media", "partners", "feedback", "service"}
# score = base + evidence; bands map to the contact confidence
BASE = 20
BY_RULE_CONFIDENCE = {"high": 25, "medium": 12, "low": 0}
PER_SOURCE, MAX_SOURCES = 8, 3
NAME_BONUS, PATTERN_BONUS, MX_OK_BONUS, SMTP_BONUS = 8, 8, 8, 25
CATCH_ALL_PENALTY, GIBBERISH_PENALTY, DISPOSABLE_PENALTY = 10, 25, 40
HIGH_FROM, MEDIUM_FROM = 50, 35
# ---------------------------------------------------------------------------------


def is_gibberish(local):
    letters = re.sub(r"[^a-z]", "", local.lower())
    digits = sum(c.isdigit() for c in local)
    if len(local) >= 6 and digits * 2 >= len(local):
        return True
    if re.fullmatch(r"[0-9a-f]{10,}", local):
        return True
    if len(letters) >= 7 and sum(c in "aeiouy" for c in letters) / len(letters) < 0.2:
        return True
    return bool(re.search(r"[^aeiouy0-9]{6,}", local.lower()))


def flags(email):
    local, _, host = email.lower().rpartition("@")
    out = []
    if local in ROLE_LOCALS:
        out.append("role")
    if host in FREE_MAIL:
        out.append("free-mail")
    if host in DISPOSABLE:
        out.append("disposable")
    if is_gibberish(local):
        out.append("gibberish")
    return out


def band(score):
    return "high" if score >= HIGH_FROM else "medium" if score >= MEDIUM_FROM else "low"


def score(entry, sources, matches_pattern, catch_all):
    """0-100 from the evidence on ``entry`` (a response entry: method, verified, mx, name, flags,
    ``baseConfidence``), the number of ``sources`` that showed it, and the domain's pattern/catch-all."""
    total = BASE + BY_RULE_CONFIDENCE.get(entry.get("baseConfidence", "low"), 0)
    total += PER_SOURCE * min(max(sources, 0), MAX_SOURCES)
    if entry.get("name"):
        total += NAME_BONUS
    if matches_pattern:
        total += PATTERN_BONUS
    if entry.get("mx") == "ok":
        total += MX_OK_BONUS
    if entry.get("verified"):
        total += SMTP_BONUS
    elif catch_all:
        total -= CATCH_ALL_PENALTY
    fl = entry.get("flags") or []
    if "gibberish" in fl:
        total -= GIBBERISH_PENALTY
    if "disposable" in fl:
        total -= DISPOSABLE_PENALTY
    return max(0, min(100, total))
