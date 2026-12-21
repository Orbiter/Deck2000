"""Mounting datums in the bounding-box coordinates used by the offline editor."""
DECK = 'chick_carrier_116_102_73'
HEAD = 'chick_helmet_114_086_88'
JAW = 'chick_jaw_027_057_07'
CAM = 'chick_cam_025_004_30'
YOKE = 'chick_yoke_052_048_31'
BREAST = 'chick_breast_100_098_48'
CRADLE = 'chick_cradle_069_032_29'


def register(key, placement):
    def on(part, name, seat, rotation):
        label = 'PIP · '+name
        return dict(mount=part, label=label, mountSeat=seat, mountRotation=rotation,
                    mountSite=key, mountLabel=label)

    if key == 'motor_sg90':
        extra = [on(DECK,'Neck',[0,13.8,22.5],[0,0,0]),
                 on(HEAD,'Beak servo',[-8.5,-22,-23],[-90,0,-90]),
                 on(YOKE,'Pitch servo',[7.5,-.2,5.5],[0,90,0])]
    elif key == 'motor_n20':
        extra = [on(DECK,'Lift motor',[0,0,-28.5],[-90,0,0])]
        placement['relatedParts']['chick_cam_023_004_28'] = 'PIP · Linear cam'
        placement['relatedParts'][CAM] = 'PIP · Variable-pitch cam'
    elif key == 'electronics_esp32_2432s028r':
        # The editor uses the rear PCB pad as the datum, even when the
        # printed standoffs touch the front pads.
        extra = [on(HEAD,'Visor',[-1.9,-33.47,12],[90,0,0])]
    elif key == 'moving-parts_sg90_double_horn':
        extra = [on(YOKE,'Neck horn',[0,7,-15.5],[0,0,0]),
                 dict(on(HEAD,'Pitch horn',[22.5,20,-36],[90,0,90]),slotAxis=1),
                 dict(on(JAW,'Beak horn',[6.5,12.5,.3],[-90,0,-90]),slotAxis=1)]
    elif key == 'aluminium-struts_10x10_bearing':
        extra = [on(YOKE,'Pitch bearing',[-19.5,5,5.5],[0,90,0])]
    elif key == 'electronics_tattu_450_2s':
        placement.update(kind='pack',seat=[0,0,-6.5])
        extra = [on(CRADLE,'High battery bed',[0,0,-11.5],[0,0,0]),
                 on('chick_cradle_069_032_43','Low battery bed',[0,0,-18.5],[0,0,0])]
    elif key == 'electronics_mpu6050_gy521':
        placement['seat'] = [0,0,-1.65]
        extra = [on(DECK,'IMU',[0,-28,26.5],[0,0,90])]
    elif key == 'electronics_vl53l0x':
        extra = [on(BREAST,'Distance sensor',[0,-42.92,9],[90,0,0])]
    elif key == 'electronics_raspberry_pi_pico2':
        placement['seat'] = [0,0,-1.91]
        extra = [on(BREAST,'Controller',[-.65,-27,-10],[0,0,0])]
    elif key == 'electronics_drv8833':
        extra = [on(BREAST,'Motor driver',[-17,22,-9],[0,0,0])]
    elif key == 'electronics_d24v50f5':
        extra = [on(BREAST,'5 V buck',[17,21.5,-9],[0,0,0])]
    else:
        return
    if 'mount' in placement and 'mounts' not in placement:
        placement['mounts'] = [dict(mount=placement['mount'],mountSeat=placement['mountSeat'])]
    other = [m for m in placement.get('mounts',[]) if not m['mount'].startswith('chick_')]
    placement['mounts'] = other+extra
    models = placement.setdefault('mountModels',[placement['mountModel']] if 'mountModel' in placement else [])
    if 'chick' not in models:
        models.append('chick')
