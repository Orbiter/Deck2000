"""Generate the empty V3, dual V8 and quad V9 shields with manifold3d 4.0.0."""
from collections import defaultdict
import json
from duo_layout import register as register_duo

import deck9_layout

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_18650_battery_shield_v3'
NAME = '18650 Battery Expansion Shield V3'
SOURCE = 'https://ormix.lv/files/item_uploads/3dbb78e4807cf4a81f3845bb6ac10955.pdf'
COLORS = dict(pcb='17191e', edge='76777a', holder='303138', spring='e3b24d',
              metal='c4c6ca', ink='ebece9', socket='e7e2d5', chip='22232a',
              ceramic='b99a65', led='8cb48c')

# The datasheet gives the complete envelope. The PCB and pad layout are
# estimates scaled from the pinout, with the USB-A mouth at X = -56.5.
TOP, BORE, PIN = 1.6, 2.65, 1
HOLES = [(x,y) for x in (-46.25,46.25) for y in (-12.7,12.7)]
PINS = [(name,round(x+i*2.54,2),y) for y,rail in [(12.7,'3V'),(-12.7,'5V')]
        for x in (-18.25,2.07,22.39) for i,name in enumerate((rail,'GND'))]


def label(groups,text,x,y,height,angle=-90):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,0,height,'ink')
    for s in strokes['ink']:
        groups['ink'].append(s.rotate((0,0,angle)).translate((x,y,TOP)))


def board_layers(groups,outline,mounts,bore,pins):
    holes = [CrossSection.circle(bore/2,quality=32).translate(p) for p in mounts]
    for _,x,y in pins:
        holes.append(CrossSection.circle(PIN/2,quality=32).translate((x,y)))
    shape = outline-CrossSection.batch_boolean(holes,OpType.Add)
    for group,z,h in [('pcb',0,.06),('edge',.06,TOP-.12),('pcb',TOP-.06,.06)]:
        groups[group].append(shape.extrude(h).translate((0,0,z)))


def pcb(groups):
    outline = CrossSection.square((92.5,25),center=True).offset(2.25,quality=32).translate((0,-.25))
    for name,x,y in PINS:
        ring = cyl(x,y,-.1,PIN/2,TOP+.2)
        for z in (-.03,TOP):
            pad = cyl(x,y,z,.88,.03) if name=='GND' else box(x,y,z,1.76,1.76,.03)
            groups['metal'].append(pad-ring)
        label(groups,name,x+(3.3 if name=='GND' else -2.95),y,1.2)
        if name != 'GND':
            outline_pad = box(x+1.27,y,TOP,5,2.45,.025)-box(x+1.27,y,TOP-.1,4.76,2.21,.3)
            groups['ink'].append(outline_pad)
    board_layers(groups,outline,HOLES,BORE,PINS)
    label(groups,'18650 BATTERY SHIELD V3',4,1.55,1.85)
    groups['ink'].append(box(4,0,TOP,44,.15,.025))
    label(groups,'+',-18,-1.9,2.5)
    label(groups,'-',26,-1.9,2.5)
    label(groups,'+',-37.8,7.15,3.8)
    label(groups,'-',45,7.15,3.6)
    label(groups,'18650 V3',-35.2,-12.7,1.8)
    label(groups,'OUTPUT',-43.9,-8.7,1.2)
    label(groups,'ON',-42.6,12.5,1.2)
    label(groups,'OFF',-29.9,12.5,1.2)


def end_wall(thickness):
    profile = [(-10.3,TOP),(10.3,TOP),(10.3,11.5),(8.2,17),(-8.2,17),(-10.3,11.5)]
    return CrossSection([profile]).extrude(thickness).rotate((90,0,90))


