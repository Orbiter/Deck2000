// Deck2000 standalone AVR output runtime. Only the Nano pins used by the
// breadboard and matrix examples are exposed. No Arduino core is linked.
#include <avr/io.h>
using byte = uint8_t;
enum { LOW = 0, HIGH = 1, OUTPUT = 1, MSBFIRST = 1 };

static inline void pinMode(int pin, int) {
  if (pin == 9) DDRB |= _BV(DDB1);
  if (pin == 10) DDRB |= _BV(DDB2);
  if (pin == 3) DDRD |= _BV(DDD3);
}

static inline __attribute__((always_inline)) void digitalWrite(int pin, int level) {
  if (pin == 9) {
    if (level) PORTB |= _BV(PORTB1); else PORTB &= ~_BV(PORTB1);
  } else if (pin == 10) {
    if (level) PORTB |= _BV(PORTB2); else PORTB &= ~_BV(PORTB2);
  } else if (pin == 3) {
    if (level) PORTD |= _BV(PORTD3); else PORTD &= ~_BV(PORTD3);
  }
}

static void shiftOut(int data, int clock, int order, byte value) {
  for (byte i = 0; i < 8; ++i) {
    digitalWrite(data, value & 0x80);
    digitalWrite(clock, HIGH);
    digitalWrite(clock, LOW);
    value <<= 1;
  }
}

static void delay(uint16_t ms) {
  while (ms--) {
    uint16_t ticks = 3999;
    asm volatile("1: sbiw %0,1\n\tbrne 1b" : "+w"(ticks));
  }
}

#include "output.ino"

int main() {
  setup();
  for (;;) loop();
}
