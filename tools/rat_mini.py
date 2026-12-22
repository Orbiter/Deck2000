"""RAT-01 Mini, 110 mm wide with a 40 mm chassis. Units in mm."""
import json
import rat_display
import rat_drive
import rat_decor

from manifold3d import OpType
from rat01 import BASE, LID, INK, SILVER, update_list
from rat_sprint import BAR
from rat_hardware import (DOCS, Solid, MASK, TAIL, latch, receiver, prism, chamfer, box, cyl, blank,
                          finish, GOLD)
from variant_mesh import save_stl, save_obj

ID = 'rat01-mini'
OUT = DOCS/'models'/ID
RIM = 'wheel_n20_038_038_014'
TREAD = 'tire_sport_048_048_014'
PINK, CYAN, NIGHT = 'ff2951', '28f4de', '242439'
OLED_Y = rat_display.MINI
BRASS = '#da9a42'


def round_part(r,z,h):
    return Solid.cylinder(h,r,quality=96).translate((0,0,z))


def wheel():
    # The outboard side is flat for printing face down. An annular groove
    # captures the TPU rib. The counterbore leaves room for the motor screws.
    part = round_part(19,4,10) - round_part(16.6,3,7)
    part += round_part(2.85,0,14)
    part += round_part(4.5,2.4,6)
    part += round_part(6,7,7)
    part -= round_part(20,6,4) - round_part(18.25,5,6)
    for angle in range(45,360,90):
        part -= box(20,0,3,2.8,10,12).rotate((0,0,angle))
    window = chamfer(11.25,0,9,9,7.5,6,2).rotate((0,0,8))
    for a in range(0,360,60):
        part -= window.rotate((0,0,a))
        part -= cyl(15,0,12,1,3).rotate((0,0,a+38))
    # The socket flat is opposite the local +X of the motor (the two
    # parts face each other). Allow for a 10 mm shaft with 0.4 mm end relief.
    socket = cyl(0,0,-1,1.53,7.9) ^ box(1,0,-1,4.06,5,8)
    part -= socket
    # Tap M2 through the hub. Reach the set screw through the rim before
    # the tire goes on, even with a shorter (9 mm) motor shaft.
    part -= cyl(0,0,0,.8,6).rotate((0,-90,0)).translate((0,0,4.35))
    part -= cyl(0,0,6,1.35,15).rotate((0,-90,0)).translate((0,0,4.35))
    part -= cyl(0,0,12.7,3.8,2)
    part += chamfer(0,0,12.6,5.8,1.4,.9,.45)
    return part, {14:CYAN,12:GOLD,13.5:PINK,12.7:NIGHT}


def tire():
    # One continuous tire. A chevron spans each station on the 48 mm OD.
    belt = round_part(22.7,0,14) - round_part(19.05,-1,16)
    belt += round_part(19.3,5.1,3.8) - round_part(18.35,4,6)
    # Opposed keys carry torque, independent of the rib's axial retention.
    for angle in range(45,360,90):
        belt += box(19.15,0,3.1,.9,6.6,7.8).rotate((0,0,angle))
    crown = round_part(24,.5,13)
    pad = prism([(-6.5,-2.5),(0,-.8),(6.5,-2.5),(6.5,.9),(0,2.6),(-6.5,.9)],
                22.1,2.3).rotate((0,90,0)).translate((0,0,7)) ^ crown
    return Solid.batch_boolean([belt]+[pad.rotate((0,0,a)) for a in range(0,360,15)], OpType.Add)


def floor():
    # Keep both ends of a 100 mm wide rack floor, then extend the motor
    # landings to X ±52. The original stacking feet are removed.
    stock = blank(BASE).translate((-110,-75,0))
    chassis = (stock ^ box(-85,0,-1,50,151,11)).translate((60,0,0))
    chassis += (stock ^ box(85,0,-1,50,151,11)).translate((-60,0,0))
    chassis = chassis.rotate((180,0,0)).translate((0,0,10))
    for s in (-1,1):
        # Continuous rail and side skirt between the axles.
        chassis += box(47*s,0,0,10,150,10)
        chassis += chamfer(51.5*s,0,0,7,58,32,3)
        for y in range(-20,21,8):
            slot = chamfer(y,20,-7,4,16,14,1.5).rotate((90,0,90))
            chassis -= slot.translate((51*s,0,0))
        for f in (-1,1):
            chassis += chamfer(40*s,69*f,0,20,12,37,2)
            for z in (5,25):
                chassis -= cyl(0,0,0,1.9,7).rotate((90*f,0,0)).translate((35*s,76*f,z))
            for y in (40,50,60):
                chassis -= cyl(0,0,0,1.9,7).rotate((0,-90*s,0)).translate((53*s,y*f,5))
    return chassis


