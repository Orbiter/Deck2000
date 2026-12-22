"""Prints and example assemblies for the SG90 and RDS3218. Requires manifold3d 4."""
import json
from math import cos, radians, sin

from manifold3d import CrossSection, Manifold as Solid

from pcb import box, cyl
from variant_mesh import DOCS, save_obj, save_stl
from sg90_servo import SERVO, PITCH, LEAD_X, rounded
from ov5647 import CAMERA, HORN, HOLES
import rds3218 as rds

PLATE = 'mount_sg90_double_040_040_03'
DECK = 'mount_sg90_pan_090_040_03'
STAND = 'mount_sg90_tilt_040_049_015'
SUPPORT = 'mount_bearing_opposed_046_040_020'
CRADLE = 'mount_ov5647_yoke_040_053_018'
FIXED = 'mount_rds3218_grip_fixed_060_030_112'
FINGER = 'mount_rds3218_grip_moving_042_030_045'
TWIN = 'mount_sg90_twin_090_040_03'
CLAW = 'mount_sg90_claw_030_084_05'
STOCK = 'aluminium-struts_10x10_'
RAIL = 'strut_holes-a_nut-f_060_10_10'
ORANGE, INK, SLATE = '#ff651c', '#303c4c', '#57697f'
FRONT = (90,90,0)
TILT = (90,0,90)


def x_bore(x,y,z,r,length):
    return cyl(0,0,0,r,length).rotate((0,90,0)).translate((x,y,z))


def section(points, width):
    """XZ outline, symmetric about the Y midplane."""
    return CrossSection(points).extrude(width).rotate((90,0,0)).translate((0,width/2,0))


def plate(w,d,x=0):
    return rounded(w,d,2.5).extrude(3).translate((x,0,0))


def sg90_opening():
    opening = rounded(12.8,23.2,.7) + rounded(3.8,4.7,.65).translate((LEAD_X,12.8))
    tool = opening.extrude(5).translate((0,0,-1))
    for sign in (-1,1):
        tool += cyl(0,sign*PITCH/2,-1,1.25,5)
    return tool


def grid(part, span=15):
    for x in (-span,span):
        for y in (-10,0,10):
            part -= cyl(x,y,-1,1.8,5)
    return part


def horn_cut():
    tool = cyl(0,0,-1,3.3,5)
    for sign in (-1,1):
        tool += Solid.batch_hull([cyl(sign*r,0,-1,1.15,5) for r in (7,15)])
    return tool


def pan():
    deck = plate(90,40) - horn_cut()
    for x in (-40,-35,-30,30,35,40):
        for y in (-10,0,10):
            deck -= cyl(x,y,-1,1.8,5)
    for s in (-1,1):
        for y in (-12,12):
            deck -= rounded(14,6,2).extrude(5).translate((s*14,y,-1))
    return deck


def stand():
    # Build in head coordinates. Local +Z of the finished part faces the servo.
    wall = box(-41.5,0,34,3,40,49)
    wall -= sg90_opening().rotate(TILT).translate((-43,0,62.8))
    wall += box(-35.5,0,34,15,40,3)
    for y in (-10,0,10):
        wall -= cyl(-35,y,33,1.8,5)
    for y in (-17,17):
        wall += section([(-40,37),(-30,37),(-40,53)],3).translate((0,y,0))
    return wall.rotate((0,-90,-90))


def support():
    # Seat a 3 x 13 x 5 bearing from the outside against a 1 mm shoulder.
    upright = CrossSection([(-20,34),(20,34),(20,43),(11,74),(6,80),
                            (-6,80),(-11,74),(-20,43)])
    wall = upright.extrude(6).rotate(TILT).translate((27,0,0))
    wall -= x_bore(26,0,68,4.9,9)
    wall -= x_bore(28,0,68,6.6,7)
    wall -= x_bore(26,0,49,5,9)
    wall += box(37,0,34,20,40,3)
    for y in (-10,0,10):
        wall -= cyl(40,y,33,1.8,5)
    for y in (-16,16):
        wall += section([(33,37),(43,37),(33,46)],3).translate((0,y,0))
    return wall.rotate((0,-90,0))


def cradle():
    # X is the tilt axis, Z=0 at the trunnion. The camera looks along -Y.
    channel = box(0,7.5,-20,50,3,40)
    channel -= rds.axle(0,5,0,10,5)
    for x in (-15,15):
        for z in (-5,5):
            channel -= rds.axle(x,5,z,1.8,5)
    for x,z in HOLES:
        channel += rds.axle(x,3,z,3,3)
        channel -= rds.axle(x,2,z,1.25,8)
    for x in (-23.5,23.5):
        channel += box(x,0,-20,3,18,40)
    channel -= horn_cut().rotate((0,90,0)).translate((-25,0,0))
    # Only the small boss touches the inner race.
    channel += x_bore(25,0,0,2.55,3)
    channel -= x_bore(21,0,0,1.65,8)
    return channel.rotate((0,0,90)).rotate((0,-90,0))


