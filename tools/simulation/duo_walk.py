# Virtual DUO only. Continuous runs set this to 1 with sliding support
# or 2 when free-standing. Timed runs keep the original bench motion.
from machine import duo_trim


WALK_MODE = 0
CELL_LOAD = 0
HIGH_STEP = 0


def walk_period():
    # Keep a user-specified period. The short cycles are tuned for the
    # extra mass high on the deck, with different timing on the guide.
    if PERIOD != 3200:
        return PERIOD
    if HIGH_STEP:
        return 1500 if WALK_MODE == 1 else (3800 if CELL_LOAD else 4200)
    if not CELL_LOAD:
        return PERIOD
    return 1360 if WALK_MODE == 1 else 1600


def support_roll(stance, side, u, scale):
    # Roll onto the planted foot before lifting the other one.
    if HIGH_STEP and WALK_MODE == 2 and side == stance and scale:
        return stance*4*sin(pi*u)**2
    return 0


def high_step(stance, u, scale):
    # Leave a double-support interval for lateral weight transfer.
    weight = min(1, 4*scale)
    if WALK_MODE == 1:
        reach, height = (24, 18) if CELL_LOAD else (22, 16)
        goal = 0
        v = u
        swing = min(.5, 1.18*u, 1.18*(1-u))
    else:
        reach, height = (16, 17) if CELL_LOAD else (15, 16)
        if not CELL_LOAD and scale:
            weight = 1
        goal = stance*weight*6*sin(pi*u)
        v = min(1, max(0, (u-.225)/.55))
        swing = max(0, min(.5, 2.1*(u-.26), 2.1*(1-u-.26)))
    stride = stance*sqrt(scale)*reach*(2*v*v*(3-2*v)-1)
    return goal, stride, weight*height*sin(pi*swing)**2


def walk(stance, u, v, scale):
    if HIGH_STEP:
        return high_step(stance, u, scale)
    # Spread the faster sweep over the whole half-cycle, easing into
    # each foot exchange while the lift is lowest.
    transfer = sin(pi*min(.5, 2*u, 2-2*u))
    if CELL_LOAD:
        v = u
    sweep = 2*v*v*(3-2*v)-1
    # Small steps still need clearance against gravity and gearbox play.
    # Ramp lift and lateral lean from zero, then vary the reach with scale.
    weight = min(1, 4*scale)
    # Fore/aft reach and lift in mm, target lean in degrees.
    if CELL_LOAD:
        if WALK_MODE == 1:
            reach, height, lean = 29.25, 6.8, 0
        else:
            reach, height, lean = 17, 4.5, 2
    elif WALK_MODE == 1:
        reach, height, lean = 20, 7, 0
    else:
        # Without the guide, keep both soles close to the floor.
        reach, height, lean = 12, 4, 2.5
    goal = stance*weight*lean*transfer
    stride = stance*sqrt(scale)*reach*sweep
    lift = weight*height*transfer**2
    return goal, stride, lift
