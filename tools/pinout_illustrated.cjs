'use strict';

// Group C has contact anchors in WiringArt, without mechanical pad metadata.
// Rows follow the drawing, even when connector numbering runs backwards.
const parts=require('../docs/components/library.json');
const modules={};
const pin=(number,name,group,role,note,anchor=name,...alt)=>({number,name,group,role,note,anchor,alt});
const bank=(edge,title,...row)=>({edge,title,row});
const table=(name,guide,head,...rows)=>({name,guide,rows:[head,...rows]});
function illustrated(id,spec,...rows) {
  const pins=rows.flatMap(({title,row})=>row.map(p=>Object.assign(p,{detail:title})));
  const {name,header,summary,docs=[],...details}=spec;
  modules[id]={
    layout:'breakout',name,header,rows,pins,summary:[header,summary],
    heading:name+' pinout',title:name+' Pinout – '+header+' | Deck2000',
    columns:['Contact','Label','Function','Connector','Details'],
    placeholder:'Find a contact or signal…',
    filters:[...new Set(pins.map(p=>p.group))],
    sources:[[name+' reference',parts[id].source],...docs],...details
  };
}

const grove=['Seeed Grove cable colors and numbering','https://wiki.seeedstudio.com/Grove_System/'];
illustrated('display_grove_lcd_16x2_white_blue',{
  name:'Grove 16×2 LCD',header:'J1 · I²C',summary:'White on blue · 0x3E',face:'DISPLAY SIDE',
  description:'Identify the four Grove cable leads on the Seeed Studio 104020111 LCD. Check J1 pin numbers, I²C address, supply voltage and pull-ups.',
  intro:'Face the display with J1 on the lower edge. Follow the colored leads to the left. Black is at the top of the drawing and yellow is at the bottom.',
  guide:'The numbers follow the Grove cable standard. Yellow is pin 1. This white-on-blue version has a fixed backlight color.',
  warning:'Match the bus voltage.',safety:'Use 3.3 V or 5 V on VCC and pull both signal lines up to the matching logic rail. Keep 5 V off 3.3 V inputs. Allow for the backlight current when sizing the supply.',
  extra:table('I²C checks','Look for address 0x3E using seven-bit addressing. Check for existing pull-ups before fitting more.',
    ['Contact','Lead','Check'],[1,'Yellow','SCL idles high.'],[2,'White','SDA idles high.'],
    [3,'Red','On older boards without bus pull-ups, add 10 kΩ from each signal to VCC.']),
  ports:[['lcd','Character display','Two rows of 16 characters, with white text on a blue backlight.',27,94,226,76],
    ['socket','J1 · Grove I²C','The keyed socket carries power and both bus signals.',68,177,49,32]],
  docs:[grove,['Seeed LCD specifications and pull-ups','https://wiki.seeedstudio.com/Grove-16x2_LCD_Series/']]
},bank('left','J1 · Cable ends',
  pin(4,'GND','ground','Return','Black lead. Common ground for power and logic.','GND','Black'),
  pin(3,'VCC','power','Supply','Red lead. Power the LCD and backlight from a regulated rail.','VCC','Red'),
  pin(2,'SDA','i2c','Data','White lead. Bidirectional I²C data.','SDA','White'),
  pin(1,'SCL','i2c','Clock','Yellow lead. Clock supplied by the bus controller.','SCL','Yellow')));