def twin():
    base = grid(plate(90,40),40)
    for x in (-25,25):
        base -= sg90_opening().translate((x,0,0))
    for x in (-5,5):
        for y in (-10,0,10):
            base -= cyl(x,y,-1,1.8,5)
    return base


def claw():
    # One reversible part. Through slots on the long centerline of the horn.
    outline = [(-5,-17),(-2,-20),(2,-20),(5,-17),(5,18),(25,38),
               (25,64),(18,64),(15,61),(15,42),(-5,22)]
    jaw = CrossSection(outline).extrude(5) - cyl(0,0,-1,3.3,7)
    for sign in (-1,1):
        jaw -= Solid.batch_hull([cyl(0,sign*r,-1,1.05,7) for r in (9,15)])
    for y in range(41,63,3):
        jaw -= box(25,y,-1,1.6,1.6,7)
    for y in (46,56):
        jaw -= cyl(20,y,-1,1.8,7)
    return jaw


def kit_pattern(part):
    for x in (-5,5):
        for y in (-5,5):
            part -= cyl(x,y,-1,1.7,5)
    return part-cyl(0,0,-1,3.4,5)


def teeth(part, direction):
    # Recessed V grooves leave a plane at X=-30 for a soft pad.
    for z in range(63,82,3):
        part -= section([(-30-direction,z-1.6),(-30+direction,z),(-30-direction,z+1.6)],22)
    return part


def fixed():
    # Base spans X=-40..20. Front and rear rail screws clear the web.
    base = grid(kit_pattern(plate(60,30,-10))).translate((0,0,-30))
    outline = [(-40,-28),(-20,-28),(-20,-23),(-31,-10),(-33,54),
               (-30,61),(-30,82),(-38,82),(-40,79)]
    jaw = section(outline,20)
    for z in (-8,4,16,28,40):
        jaw -= rds.axle(-36,-11,z,1.65,22)
    return base+teeth(jaw,-1)


def finger():
    # Model closed in the same frame as the fixed jaw. Flip for the long U.
    base = kit_pattern(plate(32,30,-4)).translate((0,0,37))
    jaw = section([(-20,39),(-10,39),(-10,47),(-20,64),(-20,79),
                   (-23,82),(-30,82),(-30,61),(-20,45)],20)
    for z in (67,76):
        jaw -= rds.axle(-25,-11,z,1.7,22)
    return (base+teeth(jaw,1)).rotate((180,0,0))


def prints():
    return {
        PLATE:(grid(plate(40,40)-sg90_opening()),
            'Double-sided SG90 plate. Two M3 rows on 10 mm centers span two rails 30 mm apart. Install the servo from above with two M2 bolts.'),
        DECK:(pan(),
            'Pan deck for the SG90 double horn. Use two opposite horn holes at equal radii. Attach the tilt stand at X=-35 and the bearing support at X=40.'),
        STAND:(stand(),
            'U-frame drive side for an SG90. The tilt axis sits 34 mm above the foot. Bolt the foot to the pan deck, then fit the servo from inside.'),
        SUPPORT:(support(),
            'Opposing bearing support for the tilt joint. Seat a 3 x 13 x 5 mm bearing against the shoulder and retain the outer race. Check the 13.2 mm pocket on a test print.'),
        CRADLE:(cradle(),
            'U-shaped tilt bracket. Use four M2 camera bolts on 28 mm centers or the 30 x 10 mm M3 payload pattern. Fit the double horn at the slotted end and the M3 pivot at the opposite boss.'),
        TWIN:(twin(),
            'Twin SG90 bracket. Two tab seats 50 mm apart, with M3 rows on the 10 mm grid for a pair of struts. Face both cables toward the jaws.'),
        CLAW:(claw(),
            'Reversible SG90 gripper finger. Print two flat. Flip one over and attach both to double horns through the slots. The 10 mm pitch tip holes accept replaceable pads.'),
        FIXED:(fixed(),
            'Fixed gripper jaw with integral 10 mm grid plate for the short RDS3218 bracket. Print on its side. Use the outer holes for rails and the four inner holes for the servo.'),
        FINGER:(finger(),
            'Moving gripper jaw for the long RDS3218 U-bracket. Print on its side. Align the serrated faces before powering up. Add thin rubber pads and set travel limits for the actual gap.')}


def item(key,asset,pos,rot=(0,0,0),color=None):
    entry = dict(id=key,position=[round(v,6) for v in pos],rotation=rot)
    entry['part' if asset.startswith(('mount_','strut_')) else 'helper'] = asset
    if color:
        entry['color'] = color
    return entry