def cradle(groups,covered=False):
    # A circular inner surface and four tall retaining wings surround the
    # empty cell. The open floor exposes the PCB legend between the rails.
    center = 4
    cutter = Solid.cylinder(74,9.3,quality=80).rotate((0,90,0)).translate((center-37,0,12.2))
    body = box(center,0,TOP,76,20.6,8.5)-box(center,0,1,73,9.4,11)
    for side in (-1,1):
        for end in (-1,1):
            wing = box(center+end*22,side*7.5,9.8,14,5.6,6.6)
            body += wing
        body -= box(center,side*9.5,1,9,6,5)
    body -= cutter
    # Chamfered end walls with a pocket for each folded leaf contact.
    wall = end_wall(3)
    for end in (-1,1):
        x = center+end*36.5
        body += wall.translate((x-1.5,0,0))
        body -= box(x,0,5.5,4,6.3,13)
        # X/Z profile, swept across the width of the contact strip.
        profile = [(36.7,4.5),(36.7,16.3),(36.15,16.8),(35.2,16.8),
                   (32.6,12.8),(32.6,10.6),(33.7,9.8),(33.9,10.1),
                   (33,10.8),(33,12.7),(35.4,16.4),(36.1,16.4),(36.3,16.2),(36.3,4.5)]
        leaf = CrossSection([profile]).extrude(5.8).rotate((90,0,0)).translate((0,2.9,0))
        if end == -1:
            leaf = leaf.mirror((1,0,0))
        groups['spring'].append(leaf.translate((center,0,0)))
        groups['spring'].append(box(x,0,TOP,1.1,5.8,3))
    if covered:
        body += end_wall(1.6).translate((center-38-1.6,0,0))
    groups['holder'].append(body)


def usb_a(groups):
    # Hollow, overhanging USB-A shell with two latch windows and four contacts.
    shell = box(-49.5,0,TOP,14,14.4,7)-box(-51,0,TOP+.35,16,13.7,6.3)
    for y in (-3.5,3.5):
        shell -= box(-51.7,y,TOP+6,6.2,2.6,2)
        tongue = box(-51.1,y,TOP+6.65,5.2,1.9,.35)
        tongue += box(-53.15,y,TOP+6.18,1.05,1.9,.5)
        shell += tongue
    groups['metal'].append(shell)
    groups['socket'].append(box(-49,0,TOP+3.75,11.9,11.8,1.7))
    groups['socket'].append(box(-43.8,0,TOP+.35,1.6,13.7,6.3))
    for y in (-3.5,-1,1,3.5):
        groups['spring'].append(box(-50,y,TOP+3.59,9,.9,.16))


def connectors(groups):
    usb_a(groups)
    # Slide switch and actuator at the positive end.
    groups['chip'].extend([box(-36.5,12.5,TOP,7.6,3.5,2.5),box(-35.25,14.6,TOP+.6,1.9,.8,1.4)])
    groups['metal'].append(box(-36.5,12.5,TOP+2.5,7.4,2.4,.28))
    for x in (-39,-36.5,-34):
        groups['metal'].append(box(x,10.45,TOP,.65,.85,.35))
    # The Micro-USB port and representative power circuitry are below the PCB.
    micro = box(40,12,-2.8,7.8,6,2.8)-box(40,13,-2.52,7.2,5,2.24)
    groups['metal'].append(micro)
    groups['chip'].append(box(40,12.4,-1.75,5.9,4.1,.65))
    for x in (8,29):
        groups['chip'].append(box(x,2,-1.6,5,4,1.6))
        for i in range(4):
            for side in (-1,1):
                groups['metal'].append(box(x+(i-1.5)*1.27,2+side*2.55,-.55,.47,1.25,.55))
    groups['chip'].append(box(-8,0,-3,7,7,3))
    for x in (-22,-15,15,21,35):
        groups['ceramic'].append(box(x,-4,-1.2,2.6,1.6,1.2))
        for side in (-1,1):
            groups['metal'].append(box(x+side*1.6,-4,-1.2,.6,1.6,1.2))
    groups['led'].append(box(34,11,-.8,2,1.2,.8))


