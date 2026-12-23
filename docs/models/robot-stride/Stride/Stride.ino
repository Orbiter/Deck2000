// STRIDE · classic Nano, Arduino Servo library. Support the chassis during setup.
// D2/D3 front left, D4/D5 front right, D6/D7 rear left, D8/D9 rear right.
// Calibrate with the horns removed. Positive means clockwise looking AT the shaft.
#include <Servo.h>

Servo drive[8];
const int centerUs[8] = {1500,1500,1500,1500,1500,1500,1500,1500};
// Starting estimates only. Reverse individual signs if a servo runs backwards.
// Increasing angle around world X is clockwise on the left, CCW on the right.
const float usPerDegree[8] = {10,10,-10,-10,10,10,-10,-10};

void pose(float phase, float scale) {
  for (int leg = 0; leg < 4; ++leg) {
    const int end = leg < 2 ? -1 : 1;
    float t = phase + ((leg == 1 || leg == 2) ? .5f : 0);
    t -= floor(t);
    const bool stance = t < .6f;
    const float u = stance ? t/.6f : (t-.6f)/.4f;
    const float travel = stance ? 2*u-1 : cos(PI*u);
    const float lift = stance ? 0 : sin(PI*u);
    const float y = end*7 + scale*8*travel;
    const float down = 74 - scale*7*lift*lift;
    const float a = 45.2f, b = 40;
    const float bend = end*acos((y*y+down*down-a*a-b*b)/(2*a*b));
    const float hip = atan2(y,down) + atan2(b*sin(bend),a+b*cos(bend));
    // The knee servo rides on the upper link. Command its relative angle.
    const float toDegrees = 180/PI;
    const float delta[2] = {hip*toDegrees - end*32.75934f, end*58.637322f - bend*toDegrees};
    for (int joint = 0; joint < 2; ++joint) {
      const int i = leg*2+joint;
      const int pulse = round(centerUs[i] + delta[joint]*usPerDegree[i]);
      drive[i].writeMicroseconds(constrain(pulse,1250,1750));
    }
  }
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 8; ++i) drive[i].attach(i+2);
  pose(0,0);
  Serial.println(F("1 = small cycle, 4 = four cycles, x = center"));
}

void loop() {
  static unsigned long start;
  static int cycles = 0;
  if (Serial.available()) {
    const char command = Serial.read();
    if (command == 'x') {
      cycles = 0;
      pose(0,0);
    } else if (!cycles && (command == '1' || command == '4')) {
      start = millis();
      cycles = command-'0';
    }
  }
  if (!cycles) return;
  const unsigned long elapsed = millis()-start;
  const unsigned long duration = 1600UL*cycles;
  if (elapsed >= duration) {
    cycles = 0;
    pose(0,0);
  } else {
    const float ramp = min(450UL,min(elapsed,duration-elapsed))/450.0f;
    pose(elapsed/1600.0f,ramp*(cycles == 1 ? .25f : 1.0f));
  }
  delay(20);
}
