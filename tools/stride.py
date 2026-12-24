"""Rebuild STRIDE and its reusable printed parts with manifold3d 4."""
import json
from math import acos, atan2, cos, degrees, hypot, sin

from manifold3d import Manifold as Solid
from inlays import GRID
from pcb import cyl, rounded
from robot_joints import HORN, SERVO, STOCK, TWIN, horn_cut, item, sg90_opening
from sg90_servo import AXIS_Y
from stride_layout import LEVER, LINK, MODEL, register
from variant_mesh import DOCS, save_obj, save_stl

RAIL = 'rail_m3_040_010_018'
UPPER, LOWER = 40 + AXIS_Y, 40
REACH, OFFSET, TOE = 74, 7, 6
INK, SHELL, ACCENT = '#253449', '#f4eee0', '#ff651c'


def crossbar():
    # End seats lie 5 mm above the base. The raised deck leaves 3 mm
    # above a 40 mm side plate with its upper holes 10 mm from the edge.
    bar = rounded(0,0,0,40,10,18,1)
    for sign in (-1,1):
        bar -= cyl(0,0,-1,2,7.8).rotate((0,-sign*90,0)).translate((sign*20,0,5))
    for x in (-10,0,10):
        bar -= cyl(x,0,11.2,2,7.8)
    return bar


def prints():
    # The input horn bears against the back of each 3 mm web. A through
    # clearance gives access to the spline screw after installing the link.
    hub = rounded(0,0,0,12,40,3,5)
    shoulder = rounded(0,40,0,22,40,3,4)
    neck = Solid.batch_hull([cyl(0,10,0,6,3),rounded(0,26,0,22,10,3,4)])
    link = (hub + neck + shoulder) - sg90_opening().translate((0,40,0))
    link -= horn_cut().rotate((0,0,90))
    lever = Solid.batch_hull([cyl(0,y,0,6,3) for y in (-14,40)]) - horn_cut().rotate((0,0,90))
    # Flat print with a 10 mm waist and self-supporting 45° retaining lip.
    for z,r1,r2 in [(3,6,5),(4,5,5),(5,5,5),(6,5,6),(7,6,6)]:
        lever += Solid.cylinder(1,r1,r2,quality=32).translate((0,40,z))
    for y in (20,30,40):
        lever -= cyl(0,y,-1,1.8,10)
    return {
        RAIL:(crossbar(), 'Raised crossbar. M3 insert seats on both ends and three on top at 10 mm pitch. Print on a 40 × 18 mm side. Heat-set M3 × 5.7 mm inserts flush in the required Ø4 × 6.8 mm pockets.'),
        LINK:(link, 'SG90 articulated link. Attach the slotted end to a double horn. Fit the next servo from the opposite face, 40 mm from the hub to the case center. Print flat.'),
        LEVER:(lever, 'SG90 double horn lever. Three M3 clearance holes on 10 mm centers for a pad, linkage or pushrod. The end boss takes a rubber ring. Print flat with the boss up.')
    }


def model():
    distance = hypot(REACH,OFFSET)
    angle = atan2(OFFSET,REACH)
    hip = angle + acos((distance**2+UPPER**2-LOWER**2)/(2*distance*UPPER))
    knee = angle - acos((distance**2+LOWER**2-UPPER**2)/(2*distance*LOWER))
    pivot = REACH + TOE
    center = pivot + AXIS_Y
    items = []
    joints = []

    def attach(key,through,hole,rail,seat):
        joints.append(dict(id=key,kind='insertScrew',through=dict(instance=through,port=hole),
                           seat=dict(instance=rail,port=seat),insert='insert_m3_5p7',screw='screw_m3_06'))

    # The lower face rail retains its tapped aluminium ends.
    items.append(item('chin',STOCK+'profile_clear_0040',(0,-40,center-10)))
    for side,s in [('l',-1),('r',1)]:
        items.append(item('chin-'+side,'screw_m3_06',(s*21.5,-40,center-10),(0,-s*90,0)))

    # Local +X of the grid points aft, +Y to the robot's left.
    items.append(dict(id='deck',part=GRID,position=[0,0,center+24.5],rotation=[0,0,90],color=SHELL))
    for name,y,row in [('brow',-40,0),('tail',40,8)]:
        items.append(dict(id=name,part=RAIL,position=[0,y,center+14],rotation=[0,0,0],color=INK))
        for side,s in [('left',-1),('right',1)]:
            # Right and left plates face opposite ways. Local -Y is up.
            end = 'left' if s*y>0 else 'right'
            attach(name+'-'+side,side,end+'-front',name,'end-'+side)
            attach('deck-'+name+'-'+side,'deck',f'grid-{row}-{2-s}',name,'top-'+side)
    for name,x in [('left',-11),('right',11)]:
        items.append(dict(id=name+'-eye',part='decor_mark_010_010_002',position=[x,-46,center+10],
                          rotation=[90,0,0] if x<0 else [90,90,0],color=ACCENT))
    items.append(dict(id='grille',part='decor_grille_040_020_002',position=[0,-46,center-10],
                      rotation=[90,0,0],color=INK))
    for side,s in [('left',-1),('right',1)]:
        def plate(a):
            return [-90,round(s*degrees(a),6),-s*90]

        def horn(a):
            return [s*90,round(90-degrees(a),6),90]

        items.append(item(side,TWIN,(s*21.5,0,center),plate(0),INK))
        for end,f in [('front',-1),('rear',1)]:
            prefix = end+'-'+side+'-'
            a,b = f*hip,f*knee
            y = f*25

            def upper(x,d):
                return (s*x,y+d*sin(a),pivot-d*cos(a))

            _,ky,kz = upper(0,UPPER)
            items.extend([
                item(prefix+'hip',SERVO,(s*21.5,y,center),plate(0)),
                item(prefix+'hip-horn',HORN,upper(35.9,0),horn(a)),
                item(prefix+'link',LINK,upper(39.5,20),plate(a),SHELL),
                item(prefix+'knee',SERVO,upper(39.5,40),plate(a)),
                item(prefix+'knee-horn',HORN,(s*53.9,ky,kz),horn(b)),
                item(prefix+'lever',LEVER,(s*60,ky+13*sin(b),kz-13*cos(b)),plate(b),ACCENT)
            ])
    return {'$schema':'../../../tools/model.schema.json','version':1,'id':MODEL,'units':'mm',
            'name':'STRIDE · Mini quadruped',
            'description':'Eight SG90 micro servos move four identical legs. A removable 65 × 99 mm grid plate provides strap slots for a battery and mounting holes for electronics. Two identical 40 mm crossbars support the plate. Select Open deck for access to the hips or Walk for the diagonal trot. Battery and controller are optional payloads and are omitted from the parts list.',
            'instances':items,'mechanics':dict(version=1,joints=joints)}


if __name__ == '__main__':
    for key,(solid,note) in prints().items():
        bounds = solid.bounding_box()
        size = [round(bounds[i+3]-bounds[i],5) for i in range(3)]
        assert size == list(map(int,key.split('_')[-3:])), (key,size)
        save_obj(DOCS/'parts'/(key+'.obj'),solid,note)
        save_stl(DOCS/'parts'/(key+'.stl'),solid,'Deck2000 SG90 linkages in mm')
    folder = DOCS/'models'/MODEL
    folder.mkdir(exist_ok=True)
    (folder/'model.json').write_text(json.dumps(model(),ensure_ascii=False,indent=2)+'\n')
    path = DOCS/'components/library.json'
    entries = json.loads(path.read_text())
    for key in (SERVO,HORN):
        register(key,entries[key]['placement'])
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n')