# V8 layout estimated from the dual holder photos, USB-A facing -X.
# Use the four-pair revision and the polarity marks visible on the photos.
V8 = 'electronics_18650_battery_shield_v8'
V8_BORE = 3
V8_SOURCE = 'https://www.iemrobotics.com/products/2-x-18650-lithium-battery-shield-v8-mobile-power-expansion-board-module-5v-3a-3v-1a-micro-usb-for-arduino-esp32-esp8266'
V8_HOLES = [(x,y) for x in (-47,47.5) for y in (-16.5,16.5)]
V8_PINS = [(name,round(start+11*i+j*2.54,2),y)
           for y,start in [(22.65,-20.5),(-22.65,-24.5)]
           for i in range(4) for j,name in enumerate(('+','-'))]


def dual_board(groups):
    outline = CrossSection.square((90,38),center=True).offset(5,quality=48)
    board_layers(groups,outline,V8_HOLES,V8_BORE,V8_PINS)
    for name,x,y in V8_PINS:
        for z in (-.03,TOP):
            pad = box(x,y,z,1.7,1.7,.03) if name=='+' else cyl(x,y,z,.85,.03)
            groups['metal'].append(pad-cyl(x,y,z-.1,PIN/2,.25))
        label(groups,name,x+(-1.85 if name=='+' else 1.85),y,1.35)

    # Reuse the V3 seat and folded spring geometry, with nickel contacts.
    seat = defaultdict(list)
    cradle(seat)
    for y in (-10.5,10.5):
        for group,solids in seat.items():
            for solid in solids:
                groups[group].append(solid.translate((3.5,y,0)))
        marks = defaultdict(list)
        label(marks,'+',27,y,5.6)
        label(marks,'-',-14,y,5.6)
        groups['ink'].append(Solid.batch_boolean(
            [box(7.5,y,TOP,62,.25,.025),*marks['ink']],OpType.Add))
        groups['metal'].append(box(-32.8,y,TOP,4.6,6,.05))


def front_panel(groups,edge):
    port = defaultdict(list)
    usb_a(port)
    for group,solids in port.items():
        for solid in solids:
            groups[group].append(solid.translate((5,0,0)))
    # Slide switch and opposing side pushbutton beside the USB-A socket.
    groups['metal'].append(box(-39,edge-2,TOP,8,3.8,3.3))
    groups['chip'].append(box(-39,edge-.15,TOP+.6,6,.45,2))
    groups['chip'].append(box(-40.4,edge+1,TOP+.75,2,2,1.6))
    for x in (-41.5,-39,-36.5):
        groups['metal'].append(box(x,edge-4.5,TOP,.7,1.2,.35))
    groups['chip'].append(box(-39,3.15-edge,TOP,6.8,5.4,4.3))
    groups['metal'].append(box(-39,3-edge,TOP+4.3,7,5.6,.25))
    for x in (-42.4,-35.6):
        groups['metal'].append(box(x,3-edge,TOP,.25,5.6,4.35))
    groups['socket'].append(box(-39,-edge-.05,TOP+1,3.7,1,2.1))


def charging_ports(groups,micro_x,type_c_x):
    # Socket mouths face -Y at y = -24.3 before the board-specific transform.
    micro = CrossSection([[(-3.9,-1.45),(3.9,-1.45),(3.9,.45),
                           (2.9,1.45),(-2.9,1.45),(-3.9,.45)]])
    type_c = CrossSection.square((6, .4),center=True).offset(1.5,quality=32)
    for x,z,section,width,count in [(micro_x,-1.45,micro,5.6,5),(type_c_x,-1.7,type_c,6.6,12)]:
        sleeve = (section-section.offset(-.3)).extrude(6.5)
        groups['metal'].append(sleeve.rotate((90,0,0)).translate((x,-17.8,z)))
        groups['chip'].append(box(x,-18.05,z-1,width,.5,2))
        groups['chip'].append(box(x,-20.9,z-.29,width,5.25,.58))
        for i in range(count):
            groups['gold'].append(box(x+(i-(count-1)/2)*.5,-21.5,z-.34,.24,3.1,.05))


