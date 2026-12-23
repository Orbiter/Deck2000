"""Shared instrument cassette for the RAT-01, Sprint and Mini (mm)."""
import csv
from math import sqrt
from rat_hardware import (DOCS, DARK, GUN, ARMOR, GOLD, BONE, ICE, box, cyl,
                          prism, chamfer, finish)
from ssd1306 import HOLES
from variant_mesh import save_stl

POD = 'mount_ssd1306_044_034_020'
BEZEL = 'bezel_ssd1306_030_029_004'
BLANK = 'plate_blank_044_034_008'
OLED = 'display_ssd1306_096'
SEAT = 9.35  # height of the inclined mounting plane at its center
COS = sqrt(3)/2


def cradle():
    def tilted(piece):
        return piece.rotate((30,0,0)).translate((0,0,SEAT))
    part = chamfer(0,0,0,44,34,20,3)
    part ^= tilted(box(0,0,-40,60,80,40))
    part -= box(0,0,-1,18,33,23)
    for x,y in HOLES:
        part -= tilted(cyl(x,y,-3.15,.68,4))
    for s in (-1,1):
        rail = prism([(-17,0),(17,0),(17,20),(9,20),(-17,5)],-2.85,5.7)
        rail = rail.rotate((90,0,90)).translate((18.55*s,0,0))
        part += rail
        part -= cyl(18*s,0,-1,1.9,6.6)
        for y in (10,13,16):
            part -= box(18.5*s,y,19,6,1.3,2)
        # Angled registration marks cut into each guard, parallel to the screen.
        for y in (-10,-5,0,5):
            part -= tilted(prism([(s*16,y),(s*21,y+1.6),(s*21,y+4.3),(s*16,y+2.7)],2.8,5))
    return part, {20:GOLD,19:DARK,0:GUN}


def bezel():
    # The four pads bear on the PCB rings. Relieve the glass, header pins,
    # solder joints and ribbon, leaving the full active area in the aperture.
    face = chamfer(0,0,0,30,29,4,1.8)
    face -= box(0,-.1,-1,26.5,20.7,3.35)
    face -= box(0,-12.1,-1,14.4,6,3)
    face -= box(0,12.2,-1,11.4,5.4,2.1)
    face -= chamfer(0,2.4,-1,23.8,12.3,6,.75)
    face -= chamfer(0,2.4,3.5,25.4,13.8,1,1)
    face -= box(0,13,2,32,5.4,3)
    for x,y in HOLES:
        face -= cyl(x,y,-1,.95,6)
        face -= cyl(x,y,2,1.72,3)
    # Recessed safety stripes, a short status line and a stepped window lip.
    for i in range(5):
        x = -9+3.1*i
        face -= prism([(x,-12),(x+1.7,-12),(x+4,-7),(x+2.3,-7)],3.3,1)
    for y in (-11,-8):
        face -= box(9,y,3.45,3.5,1.35,1)
    return face,{4:GUN,3.5:BONE,3.3:GOLD,3.45:ICE,2:ARMOR}


def blank_plate():
    # Keep the 36 mm interface and the label field clear of both raised pads.
    plate = chamfer(0,0,0,44,34,6,3)
    for s in (-1,1):
        plate += chamfer(s*18,0,5.8,8,12,2.2,2)
        plate -= cyl(s*18,0,-1,2,7.8)
        for y in (-10,10):
            plate -= prism([(16*s,y-1),(20*s,y-2),(20*s,y),(16*s,y+1)],5.4,1)
    plate -= chamfer(0,0,5.55,28,21,1,2)
    return plate,{6:ARMOR,8:ARMOR,5.55:GUN,5.4:GOLD}


def pad(lid,y,z):
    """Two M3 pass holes and a rear cable exit. The top of the land is z."""
    lid += chamfer(0,y,z-.6,44,34,.6,3)
    for x in (-18,18):
        lid -= cyl(x,y,-1,1.8,z+2)
    return lid - chamfer(0,y+12,-1,16,8,z+2,2)


def install(add, prefix, x, y, top, thickness):
    """Place the same module on the measured top surface of each panel."""
    add(prefix+'-pod',POD,(x,y,top+10))
    def face(key,part,offset):
        add(prefix+'-'+key,part,(x,y-offset/2,top+SEAT+offset*COS),(30,0,0))
    face('display',OLED,-2.35)
    face('bezel',BEZEL,3.3)
    for s,side in [(-1,'left'),(1,'right')]:
        key = prefix+'-pod-'+side
        add(key+'-screw','screw_m3_06',(x+s*18,y,top-thickness+1.5),color='#a6b1bc')
        add(key+'-insert','insert_m3_5p7',(x+s*18,y,top+2.85),color='#da9a42')


def blank_list(folder):
    """Write the full shopping list for the no-display build."""
    with (folder/'bom.csv').open() as source, (folder/'bom-blank.csv').open('w') as dest:
        writer = csv.writer(dest,lineterminator='\n')
        rows = [row for row in csv.reader(source) if row[3] not in (POD,BEZEL,OLED)
                and row[2] not in ('M1.6 × 6 low head screw','Four-pin cable with disconnect')]
        start = next(i for i,row in enumerate(rows) if row[0]=='Stock')
        rows.insert(start,['Stock',1,'Blanking plate',BLANK,'Use the two instrument inserts and screws'])
        writer.writerows(rows)


def generate():
    for key, make, note in [
            (POD,cradle,'30° SSD1306 instrument cradle. Fit the bezel over the PCB. Two underside M3 insert seats on 36 mm centers.'),
            (BEZEL,bezel,'Protective SSD1306 bezel with a stepped viewing window. Four M1.6 × 6 screws secure it and the PCB to the 30° cradle.'),
            (BLANK,blank_plate,'Display blanking plate with reinforced Ø4 × 6.8 mm seats on 36 mm centers. Flat 28 × 21 mm label field.')]:
        part,planes = make()
        path = DOCS/'parts'/(key+'.obj')
        finish(path,part,note,planes)
        save_stl(path.with_suffix('.stl'),part,key)


if __name__ == '__main__':
    generate()
