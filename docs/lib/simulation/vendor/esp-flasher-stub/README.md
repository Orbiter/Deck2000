# Espressif flash loaders

[esp-flasher-stub v2.2.0](https://github.com/espressif/esp-flasher-stub/releases/tag/v2.2.0)
by Espressif Systems (Shanghai) CO LTD, distributed under the
[MIT license](LICENSE-MIT). The upstream [source code](https://github.com/espressif/esp-flasher-stub/tree/v2.2.0)
and [licensing note](https://github.com/espressif/esptool/blob/master/esptool/targets/stub_flasher/2/README.md)
document the binaries.

The files contain unchanged UTF-8 JSON strings from Espressif’s
[esptool distribution](https://github.com/espressif/esptool/tree/master/esptool/targets/stub_flasher/2).
A classic script assignment makes each one readable over file://. Git blob IDs identify the source bytes.

| JSON | Git blob |
| --- | --- |
| esp8266.json | c994d58ff5f153f04262b6c928a2943df2f718d5 |
| esp32s3.json | bd06d0aad7ae75d438db1b13a30a70ba60ffa446 |

To refresh, verify upstream provenance and license, wrap JSON.stringify(rawText)
as the corresponding loader string, then review the protocol and update the
SHA-256 pins in [esp-loader.js](../../esp-loader.js). Run
`node tools/check_esp_flash.cjs` and requalify each board. Only the text and
data sections are loaded into RAM. The optional plugins are unused.
