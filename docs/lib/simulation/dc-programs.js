'use strict';

// Editable sketches exercise the resolved pins. The driver dynamics have
// no access to this program's sequence, cycle counters or obstacle rule.
function DeckDCPrograms(r,header,init,loop) {
  const {channels,encoders,stopAtRange,rover}=r.dc,pico=r.python,esp=r.mode==='esp32';
  const forward=r.control.values.forward??(pico?42000:165);
  const lines=new Set(),powerPins=new Set();
  for (const {a,b,gate,enable} of channels) {
    lines.add(a.pin);lines.add(b.pin);
    for (const {pin} of [enable,gate]) if (pin!=null) powerPins.add(pin);
  }
  const echo=r.sensors.find(s=>s.kind==='sonar');
  const range=r.sensors.find(s=>s.kind==='range');
  const mm=range?.xshut==null?'mm':'mm'+range.xshut;
  const obstacle=echo?(pico?'width <= 0 or width < 1450':'width'+echo.pin+' == 0 || width'+echo.pin+' < 1450'):
    (pico?'mm < 250 or mm == 65535':mm+' < 250 || '+mm+' == 65535');
  const duty=(pin,value)=>pico?'        out'+pin+'.duty_u16('+value+')':
    esp?'ledcWrite('+pin+', '+value+');':r.softwarePWM || [3,5,6,9,10,11].includes(pin)?'analogWrite('+pin+', '+value+');':'digitalWrite('+pin+', '+value+' > 0);';
  if (pico) {
    init.push('    # Simulated motor bench. Keep both inputs low during startup.');
    for (const pin of lines) init.push('    out'+pin+' = PWM(Pin('+pin+'), freq=1000, duty_u16=0)');
    for (const pin of powerPins) init.push('    Pin('+pin+', Pin.OUT).value(1)');
    for (const pin of encoders) init.push('    enc'+pin+' = Pin('+pin+', Pin.IN)');
    if (!stopAtRange) init.push('    step = 0');
    if (stopAtRange) {
      loop.push('        stop = '+obstacle,'        forward = 0 if stop else '+forward,
        '        reverse = 0','        if stop:', '            forward = reverse = 65535');
    } else {
      loop.push('        forward = 36000 if step < 24 else 0','        reverse = 32000 if 36 <= step < 56 else 0',
        '        if 56 <= step < 64:', '            forward = reverse = 65535','        step = (step + 1) % 80');
    }
  } else {
    init.push('// Simulated motor bench. Keep both inputs low during startup.');
    for (const pin of lines) {
      if (esp) init.push('ledcAttach('+pin+', 1000, 8);','ledcWrite('+pin+', 0);');
      else init.push('pinMode('+pin+', OUTPUT);','digitalWrite('+pin+', LOW);');
    }
    for (const pin of powerPins) init.push('pinMode('+pin+', OUTPUT);','digitalWrite('+pin+', HIGH);');
    for (const pin of encoders) init.push('pinMode('+pin+', INPUT);');
    loop.push('int forward = 0;','int reverse = 0;');
    if (r.dc.steering) {
      header.push("int steering = 'F';");
      loop.push('// Serial commands L, F, R and S. The distance check takes priority.',
        'while (Serial.available()) steering = Serial.read();',
        "if (steering == 'S' || "+obstacle+") { forward = 255; reverse = 255; } else forward = "+forward+";");
    } else if (stopAtRange) loop.push('if ('+obstacle+') { forward = 255; reverse = 255; } else forward = '+forward+';');
    else loop.push('static int step = 0;','if (step < 24) forward = 140;',
      'if (step >= 36 && step < 56) reverse = 125;',
      'if (step >= 56 && step < 64) { forward = 255; reverse = 255; }','step = (step + 1) % 80;');
  }
  for (const [i,{a,b}] of channels.entries()) {
    const turn=rover && !stopAtRange && r.dc.cfg.motors[i].side==='right';
    let value='forward';
    const side=r.dc.cfg.motors[i].side;
    if (r.dc.steering && side!=='bench') {
      value='wheel'+i;
      const code=side==='left'?'L':'R';
      loop.push('int '+value+' = forward;', "if (steering == '"+code+"' && forward < 255) "+value+" = 0;");
    } else if (turn) {
      if (pico) value='forward // 2 if forward < 65535 else forward';
      else {
        value='turn'+i;
        loop.push('int '+value+' = forward;', 'if (forward < 255) '+value+' = forward / 2;');
      }
    }
    loop.push(duty(a.pin,value),duty(b.pin,'reverse'));
  }
  // Poll both A and B in the user's program. The hardware-side count in
  // the instrument stays independent, so missed transitions are visible.
  if (!encoders.length) return;
  if (pico && !header.includes('from time import sleep_us')) header.push('from time import sleep_us');
  const enc=channels.filter(c=>c.encoder.length);
  for (const {encoder:[a]} of enc) {
    if (pico) init.push('    old'+a+' = count'+a+' = 0');
    else header.push('int old'+a+' = 0;','long count'+a+' = 0;');
  }
  loop.push(pico?'        for sample in range(400):':'for (int sample=0; sample<400; sample++) {');
  for (const {encoder:[a,b]} of enc) {
    const count='count'+a,old='old'+a,now='ab'+a;
    if (pico) loop.push('            '+now+' = 2 * enc'+a+'.value() + enc'+b+'.value()',
      '            if '+now+' != '+old+':',
      '                '+count+' += 1 if ('+old+' & 1) != ('+now+' >> 1) else -1','                '+old+' = '+now);
    else loop.push('  int '+now+' = digitalRead('+a+') * 2 + digitalRead('+b+');',
      '  if ('+now+' != '+old+') {','    if (('+old+' & 1) != ('+now+' >> 1)) '+count+'++; else '+count+'--;',
      '    '+old+' = '+now+';','  }');
  }
  if (pico) loop.push('            sleep_us(125)');
  else loop.push('  delayMicroseconds(125);','}');
  for (const {encoder:[a]} of enc) loop.push(pico?'        print("Encoder GP'+a+'", count'+a+')':
    'Serial.print("Encoder '+r.labels[a]+' "); Serial.println(count'+a+');');
}
