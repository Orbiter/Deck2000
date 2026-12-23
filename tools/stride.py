"""Rebuild STRIDE and its two flat SG90 mount designs with manifold3d 4."""
import json
from math import acos, atan2, cos, degrees, hypot, sin

from manifold3d import Manifold as Solid
from pcb import cyl, rounded
from robot_joints import HORN, SERVO, STOCK, TWIN, horn_cut, item, sg90_opening
from sg90_servo import AXIS_Y
from stride_layout import LEVER, LINK, MODEL, register
from variant_mesh import DOCS, save_obj, save_stl

UPPER, LOWER = 40 + AXIS_Y, 40
REACH, OFFSET, TOE = 74, 7, 6
INK, SHELL, ACCENT = '#253449', '#f4eee0', '#ff651c'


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
    for name,y,dz in [('brow',-40,10),('chin',-40,-10),('tail',40,0)]:
        items.append(item(name,STOCK+'profile_clear_0040',(0,y,center+dz)))
        # Nominal screws enter existing M3 end threads. These helper profiles
        # are layout objects and do not take heat-set insert joints.
        for side in (-1,1):
            items.append(item(name+('-l' if side<0 else '-r'),'screw_m3_06',
                              (side*(23-1.5),y,center+dz),(0,-side*90,0)))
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
            'description':'Eight SG90 micro servos move four identical legs. Two twin brackets and three 40 mm profiles form the chassis. Select Walk to see a diagonal trot in place. Tethered prototype with off-board control and power. See the build guide for servo hardware, calibration and gait limits.',
            'instances':items}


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
    path = DOCS/'helpers/library.json'
    entries = json.loads(path.read_text())
    for key in (SERVO,HORN):
        register(key,entries[key]['placement'])
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n')
