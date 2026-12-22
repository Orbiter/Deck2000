"""Original layout meshes for PIP's two-cell pack and fixed-output regulator."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded
from chick_layout import register

PACK = 'electronics_tattu_450_2s'
BUCK = 'electronics_d24v50f5'
BORES = [(-6.75,-8),(6.75,8)]
CONTACTS = ['EN','VIN','GND','GND','VOUT']
PCB = 1.57
COLORS = dict(board='208457', edge='cfbd85', mask='349365', trace='126844', via='0a4637',
              gold='eabc62', tin='bec8cb', can='dce0df', ceramic='cf9b6c', ink='f8f6e8',
              black='1c2028', chip='333439', ferrite='505158', blue='146cba', copper='c47946')


def mark(g, text, x, y, z, height, color='ink', angle=-90):
    letters = defaultdict(list)
    legend(letters,text,0,0,0,height,color)
    for letter in letters[color]:
        g[color].append(letter.rotate((0,0,angle)).translate((x,y,z)))


def passive(g, x, y, length, width, vertical=False, code=None):
    """Ceramic capacitor or printed resistor with solder fillets and end caps."""
    def block(offset,z,w,h):
        if vertical:
            return box(x,y+offset,z,width,w,h)
        return box(x+offset,y,z,w,width,h)
    h = .42 if code else width*.84
    g['black' if code else 'ceramic'].append(block(0,.1,length*.6,h))
    for sign in (-1,1):
        g['tin'].extend([block(sign*length*.4,.07,length*.2,h+.06),
                         block(sign*length*.46,0,length*.34,.17)])
    if code:
        mark(g,code,x,y,h+.1,.32,'ink',0 if vertical else -90)


def electrolytic(g, x, y, output):
    # Positive terminal at the bevelled end of the molded base.
    direction = -1 if output else 1
    base = CrossSection([(-3.3,3.3),(-3.3,-1.95),(-1.95,-3.3),
                         (1.95,-3.3),(3.3,-1.95),(3.3,3.3)]).offset(.04,quality=8)
    g['black'].append(base.extrude(.51).rotate((0,0,180 if output else 0)).translate((x,y,.06)))
    for sign in (-1,1):
        g['gold'].append(box(x,y+sign*3.58,0,1.77,1.12,.06))
        g['tin'].append(box(x,y+sign*3.5,.06,1.54,1.08,.23))
        g['tin'].append(box(x,y+sign*3.53,.29,.69,.65,.14))
    # Rolled aluminum case, crimp above the foot and recessed printed lid.
    profile = [(0,.57),(3.08,.57),(3.26,.75),(3.26,1.03),(3.09,1.20),
               (3.09,1.43),(3.26,1.6),(3.26,5.83),(3.22,5.96),(3.08,6.08),
               (2.96,6.08),(2.90,6.01),(0,6.01)]
    g['tin'].append(CrossSection(profile).revolve(quality=56).translate((x,y,0)))
    g['can'].append(cyl(x,y,6.01,2.9,.085))
    color = 'blue' if output else 'black'
    band = cyl(x,y,6.095,2.9,.035) ^ box(x,y+direction*2.52,6,6,2.16,.2)
    g[color].append(band)
    for i,code in enumerate(('F4AN','330','6.3V') if output else ('47','HFT','3SN')):
        dx = direction*(1.15-i*1.1)
        if code=='6.3V':
            # Give the decimal its own space between the 6 and 3.
            mark(g,'6',x+dx,y-.78,6.095,.82,color,0)
            g[color].append(cyl(x+dx+.32,y-.22,6.095,.116,.025))
            mark(g,'3V',x+dx,y+.74,6.095,.82,color,0)
        else:
            mark(g,code,x+dx,y-direction*.42,6.095,.82,color,0 if output else 180)


def regulator_top(g):
    # Pololu reg15d, component side. Coordinates are relative to the PCB centre.
    for x,y,vertical in [(.35,5.06,True),(3.77,2.59,False),(.07,-1.59,True),(-1.18,-6.08,False)]:
        passive(g,x,y,3.2,1.54,vertical)
    passive(g,2.3,5.24,2,1.17,True)
    electrolytic(g,-4.71,-1.36,False)
    electrolytic(g,4.81,-3.16,True)
    # Shielded inductor with stepped ends, winding tails and two terminations.
    x,y = -4.05,6.11
    for side in (-1,1):
        g['tin'].append(box(x+side*2.33,y,0,1.66,5.77,.27))
        g['copper'].append(cyl(x+side*2.25,y+2.56,.27,.25,1.08))
    outline = CrossSection([(-2.8,-2.36),(-1.61,-2.36),(-1.38,-2.88),(1.38,-2.88),
                            (1.61,-2.36),(2.8,-2.36),(2.8,2.36),(1.61,2.36),
                            (1.38,2.88),(-1.38,2.88),(-1.61,2.36),(-2.8,2.36)])
    g['chip'].append(outline.offset(.19,quality=8).extrude(4.09).translate((x,y,.27)))
    g['ferrite'].append(outline.offset(.10,quality=8).extrude(.11).translate((x,y,4.36)))
    mark(g,'1R8',x,y,4.47,1.26,'black',90)
    mark(g,'POLOLU',3.13,7.37,0,.63)
    mark(g,'REG15D',6.63,3.06,0,.55,angle=0)
    mark(g,'0J8511',7.72,3.06,0,.55,angle=0)
    for name,x,y in [('EN',-4.39,-6.46),('VIN',-.64,-7.41),('GND',2.76,-7.41),('OUT',7,-7.41)]:
        mark(g,name,x,y,0,.72)
    g['ink'].append(box(0,0,0,.11,.86,.025).rotate((0,0,32)).translate((-4.08,-7.36,0)))


def regulator_bottom(g):
    # Viewed from the back with the connector still along the lower edge.
    for x,y,angle,code in [(4.73,6.42,0,None),(3.92,-1.97,0,None),
                            (1.55,-5.75,90,'1340'),(-.55,1.19,0,'2101')]:
        size = 3.04 if code=='2101' else 3.28
        g['chip'].append(rounded(x,y,.10,size,size,1.00,.095))
        g['tin'].append(cyl(x-1.11,y-1.11,1.10,.115,.03))
        if code:
            mark(g,code,x,y,1.10,.49,'tin',90)
        for turn in ([0,90] if code=='2101' else [angle]):
            for side in (-1,1):
                for i in range(4):
                    lead = box((i-1.5)*.57,side*size/2,0,.3,.76,.26)
                    g['tin'].append(lead.rotate((0,0,turn)).translate((x,y,0)))
    for x,y,code in [(-3.38,2.81,'AD'),(-1.19,-4.67,'N0')]:
        g['tin'].append(box(x,y,0,.89,2.76,.18))
        g['black'].append(box(x,y,.18,1.13,1.62,.65))
        mark(g,code,x,y,.83,.44,'tin',0)
    for x,y in [(-7.65,3.67),(-6.3,-.67),(6.59,-2.16),(7.87,-2.16)]:
        passive(g,x,y,1.68,.82,True)
    for x,y in [(-1.41,5.68),(6.93,.62),(-6.37,-4.12),(-6.37,-5.50),(-6.37,-6.87),
                (-3.27,-3.86),(-3.52,-5.26)]:
        passive(g,x,y,1.68,.82)
    for x,y,vertical,code in [(2.11,6.45,True,'472'),(-6.9,1.5,False,'45B'),
                              (-7.68,-.68,True,'21C'),(5.2,1.86,False,'01B'),
                              (4.26,-5.51,True,'01D'),(-3.51,-6.74,False,'01D')]:
        passive(g,x,y,1.68,.82,vertical,code)
    for path in [[(-.35,3.03),(-.35,3.64),(.33,4.32),(2.02,4.32),(3.24,3.1),(3.24,-.24)],
                 [(-1.57,3.05),(-1.57,6.22),(3.52,6.22)],
                 [(-1.41,.03),(-1.41,-2.01),(-2.94,-3.54),(-2.94,-6.52)],
                 [(-6.91,1.45),(-6.91,.26),(-5.3,-1.35),(-5.3,-3.02),(-6.37,-4.09)],
                 [(4.25,-5.9),(4.25,-7.94),(3.28,-8.22)],
                 [(-.42,7.77),(1.3,7.77),(1.85,8.32),(3.75,8.32)]]:
        for (x,y),(u,v) in zip(path,path[1:]):
            g['trace'].append(Solid.batch_hull([cyl(x,y,0,.12,.018),cyl(u,v,0,.12,.018)]))


def regulator():
    parts = defaultdict(list)
    pcb = box(0,0,0,17.8,20.3,PCB)
    pins = []
    def plated(x,y,r,outer,square=False):
        nonlocal pcb
        bore = cyl(x,y,-1,r,4)
        pcb -= cyl(x,y,-1,r+.04,4)
        parts['gold'].append(cyl(x,y,0,r+.04,PCB)-bore)
        for z in (-.032,PCB):
            pad = box(x,y,z,2*outer,2*outer,.032) if square else cyl(x,y,z,outer,.032)
            parts['gold'].append(pad-bore)
    for x,y in BORES:
        plated(x,y,1.09,1.61)
    for i,name in enumerate(CONTACTS):
        x,y = round(6.99-(4-i)*2.54,2),-8.88
        pins.append(dict(name=name,x=x,y=y))
        plated(x,y,.51,.89,name=='GND')
    for x,y in [(-1.34,-2.91),(1.57,-6.64)]:
        plated(x,y,.26,.45)
    rim = box(0,0,.12,17.8,20.3,PCB-.24)-box(0,0,0,17.75,20.25,PCB)
    parts['edge'].append(rim)
    parts['board'].append(pcb-rim)
    for back,build in [(False,regulator_top),(True,regulator_bottom)]:
        g = defaultdict(list)
        build(g)
        for x,y in [(3.68,8.67),(-7.43,-4.99)]:
            g['gold'].append(cyl(-x if back else x,y,0,.51,.035))
        for x,y in [*[(-7.95,9.13-i*1.16) for i in range(6)],(-.38,7.82),(.67,7.82),
                    (2.34,8.95),(7.61,5.34),(-1.04,2.78),(-2.61,2.39),(-6.39,2.76),
                    (1.99,.58),(2.6,-.33),(-6.26,-5.18),(-1.76,-4.52),(1.22,-1.81)]:
            x = -x if back else x
            g['mask'].append(cyl(x,y,0,.31,.017))
            g['via'].append(cyl(x,y,.017,.14,.012))
        for color,solids in g.items():
            parts[color].extend(s.rotate((0,180,0)) if back else s.translate((0,0,PCB)) for s in solids)
    text,center = export('Pololu 5 V, 5 A Step-Down Voltage Regulator D24V50F5',parts,COLORS)
    (ROOT/(BUCK+'.obj')).write_text(text)
    return dict(name='Pololu D24V50F5 · 5 V buck',facet='power',facetName='Power',
                spec='17.8 × 20.3 × 8.8 mm · 5 V fixed',
                description='Pololu 5 V, 5 A Step-Down Voltage Regulator D24V50F5. Input 6–38 V subject to dropout. Up to 5 A typical with adequate cooling. Leave EN open for normal operation.',
                credit='Deck2000 · Original geometry based on Pololu’s dimensions and board photos',
                source='https://www.pololu.com/product/2851',license='Mesh notes',licenseId='pip_power',
                changes='Component positions, markings and traces are illustrative. Check solder and thermal clearance on the actual board.',
                placement=dict(kind='pcb',bottom=-center[2],seat=[0,0,-center[2]],holes=BORES,
                               fastener='M2',diameter=2.18,pins=pins,pinHoleDiameter=1.02,pitch=2.54))


def pack():
    # The pigtails are flexible. Mark the exit instead of fixing a route.
    body = CrossSection.square((41,20),center=True).offset(2,quality=24).extrude(12.6)
    parts = {'wrap':[body], 'label':[box(0,0,12.6,35,20,.2)],
             'stripe':[box(-11,0,12.8,5,20,.2),box(-5,0,12.8,2,20,.2)],
             'red':[box(17,5,12.8,1,7,.2)], 'dark':[box(17,-5,12.8,1,7,.2)]}
    text,_ = export('Tattu 2S 450 mAh JST-SYP',parts,
                    dict(wrap='252f3c',label='e0e9ec',stripe='fd8422',red='eb2836',dark='222838'))
    (ROOT/(PACK+'.obj')).write_text(text)
    return dict(name='Tattu 450 mAh · 2S LiPo',facet='power',facetName='Power',
                spec='7.4 V nominal · 8.4 V full · JST-SYP · 45 × 24 × 13 mm nominal',
                description='Two-cell pack with a separate balance lead. Use a protected, fused power path and a regulator. Remove for balance charging. Never power logic directly.',
                credit='Deck2000 · Original envelope based on the Tattu 75C short JST-SYP version',
                source='https://genstattu.com/tattu-450mah-7-4v-75c-2s1p-lipo-battery-pack-with-jst-syp-plug.html',
                license='Mesh notes',licenseId='pip_power',
                changes='No leads, plug or protection circuitry drawn. Dimensions vary. Measure the actual pack and leave clearance for its leads.',
                placement=dict(kind='manual'))


if __name__ == '__main__':
    path = ROOT/'library.json'
    entries = json.loads(path.read_text())
    for key,entry in ((PACK,pack()),(BUCK,regulator())):
        register(key,entry['placement'])
        entries[key] = entry
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n')