def save_model(key,title,text,items,base,rail_y,rail_z,span=15):
    joints = []
    for side,x in [('left',-span),('right',span)]:
        items.append(item(side,RAIL,(x,rail_y,rail_z),(180,0,90),INK))
        for end,port in [('front','zp-2'),('rear','zp-3')]:
            name = side+'-'+end
            joints.append(dict(id=name,kind='insertScrew',through=dict(instance=base,port=name),
                               seat=dict(instance=side,port=port),insert='insert_m3_5p7',screw='screw_m3_06'))
    model = {'$schema':'../../../tools/model.schema.json','version':1,'id':key,'units':'mm',
             'name':title,'description':text,'instances':items,'mechanics':dict(version=1,joints=joints)}
    path = DOCS/'models'/key
    path.mkdir(exist_ok=True)
    (path/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def pan_tilt():
    items = [
        item('base',PLATE,(0,-5.2,14.5),color=ORANGE),
        item('pan',SERVO,(0,-5.2,14.5)),
        item('pan-horn',HORN,(0,0,28.9)),
        item('deck',DECK,(0,0,32.5),color=INK),
        item('tilt-stand',STAND,(-35.5,0,58.5),TILT,ORANGE),
        item('tilt',SERVO,(-41.5,0,62.8),TILT),
        item('tilt-horn',HORN,(-27.1,0,68),(0,90,0)),
        item('bearing-stand',SUPPORT,(37,0,57),(0,90,0),ORANGE),
        item('bearing',STOCK+'bearing',(30.5,0,68),(0,90,0)),
        item('pivot',STOCK+'bolt_button_m3_14',(28.2,0,68),(0,90,0)),
        item('pivot-nut',STOCK+'nut_hex_m3',(34.2,0,68),(0,90,0)),
        item('cradle',CRADLE,(1.5,0,68),FRONT,SLATE),
        item('camera',CAMERA,(0,-9.5,68),FRONT)]
    for side,x in [('drive',-35),('support',40)]:
        for i,y in enumerate((-10,10)):
            items += [item(f'{side}-bolt-{i}',STOCK+'bolt_square_m3_10',(x,y,35.25)),
                      item(f'{side}-nut-{i}',STOCK+'nut_hex_m3',(x,y,38.2))]
    save_model('robot-pan-tilt','Pan and tilt · SG90 camera head',
               'Two SG90 servos steer an OV5647. Assemble the cradle between the vertical brackets before tightening their feet. Use two servo center screws, four horn screws, four M2 × 8 servo bolts and four M2 × 10 camera bolts with nuts (not shown). Retain the outer race and secure the pivot nut without binding. Leave ribbon slack and test small movements first.',
               items,'base',-5.2,8)


def gripper(angle=24):
    a = radians(angle)
    # The moving jaw's center is 9 mm left of the mounting pattern.
    pos = (-9*cos(a)+49.5*sin(a),rds.ARM_Y,rds.PIVOT_Z+9*sin(a)+49.5*cos(a))
    items = [
        item('servo',rds.SERVO,(0,rds.ARM_Y,-1)),
        item('fork',rds.YOKE,rds.pose(8.5,angle),(180,angle,0)),
        item('base',FIXED,(-10,rds.BASE_Y,26),color=SLATE),
        item('finger',FINGER,pos,(180,angle,0),ORANGE)]
    save_model('robot-gripper','Gripper · RDS3218 swing jaw',
               f'One stationary jaw and one pivoting finger, shown {angle}° open. Attach each jaw to its matching metal U with four M2.5 × 8 bolts and nuts (not shown). Fit the bolt heads inside the channels. Use the kit discs and screws. Start unloaded, keep fingers clear and limit travel before contact. See the RDS3218 helper for wiring.',
               items,'base',rds.BASE_Y,-35)


def twin_gripper(angle=16):
    items = [item('base',TWIN,(0,-5.2,14.5),color=INK)]
    a = radians(angle)
    for side,sign in [('a',1),('b',-1)]:
        x = -25*sign
        items.append(item('servo-'+side,SERVO,(x,-5.2,14.5)))
        items.append(item('horn-'+side,HORN,(x,0,28.9),(0,0,90+sign*angle)))
        center = (x+sign*(10*cos(a)-22*sin(a)),10*sin(a)+22*cos(a),33.5)
        items.append(item('claw-'+side,CLAW,center,(0,0 if sign==1 else 180,sign*angle),ORANGE))
    save_model('robot-twin-gripper','Gripper · Twin SG90',
               f'Two independent SG90 fingers shown {angle}° open per side. Flip one print over. Use four M2 × 8 servo bolts and nuts, two horn center screws and four horn screws sized for the 5 mm fingers (not shown). Center both servos unloaded. Use separate PWM channels with mirrored travel and stop before the jaws touch.',
               items,'base',-5.2,8,40)


if __name__ == '__main__':
    for name,(solid,description) in prints().items():
        bounds = solid.bounding_box()
        size = [round(bounds[i+3]-bounds[i],5) for i in range(3)]
        assert size == list(map(int,name.split('_')[-3:])), (name,size)
        save_obj(DOCS/'parts'/(name+'.obj'),solid,description)
        save_stl(DOCS/'parts'/(name+'.stl'),solid,'Deck2000 robotics in mm')
    pan_tilt()
    gripper()
    twin_gripper()
