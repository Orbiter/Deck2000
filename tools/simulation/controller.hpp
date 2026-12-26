// Deck2000's freestanding Arduino API for the two pinned WebAssembly sketches.
// Only the named imports are available to a running test.
using uint8_t = unsigned char;
using uint16_t = unsigned short;
using int16_t = short;
#define F(s) s
#define PI 3.14159265358979323846
#define min(a,b) ((a)<(b)?(a):(b))
#define constrain(v,a,b) ((v)<(a)?(a):((v)>(b)?(b):(v)))

extern "C" {
  unsigned long millis();
  void delay(unsigned long ms);
  void serialBegin(int baud);
  int serialAvailable();
  int serialRead();
  void serialByte(int value);
  void serialNumber(double value);
  void servoAttach(int pin);
  void servoWrite(int pin, int us);
  void wireBegin();
  void wireClock(int hz);
  void wireAddress(int address);
  void wireWrite(int value);
  int wireEnd(int stop);
  int wireRequest(int address,int length);
  int wireRead();
  double acos(double);
  double atan2(double,double);
  double cos(double);
  double sin(double);
}
inline double floor(double x) { return __builtin_floor(x); }
inline double sqrt(double x) { return __builtin_sqrt(x); }
inline double round(double x) { return x<0 ? -floor(-x+.5) : floor(x+.5); }

struct SerialPort {
  void begin(int baud) { serialBegin(baud); }
  int available() { return serialAvailable(); }
  int read() { return serialRead(); }
  void print(double n) { serialNumber(n); }
  void print(char ch) { serialByte(ch); }
  void println(const char *s = "") {
    while (*s) serialByte(*s++);
    serialByte('\n');
  }
} Serial;

struct Servo {
  int pin;
  void attach(int id) { pin=id; servoAttach(pin); }
  void writeMicroseconds(int us) { servoWrite(pin,us); }
};

struct WirePort {
  void begin() { wireBegin(); }
  void setClock(int rate) { wireClock(rate); }
  void beginTransmission(uint8_t address) { wireAddress(address); }
  void write(uint8_t value) { wireWrite(value); }
  int endTransmission(bool stop=true) { return wireEnd(stop); }
  int requestFrom(uint8_t address,uint8_t count) { return wireRequest(address,count); }
  int read() { return wireRead(); }
} Wire;

#include "sketch.ino"
extern "C" void startSketch() { setup(); }
extern "C" void loopOnce() { loop(); }
