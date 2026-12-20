"""Shared RAT motor installation and purchased hardware envelopes, in millimeters."""
import json

from rat_hardware import DOCS, Solid, box, cyl, hexagon, prism
from tt_motor import SADDLE, AXLE_X, HOLE_X, PITCH
from variant_mesh import blank, save_obj, save_stl

RAIL = 'rail_side_150_015_006'
RAIL_TIES = (-40,0,40)
RAIL_Z = 66
GLIDE = 'glide_round_030_022_008'
GLIDE_X = (-10,10)
RIM_Y = 71.4  # Halfway across the 7.2 mm lower rail, measured from the chassis center.
HOLE_Y = -7.4
TT_BOLT = 'screw_m2p5_25_button'
TT_NUT = 'nut_m2p5_02'
FACE = 'screw_m1p6_04_pan'
LOW = 'screw_m3_06_slim'
INSERT = 'insert_m3_04_d4'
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
        rail -= cyl(x,RAIL_Z,-1,1.9,6)
    # Blind diagonal flutes leave the inner wall and screw lands continuous.
    for sign in (-1,1):
        for x in (13,18,23,48,53):
            rail -= prism([(a*sign,b) for a,b in
                           [(x-2,64),(x,64),(x+2,68),(x,68)]],5,2)
    path = DOCS/'parts'/(RAIL+'.obj')
    save_obj(path,rail,'Side rail for a 2 mm wall. Two recessed M3 × 10 screws span posts 140 mm apart. Fit three flush inserts from the flat back on 40 mm centers. Use M3 × 6 screws from inside the panel.')
    save_stl(path.with_suffix('.stl'),rail,RAIL)


def wall_sample(panel, post):
    """Slice the right rear corner from the same three solids as the kit."""
    strip = blank(RAIL) ^ box(128.5,7.5,-1,43,15,8)
    panel = panel ^ box(53.5,22,-1,43,16,4)
    upright = blank(post) ^ box(5,5,0,12,12,20)
    sample = (strip.translate((-107,0,0)) + panel.translate((-32,6,0))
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


def glide_seats(base):
    """Underside of the inverted rack. Stay between the existing transverse bores."""
    for x in GLIDE_X:
        base -= cyl(x,RIM_Y,10-4.8,1.9,5.8)
    return base


def front_glide(add,packed=False):
    # A half turn around the line joining the screws parks the dome inside
    # the floor recess. The same 2 mm flange bears on the rim in both poses.
    sign = 1 if packed else -1
    add('front-glide',GLIDE,(0,-RIM_Y-sign*HOLE_Y,2 if packed else -4),
        (0 if packed else 180,0,0),'#ff651e')
    for x,side in zip(GLIDE_X,('left','right')):
        add('glide-'+side+'-insert','insert_m3_04',(x,-RIM_Y,2),(0,0,0),BRASS)
        add('glide-'+side+'-screw',LOW,(x,-RIM_Y,.6),(0,0,0),STEEL)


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
    folder = DOCS/'helpers'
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
         NBK+'lowsmallheadscrew/SECS/SECS-M3/SECS-M3-6/'),
        (INSERT,'M3 × 4 insert · Ø4 pilot concept','Installed envelope for the 4 mm side bores on the RAT rack. Select an insert for the actual pilot and test retention on a sample.',
         'parts/mechanics.json')]:
        spec = 'Ø4 × 4 mm · Installed envelope' if key==INSERT else '5 mm AF × 2 mm'
        if key in SIZES:
            d,h,_,_ = SIZES[key]
            spec = f'Head Ø{d:g} × {h:g} mm'
            save_obj(folder/(key+'.obj'),screw(key),title+'. '+spec)
        elif key==TT_NUT:
            nut = hexagon(0,0,0,5,2) - cyl(0,0,-1,1.27,4)
            save_obj(folder/(key+'.obj'),nut,title+'. '+spec)
        entries[key] = dict(name=title,facet='screw',facetName='Screws & Nuts',
                            spec=spec,description=note,previewRotation=[148,0,0],
                            color=BRASS if key==INSERT else STEEL,source=source,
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
    add(label+'-wall-rail',RAIL,(s*(wall+5),0,62.5),(90,0,90*s),'#46516a')
    for i,station in enumerate(RAIL_TIES):
        k = label+'-rail-'+str(i)
        bolt(add,k+'-bolt',LOW,-s,-wall,station,RAIL_Z)
        add(k+'-seat','insert_m3_04',(s*(wall+4),station,RAIL_Z),(0,90*s,0),BRASS)

    # These are explicit side-wall layouts. A cut panel inherits no ports.
    seats = [(end+'-'+str(z),station,z) for end,station in [('nose',-70),('tail',70)] for z in (20,60)]
    for i,station in enumerate((-60,0,60)):
        seats.append(('rim-'+str(i),station,5))
    for name,y,z in seats:
        k = label+'-wall-'+name
        if z==60:
            # 10 mm shank through 4 mm of rail and the 2 mm wall, then 4 mm of brass.
            add(k+'-bolt','screw_m3_10',(s*(wall+2.5),y,z),(0,-90*s,0),STEEL)
        else:
            bolt(add,k+'-bolt',LOW,s,wall+2,y,z)
        add(k+'-seat',INSERT,(s*(wall-2),y,z),(0,-90*s,0),BRASS)


def n20_drive(add,k,s,y):
    for sign in (-1,1):
        bolt(add,k+'-face-'+str(1+sign),FACE,s,55,y,20+sign*4.5)
        base = k+'-foot-'+str(10+10*sign)
        bolt(add,base+'-bolt',LOW,s,55,y+10*sign,5)
        add(base,'insert_m3_04',(50*s,y+10*sign,5),(0,-90*s,0),BRASS)


if __name__ == '__main__':
    publish()
    publish_rail()
    publish_glide()