def top():
    # Trim the top frame down to its skin. The central strut and the OLED
    # pod are both screwed to this skin from below.
    deck = blank(LID).translate((-110,-75,0)) ^ chamfer(0,0,0,110,149,3,8)
    for s in (-1,1):
        for f in (-1,1):
            deck += chamfer(48*s,43*f,2.9,10,36,1.1,3)
        for x in (30,40):
            deck -= cyl(x*s,0,-1,1.8,5)
        # Mirror the through slots and their matching tiles as a pair.
        strip = rat_decor.apertures(rat_decor.STRIP,.3).rotate((0,0,90))
        grille = rat_decor.apertures(rat_decor.GRILLE,.3)
        if s<0:
            strip = strip.mirror((1,0,0))
            grille = grille.mirror((1,0,0))
        deck -= strip.translate((32*s,OLED_Y,0))
        for y in rat_decor.REAR_ROWS:
            deck -= grille.translate((21*s,y,0))
    deck = rat_display.pad(deck,OLED_Y,3.5)
    deck += chamfer(0,-58,2.9,83,27,1.1,6)
    for s in (-1,1):
        deck = receiver(deck,20*s,8)
    return deck, {}


def model():
    instances,joints = [],[]
    def add(key,asset,xyz,rotation=(0,0,0),color=None,variant=None):
        record = dict(id=key,position=[round(v,5) for v in xyz],rotation=rotation)
        record['part' if (DOCS/'parts'/(asset+'.obj')).exists() else 'helper'] = asset
        if color:
            record['color'] = color
        if variant:
            record['variant'] = variant
        instances.append(record)

    rat_decor.install(add,'mini')
    add('floor',BASE,(0,0,18.5),color=INK,variant='pan')
    add('shell',LID,(0,0,43.5),variant='fairing')
    add('shell-beam',BAR,(0,0,45),color='#'+PINK)
    rat_display.install(add,'shell',0,OLED_Y,40.5,3.5)
    for x in (-40,-30,30,40):
        key = 'shell-'+str(50+x)
        add(key+'-screw','screw_m3_06',(x,0,38.5),color=SILVER)
        add(key+'-insert',rat_drive.INSERT,(x,0,42.85),color=BRASS)

    for end,f in [('front',-1),('rear',1)]:
        add(end,MASK if f==-1 else TAIL,(0,f*(78.5 if f==-1 else 78),25),(90,0,0 if f==-1 else 180))
        for side,s in [('left',-1),('right',1)]:
            k = end+'-'+side
            latch(add,joints,k,'shell',20*s,f,45,end,'right-' if s!=f else 'left-')
            for z in (5,25):
                add(f'{k}-fix-{z}','screw_m3_06',(s*35,f*75.5,z),(90*f,0,0),SILVER)
                add(f'{k}-nut-{z}',rat_drive.INSERT,(s*35,f*72.15,z),(90*f,0,0),BRASS)
            # Stock N20 flat mount. Outer face X ±55, shaft shoulder X ±52.
            add(k+'-mount','mount_n20_030_030_03',(s*53.5,f*50,15),(90,0,-90*s),INK)
            add(k+'-motor','motor_n20',(s*44.2,f*50,20),(90,0,-90*s))
            add(k+'-rim',RIM,(s*62.5,f*50,20),(90,0,90*s),'#'+CYAN)
            # The symmetric rib lets all four tread arrows face the same way.
            add(k+'-tire',TREAD,(s*63.5,f*50,20),(90,0,90),'#292934')
            rat_drive.n20_drive(add,k,s,50*f)
        add(end+'-driver','electronics_drv8833',(33,35.5*f,13))
    add('sonar','electronics_hc_sr04',(0,-75.22,23.45),(90,0,0))
    add('drive-switch','electronics_kcd1',(0,69.98315,22),(90,0,180))
    add('controller','electronics_esp32_s3_devkitc_1',(-34,0,18.5),(0,0,90))
    add('logic-supply','electronics_18650_battery_shield_v3',(-5.5,0,21.5),(0,0,90))
    return {'$schema':'../../../tools/model.schema.json','version':1,'id':ID,'units':'mm',
            'name':'RAT-01 · Mini',
            'description':'Four-wheel skid-steer robot. 141 × 172 × 64.5 mm overall. '
                          'The 40 mm chassis carries four N20 motors, an ESP32-S3 and two motor drivers. '
                          'Release the four captive screws with a 2.5 mm hex key. A guarded OLED faces the sonar end. '
                          'See the guide for the separate AAA pack, wiring and mounting hardware.',
            'instances':instances,'mechanics':dict(version=1,joints=joints)}


def generate():
    for key,part,planes,note in [
            (RIM,*wheel(),'N20 wheel with 3 mm D bore. Tap the radial pilot M2 and fit a 3 mm set screw before seating the 48 mm sport tire.'),
            (TREAD,tire(),None,'Flexible 48 mm chevron tire for the 38 mm N20 wheel. Seat the locating rib in the rim groove.')]:
        filename = DOCS/'parts'/(key+'.obj')
        if planes:
            finish(filename,part,note,planes)
        else:
            save_obj(filename,part,note)
        save_stl(filename.with_suffix('.stl'),part,key)
    folder = OUT/'variants'
    folder.mkdir(parents=True,exist_ok=True)
    save_obj(folder/'pan.obj',floor(),'104 mm motor bed with four upright bosses and 110 mm wide vented skirts.')
    for key,geometry,note in [
            ('fairing',top(),'Mini service panel. Fit the OLED cradle and transverse strut from below.')]:
        part,planes = geometry
        finish(folder/(key+'.obj'),part,note,planes)
    rover = model()
    (OUT/'model.json').write_text(json.dumps(rover,ensure_ascii=False,indent=2)+'\n')
    update_list(rover)


if __name__ == '__main__':
    rat_decor.publish()
    generate()

