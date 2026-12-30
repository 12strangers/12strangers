"""Makes the fonts of the report, and outlines.json. Only needed when the fonts change.

    pip install fonttools brotli
    python assets/fonts/make-fonts.py <folder with the two original files>

The originals come from github.com/google/fonts, folders ofl/atkinsonhyperlegiblenext and
ofl/atkinsonhyperlegiblemono: AtkinsonHyperlegibleNext[wght].ttf and
AtkinsonHyperlegibleMono[wght].ttf. Everything else is made from this folder by
`node scripts/make-assets.mjs`, so run that afterwards.
"""

import io
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = Path(__file__).resolve().parent
SOURCE = Path(sys.argv[1])

LATIN = [*range(0x20, 0x7F), *range(0xA0, 0x180)]
# Romanian, accents, dashes, quotes, dots, currency, math and the caps that Welsh and German need.
MORE = [
    0x192, 0x218, 0x219, 0x21A, 0x21B, 0x2C6, 0x2C7, 0x2D8, 0x2D9, 0x2DA, 0x2DB, 0x2DC, 0x2DD,
    0x2009, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2020, 0x2021,
    0x2022, 0x2026, 0x2030, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212, 0x221E, 0x2248, 0x2260,
    0x2264, 0x2265, 0x1E80, 0x1E81, 0x1E82, 0x1E83, 0x1E84, 0x1E85, 0x1E9E, 0x1EF2, 0x1EF3,
]
# With the combining marks, names like Nguyễn can be put together from the letters above.
MARKS = [*range(0x300, 0x30D), 0x312, 0x326, 0x327, 0x328]
# Letters that pictures need as outlines, because no font can be loaded there.
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;'\"!?()+-/&%"


def load(name, **limits):
    # No new timestamps, so the same originals always give the same bytes.
    font = instancer.instantiateVariableFont(TTFont(SOURCE / name, recalcTimestamp=False), limits)
    # Written and read back, because the instancer drops glyphs without deltas from gvar.
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    return TTFont(buffer, recalcTimestamp=False)


def make_subset(name, weights, features, target):
    font = load(name, wght=weights)
    options = subset.Options()
    options.layout_features = features
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]  # 0, 13 and 14 hold the license.
    options.name_languages = [0x409]
    options.notdef_outline = True
    options.hinting = False
    options.drop_tables += ["DSIG", "gasp"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=LATIN + MORE + MARKS)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(HERE / target)
    print(target, (HERE / target).stat().st_size, "bytes")


def outline(font, glyph, dx=0):
    pen = SVGPathPen(font.getGlyphSet(), ntos=lambda v: str(round(v)))
    font.getGlyphSet()[glyph].draw(TransformPen(pen, (1, 0, 0, -1, dx, 0)))
    return pen.getCommands()


def kerning(font, left, right):
    """Pair kerning from GPOS."""
    total = 0
    gpos = font["GPOS"].table
    kern = {i for f in gpos.FeatureList.FeatureRecord if f.FeatureTag == "kern" for i in f.Feature.LookupListIndex}
    for index in sorted(kern):
        for table in gpos.LookupList.Lookup[index].SubTable:
            table = getattr(table, "ExtSubTable", table)
            if table.LookupType != 2 or left not in table.Coverage.glyphs:
                continue
            if table.Format == 1:
                pairs = table.PairSet[table.Coverage.glyphs.index(left)].PairValueRecord
                hit = next((p for p in pairs if p.SecondGlyph == right), None)
                if hit:
                    return total + (hit.Value1.XAdvance if hit.Value1 else 0)
            else:
                first = table.ClassDef1.classDefs.get(left, 0)
                second = table.ClassDef2.classDefs.get(right, 0)
                value = table.Class1Record[first].Class2Record[second].Value1
                if value and getattr(value, "XAdvance", 0):
                    return total + value.XAdvance
    return total


def letters(weight):
    """Width and outline of each letter, and the pairs that are set closer or wider."""
    font = load("AtkinsonHyperlegibleNext[wght].ttf", wght=weight)
    names = {c: font.getBestCmap()[ord(c)] for c in LETTERS}
    pairs = {a + b: kerning(font, names[a], names[b]) for a in LETTERS for b in LETTERS}
    return {
        "glyphs": {c: [font["hmtx"][name][0], outline(font, name)] for c, name in names.items()},
        "kerning": {pair: value for pair, value in pairs.items() if value},
    }


def wordmark(text):
    """The name in the heaviest weight, kerned and set a little tighter, as one path."""
    font = load("AtkinsonHyperlegibleNext[wght].ttf", wght=800)
    x, path, before = 0, "", None
    for char in text:
        glyph = font.getBestCmap()[ord(char)]
        x += kerning(font, before, glyph) - 12 if before else 0
        path += outline(font, glyph, x)
        x += font["hmtx"][glyph][0]
        before = glyph
    return {"width": round(x), "path": path}


def main():
    make_subset(
        "AtkinsonHyperlegibleNext[wght].ttf", (400, 800),
        ["kern", "mark", "mkmk", "ccmp", "locl", "tnum", "pnum"], "atkinson-hyperlegible-next.woff2",
    )
    make_subset(
        "AtkinsonHyperlegibleMono[wght].ttf", (400, 700),
        ["mark", "mkmk", "ccmp", "locl", "zero"], "atkinson-hyperlegible-mono.woff2",
    )

    outlines = {"regular": letters(400), "bold": letters(700), "wordmark": wordmark("12 Strangers")}
    target = HERE / "outlines.json"
    target.write_text(json.dumps(outlines, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(target.name, target.stat().st_size, "bytes")

main()
