"""Centered mount coordinates shared by DUO and the component generators."""
MODEL = 'robot-duo'
HIP = 'mount_sg90_fourbar_020_044_018'
KNEE = 'mount_sg90_fourbar_044_044_018'
ANKLE = 'mount_sg90_fork_020_034_042'
FOOT = 'mount_sg90_sole_044_064_028'
ARM = 'mount_sg90_crank_010_077_03'
ROD = 'connector_link_010_062_03'
TRAY = 'mount_pico2_gy521_044_054_05'
PICO = 'electronics_raspberry_pi_pico2'
IMU = 'electronics_mpu6050_gy521_compact'


def register(key,p):
    def board(part,label,seat,rot):
        return dict(mount=part,label=label,mountSeat=seat,mountRotation=rot,
                    mountLabel=label,mountSite=key)

    if key == 'motor_sg90':
        extra = [dict(mount=HIP,label='Four-bar drive',mountSeat=[0,2,-6]),
                 dict(mount=KNEE,label='Two-stage four-bar drive',mountSeat=[-12,2,-6]),
                 board(ANKLE,'Roll fork',[0,-2.5,-5.8],[-90,0,0])]
    elif key == 'moving-parts_sg90_double_horn':
        extra = [dict(mount=ARM,label='52 mm crank',mountSeat=[0,-18.5,-1.5],slotAxis=1),
                 board(FOOT,'Roll sole',[0,12.5,7],[-90,0,0])]
    elif key == PICO:
        extra = [board(TRAY,'Dual board bridge',[-10,-.65,2.5],[0,0,90])]
    elif key == IMU:
        extra = [board(TRAY,'Dual board bridge',[11,0,2.5],[0,0,90])]
    else:
        return
    p['mounts'] = [m for m in p.get('mounts',[]) if m['mount'] not in {e['mount'] for e in extra}] + extra
    if MODEL not in p.setdefault('mountModels',[]):
        p['mountModels'].append(MODEL)
