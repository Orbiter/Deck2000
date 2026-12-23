"""DUO bench controller for Pico 2 MicroPython. Importing never starts motion."""
from math import acos, atan2, cos, degrees, pi, radians, sin, sqrt, tan
from struct import unpack

# Left hip, knee, ankle, then right hip, knee, ankle. Calibrate each unloaded.
PINS = (6, 7, 8, 9, 10, 11)
CENTERS = (1500, 1500, 1500, 1500, 1500, 1500)
# Signed microseconds/degree for clockwise-positive servos viewed at the spline.
GAINS = (10, 10, -10, -10, -10, -10)
REST = acos(46/52)
PERIOD = 3200
ADDRESS = 0x68


def limit(value, bound):
    return max(-bound, min(bound, value))


def targets(phase, scale, correction=0):
    # Same dimensions and transfer timing as motion.js. The lower drive
    # sits on a parallel carrier, so it takes an absolute shin angle.
    t = (phase % 1)*2
    stance = 1 if t < 1 else -1
    u = t % 1
    v = max(0, min(1, 2*u-.5))
    goal = stance*scale*7.5*sin(pi*min(.5, 2*u, 2-2*u))
    roll = radians(goal + limit(correction, 2))
    stride = stance*scale*5*(2*v*v*(3-2*v)-1)
    lift = scale*6*sin(pi*v)**2
    angles = []
    for side in (-1, 1):
        down = 92-side*23.5*tan(roll)-(0 if side == stance else lift/cos(roll))
        y = side*stride
        direction = atan2(y, down)
        bend = acos(sqrt(y*y+down*down)/104)
        angles.extend((degrees(direction-bend+REST), degrees(direction+bend-REST), -degrees(roll)))
    return goal, angles


def sample(bus):
    ax, ay, az, _, gx, gy, gz = unpack('>7h', bus.readfrom_mem(ADDRESS, 0x3b, 14))
    if not 8192**2 < ax*ax+ay*ay+az*az < 24576**2 or az <= 0:
        raise ValueError('Invalid gravity vector')
    # Header in F22–F29. Marked X points forward (−Y), Y points right (+X).
    return degrees(atan2(-ay, az)), degrees(atan2(-ax, az)), -gx/131


def calibrate(bus, sleep_ms):
    if bus.readfrom_mem(ADDRESS, 0x75, 1) != b'\x68':
        raise ValueError('Expected MPU-6050 at 0x68')
    for reg, value in ((0x6b, 1), (0x1a, 3), (0x1b, 0), (0x1c, 0)):
        bus.writeto_mem(ADDRESS, reg, bytes([value]))
    sleep_ms(150)
    total = 0
    for _ in range(100):
        roll, pitch, rate = sample(bus)
        if max(abs(roll), abs(pitch), abs(rate)) > 4:
            raise ValueError('Support the hips level and stationary')
        total += rate
        sleep_ms(10)
    return total/100


def feedback(bus, roll, bias, dt, goal, goal_rate):
    if not 0 < dt <= .06:
        raise ValueError('Control deadline missed')
    measured, pitch, rate = sample(bus)
    rate -= bias
    # Combine short-term gyro integration and slow gravity correction.
    alpha = .35/(.35+dt)
    roll = alpha*(roll+rate*dt)+(1-alpha)*measured
    if max(abs(measured), abs(pitch), abs(roll)) > 18 or abs(rate) > 110:
        raise ValueError('Tilt or rate limit')
    return roll, limit(.32*(goal-roll)+.025*(goal_rate-rate), 2)


def command(channels, angles):
    pulses = [round(c+a*g) for c,a,g in zip(CENTERS, angles, GAINS)]
    if min(pulses) < 1250 or max(pulses) > 1750:
        raise ValueError('Servo calibration out of range')
    for channel, pulse in zip(channels, pulses):
        channel.duty_ns(pulse*1000)


def run(cycles=1, scale=.25):
    """Run a bounded test while supported. Use scale=0 for neutral only."""
    from machine import PWM, Pin, I2C
    from time import ticks_ms, ticks_diff, sleep_ms
    if cycles not in (1, 2, 3, 4) or not 0 <= scale <= 1:
        raise ValueError('Use 1 to 4 cycles and scale from 0 to 1')
    bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000, timeout=10000)
    bias = calibrate(bus, sleep_ms)
    outputs = []
    try:
        for pin in PINS:
            outputs.append(PWM(Pin(pin), freq=50, duty_ns=0))
        command(outputs, [0]*6)
        sleep_ms(400)
        start = ticks_ms()
        last = start
        previous = roll = 0
        duration = PERIOD*cycles
        while True:
            sleep_ms(17)
            now = ticks_ms()
            elapsed = ticks_diff(now, start)
            dt = ticks_diff(now, last)/1000
            if elapsed >= duration:
                break
            phase = elapsed/PERIOD
            amplitude = scale*min(1, elapsed/800, (duration-elapsed)/800)
            goal, _ = targets(phase, amplitude)
            roll, trim = feedback(bus, roll, bias, dt, goal, (goal-previous)/dt)
            _, angles = targets(phase, amplitude, trim if scale else 0)
            command(outputs, angles)
            previous, last = goal, now
        command(outputs, [0]*6)
        sleep_ms(400)
    finally:
        # PWM off releases holding torque. Always use a support and a supply switch.
        for channel in outputs:
            channel.deinit()
