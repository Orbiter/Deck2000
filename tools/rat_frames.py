"""Common bolt-on equipment for the 80 and 120 mm pattern A chassis."""
from rat_hardware import DOCS, HANDLE, MASK, TAIL, Solid, box, cyl, chamfer, latch, blank
from variant_mesh import save_obj, save_stl
from rat_drive import BRASS, STEEL, INSERT
import rat_display

ANGLE = 'connector_edge_050_030_013'
POST = 'strut_holes-b_nut-f_030_10_10'


def angle():
    """Print the shelf face down. All holes are clearance holes, with inserts in the mates."""
    # The rail plane is X=0. Opposite tongues pass each other on the narrow rim.
    part = chamfer(14,0,0,32,30,3,2) + chamfer(36,0,0,24,16,3,3)
    part += box(-1,0,0,2,26,13)
    for y in (-10,0,10):
        part -= cyl(0,0,-3,1.8,5).rotate((0,90,0)).translate((0,y,8))
        # A 2 mm slot accommodates either 36 or 40 mm accessory centers.
        for x in ([20,40] if y==0 else [20]):
            part -= box(x+1,y,-1,2,3.6,5)
            for dx in (0,2):
                part -= cyl(x+dx,y,-1,1.8,5)
    return part


def publish():
    # Repeat an actual 10 mm station of the 60 mm grooved post, including
    # its two perpendicular blind seats. Keep the donor's local axes.
    donor = blank('strut_holes-b_nut-f_060_10_10').translate((-5,-5,-45))
    station = donor ^ box(0,0,-5,12,12,10)
    post = sum((station.translate((0,0,z)) for z in (5,15,25)),Solid())
    for key,body,note in [
        (POST,post,'30 mm grooved upright. Three 10 mm stations. As on the 60 mm post, check insert length before fitting.'),
        (ANGLE,angle(),'Reversible edge connector. Bolt the short flange to a 10 mm rim. Use opposing slots at 36 or 40 mm centers. Stagger the tongues on an 80 mm frame.')]:
        path = DOCS/'parts'/(key+'.obj')
        save_obj(path,body,note)
        save_stl(path.with_suffix('.stl'),body,key)


def equipment(add,joints,prefix,width,top,color):
    """Top is the upper rim plane. Attach equipment to the shelf before installing it."""
    half = width/2
    narrow = width == 80
    def support(label,y):
        for side,s in [('left',-1),('right',1)]:
            center = y + (10*s if narrow else 0)
            key = f'{prefix}-{label}-{side}'
            # Local Z points down in service. The vertical flange bears on the rim.
            add(key,ANGLE,(s*(half-23),center,top-3.5),(180,0,180 if s>0 else 0),color)
            for tag,offset in [('a',-10),('b',10)]:
                name = key+'-'+tag
                joints.append(dict(id=name,kind='insertScrew',
                                   through=dict(instance=key,port='side-'+str(1+s*offset//10)),
                                   seat=dict(instance=prefix,port=f'{side}-{75+center+offset}'),
                                   screw='screw_m3_06',insert=INSERT))

    y = -30 if narrow else 0
    support('instrument',y)
    rat_display.install(add,prefix,0,y,top+3,3)
    if narrow:
        support('grip',10)
        add(prefix+'-handle',HANDLE,(0,10,top+19),(0,0,90),color)
        for side,s in [('left',-1),('right',1)]:
            key = prefix+'-handle-'+side
            add(key+'-screw','screw_m3_06',(20*s,10,top+1.5),color=STEEL)
            add(key+'-insert',INSERT,(20*s,10,top+5.85),color=BRASS)


def end_plate(add,joints,end,f,prefix,base):
    """f points outward. The retainer centers and both cap joints follow the same grid."""
    add(end,MASK if f<0 else TAIL,(0,f*79,base+25),(90,0,0 if f<0 else 180))
    for side,s in [('left',-1),('right',1)]:
        latch(add,joints,end+'-'+side,prefix,15*s,f,base+45,end,
              'right-' if s!=f else 'left-',rim=75)
