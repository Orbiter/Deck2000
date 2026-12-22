"""RAT-01 Sprint. Rebuild from the full-size kit with manifold3d 4."""
import rat_display
import rat_drive
import rat_decor
import json

from rat01 import AXLE, HEIGHT, BASE, LID, POST, VENT, INK, SILVER, patterns, update_list
from rat_hardware import (DOCS, MASK, TAIL, latch, receiver, blank,
                          box, cyl, chamfer, finish)
from variant_mesh import save_obj

ID = 'rat01-sprint'
OUT = DOCS/'models'/ID
BAR = 'strut_holes-a_nut-f_100_10_10'
PANEL = 'plate_face-a_rim-a_080_030'
SHELF = 'plate_105_085_03'
VIOLET = '9864ff'
BRASS = '#da9a42'
AXLE_SHIFT = 3  # Keep the motor terminals clear of the AA holder.


def narrow_frame(stock):
    """Keep the sockets, feet and post seats from the outer 40 mm of each end."""
    frame = blank(stock).translate((-110,-75,0))
    left = (frame ^ box(-90,0,-1,40,151,15)).translate((70,0,0))
    right = (frame ^ box(90,0,-1,40,151,15)).translate((-70,0,0))
    return left + right


def canopy():
    rim = narrow_frame(LID) ^ box(0,0,-1,79,149,11)
    # The shoulders overhang the wheels. Only the narrow central rim enters
    # the chassis, so the cover and its single transverse bar lift together.
    rim += chamfer(0,0,2.9,78,143,7.2,6)
    rim += chamfer(0,0,3.8,110,132,6.4,11)
    rim += chamfer(0,0,10,86,127,1.8,8)
    for s in (-1,1):
        # The rail slides into the hooks from the rear, groove facing forward.
        rim += chamfer(52.6*s,0,9.8,4.8,23,37.2,1.8)
        rim += chamfer(s*40,0,45,30,17,2,3)
        for x in (30,40):
            rim += cyl(s*x,0,46.8,3.3,1.2)
            rim -= cyl(s*x,0,44,1.8,6)
        for y in (-37,37):
            rim += chamfer(48*s,y,10,11,42,2,3)
    # The supported top planes stay clear of both guard rails.
    rim += chamfer(0,38,11.6,80,40,1.4,6)
    for s in (-1,1):
        rim += chamfer(32*s,-38,11.7,16,37,.3,3)
        rim += chamfer(16*s,0,11.7,4,29,1.9,1)
    rim = rat_display.pad(rim,rat_display.SPRINT,12)
    rim -= chamfer(0,0,-1,65,129,9.5,4)
    for s in (-1,1):
        rim = receiver(rim,20*s,5)
    return rim, {}


def side_panel(s):
    # Local X runs from front to back. Mirror the whole print for the left wall.
    panel = blank(VENT).translate((-75,0,0)) ^ box(0,35,-1,152,70,5)
    # Backfill vents under the shifted M2.5 seats and the locating peg.
    panel += chamfer(30,25,0,38,33,2,3)
    for x,y,diameter in patterns()['drive-panel'][1]:
        if abs(x) != 70 and y+40 != rat_drive.RAIL_Z:
            x += AXLE_SHIFT
        panel -= cyl(x,y+40,-1,diameter/2,4)
    # Shallow inward ledges support the removable electronics tray.
    for y in (-38,41):
        panel += box(y,38,-4,18,3,5)
    # Armored side intakes end before the swept tire. Leave the post and
    # bottom-frame screw landings exposed at both ends.
    panel += chamfer(-36,34.5,0,57,54,7,8)
    panel += chamfer(-36,35.25,6.8,54,52.5,6.2,7)
    for z in rat_decor.INTAKE_ROWS:
        panel -= rat_decor.apertures(rat_decor.GRILLE,.3).translate((-36,z,0))
    if s < 0:
        panel = panel.mirror((1,0,0))
    return panel, {}


def shelf():
    # Keep a 0.5 mm gap to each wall. Slots accept two 10 mm retaining bands.
    sheet = blank(SHELF).translate((-42.5,-52.5,0)) ^ box(0,0,-1,79,106,5)
    # Let the tray lift past the three 0.8 mm screw heads on each side.
    for y in rat_drive.RAIL_TIES:
        for s in (-1,1):
            sheet -= box(39.5*s,y-4,-1,3,8,5)
    for y in (-19,19):
        for x in (-37.5,12):
            sheet -= box(x,y,-1,2,11,5)
    sheet -= chamfer(24,44,-1,22,10,5,3)
    sheet -= chamfer(23,-44,-1,20,10,5,3)
    return sheet