illustrated('electronics_grove_piezo_vibration',{
  name:'Grove Piezo Vibration Sensor',header:'J2 · Digital output',summary:'J1 · LDT0-028 piezo film',face:'J2 AT THE TOP',
  description:'Locate the J2 output, unused lead, power and ground on Seeed 101020031. Identify the J1 piezo film contacts and R6 threshold adjustment.',
  intro:'Hold the board with the four-wire Grove socket at the top and the flexible film below it. J2 carries the digital signal. J1 takes the film lead.',
  guide:'J2 follows Grove numbering. The L and R suffixes on J1 identify left and right in this view. They indicate position only, without assigning polarity.',
  warning:'Keep the raw film off GPIO.',safety:'A bent piezo film can produce a high voltage. Plug the film into J1 and read only the conditioned OUT signal. Power the board at the logic voltage of the input.',
  extra:table('Reading vibration','Leave the film free to move. A single tap can trigger more than one pulse.',
    ['Contact','State','Meaning'],['J2.1','Low','Below the set threshold.'],['J2.1','Rising edge','Vibration crossed the threshold.'],
    ['J2.2','Open','The white lead has no signal.']),
  ports:[['threshold','R6 · Threshold','Turn clockwise to raise the threshold if the sensor triggers while still.',212,163,32,32],
    ['element','LDT0-028','Flexible sensing element. Keep its free end clear of the enclosure.',153,369,58,65]],
  docs:[grove,['Seeed sensor schematic','https://files.seeedstudio.com/wiki/Grove-Piezo_Vibration_Sensor/res/Gvove-Piezo_Vibration_Sensor.pdf']]
},bank('top','J2 · Grove',
  pin('J2.1','OUT','output','Digital out','Yellow lead. Active high when vibration exceeds the R6 threshold.','OUT','Yellow'),
  pin('J2.2','NC','nc','Open','White lead. Leave disconnected.','NC','White'),
  pin('J2.3','VCC','power','Supply','Red lead. Use 3.3 V for 3.3 V logic or 5 V for 5 V logic.','VCC','Red'),
  pin('J2.4','GND','ground','Return','Black lead. Common return for supply and signal.','GND','Black')),
bank('bottom','J1 · Film',
  pin('J1.L','Film L','film','Left lead','Left contact of the two-wire sensor plug. Keep the original plug orientation.','filmL'),
  pin('J1.R','Film R','film','Right lead','Right contact of the two-wire sensor plug. Use both contacts with the film.','filmR')));

for (const tx of [false,true]) {
  const radio=tx?'FS1000A':'XY-MK-5V';
  const antenna=tx?4:5;
  illustrated(tx?'electronics_433mhz_transmitter':'electronics_433mhz_receiver',{
    name:radio+(tx?' transmitter':' receiver'),header:'433.92 MHz · ASK / OOK',
    summary:tx?'3 pins and ANT pad':'4 pins and ANT pad',
    description:tx?'Find DATA, VCC, GND and the FS1000A antenna pad. Check input direction, supply voltage and logic levels on the 433 MHz transmitter.':
      'Locate both DATA outputs, VCC, GND and the ANT pad on the XY-MK-5V type receiver. Check output voltage before connecting 3.3 V logic.',
    intro:tx?'Face the components with the three pins pointing down. DATA is on the left. The separate antenna pad is in the upper right corner.':
      'Face the components with the four pins pointing down. VCC is on the left. The antenna pad sits near the lower left corner, beside the coil.',
    guide:'Header contacts are numbered from left to right in this drawing. Contact '+antenna+' is a solder pad on the board. Check your revision against the printed labels.',
    warning:tx?'Keep DATA low while idle.':'Treat DATA as a 5 V output.',
    safety:tx?'For this 5 V setup, use a 5 V logic signal or level up a 3.3 V signal with a 74AHCT125. Transmit only where local frequency, power and duty-cycle rules permit.':
      'Use one DATA contact. For a 3.3 V input, use a level shifter such as a 3.3 V SN74LVC1G17 with a 5 V tolerant input.',
    extra:tx?table('Carrier control','DATA switches the carrier on and off. The transmitter does not encode messages.',
      ['Contact','Level','Carrier'],[1,'Low','Off. Hold the input low during reset.'],[1,'High','On. Return low at the end of the pulse.']):
      table('Duplicate outputs','The middle pins share one signal. Noise can produce transitions when the transmitter is idle.',
        ['Contact','Signal','Use'],[2,'DATA','Read here and leave contact 3 open.'],[3,'DATA','Alternatively, read here and leave contact 2 open.']),
    ports:tx?[['resonator','R433 resonator','Frequency reference for the transmitter.',48,128,92,92]]:
      [['tuning','Tuning coil','Factory tuning adjustment. Leave the core in its original position.',136,166,52,52]],
    docs:tx?[['433 MHz transmitter header and supply','https://robu-prod-media.s3.ap-south-1.amazonaws.com/uploads/2016/05/FS1000A-datasheet.pdf'],
      ['TI 74AHCT125 buffer','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf']]:
      [['XY-MK-5V pin table','https://wisbus.nl/wp-content/uploads/2020/08/Arduino-documentation1.pdf#page=92'],
       ['TI SN74LVC1G17 buffer','https://www.ti.com/lit/ds/symlink/sn74lvc1g17.pdf']]
  },bank('top','Separate antenna pad',
    pin(antenna,'ANT','rf',tx?'RF output':'RF input','Solder a straight wire about 17 cm long here for a quarter-wave antenna at 433 MHz.')),
  bank('bottom','Header',
    ...(tx?[pin(1,'DATA','input','Data in','A high level keys the carrier. Avoid a floating input.')]:[]),
    pin(tx?2:1,'VCC','power','5 V in','Use a regulated 5 V rail with a 100 nF bypass capacitor close to the module.'),
    ...(tx?[]:[pin(2,'DATA','output','Data out','Raw demodulated pulses. Shares a signal with contact 3.'),
      pin(3,'DATA','output','Data out','Duplicate of contact 2. Leave open if contact 2 is in use.','DATA2')]),
    pin(tx?3:4,'GND','ground','Return','Common ground for the supply and logic.')));
}

