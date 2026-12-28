// DUO virtual bench only. The duo...() calls read simulator controls
// and end the test. This sketch is not a hardware upload.
#include <Wire.h>
#include <Servo.h>

const int PINS[] = {2, 3, 4, 5, 6, 7};
const bool EXPANDER = false;
const int GAINS[] = {10, 10, -10, -10, -10, -10};
const int PERIOD = 3200;
Servo drives[6];
int pulse[6];
float roll, pitch, measured, rate, bias, previous;
unsigned long elapsed, last;
int cycleMs, walk;
bool loaded, highStep;

bool writeReg(int address, int reg, int value) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool request(int address, int reg, int count) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  return Wire.requestFrom(address, count) == count;
}

int16_t readWord() {
  int high = Wire.read();
  return high * 256 + Wire.read();
}

void sample() {
  if (!request(0x68, 0x3b, 14)) duoFail("No reply from IMU at 0x68");
  float x = readWord(), y = readWord(), z = readWord();
  readWord();
  rate = -readWord() / 131.0;
  readWord();
  readWord();
  float norm = x*x + y*y + z*z;
  if (norm <= 8192.0*8192 || norm >= 24576.0*24576 || z <= 0) duoFail("Invalid gravity vector");
  measured = degrees(atan2(-y, z));
  pitch = degrees(atan2(-x, z));
}

void calibrate() {
  if (!request(0x68, 0x75, 1) || Wire.read() != 0x68) duoFail("Expected MPU-6050 at 0x68");
  if (!writeReg(0x68, 0x6b, 1) || !writeReg(0x68, 0x1a, 3) ||
      !writeReg(0x68, 0x1b, 0) || !writeReg(0x68, 0x1c, 0)) duoFail("IMU setup failed");
  delay(150);
  for (int i=0; i<100; i++) {
    sample();
    if (max(abs(measured), max(abs(pitch), abs(rate))) > 4) duoFail("Support the hips level and stationary");
    bias += rate;
    delay(10);
  }
  bias /= 100;
}

void command() {
  for (int i=0; i<6; i++) {
    if (pulse[i] < 1250 || pulse[i] > 1750) duoFail("Servo calibration out of range");
  }
  for (int i=0; i<6; i++) {
    if (EXPANDER) {
      // PCA9685, 25 MHz clock, prescale 121. One step is 4.88 us.
      int width = round(pulse[i] / 4.88);
      Wire.beginTransmission(0x40);
      Wire.write(6 + 4*PINS[i]);
      Wire.write(0);
      Wire.write(0);
      Wire.write(lowByte(width));
      Wire.write(highByte(width));
      if (Wire.endTransmission() != 0) duoFail("PWM adapter offline");
    } else drives[i].writeMicroseconds(pulse[i]);
  }
}

void center() {
  for (int i=0; i<6; i++) pulse[i] = 1500;
  command();
  delay(400);
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(100000);
  calibrate();
  if (duoRecorded()) duoFinish();
  if (duoGuard() && !writeReg(0x29, 0, 2)) duoFail("Range sensor offline");
  if (EXPANDER) {
    if (!writeReg(0x40, 0, 16) || !writeReg(0x40, 254, 121) ||
        !writeReg(0x40, 0, 32)) duoFail("PWM adapter offline");
  } else {
    for (int i=0; i<6; i++) drives[i].attach(PINS[i]);
  }
  center();
  last = millis();
  walk = duoWalk();
  loaded = walk && duoCell();
  highStep = walk && duoHighStep();
  cycleMs = loaded && PERIOD == 3200 ? (walk == 1 ? 1360 : 1600) : PERIOD;
  if (highStep && PERIOD == 3200) cycleMs = walk == 1 ? 1500 : (loaded ? 3800 : 4200);
}

