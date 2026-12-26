"""Generate an independent desktop trace of duo.run(1, .25) at rest."""
import json
from pathlib import Path
from runpy import run_path
from struct import pack
import sys
from types import SimpleNamespace
from unittest.mock import patch

now = 0
trace = []
commands = [0] * 6


def sleep(ms):
    global now
    now += ms


class Bus:
    def __init__(self, port, **kwargs):
        assert (port, kwargs["sda"], kwargs["scl"]) == (0, 4, 5)

    def readfrom_mem(self, address, reg, size):
        assert address == 0x68
        if reg == 0x75:
            return bytes([0x68])
        assert (reg, size) == (0x3B, 14)
        return pack(">7h", 0, 0, 16384, 0, 0, 0, 0)

    def writeto_mem(self, address, reg, data):
        assert address == 0x68 and reg in (0x6B, 0x1A, 0x1B, 0x1C)


class PWM:
    def __init__(self, pin, freq, duty_ns):
        assert freq == 50 and duty_ns == 0
        self.pin = pin

    def duty_ns(self, ns):
        commands[self.pin - 6] = ns // 1000
        if self.pin == 11:
            trace.append([now, *commands])

    def deinit(self):
        commands[self.pin - 6] = 0


if __name__ == "__main__":
    source = Path(__file__).resolve().parents[2] / "docs/models/robot-duo/duo.py"
    run = run_path(str(source))["run"]
    machine = SimpleNamespace(Pin=int, PWM=PWM, I2C=Bus)
    clock = SimpleNamespace(ticks_ms=lambda: now, ticks_diff=lambda a, b: a - b, sleep_ms=sleep)
    with patch.dict(sys.modules, machine=machine, time=clock):
        run(1, .25)
    assert commands == [0] * 6
    print("[\n" + ",\n".join("  " + json.dumps(row) for row in trace + [[now, *commands]]) + "\n]")
