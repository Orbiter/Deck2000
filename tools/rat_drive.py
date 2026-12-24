"""Shared RAT motor installation and purchased hardware envelopes, in millimeters."""
import json

from rat_hardware import DOCS, Solid, box, cyl, hexagon, prism
from n20_motor import CORNER
from tt_motor import SADDLE, AXLE_X, HOLE_X, PITCH
from variant_mesh import blank, save_obj, save_stl

RAIL = 'rail_side_150_015_008'
RAIL_TIES = (-40,0,40)
RAIL_Z = 66
GLIDE = 'glide_round_030_022_008'
FRONT_GLIDE = 'glide_front_080_013_018'
GLIDE_X = (-10,10)
HOLE_Y = -7.4
TT_BOLT = 'screw_m2p5_25_button'
TT_NUT = 'nut_m2p5_02'
FACE = 'screw_m1p6_04_pan'
LOW = 'screw_m3_06_slim'
INSERT = 'insert_m3_5p7'
STEEL = '#bec9d4'
BRASS = '#da9a42'
# Head diameter, head height, shank diameter and length under head.
SIZES = {TT_BOLT:(4.7,1.5,2.5,25), FACE:(2.8,.85,1.6,4), LOW:(6,.8,3,6)}
NBK = 'https://www.nbk1560.com/en/products/specialscrew/nedzicom/'


def publish_rail():
    """Common post-to-post tie. Print the flat inner face on the bed."""
    rail = prism([(-75,57),(-73,55),(-66,55),(-59,62),(59,62),(66,55),
                  (73,55),(75,57),(75,68),(73,70),(-73,70),(-75,68)],0,6)
    for x in (-70,70):
        rail -= cyl(x,60,-1,1.8,8)
        rail -= cyl(x,60,4,3.3,3)
    for x in RAIL_TIES:
        rail += prism([(x-6,64),(x-4,62),(x+4,62),(x+6,64),
                       (x+6,68),(x+4,70),(x-4,70),(x-6,68)],5.8,2.2)
        rail -= cyl(x,RAIL_Z,-1,2,7.8)
    # Blind diagonal flutes leave the inner wall and screw lands continuous.
    for sign in (-1,1):
        for x in (13,18,23,48,53):
            rail -= prism([(a*sign,b) for a,b in
                           [(x-2,64),(x,64),(x+2,68),(x,68)]],5,2)
    path = DOCS/'parts'/(RAIL+'.obj')
    save_obj(path,rail,'Side rail for a 2 mm wall. Recessed M3 × 10 screws span posts 140 mm apart. Three reinforced Ø4 × 6.8 mm seats on 40 mm centers open on the flat back.')
    save_stl(path.with_suffix('.stl'),rail,RAIL)


def wall_sample(panel, post):
    """Slice the right rear corner from the same three solids as the kit."""
    strip = blank(RAIL) ^ box(128.5,7.5,-1,43,15,10)
    panel = panel ^ box(53.5,27,-1,43,16,4)
    upright = blank(post) ^ box(5,5,0,12,12,20)
    sample = (strip.translate((-107,0,0)) + panel.translate((-32,1,0))
              + upright.translate((48,0,0)))
    assert len(sample.decompose()) == 3
    save_stl(DOCS/'models/rat01/wall-fit.stl',sample,'RAT side joint / rail, panel and post / mm')


def publish_glide():
    """Print flat face down. The spherical cap rises smoothly from the plate."""
    plate = prism([(-13,-11),(13,-11),(15,-9),(15,-3),(7,4),(-7,4),(-15,-3),(-15,-9)],0,2)
    plate += Solid.cylinder(2,7,quality=80).translate((0,4,0))
    dome = Solid.sphere(7,quality=96).translate((0,4,1)).trim_by_plane((0,0,1),2)
    part = plate + dome
    for x in GLIDE_X:
        part -= cyl(x,HOLE_Y,-1,1.8,4)
    path = DOCS/'parts'/(GLIDE+'.obj')
    save_obj(path,part,'Reversible front glide for two-wheel robots. Fixed R7 spherical skid, 8 mm drop. Two M3 clearance holes on 20 mm centers. Print flat side down and smooth the dome.')
    save_stl(path.with_suffix('.stl'),part,GLIDE)