def converter(groups):
    # Approximate converter packages and indicator row.
    groups['edge'].append(box(14,2,-3.6,7.5,7.5,3.6))
    for x,y in [(-23,0),(-5,0),(2,6),(34,-3)]:
        groups['chip'].append(box(x,y,-1.35,4.8,4,1.35))
        for i in range(4):
            for side in (-1,1):
                groups['metal'].append(box(x+(i-1.5)*1.2,y+side*2.6,-.55,.5,1.2,.55))
    for i in range(4):
        groups['led'].append(box(-23+i*3.6,-10,-.9,1.6,2,.9))
    for x in (-28,-14,-11,2,5,8,23,26,29):
        groups['ceramic'].append(box(x,-3,-1.2,1.6,2.6,1.2))
        for side in (-1,1):
            groups['metal'].append(box(x,-3+side*1.6,-1.2,1.6,.6,1.2))


# V9 with four pairs per rail. Coordinates follow the top photograph with
# USB-A at -X. The slide switch sits along the +Y (3V) edge.
V9 = 'electronics_18650_battery_shield_v9'
V9_SOURCE = 'https://www.tecneu.com/products/shield-carga-4-baterias-18650-5v-3a-esp32-raspberry'
V9_HOLES = [(x,y) for x in (-47.5,48) for y in (-38.5,38.5)]
V9_BORE = 3
V9_RAILS = [(-44.15,'5V'),(44.15,'3V')]
V9_PAIRS = [-17,0,17,34]
V9_PINS = [(name,round(x+offset,2),y) for y,rail in V9_RAILS for x in V9_PAIRS
           for offset,name in [(-1.27,rail),(1.27,'GND')]]


def quad_board(groups):
    outline = CrossSection.square((88,79),center=True).offset(6,quality=48)
    board_layers(groups,outline,V9_HOLES,V9_BORE,V9_PINS)
    for name,x,y in V9_PINS:
        for z in (-.03,TOP):
            pad = cyl(x,y,z,.81,.03) if name=='GND' else box(x,y,z,1.62,1.62,.03)
            groups['metal'].append(pad-cyl(x,y,z-.1,PIN/2,.25))
    for y,rail in V9_RAILS:
        for x in V9_PAIRS:
            frame = box(x,y,TOP,5,2.38,.025)-box(x,y,TOP-.1,4.76,2.14,.3)
            groups['ink'].append(frame)
            label(groups,'+',x-3.4,y,1.25)
            label(groups,'-',x+3.4,y,1.25)
            label(groups,rail,x,y*.96,.88,90)

    seat = defaultdict(list)
    # This revision covers the backs of the spring pockets at the USB end.
    cradle(seat,covered=True)
    for y in (-31.5,-10.5,10.5,31.5):
        for group,solids in seat.items():
            groups[group].extend(s.translate((3.5,y,0)) for s in solids)
        groups['metal'].extend([box(-33.8,y,TOP,3.4,6.2,.05),box(47.6,y,TOP,4.2,6.2,.05)])
        groups['ink'].append(box(7.5,y-.85,TOP,62,.18,.025))
        label(groups,'18650 BATTERY SHIELD',11,y+1.6,1.8,90)
        label(groups,'+',33,y+1.3,5.5)
        label(groups,'-',-16,y+1.3,5.5)

    for sign in (-1,1):
        for i in range(2):
            y = sign*(9+i*1.6)
            groups['trace'].append(box(-46+i*1.6,y*2.15,TOP,.24,abs(y)*2.3,.018))
        groups['ink'].append(box(-32.45,sign*21,TOP,.16,41.5,.025))
    front_panel(groups,45.5)
    # The V9 charging ports are on the opposite end from the USB-A socket.
    ports = defaultdict(list)
    charging_ports(ports,-19,23)
    for group,solids in ports.items():
        groups[group].extend(s.rotate((0,0,90)).translate((26,0,0)) for s in solids)
    converter(groups)


