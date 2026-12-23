"""Generate the ST-3215-C018 and its two aluminium horns (manifold3d 4)."""
from collections import defaultdict
import json
from math import cos, sin, tau

from manifold3d import CrossSection, Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'motor_feetech_st3215_c018'
COLORS = dict(shell='272b31', cover='393c42', seam='101419', brass='e8ac43',
              steel='181b20', socket='eee9d9', ink='f5f8ff', yellow='ffdc36',
              red='e33e27', counter_axis='20252e', drive_disc='c2cbd4', idler_disc='c2cbd4')
# The 12.5 dimension runs from the case centreline to the common axis.
AXIS = 12.5
LENGTH, WIDTH = 45.23, 24.73
BACK, FRONT = 0, 29
PIVOT, TIP = BACK-4.1, FRONT+3.4
# Estimated seating clearances. Disc thicknesses from the STS3215 drawing.
DRIVE_FACE, IDLER_FACE = FRONT+.2+4.5, BACK-.5-3.1
PATTERN = [(7,0), (0,7), (-7,0), (0,-7)]


def case(z, height, inset=0):
    x, y = LENGTH/2-inset, WIDTH/2-inset
    profile = [(-x,-y+1.6),(-x+1.6,-y),(x-3,-y),(x,-y+3),
               (x,y-3),(x-3,y),(-x+1.6,y),(-x,y-1.6)]
    return CrossSection(profile).extrude(height).translate((0,0,z))


def rear(g):
    # Recessed 5264 pair on the counter-axis face, opening toward -Z.
    base = case(BACK, 9.5)
    base -= box(-1.1, 0, -1, 6, 21.3, 7)
    for y in (-5.2, 5.2):
        socket = box(-1.1, y, .4, 5.7, 10.1, 5.6)
        socket -= box(-1.1, y, .2, 4.5, 9, 5)
        socket -= box(-3.65, y, 0, 1, 3.5, 3)
        g['socket'].append(socket)
        for dy in (-2.54, 0, 2.54):
            g['brass'].append(box(-.85, y+dy, 1.2, .64, .64, 4))
    # Moulded rear step with a sloping lead-in below the plugs.
    step = Solid.batch_hull([box(-13.1,0,-1.45,17.4,21.8,1.45),
                             box(-13.1,0,-3.65,12.4,18.3,.1)])
    step -= rounded(-13.1,0,-4,6.6,12.4,.65,.7)
    step -= cyl(-13.1,0,-4,1.1,4.1)
    for sign in (-1,1):
        y = sign*10.4
        ear = box(3.75,sign*9.52,-1.45,3.7,5.69,1.45)
        for x in (-20.45,4.1):
            bore = cyl(x,y,-4,1.04,9)
            base -= bore
            ear -= bore
            step -= bore
        g['cover'].append(ear)
    base -= box(21,0,-1,4,2,2)
    g['shell'].extend([base,step])
    # The black post supports the freely turning disc. It is not a second spline.
    pilot = cyl(AXIS,0,PIVOT-.1,1.25,4.3)
    g['cover'].append(cyl(AXIS,0,-.3,5,.3)-pilot)
    post = cyl(AXIS,0,PIVOT+.2,3,-PIVOT-.5)
    post += Solid.cylinder(.2,2.8,3,quality=32).translate((AXIS,0,PIVOT))
    g['counter_axis'].append(post-pilot)