def publish_front_glide():
    """Front-mounted skid for a 2 mm faceplate with 70 mm bolt spacing."""
    # Print on the flat top edge. Local +Y faces forward and +Z points down.
    # Recess the back 0.8 mm around the bearing pads to clear the raised rim.
    rail = prism([(-38,0), (38,0), (40,2), (40,8), (38,10),
                  (-38,10), (-40,8), (-40,2)], -4, 3.2).rotate((90,0,0))
    for x in (-35,35):
        pad = Solid.cylinder(1,2.85,quality=48).rotate((-90,0,0))
        rail += pad.translate((x,0,5))
        rail -= cyl(0,0,-1,1.8,6).rotate((-90,0,0)).translate((x,0,5))

    # Flare the central web into the beam. Keep the rear of the R7 dome
    # clear of the faceplate and the contact point 8 mm below the rim.
    rail += prism([(-15,3),(15,3),(5,13),(-5,13)],0,10)
    dome = Solid.sphere(7,quality=96).translate((0,6,11))
    neck = cyl(0,6,9,7,2)
    rail += (neck + dome) ^ box(0,7.4,9,16,13.2,10)
    path = DOCS/'parts'/(FRONT_GLIDE+'.obj')
    save_obj(path,rail,'80 mm front glide. Two M3 clearance holes on 70 mm centers. Use M3 × 10 screws through the 4 mm pads and a 2 mm panel. Print flat top down, dome up. No underside inserts.')
    save_stl(path.with_suffix('.stl'),rail,FRONT_GLIDE)


def front_glide(add,packed=False,panel=2):
    # Rotate in the plane of the panel about Z=5. The back pads stay seated
    # and exchange sides while the dome moves above the feet for travel.
    add('front-glide',FRONT_GLIDE,(0,-81.5-panel,9 if packed else 1),
        (0,0,180) if packed else (180,0,0),'#ff651e')


def screw(key):
    d,h,thread,length = SIZES[key]
    # The bearing surface is z=0. Smooth shank and a simplified recess.
    head = cyl(0,0,-h*.55,d/2,h*.55)
    head += Solid.cylinder(h*.45,d*(.32 if key==TT_BOLT else .45),d/2,quality=32).translate((0,0,-h))
    if key == TT_BOLT:
        head -= hexagon(0,0,-h-.1,1.5,.95)
    else:
        for a,b in [(d*.61,d*.13),(d*.13,d*.61)]:
            head -= box(0,0,-h-.1,a,b,h*.58+.1)
    return head+cyl(0,0,0,thread/2,length)


def publish():
    folder = DOCS/'components'
    path = folder/'library.json'
    entries = json.loads(path.read_text())
    for key,title,note,source in [
        (TT_BOLT,'M2.5 × 25 button head screw','Pass through the side panel, TT saddle and gearbox. Check the head against the inside of the tire.',
         'https://www.aspenfasteners.com/m2-5-0-45-x-25mm-iso-7380-1-metric-button-head-hex-socket-cap-screws-class-10-9-steel-plain/'),
        (TT_NUT,'M2.5 hex nut','Fit to the inboard end of each TT through bolt. 5 mm across flats, 2 mm thick.',
         'https://macdonaldindustrial.com/product/m2-5-0-45-metric-finished-hex-nut-class-8-zinc-din-934/'),
        (FACE,'M1.6 × 4 micro pan head screw','Two per N20 face. Projects 1 mm through the 3 mm plate. Check allowable thread depth on your gearbox.',
         NBK+'miniaturescrew/SNZ3S/SNZ3S-M1.6/SNZ3S-M1.6-4/'),
        (LOW,'M3 × 6 ultra-low head screw','Use at wheel stations for the N20 feet or TT side walls. A standard socket cap head would foul the tire.',
         NBK+'lowsmallheadscrew/SECS/SECS-M3/SECS-M3-6/')]:
        spec = '5 mm AF × 2 mm'
        if key in SIZES:
            d,h,_,_ = SIZES[key]
            spec = f'Head Ø{d:g} × {h:g} mm'
            save_obj(folder/(key+'.obj'),screw(key),title+'. '+spec)
        elif key==TT_NUT:
            nut = hexagon(0,0,0,5,2) - cyl(0,0,-1,1.27,4)
            save_obj(folder/(key+'.obj'),nut,title+'. '+spec)
        entries[key] = dict(name=title,facet='screw',facetName='Screws & Nuts',
                            spec=spec,description=note,previewRotation=[148,0,0],
                            color=STEEL,source=source,
                            credit='Deck2000 · Original procedural geometry',license='Mesh notes',
                            licenseId='rat_drive',changes='Nominal fit envelope. Thread, surface and drive details simplified. Check purchased hardware.')
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n')
    (folder/'rat_drive.LICENSE.txt').write_text(
        'Deck2000 · RAT drive hardware · MITNC-1.0\n'
        'Original nominal meshes generated by tools/rat_drive.py and tools/fasteners.py.\n'
        'Dimensional references are linked in the individual library entries. No vendor CAD included.\n')