def save(entries,key,name,groups,colors,holes,diameter,fastener,pins,**metadata):
    text,(cx,cy,cz) = export(name,groups,colors)
    (ROOT/(key+'.obj')).write_text(text,encoding='utf-8')
    entries[key] = dict(
        name=name, facet='power', facetName='Power', **metadata, license='Mesh notes',
        placement=dict(kind='pcb', bottom=round(-cz,5), diameter=diameter, fastener=fastener,
                       holes=[[round(x-cx,5),round(y-cy,5)] for x,y in holes],
                       pinHoleDiameter=PIN, pins=[dict(name=label,x=round(x-cx,5),y=round(y-cy,5))
                                                  for label,x,y in pins]))


def generate():
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    groups = defaultdict(list)
    pcb(groups)
    cradle(groups)
    connectors(groups)
    save(entries,ID,NAME,groups,COLORS,HOLES,BORE,'M2.5 (estimated)',PINS,
         previewRotation=[-12,7,60], spec='105 × 30 × 20 mm · 1 × 18650',
         description='Single-cell V3 shield with empty holder, USB-A output, Micro-USB input, slide switch and three pairs of pads per rail (3V and 5V).',
         credit='Deck2000 · Original layout mesh based on the AZ-Delivery V3 datasheet and reference photo',
         source=SOURCE,
         changes='Estimated PCB outline, corner holes, pads and connector positions. Underside simplified. Check your board before fabrication.')
    dual = defaultdict(list)
    dual_board(dual)
    front_panel(dual,24)
    charging_ports(dual,26,38.5)
    dual['chip'].append(box(29,17,-2.5,7.5,6.5,2.5))
    dual['socket'].append(cyl(29,17,-4,1.65,1.5))
    converter(dual)
    save(entries,V8,'18650 Battery Expansion Shield V8 · Dual',dual,
         dict(COLORS, spring='d9d3c7', gold='dba640'),V8_HOLES,V8_BORE,'unthreaded (estimated)',V8_PINS,
         previewRotation=[-4,2,162], spec='PCB ≈ 100 × 48 mm · 2 × 18650',
         description='Two empty 18650 holders with positive ends opposite USB-A. Four pad pairs per side. Allow clearance below for the charging ports and button.',
         credit='Deck2000 · Original mesh based on two reference photos and the IEM Robotics V8 layout',
         source=V8_SOURCE,
         changes='Estimated dimensions, mounting holes and pad positions. Underside based on a related V8 revision. Verify your board before fabrication.')
    quad = defaultdict(list)
    quad_board(quad)
    entries[ID]['placement']['mountModels'] = ['rat01-mini']
    register_duo(ID, entries[ID]['placement'])
    entries[V8]['placement']['mountModels'] = ['rat01','rat01-pack','rat01-sprint']
    deck9_layout.register(V8, entries[V8]['placement'])
    save(entries,V9,'18650 Battery Expansion Shield V9 · Quad',quad,
         dict(COLORS, spring='d9d3c7', gold='dba640', holder='393a40', trace='25272e'),
         V9_HOLES,V9_BORE,'unthreaded (estimated)',V9_PINS,
         previewRotation=[-13,8,65], spec='PCB ≈ 100 × 91 mm · 4 × 18650',
         description='Four empty holders with positive ends opposite USB-A. Four 5V pad pairs and four 3V pairs. Allow clearance for the underside charging ports.',
         credit='Deck2000 · Original mesh based on the supplied photographs and V9 layout references',
         source=V9_SOURCE,
         changes='Estimated board, hole and pad dimensions. Underside simplified from a related V9 revision. Verify fit before fabrication.')
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