illustrated('electronics_hw069_tm1637',{
  name:'HW-069 TM1637 display',header:'CLK and DIO',summary:'4 digits · 8 brightness levels',face:'BACK AND FRONT',
  description:'Identify CLK, DIO, VCC and GND on the HW-069 four-digit TM1637 display. See the rear header order, 5 V logic requirements and acknowledge signal.',
  intro:'Use the rear view at the top to find the pins. With the header pointing left, CLK is at the top. The front view below shows the same display turned over.',
  guide:'Numbers in this drawing run down the rear header. The TM1637 uses its own two-wire protocol and has no I²C address.',
  warning:'Use 5 V logic at the display.',safety:'For a 3.3 V host, use a bidirectional level shifter with pull-ups on both sides. Check the supply capacity at your intended brightness.',
  ports:[['driver','TM1637','The rear IC scans the four digits and controls brightness.',198,83,45,96],
    ['digits','Front display','Four seven-segment digits with a center colon. The header appears on the right from this side.',47,291,171,89]],
  extra:table('Serial signals','Send the least significant bit first. Release DIO after each byte for the display to acknowledge.',
    ['Contact','Phase','Action'],[2,'Start','DIO falls while CLK is high.'],[1,'Data','Keep DIO stable while CLK is high.'],
    [2,'Acknowledge','The display pulls DIO low for the ninth clock.'],[2,'Stop','DIO rises while CLK is high.']),
  docs:[['TM1637 timing and electrical specifications','https://files.seeedstudio.com/wiki/Grove-4-Digit_Display/res/TM1637_datasheet.pdf']]
},bank('left','Rear header',
  pin(1,'CLK','serial','Clock','Clock input from the host.'),
  pin(2,'DIO','serial','Data','Bidirectional data line. The display drives this line during acknowledge.'),
  pin(3,'VCC','power','5 V in','Regulated supply for the driver and LED segments.'),
  pin(4,'GND','ground','Return','Common return for power and logic.')));

