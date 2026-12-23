"""Centered mount coordinates shared by DUO and the component generators."""
MODEL = 'robot-duo'
HIP = 'mount_sg90_fourbar_067_054_033'
KNEE = 'mount_sg90_fourbar_044_044_018'
ANKLE = 'mount_sg90_fork_020_034_042'
FOOT = 'mount_sg90_sole_044_064_028'
ARM = 'mount_sg90_crank_010_077_03'
ROD = 'connector_link_010_062_03'
DECK = 'mount_mb102_v3_100_094_021'
BREADBOARD = 'electronics_mb102_breadboard'
SHIELD = 'electronics_18650_battery_shield_v3'
SENSOR = 'electronics_vl53l0x'
SHIELD_HOLES = [(x,29+dy) for x in (-46.25,46.25) for dy in (-12.7,12.7)]
PICO = 'electronics_raspberry_pi_pico2'
IMU = 'electronics_mpu6050_gy521_compact'


# Breadboard rows run left to right. The Pico pivot includes its USB overhang.
PICO_X, IMU_X = -5*2.54-.65, 10*2.54
IMU_Y = round(1.5*2.54-6.72,2)
HEADER = 2.54
IMU_PAD = .029  # Bottom copper relative to the existing two-hole seat.


def register(key,p):
    def board(part,label,seat,rot):
        return dict(mount=part,label=label,mountSeat=seat,mountRotation=rot,
                    mountLabel=label,mountSite=key)

    if key == 'motor_sg90':
        extra = [dict(board(HIP,'Dual four-bar · '+side,[18.5*s,-6.8*s,-6.5],[0,-90,90+90*s]),
                      mountSite=key+'-'+side) for side,s in [('left',-1),('right',1)]]
        extra += [dict(mount=KNEE,label='Two-stage four-bar drive',mountSeat=[-12,2,-6]),
                 board(ANKLE,'Roll fork',[0,-2.5,-5.8],[-90,0,0])]
    elif key == 'moving-parts_sg90_double_horn':
        extra = [dict(mount=ARM,label='52 mm crank',mountSeat=[0,-18.5,-1.5],slotAxis=1),
                 board(FOOT,'Roll sole',[0,12.5,7],[-90,0,0])]
    elif key in (PICO, IMU):
        # Plug into the MB-102 itself, even when it is off the robot.
        x,y,label = ((PICO_X,0,'MB-102 · C/H 1–20') if key == PICO else
                     (IMU_X,IMU_Y,'MB-102 · F22–29'))
        extra = [dict(board(BREADBOARD,label,[y,round(-x,4),4.5+HEADER+(IMU_PAD if key == IMU else 0)],[0,0,-90]),holes=[])]
    elif key == SHIELD:
        p['seat'] = [4,0,p['bottom']]
        extra = [board(DECK,'V3 on 5 mm bosses',[0,29,10.5],[0,0,0])]
    elif key == BREADBOARD:
        p.update(kind='pcb',bottom=-4.5,seat=[0,0,-4.5],holes=[])
        extra = [board(DECK,'MB-102 adhesive bed',[0,-15,5.5],[0,0,90])]
    elif key == SENSOR:
        extra = [board(DECK,'Forward sensor',[0,-47,5.5],[90,0,0])]
    else:
        return
    p['mounts'] = [m for m in p.get('mounts',[]) if m['mount'] not in {e['mount'] for e in extra}] + extra
    if MODEL not in p.setdefault('mountModels',[]):
        p['mountModels'].append(MODEL)
