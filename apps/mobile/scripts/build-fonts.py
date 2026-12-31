"""Adds Hindi, Punjabi and Russian letters to Figtree, which has only Latin ones.

Without them a phone draws those languages with its own fonts, and these lack weights: Punjabi titles came out bold.
The letters are from Noto Sans (SIL Open Font License, src/assets/fonts/OFL.txt). Figtree's own letters and line
measurements stay as they are, so nothing changes for the other languages.

  pip install fonttools
  python3 scripts/build-fonts.py <folder with the plain Figtree files> <folder with the Noto files> <output folder>

Noto files: https://github.com/notofonts/notofonts.github.io, fonts/<name>/hinted/ttf/<name>-<weight>.ttf
"""

import sys
import tempfile
from pathlib import Path

from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

WEIGHTS = ["Medium", "SemiBold"]
JOINERS = [0x200C, 0x200D, 0x25CC]
SCRIPTS = {
    "NotoSans": [*range(0x0400, 0x0460), 0x0490, 0x0491, 0x2116],
    "NotoSansDevanagari": [*range(0x0900, 0x0980), *JOINERS],
    "NotoSansGurmukhi": [*range(0x0A00, 0x0A80), *JOINERS],
}
LINE = {
    "hhea": ["ascent", "descent", "lineGap"],
    "OS/2": ["sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent", "usWinDescent", "sxHeight", "sCapHeight"],
}


def letters(source: Path, wanted: list[int], taken: set[int]) -> TTFont:
    """One script of a font, with its joining rules and without letters that are already there."""
    font = TTFont(source)
    options = Options()
    options.hinting = False
    options.notdef_outline = True
    if "NotoSans-" not in source.name:
        options.layout_features = ["*"]
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=[c for c in wanted if c not in taken])
    subsetter.subset(font)
    return font


def build(figtree: Path, noto: Path, out: Path, weight: str) -> None:
    base = TTFont(figtree / f"Figtree-{weight}.ttf")
    taken = set(base.getBestCmap())
    if 0x0915 in taken:
        raise SystemExit("These Figtree files already have the letters; start from the plain ones.")
    line = {table: {name: getattr(base[table], name) for name in names} for table, names in LINE.items()}
    with tempfile.TemporaryDirectory() as folder:
        parts = [str(figtree / f"Figtree-{weight}.ttf")]
        for name, wanted in SCRIPTS.items():
            part = letters(noto / f"{name}-{weight}.ttf", wanted, taken)
            taken |= set(part.getBestCmap())
            parts.append(f"{folder}/{name}.ttf")
            part.save(parts[-1])
        font = Merger().merge(parts)
    for table, names in line.items():
        for name, value in names.items():
            setattr(font[table], name, value)
    for record in font["name"].names:
        if record.nameID == 0:
            record.string = f"{record.toUnicode()}. Copyright 2022 The Noto Project Authors (https://github.com/notofonts)"
    font.save(out / f"Figtree-{weight}.ttf")


if __name__ == "__main__":
    folders = [Path(a) for a in sys.argv[1:4]]
    for w in WEIGHTS:
        build(*folders, w)
