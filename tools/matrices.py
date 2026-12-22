"""Generate the three WS2812B panels, guards and frames with manifold3d 4.0.0."""
from collections import defaultdict
from itertools import combinations
import json

from manifold3d import CrossSection as Section, Manifold as Solid

import brand
from pcb import ROOT, box, cyl, export
from variant_mesh import DOCS, blank, save_obj, save_stl

SOURCE = 'https://de.aliexpress.com/item/4001296811800.html'
SIZES = [('8x8',8,8), ('16x16',16,16), ('8x32',32,8)]
BRIDGE = 'strut_holes-a_nut-f_060_10_10'
COLORS = dict(flex='161a22', package='aaaeb4', lead='c0b9a2', capacitor='886449',
              off='37404b', red='ff1747', coral='ff4c29', orange='ff9018', yellow='ffe23e',
              lime='69ff52', cyan='01e5eb', blue='2260ff', purple='9242fc', pink='ff288e',
              white='fff0cf', ground='232632', power='cd2039', data='11ab86', returnwire='e2e2e0',
              plug='22252c', clear_sheet='9adaed')
# The PCB is bonded to the carrier with a thin insulating adhesive layer.
PCB = -4.6
PITCH = 10


def pixel(key, col, row):
    """Static example images, independent of the actual chain direction."""
    if key == '8x8':
        mask = ('........','.##..##.','########','########','.######.','..####..','...##...','........')
        if mask[row][col]=='.':
            return 'off'
        return 'white' if (row,col)==(2,2) else ('orange','orange','coral','red','red','pink','pink')[row]
    if key == '16x16':
        if row >= 10:
            if abs(2*col-15) <= (7,3,5,1,3,1)[row-10]:
                return 'orange' if row%2==0 else 'pink'
            return 'blue' if (row+col*3)%5==0 else 'off'
        if row >= (6,7,8,7,8,9,10,10,10,10,9,8,7,6,7,8)[col]:
            return 'purple'
        if (col-7.5)**2+(row-6.5)**2 < 24:
            return ['yellow','yellow','orange','orange','coral','red','pink','pink'][row-2]
        return 'cyan' if (col,row) in [(1,3),(4,1),(12,2),(14,4),(9,0)] else 'off'
    levels = (2,4,3,6,7,4,2,3,6,5,4,7,8,6,3,4,2,1,3,5,7,4,5,6,3,2,4,6,7,5,3,2)
    if 8-row > levels[col]:
        return 'off'
    return ('blue','cyan','lime','yellow','orange','coral','red','pink')[col//4]


def harness(g, x, y, power=False):
    # Shortened rear exits. Three-pin shells pass through the carrier slots.
    wires = ['power','ground'] if power else ['power','data','returnwire']
    for i, color in enumerate(wires):
        px = x+(i-(len(wires)-1)/2)*2.54
        g[color].append(cyl(px,y,-11,.85,PCB+11))
        arc = Section.circle(.85,quality=12).translate((4,0))
        elbow = Solid.revolve(arc,quality=40,revolve_degrees=90).rotate((-90,0,90))
        g[color].append(elbow.translate((px,y-4,-11)))
        length = 8 if power else 11
        g[color].append(cyl(0,0,0,.85,length).rotate((90,0,0)).translate((px,y-4,-15)))
        if power:
            g['lead'].append(cyl(0,0,0,.38,3).rotate((90,0,0)).translate((px,y-12,-15)))
    if not power:
        shell = box(x,y-20,-18.5,12,10,7)
        for dx in (-3,0,3):
            shell -= box(x+dx,y-24,-16.2,2.1,5,2.4)
            if x < 0:
                g['lead'].append(box(x+dx,y-24,-15.4,.8,5,.8))
        g['plug'].append(shell+box(x,y-19,-11.5,5,5,1.1))


def panel(key, cols, rows, exit_x):
    w, h = cols*PITCH, rows*PITCH
    g = defaultdict(list)
    g['flex'].append(box(0,0,PCB,w,h,.5))
    top = PCB+.5
    # Reuse simple package meshes to keep even the 256-pixel preview light.
    package = box(0,0,top,5,5,1.55)
    lens = Solid.cylinder(.15,2.14,quality=12).translate((0,0,top+1.55))
    for j in range(rows):
        for i in range(cols):
            x, y = (i+.5)*PITCH-w/2, h/2-(j+.5)*PITCH
            g['package'].append(package.translate((x,y,0)))
            g[pixel(key,i,j)].append(lens.translate((x,y,0)))
            for sign in (-1,1):
                g['lead'].append(box(x,y+sign*2.88,top,3.8,.76,.14))
            g['capacitor'].append(box(x+3.9,y,top,.97,2.1,.56))
    for x in (-exit_x,0,exit_x):
        harness(g,x,-h/2+9,power=x==0)
    return g


def slot(x,y,w,d,r=1.3):
    return Section.square((w-2*r,d-2*r),center=True).offset(r,quality=24).extrude(16).translate((x,y,-9))


def carrier(a,b,exit_x,split):
    """a and b are half the PCB width and height in assembly coordinates."""
    left = 0 if split else -a-15
    plate = box((left+a+15)/2,0,-8,a+15-left,2*b+40,3)
    for sign in (-1,1):
        # Raised end stops trap the sheet without pressing on the LEDs.
        start, stop = (33 if split else -a-4.6), a+4.6
        lip = box((start+stop)/2,sign*(b+13.8),-5,stop-start,12.4,10)
        for x in range(int(start)+9,int(stop)-5,10):
            tool = slot(0,0,3.4,8).rotate((0,0,-34)).translate((x,sign*(b+14),0))
            lip -= tool
            plate -= tool
        plate += lip
        # Either end can take the leads. Split halves share the center slot.
        for x in ([0,exit_x] if split else [-exit_x,0,exit_x]):
            plate -= slot(x,sign*(b-9),18,13,2.3)
        for x in ([a+10] if split else [-a-10,a+10]):
            for dy in (0,10):
                plate -= cyl(x,sign*(b+dy),-9,1.8,5)
        if split:
            for x in (10,20):
                plate -= cyl(x,sign*(b+14),-9,1.8,5)
    # Keep adhesive lands at the perimeter and between the cooling slots.
    for x in range(10 if split else -a+10,a,10):
        for y in range(-b+30,b-20,20):
            plate -= slot(x,y,4.4,15,2)
    return plate


def frame(key, cols, rows, entries):
    a,b = cols*5,rows*5
    split = cols==32
    exit_x = {8:24,16:40,32:120}[cols]
    name = key.replace('x','×')
    mid = 'matrix-'+key
    matrix = 'display_ws2812b_'+key
    guard = f'guard_clear_{2*a+15:03}_{2*b+14:03}_03'
    rail = f'strut_holes-a_nut-f_{2*b+40:03}_10_10'
    width = a+15 if split else 2*a+30
    mount = f'mount_ws2812b_{key}_{width:03}_{2*b+40:03}_13'
    plate = carrier(a,b,exit_x,split)
    sheet = box(0,0,-1.5,2*a+15,2*b+14,3)
    groups = panel(key,cols,rows,exit_x)
    title = f'WS2812B · {name} RGB matrix'
    text, pivot = export(title,groups,COLORS)
    center = [round(v,5) or 0 for v in pivot]
    (ROOT/(matrix+'.obj')).write_text(text,encoding='utf-8')
    sheet_name = f'Clear guard · {name} matrix'
    clear, _ = export(sheet_name,{'clear_sheet':[sheet]},COLORS)
    (ROOT/(guard+'.obj')).write_text(clear,encoding='utf-8')
    note = ('Print two identical halves. Turn one 180° and bolt two 60 mm struts across the back seam from the front. ' if split else '')
    routing = 'Feed the leads through the slots.' if split else 'Feed the leads through the three slots at either end.'
    save_obj(DOCS/'parts'/(mount+'.obj'),plate,
             f'WS2812B {name} carrier. {note}Print flat back down. {routing} Slide the clear guard into both side struts before bolting them to the carrier.')
    save_stl(DOCS/'parts'/(mount+'.stl'),plate,'Deck2000 '+mount+' in mm')

    # Stock rail grooves face inward and the four declared insert seats face -Z.
    # On the wide version each half has two additional pairs of through holes.
    pieces, joints = [], []
    solids = {'guard':sheet,'right' if split else 'carrier':plate}
    def add(id,part,pos,rot,color):
        pieces.append(dict(id=id,part=part,position=pos,rotation=rot,color=color))
    def bolt(part,port,target,seat):
        joints.append(dict(id=part+'-'+port,kind='insertScrew',
                           through=dict(instance=part,port=port),seat=dict(instance=target,port=seat),
                           screw='screw_m3_06',insert='insert_m3_5p7'))
    offset = width/2 if split else 0
    add('right' if split else 'carrier',mount,[offset,0,-1.5],[0,0,0],'#ec9827')
    if split:
        add('left',mount,[-offset,0,-1.5],[0,0,180],'#ec9827')
        solids['left'] = plate.rotate((0,0,180))
    stock = blank(rail).translate((-b-20,-5,-5))
    for label,sign in [('right',1),('left',-1)]:
        target = label+'-rail'
        rot = (90,0,-90*sign) if b==80 else (0,0,90*sign)
        pos = [sign*(a+10),0,0]
        add(target,rail,pos,list(rot),'#344251')
        solids[target] = stock.rotate(rot).translate(pos)
        for i in range(4):
            # The 200 mm rail's local X axis is reversed after tipping it.
            index = 4-i if (b==80) != (sign<0 and not split) else i+1
            seat = ('yp-' if b==80 else 'zp-')+str(index)
            bolt(label if split else 'carrier',('right' if split else label)+'-'+str(i+1),target,seat)
    if split:
        bridge = blank(BRIDGE).translate((-30,-5,-5)).rotate((180,0,0))
        for sign,target in [(-1,'lower-splice'),(1,'upper-splice')]:
            pos = [0,sign*(b+14),-13]
            add(target,BRIDGE,pos,[180,0,0],'#344251')
            solids[target] = bridge.translate(pos)
            for label,side in [('left',-1),('right',1)]:
                prefix = 'upper' if sign==side else 'lower'
                for i in (1,2):
                    bolt(label,f'{prefix}-{i}',target,'zp-'+str(3-i if side<0 else i+2))
    for (x,s),(y,t) in combinations(solids.items(),2):
        if (s^t).volume()>1e-5:
            raise ValueError(f'{key}: {x} intersects {y}')
    # Check every panel component, including the lenses, against the frame.
    bounds = {label:s.bounding_box() for label,s in solids.items()}
    for group,components in groups.items():
        for v in components:
            p = v.bounding_box()
            for label,q in bounds.items():
                if any(p[i+3] <= q[i] or q[i+3] <= p[i] for i in range(3)):
                    continue
                if (solids[label]^v).volume()>1e-5:
                    raise ValueError(f'{key}: {group} intersects {label}')
    if cols >= 16:
        pieces.append(dict(id='nameplate',part=brand.WIDE,position=[a+10,0,6],rotation=[0,0,90]))
    pieces.extend([dict(id='matrix',helper=matrix,position=center,rotation=[0,0,0]),
                   dict(id='guard',helper=guard,position=[0,0,0],rotation=[0,0,0])])
    desc = (f'Check the panel against the assumed {2*a} × {2*b} mm footprint and rear cable exits before printing. '+note+
            f'Feed the cables through the back and bond the panel flat with thin insulating tape. Slide the {2*a+15} × {2*b+14} × 3 mm clear sheet into the inward-facing grooves. The rear M3 × 6 screws align with M3 × 5.7 mm heat-set inserts. Modify the strut seats before installation. Check LED clearance before tightening.')
    model = {'$schema':'../../../tools/model.schema.json','version':1,'id':mid,'units':'mm',
             'name':f'WS2812B {name} · RGB frame','description':desc,'instances':pieces,
             'mechanics':dict(version=1,joints=joints)}
    path = DOCS/'models'/mid
    path.mkdir(exist_ok=True)
    (path/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

    related = {rail:f'{2*b+40} mm strut × 2'}
    if split:
        related[BRIDGE] = '60 mm splice × 2'
    entries[matrix] = dict(
        name=title,facet='displays',facetName='Displays',spec=f'{2*a} × {2*b} mm · {cols*rows} LEDs',
        description=f'BST Lighting flexible WS2812B panel. {cols} columns and {rows} rows in the preview. Keep the flex flat in its frame and route the two signal harnesses and auxiliary power pair through the back.',
        source=SOURCE,credit='Deck2000 · Original geometry based on BST Lighting item 4001296811800',
        license='Mesh notes',licenseId='ws2812b',previewRotation=[8,0,0],
        changes='Assumed 10 mm pitch, 0.5 mm flex and 1.7 mm LED height. Wire lengths are shortened. The colors show an example pattern. Confirm the footprint, pin labels and lead positions on your panel.',
        placement=dict(kind='matrix',seat=[0,-center[1],round(-5-center[2],4)],
                       mount=mount,mountSeat=[-offset,0,-3.5],label='Carrier × 2' if split else 'Carrier',
                       mountModel=mid,relatedParts=related,guard=guard,guardSeat=[0,-center[1],round(-1.5-center[2],4)]))
    entries[guard] = dict(
        name=sheet_name,facet='guards',facetName='Panels',spec=f'{2*a+15} × {2*b+14} × 3 mm',
        description='Cut clear polycarbonate to size and deburr all edges. The 3 mm sheet slides into the 3.2 mm strut grooves without drilling. Fit it before closing the frame.',
        source='https://www.varicoltd.com/3mm-clear-polycarbonate-sheet-cut-to-size.html',
        credit='Deck2000 · Original cut dimensions for the WS2812B frame',
        license='Mesh notes',licenseId='ws2812b',
        changes='Nominal sheet thickness. Test a scrap in the printed groove. Allow clearance for thermal expansion.',
        placement=dict(kind='guard',matrix=matrix,mountModel=mid,relatedParts={mount:'Carrier × 2' if split else 'Carrier'}))


def generate():
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    for size in SIZES:
        frame(*size,entries)
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
