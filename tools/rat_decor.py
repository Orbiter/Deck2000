"""Flat-backed trim and raised nameplates for the RAT family. Dimensions in mm."""
import csv
import re
from collections import Counter
from functools import lru_cache

from manifold3d import Manifold
import brand
from rat_hardware import DOCS, prism, chamfer
from variant_mesh import save_obj, save_stl

ORANGE, ICE, BONE, GOLD = '#ff4819', '#3ef4e4', '#edf1e8', '#ffbd20'
VIOLET, LIME, PINK, ARMOR = '#9864ff', '#d2ff17', '#ff2951', '#53617a'
COLORS = {ORANGE:'Orange', ICE:'Cyan', BONE:'Ivory', GOLD:'Yellow',
          VIOLET:'Violet', LIME:'Lime', PINK:'Pink', ARMOR:'Slate', None:'Nameplate'}


def logo(number):
    # A thin shared baseline keeps each word aligned during printing and bonding.
    def glyph(points):
        return prism([(x+.14*y,y) for x,y in points],0,2)
    if number:
        part = glyph([(0,4),(4,0),(18,0),(22,4),(22,21),(18,25),(4,25),(0,21)])
        part -= glyph([(7,6),(15,6),(15,19),(7,19)])
        part += glyph([(24,13),(31,20),(31,0),(38,0),(38,25),(31,25),(24,18)])
        part += glyph([(9,0),(36,0),(36,2),(9,2)])
    else:
        part = glyph([(0,0),(7,0),(7,9),(10,9),(15,0),(23,0),(17,10),
                      (21,14),(21,21),(17,25),(0,25)])
        part -= glyph([(7,15),(14,15),(14,19),(7,19)])
        a = glyph([(24,0),(31,0),(32,5),(40,5),(41,0),(48,0),(41,25),(31,25)])
        part += a - glyph([(33,10),(39,10),(36,20)])
        part += glyph([(46,19),(54,19),(54,0),(61,0),(61,19),(69,19),(69,25),(46,25)])
        part += glyph([(5,0),(59,0),(59,2),(5,2)])
    w,h = (27 if number else 46),16
    return part.scale((w/(part.bounding_box()[3]-part.bounding_box()[0]),h/25,1))


GRILLE = 'decor_grille_040_020_002'
STRIP = 'decor_strip_030_010_002'
MARK = 'decor_mark_010_010_002'
RAT = 'decor_rat_046_016_002'
DIGITS = 'decor_digits_027_016_002'
# Width, length and corner cut. All tiles are through-cut, reversible and 2 mm thick.
TILES = {GRILLE:(40,20,3), STRIP:(30,10,2), MARK:(10,10,2)}
# Leave the center stripe and the external side rail clear.
INTAKE_ROWS = (21,51)


def apertures(tile, inset=0):
    """Use the same profile to cut air passages in a supporting panel.
    A small inset on the panel leaves a margin for aligning the tile.
    """
    cuts = Manifold()
    if tile == GRILLE:
        a,b = 17-inset,1.65-inset
        for y in (-5,0,5):
            cuts += prism([(-a,y-b-1.6),(a,y-b+1.6),(a,y+b+1.6),(-a,y+b-1.6)],-1,16)
    else:
        a,b = (2.3 if tile==MARK else 1.4)-inset,3.2-inset
        for x in ([0] if tile==MARK else range(-10,11,5)):
            cuts += prism([(x-a-1.35,-b),(x+a-1.35,-b),(x+a+1.35,b),(x-a+1.35,b)],-1,16)
    return cuts


def tile(key):
    w,h,cut = TILES[key]
    return chamfer(0,0,0,w,h,2,cut) - apertures(key)


@lru_cache(None)
def designs():
    return {
        GRILLE: (tile(GRILLE), 'Grille · 40 × 20', 'Three open slots. Stack in rows or flip one grille to form a chevron pair.'),
        STRIP: (tile(STRIP), 'Strip · 30 × 10', 'Use as a vent, edge trim or warning stripe. Turn upright for narrow rails.'),
        MARK: (tile(MARK), 'Marker · 10 × 10', 'One diagonal slash. Flip for the opposite angle or repeat in a row.'),
        RAT: (logo(False), 'RAT lettering', 'Optional badge. A shared baseline holds the three letters together.'),
        DIGITS: (logo(True), '01 numerals', 'Optional badge. Center on the right inlay or use the placement sheet for your model.'),
        **{key:(brand.badge(key),f'DECK2000.org · {w} × {h}',brand.NOTE)
           for key,(w,h) in brand.SIZES.items()},
    }


