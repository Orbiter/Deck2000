'use strict';

// One connection plan per pair, shared by the device and controller views.
// Each row is a wire (or a labeled cable). Group headings identify its ends.
const DeckWiring = (() => {
  const block = (left, right, ...rows) => ({left, right, rows});
  const wire = (a,b) => [a,b,'signal'];
  const power = (a,b) => [a,b,'power'];
  const ground = (a,b) => [a,b,'ground'];
  const clock = (a,b) => [a,b,'clock'];
  const unsupported = reason => ({reason});
  const piDocs = 'https://www.raspberrypi.com/documentation/';
  const piPower = ['Pi power supplies',piDocs+'computers/getting-started.html'];
  const hosts = {};
  function pi(id, name, amps, usb, camera, display) {
    const zero = id === 'zero2w';
    hosts['electronics_raspberry_pi_'+id] = {
      name, usb, amps, camera, display, pi:true,
      hdmi:zero ? 'Mini HDMI' : ['4b','5'].includes(id) ? 'Micro HDMI · HDMI0' : 'HDMI',
      usbOTG:zero,
      supply:'5 V / '+amps+' A'+(id === '5' ? ' USB-PD' : ''),
      summary:'Linux computer with a 40-pin, 3.3 V GPIO interface. '+(zero ? 'Solder a 2 × 20 header before using GPIO. ' : '')+
        'GPIO numbers use BCM numbering. Pin numbers refer to the physical header.',
      five:'5 V · pin 2', v:'3V3 · pin 1', g:'GND · pin 6', sda:'GPIO2 · pin 3', scl:'GPIO3 · pin 5',
      a:'GPIO18 · pin 12', b:'GPIO23 · pin 16', c:'GPIO24 · pin 18', d:'GPIO25 · pin 22',
      bus:'Enable I²C in raspi-config under Interface Options. Use bus 1. Check a single connected module with i2cdetect -y 1 from i2c-tools.',
      docs:[['GPIO reference',piDocs+'computers/raspberry-pi.html'],piPower]
    };
  }
  pi('4b','Pi 4 B',3,'USB-C','CAMERA','DISPLAY');
  pi('5','Pi 5',5,'USB-C','CAM/DISP1','CAM/DISP1');
  pi('3b','Pi 3 B',2.5,'Micro-USB','CAMERA','DISPLAY');
  pi('2b','Pi 2 B',2.5,'Micro-USB','CAMERA','DISPLAY');
  pi('zero2w','Pi Zero 2 W',2.5,'PWR IN · Micro-USB','CSI');
  hosts.electronics_raspberry_pi_pico2 = {
    name:'Pico 2', usb:'Micro-USB', supply:'5 V USB',
    dcInput:'VSYS · pin 39',
    summary:'RP2350 microcontroller with 3.3 V logic. Solder two 20-pin headers or wire to the pads. Use 3V3 OUT for small sensors. Leave 3V3_EN alone.',
    five:'VBUS · pin 40', v:'3V3 OUT · pin 36', g:'GND · pin 8', sda:'GP4 · pin 6', scl:'GP5 · pin 7',
    a:'GP6 · pin 9', b:'GP7 · pin 10', c:'GP8 · pin 11', d:'GP9 · pin 12', pixelPin:6,
    bus:'In MicroPython use machine.I2C(0, sda=machine.Pin(4), scl=machine.Pin(5), freq=100000). Call scan() on this bus.',
    docs:[['Pico 2 pinout','https://pip-assets.raspberrypi.com/categories/1005-raspberry-pi-pico-2/documents/RP-008301-DS-1-Pico-2-Pinout.pdf']]
  };
  hosts.electronics_esp32_s3_devkitc_1 = {
    name:'ESP32-S3', usb:'USB-to-UART', supply:'5 V Micro-USB',
    dcInput:'5V',
    summary:'Wi-Fi and Bluetooth LE microcontroller with 3.3 V GPIO. Use the USB-to-UART port for initial programming. The numbers printed on the headers are GPIO numbers.',
    v:'3V3', g:'G · GND', sda:'GPIO8', scl:'GPIO9', a:'GPIO4', b:'GPIO5', c:'GPIO6', d:'GPIO7', pixelPin:4,
    bus:'In Arduino include Wire.h and start Wire.begin(8, 9, 100000). Run an I²C scanner with the same pins.',
    docs:[['Espressif pinout','https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html']]
  };
  hosts.electronics_d1_mini_esp8266_usb_c = {
    name:'D1 Mini', usb:'USB-C', supply:'5 V USB',
    dcInput:'5V',
    summary:'ESP8266 Wi-Fi controller with 3.3 V GPIO. Solder the two header rows. Use the D labels on the board or the corresponding GPIO numbers in firmware.',
    v:'3V3', g:'GND', sda:'D2 · GPIO4', scl:'D1 · GPIO5',
    a:'D5 · GPIO14', b:'D6 · GPIO12', c:'D7 · GPIO13', d:'D2 · GPIO4', pixelPin:14,
    bus:'In Arduino include Wire.h and start Wire.begin(D2, D1). Set Wire.setClock(100000) and run an I²C scanner.',
    docs:[['D1 pinout','https://docs.wemos.cc/en/latest/d1/d1_mini_3.1.0.html']]
  };

  // Only for low-current 5 V breakouts and USB-powered controllers.
  function sensorPower(h) {
    return [power('VCC',h.five || 'External 5 V'),ground('GND',h.five ? h.g : h.g+' and supply −')];
  }

  function bus(h,voltage='VCC') {
    return [power(voltage,h.v),ground('GND',h.g),wire('SDA',h.sda),clock('SCL',h.scl)];
  }
  const i2c = 'Use one set of suitable bus pull-ups to 3.3 V. Check the breakout for built-in resistors before adding any. Use 7-bit addresses.';
  const devices = {};
  devices.electronics_mb102_breadboard = {
    name:'MB-102 mini breadboard', type:'Passive · 2.54 mm pitch',
    summary:'400 solderless contacts. Each of the 30 rows connects A–E together and F–J separately. The four side rails run lengthwise. Try a red LED on the 3.3 V rail without code.',
    connect:h=>({
      caution:'Use only the controller’s 3.3 V and GND for this test. Keep the 1 kΩ resistor in series with the LED. Route motor and LED panel power off the breadboard.',
      blocks:[
        block(h.name,'Left rails',power(h.v,'Red +'),ground(h.g,'Blue −')),
        block('Jumper from','To hole',power('Left red +','A1'),ground('Left blue −','A6')),
        block('Component','Holes',wire('1 kΩ resistor','B1 to B5'),wire('Red LED · long leg','C5'),wire('Short leg · flat side','C6'))
      ],
      steps:[
        'Start with the board empty and row 1 at the top. In continuity mode, check that A1 connects to E1. F1 and A2 should each be isolated from A1.',
        'Check each left rail for continuity between the two holes you plan to use. Red and blue must be isolated. The right pair stays unused.',
        'Wire the rails and jumpers using separate holes on each rail. Fit the resistor and LED. B5 connects to C5 through the clip under row 5. C6 returns to ground through A6.',
        'Power the controller over USB. The red LED should light steadily. If it stays dark, disconnect power and check the LED polarity, row numbers and rail connections.'
      ],
      docs:[['Breadboard layout','https://learn.adafruit.com/breadboards-for-beginners?view=all']]
    })
  };
  devices.electronics_ina219 = {
    name:'INA219', type:'I²C · 0x40',
    summary:'Measures DC current, bus voltage and power in the positive supply lead. The Adafruit #904 has a 0.1 Ω shunt, a 0–26 V bus range and a maximum measurement range of ±3.2 A. Use 3.3 V for logic.',
    connect:h=>({
      caution:'VIN+ and VIN− are the two ends of the shunt. Both go in the positive lead. Connecting VIN− to supply ground would short the supply. Keep the load voltage off VCC and GPIO.',
      blocks:[
        block('INA219 logic',h.name,...bus(h)),
        block('Load circuit','Connect to',power('Supply +','VIN+ on INA219'),power('VIN− on INA219','Load +'),
          ground('Supply −','Load −'),ground('Supply −','INA219 GND'))
      ],
      steps:[
        'Use the four logic pads or one STEMMA QT cable. For the load, use the screw terminals. With the header row at the bottom, VIN+ is on the right and VIN− on the left.',
        'For a first test, use a current-limited 5 V DC supply and a 100 Ω resistor rated at least 0.5 W as the load. Leave the load supply off while setting up I²C.',
        h.bus+' Expect 0x40 with both address jumpers open. If a PCA9685 already uses 0x40, switch off and bridge only A0 on the back of the INA219 for 0x41.',
        'Initialize the INA219 driver at the chosen address for a 0.1 Ω shunt. Switch on the test supply. Expect about 5 V, 50 mA and 0.25 W. If current is negative, switch off and check the sense lead direction.'
      ],
      docs:[['Board wiring and calibration','https://learn.adafruit.com/adafruit-ina219-current-sensor-breakout?view=all'],
        ['INA219 specifications','https://www.ti.com/product/INA219']]
    })
  };
  devices.electronics_mpu6050_gy521 = {
    name:'GY-521', type:'I²C · 0x68',
    summary:'MPU-6050 six-axis IMU with a three-axis accelerometer (±2 to ±16 g) and gyroscope (±250 to ±2000 °/s). This Addicore breakout regulates a 5 V input on board.',
    connect:h=>({
      caution:'Use 5 V only on the regulated module’s VCC. Connect power and ground first. With SDA and SCL disconnected from the host, verify both idle at 3.3 V. Switch off again before wiring data. A 5 V bus needs a bidirectional I²C level shifter.',
      blocks:[block('GY-521',h.name,...sensorPower(h),
        wire('SDA',h.sda),clock('SCL',h.scl),ground('AD0','GND'))],
      steps:['Leave XDA, XCL and INT open for polling. The board has pull-ups. AD0 low selects 0x68. A logic high selects 0x69.',
        h.bus,'Look for 0x68, then initialize the MPU6050 driver to wake the chip. Hold it still on a level surface. Acceleration should total about 1 g and rotation should settle near zero.'],
      docs:[['Address selection','https://learn.adafruit.com/mpu6050-6-dof-accelerometer-and-gyro/pinouts']]
    })
  };
  devices.electronics_vl53l0x = {
    name:'VL53L0X', type:'I²C · 0x29',
    summary:'Measures distance by timing reflected infrared light. The six-pin V2 carrier includes a regulator and I²C level shifting. Use 3.3 V at VIN.',
    connect:h=>({
      blocks:[block('VL53L0X',h.name,...bus(h,'VIN'))],
      steps:['Leave GPIO1 and XSHUT open for one sensor. Keep the optical windows clear and remove the shipping film. '+i2c,
        h.bus,'Expect 0x29. Initialize a VL53L0X driver and read millimeters while moving a flat target. Multiple sensors start at the same address. Enable them one at a time with XSHUT and assign separate addresses after each reset.'],
      docs:[['Sensor datasheet','https://www.st.com/resource/en/datasheet/vl53l0x.pdf']]
    })
  };
  devices.display_ssd1306_096 = {
    name:'SSD1306', type:'I²C · 3.3 V',
    summary:'Monochrome 128 × 64 OLED for status text and graphics. The SBC-OLED01 accepts 3.3–5 V power and uses 3.3 V logic.',
    connect:h=>({
      blocks:[block('OLED',h.name,...bus(h))],
      steps:['Match the labels. Some four-pin OLEDs swap VCC and GND. '+i2c,h.bus,
        'Use the detected address, usually 0x3C or 0x3D. Select SSD1306 and 128 × 64 in the driver. Clear the buffer, draw text and send the buffer to the display.'],
      docs:[['SSD1306 setup','https://learn.adafruit.com/monochrome-oled-breakouts/circuitpython-usage']]
    })
  };
  devices.electronics_hc_sr04 = {
    name:'HC-SR04', type:'Pulse · 5 V',
    summary:'Sends a 40 kHz burst and returns the round-trip time as a pulse. TRIG is an input. ECHO is a 5 V output.',
    connect:h=>({
      caution:'Build the voltage divider before connecting ECHO. Direct 5 V can damage the controller. The two resistors meet at the input pin.',
      blocks:[block('HC-SR04',h.name,...sensorPower(h),
        wire('TRIG',h.a),wire('ECHO → 330 Ω',h.b),ground(h.b,'470 Ω → GND'))],
      steps:['Use 1% resistors. The junction should reach about 2.94 V when ECHO is high. Configure TRIG as an output initially low and the junction as an input.',
        'Drive TRIG high for 10 µs, then low. Time the high pulse on ECHO with a 30 ms timeout. Wait at least 60 ms between measurements.',
        'Divide microseconds by 58 for centimeters. A flat target 20 cm away should give about 1160 µs. Treat a timeout as a missing reading.'],
      docs:[['Echo divider','https://gpiozero.readthedocs.io/en/stable/api_input.html#distancesensor-hc-sr04'],['Timing','https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf']]
    })
  };
  const displayDocs = ['Display installation',piDocs+'accessories/touch-display-2.html'];
  for (const [size,count] of [['8x8',64],['16x16',256],['8x32',256]]) {
    const name = 'WS2812B '+size.replace('x','×');
    const amps = (count*.06).toFixed(2);
    devices['display_ws2812b_'+size] = {
      name, type:'5 V · 800 kHz',
      summary:count+' individually addressable RGB LEDs. At 60 mA per pixel, full white could draw '+amps+' A. This is a planning estimate. Check your panel and limit brightness.',
      connect:h=>({
        caution:'Use a separate current-limited 5 V DC supply. Never feed the matrix through the controller or a breadboard. Fuse each supply branch for its wire and connector rating. Use multiple rated feeds from the same supply for high currents. Do not assume one pigtail can carry '+amps+' A.',
        blocks:[
          block('External 5 V',name,power('Fused +5 V','+5 V · power pair'),ground('Supply −','GND · power pair')),
          block('Common supply','74AHCT125',power('+5 V','14 · VCC'),ground('Supply −','7 · GND'),
            ground('Supply −','1 · 1OE'),power('+5 V','4, 10, 13 · OE'),ground('Supply −','5, 9, 12 · inputs')),
          block(h.name,'Buffer / ground',ground(h.g,'Supply −'),wire(h.pi?'GPIO10 · pin 19':h.a,'2 · 1A')),
          block('Buffer output','Matrix input',wire('3 · 1Y → 330 Ω','DIN · data in'),ground('Common GND','GND · input'))
        ],
        steps:[
          'With power off, find DIN by the arrow pointing into the panel. Check +5 V and GND by label. Use the center power pair after confirming polarity. Insulate unused power leads and leave DOUT open.',
          'Use a 14-pin 74AHCT125 to raise the 3.3 V data signal to 5 V. Leave outputs 6, 8 and 11 open. Place 100 nF between pins 14 and 7, a 10 kΩ pull-down from pin 2 to ground and the 330 Ω resistor close to DIN.',
          'Fit 1000 µF rated 10 V across the panel input, negative stripe to GND. Connect ground first. Verify 5 V and polarity before attaching the panel. Power the matrix and buffer before sending data.',
          h.pi ? 'Enable SPI0 and install Blinka and adafruit-circuitpython-neopixel-spi. Reserve SPI0 for this panel. Only MOSI is wired.'+
            (count===256?' For 256 pixels allow an SPI transfer buffer of at least 8192 bytes. Check /sys/module/spidev/parameters/bufsiz if the data breaks up.':'') :
            'Run the test in MicroPython with the neopixel module. The example uses GPIO numbers and 800 kHz timing.',
          'Expect one dim red LED at the input end. Move the index from 0 to 1 to check direction. Map row turns on your actual panel before sending graphics. Swap red and green in software if the color order differs.'
        ],
        example:{
          title:h.pi?'First pixel · Python':'First pixel · MicroPython',
          code:(h.pi ? ['import board','import neopixel_spi','pixels = neopixel_spi.NeoPixel_SPI(',
            '    board.SPI(), '+count+',','    auto_write=False',')'] :
            ['from machine import Pin','import neopixel','pixels = neopixel.NeoPixel(','    Pin('+h.pixelPin+', Pin.OUT), '+count,')'])
            .concat(['pixels.fill((0, 0, 0))','pixels[0] = (16, 0, 0)',h.pi?'pixels.show()':'pixels.write()']).join('\n')
        },
        docs:[['Power sizing','https://learn.adafruit.com/adafruit-neopixel-uberguide/powering-neopixels'],
          ['Wiring precautions','https://learn.adafruit.com/adafruit-neopixel-uberguide/best-practices'],
          ['Buffer pins','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf'],
          h.pi?['NeoPixel SPI','https://docs.circuitpython.org/projects/neopixel_spi/en/latest/examples.html']:
            ['MicroPython NeoPixel','https://docs.micropython.org/en/latest/library/neopixel.html']]
      })
    };
  }
  devices.display_hdmi_9inch_pcb800168 = {
    name:'9″ HDMI touch kit', type:'HDMI · USB touch',
    summary:'The full kit uses HDMI for video and USB for touch. The LCD driver needs its own 5 V, 2 A supply. The touch-only option contains no LCD or HDMI board.',
    connect(h) {
      if (!h.pi) return unsupported(h.name+' has no native HDMI output for this kit. Use a Raspberry Pi computer or PC with HDMI and a USB host port. The 50-pin ribbon requires the matched LCD driver.');
      return {
        caution:'Check that the driver is marked PCB800168 and matched to the panel. Use its Micro-USB input for power. Leave the 4-pin power extension unused. Keep the LCD and touch ribbons off GPIO and DSI.',
        blocks:[
          block('PCB800168','LCD kit',wire('6 · 50-pin TTL','Wide LCD ribbon'),
            power('5 · Backlight','Matching LED plug'),wire('1 · Buttons','Keypad harness')),
          block('PCB800168','Source',power('3 · Micro-USB','Separate 5 V / 2 A'),wire('2 · HDMI IN',h.name+' · '+h.hdmi)),
          block('Touch controller','Connect to',wire('4-wire input','Narrow touch tail'),
            wire('USB lead',h.usbOTG?'USB via OTG adapter':h.name+' · USB-A'))
        ],
        steps:[
          'Check the options in your order. For an LCD-only kit, omit the touch connections. Match the wide ribbon contacts to the open latch and close it squarely. Use the supplied backlight and button plugs only where they match.',
          'Connect the thin touch tail through the supplied extension to the separate USB touch board. Check connector markings before insertion. The LCD board’s Micro-USB socket carries power.',
          h.usbOTG ? 'Plug a Micro-USB OTG adapter into USB on the Zero. Reserve PWR IN for the Pi supply. Use a powered hub for additional devices.' : 'Plug the touch board’s USB cable into a host port on the Pi.',
          'Connect HDMI before booting. Power the LCD board, select HDMI with the keypad, then start the Pi. Check the desktop using a mode the display offers. Tap each corner. If the image works but touch does not, check for the controller with lsusb and confirm its Linux driver and calibration.'
        ],
        docs:[['Kit wiring','https://ae-pic-a1.aliexpress-media.com/kf/S57d4f40585fd4421b1e7e6b7069b7e81U.jpg'],
          ['PCB800168 ports','https://ae-pic-a1.aliexpress-media.com/kf/S080eef3f58ba40f6bd774c0bd46ed139O.jpg']]
      };
    }
  };
  for (const size of [5,7]) {
    devices['display_raspberry_pi_touch_2_'+size+'inch'] = {
      name:size+'″ Touch Display 2', type:'DSI · 5 V',
      summary:'The '+size+'″ portrait panel sends touch data and receives video through one DSI cable. The supplied power lead takes 5 V from the Pi header.',
      connect:h=>{
        if (!h.display) return unsupported(h.name+' has no DSI display socket. Use a Pi 2 B, 3 B, 4 B or 5. The Zero camera connector cannot drive this panel.');
        const mini = h.display === 'CAM/DISP1';
        return {
          blocks:[block('Display',h.name,wire('DSI · 15 pins',h.display+(mini?' · 22 pins':' · 15 pins')),
            power('J1 · red','5 V · pin 2'),ground('J1 · black','GND · pin 6'))],
          steps:['Use the supplied '+(mini?'15-to-22':'15-to-15')+' pin display ribbon. Lift each latch gently. At the panel, face the contacts away from the back of the display. At the Pi, face them toward the Ethernet and USB-A ports. Seat squarely and close both latches.',
            'Attach the small power plug to J1. The other plug spans pins 2, 4 and 6 with its empty middle over pin 4.',
            'Boot current Raspberry Pi OS. Check that the desktop appears and tapping moves the pointer. Set rotation in the screen configuration if needed.'],
          docs:[displayDocs]
        };
      }
    };
  }
  devices.electronics_ov5647_wide = {
    name:'OV5647', type:'CSI-2 · ribbon',
    summary:'5 MP camera for a Raspberry Pi CSI port. The ribbon supplies power and carries control signals and image data.',
    connect:h=>{
      if (!h.camera) return unsupported(h.name+' lacks a CSI camera port. Use a Raspberry Pi computer with a CSI socket, including the Zero 2 W.');
      const mini = h.camera !== 'CAMERA';
      return {
        blocks:[block('Camera',h.name,wire('CSI · 15 pins',h.camera+(mini?' · 22 pins':' · 15 pins')))],
        steps:['Use a '+(mini?'15-to-22':'15-to-15')+' pin camera ribbon. Open both latches. Align the exposed contacts with the connector contacts. On the Pi the contacts face away from the latch.',
          'Seat both ends straight, close the latches and leave a loose bend for camera movement. No separate power wire is needed.',
          'Boot Raspberry Pi OS and run rpicam-hello --list-cameras. Look for ov5647. Test with rpicam-still -o test.jpg. If undetected, check the cable with power off and check the vendor’s overlay instructions.'],
        docs:[['Camera installation','https://www.raspberrypi.com/quickstart/raspberry-pi-camera-module-3/']]
      };
    }
  };
  devices.electronics_esp32_2432s028r = {
    name:'ESP32 TFT', type:'USB · 3.3 V I²C',
    summary:'The onboard ESP32 drives the 240 × 320 TFT and resistive touch panel. To use it as a second screen, run firmware on it that draws incoming data.',
    connect:h=>({
      caution:'Check the CN1 labels. If GPIO22 is marked NC, this hookup requires a different revision. Keep both boards on their own USB power. Leave the CN1 power pin open.',
      blocks:[block('ESP32 TFT',h.name,ground('CN1 · GND',h.g),wire('CN1 · GPIO27',h.sda),clock('CN1 · GPIO22',h.scl)),
        block('Power','Supply',power('TFT USB','5 V USB'))],
      steps:['First upload a working display demo for your board over USB. GPIO21 drives the backlight on the reference board.',
        'For this example, configure the display ESP32 as an I²C target at 0x42 using SDA 27 and SCL 22. Buffer incoming bytes in onReceive and draw them as text in the main loop. '+i2c,
        h.bus,'Check for 0x42, then send the bytes for “Hello” in one write. This custom protocol requires firmware on both ends.'],
      docs:[['CYD pinout','https://randomnerdtutorials.com/esp32-cheap-yellow-display-cyd-pinout-esp32-2432s028r/'],['ESP32 I²C target','https://docs.espressif.com/projects/arduino-esp32/en/latest/api/i2c.html']]
    })
  };

  const servoDocs = ['Servo power','https://learn.adafruit.com/16-channel-pwm-servo-driver/hooking-it-up'];
  const servoCaution = 'Size a separate regulated supply for simultaneous servo stall current. Join grounds. Never run the motor from GPIO or the controller’s 3V3 rail.';
  devices.electronics_pca9685 = {
    name:'PCA9685', type:'I²C · 0x40',
    summary:'16 channels of 12-bit PWM at one shared frequency. VCC powers the logic. V+ on the terminal block supplies the servos.',
    connect:h=>({
      caution:servoCaution,
      blocks:[block('PCA9685',h.name,...bus(h)),block('Terminal block','Servo supply',power('V+','5 V for SG90'),ground('GND','Supply −')),
        block('Channel 0','SG90',wire('PWM','Orange · signal'),power('V+','Red · power'),ground('GND','Brown · GND'))],
      steps:['Start with one unloaded servo. Keep the address jumpers open and leave OE open on the Adafruit #815. '+i2c,
        h.bus,'Check for 0x40. Set the PCA9685 to 50 Hz and channel 0 to a 1.5 ms pulse (about 307 of 4096 counts). Apply servo power and check the center position.'],
      docs:[servoDocs,['Driver pins','https://learn.adafruit.com/16-channel-pwm-servo-driver/pinouts']]
    })
  };
  devices.motor_sg90 = {
    name:'SG90', type:'50 Hz · 4.8–5 V',
    summary:'Position servo with three leads. Pulse duration sets the angle. A 1.5 ms pulse every 20 ms commands the approximate center.',
    connect:h=>({
      caution:servoCaution,
      blocks:[block('SG90',h.name+' / supply',power('Red · power','4.8–5 V supply'),ground('Brown · GND',h.g+' and supply −'),wire('Orange · signal',h.a))],
      steps:['Check wire colors and confirm the servo accepts a 3.3 V signal. Use a 3.3-to-5 V logic buffer if required.',
        'Remove the horn for the first test. Set a steady 50 Hz pulse train at 1.5 ms high, then apply servo power. Try 1.4 and 1.6 ms. Stop if it binds or buzzes.',
        'Center the shaft before fitting the horn with power off. Use the PCA9685 guide for multiple servos or if software timing causes jitter.'],
      docs:[servoDocs]
    })
  };

  devices.motor_rds3218 = {
    name:'RDS3218', type:'Robot servo · 4.8–6.8 V',
    summary:'180° PWM joint servo. The short U holds the case. The long U links the 25T drive disc to the opposite support. The reference version draws 1.6 A at stall on 5 V and 2.5 A on 6.8 V. Check the travel and current of your version.',
    connect:h=>({
      caution:servoCaution+' Use a dedicated 5 V, 3 A supply for one reference servo. Keep motor current out of the breadboard.',
      blocks:[block('RDS3218',h.name+' / supply',
        wire('Orange · PWM',h.a),power('Red · power','External 5 V +'),ground('Brown · GND',h.g+' and supply −'))],
      steps:[
        'Confirm the connector order. Some versions use white for signal and black for ground. Check that the input accepts 3.3 V logic before connecting GPIO. Use a 3.3-to-5 V logic buffer if required.',
        'Leave the long U off. Set '+h.a+' to 50 Hz with 1500 µs high. Apply servo power, check centering, then try 1450 and 1550 µs. Return to center and switch off.',
        'Fit both discs and the moving U using the kit hardware. Test small steps without load. Stop if the linkage binds or buzzes. The 500–2500 µs specification covers different 180° and 270° versions. Establish safe limits for the fitted arm.'
      ],
      docs:[['Kit specifications','https://aifitlab.com/products/dsservo-rds3218-servo-motor'],
        ['Lead colors and timing','https://kitsguru.com/products/rds3218-180-degree-servo-motor'],servoDocs]
    })
  };

  const driverDocs = ['DRV8833 limits','https://www.ti.com/lit/ds/symlink/drv8833.pdf'];
  const n20Docs = ['Pololu pinout','https://www.pololu.com/file/0J1487/pololu-micro-metal-gearmotors-rev-6-1.pdf#page=2'];
  function drive(h, motor, voltage, encoder=false, dual=false) {
    const blocks = [
      block('DRV8833',h.name+' / supply',power('VCC · VM',voltage),ground('GND',h.g+' and supply −'),
        wire('IN1',h.a),wire('IN2',h.b),...(dual?[wire('IN3',h.c),wire('IN4',h.d)]:[])),
      block('DRV8833',motor,wire('OUT1',encoder?'1 · red M1':'Motor A +'),wire('OUT2',encoder?'2 · black M2':'Motor A −'),
        ...(dual?[wire('OUT3','Motor B +'),wire('OUT4','Motor B −')]:[]))
    ];
    if (encoder) blocks.push(block('Encoder',h.name,power('3 · blue VCC',h.v),ground('6 · green GND',h.g),
      wire('4 · yellow A',h.c),wire('5 · white B',h.d)));
    const steps = [
      'Use the DRV8833 breakout shown in Helpers. Check EEP (nSLEEP). Leave it open if already pulled high. If unconnected on your revision, tie it to '+h.v+'. Leave ULT (fault) open.',
      'Lift the wheels. Start with all inputs low. Apply motor power. Pulse IN1 with IN2 low for forward. Set both low to coast. Stop before swapping the inputs for reverse.'+
        (dual?' IN3 and IN4 do the same for motor B.':' Leave OUT3 and OUT4 disconnected.'),
    ];
    if (encoder) steps.push('Use the Pololu cable. Black is a motor lead. Green is encoder ground. Set A and B as inputs and count both edges on both channels. Expect 12 counts per motor revolution, about 358 per output turn.');
    if ((dual || encoder) && h.d===h.sda) steps.push('D2 is also SDA. This example reserves it for the motor circuit. Disconnect other I²C devices first.');
    return {blocks,steps,docs:encoder?[driverDocs,n20Docs]:[driverDocs],
      caution:'Use a separate motor supply. Check winding voltage and stall current against the supply and the breakout’s thermal and current limits. Never connect motor leads to GPIO.'};
  }
  devices.electronics_drv8833 = {
    name:'DRV8833', type:'Dual H-bridge',
    summary:'Drives two brushed DC motors. The chip accepts 2.7–10.8 V at VM and 3.3 V control signals. Continuous current depends on the package, board and cooling.',
    connect:h=>drive(h,'DC motors','Motor supply +',false,true)
  };
  devices.electronics_l9110s = {
    name:'L9110S', type:'Dual H-bridge',
    summary:'Controls speed and direction on two brushed DC motors. Each motor has its own L9110S chip and two control inputs. Both channels share one supply.',
    connect:h=>({
      caution:'Check the exact chips and each motor’s stall current. SunFounder lists 2.5–12 V and 800 mA per channel. UMW specifies 2.2–6.5 V and a maximum of 200 mA at 5 V. Use a separate regulated 5 V supply and small 5 V motors within the verified limits.',
      blocks:[
        block('External 5 V','Connect to',power('Supply +','L9110S VCC'),power('Supply +','74AHCT125 · 14'),
          ground('Supply −','L9110S GND'),ground('Supply −',h.g),ground('Supply −','74AHCT125 · 7'),
          ground('Supply −','OE · 1, 4, 10, 13')),
        block(h.name,'74AHCT125 inputs',wire(h.a,'1A · pin 2'),wire(h.b,'2A · pin 5'),
          wire(h.c,'3A · pin 9'),wire(h.d,'4A · pin 12')),
        block('74AHCT125 outputs','L9110S header',wire('1Y · pin 3','A-1A'),wire('2Y · pin 6','A-1B'),
          wire('3Y · pin 8','B-1A'),wire('4Y · pin 11','B-1B')),
        block('Screw terminals','Motor leads',wire('A · left pair','Both wires of A'),wire('B · right pair','Both wires of B'))
      ],
      steps:[
        'Face the wire openings toward you. Read the rear header from left to right as A-1B, A-1A, VCC, GND, B-1B, B-1A. Check the printed labels on your board.',
        'Use a 14-pin 74AHCT125 to raise 3.3 V GPIO signals to 5 V. The UMW chip needs at least 3.5 V for HIGH at 5 V. Fit 100 nF between pins 14 and 7 and a separate 10 kΩ pull-down from each buffer input to ground.',
        ...(h.d===h.sda ? ['This setup uses D2 for B-1B. Disconnect other devices using D2 as I²C SDA first.'] : []),
        'Lift the wheels. Set all four GPIO outputs LOW before switching on the 5 V motor supply. Pulse '+h.a+' HIGH briefly and return it LOW. Only motor A should turn. Once stopped, pulse '+h.b+' to reverse.',
        'Repeat with '+h.c+' and '+h.d+' for B. For speed control, apply PWM to one input and hold its partner LOW. Bring both LOW to stop.'
      ],
      docs:[['Board pinout','https://docs.sunfounder.com/projects/3in1-kit-r4/en/latest/components/component_l9110s.html'],
        ['UMW limits','https://www.umw-ic.com/static/pdf/687c9503079cc3e6e3b6dccacc2c7d0e.pdf'],
        ['Buffer pinout','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf']]
    })
  };
  devices.motor_n20 = {
    name:'N20', type:'Brushed DC',
    summary:'Two-terminal gearmotor without feedback. N20 specifies the form factor. Check the winding label. This example uses a 6 V motor through one DRV8833 bridge.',
    connect:h=>drive(h,'N20','6 V supply +')
  };
  devices.motor_n20_encoder = {
    name:'N20 + encoder', type:'6 V · quadrature',
    summary:'Pololu #5133 draws 70 mA unloaded at 6 V, with 0.67 A estimated stall current. The encoder has a separate supply and two digital outputs pulled up to that supply.',
    connect:h=>drive(h,'Pololu #5133','6 V supply +',true)
  };
  devices.motor_tt_dual_shaft = {
    name:'TT motor', type:'Brushed DC',
    summary:'Both shafts turn together from one DC motor. The TGP01D-A130 12215-48 winding is rated 3 V, 0.45 A at stall. Other TT windings differ.',
    connect:h=>drive(h,'TT · 12215-48','3 V supply +')
  };
  const batteryDocs = ['Cell safety','https://www.cpsc.gov/Newsroom/News-Releases/2021/CPSC-Issues-Consumer-Safety-Warning-Serious-Injury-or-Death-Can-Occur-if-Lithium-Ion-Battery-Cells-Are-Separated-from-Battery-Packs-and-Used-to-Power-Devices'];
  const batterySafety = 'Use a properly protected, assembled battery system approved for this board. Avoid loose or salvaged cells. Verify polarity, charge current and protection with the manufacturer. Never charge unattended.';
  const pico = 'electronics_raspberry_pi_pico2';
  devices.electronics_kcd1 = {
    name:'KCD1-101', type:'SPST · ON/OFF',
    summary:'Two-terminal, non-illuminated rocker that stays in position. Press I to close the contact or O to open it. Your controller can read the switch to enable a feature or request shutdown.',
    connect:h=>({
      caution:'This example reads a 3.3 V input. It leaves controller power on. Keep both tabs isolated from other circuits. Daier lists 6 A at 250 V AC and 10 A at 125 V AC. Check for an explicit DC rating before switching a DC load.',
      blocks:[block('KCD1-101',h.name,wire('Either tab',h.a),ground('Other tab',h.g))],
      steps:[
        'Use the two plain 4.8 mm tabs. Before wiring, test continuity across them with a meter. Expect continuity at I and an open circuit at O. The tabs are interchangeable.',
        'Start at O. Configure '+h.a+' as an input with its internal pull-up enabled. Never set it as an output. The pull-up supplies the signal, so no power wire is needed.',
        'Read the input while flipping the rocker. Expect HIGH at O and LOW at I. Wait for a stable reading before acting on a change.'
      ]
    })
  };
  devices.electronics_usb_a_2_wire = {
    name:'USB-A power socket', type:'5 V · Power only', preferred:pico,
    summary:'Two-wire USB 2.0 Type-A outlet for a regulated 5 V supply. Red carries VBUS and black is ground. No USB data, programming or power negotiation.',
    connect(h) {
      if (h.pi) return unsupported(h.name+' calls for '+h.supply+'. The socket has no verified current rating for this load. Use a Pi-rated power supply directly. Select Pico 2 for a low-power wiring example.');
      const plug = h.usb === 'USB-C' ? 'USB-C' : 'Micro-B';
      return {
        supply:'5 V through the panel socket',
        caution:'This is a passive outlet. Use a protected, current-limited 5 V source. Check the socket, leads and cable ratings against peak load current. No current limit is specified for the pictured socket. Never connect raw battery voltage or a second USB supply.',
        blocks:[
          block('Regulated supply','Socket leads',power('+5 V','Red · VBUS'),ground('Ground','Black · GND')),
          block('Panel socket',h.name,power('USB-A plug',h.usb==='USB-to-UART' ? 'Micro-B · USB-to-UART' : h.usb))
        ],
        steps:[
          'With power off, use a USB-A breakout and a continuity meter to confirm red goes to VBUS and black to GND. Check for shorts. Leave D+ and D− disconnected.',
          'Insulate the wire joints and secure the cable. Power the empty socket. Measure VBUS against GND on the breakout and confirm about +5 V before connecting the controller.',
          'Switch off and replace the breakout with a USB-A to '+plug+' cable. Connect it to the '+h.usb+' port. Turn on and check that a previously loaded blink program runs. Use a computer and data cable for programming.'
        ],
        docs:[['Two-wire socket','https://www.adafruit.com/product/6072']]
      };
    }
  };
  devices.electronics_usb_c_pd_trigger = {
    name:'HUSB238', type:'USB PD · I²C 0x08',
    summary:'Requests 5, 9, 12, 15, 18 or 20 V from a USB-C Power Delivery charger. The screw terminals supply the negotiated voltage. Use the switches alone or monitor the supply over I²C.',
    connect:h=>({
      caution:'With all switches OFF, Adafruit #5991 requests the highest available voltage, up to 20 V. Power the controller separately. Never connect the output terminals to GPIO or the controller’s power rails.',
      blocks:[
        block('PD charger','HUSB238',power('USB-C cable','USB-C input')),
        block('Screw terminals','DC voltmeter',power('+ · left','Red · V'),ground('− · right','Black · COM')),
        block('Optional STEMMA QT',h.name,ground('GND · black',h.g),power('VIN · red',h.v),
          wire('SDA · blue',h.sda),clock('SCL · yellow',h.scl))
      ],
      steps:[
        'Unplug the charger and disconnect the load before any voltage change. With USB-C at the top, move only the 5 V switch toward ON. Leave D+, D− and the OFF pads open.',
        'Set the meter to DC volts and connect it as shown. Plug in the PD charger. Check for about +5 V. Repeat this check after any switch, charger or cable change.',
        'For standalone use, unplug the charger before replacing the meter with a compatible load. Check the charger profile and cable rating. The closed ISET jumper requests 1.25 A. Check your load’s current draw before connecting it.',
        'For I²C monitoring, leave the meter attached and the load disconnected. With both supplies off, wire the four-pin cable as shown. Power the controller and reconnect the PD charger.',
        h.bus+' Look for 0x08. Read the negotiated voltage with the HUSB238 library and compare it with the meter. The switches set the startup request before software takes control.'
      ],
      docs:[['Switch settings','https://learn.adafruit.com/adafruit-usb-type-c-power-delivery-switchable-breakout/pinouts'],
        ['Wiring and code','https://learn.adafruit.com/adafruit-usb-type-c-power-delivery-switchable-breakout?view=all']]
    })
  };
  const buckDocs = ['Pololu #2851','https://www.pololu.com/product/2851'];
  const packDocs = ['LiPo safety','https://genstattu.com/blog/lipo-lithium-battery-safety-guide'];
  function fiveVoltPath(pack) {
    return h => {
      if (h.pi && h.amps === 5) return unsupported('This 5 V path has no USB-PD negotiation or guaranteed 5 A margin. Use the recommended Pi 5 supply.');
      const buck = 'D24V50F5';
      const source = pack ? 'Fused 2S cutoff' : '12 V bench supply';
      const blocks = [
        block(source,buck,power('OUT+','VIN'),ground('OUT−','GND · input')),
        block(buck,'DC meter',power('VOUT','V · red'),ground('GND · output','COM'))
      ];
      if (pack) blocks.unshift(block('2S discharge plug','Protected harness',power('Pack +','BAT+'),ground('Pack −','BAT−')));
      if (h.pi) {
        blocks.push(block(buck,'Rated 5 V USB source adapter',power('VOUT','IN+'),ground('GND · output','IN−')),
          block('USB adapter',h.name,power('5 V cable',h.usb)));
      } else {
        blocks.push(block(buck,h.name,power('VOUT',h.dcInput),ground('GND · output',h.g)));
      }
      return {
        supply:'Regulated 5 V via '+(h.pi?h.usb:h.dcInput),
        caution:(pack?'Use a compatible assembled harness with a fuse close to the pack, a disconnect and a two-cell low-voltage cutoff. Never connect the pack directly to a controller. ':'')+
          'Leave EN disconnected. It is pulled toward VIN. Keep raw voltage off the GPIO and disconnect other power sources.',
        blocks,
        steps:[
          ...(pack?['Check the label, connector polarity and current rating. The balance plug stays off the load. Remove the pack for supervised charging with a suitable 2S balance charger. Never use a 1S charger or a damaged pack.']:[]),
          'Test the regulator first on a current-limited bench supply. Facing the components, the bottom pads read EN, VIN, GND, GND, VOUT from left to right. Both grounds are common.',
          'Measure VOUT against GND before attaching anything. Expect +5 V. Test with a dummy load matching the peak demand. Check temperature and the voltage at the far end of the cable.',
          (pack?'Allow for input sag and converter losses. Confirm the full current path, including the cutoff, connector and cable. ':'')+
            'At high load allow up to 1.5 V above the output. The regulator lockout cannot protect individual cells.',
          h.pi?'Use a compliant 5 V USB source adapter and cable rated for at least '+h.amps+' A. If voltage drops or you see a power warning, stop and use the recommended Pi supply.':
            'Power off. Unplug USB before wiring '+h.dcInput+' and '+h.g+'. Power up and check that the board boots reliably. Disconnect the regulator before attaching USB.'
        ],
        docs:[buckDocs,...(pack?[packDocs,['JST RCY limits','https://www.jst-mfg.com/product/index.php?lang=2&series=521']]:[]),...(h.pi?[piPower]:[])]
      };
    };
  }
  devices.electronics_tattu_450_2s = {
    name:'Tattu 2S', type:'LiPo · 450 mAh', preferred:pico,
    summary:'7.4 V nominal and 8.4 V fully charged. This example uses a protected discharge harness and a fixed 5 V buck. The JST RCY reference lists 3 A with 22 AWG. Verify the actual mating pair. The cell C rating is not a connector rating.',
    connect:fiveVoltPath(true)
  };
  devices.electronics_d24v50f5 = {
    name:'D24V50F5', type:'Buck · 5 V fixed', preferred:pico,
    summary:'6–38 V input subject to dropout. Up to 5 A typical continuous output depending on load, input and cooling. Two common ground pads. No adjustment required.',
    connect:fiveVoltPath(false)
  };
  function converter(name, input, source, adjustment) {
    return h=>{
      if (h.pi) return unsupported('This module’s continuous output rating falls short of the recommended '+h.supply+' for '+h.name+'. Use a Pi-rated power supply. Select Pico 2 for a lower-power example.');
      return {
        supply:'5 V via '+h.dcInput,
        caution:'Leave USB unplugged. Measure the output before connecting the controller. Never feed 5 V into 3V3 or a GPIO pin.',
        blocks:[block('DC source',name,power(source+' +',input+'+'),ground('Supply −',input+'−')),
          block(name,h.name,power('OUT+ · 5 V',h.dcInput),ground('OUT−',h.g))],
        steps:[
          'Check the pad labels on your board. Wire only the input pair to a current-limited '+source+' DC supply. The input and output share ground.',
          'Set a multimeter to DC volts. Connect black to OUT− and red to OUT+. Turn on the source. '+adjustment+' Adjust slowly to +5.00 V. Some trimmers need several full turns.',
          'Test with a dummy load matching the peak draw of your controller and peripherals. Check for voltage drop, excessive ripple and overheating. Use another supply if the output is unstable.',
          'Switch off and let the output discharge. Connect OUT+ to '+h.dcInput+' and OUT− to '+h.g+'. Power up and check that the board boots reliably. Disconnect the converter before plugging in USB.'
        ]
      };
    };
  }
  devices.electronics_mt3608 = {
    name:'MT3608', type:'DC-DC · Boost', preferred:pico,
    summary:'Raises a lower DC voltage. The board accepts 2.5–24 V in and supplies 5–28 V out. Keep the input below the chosen output. Input current exceeds output current. Test under load, especially above 0.5 A.',
    connect:converter('MT3608','VIN','3.7 V','On the reference board, counterclockwise raises the output. Watch the meter to confirm direction.')
  };
  devices.electronics_lm2596 = {
    name:'LM2596S', type:'DC-DC · Buck', preferred:pico,
    summary:'Lowers a higher DC voltage. Allow about 1.5 V between input and output. The adjustment range is 1.25–35 V. The reference board is rated for up to 1.5 A continuous, subject to cooling and its 24 W limit.',
    connect:converter('LM2596S','IN','12 V','The initial output can be near 12 V. On the reference board, counterclockwise lowers it. Watch the meter to confirm direction.')
  };
  for (const [version,count,amps] of [['V3',1,1],['V8',2,3],['V9',4,3]]) {
    devices['electronics_18650_battery_shield_'+version.toLowerCase()] = {
      name:'18650 '+version, type:'5 V USB output', preferred:pico,
      summary:count+'-slot battery shield with a boosted 5 V USB-A output. The '+version+' reference lists up to '+amps+' A. Check the actual board’s continuous USB rating under load.',
      connect:h=>{
        if (h.amps>amps) return unsupported('The '+version+' rating falls short of the recommended '+h.supply+' supply for '+h.name+'. Use a suitable dedicated adapter or select a smaller controller.');
        return {
          caution:batterySafety,
          blocks:[block(version,h.name,power('USB-A · 5 V',h.usb))],
          steps:['Start with a charged, assembled unit. Disconnect the charger and any other controller power. The charging socket is an input.',
            'Check that the shield and cable can maintain 5 V at the full load including peripherals. '+(h.pi?'Allow at least '+h.amps+' A. ':'')+'If uncertain use the controller’s normal USB adapter.',
            'Use a single USB cable from the output to the controller power port. Enable the output and check for a stable boot. Test for automatic shutoff at light loads. Shut down before disconnecting.'],
          docs:[batteryDocs]
        };
      }
    };
  }
  devices.electronics_tp4056_usb_c = {
    name:'TP4056', type:'1S · 4.2 V cutoff', preferred:pico,
    summary:'Linear USB charger for one 3.7 V nominal Li-ion pack. OUT follows battery voltage up to 4.2 V. A separate regulated boost converter is required for 5 V USB power.',
    connect:h=>{
      if (h.pi) return unsupported('This charger has no regulated 5 V output. Use a Pi-rated power supply or a managed UPS rated for '+h.supply+'.');
      return {
        caution:batterySafety+' Disconnect the load while charging. This module lacks power-path management.',
        blocks:[block('TP4056','Charge only',power('USB-C IN','5 V USB'),power('B+','1S pack +'),ground('B−','1S pack −')),
          block('Charger unplugged','5 V USB boost',power('OUT+','VIN +'),ground('OUT−','VIN −')),
          block('Boost output',h.name,power('5 V USB',h.usb))],
        steps:['Use only the protected board with separate B and OUT pads. Check the programmed charge current against the pack rating before connecting. Keep B− and OUT− separate.',
          'With the boost disconnected, charge through USB-C. Check the charge indicator per your board manual. Unplug USB-C before connecting the boost.',
          'Use a boost with a USB output rated for the controller’s peak load. Measure 5 V under a test load before plugging in the board. Disconnect before recharging.'],
        docs:[['Charger terminals','https://mantech.co.za/datasheets/products/tp4056-200901a.pdf'],batteryDocs]
      };
    }
  };

  const fan = {
    name:'Axial fan', type:'DC · optional PWM',
    summary:'Frame size alone does not specify voltage, current or connector. Use the rating on the fan label. Two wires carry power, a third can report speed and a fourth can control speed.',
    connect:h=>({
      caution:'Use a separate supply matched to the fan’s rated voltage and startup current. Keep fan power and the tachometer off GPIO. Confirm connector numbering first.',
      blocks:[block('Fan','Fan supply',power('Positive','Rated DC +'),ground('Negative','Supply −')),
        block('Optional 4-wire PWM','74AHCT125 · DIP-14',power('Regulated 5 V','14 · VCC'),
          ground(h.g+' and supply −','7 · GND and 1 · OE'),
          wire(h.a,'2 · 1A'),wire('Fan pin 4 · PWM','3 · 1Y'))],
      steps:['For fixed speed use just the first diagram. On a standard PC fan, pin 1 is ground and pin 2 is power. Leave pin 3 (tach) and pin 4 (PWM) open for full speed.',
        'For a Noctua-compatible 4-wire fan only, add the non-inverting buffer shown. Join the 5 V supply negative to common ground. Fit 100 nF between 14 and 7. Tie unused enables high and unused data inputs low.',
        'Generate 25 kHz PWM on the indicated GPIO. Start at 100% duty, confirm airflow, then reduce to 60%. Use fixed speed if the controller cannot generate steady PWM.'],
      docs:[['Fan PWM specification','https://cdn.noctua.at/media/Noctua_PWM_specifications_white_paper.pdf'],['Buffer pinout','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf']]
    })
  };

  function profile(id) {
    if (hosts[id]) return {...hosts[id],host:true,type:'3.3 V GPIO'};
    return id.startsWith('fan_') ? fan : devices[id];
  }

  return {profile};
})();
