"""Common inlays, flush panel rims and 20 × 30 mm hardware. Units are mm."""
from variant_mesh import DOCS, Manifold, save_obj, save_stl
from rat_hardware import chamfer, box, cyl

SMALL = 'frame-c_holes-a_080_120_10'
LONG = 'frame-c_holes-a_080_150_10'
PLAIN = 'plate_inlay_065_99_03'
GRID = 'plate_inlay_grid_065_099_03'
SLOTS = 'plate_inlay_slots_065_129_03'
DUAL = 'plate_inlay_dual_065_099_08'
TRIPLE = 'plate_inlay_triple_065_129_08'
SIX = 'plate_inlay_six_105_135_08'
SONAR = 'plate_inlay_sonar_065_099_08'
RIM = 'frame-r_inlay_080_120_05'
VENT = 'plate_face_vent_060_150_10'
PAD = 'connector_pad_25_10_03'
SWITCH = 'mount_kcd1_030_040_03'
USB = 'mount_usb-a_030_040_03'
VENT_CAP = 'plate_face-c_vent_030_040_03'
OPTICAL = 'mount_vl53l0x_030_030_05'


def rim():
    """Flat back, 2 mm ledge and a 3 mm retaining rim. Long edge along X."""
    body = chamfer(0,0,0,120,80,5,2)
    body -= box(0,0,-1,94,59,7)
    body -= box(0,0,2,100,65.6,4)
    for x in (-55,55):
        for y in (-35,-25,25,35):
            body -= cyl(x,y,-1,1.8,7)
            body -= cyl(x,y,2,3.3,4)
    for x in (-35,35):
        for y in (-35,35):
            body -= cyl(x,y,-1,1.8,7)
    return body


def grid():
    # Keep a continuous border for adhesive on either pair of ledges.
    sheet = box(0,0,0,99,65,3)
    for x in range(-40,41,10):
        for y in range(-20,21,10):
            if abs(x)==20 and abs(y)==20:
                continue
            if abs(x)==40 or abs(y)==20 or x%20==0:
                sheet -= cyl(x,y,-1,1.8,5)
    # 45 mm square for four standoffs, independent of the M3 grid.
    for x in (-22.5,22.5):
        for y in (-22.5,22.5):
            sheet -= cyl(x,y,-1,1.6,5)
            sheet -= cyl(x,y,2.4,3.5,1)  # Nut relief, print this side up.
    for x in (-31,31):
        for y in (-12.5,12.5):
            sheet -= box(x,y,-1,11,2.5,5)
    return sheet


def slots():
    sheet = box(0,0,0,65,129,3)
    for s in (-1,1):
        for y in (-40,-20,0,20,40):
            sheet -= Manifold.batch_hull([cyl(s*x,y,-1,1.8,5) for x in (10,18)])
    return sheet


def sockets(width, length, columns, rows, sonar=False):
    """One interface for the 30 × 40 carriers. Print flat, bosses up."""
    sheet = box(0,0,0,width,length,3)
    for cx in columns:
        for cy in rows:
            # Relief for the snap clips between the four screw seats.
            sheet -= chamfer(cx,cy,-1,18,24,5,1.5)
            for dx in (-15,15):
                for dy in (-10,10):
                    x,y = cx+dx,cy+dy
                    sheet += Manifold.cylinder(5,5,4.5,quality=32).translate((x,y,3))
                    sheet -= cyl(x,y,1.2,2,7)
    if sonar:
        for s in (-1,1):
            sheet -= cyl(s*13.25,15,-1,8.85,5)
            for dy in (-8.9,8.9):
                sheet -= cyl(s*21.5,15+dy,-1,.85,5)
    return sheet


def vent_cap():
    """Reversible blank for a 20 × 30 mm socket. Print on either face."""
    body = chamfer(0,0,0,30,40,3,2)
    for x in (-10,10):
        for y in (-15,15):
            body -= cyl(x,y,-1,1.8,5)
    for x in (-8,-4,0,4,8):
        body -= Manifold.batch_hull([cyl(x+s,8*s,-1,1.15,5) for s in (-1,1)])
    return body


def publish():
    for key,body,note in [
        (VENT_CAP,vent_cap(),'Reversible vent for a 20 × 30 mm socket. Four M3 clearance holes. Print flat.'),
        (RIM,rim(),'Reversible 120 × 80 mm face frame. Bond a 65 × 99 inlay to the ledge. Four recessed screw lands per side and two 70 mm bolt patterns.'),
        (GRID,grid(),'Flat electronics carrier. Ø3.6 clearances on a 10 mm grid and four Ø3.2 holes on a 45 mm square. Four 10 mm strap slots. Print with nut recesses up.'),
        (SLOTS,slots(),'Reversible slotted carrier. Five pairs of M3 slots on 20 mm centers. Use 20 to 36 mm transverse spacing.'),
        (DUAL,sockets(99,65,[-25,25],[0]),'Two interchangeable 20 × 30 mm mounting patterns on 50 mm centers. Fit M3 × 5.7 inserts in the Ø4 × 6.8 bosses before bonding.'),
        (TRIPLE,sockets(65,129,[0],[-42,0,42]),'Three 20 × 30 mm mounting patterns on 42 mm centers. Fit M3 × 5.7 inserts in the Ø4 × 6.8 bosses before bonding.'),
        (SIX,sockets(105,135,[-25,25],[-42,0,42]),'Six 20 × 30 mm mounting patterns on 50 × 42 mm centers. Fit M3 × 5.7 inserts in the Ø4 × 6.8 bosses before bonding.'),
        (SONAR,sockets(99,65,[-28,28],[-14],sonar=True),'HC-SR04 with two interchangeable 20 × 30 mm mounting patterns. Fit two diagonal spacers and M3 × 5.7 inserts in the Ø4 × 6.8 bosses.')]:
        path = DOCS/'parts'/(key+'.obj')
        save_obj(path,body,note)
        save_stl(path.with_suffix('.stl'),body,key)


def install_socket(add,joints,host,label,mount,center,rotation,side):
    """The mounting face is parallel to XZ, with positive local Z facing forward."""
    x,y,z = center
    # In-plane quarter turn of the individual 30 mm carrier. The optical
    # plate uses its outer row and sits 5 mm closer to the edge of the bay.
    optical = mount == OPTICAL
    add(label+'-plate',mount,(x-5 if optical else x,y-(2.5 if optical else 1.5),z),
        rotation,'#ff681e' if mount!=USB else '#56677e')
    if optical:
        add(label,'electronics_vl53l0x',(x,y-5.78,z),rotation)
    elif mount==SWITCH:
        add(label,'electronics_kcd1',(x,y+4.01685,z),rotation)
    elif mount==USB:
        add(label,'electronics_usb_a_2_wire',(x+1.5,y+9.66,z),rotation)
    for i in (-1,1):
        for j in (-1,1):
            if optical and j==1:
                continue
            row = 'rail' if optical else ('front' if j<0 else 'rear')
            port = row+('-left' if i<0 else '-right')
            # Portrait frame on CyberPi4, landscape frame on the rover.
            dx,dy = (j,-i) if rotation[1] else (-j,i)
            joints.append(dict(id=f'{label}-fix-{port}',kind='insertScrew',
                               through=dict(instance=label+'-plate',port=port),
                               seat=dict(instance=host,port=side+('-west' if dx<0 else '-east')+('-low' if dy<0 else '-high')),
                               insert='insert_m3_5p7',screw='screw_m3_06'))


if __name__ == '__main__':
    publish()