def publish():
    brand.publish()
    for key,(part,title,note) in designs().items():
        if key in brand.SIZES:
            continue
        path = DOCS/'parts'/(key+'.obj')
        save_obj(path,part,title+'. Flat glue-on trim, 2 mm thick. '+note)
        save_stl(path.with_suffix('.stl'),part,key)
    # A single small test print shared by all three guides, without the badge.
    sample = tile(GRILLE) + tile(STRIP).translate((-5,19,0)) + tile(MARK).translate((19,19,0))
    assert len(sample.decompose()) == len(TILES)
    target = DOCS/'models/rat01/decor'
    target.mkdir(exist_ok=True)
    save_stl(target/'sample.stl',sample,'One of each reversible tile / 2 mm')


def install(add, layout):
    top = (0,0,0)
    front = (90,0,0)
    back = (90,0,180)
    side = (90,0,90)
    def place(key,part,pos,color,rotation=top):
        add(key,part,pos,rotation,color)

    wide, mini = layout=='rover', layout=='mini'
    lid = 'shell' if mini else 'lid'
    if wide:
        # Keep the vents and the 20 mm slot rows clear. The central 80 mm
        # badge now lives on the solid rear inlay.
        place('lid-lettering',RAT,(-70,-53,78.002),BONE)
        place('lid-number',DIGITS,(70,-53,78.002),ORANGE)
        place('rear-nameplate',brand.WIDE,(0,81,40),None,back)
        for s,label in [(-1,'left'),(1,'right')]:
            place(label+'-wall-warning',STRIP,(113*s,-36,36),GOLD,side)
            for f,end in [(-1,'front'),(1,'rear')]:
                face = front if f<0 else back
                name = end+'-'+label
                for row,height in [('upper',50),('lower',28)]:
                    if s < 0 and row == 'upper':
                        continue  # Interchangeable range tile in the full-size build.
                    place(name+'-'+row,GRILLE,(85*s,81*f,height),ORANGE,face)
                place(name+'-stripe',STRIP,(85*s,81*f,11),GOLD,face)
                place('lid-grip-'+name,MARK,(-83 if s<0 else 84,6*f,108.002),ORANGE)
            place('lid-vent-'+label,GRILLE,(70*s,53,78.002),ARMOR)
            place('rear-stripe-'+label,STRIP,(0,81,40+s*16),ICE,back)
        return
    y,z,color = {'sprint':(37,74,LIME),'mini':(-38,44,PINK)}[layout]
    place(lid+'-lettering',RAT,(-15 if mini else 0,y,z),BONE)
    place(lid+'-number',DIGITS,(24.5 if mini else 0,y if mini else 55,z),color)
    if not mini:
        place('front-nameplate',brand.COMPACT,(0,-78,15),None,front)
    end = 0 if mini else 30
    accent = PINK if mini else VIOLET
    place('front-chin',STRIP,(0,-81,9+end),ARMOR,front)
    for s,label in [(-1,'left'),(1,'right')]:
        place('rear-vent-'+label,STRIP,(s*22,80,21+end),accent,(90,90,180))
        for f,edge in [(-1,'front'),(1,'rear')]:
            place(edge+'-marker-'+label,MARK,(s*33,-83 if f<0 else 82,15+end),ICE,front if s>0 else back)
        if mini:
            for edge,f in [('front',-1),('rear',1)]:
                place(f'{edge}-{label}-stripe',STRIP,(s*50,79*f,20),PINK,(90,90*s,0 if f<0 else 180))
            place('shell-chevron-'+label,GRILLE,(s*22,34,44),ARMOR,(0,180 if s<0 else 0,0))
            place('shell-stripe-'+label,STRIP,(s*22,52,44),accent)
        else:
            place('lid-hook-'+label,MARK,(6*s,10,114),LIME,(0,180 if s<0 else 0,0))
            for n,z in enumerate(INTAKE_ROWS):
                place(f'{label}-wall-vent-{n}',GRILLE,(43*s,-36,z),LIME,side)
            place(label+'-wall-stripe',STRIP,(43*s,-36,36),VIOLET,side)


