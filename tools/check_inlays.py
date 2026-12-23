"""Check actual inlay downloads, supporting ledges and the CyberPi4 assembly."""
from functools import lru_cache
import json
from pathlib import Path
import subprocess

from check_rat01 import check_pairs, read_stl, solid
from inlays import DOCS, SMALL, LONG, RIM, GRID, SIX, TRIPLE, DUAL, SONAR, SLOTS, PLAIN, USB, SWITCH, cyl
import numpy as np


@lru_cache(None)
def mesh(asset, ext):
    path = DOCS/'parts'/f'{asset}.{ext}'
    if ext=='obj':
        return solid(path)
    body = read_stl(path)
    assert not body.is_empty(), asset
    return body.translate(-np.reshape(body.bounding_box(),(2,3)).mean(axis=0))


def check_carriers(asset, frame, sheet):
    """Populate every bay at once, then exchange all carriers."""
    bays = {DUAL:([-25,25],[0]), SONAR:([-28,28],[-14]),
            TRIPLE:([0],[-42,0,42]), SIX:([-25,25],[-42,0,42])}
    if asset not in bays:
        return
    xs,ys = bays[asset]
    for key,device,offset,depth in [(USB,'electronics_usb_a_2_wire',1.5,9.66),
                                    (SWITCH,'electronics_kcd1',0,4.01685)]:
        plate = mesh(key,'obj').rotate((0,0,90))
        helper = solid(DOCS/'helpers'/(device+'.obj')).rotate((0,0,90))
        parts = {'frame':frame,'inlay':sheet}
        for x in xs:
            for y in ys:
                parts[f'{key}-{x}-{y}'] = plate.translate((x,y,5.5))
                parts[f'{device}-{x}-{y}'] = helper.translate((x,y+offset,4-depth))
        check_pairs(parts,set())


def fits():
    small = [PLAIN, GRID, DUAL, SONAR]
    for frame,ledge,plates in [(SMALL,2.998,small), (RIM,2,small),
                               (LONG,2.998,['plate_inlay_065_129_03', SLOTS, TRIPLE]),
                               ('frame-c_holes-a_120_150_10',2.998,['plate_inlay_105_135_03', SIX])]:
        for ext in ['obj','stl']:
            stock = mesh(frame,ext)
            for plate in plates:
                body = mesh(plate,ext)
                assert np.isclose(body.volume(),mesh(plate,'obj').volume(),rtol=1e-5),plate
                dz = stock.bounding_box()[2]+ledge-body.bounding_box()[2]
                if ext=='obj':
                    check_carriers(plate,stock.translate((0,0,-dz)),body)
                placed = body.translate((0,0,dz))
                assert (placed ^ stock).volume() < .001,(frame,plate,ext)
                assert (placed.translate((0,0,-.01)) ^ stock).volume()>3,(frame,plate,ext,'ledge')
        print(frame, len(plates),'inlays on ledge, OBJ and STL')


def seats():
    parts = json.loads((DOCS/'parts/mechanics.json').read_text())['parts']
    for asset,count in [(DUAL,8),(SONAR,8),(TRIPLE,12),(SIX,24)]:
        sheet = mesh(asset,'stl')
        group, = parts[asset]
        assert group['profile']=='seat-m3-6p8' and len(group['ports'])==count
        for port,(x,y,z) in group['ports'].items():
            core = cyl(x,y,z-6.8,2,6.8)
            wall = cyl(x,y,z-6.8,3.6,6.8)-core
            assert (core ^ sheet).volume()<.001,(asset,port)
            assert (wall-sheet).volume()<.001,(asset,port,'wall')
            assert (cyl(x,y,z-7.8,2,1)-sheet).volume()<.001,(asset,port,'backing')
        print(asset,count,'reinforced insert seats')


def cyberpi4():
    model = DOCS/'models/cyberpi4/model.json'
    graph = json.loads(subprocess.check_output(['node',Path(__file__).with_name('check_mechanics.cjs'),model]))
    assert len(graph['connections'])==8
    objects, inserts = {},set()
    for b in graph['bodies']:
        key,asset = b['id'],b['asset']
        if asset=='fan_120_120_25':
            # Fan surface meshes are open. Their full envelopes are checked
            # against the frame and grille in tests/assembly.test.cjs.
            continue
        if asset=='insert_m3_5p7':
            inserts.add(key)
        file = DOCS/'parts'/(asset+'.obj')
        body = solid(file if file.exists() else DOCS/'helpers'/file.name)
        objects[key] = body.rotate(b['rotation']).translate(b['position'])
    assert len(inserts)==8
    check_pairs(objects,inserts,layout_only=False)
    for name,obj in objects.items():
        if name.startswith(('post-','nut-')):
            dz = .01 if name.startswith('nut-') else -.01
            assert (obj.translate((0,0,dz)) ^ objects['carrier']).volume()>.05,name
    print('CyberPi4 · four clamped standoffs and eight accessory joints clear')


if __name__ == '__main__':
    fits()
    seats()
    cyberpi4()
