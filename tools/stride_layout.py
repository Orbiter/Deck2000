"""Common datums for the two reusable SG90 links, in centered mesh coordinates."""
LINK = 'mount_sg90_link_022_080_03'
LEVER = 'mount_sg90_lever_012_066_08'
MODEL = 'robot-stride'


def register(key, placement):
    if key == 'motor_sg90':
        extra = [dict(mount=LINK, label='Articulated link', mountSeat=[0,20,1.5])]
    else:
        extra = [dict(mount=LINK, label='Articulated link', mountSeat=[0,-20,-1.5],
                      mountRotation=[0,0,0], mountSite='input', mountLabel='Input horn', slotAxis=1),
                 dict(mount=LEVER, label='Output lever', mountSeat=[0,-13,-4],
                      slotAxis=1)]
    placement['mounts'] = [m for m in placement['mounts'] if m['mount'] not in (LINK, LEVER)] + extra
    if MODEL not in placement['mountModels']:
        placement['mountModels'].append(MODEL)