illustrated('electronics_hw104_pam8403',{
  name:'HW-104 PAM8403 amplifier',header:'Stereo · 5 V',summary:'2 bridged speaker outputs',
  description:'Locate all nine HW-104 PAM8403 pads. Check 5 V polarity, left and right analog inputs, signal ground and the two isolated speaker pairs.',
  intro:'Face the chip with OUT on the left. The four speaker pads are on that edge. Power enters at the top right, above the three audio inputs.',
  guide:'Numbers in this drawing run down the left edge first, then down the right. Check the printed signs carefully. The left and right speaker pairs have opposite pad orders.',
  warning:'Both speaker outputs are bridged.',safety:'Never ground a speaker lead or join the negative terminals. Use separate 4 Ω or 8 Ω speakers. The 3 W per channel rating assumes 5 V, 4 Ω and 10% distortion.',
  ports:[['amplifier','PAM8403','Stereo Class D amplifier. Keep speaker wiring away from the low-level inputs.',68,195,130,50]],
  extra:table('Audio paths','Each line input drives its own pair. Use G as the line-level signal reference only.',
    ['Contact','Input','Speaker pads'],[7,'Right','R+ (2) and R− (1)'],[9,'Left','L+ (3) and L− (4)']),
  docs:[['Diodes Incorporated PAM8403 ratings','https://www.diodes.com/part/view/PAM8403']]
},bank('left','Speakers',
  pin(1,'R−','speaker','Right −','Right speaker negative. Connect only to the speaker paired with R+.'),
  pin(2,'R+','speaker','Right +','Right speaker positive. Use with R−.'),
  pin(3,'L+','speaker','Left +','Left speaker positive. Use with L−.'),
  pin(4,'L−','speaker','Left −','Left speaker negative. Connect only to the speaker paired with L+.')),
bank('right','Supply and input',
  pin(5,'5V−','ground','Supply −','Negative supply terminal. Use this pad for the power return.'),
  pin(6,'5V+','power','Supply +','Regulated 5 V input. Allow 2 A for the stereo setup.'),
  pin(7,'R','analog','Right in','Right line-level signal referenced to G.'),
  pin(8,'G','ground','Signal GND','Analog input return for L and R. Keep speaker current off this pad.'),
  pin(9,'L','analog','Left in','Left line-level signal referenced to G.')));

illustrated('electronics_mp3_tf_16p',{
  name:'MP3-TF-16P audio player',header:'UART · 9600 baud',summary:'Stereo DAC · mono speaker',face:'SOCKET SIDE',
  description:'Explore all 16 MP3-TF-16P contacts with the card slot facing down. Locate UART, DAC, speaker, USB, key inputs, ground pins and BUSY.',
  intro:'Face the microSD socket with the card opening at the bottom. Start at the square VCC pad. Count down the left edge from 1 to 8, then up the right edge from 9 to 16.',
  guide:'Speaker names follow the drawing on page 3 of the module datasheet. The table on page 4 swaps SPK1 and SPK2. Use contacts 6 and 8 together and verify markings on your revision.',
  warning:'Keep both speaker pins off ground.',safety:'Use a regulated 3.2–5.0 V supply with headroom for playback peaks. Check the UART voltage before connecting logic. Use the DAC pair for an external stereo amplifier.',
  ports:[['card','microSD socket','Insert the card through the bottom opening with power off.',82,135,113,196]],
  extra:table('Playback controls','The IO pins accept button presses. The two ADKEY inputs use separate resistor networks.',
    ['Contact','Short press','Long press'],[9,'Previous track','Volume down'],[11,'Next track','Volume up'])
},bank('left','Left · 1–8',
  pin(1,'VCC','power','Supply','3.2–5.0 V DC input. The module datasheet gives 4.2 V as typical.',1),
  pin(2,'RX','uart','Receive','Serial input from the host TX. Use compatible logic at 9600 baud, 8N1.',2),
  pin(3,'TX','uart','Transmit','Serial output to the host RX. Check its idle level first.',3),
  pin(4,'DAC_R','analog','Right out','Right audio signal for an external amplifier, referenced to GND.',4),
  pin(5,'DAC_L','analog','Left out','Left audio signal for an external amplifier, referenced to GND.',5),
  pin(6,'SPK1','speaker','Speaker','One side of the mono speaker output. Use with pin 8.',6),
  pin(7,'GND','ground','Return','Power and audio reference between the two speaker outputs.',7),
  pin(8,'SPK2','speaker','Speaker','Other side of the mono speaker output. Use with pin 6.',8)),
bank('right','Right · 16–9',
  pin(16,'BUSY','output','Status','Playback status output. Verify the active level on your module before relying on it.',16),
  pin(15,'USB−','usb','D−','USB data minus. Leave open for microSD playback.',15),
  pin(14,'USB+','usb','D+','USB data plus. Keep supply voltage off this signal.',14),
  pin(13,'ADKEY2','adc','Key bank 2','Second analog key input for resistor-selected commands.',13),
  pin(12,'ADKEY1','adc','Key bank 1','First analog key input for resistor-selected commands.',12),
  pin(11,'IO2','control','Next','Next track or volume up, depending on press duration.',11),
  pin(10,'GND','ground','Return','Second ground contact. Shares the return with pin 7.',10),
  pin(9,'IO1','control','Previous','Previous track or volume down, depending on press duration.',9)));