def bolt(add,key,asset,s,seat,y,z):
    # The wheel is outboard. The driver always approaches from that side.
    _,height,_,length = SIZES[asset]
    add(key,asset,(s*(seat-(length-height)/2),y,z),(0,-90*s,0),STEEL)


def tt_drive(add,label,s,wall,axle,height):
    y = axle-(AXLE_X-HOLE_X)
    add(label+'-saddle',SADDLE,(s*(wall-3.5),y+13,height),(-90*s,0,90),'#ff651e')
    for end,sign in [('lower',-1),('upper',1)]:
        k = label+'-gear-'+end
        z = height+sign*PITCH/2
        bolt(add,k+'-bolt',TT_BOLT,s,wall+2,y,z)
        # 1.5 web + 18.8 housing + half the 2 mm nut.
        add(k+'-nut',TT_NUT,(s*(wall-21.3),y,z),(0,-90*s,0),STEEL)

    # The rail stays on the removable motor panel. Three screws start
    # inside. The two end screws clamp BOTH skins to the upright inserts.
    add(label+'-wall-rail',RAIL,(s*(wall+6),0,62.5),(90,0,90*s),'#46516a')
    for i,station in enumerate(RAIL_TIES):
        k = label+'-rail-'+str(i)
        bolt(add,k+'-bolt',LOW,-s,-wall,station,RAIL_Z)
        add(k+'-seat',INSERT,(s*(wall+4.85),station,RAIL_Z),(0,90*s,0),BRASS)

    # These are explicit side-wall layouts. A cut panel inherits no ports.
    seats = [(end+'-'+str(z),station,z) for end,station in [('nose',-70),('tail',70)] for z in (20,60)]
    for i,station in enumerate((-60,0,60)):
        seats.append(('rim-'+str(i),station,5))
    for name,y,z in seats:
        k = label+'-wall-'+name
        if z==60:
            # 10 mm shank through 4 mm of rail and the 2 mm wall, then 4 mm of engagement.
            add(k+'-bolt','screw_m3_10',(s*(wall+2.5),y,z),(0,-90*s,0),STEEL)
        else:
            bolt(add,k+'-bolt',LOW,s,wall+2,y,z)
        add(k+'-seat',INSERT,(s*(wall-2.85),y,z),(0,-90*s,0),BRASS)


def n20_drive(add,k,s,y,wall,rim,tread,color,plate):
    """Turn the same N20 corner around the axle for the opposite diagonal."""
    face = wall+3
    f = 1 if y>0 else -1
    rotation = (-90*s*f,0,90*f)
    add(k+'-mount',CORNER,(s*(face-11.5),y+6.5*f,20),rotation,plate)
    add(k+'-motor','motor_n20',(s*(wall-7.8),y,20),rotation)
    # Turn the wheel with the motor so the D-flat and tire keys stay aligned.
    turn = -s*f
    add(k+'-rim',rim,(s*(wall+10.5),y,20),(90*turn,0,90*s*turn),color)
    add(k+'-tire',tread,(s*(wall+11.5),y,20),(90*turn,0,90*turn),'#292934')
    for sign in (-1,1):
        bolt(add,k+'-face-'+str(1+sign),FACE,s,face,y,20+sign*4.5)
    # Both lower holes land on full-depth frame seats.
    for i,station in enumerate(sorted((y,y-10 if y>0 else y+10))):
        base = k+'-foot-'+str(20*i)
        bolt(add,base+'-bolt',LOW,s,face,station,5)
        add(base,INSERT,(s*(wall-2.85),station,5),(0,-90*s,0),BRASS)


if __name__ == '__main__':
    publish()
    publish_rail()
    publish_glide()
    publish_front_glide()
