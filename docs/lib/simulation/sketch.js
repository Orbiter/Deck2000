'use strict';

// Single-file Arduino C++ subset. Compile to data, never JavaScript. No
// access to browser globals, dynamic property lookup or executable strings.
function DeckCompile(source,mode,duo=false) {
  const esp=mode==='esp32',wifi=mode==='esp8266' || mode==='esp12e',wide=esp || wifi;
  const tokens=[], instructions=[], functions=new Map(), calls=[], scopes=[new Map()];
  // Source points refer to real instruction offsets. They never add
  // instructions, delays or extra API calls to a running sketch.
  const points=[],symbols=new Map(),controls=[];
  function mark(t=peek()) {
    if (points.at(-1)?.pc!==instructions.length)
      points.push({pc:instructions.length,line:t.line,col:t.col});
  }
  function leave() {
    for (const v of scopes.pop().values()) symbols.get(v).end=instructions.length;
  }
  const keywords=new Set('void bool byte char int long short unsigned signed uint8_t uint16_t int16_t int32_t uint32_t float double Servo'.split(' '));
  const constants=new Map(Object.entries({LOW:0,HIGH:1,true:1,false:0,INPUT:0,OUTPUT:1,MSBFIRST:1,LSBFIRST:0,PI:Math.PI,DEC:10,HEX:16,OCT:8,BIN:2}));
  if (mode==='nano') constants.set('INPUT_PULLUP',2);
  if (mode==='nano') for (let i=0;i<6;i++) constants.set('A'+i,i+14);
  const builtins=new Map(Object.entries({
    pinMode:2,digitalWrite:2,analogWrite:2,digitalRead:1,pulseIn:[2,3],shiftOut:4,delay:1,delayMicroseconds:1,millis:0,micros:0,
    'Serial.begin':1,'Serial.print':[1,2],'Serial.println':[0,2],'Serial.available':0,'Serial.read':0,
    'Wire.begin':0,'Wire.setClock':1,'Wire.beginTransmission':1,'Wire.write':1,
    'Wire.endTransmission':[0,1],'Wire.requestFrom':2,'Wire.read':0,'Wire.available':0,
    'Servo.attach':2,'Servo.detach':1,'Servo.writeMicroseconds':2,'Servo.write':2,
    map:5,lowByte:1,highByte:1,bitRead:2,radians:1,degrees:1,
    min:2,max:2,constrain:3,abs:1,sin:1,cos:1,round:1,floor:1,ceil:1,acos:1,atan2:2,sqrt:1,F:1
  }));
  // One resolved device of each class. Constructors bind an explicit
  // hardware endpoint and method calls are compiled against this small API.
  if (duo) {
    for (const name of ['duoFinish','duoWalk','duoCell','duoHighStep','duoRecorded','duoScale','duoCycles','duoContinuous','duoGuard'])
      builtins.set(name,0);
    builtins.set('duoFail',1);
    builtins.set('duoTrim',1);
  }
  const classes=new Set(),objects=new Map(),headers=['Arduino','math',esp?'ESP32Servo':'Servo','Wire'];
  if (wide || mode==='nano') {
    for (const [i,name] of ['ULTRALOWPOWER','STANDARD','HIGHRES','ULTRAHIGHRES'].entries())
      constants.set('BMP085_'+name,i);
    const methods={
      Adafruit_BMP085:{new:0,begin:[0,1],readTemperature:0,readPressure:0,readRawTemperature:0,readRawPressure:0},
      TM1637Display:{new:2,setBrightness:[1,2],clear:0,showNumberDec:[1,4],showNumberDecEx:[1,5]},
      Adafruit_ST7789:{new:5,init:3,fillRect:5,fillScreen:1,drawPixel:3},
      Adafruit_NeoPixel:{new:[2,3],begin:0,clear:0,setBrightness:1,setPixelColor:[2,4],Color:3,numPixels:0,show:0},
      UART:{begin:esp?4:1,write:[1,2],read:0,available:0}
    };
    if (esp) objects.set('Serial1','UART');
    else methods.UART.new=2;
    for (const [type,list] of Object.entries(methods)) {
      if ('new' in list) {
        const name=type==='UART'?'SoftwareSerial':type;
        keywords.add(name);classes.add(name);headers.push(name);
      }
      for (const [method,n] of Object.entries(list)) builtins.set(type+'.'+method,n);
    }
    headers.push('Adafruit_GFX','SPI');
    builtins.set('Serial.write',1);
    builtins.set('Serial.peek',0);
    builtins.set('Wire.write',[1,2]);
    for (const [key,n] of Object.entries({SERIAL_8N1:8,SPI_MODE3:3,NEO_GRB:0x52,NEO_KHZ800:0,
        ST77XX_BLACK:0,ST77XX_WHITE:65535,ST77XX_RED:63488,ST77XX_GREEN:2016,ST77XX_BLUE:31,
        ST77XX_CYAN:2047,ST77XX_MAGENTA:63519,ST77XX_YELLOW:65504})) constants.set(key,n);
  }
  if (mode==='nano') builtins.set('analogRead',1);
  if (wifi) {
    constants.set('INPUT_PULLUP',2);
    constants.set('INPUT_PULLDOWN_16',4);
    constants.set('SDA',4);constants.set('SCL',5);
    if (mode==='esp8266') [16,5,4,0,2,14,12,13,15].forEach((pin,i)=>constants.set('D'+i,pin));
    builtins.set('Wire.begin',[0,2]);
    for (const key of ['analogWriteRange','analogWriteFreq','analogWriteResolution']) builtins.set(key,1);
    builtins.set('Servo.attach',[2,4]);
    for (const key of ['Servo.read','Servo.readMicroseconds','Servo.attached']) builtins.set(key,1);
  }
  if (esp) {
    constants.set('INPUT_PULLUP',5);
    constants.set('INPUT_PULLDOWN',9);
    for (const [key,n] of Object.entries({analogRead:1,analogReadMilliVolts:1,ledcAttach:3,ledcWrite:2,ledcRead:1,ledcReadFreq:1,ledcDetach:1}))
      builtins.set(key,n);
    builtins.set('Wire.begin',[0,3]);
  }
  function fail(t,message) {
    throw Error('Line '+t.line+', column '+t.col+' · '+message);
  }
  let pos=0,line=1,col=1,idx=0,local=0,global=0,servo=0,fn=null;
  const lexer=/\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)'|(?:0[xX][\da-fA-F]+|0[bB][01]+)(?:[uUlL]+)?|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[uUlLfF]*|[a-zA-Z_]\w*|\+\+|--|<<|>>|==|!=|<=|>=|&&|\|\||[-+*/%&|^]=|[{}()\[\];,.?:+!*~\/%<>=&|^-]/y;
  while (pos<source.length) {
    lexer.lastIndex=pos;
    const value=lexer.exec(source)?.[0], t={line,col,value};
    if (!value) fail(t,'Unexpected character '+source[pos]);
    if (value.startsWith('#')) {
      const define=value.match(/^#\s*define\s+(\w+)\s+(0x[\da-f]+|\d+|[a-z_]\w*)(?:\s*\/\/.*)?\s*$/i);
      if (define) {
        const n=constants.get(define[2])??Number(define[2]);
        if (!Number.isFinite(n)) fail(t,'Define a number or use an existing constant.');
        constants.set(define[1],n);
      }
      else {
        const header=value.match(/^#\s*include\s*[<"](\w+)\.h[>"]\s*(?:\/\/.*)?$/)?.[1];
        if (!headers.includes(header))
          fail(t,'Supported headers are '+headers.map(h=>h+'.h').join(', ')+'. Use numeric defines or constant aliases.');
      }
    } else if (!/^\s|^\/\/|^\/\*/.test(value)) tokens.push(t);
    const lines=value.split('\n');
    line+=lines.length-1;
    col=lines.length===1?col+value.length:lines.at(-1).length+1;
    pos+=value.length;
  }
  tokens.push({value:'<end>',line,col});
  const peek=()=>tokens[idx], is=v=>peek().value===v;
  function take(v) {
    const t=peek();
    if (!t || (v && t.value!==v)) fail(t||tokens.at(-1),'Expected '+v+' before '+(t?.value||'end of file'));
    idx++;
    return t;
  }
  function eat(v) {if (is(v)) {idx++; return true;}return false;}
  function name() {
    const t=take();
    if (!/^[a-zA-Z_]\w*$/.test(t.value)) fail(t,'Expected a name.');
    return t;
  }
  function emit(op,arg=null,t=peek()) {
    instructions.push([op,arg,t?.line||line]);
    return instructions.length-1;
  }
  function patch(index) {instructions[index][1]=instructions.length;}
  function variable(t) {
    for (let i=scopes.length-1;i>=0;i--) if (scopes[i].has(t.value)) return scopes[i].get(t.value);
    fail(t,'Unknown name '+t.value);
  }
  function declare(t,type,constant=false,persistent=false,size=0) {
    const scope=scopes.at(-1);
    if (scope.has(t.value) || constants.has(t.value)) fail(t,'Duplicate name '+t.value);
    const shared=!fn || persistent;
    const v={type,constant,shared,slot:shared?global++:local++,size};
    symbols.set(v,{name:t.value,owner:fn?.name||'',start:instructions.length,slot:v.slot,
      type:v.type,shared,depth:scopes.length});
    scope.set(t.value,v);
    return v;
  }
  function typeName() {
    const t=take();
    if (!keywords.has(t.value)) fail(t,'Expected an Arduino type');
    if (['signed','unsigned'].includes(t.value)) {
      const base=['int','char','long','short'].includes(peek().value)?take().value:'int';
      return t.value==='signed'?base:base==='long' || wide && base==='int'?'uint32_t':base==='char'?'byte':'uint16_t';
    }
    return t.value;
  }
  function byteArray(t) {
    const v=variable(t);
    if (!v.size || !['uint8_t','byte'].includes(v.type)) fail(t,'Expected a fixed byte array.');
    return v;
  }
  function call(t,key,receiver=false) {
    take('(');
    const types=receiver?['Servo']:[], starts=[];
    if (['UART.write','Wire.write'].includes(key) && tokens[idx+1]?.value===',') {
      // Only a named byte array can cross this API boundary. No addresses
      // or arbitrary memory reads are exposed to the sketch.
      if (!/^[a-zA-Z_]\w*$/.test(peek().value)) fail(t,'Expected a fixed byte array.');
      emit('bytes',byteArray(name()),t);
      take(',');types.push('bytes',expr());
    } else if (!is(')')) do {starts.push(instructions.length);types.push(expr());} while (eat(','));
    take(')');
    if (builtins.has(key)) {
      const arity=builtins.get(key), [min,max]=Array.isArray(arity)?arity:[arity,arity];
      if (types.length<min || types.length>max || key==='Wire.begin' && types.length===1 || key==='Servo.attach' && types.length===3) fail(t,'Wrong argument count for '+key);
      if (['UART.write','Wire.write'].includes(key) && types.length===2 && types[0]!=='bytes')
        fail(t,'Use write(byte) or write(byteArray, count).');
      if (key==='Adafruit_NeoPixel.setPixelColor' && types.length===3) fail(t,'Use packed RGB or three color components.');
      if (types.some((type,i)=>type==='string' && (i!==0 || !['F','Serial.print','Serial.println','Wire.write','duoFail'].includes(key))))
        fail(t,'Unexpected string in '+key);
      if (!wide && mode!=='nano' && (key==='analogWrite' || key==='pulseIn' || key.startsWith('Wire.') && mode!=='imu' || key.startsWith('Servo.') && mode!=='stride' ||
          key==='digitalRead' && mode!=='motion' ||
          ['pinMode','digitalWrite','shiftOut'].includes(key) && ['imu','stride'].includes(mode)))
        fail(t,key+' is unavailable on the selected circuit.');
      const pin=starts[1]===starts[0]+1 && instructions[starts[0]][0]==='push'?instructions[starts[0]][1]:null;
      if (!wide && mode!=='nano' && ['pinMode','digitalWrite'].includes(key) && typeof pin==='number' && !(['matrix','chain'].includes(mode)?[9,10,3]:[9]).includes(pin))
        fail(t,'D'+pin+' is outside this circuit profile.');
      emit('api',{key,types},t);
      if (key==='Adafruit_BMP085.readTemperature' || key==='duoScale') return 'float';
      if (key==='map' || key==='Adafruit_BMP085.readPressure' || key==='Adafruit_BMP085.readRawPressure') return 'long';
      if (['cos','sin','acos','atan2','sqrt','radians','degrees'].includes(key)) return 'float';
      if (['min','max','constrain','abs','F'].includes(key)) return types[0];
      return ['millis','micros','pulseIn'].includes(key)?'uint32_t':'int';
    }
    if (key.includes('.')) fail(t,'Unsupported method '+key);
    calls.push({t,key,n:types.length});
    emit('call',key,t);
    return functions.get(key)?.type||'int';
  }
  const precedence={'||':1,'&&':2,'|':3,'^':4,'&':5,'==':6,'!=':6,'<':7,'>':7,'<=':7,'>=':7,
    '<<':8,'>>':8,'+':9,'-':9,'*':10,'/':10,'%':10};
  const real=type=>type==='float'||type==='double';
  function primary() {
    const t=take(), s=t.value;
    if (s==='sizeof') {
      const parens=eat('('),v=byteArray(name());
      if (parens) take(')');
      emit('push',v.size,t);return 'int';
    }
    if (s==='*') {
      const v=variable(name());
      if (v.type!=='cstring') fail(t,'Only a const char * argument can be read here.');
      emit(eat('++')?'nextChar':'charAt',v,t);
      return 'char';
    }
    if (s==='(') {
      if (keywords.has(peek().value) && tokens[idx+1]?.value!=='(') {
        const type=typeName();take(')');primary();emit('cast',type,t);return type;
      }
      const type=expr();take(')');return type;
    }
    if (['!','~','-','+'].includes(s)) {
      const type=primary(); emit('unary',s,t);return s==='!'?'bool':type;
    }
    if (s==='++'||s==='--') {
      const v=variable(name());
      if (v.constant || v.size) fail(t,'Increment needs a writable scalar.');
      emit('inc',[v,s==='++'?1:-1,true],t);return v.type;
    }
    if (/^\d|^\.\d/.test(s)) {
      const hex=/^0[xb]/i.test(s);
      const n=Number(s.replace(hex?/[uUlL]+$/:/[uUlLfF]+$/,''));
      if (!Number.isFinite(n)) fail(t,'Invalid numeric literal');
      emit('push',n,t);return !hex && /[.ef]/i.test(s)?'float':'int';
    }
    if (s.startsWith('"')||s.startsWith("'")) {
      const str=s.slice(1,-1).replace(/\\(.)/g,(_,c)=>({n:'\n',r:'\r',t:'\t'})[c]??c);
      emit('push',s[0]==="'"?str.charCodeAt(0):str,t);
      return s[0]==="'"?'char':'string';
    }
    if (constants.has(s)) {emit('push',constants.get(s),t);return s==='PI'?'float':'int';}
    if (objects.has(s) && eat('.')) {
      const method=name();
      if (method.value==='new') fail(method,'Use a global declaration to bind the peripheral.');
      return call(t,objects.get(s)+'.'+method.value);
    }
    if (['Serial','Wire'].includes(s) && eat('.')) return call(t,s+'.'+name().value);
    if (is('(')) {
      if (keywords.has(s)) {take('(');expr();take(')');emit('cast',s,t);return s;}
      return call(t,s);
    }
    const v=variable(t);
    if (v.type==='cstring') fail(t,'Use *text or *text++ on a string argument.');
    if (v.size) {take('[');expr();take(']');}
    const op=peek().value;
    if (['=','+=','-=','*=','/=','%=','|=','&=','^='].includes(op)) {
      if (v.constant) fail(t,'Cannot assign a constant');
      take();
      if (op!=='=') {if (v.size) emit('dup');emit('get',v,t);}
      expr();
      if (op!=='=') emit('binary',op[0],t);
      emit('set',v,t);
    } else if (op==='++'||op==='--') {
      if (v.constant || v.size) fail(t,'Increment needs a writable scalar.');
      take();emit('inc',[v,op==='++'?1:-1,false],t);
    } else emit('get',v,t);
    if (v.type==='Servo' && eat('.')) return call(t,'Servo.'+name().value,true);
    return v.type;
  }
  function expr(min=0) {
    let type=primary();
    while (Object.hasOwn(precedence,peek().value) && precedence[peek().value]>=min) {
      const t=take(),op=t.value, p=precedence[op];
      if (op==='||'||op==='&&') {
        emit('dup'); const done=emit(op==='||'?'yes':'no');
        emit('pop');expr(p+1);patch(done);emit('cast','bool');type='bool';continue;
      }
      const right=expr(p+1);
      const float=real(type)||real(right);
      emit('binary',op==='/'&&!float?'div':op,t);
      type=p===6||p===7?'bool':float?'float':'int';
    }
    if (!min && eat('?')) {
      const otherwise=emit('no'),a=expr(), end=emit('jump');
      take(':');patch(otherwise);const b=expr();patch(end);
      type=real(a)||real(b)?'float':a;
    }
    return type;
  }
  function block() {
    take('{');scopes.push(new Map());
    while (!eat('}')) {
      if (is('<end>')) fail(peek(),'Expected } at end of block');
      statement();
    }
    leave();
  }
  function declaration() {
    const persistent=eat('static'), constant=eat('const'), type=typeName();
    do {
      const t=name();
      if (classes.has(type)) {
        const kind=type==='SoftwareSerial'?'UART':type;
        if (fn || objects.has(t.value) || [...objects.values()].includes(kind))
          fail(t,'Declare one global '+type+' instance.');
        objects.set(t.value,kind);
        if (kind!=='Adafruit_BMP085') {call(t,kind+'.new');emit('pop');}
        take(';');return;
      }
      if (!fn && eat('(')) {
        if (functions.has(t.value)) fail(t,'Duplicate function '+t.value);
        const skip=emit('jump');
        fn={name:t.value,type,params:[],pc:instructions.length};
        functions.set(t.value,fn);local=0;scopes.push(new Map());
        if (!eat('void')&&!is(')')) do {
          const readOnly=eat('const'),kind=typeName();
          const string=readOnly && kind==='char' && eat('*');
          fn.params.push(declare(name(),string?'cstring':kind,string));
        } while (eat(','));
        take(')');block();
        emit('push',0);emit('return');
        leave();fn=null;patch(skip);
        return;
      }
      if (type==='void') fail(t,'A variable cannot be void');
      let size=0;
      const infer=is('[') && tokens[idx+1]?.value===']';
      if (infer) {take('[');take(']');size=256;}
      else if (eat('[')) {
        const token=take();
        size=constants.get(token.value)??Number(token.value);
        if (!Number.isInteger(size)||size<1||size>256) fail(token,'Array length must be 1–256');
        take(']');
      }
      const v=declare(t,type,constant,persistent,size);
      const skip=persistent?emit('once',[v,0]):null;
      const init=eat('='),start=instructions.length;
      if (constant&&!init) fail(t,'Missing constant initializer');
      if (size && init) take('{');
      let count=0;
      if (init) do {expr();count++;} while (size && eat(',')&&!is('}'));
      if (size && init) take('}');
      if (count>(size||1)) fail(t,'Too many initializers');
      if (infer && !count) fail(t,'An unsized array needs an initializer.');
      if (infer) v.size=size=count;
      if (type==='Servo') {
        if (!wide && !['stride','nano'].includes(mode) || init) fail(t,'Declare a Servo object without an initializer on a supported circuit.');
        v.first=servo;servo+=size||1;
      }
      if (constant && !size && instructions.length===start+1 && instructions[start][0]==='push' &&
          Number.isInteger(instructions[start][1])) v.literal=instructions[start][1];
      emit('init',[v,count],t);
      symbols.get(v).start=instructions.length;
      if (persistent) instructions[skip][1][1]=instructions.length;
    } while (eat(','));
    take(';');
  }
  const declared=()=>keywords.has(peek().value)||is('const')||is('static');
  function body() {
    if (is('{')) return block();
    scopes.push(new Map());
    statement();
    leave();
  }
  function loopBody() {
    const control={breaks:[],continues:[]};
    controls.push(control);
    body();
    controls.pop();
    return control;
  }
  function closeLoop(control,next,exit) {
    for (const jump of control.continues) instructions[jump][1]=next;
    for (const jump of control.breaks) patch(jump);
    if (exit!=null) patch(exit);
  }
  function selection() {
    take('(');expr();take(')');take('{');
    const choices={cases:[],fallback:null},control={breaks:[]};
    emit('choose',choices);
    controls.push(control);
    while (!eat('}')) {
      if (eat('case')) {
        const sign=eat('-')?-1:1,t=peek();
        let literal;
        if (constants.has(t.value) || /^(?:[0-9]|')/.test(t.value)) {
          primary();
          literal=instructions.pop()[1];
        } else literal=variable(name()).literal;
        const value=sign*literal;
        if (!Number.isInteger(value)) fail(t,'Expected an integer case label.');
        if (choices.cases.some(c=>c[0]===value)) fail(t,'Duplicate case label.');
        choices.cases.push([value,instructions.length]);
        take(':');
      } else if (eat('default')) {
        if (choices.fallback!=null) fail(peek(),'Duplicate default label.');
        choices.fallback=instructions.length;
        take(':');
      } else {
        if (!choices.cases.length && choices.fallback==null) fail(peek(),'Expected case or default.');
        if (declared()) fail(peek(),'Put declarations inside a braced case block.');
        statement();
      }
    }
    controls.pop();
    choices.fallback??=instructions.length;
    for (const jump of control.breaks) patch(jump);
  }
  function statement() {
    if (eat(';')) return;
    if (is('{')) return block();
    const token=peek();
    if (!is('do')) mark();
    if (declared()) return declaration();
    if (eat('break') || eat('continue')) {
      const jumps=token.value==='break'?controls.at(-1)?.breaks:controls.findLast(c=>c.continues)?.continues;
      if (!jumps) fail(token,token.value+' has no enclosing '+(token.value==='break'?'loop or switch.':'loop.'));
      jumps.push(emit('jump',null,token));take(';');
    } else if (eat('switch')) selection();
    else if (eat('if')) {
      take('(');expr();take(')');const other=emit('no');body();
      if (eat('else')) {const end=emit('jump');patch(other);body();patch(end);}
      else patch(other);
    } else if (eat('for')) {
      scopes.push(new Map());take('(');
      if (declared() && tokens[idx+2]?.value===':') {
        const type=typeName(),item=declare(name(),type);
        take(':');const v=byteArray(name());take(')');
        const index={type:'int',slot:local++};
        emit('init',[index,0]);
        const test=instructions.length;mark(token);
        emit('get',index);emit('push',v.size);emit('binary','<');
        const exit=emit('no');
        emit('inc',[index,1,false]);emit('get',v);emit('init',[item,1]);
        symbols.get(item).start=instructions.length;
        const loop=loopBody();emit('jump',test);closeLoop(loop,test,exit);leave();return;
      }
      statement();
      const test=instructions.length;mark(token);
      if (is(';')) emit('push',1); else expr();
      take(';');const exit=emit('no'), body=emit('jump'), update=instructions.length;
      if (!is(')')) {expr();emit('pop');}
      take(')');emit('jump',test);patch(body);
      const loop=loopBody();emit('jump',update);closeLoop(loop,update,exit);leave();
    } else if (eat('do')) {
      const start=instructions.length,loop=loopBody(),test=instructions.length;
      mark(take('while'));take('(');expr();take(')');take(';');
      emit('yes',start);closeLoop(loop,test);
    } else if (eat('while')) {
      const test=instructions.length;
      take('(');expr();take(')');const exit=emit('no');
      const loop=loopBody();emit('jump',test);closeLoop(loop,test,exit);
    } else if (eat('return')) {
      if ((fn.type==='void')!==is(';')) fail(peek(),fn.type==='void'?'Unexpected return value':'Missing return value');
      if (is(';')) emit('push',0);else expr();
      take(';');emit('return');
    } else {expr();emit('pop');take(';');}
  }
  while (!is('<end>')) declaration();
  for (const {key,n,t} of calls) {
    const f=functions.get(key);
    if (!f) fail(t,'Unknown function '+key);
    if (n!==f.params.length) fail(t,'Wrong argument count for '+key);
  }
  for (const key of ['setup','loop']) {
    const f=functions.get(key);
    if (!f || f.type!=='void' || f.params.length) fail(peek(),'Expected void '+key+'()');
  }
  emit('call','setup');emit('pop');
  const loop=instructions.length;
  emit('beginLoop');emit('call','loop');emit('pop');emit('idle');emit('jump',loop);
  return {runtime:'deck-ino',intBits:wide?32:16,esp8266:wifi,instructions,functions:Object.fromEntries(functions),points,symbols:[...symbols.values()]};
}

// A delay suspends the complete stack, including calls inside setup().
// Every entry has a bounded instruction budget independent of wall time.
function DeckSketch(image,api,debug) {
  const {instructions,functions}=image, stack=[], frames=[], globals=[], servos=[];
  let pc=0,locals=[], wait=false, previous=-1, line=1, shift;
  debug?.bind(image,()=>({frames,globals,locals}));
  function cast(n,type) {
    if (type==='cstring') {
      if (typeof n!=='string') throw Error('Expected a string literal.');
      return {text:n,index:0};
    }
    if (!Number.isFinite(n)) throw Error('Expected a finite number');
    switch (type) {
      case 'bool':return +!!n;
      case 'char':return n<<24>>24;
      case 'byte':case 'uint8_t':return n&255;
      case 'uint16_t':return n&65535;
      case 'int':return image.intBits===32?n|0:n<<16>>16;
      case 'int16_t':case 'short':return n<<16>>16;
      case 'long':case 'int32_t':return n|0;
      case 'uint32_t':return n>>>0;
      default:return n;
    }
  }
  function binary(op,a,b) {
    switch (op) {
      case '+':return a+b;
      case '-':return a-b;
      case '*':return a*b;
      case '/':return a/b;
      case 'div':return Math.trunc(a/b);
      case '%':return a%b;
      case '|':return a|b;
      case '^':return a^b;
      case '&':return a&b;
      case '<<':return a<<b;
      case '>>':return a>>b;
      case '<':return +(a<b);
      case '>':return +(a>b);
      case '<=':return +(a<=b);
      case '>=':return +(a>=b);
      case '==':return +(a===b);
      case '!=':return +(a!==b);
    }
    throw Error('Unknown operator');
  }
  const math=new Map(['cos','sin','acos','atan2','min','max','abs','round','sqrt','floor','ceil'].map(n=>[n,Math[n]]));
  function invoke(key,types,args,us) {
    const [a,b,c,d]=args;
    if (math.has(key)) return math.get(key)(...args);
    if (key.startsWith('duo') && api.duo) return api.duo(key,a);
    if (types[0]==='bytes') {
      if (!Number.isInteger(b) || b<0 || b>a.length) throw Error('Byte count exceeds the array bounds.');
      for (let i=0;i<b;i++) {
        if (key==='Wire.write') api.wireWrite(a[i]);
        else api.device('UART.write',a[i]);
      }
      return b;
    }
    if (key.startsWith('Adafruit_BMP085.')) return api.barometer(key.split('.')[1],a);
    if (/^(Adafruit_ST7789|Adafruit_NeoPixel|TM1637Display|UART)\./.test(key))
      return api.device(key,...args);
    switch (key) {
      case 'map': {
        const [x,lo,hi,start,end]=args.map(n=>n|0);
        if (lo===hi) throw Error('map requires a nonzero input range.');
        return (Math.trunc(Math.imul(x-lo,end-start)/(hi-lo))+start)|0;
      }
      case 'lowByte':return a&255;
      case 'highByte':return a>>>8&255;
      case 'bitRead':
        if (!Number.isInteger(b) || b<0 || b>=32) throw Error('Choose a bit from 0 to 31.');
        return a>>>b&1;
      case 'radians':return a*Math.PI/180;
      case 'degrees':return a*180/Math.PI;
      case 'constrain':return Math.max(b,Math.min(c,a));
      case 'F':return a;
      case 'millis':return Math.floor(us/1000)>>>0;
      case 'micros':return us>>>0;
      case 'delay':case 'delayMicroseconds': {
        const duration=Math.trunc(a)*(key==='delay'?1000:1);
        if (!Number.isSafeInteger(duration)||duration<0) throw Error('Invalid delay');
        return duration?{duration}:0;
      }
      case 'pinMode':return api.pinMode(a,b);
      case 'digitalWrite':return api.write(a,!!b);
      case 'ledcAttach':case 'ledcWrite':case 'ledcRead':case 'ledcReadFreq':case 'ledcDetach':
        return api.ledc[key](...args);
      case 'analogRead':case 'analogReadMilliVolts':return api.adc(a,key==='analogRead');
      case 'analogWriteRange':case 'analogWriteFreq':case 'analogWriteResolution':
        return api.software[key](a);
      case 'analogWrite':return api.analogWrite(a,b);
      case 'digitalRead':return +api.read(a);
      case 'pulseIn':return api.pulseIn(a,b,c);
      case 'shiftOut':shift={data:a,clock:b,order:c,byte:d,index:0};return 0;
      case 'Serial.begin':
        if (!Number.isInteger(a) || a<=0) throw Error('Invalid serial baud rate');
        return api.serialBegin(a);
      case 'Serial.write':api.serialByte(a&255);return 1;
      case 'Serial.available':return api.serialAvailable();
      case 'Serial.peek':return api.serialPeek();
      case 'Serial.read':return api.serialRead();
      case 'Serial.print':case 'Serial.println': {
        let out=a===undefined?'':String(a);
        if (types[0]==='char') out=String.fromCharCode(a&255);
        if (['float','double'].includes(types[0])) out=a.toFixed(b??2);
        else if (b!==undefined) out=a.toString(b).toUpperCase();
        if (key==='Serial.println') out+='\n';
        for (const ch of out) api.serialByte(ch.charCodeAt(0));
        return out.length;
      }
      case 'Servo.attach': {
        if (servos[a]!=null) throw Error('This Servo is already attached.');
        const min=c??(image.esp8266?1000:544),max=d??(image.esp8266?2000:2400);
        if (!Number.isInteger(min) || !Number.isInteger(max) || min<500 || min>=max || max>2500)
          throw Error('Use increasing servo endpoints from 500 to 2500 µs.');
        api.servoAttach(b);
        const width=Math.max(min,Math.min(1500,max));
        servos[a]={pin:b,min,max,width};
        if (width!==1500) api.servoWrite(b,width);
        return 1;
      }
      case 'Servo.attached':return Number(servos[a]!=null);
      case 'Servo.detach':case 'Servo.read':case 'Servo.readMicroseconds':
      case 'Servo.write':case 'Servo.writeMicroseconds': {
        const s=servos[a];
        if (!s) throw Error('Attach the servo first.');
        if (key==='Servo.detach') {api.servoDetach(s.pin);delete servos[a];return 0;}
        if (key==='Servo.readMicroseconds') return s.width;
        if (key==='Servo.read') return Math.round((s.width-s.min)*180/(s.max-s.min));
        const angle=key==='Servo.write' && (!image.esp8266 || b<200);
        const width=angle?Math.round(s.min+Math.max(0,Math.min(180,b))*(s.max-s.min)/180):Math.trunc(b);
        s.width=image.esp8266?Math.max(s.min,Math.min(s.max,width)):width;
        return api.servoWrite(s.pin,s.width);
      }
      case 'Wire.begin':return api.wireBegin(...args);
      case 'Wire.setClock':return api.wireClock(a);
      case 'Wire.beginTransmission':return api.wireAddress(a);
      case 'Wire.write':
        if (typeof a==='string') {
          for (const ch of a) api.wireWrite(ch.charCodeAt(0)&255);
          return a.length;
        }
        api.wireWrite(a&255);return 1;
      case 'Wire.endTransmission':return api.wireEnd(a??true);
      case 'Wire.requestFrom':
        if (!Number.isInteger(b)||b<1||b>32) throw Error('Wire read requires 1–32 bytes');
        return api.wireRequest(a,b);
      case 'Wire.available':return api.wireAvailable();
      case 'Wire.read':return api.wireRead();
    }
    throw Error('Unsupported call '+key);
  }
  function resume(us,response=0) {
    if (wait) stack.push(response);
    wait=false;
    for (let budget=50000;budget>0;budget--) {
      if (shift) {
        const {clock,data,byte,order,index}=shift;
        if (!(index%2)) api.write(data,!!(byte & 1<<(order?7-(index>>1):index>>1)));
        api.write(clock,!(index%2));
        if (++shift.index===16) shift=null;
        return .5;
      }
      if (debug?.before(pc,frames.length)) return 0;
      const [op,arg,row]=instructions[pc++];
      line=row;
      const store=arg?.shared?globals:locals;
      switch (op) {
        case 'init': {
          const [v,n]=arg, init=stack.splice(stack.length-n);
          const val=i=>v.type==='Servo'?v.first+i:cast(init[i]??0,v.type);
          (v.shared?globals:locals)[v.slot]=v.size?Array.from({length:v.size},(_,i)=>val(i)):val(0);
          break;
        }
        case 'once':if (globals[arg[0].slot]!==undefined) pc=arg[1];break;
        case 'push':stack.push(arg);break;
        case 'pop':stack.pop();break;
        case 'dup':stack.push(stack.at(-1));break;
        case 'cast':stack.push(cast(stack.pop(),arg));break;
        case 'bytes':stack.push(store[arg.slot]);break;
        case 'charAt':case 'nextChar': {
          const cursor=store[arg.slot];
          if (cursor.index>cursor.text.length) throw Error('String index out of bounds');
          stack.push(cursor.text.charCodeAt(cursor.index)&255);
          if (op==='nextChar') cursor.index++;
          break;
        }
        case 'get':case 'set': {
          const val=op==='set'?cast(stack.pop(),arg.type):0;
          const array=arg.size?store[arg.slot]:store;
          const index=arg.size?stack.pop():arg.slot;
          if (arg.size && (!Number.isInteger(index)||index<0||index>=arg.size)) throw Error('Array index out of bounds');
          if (op==='set') array[index]=val;
          stack.push(array[index]);break;
        }
        case 'inc': {
          const [v,delta,pre]=arg, target=v.shared?globals:locals, before=target[v.slot];
          target[v.slot]=cast(before+delta,v.type);
          stack.push(pre?target[v.slot]:before);break;
        }
        case 'unary': {
          const a=stack.pop();
          stack.push(arg==='!'?+!a:arg==='~'?~a:arg==='-'?-a:+a);break;
        }
        case 'binary': {
          const b=stack.pop(),a=stack.pop();
          const value=binary(arg,a,b);
          if (!Number.isFinite(value)) throw Error('Invalid arithmetic or division by zero');
          stack.push(value);break;
        }
        case 'choose': {
          const key=stack.pop();
          pc=arg.cases.find(([v])=>v===key)?.[1]??arg.fallback;
          break;
        }
        case 'jump':pc=arg;break;
        case 'yes':if (stack.pop()) pc=arg;break;
        case 'no':if (!stack.pop()) pc=arg;break;
        case 'call': {
          if (frames.length>=48) throw Error('Call stack limit reached');
          const f=functions[arg];
          frames.push({pc,locals,type:f.type,name:arg,caller:debug?.point});
          pc=f.pc;locals=stack.splice(stack.length-f.params.length).map((v,i)=>cast(v,f.params[i].type));break;
        }
        case 'return': {
          const frame=frames.pop();
          pc=frame.pc;locals=frame.locals;
          debug?.restore(frame.caller);
          if (frame.type!=='void') stack.push(cast(stack.pop(),frame.type));
          break;
        }
        case 'api': {
          const {key,types}=arg;
          const value=invoke(key,types,stack.splice(stack.length-types.length),us);
          if (value?.duration!==undefined) {wait=true;return value.duration;}
          stack.push(value??0);break;
        }
        case 'beginLoop':previous=us;break;
        case 'idle':if (previous===us) return 100;break;
        default:throw Error('Unknown instruction');
      }
    }
    throw Error('Sketch did not yield. Add a delay or check the loop.');
  }
  return (us,response)=>{
    try {return resume(us,response);}
    catch (e) {throw Error('Line '+line+' · '+e.message);}
  };
}

// Adapter for the Nano GPIO, motion sensor and MAX7219 runners.
function DeckSketchCPU(image,read,transmit,write) {
  const modes=new Map(), pins=['matrix','chain'].includes(image.id)?[9,10,3]:[9];
  let us=0;
  const cycles=()=>Math.round(us*image.clockHz/1e6);
  const resume=DeckSketch(image,{
    pinMode(pin,mode) {
      if (!pins.includes(pin) || mode!==(image.id==='motion'?0:1))
        throw Error('D'+pin+' or its direction is unavailable on this circuit.');
      modes.set(pin,mode);
    },
    read(pin) {
      if (modes.get(pin)!==0) throw Error('Configure D'+pin+' as INPUT before reading.');
      return read();
    },
    write(pin,value) {
      if (modes.get(pin)!==1) throw Error('Configure D'+pin+' as OUTPUT before writing.');
      write(cycles(),pin,value);
    },
    serialBegin(){},serialAvailable:()=>0,serialRead:()=>-1,
    serialByte:value=>transmit(cycles(),value)
  },image.debugSession);
  return {get us(){return us;},advance(end) {
    for (let n=0;cycles()<=end;n++) {
      if (n>100000) throw Error('Sketch exceeded its timing budget.');
      us+=resume(us);
      if (image.debugSession?.paused) return;
    }
  }};
}
