# /// script
# requires-python = "==3.12.*"
# dependencies = ["fonttools==4.69.1", "pillow==13.0.0", "numpy==2.5.5", "contourpy==1.4.0"]
# ///
"""Turn an official Geist file into a Supercase base font.

The letters stay exactly as they are. This adds the extra shapes the rules need (blurred letters, a smudge,
underlines, highlight boxes, digits with a comma) and a few invisible working copies of each letter.
The browser later writes only the rules, the colours and the name, so building a font takes milliseconds.

Run it with tools/base.sh. The exact tools it uses, with their checksums, are in make_base.py.lock.
"""
import base64, io, json, math, sys, unicodedata
import contourpy, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.reorderGlyphs import reorderGlyphs
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent

ASCII = [chr(c) for c in range(0x20, 0x7F)]
MORE = list("\u00a0’‘“”–—…•·°£€©®™§¿¡") + [chr(c) for c in range(0xC0, 0x100) if c not in (0xD7, 0xF7)] + list(
    "ŒœŠšŽžŸŁłĐđČčĆćĞğİıŞşŃńŚśŹźŻżĄąĘęĚěŘřŮůŐőŰűĀāĒēĪīŌōŪū")
SLOTS = 18         # sets of recolourable letters. The extension takes them all: every look of every part is in its fonts, and code colours need five
HIDDEN = [f"h{i}" for i in range(5)] + [look + width + end for look in "br" for width in ("", "s") for end in ("", "f")]  # see Form in src/engine/glyphs.ts
# How wide a cover is: as wide as Geist's letters are on average, in long keys and in phrases with their spaces. Chromium shapes every line of a paragraph again and
# expects it to come out about as wide as before, so when hidden text is wider or narrower than the text itself, long lines run off the page. test/parts.test.ts measures this.
COVERS = {"key": 576, "phrase": 460}
BLUR_LEVELS = 11   # a blur is this many see-through layers, widest first
BLUR = 160         # how far it spreads, in font units: enough that short words can't be read
DROP_FEATURES = {"aalt", "ss11"}
DROP_IN_MONO = {"liga"} # Geist Mono joins "->", "..." and 67 more signs into shapes that are drawn two or three cells wide but take up one, so they would sit on the letters before them
RESERVED = 1024    # lookup numbers kept free in front of Geist's own rules, for ours


def is_word(ch):
    return unicodedata.category(ch)[0] == "L" or ch.isdigit()


def composite(font, parts):
    g = Glyph(); g.numberOfContours = -1; g.components = []
    for name, dx, dy in parts:
        c = GlyphComponent(); c.glyphName = name; c.x, c.y = dx, dy; c.flags = 0x0204 if not (dx or dy or g.components) else 0x0004
        g.components.append(c)
    return g


def polygon(rings):
    pen = TTGlyphPen(None)
    for ring in rings:
        pen.moveTo(ring[0]); [pen.lineTo(p) for p in ring[1:]]; pen.closePath()
    return pen.glyph()


def rect(x0, y0, x1, y1):
    return polygon([[(x0, y0), (x0, y1), (x1, y1), (x1, y0)]])


def specks(x0, y0, x1, y1, *more):
    """Two invisible specks that say how far a glyph reaches. On a Mac, apps like Cursor cut off all colour of an installed font that lies beyond that."""
    pen = TTGlyphPen(None)
    for ring in (*more, [(x0, y0)] * 3, [(x1, y1)] * 3):
        pen.moveTo(ring[0]); [pen.lineTo(p) for p in ring[1:]]; pen.closePath()
    return pen.glyph(dropImpliedOnCurves=False)


def cover(w, over=22):
    """A solid bar, which is also what shows where colour fonts don't work. It reaches a little past its letter, or there would be a fine line between one and the next. The blur on top of it reaches much further."""
    return specks(-420, -640, w + 420, 1160, [(-over, -40), (-over, 560), (w + over, 560), (w + over, -40)])