void loop() {
  delay(17);
  unsigned long now = millis();
  float dt = (now - last) / 1000.0;
  elapsed += now - last;
  last = now;
  if (dt <= 0 || dt > 0.06) duoFail("Control deadline missed");
  int duration = cycleMs * duoCycles();
  if (!duoContinuous() && elapsed >= duration) {
    center();
    duoFinish();
  }
  if (duoContinuous() && elapsed >= cycleMs + 800) elapsed -= cycleMs;
  if (duoGuard()) {
    if (!request(0x29, 0x1e, 2)) duoFail("Range sensor offline");
    uint16_t distance = readWord();
    if (distance == 65535 || distance < 300) {
      if (distance == 65535) Serial.println("No return. Centering.");
      else {
        Serial.print("Obstacle mm ");
        Serial.println(distance);
      }
      center();
      duoFinish();
    }
  }

  float ramp = min(1.0, elapsed / 800.0);
  if (!duoContinuous()) ramp = min(ramp, (duration - elapsed) / 800.0);
  float scale = duoScale() * ramp;
  float t = (elapsed % cycleMs) * 2.0 / cycleMs;
  int stance = t < 1 ? 1 : -1;
  float u = t - floor(t);
  float v = loaded ? u : constrain(2*u - 0.5, 0, 1);
  float transfer = sin(PI * min(0.5, min(2*u, 2-2*u)));
  float reach = walk == 1 ? (loaded ? 29.25 : 20) : (loaded ? 17 : 12);
  float height = walk == 1 ? (loaded ? 6.8 : 7) : (loaded ? 4.5 : 4);
  float lean = walk == 1 ? 0 : (loaded ? 2 : 2.5);
  // The bank rounds pulses to 4.88 us and runs slightly above 50 Hz.
  // Reduce reach and guided lift to avoid sharp accelerometer spikes.
  if (loaded && EXPANDER) {
    reach = walk == 1 ? 28 : 16;
    if (walk == 1) height = 6;
  }
  float weight = min(1.0, 4*scale);
  float supportRoll = 0;
  if (highStep && walk == 1) {
    reach = loaded ? 24 : 22;
    height = loaded ? 18 : 16;
    v = u;
    transfer = sin(PI * min(0.5, min(1.18*u, 1.18*(1-u))));
  }
  if (highStep && walk == 2) {
    // Shift onto the planted foot, then shorten and swing the other leg.
    reach = loaded ? 16 : 15;
    height = loaded ? 17 : 16;
    if (!loaded && scale) weight = 1;
    v = constrain((u-0.225)/0.55, 0, 1);
    transfer = sin(PI * constrain(min(2.1*(u-0.26), 2.1*(1-u-0.26)), 0, 0.5));
    if (scale) supportRoll = stance*4*sin(PI*u)*sin(PI*u);
  }
  float goal = stance * (walk ? weight*lean : scale*7.5) * transfer;
  if (highStep && walk == 2) goal = stance*weight*6*sin(PI*u);
  float stride = stance * (walk ? sqrt(scale)*reach : scale*5) * (2*v*v*(3-2*v)-1);
  float lift = walk ? weight*height*transfer*transfer : scale*6*sin(PI*v)*sin(PI*v);

  sample();
  rate -= bias;
  float alpha = 0.35 / (0.35 + dt);
  roll = alpha*(roll + rate*dt) + (1-alpha)*measured;
  if (max(abs(measured), max(abs(pitch), abs(roll))) > 18 || abs(rate) > 110) duoFail("Tilt or rate limit");
  float trim = constrain(0.32*(goal-roll) + 0.025*((goal-previous)/dt-rate), -2, 2);
  if (highStep && walk == 2) trim = constrain(0.15*(goal-roll)-0.021*rate, -2, 2);
  previous = goal;
  float correction = duoScale() ? trim : 0;
  duoTrim(correction);
  float angle = radians(goal + correction);
  for (int i=0; i<6; i+=3) {
    int side = i == 0 ? -1 : 1;
    float down = 92 - side*23.5*sin(angle)/cos(angle) - (side == stance ? 0 : lift/cos(angle));
    float y = side*stride;
    float direction = atan2(y, down);
    float bend = acos(sqrt(y*y+down*down)/104);
    float rest = acos(46.0/52);
    pulse[i] = round(1500 + degrees(direction-bend+rest)*GAINS[i]);
    pulse[i+1] = round(1500 + degrees(direction+bend-rest)*GAINS[i+1]);
    pulse[i+2] = round(1500 - (degrees(angle) + (side == stance ? supportRoll : 0))*GAINS[i+2]);
  }
  command();
}