def model():
    parts,joints = [],[]

    def add(key, asset, pos, rotation=(0,0,0), color=None, variant=None):
        entry = dict(id=key,position=[round(v,5) for v in pos],rotation=rotation)
        entry['part' if (DOCS/'parts'/(asset+'.obj')).exists() else 'helper'] = asset
        if color:
            entry['color'] = color
        if variant:
            entry['variant'] = variant
        parts.append(entry)

    add('base',BASE,(0,0,3.5),(180,0,0),INK,'short-base')
    rat_drive.front_glide(add)
    rat_decor.install(add,'sprint')
    add('lid',LID,(0,0,94),variant='sprint-lid')
    rat_display.install(add,'lid',0,rat_display.SPRINT,82,3.5)
    add('lid-bar',BAR,(0,0,110),(180,0,0),'#'+VIOLET)
    for x in (-40,-30,30,40):
        key = 'lid-bar-'+str(x+50)
        add(key+'-screw','screw_m3_06',(x,0,116.5),(180,0,0),SILVER)
        add(key+'-insert',rat_drive.INSERT,(x,0,112.15),(180,0,0),BRASS)

    for end,f in [('front',1),('rear',-1)]:
        face = (90,0,0 if f==1 else 180)
        add(end,MASK if f==1 else TAIL,(0,-(78.5 if f==1 else 78)*f,55),face)
        add(end+'-extension',PANEL,(0,-76.3*f,15),(90,90,0 if f==1 else 180),'#'+VIOLET)
        for side,s in [('left',-1),('right',1)]:
            key = end+'-'+side
            edge = 'right-' if s==f else 'left-'
            latch(add,joints,key,'lid',20*s,-f,75,end,edge)
            add(key+'-post',POST,(35*s,-70*f,40),(180 if f!=s else 0,0,90*f),'#'+VIOLET)
            for z,port in [(55,2 if s!=f else 3),(65,1 if s!=f else 4)]:
                joints.append(dict(id=key+'-post-'+str(z), kind='insertScrew',
                                   through=dict(instance=end, port=edge+str(z-30)),
                                   seat=dict(instance=key+'-post', port='xp-'+str(port)),
                                   insert='insert_m3_5p7',screw='screw_m3_06'))
            # Lower feet use a trimmed frame. Keep these positions as layout hardware.
            for z in (5,25):
                add(key+'-screw-'+str(z),'screw_m3_06',(35*s,-75.5*f,z),(-90*f,0,0),SILVER)
                add(key+'-insert-'+str(z),rat_drive.INSERT,(35*s,-72.15*f,z),(-90*f,0,0),BRASS)
    for label,s in [('left',-1),('right',1)]:
        add(label+'-wall',VENT,(44.5*s,0,35),(90,0,90*s),variant='intake-'+label)
        # Flip the left gearbox about the axle plane to seat both wheels
        # equally far from the center. The pair spans exactly 141 mm.
        add(label+'-motor','motor_tt_dual_shaft',(s*28.6,AXLE+AXLE_SHIFT-18.4,HEIGHT),(90*s,0,90))
        rat_drive.tt_drive(add,label,s,40,AXLE+AXLE_SHIFT,HEIGHT)
        add(label+'-wheel','wheel_tt_065',(55*s,AXLE+AXLE_SHIFT,HEIGHT),(90,0,90*s))

    add('sonar','electronics_hc_sr04',(0,-75.22,53.45),(90,0,0))
    add('power','electronics_kcd1',(0,69.98315,52),(90,0,180))
    add('bridge','electronics_drv8833',(0,3,14))
    add('service-tray',SHELF,(0,4,41),color=INK,variant='service-tray')
    add('logic-supply','electronics_18650_battery_shield_v8',(-13,4,54),(0,0,90))
    add('controller','electronics_esp32_s3_devkitc_1',(26,4,50),(0,0,90))
    return {'$schema':'../../../tools/model.schema.json','version':1,'id':ID,'units':'mm',
            'name':'RAT-01 · Sprint',
            'description':'Half-width scout. 110 mm shell, 141 mm across the tires. A round front glide supports the nose. One 100 mm strut forms the center grip. '
                          'Back out the four captive center screws with a 2.5 mm hex key. Unplug the OLED lead before lifting clear. '
                          'See the build guide for the removable tray, AA pack and unshown hardware.',
            'instances':parts,'mechanics':dict(version=1,joints=joints)}


def generate():
    folder = OUT/'variants'
    folder.mkdir(parents=True,exist_ok=True)
    save_obj(folder/'short-base.obj',rat_drive.glide_seats(narrow_frame(BASE)),'80 mm floor with two underside insert seats for the round front glide. Point the pilots toward the sonar.')
    save_obj(folder/'service-tray.obj',shelf(),'79 × 105 mm removable tray. Face the two lead windows to the right.')
    for key,geometry,note in [
            ('sprint-lid',canopy(),'110 mm canopy. Slide the 100 mm rail through the hooks before bolting it in.'),
            ('intake-left',side_panel(-1),'Left motor wall, tray ledges inward, intake forward.'),
            ('intake-right',side_panel(1),'Right motor wall, tray ledges inward, intake forward.')]:
        part,planes = geometry
        finish(folder/(key+'.obj'),part,note,planes)
    rover = model()
    (OUT/'model.json').write_text(json.dumps(rover,ensure_ascii=False,indent=2)+'\n')
    update_list(rover)


if __name__ == '__main__':
    rat_decor.publish()
    rat_drive.publish_rail()
    rat_drive.publish_glide()
    generate()

