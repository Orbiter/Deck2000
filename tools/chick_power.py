"""Original layout meshes for PIP's two-cell pack and fixed-output regulator."""
from collections import defaultdict
import json

from manifold3d import CrossSection
from pcb import ROOT, box, cyl, export
from chick_layout import register

PACK = 'electronics_tattu_450_2s'
BUCK = 'electronics_d24v50f5'
BORES = [(-6.75,-8),(6.75,8)]
CONTACTS = ['EN','VIN','GND','GND','VOUT']


def regulator():
    # Component side up. Output pad is nearest the right edge.
    parts = defaultdict(list)
    pcb = box(0,0,0,17.8,20.3,1.57)
    for x,y in BORES:
        pcb -= cyl(x,y,-1,1.09,4)
        parts['gold'].append(cyl(x,y,1.57,1.62,.03)-cyl(x,y,1.5,1.09,.2))
    pins = []
    for i,name in enumerate(CONTACTS):
        x,y = round(6.99-(4-i)*2.54,2),-8.88
        pins.append(dict(name=name,x=x,y=y))
        pcb -= cyl(x,y,-1,.51,4)
        parts['gold'].append(cyl(x,y,1.57,.96,.03)-cyl(x,y,1.5,.51,.2))
    parts['green'].append(pcb)
    parts['chip'] += [box(-4,6,1.57,7.2,6.6,4.5),box(1.5,-1,-1.13,4,4,1.13)]
    for x,y in ((-4.1,-1.8),(4.5,-3.3)):
        parts['silver'].append(cyl(x,y,1.57,3.55,6.1))
        parts['blue'].append(cyl(x,y,7.67,2,.03))
    for y in (1,4,7):
        parts['sand'].append(box(3.1,y,1.57,3.2,1.8,1.3))
    text,center = export('Pololu D24V50F5 5 V buck',parts,
                         dict(green='127052',chip='252e3d',silver='b0bfce',blue='409acc',sand='e2bd98',gold='e8b44a'))
    (ROOT/(BUCK+'.obj')).write_text(text)
    return dict(name='Pololu D24V50F5 · 5 V buck',facet='power',facetName='Power',
                spec='17.8 × 20.3 × 8.8 mm · 5 V fixed',
                description='Synchronous step-down regulator. Input 6–38 V subject to dropout. Up to 5 A typical with adequate cooling. Leave EN open for normal operation.',
                credit='Deck2000 · Original geometry from the Pololu dimensional drawing',
                source='https://www.pololu.com/product/2851',license='Mesh notes',licenseId='pip_power',
                changes='Capacitors and chip packages are envelopes. Check the header, solder and thermal clearance.',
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