def print_sets(folder, model, counts):
    """Place all copies flat, including the ones reversed on the chassis."""
    destination = folder/'decor'
    destination.mkdir(exist_ok=True)
    links = []
    for color in sorted(set(c for _,c in counts),key=COLORS.get):
        name = COLORS[color]
        solids = [designs()[part][0] for (part,c),qty in counts.items() if c==color for _ in range(qty)]
        packed = []
        x = y = row = 0
        for solid in sorted(solids,key=lambda m:m.bounding_box()[4]-m.bounding_box()[1],reverse=True):
            a,b,z,u,v,_ = solid.bounding_box()
            if x+u-a>160:
                y += row+4
                x = row = 0
            packed.append(solid.translate((x-a,y-b,-z)))
            row = max(row,v-b)
            x += u-a+4
        plate = sum(packed,Manifold())
        assert len(plate.decompose()) == len(packed) and y+row<=160
        filename = model['id']+'-'+name.lower()+'.stl'
        save_stl(destination/filename,plate,filename)
        swatch = color or f'linear-gradient(135deg,#{brand.BASE} 50%,#{brand.INK} 50%)'
        links.append(f'<a href="decor/{filename}" download style="--swatch:{swatch}">{name} · {len(packed)}×</a>')
    page = DOCS.parent/'tools'/'guides'/(folder.name+'.html')
    text = page.read_text()
    total = sum(counts.values())
    text = re.sub(r'\d+ glue-on pieces',f'{total} glue-on pieces',text)
    text = re.sub(r'for all \d+ pieces',f'for all {total} pieces',text)
    start = text.index('<div class="decor-files">') + len('<div class="decor-files">')
    end = text.index('</div>',start)
    page.write_text(text[:start]+'\n'+'\n'.join(links)+'\n'+text[end:])
    alignment(destination/'placement.svg',model)


