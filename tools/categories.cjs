// Publish only useful groups with their own selection advice. These pages
// point at the canonical objects and guides, independently of grid filters.
'use strict';
const {electronicsName} = require('./electronics_names.cjs');

const categories = [
  ['models','Robot Rovers',
    'Compare the modular RAT-01, the four-wheel Mini V2 and the compact Sprint. The travel assembly shows where to stow the wheels and how to reverse the front glide.',
    /^rat01(?:-|$)/],
  ['models','Walking Robots',
    'DUO balances on two parallel-link legs. STRIDE uses eight SG90 servos for a four-legged gait. Open the build guide for the balance controller or the Arduino walking sketch.',
    /^robot-(duo|stride)$/],
  ['models','Raspberry Pi Cyberdecks',
    'Both Deck 9 builds combine a Raspberry Pi 4 and a 9-inch HDMI touchscreen. Inspect the open frame for mounting access or open the lid of the compact case to see the electronics tray.',
    /^deck9(?:-|$)/],
  ['models','Robot Grippers',
    'Compare the RDS3218 gripper’s single pivoting jaw with two independently driven SG90 fingers. Use the exploded views to inspect the servo brackets and fasteners.',
    /^robot-(twin-)?gripper$/],
  ['parts','Servo Motor Mounts',
    'Choose a mount for your servo body and output axis. Compare SG90 plates, RDS3218 adapters and Feetech cradles, then check the dimensions before downloading STL or OBJ files.',
    /^mount_(sg90_(?:0|double|twin|pan|tilt|fork|fourbar)|rds3218_(?:0|angle)|feetech_)/],
  ['parts','Raspberry Pi Mounts',
    'Use the Deck 9 tray for the Raspberry Pi 4 touchscreen assembly. For the 80 × 150 mm frame, the PCB inlay supports the board on four locating posts. Check the mounting positions in 3D.',
    /^(mount_deck9_tray|plate_inlay_pcb)_/],
  ['parts','N20 Gear Motor Mounts',
    'Choose the face mount for a flat panel, the right-angle mount for a raised axle or the reversible corner mount for paired drives. Compare screw access in 3D before printing.',
    /^mount_n20_/],
  ['parts','Display Mounts',
    'Match the display to the mounting surface. The SSD1306 cradle and bezel fit together, while the WS2812B matrix carriers are sized for different LED panel layouts.',
    /^(bezel_ssd1306|mount_(ssd1306|esp32_2432s028r|ws2812b))_/],
  ['electronics','Prototyping PCBs',
    'Choose the 20 × 80 mm board for a narrow space or the 40 × 60 mm board for a short enclosure. The 30 × 70 and 50 × 70 mm boards both have 24 rows, with 10 and 18 columns respectively. Check the grid and mounting holes against your board before printing.',
    /^pcb_perfboard_/],
  ['construction','M3 Screws and Bolts',
    'Compare M3 hardware by length and head shape. Check the head clearance on a panel, the recess for a countersunk screw or the slot fit for a square head bolt.',
    /^(screw_m3_|aluminium-struts_10x10_(axle|bolt)_)/],
  ['construction','Aluminium Profiles',
    'Compare lengths of 10 × 10 mm aluminium profile. Use the 3D views to inspect the cross-section, then check the supplier references for pack sizes.',
    /^aluminium-struts_10x10_profile_/],
  ['construction','Aluminium Profile Brackets',
    'Choose a corner, splice or motor bracket for 10 × 10 mm profile. The two right-angle sizes have different footprints. Check the drawing and mounting holes before selecting hardware.',
    /^aluminium-struts_10x10_bracket_/],
  ['electronics','Servo Motors',
    'Compare the SG90 micro servo, the RDS3218 robot servo and the Feetech bus servo. Check the control interface and case size, then open a wiring diagram for your controller.',
    /^motor_(sg90|rds3218|feetech_)/],
  ['electronics','OLED Displays',
    'The SSD1306 is a separate I²C display with its own bezel and cradle. The Heltec WiFi LoRa 32 V4 includes an OLED on the controller. Choose between a remote display and an integrated screen.',
    /^(display_ssd1306_|electronics_heltec_wifi_lora_32_)/],
  ['electronics','LCD Displays',
    'The Grove LCD shows two rows of text. For graphics, compare the small SPI panel with the larger HDMI and DSI touchscreens. Check the connector and controller options for each display.',
    /^(display_(grove_lcd|st7789|hdmi|raspberry_pi_touch)|electronics_esp32_2432s028r)/],
  ['electronics','Motor Drivers',
    'Compare DRV8833, L9110S and TB6612FNG dual motor drivers. Check the board footprint, control pins and motor supply in each guide before choosing a breakout and mount.',
    /^electronics_(drv8833|l9110s|tb6612fng)$/],
  ['electronics','Distance Sensors',
    'Compare the HC-SR04 ultrasonic sensor and the VL53L0X optical time-of-flight sensor. Review the front opening, mounting pattern and controller connections for each module.',
    /^electronics_(hc_sr04|vl53l0x)$/]
];

// Single-board collections share the controller label used in guide URLs.
// Only collections covering several boards have a separate family name.
function controllerCollection(id,description) {
  return [electronicsName({id:'electronics_'+id}).wire,[id],description];
}
const wiringCategories = [
  controllerCollection('raspberry_pi_4b',
    'Use the Raspberry Pi 4 Model B pin tables to match BCM numbers to physical header pins. Start with an I²C display or compare the HDMI and DSI touchscreen connections.'),
  controllerCollection('raspberry_pi_5',
    'Choose a Raspberry Pi 5 peripheral and follow the matching pin table. For a camera or touchscreen, check the ribbon connector and cable in the corresponding diagram.'),
  controllerCollection('raspberry_pi_pico2',
    'Find the GP labels and physical pins on the Raspberry Pi Pico 2. Compare the SPI and I²C examples, then open the servo diagrams for a motion project.'),
  controllerCollection('arduino_nano_v3',
    'These examples use the classic ATmega328P Nano V3. Choose a device to see the digital and analog pin labels, the power connections and a first test.'),
  ['ESP32',['esp32_s3_devkitc_1','heltec_wifi_lora_32_v4'],
    'Choose the ESP32-S3-DevKitC-1 or Heltec WiFi LoRa 32 V4 for the matching GPIO assignments. Each drawing uses the selected board’s pin layout.'],
  ['ESP8266',['d1_mini_esp8266_usb_c','esp12e_esp8266','nodemcu_lolin_v3'],
    'Compare a D1 Mini ESP8266 USB-C, NodeMCU LoLin V3 and bare ESP-12E module. Use the diagram for your board to match its printed pin labels to the ESP8266 GPIO numbers.']
];
module.exports = {categories,wiringCategories};