def front(g):
    lid = case(23.2, FRONT-23.2)
    # Raised screw rails stop short of the rotating horn.
    for sign in (-1,1):
        rail = box(-8.1,sign*9.7,FRONT,28.2,4.8,1.45) ^ case(FRONT,1.45)
        rail -= cyl(AXIS,0,28,10.6,4)
        for x in (-16.45,4.1):
            hole = cyl(x,sign*10.35,24,1,7)
            lid -= hole
            rail -= hole
        for x in (-19.95,19.4):
            y = sign*9.15
            pocket = cyl(x,y,27,1.95,4)
            lid -= pocket
            rail -= pocket
            top = 30.35 if x<0 else 28.9
            head = cyl(x,y,27,1.75,top-27)
            head -= box(x,y,top-.55,2.5,.55,1) + box(x,y,top-.55,.55,2.5,1)
            g['steel'].append(head)
        g['cover'].append(rail)
    g['cover'].append(lid)
    g['seam'].append(rounded(-10,0,FRONT,17.2,11.8,.14,.8))
    # Label runs along the long axis.
    for word,y,size,color in [('FEETECH',-3.25,2.15,'ink'),('STS3215-12V',3.3,1.4,'yellow')]:
        strokes = defaultdict(list)
        legend(strokes,word,0,0,0,size,color)
        for s in strokes[color]:
            g[color].append(s.rotate((0,0,-90)).translate((-10,y,FRONT+.14)))
    g['red'].append(box(-10,-1.5,FRONT+.14,14.4,.4,.03))
    for i in range(7):
        x = -16+i*2
        g['yellow'].append(box(x,0,FRONT+.14,.24,1.8,.03))
        if i<6:
            g['yellow'].append(box(x+1,(-1)**i*.8,FRONT+.14,2,.22,.03))
    # Nominal 25T spline. Keep the central screw pilot open.
    g['shell'].append(cyl(AXIS,0,FRONT,4.85,.12)-cyl(AXIS,0,FRONT-.1,3.1,.4))
    for angle in range(0,360,45):
        tick = box(9.18,0,0,1.65,.32,.1).rotate((0,0,angle))
        g['seam'].append(tick.translate((AXIS,0,FRONT)))
    teeth = [(r*cos(i*tau/50),r*sin(i*tau/50)) for i in range(50)
             for r in [2.95 if i%2 else 2.62]]
    shaft = CrossSection(teeth).extrude(TIP-FRONT).translate((AXIS,0,FRONT))
    g['brass'].append(shaft-cyl(AXIS,0,FRONT-.1,1.5,4))


def disc(driven):
    # Model both with the hub towards the case and the flat face outwards.
    thickness, plate = (4.5,2.5) if driven else (3.1,2.1)
    radius = 19.95/2
    rim = Solid.cylinder(plate-.25,radius,quality=64).translate((0,0,thickness-plate))
    rim += Solid.cylinder(.25,radius,radius-.25,quality=64).translate((0,0,thickness-.25))
    rim += cyl(0,0,0,4.5,thickness-plate)
    if driven:
        rim -= cyl(0,0,-.1,3,3.7)
        rim -= cyl(0,0,3.5,1.6,1.1)
    else:
        rim -= cyl(0,0,-.1,6.05/2,3.3)
    for x,y in PATTERN:
        # Match the 48 facets of the nominal M3 shank at the threaded interface.
        rim -= Solid.cylinder(thickness+.1,1.5,quality=48).translate((x,y,0))
        rim -= Solid.cylinder(.35,1.5,1.85,quality=48).translate((x,y,thickness-.3))
    if driven:
        return rim.translate((AXIS,0,DRIVE_FACE-thickness))
    return rim.rotate((180,0,0)).translate((AXIS,0,IDLER_FACE+thickness))


def servo():
    g = defaultdict(list)
    rear(g)
    g['shell'].append(case(9.7,13.3,.08))
    for z in (9.5,23):
        g['seam'].append(case(z,.2,.3))
    front(g)
    g['drive_disc'].append(disc(True))
    g['idler_disc'].append(disc(False))
    return g


if __name__ == '__main__':
    obj, center = export('Feetech ST-3215-C018', servo(), COLORS)
    (ROOT / (ID+'.obj')).write_text(obj, encoding='utf-8')
    path = ROOT / 'library.json'
    data = json.loads(path.read_text(encoding='utf-8'))
    def local(z):
        return [AXIS,0,round(z-center[2],4)]
    data[ID]['placement'].update(shaftEnds=[local(TIP)],seat=[0,0,local(BACK)[2]],
                                 counterAxis=local(PIVOT),discFaces=[local(DRIVE_FACE),local(IDLER_FACE)])
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