def alignment(path,model):
    """A4 landscape. Trace the installed contours, including flipped stencils."""
    wide = model['id']=='rat01'
    mini = model['id']=='rat01-mini'
    cx = 117 if wide else 80
    end_cx = 205 if mini else 181
    sonar_top = 43 if mini else 29
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">',
           '<rect width="297" height="210" fill="white"/>',
           '<style>text{font:3.3px sans-serif;fill:#253044}.head{font:bold 4.7px sans-serif}.key{font:bold 3.2px monospace}</style>',
           f'<text class="head" x="9" y="12">{model["name"]}   /   DECOR   ·   1:1</text>',
           '<text x="9" y="19">Print at 100% on A4 landscape. Check the 50 mm line before marking.</text>',
           '<path d="M233 11h50 M233 9v4 M283 9v4" stroke="#253044" stroke-width=".25"/>',
           '<text x="252" y="18">50 mm</text>',
           f'<text class="key" x="{cx}" y="29" text-anchor="middle">REAR</text>',
           f'<text class="key" x="{cx}" y="190" text-anchor="middle">FRONT / SONAR</text>',
           '<g fill="none" stroke="#495a74" stroke-width=".25">']
    if wide:
        svg += ['<rect x="7" y="33" width="220" height="150"/>',
                '<path d="M87 33v150 M147 33v150"/>',
                '<rect x="236" y="47" width="50" height="80" rx="2"/>',
                '<text x="236" y="43" class="key">END PLATE ×4</text>',
                '<text x="234" y="179">At X −85, replace the upper</text>',
                '<text x="234" y="185">grille with the optional</text>',
                '<text x="234" y="191">LiDAR tile at both ends.</text>',
                '<text x="234" y="136">Rear badge at Z 40.</text>',
                '<text x="234" y="142">Cyan strips at Z 24, 56.</text>',
                '<text x="234" y="152">Center side stripes</text>',
                '<text x="234" y="158">36 mm ahead of the</text>',
                '<text x="234" y="164">axle panel midpoint,</text>',
                '<text x="234" y="170">36 mm above its base.</text>']
    else:
        outline = ('M20 33H140V183H20Z' if mini else 'M40 33H120V183H40Z')
        svg += [f'<path d="{outline}"/>',
                f'<g transform="translate({end_cx-205} 0)">',
                f'<rect x="165" y="{sonar_top}" width="80" height="50" rx="2"/>',
                '<rect x="165" y="119" width="80" height="50" rx="2"/>',
                f'<text x="165" y="{sonar_top-4}" class="key">SONAR PLATE</text>',
                '<text x="165" y="115" class="key">SWITCH PLATE</text>']
        if mini:
            for x in (145,245):
                for y in (sonar_top+10,129):
                    svg.append(f'<rect x="{x}" y="{y}" width="20" height="40"/>')
        else:
            svg.append(f'<rect x="165" y="{sonar_top+50}" width="80" height="30" rx="2"/>')
        for x in (191.75,218.25):
            svg.append(f'<circle cx="{x}" cy="{sonar_top+23.65}" r="8.85"/>')
        svg.append('<rect x="195.4" y="140.4" width="19.2" height="13.2"/></g>')
        if not mini:
            for label,y in [('RIGHT',68),('LEFT',144)]:
                svg.append(f'<text x="233" y="{y-33}" class="key">{label} INTAKE</text>')
                svg.append(f'<path d="M259 {y-30}v60 M230 {y}h58" stroke-dasharray="2 2"/>')
    svg += ['</g>',f'<path d="M{cx} 32V184 M{cx-(110 if wide else 57)} 108h{220 if wide else 114}" stroke="#8292a8" stroke-dasharray="2 2" stroke-width=".2"/>']
    for i in model['instances']:
        if not i.get('part','').startswith('decor_'):
            continue
        x,y,z = i['position']
        key = i['id']
        part = designs()[i['part']][0].rotate(i['rotation'])
        if key.startswith(('lid-','shell-')):
            u,v = cx+x,108-y
        elif wide and key.startswith('front-right-'):
            u,v = 261+x-85,127-z
        elif not wide and key.startswith(('front-','rear-')):
            u,v = end_cx+(x if y<0 else -x),(sonar_top+50 if y<0 else 169)-z+(0 if mini else 30)
        elif not mini and not wide and '-wall-' in key:
            # Look straight at the outside of each assembled motor wall.
            u,v = 259,(68 if x>0 else 144)+36-z
            part = part.rotate((0,0,-90 if x>0 else 90)).rotate((-90,0,0))
        else:
            continue
        if key.startswith(('front-','rear-')):
            part = part.rotate((0,0,0 if y<0 else 180)).rotate((-90,0,0))
        a,b,d,e,f,g = part.bounding_box()
        assert abs(g-d-2)<.001, key
        layers = ([(d+.5,'#'+brand.BASE),(g-.4,'#'+brand.INK)] if i['part'] in brand.SIZES
                  else [((d+g)/2,i['color'])])
        for height,color in layers:
            contours = []
            for poly in part.slice(height).to_polygons():
                contours.append('M'+' '.join(f'{u+px-(a+e)/2:.3f},{v-py+(b+f)/2:.3f}' for px,py in poly)+'Z')
            svg.append(f'<path fill="{color}" stroke="#233246" stroke-width=".18" fill-rule="evenodd" d="{" ".join(contours)}"/>')
    svg += ['<text x="9" y="201">Trace the outside edges only. Dry-fit on the printed pads before bonding. The dashed lines mark the lid center.</text>','</svg>']
    path.write_text('\n'.join(svg)+'\n')


def update_bill(folder, model):
    """Derive the colour runs and glue locations from the same model as the viewer."""
    path = folder/'bom.csv'
    with path.open() as stream:
        rows = [r for r in csv.reader(stream) if r[0]!='Decor']
    counts = Counter((i['part'],i.get('color')) for i in model['instances']
                     if i.get('part','').startswith('decor_'))
    print_sets(folder,model,counts)
    items = []
    for key,(_,title,note) in designs().items():
        colors = [(qty,COLORS[c]) for (part,c),qty in counts.items() if part==key]
        if colors:
            label = ', '.join(f'{qty}× {color}' for qty,color in colors)
            items.append(['Decor',sum(qty for qty,_ in colors),title,key,label+' · '+note])
    start = next(i for i,row in enumerate(rows) if row[0] in ('Custom','Catalog'))
    rows[start:start] = items
    with path.open('w') as stream:
        csv.writer(stream,lineterminator='\n').writerows(rows)


if __name__ == '__main__':
    publish()
