"""Two-height DECK2000.org nameplates. The second filament starts at Z 1.2 mm."""
from functools import lru_cache

from manifold3d import CrossSection
from rat_hardware import DOCS, chamfer, finish
from variant_mesh import save_stl

WIDE = 'decor_deck2000_080_010_002'
COMPACT = 'decor_deck2000_060_008_002'
SIZES = {WIDE: (80, 10), COMPACT: (60, 8)}
SWAP = 1.2
BASE, INK = '172132', 'edf1e8'
NOTE = 'Print flat, letters up. Change from graphite to ivory at Z 1.2 mm. Glue the flat back to the panel.'


def wordmark():
    """Original angular letterforms, inclined together after spacing."""
    def polygon(*points):
        return CrossSection(points)

    def ring(w, h, cut, stroke):
        def outline(l, b, r, t, c):
            return polygon((l+c,b),(r-c,b),(r,b+c),(r,t-c),(r-c,t),(l+c,t),(l,t-c),(l,b+c))
        return outline(0,0,w,h,cut) - outline(stroke,stroke,w-stroke,h-stroke,cut*.4)

    d = polygon((0,0),(6,0),(8,2),(8,8),(6,10),(0,10))
    d -= polygon((2.3,2),(5,2),(5.7,2.7),(5.7,7.3),(5,8),(2.3,8))
    e = polygon((0,0),(7,0),(7,2),(2.3,2),(2.3,4.1),(6.2,4.1),(6.2,6),
                (2.3,6),(2.3,8),(7,8),(7,10),(0,10))
    c = ring(8,10,1.8,2.2) - CrossSection.square((4,3.8)).translate((5,3.1))
    k = polygon((0,0),(2.3,0),(2.3,4),(3.3,4),(5.9,0),(8.6,0),(5.1,5.2),
                (8.5,10),(5.8,10),(3.3,6.1),(2.3,6.1),(2.3,10),(0,10))
    two = polygon((0,0),(7.7,0),(7.7,2),(2.3,2),(2.3,3),(7.7,5.6),(7.7,8.5),
                  (6.2,10),(0,10),(0,8),(5.4,8),(5.4,6.9),(0,4.3))
    zero = ring(7.7,10,1.75,2.15)
    dot = CrossSection.square((2.15,2.15))
    o = ring(6.6,7,1.4,1.9)
    r = polygon((0,0),(2,0),(2,4.3),(2.8,5.1),(5,5.1),(5,7),(2.55,7),(1.8,6.25),(1.8,7),(0,7))
    g = ring(6.6,7,1.3,1.85)
    g += polygon((4.7,7),(4.7,-1.25),(.35,-1.25),(.35,-3),(5.25,-3),(6.6,-1.65),(6.6,7))
    # Three slashes repeat the warning marks on the sensor panels.
    slash = polygon((0,0),(2.1,0),(3.9,10),(1.8,10))
    line = slash + slash.translate((3.7,0)) + slash.translate((7.4,0))
    x = 14
    for letter in (d,e,c,k,two,zero,zero,zero,dot,o,r,g):
        line += letter.translate((x,.6 if letter in (o,r,g) else 0))
        x += letter.bounds()[2] + 1.55
    return line.transform(((1,.12,0),(0,1,0)))


@lru_cache(None)
def badge(key):
    w,h = SIZES[key]
    base = chamfer(0,0,0,w,h,SWAP,1.5)
    text = wordmark()
    l,b,r,t = text.bounds()
    text = text.translate((-(l+r)/2,-(b+t)/2)).scale(((w-5)/(r-l),(h-2)/(t-b)))
    text = text.translate((0,-.25))
    return base + text.extrude(2-SWAP).translate((0,0,SWAP))


def publish():
    for key,(w,h) in SIZES.items():
        path = DOCS/'parts'/(key+'.obj')
        part = badge(key)
        description = f'DECK2000.org · {w} × {h} × 2 mm. Raised lettering on a chamfered nameplate. '+NOTE
        finish(path,part,description,{},BASE,raised=(SWAP,INK))
        save_stl(path.with_suffix('.stl'),part,'DECK2000.org / change filament at 1.2 mm')


if __name__ == '__main__':
    publish()

