"""Install the DUO worker's virtual peripherals before importing duo.py."""
import sys
import time as native_time
import _deck


class VirtualTime:
    ticks_ms = native_time.ticks_ms
    ticks_diff = native_time.ticks_diff

    def sleep_ms(ms):
        # The port suspends the interpreter through Asyncify here.
        native_time.sleep_ms(_deck.delay(ms))


class VirtualMachine:
    def duo_trim(degrees):
        _deck.trim(degrees)

    class Pin:
        def __init__(self, number):
            self.number = number

    class PWM:
        def __init__(self, pin, freq, duty_ns):
            self.pin = pin.number
            _deck.attach(self.pin, freq, duty_ns)

        def duty_ns(self, ns):
            _deck.pulse(self.pin, ns)

        def deinit(self):
            _deck.release(self.pin)

    class I2C:
        def __init__(self, port, sda, scl, freq=100000, timeout=10000):
            _deck.begin(port, sda.number, scl.number, freq, timeout)

        def readfrom(self, address, size):
            return self.readfrom_mem(address, -1, size)

        def writeto(self, address, data):
            self.writeto_mem(address, -1, data)
            return len(data)

        def readfrom_mem(self, address, reg, size):
            data = _deck.read(address, reg, size)
            if data is None:
                if address == 0x68:
                    raise OSError('No reply from IMU at 0x68')
                raise OSError('No reply from I2C device at ' + hex(address))
            return bytes.fromhex(data)

        def writeto_mem(self, address, reg, data):
            if len(data) != 1 or not _deck.write(address, reg, data[0]):
                raise OSError('IMU register write failed' if address == 0x68 else 'I2C register write failed')


sys.modules['machine'] = VirtualMachine
sys.modules['time'] = VirtualTime