illustrated('motor_n20_encoder',{
  name:'Pololu 5133 N20 gearmotor',header:'6-pin side connector',summary:'6 V motor · 12 CPR encoder',face:'OUTPUT SHAFT TO THE RIGHT',
  description:'Identify all six Pololu 5133 side connector pins by wire color. Separate the 6 V motor leads from encoder power and quadrature outputs A and B.',
  intro:'With the shaft to the right as drawn, the red M1 wire is at the top and the green encoder ground is at the bottom. The black wire is motor lead M2.',
  guide:'Numbers and colors follow the Pololu side connector and cable. Check the connector orientation before using a third-party cable.',
  warning:'Use a motor driver for M1 and M2.',safety:'The 6 V motor has an estimated stall current of 0.67 A. Avoid stalls. The encoder has its own supply. Its two 10 kΩ pull-ups take A and B to encoder VCC, so match VCC to the receiving logic.',
  ports:[['gearbox','30:1 gearbox','The encoder measures the motor shaft before the reduction gears.',139,161,87,118],
    ['shaft','Output shaft','The slower shaft at the gearbox end.',226,207,41,26]],
  extra:table('Quadrature direction','Count both edges on A and B for 12 counts per motor shaft revolution. The order of the transitions indicates direction.',
    ['Contact','Motor polarity','Leading signal'],[2,'M1 positive relative to M2','B leads A'],[3,'M2 positive relative to M1','A leads B']),
  docs:[['Pololu 5133 motor ratings','https://www.pololu.com/product/5133'],
    ['Pololu connector and quadrature timing','https://www.pololu.com/file/0J1487/pololu-micro-metal-gearmotors-rev-6-1.pdf#page=2']]
},bank('left','Side connector',
  pin(6,'M1','motor','Motor lead','Red wire. Motor terminal marked + under the encoder cover.','M1','Red'),
  pin(5,'M2','motor','Motor lead','Black wire. Second motor driver output. It can change polarity.','M2','Black'),
  pin(4,'VCC','power','Encoder in','Blue wire. The encoder accepts 2.7–18 V. Use 3.3 V with 3.3 V inputs.','VCC','Blue'),
  pin(3,'A','encoder','Channel A','Yellow wire. Digital output in quadrature with channel B.','A','Yellow'),
  pin(2,'B','encoder','Channel B','White wire. Digital output in quadrature with channel A.','B','White'),
  pin(1,'GND','ground','Return','Green wire. Encoder supply return and reference for A and B.','GND','Green')));

module.exports=modules;
