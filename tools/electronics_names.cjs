// The identity of the complete module is independent of the chip vendor.
// Keep the product number and alternate spellings searchable even when a
// shorter name is more useful on cards and in controller/device pairs.
'use strict';
function part(product,role,{maker,number,chip,short,wire,urlRole,aliases}={}) {
  // Some board names already start with the full product code (e.g. SEN-US01).
  // Shortening the function in the URL must keep the same hardware identity.
  const code = number && product!==number && !product.startsWith(number+' ') ? number : '';
  const identity = [maker,code,product,chip].filter(Boolean).join(' ');
  // A board's model and revision can be a complete name on their own.
  const name = role ? identity+' '+role : identity;
  return {name,short:short || name,wire:wire || short || name,
    urlName:urlRole && identity+' '+urlRole,maker,number,chip,aliases};
}

const products = {
  display_grove_lcd_16x2_white_blue:part('Grove','16×2 I²C LCD (White on Blue)',{
    maker:'Seeed Studio',number:'104020111',short:'Grove 16×2 LCD · White on Blue',
    wire:'Grove 16×2 LCD',aliases:'display'}),
  display_hdmi_9inch_pcb800168:part('PCB800168','9″ HDMI Touch Monitor',{wire:'9″ HDMI touch monitor'}),
  display_hdmi_9inch_pcb800168_compact:part('PCB800168','9″ HDMI Touch Monitor · Compact Layout',{
    short:'PCB800168 9″ Touch Monitor · Compact',wire:'9″ HDMI touch monitor'}),
  display_max7219_8x8:part('MAX7219','8×8 LED Matrix',{aliases:'module'}),
  display_ssd1306_096:part('SBC-OLED01','0.96″ I²C OLED Display',{
    maker:'Joy-IT',number:'SBC-OLED01',chip:'SSD1306',short:'SSD1306 0.96″ OLED Display',
    wire:'SSD1306 OLED Display',urlRole:'I²C OLED Display'}),
  display_st7789_130:part('ST7789','1.3″ 240×240 SPI IPS Display',{
    number:'ZJY-IPS130-V2.0',short:'ST7789 1.3″ IPS Display',wire:'ST7789 Display',aliases:'TFT LCD'}),
  electronics_18650_cell:part('18650','Battery Cell',{aliases:'cylindrical cell'}),
  electronics_3s_18650_holder:part('3S 18650','Battery Holder'),
  electronics_433mhz_receiver:part('XY-MK-5V Type','433 MHz RF Receiver',{wire:'433 MHz RF Receiver'}),
  electronics_433mhz_transmitter:part('FS1000A','433 MHz RF Transmitter',{wire:'433 MHz RF Transmitter'}),
  electronics_ads1115:part('ADS1115','16-bit I²C ADC',{
    short:'ADS1115 16-bit ADC',wire:'ADS1115 ADC',aliases:'analog to digital converter module'}),
  electronics_ams1117:part('AMS1117','Fixed Linear Voltage Regulator',{
    short:'AMS1117 Linear Regulator',wire:'AMS1117 via INA219',
    aliases:'LM1117 AMS 1117 LM 1117 DC-DC step down power supply module LDO 1.2V 1.5V 1.8V 2.5V 3.3V 5V'}),
  electronics_arduino_nano_v3:part('Nano V3','',{
    maker:'Arduino',number:'A000005',chip:'ATmega328P',short:'Arduino Nano V3',aliases:'microcontroller board'}),
  electronics_as5600:part('AS5600','12-bit I²C Magnetic Angle Sensor',{short:'AS5600 Magnetic Angle Sensor'}),
  electronics_bh1750_gy302:part('GY-302','I²C Ambient Light Sensor',{chip:'BH1750',short:'BH1750 Light Sensor'}),
  electronics_bmp180_gy68:part('GY-68','I²C Barometric Pressure Sensor',{
    chip:'BMP180',short:'BMP180 Pressure Sensor',aliases:'GY68 BMP 180 digital barometer breakout module BMP085 library'}),
  electronics_d1_mini_esp8266_usb_c:part('D1-MINI-C','USB-C',{
    number:'D1-MINI-C',chip:'ESP8266',short:'D1 Mini ESP8266 USB-C',aliases:'development board'}),
  electronics_d1_mini_lite_esp8285:part('D1MINI-LITE','',{
    number:'D1MINI-LITE',chip:'ESP8285',short:'D1 Mini Lite ESP8285',aliases:'development board'}),
  electronics_d24v50f5:part('D24V50F5','5 V Buck Converter',{
    maker:'Pololu',number:'2851',short:'Pololu D24V50F5 5 V Buck Converter',
    wire:'D24V50F5',aliases:'step-down voltage regulator'}),
  electronics_drv8833:part('DRV8833','Dual H-Bridge Motor Driver',{short:'DRV8833 Motor Driver'}),
  electronics_esp12e_esp8266:part('ESP-12E','WiFi Module',{
    maker:'Ai-Thinker',chip:'ESP8266',short:'ESP-12E ESP8266 WiFi Module',wire:'ESP-12E ESP8266'}),
  electronics_esp32_2432s028r:part('ESP32-2432S028R','2.8″ TFT Touch Display',{
    short:'ESP32-2432S028R Touch Display',wire:'ESP32-2432S028R',aliases:'CYD Cheap Yellow Display board'}),
  electronics_esp32_s3_devkitc_1:part('ESP32-S3-DevKitC-1','',{
    maker:'Espressif',number:'ESP32-S3-DevKitC-1',short:'ESP32-S3-DevKitC-1',aliases:'ESP32-S3-WROOM-1 v1.1 development board'}),
  electronics_grove_piezo_vibration:part('Grove','Piezo Vibration Sensor',{
    maker:'Seeed Studio',number:'101020031',short:'Grove Piezo Vibration Sensor'}),
  electronics_gy271_qmc5883l:part('GY-271','3-Axis Digital Compass',{
    chip:'QMC5883L',short:'GY-271 QMC5883L Compass',aliases:'magnetometer HW-246'}),
  electronics_hc_sr04:part('SEN-US01 HC-SR04','Ultrasonic Distance Sensor',{
    maker:'Joy-IT',number:'SEN-US01',short:'HC-SR04 Ultrasonic Distance Sensor',wire:'HC-SR04 Ultrasonic Sensor'}),
  electronics_hc_sr501:part('HC-SR501','PIR Motion Sensor'),
  electronics_heltec_wifi_lora_32_v4:part('WiFi LoRa 32 V4','with OLED',{
    maker:'Heltec',chip:'ESP32-S3',short:'Heltec WiFi LoRa 32 V4',urlRole:'OLED',aliases:'development board'}),
  electronics_hw069_tm1637:part('HW-069','4-Digit 7-Segment Display',{
    chip:'TM1637',short:'TM1637 4-Digit Display'}),
  electronics_hw104_pam8403:part('HW-104','Stereo Audio Amplifier',{
    chip:'PAM8403',short:'PAM8403 Audio Amplifier'}),
  electronics_ina219:part('INA219','I²C Current and Power Monitor',{
    maker:'Adafruit',number:'904',short:'INA219 Current Monitor',urlRole:'Current Sensor'}),
  electronics_kcd1:part('KCD1-101','SPST Rocker Switch'),
  resistor:part('Axial','Resistor',{wire:'Resistor Divider',
    aliases:'fixed resistors passive through-hole ohm kΩ MΩ color bands colour code voltage divider configurable'}),
  electronics_potentiometer:part('Linear Rotary','Potentiometer',{
    short:'Rotary Potentiometer',aliases:'poti pot variable resistor voltage divider knob linear taper generic configurable'}),
  electronics_l76k_gnss:part('L76K','UART GNSS Receiver',{short:'L76K GNSS Receiver',aliases:'GPS BDS module'}),
  electronics_l9110s:part('L9110S','Dual H-Bridge Motor Driver',{short:'L9110S Motor Driver'}),
  electronics_lm2596:part('LM2596S','Adjustable Buck Converter',{aliases:'DC-DC step-down converter'}),
  electronics_mb102_breadboard:part('MB-102','30-Row Mini Breadboard',{short:'MB-102 Mini Breadboard'}),
  electronics_breadboard_830:part('830-Point','Full-Size Breadboard',{
    short:'830-Point Breadboard',aliases:'63 rows 63 columns full size split rails solderless prototyping'}),
  electronics_mp3_tf_16p:part('MP3-TF-16P','UART Audio Player',{
    short:'MP3-TF-16P Audio Player',wire:'MP3-TF-16P',aliases:'module'}),
  electronics_mpu6050_gy521_compact:part('GY-521','Accelerometer and Gyroscope',{
    chip:'MPU6050',short:'GY-521 MPU6050 Gyroscope',wire:'MPU6050 Gyroscope',
    urlRole:'Accelerometer Gyroscope',aliases:'MPU-6050 IMU'}),
  electronics_mt3608:part('MT3608','Adjustable Boost Converter',{aliases:'DC-DC step-up converter'}),
  electronics_nodemcu_lolin_v3:part('NodeMCU LoLin V3','',{chip:'ESP8266',aliases:'development board'}),
  electronics_ov5647_wide:part('OV5647','5 MP Wide-Angle CSI-2 Camera',{short:'OV5647 Wide-Angle Camera',wire:'OV5647 Camera'}),
  electronics_pca9685:part('PCA9685','16-Channel I²C PWM Servo Driver',{
    maker:'Adafruit',number:'815',short:'PCA9685 Servo Driver',urlRole:'16-Channel Servo Driver'}),
  electronics_rain_sensor_yl83:part('YL-83 MH-RD','Rain Sensor',{short:'YL-83 Rain Sensor',aliases:'module'}),
  electronics_raspberry_pi_pico2:part('Pico 2','',{
    maker:'Raspberry Pi',chip:'RP2350',short:'Raspberry Pi Pico 2',aliases:'microcontroller board'}),
  electronics_relay_5v_1ch:part('5 V','Single-Channel Relay Module'),
  electronics_sound_lm393:part('LM393','Sound Sensor',{aliases:'module'}),
  electronics_tb6612fng:part('ROB-14451','Dual Motor Driver',{
    maker:'SparkFun',number:'ROB-14451',chip:'TB6612FNG',short:'TB6612FNG Motor Driver'}),
  electronics_tp4056_usb_c:part('TP4056','USB-C Lithium Battery Charger with Protection',{short:'TP4056 USB-C Battery Charger'}),
  electronics_usb_a_2_wire:part('6072','USB-A Snap-In Power Socket',{
    maker:'Adafruit',number:'6072',short:'USB-A Power Socket'}),
  electronics_usb_c_pd_trigger:part('5991','USB-C PD Trigger',{
    maker:'Adafruit',number:'5991',chip:'HUSB238',short:'HUSB238 USB-C PD Trigger',aliases:'module'}),
  electronics_usb_c_pd_trigger_dip:part('USB-C PD','100 W DIP Switch Trigger',{
    short:'USB-C PD Trigger · DIP Switch',aliases:'module'}),
  electronics_vl53l0x:part('VL53L0X','I²C Time-of-Flight Distance Sensor',{short:'VL53L0X Distance Sensor',aliases:'ToF LiDAR'}),
  motor_feetech_st3215_c018:part('ST-3215-C018','TTL Bus Servo Motor',{
    maker:'Feetech',number:'ST-3215-C018',short:'Feetech ST-3215-C018 Servo',aliases:'STS3215'}),
  motor_jgy370:part('JGY-370','12 V DC Worm Gear Motor',{short:'JGY-370 Worm Gear Motor'}),
  motor_n20:part('N20','DC Gear Motor without Encoder',{short:'N20 DC Gear Motor',wire:'N20 Gear Motor'}),
  motor_n20_encoder:part('N20','DC Gear Motor with Quadrature Encoder',{
    maker:'Pololu',number:'5133',short:'N20 Gear Motor with Encoder',
    wire:'Pololu 5133 N20 Encoder',urlRole:'Gear Motor with Encoder'}),
  motor_n20_m4_55:part('N20','DC Gear Motor with M4×55 mm Lead Screw',{short:'N20 M4×55 Lead Screw Motor'}),
  motor_rds3218:part('RDS3218','PWM Robot Servo Motor',{short:'RDS3218 Robot Servo'}),
  motor_sg90:part('SG90','Micro Servo Motor',{wire:'SG90 Servo',aliases:'9g 9 g'}),
  motor_tt_dual_shaft:part('TT','Dual Shaft DC Gear Motor',{short:'TT Dual Shaft Motor'})
};
for (const [id,label] of Object.entries({'2b':'2 Model B','3b':'3 Model B','4b':'4 Model B','5':'5','zero2w':'Zero 2 W'})) {
  products['electronics_raspberry_pi_'+id] = part(label,'',{
    maker:'Raspberry Pi',wire:'Raspberry Pi '+label.replace(' Model B',''),aliases:'SBC single board computer'});
}
for (const size of [5,7]) {
  products['display_raspberry_pi_touch_2_'+size+'inch'] = part('Touch Display 2','· '+size+'″ DSI',{
    maker:'Raspberry Pi',short:'Raspberry Pi Touch Display 2 · '+size+'″',wire:size+'″ Touch Display 2',aliases:'touchscreen'});
}
for (const pins of [8,20]) products['electronics_header_1x'+pins] = part('1×'+pins,'Straight Pin Header · 2.54 mm');
for (const size of ['8x8','8x32','16x16']) {
  products['display_ws2812b_'+size] = part('WS2812B',size.replace('x','×')+' RGB LED Matrix');
}
for (const [version,cells] of [[3,'Single'],[8,'Dual'],[9,'Quad']]) {
  products['electronics_18650_battery_shield_v'+version] = part('18650',cells+' Cell Battery Shield V'+version,{
    short:'18650 Battery Shield V'+version});
}

function electronicsName(item) {
  const pcb = /^pcb_perfboard_(\d+)_(\d+)_(\d+p\d+)$/.exec(item.id);
  if (pcb) {
    const [,w,l,t] = pcb;
    const size = Number(w)+' × '+Number(l), cm = w/10+'x'+l/10;
    return part('Prototyping PCB','· '+size+' × '+Number(t.replace('p','.'))+' mm',{
      short:'Prototyping PCB · '+size+' mm',
      aliases:'perfboard prototyping board PCB '+cm+' PCB '+cm.replace('x','×')+' cm '+Number(w)+'x'+Number(l)+' mm'});
  }
  if (/^fan_\d+_\d+_\d+$/.test(item.id)) {
    const dimensions = item.id.split('_').slice(1).map(Number);
    const [width,height,depth] = dimensions;
    return part(dimensions.join('×')+' mm','Axial Cooling Fan',{
      wire:'Axial Fan',aliases:width===height ? String(width)+depth : undefined});
  }
  if (!products[item.id]) throw Error('Add an electronics identity for '+item.id);
  return products[item.id];
}

module.exports = {electronicsName};