def wave(width, top, amp, thick, period, over=20):
    """A squiggle that is equally thick everywhere. Every letter starts and ends on its middle line, going up, so neighbours join whatever their widths."""
    n = max(1, round(width / period)); q = width / n / 4; mid = top - amp - thick / 2; steep = math.pi * amp / 2 / q; t = math.hypot(1, steep)

    def side(d):
        """What lies `d` above the middle line, from left to right: a crossing, then a handle and a bend, a handle and a crossing, and so on."""
        pts = []
        for k in range(2 * n + 1):
            up = -1 if k % 2 else 1; x, y = 2 * q * k - up * steep * d / t, mid + d / t
            if k: pts.append((x - (y - bend) / (up * steep), bend))
            pts.append((x, y))
            if k < 2 * n: bend = mid + up * amp + d; pts += [(x + (bend - y) / (up * steep), bend), (2 * q * k + q, bend)]
        return pts

    there, back = side(thick / 2), side(-thick / 2)[::-1]; pen = TTGlyphPen(None); at = lambda p, way=0: (round(p[0] + way * over / t), round(p[1] + way * over * steep / t))
    pen.moveTo(at(there[0], -1))
    for pts, way in ((there, 1), (back, -1)):
        if way < 0: pen.lineTo(at(pts[0], 1))
        pen.lineTo(at(pts[0]))
        for i in range(1, len(pts), 2): pen.qCurveTo(at(pts[i]), at(pts[i + 1]))
        pen.lineTo(at(pts[-1], way))
    pen.closePath()
    return pen.glyph()


def simplify(pts, tol):
    if len(pts) < 3: return pts
    (x0, y0), (x1, y1) = pts[0], pts[-1]; dx, dy = x1 - x0, y1 - y0; d = math.hypot(dx, dy) or 1e-9; far, at = 0, 0
    for i in range(1, len(pts) - 1):
        x, y = pts[i]; e = abs(dy * (x - x0) - dx * (y - y0)) / d if d > 1e-6 else math.hypot(x - x0, y - y0)
        if e > far: far, at = e, i
    return simplify(pts[:at + 1], tol)[:-1] + simplify(pts[at:], tol) if far > tol else [pts[0], pts[-1]]


SCALE, PAD = 10, 70    # font units per pixel while blurring, and empty pixels around the drawing


def blurred(path, text, upem, shift=0):
    """Draw a letter, blur it for real, and return one outline per brightness step."""
    size = upem // SCALE; f = ImageFont.truetype(path, size); w = int(f.getlength(text)) + 2 * PAD; h = 2 * size + 2 * PAD; base = size + PAD
    im = Image.new("L", (w, h), 0); ImageDraw.Draw(im).text((PAD, base), text, fill=255, font=f, anchor="ls")
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(BLUR / SCALE)), dtype=float) / 255; levels = []
    gen = contourpy.contour_generator(x=np.arange(w) + .5, y=np.arange(h) + .5, z=a, fill_type="OuterOffset")
    for k in range(BLUR_LEVELS):
        rings = []; polys, offs = gen.filled(a.max() * (k + .5) / (BLUR_LEVELS + .5), 9)
        for pts, off in zip(polys, offs):
            for s, e in zip(off[:-1], off[1:]):
                ring = [((x - PAD) * SCALE + shift, (base - y) * SCALE) for x, y in pts[s:e - 1]]
                if len(ring) < 4: continue
                half = len(ring) // 2; r = simplify(ring[:half + 1], 6)[:-1] + simplify(ring[half:] + ring[:1], 6)[:-1]
                r = [(round(x), round(y)) for x, y in r]
                if len(set(r)) > 2: rings.append(r)
        levels.append(polygon(rings) if rings else Glyph())
    return levels


