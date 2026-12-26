// Deck2000 simulation target for the Nano digital input guide.
// Standalone AVR C++ runtime. The loader provides zeroed registers, stack,
// initialized SRAM and the entry point. No bootloader or Arduino core required.
#include <avr/io.h>

enum { LOW = 0, HIGH = 1, INPUT = 0 };
template<int Pin> struct Input;
template<> struct Input<9> {
  static void init() { DDRB &= ~_BV(DDB1); }
  static int read() { return (PINB >> PINB1) & 1; }
};
#define pinMode(pin, mode) static_assert((mode) == INPUT, "Only INPUT supported"); Input<pin>::init()
#define digitalRead(pin) Input<pin>::read()

struct SerialPort {
  void begin(unsigned long rate) {
    UCSR0A = _BV(U2X0);
    UBRR0 = (F_CPU + 4 * rate) / (8 * rate) - 1;
    UCSR0B = _BV(TXEN0);
  }
  static void send(char value) {
    while (!(UCSR0A & _BV(UDRE0))) {}
    UDR0 = value;
  }
  void println(const char *text) {
    while (*text) send(*text++);
    send('\r');
    send('\n');
  }
} Serial;

static void delayMicroseconds(uint16_t us) {
  // At 16 MHz, SBIW + taken BRNE costs four clock cycles.
  uint16_t ticks = us * 4;
  asm volatile("1: sbiw %0,1\n\tbrne 1b" : "+w"(ticks));
}

#include "sensor.ino"

int main() {
  setup();
  for (;;) loop();
}