def main(src, out):
    font = TTFont(src, recalcTimestamp=False); mono = bool(font["post"].isFixedPitch) or len({font["hmtx"][font.getBestCmap()[ord(c)]][0] for c in "ilmW"}) == 1
    upem = font["head"].unitsPerEm; cmap = font.getBestCmap()

    # Things that belong to Geist's makers and must not travel with a changed font: their logo glyph and maker code.
    for t in font["cmap"].tables: t.cmap.pop(0xF8FF, None)
    gsub = font["GSUB"].table
    for rec in gsub.ScriptList.ScriptRecord:
        for ls in [rec.Script.DefaultLangSys] + [l.LangSys for l in rec.Script.LangSysRecord]:
            ls.FeatureIndex = [i for i in ls.FeatureIndex if gsub.FeatureList.FeatureRecord[i].FeatureTag not in DROP_FEATURES | (DROP_IN_MONO if mono else set())]

    chars, names = [], []
    for ch in ASCII + MORE:
        n = cmap.get(ord(ch))
        if n and n not in names: chars.append(ch); names.append(n)
    rest = [n for n in font.getGlyphOrder() if n not in set(names)]; reorderGlyphs(font, rest + names)
    glyf, hmtx = font["glyf"], font["hmtx"]; order = list(font.getGlyphOrder()); blocks = {}

    def add(name, glyph, advance):
        glyf.glyphs[name] = glyph; glyph.recalcBounds(glyf) if hasattr(glyph, "recalcBounds") and (glyph.numberOfContours if hasattr(glyph, "numberOfContours") else 0) else None
        hmtx.metrics[name] = (advance, getattr(glyph, "xMin", 0) or 0); order.append(name); return len(order) - 1

    def block(key, make):
        blocks[key] = len(order)
        for i, n in enumerate(names): add(f"{n}.{key}", *make(i, n))
    asc, desc = 960, -220; widths = {}; over = 45
    for n in names:
        w = hmtx[n][0]
        if w not in widths:
            widths[w] = dict(line=add(f"line.{w}", rect(-over, -156, w + over, -94), w), wave=add(f"wave.{w}", wave(w, -72, 48, 66, 310), w),
                             thin=add(f"thin.{w}", rect(-over, -144, w + over, -98), w), box=add(f"box.{w}", rect(0, desc, w + over, asc), w),
                             strike=add(f"strike.{w}", rect(-over, 235, w + over, 290), w))
    per_char = {k: [widths[hmtx[n][0]][k] for n in names] for k in ("line", "wave", "thin", "box", "strike")}

    for w, of in widths.items():
        all = [glyf[order[g]] for g in of.values()]; add(f"speck.{w}", specks(min(g.xMin for g in all), min(g.yMin for g in all), max(g.xMax for g in all), max(g.yMax for g in all)), w)

    copy = lambda i, n: (composite(font, [(n, 0, 0)]) if glyf[n].numberOfContours else Glyph(), hmtx[n][0])
    # Letters that get painted, spaces too. They reach as far as their box and their lines do.
    painted = lambda i, n: (composite(font, [(n, 0, 0)] * bool(glyf[n].numberOfContours) + [(f"speck.{hmtx[n][0]}", 0, 0)]), hmtx[n][0])
    blocks["p"] = len(rest)
    for key in ["f", "k", "kf", "t"]: block(key, copy)
    for i in range(SLOTS): block(f"s{i}", painted)

    # Real blurs. Every hidden character of a key uses one shared smudge, and so does every one of a phrase, so nothing about the letter underneath is in the picture.
    # Words that are only rude keep their own blurred shape, because there is nothing secret about them.
    blur = {"chars": [], "at": 0, "levels": BLUR_LEVELS}; letters = [c for c in chars if c.isalpha() and ord(c) < 128]; made = {}
    for c in letters: made[c] = [add(f"{names[chars.index(c)]}.blur{k}", g, hmtx[cmap[ord(c)]][0]) for k, g in enumerate(blurred(src, c, upem))]
    blur["at"] = len(order); blur["chars"] = "".join(letters)
    for c in letters:
        w = hmtx[cmap[ord(c)]][0]; add(f"{names[chars.index(c)]}.blur", cover(w), w)
    blur["layers"] = [made[c] for c in letters]
    covers = {}; e = hmtx[cmap[ord("e")]][0]
    for kind, cell in COVERS.items():
        if mono: cell = e
        smudge = blurred(src, "e", upem, (cell - e) // 2)
        covers[kind] = dict(smudge=[add(f"{kind}.smudge{k}", g, cell) for k, g in enumerate(smudge)], glyphs=[add(f"{kind}.hide{i}", cover(cell), cell) for i in range(8 if kind == "key" else 4)])
    nil = add("nil", Glyph(), 0)

    # Digits that carry a comma to the next group, and three counting copies used while working out where the commas go.
    digits = {}
    comma = cmap[ord(",")]; cw = hmtx[comma][0]
    for s in range(3):
        digits[f"d{s}"] = len(order)
        for d in "0123456789": n = cmap[ord(d)]; add(f"{n}.d{s}", *painted(0, n))
    digits["dc"] = len(order)
    for d in "0123456789":
        n = cmap[ord(d)]; w = hmtx[n][0]
        if mono:
            g = composite(font, [(n, 0, 0), (comma, 0, 0)]); c = g.components[1]; c.transform = [[.62, 0], [0, .62]]; c.x, c.y = round(w - cw * .62 / 2), -20; add(f"{n}.dc", g, w)
        else: add(f"{n}.dc", composite(font, [(n, 0, 0), (comma, w, 0)]), w + cw)
    # Letters on their way to a cover. The rules can still tell which is which, and there is nothing to see: one that a rule forgot would be a gap, not a letter.
    for key in HIDDEN: block(key, lambda i, n: (Glyph(), hmtx[n][0]))
    font.setGlyphOrder(order); glyf.glyphOrder = order; font["maxp"].numGlyphs = len(order)

    gd = font["GDEF"].table.GlyphClassDef.classDefs
    for n in order[len(rest) + len(names):]: gd[n] = 1

    # Marked letters keep the spacing of the plain ones.
    sets = [f"s{i}" for i in range(SLOTS)]; own = set(names); kern_pairs = 0
    if "GPOS" in font:
        for lk in font["GPOS"].table.LookupList.Lookup:
            for st in lk.SubTable:
                st = getattr(st, "ExtSubTable", st)
                if st.LookupType != 2: continue
                have = list(st.Coverage.glyphs)
                if st.Format == 2:
                    for s in sets:
                        for g in have:
                            if g in own:
                                st.Coverage.glyphs.append(f"{g}.{s}")
                                if g in st.ClassDef1.classDefs: st.ClassDef1.classDefs[f"{g}.{s}"] = st.ClassDef1.classDefs[g]
                        for g, c in list(st.ClassDef2.classDefs.items()):
                            if g in own: st.ClassDef2.classDefs[f"{g}.{s}"] = c
                    st.Coverage.glyphs.sort(key=font.getGlyphID)
                else: kern_pairs += sum(len(p.PairValueRecord) for p in st.PairSet)

    # Geist's own rules, moved up so ours can sit in front of them.
    feats = [(r.FeatureTag, list(r.Feature.LookupListIndex)) for r in gsub.FeatureList.FeatureRecord]
    for lk in gsub.LookupList.Lookup:
        for st in lk.SubTable:
            st = getattr(st, "ExtSubTable", st)
            stack = [st]
            while stack:
                o = stack.pop()
                if type(o).__name__ in ("SubstLookupRecord",): o.LookupListIndex += RESERVED; continue
                for v in getattr(o, "__dict__", {}).values():
                    for x in (v if isinstance(v, list) else [v]):
                        if hasattr(x, "__dict__") and type(x).__name__ not in ("Coverage", "ClassDef"): stack.append(x)
    raw = font["GSUB"].compile(font); at = int.from_bytes(raw[8:10], "big"); count = int.from_bytes(raw[at:at + 2], "big")
    offs = [int.from_bytes(raw[at + 2 + 2 * i:at + 4 + 2 * i], "big") for i in range(count)]; first = min(offs); body = raw[at + first:]
    scripts = [dict(tag=r.ScriptTag, langs=[dict(tag=None, features=r.Script.DefaultLangSys.FeatureIndex)] + [dict(tag=l.LangSysTag, features=l.LangSys.FeatureIndex) for l in r.Script.LangSysRecord]) for r in gsub.ScriptList.ScriptRecord]

    for t in ("GSUB", "name", "meta", "DSIG", "COLR", "CPAL"):
        if t in font: del font[t]
    font["post"].formatType = 3.0; font["OS/2"].achVendID = "SPRC"; font["OS/2"].usMaxContext = 64
    buf = io.BytesIO(); font.save(buf); open(out + ".ttf", "wb").write(buf.getvalue())
    info = dict(mono=mono, upem=upem, glyphs=len(order), chars="".join(chars), advances=[hmtx[n][0] for n in names], word="".join(c for c in chars if is_word(c)), blocks=blocks, slots=SLOTS, marks=per_char, blur=blur,
                covers=covers, nil=nil, digits=digits, rules=dict(reserved=RESERVED, offsets=[o - first for o in offs], features=feats, scripts=scripts, body=base64.b64encode(body).decode()))
    json.dump(info, open(out + ".json", "w"), ensure_ascii=False, separators=(",", ":"))
    print(out, "mono" if mono else "sans", "glyphs", len(order), "bytes", len(buf.getvalue()), "json", len(json.dumps(info, separators=(",", ":"))), "chars", len(chars), "widths", len(widths), "kern exceptions not copied", kern_pairs)


main(sys.argv[1], sys.argv[2])
