// Generated with node tools/simulation/build_leg.cjs
const DeckLegFixtures = {
  "left": {
    "side": "left",
    "links": [
      [
        0,
        -24.248711306,
        -46
      ],
      [
        0,
        24.248711306,
        -46
      ]
    ],
    "ankle": [
      -23.5,
      0,
      21
    ],
    "groups": [
      {
        "id": "support",
        "stages": 0,
        "axis": null,
        "pivot": null,
        "members": [
          {
            "instance": {
              "id": "hips",
              "position": [
                0,
                0,
                170.5
              ],
              "rotation": [
                0,
                0,
                0
              ],
              "part": "mount_sg90_fourbar_067_054_033",
              "color": "#263345"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "34bd5e7e9c5be5e0882e96ac"
            },
            "mass": {
              "grams": 10.52,
              "status": "estimated"
            }
          },
          {
            "instance": {
              "id": "left-upper-motor",
              "position": [
                -17,
                6.8,
                164
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "motor_sg90"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "09a9ab059f26ded7ee2c23a2"
            },
            "mass": {
              "grams": 10,
              "status": "measured",
              "note": "approximate, including cable"
            }
          },
          {
            "instance": {
              "id": "left-hip-idler-bolt",
              "position": [
                -24.75,
                -12,
                164
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "left-hip-idler-nut",
              "position": [
                -14.5,
                -12,
                164
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          }
        ],
        "massKg": 0.02182,
        "centerMm": [
          -9.1246562786,
          2.4014665445,
          167.7512418
        ],
        "inertiaKgM2": [
          0.0000051394362768,
          0.0000070018810068,
          0.0000096190457554,
          2.0902822027e-8,
          -7.468722426e-7,
          1.9656507038e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid",
          "motor_sg90 · 10 g measured · uniform bounding box",
          "Estimated mass · uniform bounding box"
        ]
      },
      {
        "id": "upperDrive",
        "stages": 0,
        "axis": 0,
        "pivot": [
          -35,
          12,
          164
        ],
        "members": [
          {
            "instance": {
              "id": "left-upper-horn",
              "position": [
                -31.4,
                12,
                164
              ],
              "rotation": [
                -90,
                117.795772,
                90
              ],
              "helper": "moving-parts_sg90_double_horn"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "f3a6ddf963e4086b621aac5c"
            },
            "mass": {
              "grams": 0.4,
              "status": "measured",
              "note": "including one screw"
            }
          },
          {
            "instance": {
              "id": "left-upper-crank",
              "position": [
                -35,
                3.373055,
                147.634615
              ],
              "rotation": [
                -90,
                27.795772,
                90
              ],
              "part": "mount_sg90_crank_010_077_03",
              "color": "#ff651c"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "cd45f8f76f3cdaa4d592efdb"
            },
            "mass": {
              "grams": 1.74,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00214,
        "centerMm": [
          -34.327102804,
          5.1201355657,
          150.94884107
        ],
        "inertiaKgM2": [
          0.0000010451891318,
          8.1250274406e-7,
          2.4490244372e-7,
          -9.9070047854e-9,
          -1.8793668866e-8,
          -4.1434846774e-7
        ],
        "sources": [
          "moving-parts_sg90_double_horn · 0.4 g measured · uniform bounding box",
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "upperRod",
        "stages": 0,
        "axis": 0,
        "pivot": [
          -35,
          -12,
          164
        ],
        "members": [
          {
            "instance": {
              "id": "left-upper-rod",
              "position": [
                -35,
                -24.124356,
                141
              ],
              "rotation": [
                -90,
                27.795772,
                90
              ],
              "part": "connector_link_010_062_03",
              "color": "#fff1cb"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "1b800ad2a65e83cf5928bee3"
            },
            "mass": {
              "grams": 1.33,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00133,
        "centerMm": [
          -35,
          -24.124355907,
          141.00000018
        ],
        "inertiaKgM2": [
          4.8121810439e-7,
          3.6950589752e-7,
          1.1370720687e-7,
          -2.0145012472e-23,
          -3.6673065714e-23,
          -1.8673315778e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "lowerDrive",
        "stages": 1,
        "axis": 1,
        "pivot": [
          -35,
          -12.248711306,
          94
        ],
        "members": [
          {
            "instance": {
              "id": "left-lower-horn",
              "position": [
                -31.4,
                -12.248711,
                94
              ],
              "rotation": [
                -90,
                62.204228,
                90
              ],
              "helper": "moving-parts_sg90_double_horn"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "f3a6ddf963e4086b621aac5c"
            },
            "mass": {
              "grams": 0.4,
              "status": "measured",
              "note": "including one screw"
            }
          },
          {
            "instance": {
              "id": "left-lower-crank",
              "position": [
                -35,
                -3.621766,
                77.634615
              ],
              "rotation": [
                -90,
                -27.795772,
                90
              ],
              "part": "mount_sg90_crank_010_077_03",
              "color": "#ff651c"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "cd45f8f76f3cdaa4d592efdb"
            },
            "mass": {
              "grams": 1.74,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00214,
        "centerMm": [
          -34.327102804,
          -5.3688465657,
          80.948841065
        ],
        "inertiaKgM2": [
          0.0000010451891318,
          8.1250274406e-7,
          2.4490244372e-7,
          9.9070047854e-9,
          -1.8793668866e-8,
          4.1434846774e-7
        ],
        "sources": [
          "moving-parts_sg90_double_horn · 0.4 g measured · uniform bounding box",
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "lowerRod",
        "stages": 1,
        "axis": 1,
        "pivot": [
          -35,
          -36.248711306,
          94
        ],
        "members": [
          {
            "instance": {
              "id": "left-lower-rod",
              "position": [
                -35,
                -24.124356,
                71
              ],
              "rotation": [
                -90,
                -27.795772,
                90
              ],
              "part": "connector_link_010_062_03",
              "color": "#fff1cb"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "1b800ad2a65e83cf5928bee3"
            },
            "mass": {
              "grams": 1.33,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00133,
        "centerMm": [
          -35,
          -24.124356093,
          71.000000177
        ],
        "inertiaKgM2": [
          4.8121810439e-7,
          3.6950589752e-7,
          1.1370720687e-7,
          6.464212815e-24,
          -1.3804849317e-23,
          1.8673315778e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "carrier",
        "stages": 1,
        "axis": null,
        "pivot": null,
        "members": [
          {
            "instance": {
              "id": "left-knee",
              "position": [
                -24.5,
                -19.448711,
                106
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "part": "mount_sg90_fourbar_044_044_018",
              "color": "#263345"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "2d80f0290c336a8c80d43b6f"
            },
            "mass": {
              "grams": 6.12,
              "status": "estimated"
            }
          },
          {
            "instance": {
              "id": "left-lower-motor",
              "position": [
                -17,
                -17.448711,
                94
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "motor_sg90"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "09a9ab059f26ded7ee2c23a2"
            },
            "mass": {
              "grams": 10,
              "status": "measured",
              "note": "approximate, including cable"
            }
          },
          {
            "instance": {
              "id": "left-top-drive-bolt",
              "position": [
                -24.75,
                -12.248711,
                118
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "left-top-drive-nut",
              "position": [
                -14.5,
                -12.248711,
                118
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          },
          {
            "instance": {
              "id": "left-top-idler-bolt",
              "position": [
                -24.75,
                -36.248711,
                118
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "left-top-idler-nut",
              "position": [
                -14.5,
                -36.248711,
                118
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          },
          {
            "instance": {
              "id": "left-base-idler-bolt",
              "position": [
                -24.75,
                -36.248711,
                94
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "left-base-idler-nut",
              "position": [
                -14.5,
                -36.248711,
                94
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          }
        ],
        "massKg": 0.02002,
        "centerMm": [
          -19.167955663,
          -21.820070681,
          101.34081467
        ],
        "inertiaKgM2": [
          0.0000054112371032,
          0.0000039071682715,
          0.0000039461152369,
          -2.7776371989e-7,
          3.8007618778e-7,
          3.5490135453e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid",
          "motor_sg90 · 10 g measured · uniform bounding box",
          "Estimated mass · uniform bounding box"
        ]
      },
      {
        "id": "fork",
        "stages": 2,
        "axis": null,
        "pivot": null,
        "members": [
          {
            "instance": {
              "id": "left-fork",
              "position": [
                -23.5,
                0,
                32
              ],
              "rotation": [
                0,
                0,
                0
              ],
              "part": "mount_sg90_fork_020_034_042",
              "color": "#263345"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "7b2c8f56b40441c5faef8f4a"
            },
            "mass": {
              "grams": 7.24,
              "status": "estimated"
            }
          },
          {
            "instance": {
              "id": "left-roll",
              "position": [
                -23.5,
                -4,
                26.2
              ],
              "rotation": [
                -90,
                0,
                0
              ],
              "helper": "motor_sg90"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "09a9ab059f26ded7ee2c23a2"
            },
            "mass": {
              "grams": 10,
              "status": "measured",
              "note": "approximate, including cable"
            }
          },
          {
            "instance": {
              "id": "left-toe-drive-bolt",
              "position": [
                -31.25,
                12,
                48
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "screw_m2p5_12_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "acb9c6e4e48f813793267b62"
            }
          },
          {
            "instance": {
              "id": "left-toe-drive-nut",
              "position": [
                -26.5,
                12,
                48
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          },
          {
            "instance": {
              "id": "left-toe-idler-bolt",
              "position": [
                -31.25,
                -12,
                48
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "screw_m2p5_12_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "acb9c6e4e48f813793267b62"
            }
          },
          {
            "instance": {
              "id": "left-toe-idler-nut",
              "position": [
                -26.5,
                -12,
                48
              ],
              "rotation": [
                0,
                90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          }
        ],
        "massKg": 0.01894,
        "centerMm": [
          -24.036125239,
          -2.6981055244,
          32.669152204
        ],
        "inertiaKgM2": [
          0.0000044202750529,
          0.0000035269550402,
          0.0000021677508914,
          2.808028765e-8,
          1.6167589119e-7,
          -3.1358105779e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid",
          "motor_sg90 · 10 g measured · uniform bounding box",
          "Estimated mass · uniform bounding box"
        ]
      },
      {
        "id": "foot",
        "stages": 2,
        "axis": 2,
        "pivot": [
          -23.5,
          0,
          21
        ],
        "members": [
          {
            "instance": {
              "id": "left-roll-horn",
              "position": [
                -23.5,
                10.4,
                21
              ],
              "rotation": [
                -90,
                0,
                0
              ],
              "helper": "moving-parts_sg90_double_horn"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "f3a6ddf963e4086b621aac5c"
            },
            "mass": {
              "grams": 0.4,
              "status": "measured",
              "note": "including one screw"
            }
          },
          {
            "instance": {
              "id": "left-foot",
              "position": [
                -23.5,
                0,
                14
              ],
              "rotation": [
                0,
                0,
                0
              ],
              "part": "mount_sg90_sole_044_064_028",
              "color": "#ff651c"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "f00ebfd917d6da9b7c8040a0"
            },
            "mass": {
              "grams": 7.59,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00799,
        "centerMm": [
          -23.5,
          6.5044797119,
          7.367479123
        ],
        "inertiaKgM2": [
          0.0000022770549877,
          0.0000018867819336,
          0.0000030053918446,
          1.1754943508e-38,
          3.2326094648e-38,
          -3.3617002493e-7
        ],
        "sources": [
          "moving-parts_sg90_double_horn · 0.4 g measured · uniform bounding box",
          "estimated mass · uniform printed solid"
        ]
      }
    ],
    "motors": [
      "left-upper-motor",
      "left-lower-motor",
      "left-roll"
    ],
    "gains": [
      10,
      10,
      -10
    ]
  },
  "right": {
    "side": "right",
    "links": [
      [
        0,
        -24.248711306,
        -46
      ],
      [
        0,
        24.248711306,
        -46
      ]
    ],
    "ankle": [
      23.5,
      0,
      21
    ],
    "groups": [
      {
        "id": "support",
        "stages": 0,
        "axis": null,
        "pivot": null,
        "members": [
          {
            "instance": {
              "id": "hips",
              "position": [
                0,
                0,
                170.5
              ],
              "rotation": [
                0,
                0,
                0
              ],
              "part": "mount_sg90_fourbar_067_054_033",
              "color": "#263345"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "34bd5e7e9c5be5e0882e96ac"
            },
            "mass": {
              "grams": 10.52,
              "status": "estimated"
            }
          },
          {
            "instance": {
              "id": "right-upper-motor",
              "position": [
                17,
                -6.8,
                164
              ],
              "rotation": [
                0,
                -90,
                180
              ],
              "helper": "motor_sg90"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "09a9ab059f26ded7ee2c23a2"
            },
            "mass": {
              "grams": 10,
              "status": "measured",
              "note": "approximate, including cable"
            }
          },
          {
            "instance": {
              "id": "right-hip-idler-bolt",
              "position": [
                24.75,
                12,
                164
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "right-hip-idler-nut",
              "position": [
                14.5,
                12,
                164
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          }
        ],
        "massKg": 0.02182,
        "centerMm": [
          9.1246562786,
          -2.4014665445,
          167.7512418
        ],
        "inertiaKgM2": [
          0.0000051394362768,
          0.0000070018810068,
          0.0000096190457554,
          2.0902822027e-8,
          7.468722426e-7,
          -1.9656507038e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid",
          "motor_sg90 · 10 g measured · uniform bounding box",
          "Estimated mass · uniform bounding box"
        ]
      },
      {
        "id": "upperDrive",
        "stages": 0,
        "axis": 0,
        "pivot": [
          35,
          -12,
          164
        ],
        "members": [
          {
            "instance": {
              "id": "right-upper-horn",
              "position": [
                31.4,
                -12,
                164
              ],
              "rotation": [
                90,
                117.795772,
                90
              ],
              "helper": "moving-parts_sg90_double_horn"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "f3a6ddf963e4086b621aac5c"
            },
            "mass": {
              "grams": 0.4,
              "status": "measured",
              "note": "including one screw"
            }
          },
          {
            "instance": {
              "id": "right-upper-crank",
              "position": [
                35,
                -20.626945,
                147.634615
              ],
              "rotation": [
                -90,
                -27.795772,
                -90
              ],
              "part": "mount_sg90_crank_010_077_03",
              "color": "#ff651c"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "cd45f8f76f3cdaa4d592efdb"
            },
            "mass": {
              "grams": 1.74,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00214,
        "centerMm": [
          34.327102804,
          -18.879864434,
          150.94884107
        ],
        "inertiaKgM2": [
          0.0000010451891318,
          8.1250274406e-7,
          2.4490244372e-7,
          9.9070047854e-9,
          1.8793668866e-8,
          -4.1434846774e-7
        ],
        "sources": [
          "moving-parts_sg90_double_horn · 0.4 g measured · uniform bounding box",
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "upperRod",
        "stages": 0,
        "axis": 0,
        "pivot": [
          35,
          12,
          164
        ],
        "members": [
          {
            "instance": {
              "id": "right-upper-rod",
              "position": [
                35,
                -0.124356,
                141
              ],
              "rotation": [
                -90,
                -27.795772,
                -90
              ],
              "part": "connector_link_010_062_03",
              "color": "#fff1cb"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "1b800ad2a65e83cf5928bee3"
            },
            "mass": {
              "grams": 1.33,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00133,
        "centerMm": [
          35,
          -0.12435590674,
          141.00000018
        ],
        "inertiaKgM2": [
          4.8121810439e-7,
          3.6950589752e-7,
          1.1370720687e-7,
          2.0145012472e-23,
          3.6673065714e-23,
          -1.8673315778e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "lowerDrive",
        "stages": 1,
        "axis": 1,
        "pivot": [
          35,
          -36.248711306,
          94
        ],
        "members": [
          {
            "instance": {
              "id": "right-lower-horn",
              "position": [
                31.4,
                -36.248711,
                94
              ],
              "rotation": [
                90,
                62.204228,
                90
              ],
              "helper": "moving-parts_sg90_double_horn"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "f3a6ddf963e4086b621aac5c"
            },
            "mass": {
              "grams": 0.4,
              "status": "measured",
              "note": "including one screw"
            }
          },
          {
            "instance": {
              "id": "right-lower-crank",
              "position": [
                35,
                -27.621766,
                77.634615
              ],
              "rotation": [
                -90,
                27.795772,
                -90
              ],
              "part": "mount_sg90_crank_010_077_03",
              "color": "#ff651c"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "cd45f8f76f3cdaa4d592efdb"
            },
            "mass": {
              "grams": 1.74,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00214,
        "centerMm": [
          34.327102804,
          -29.368846566,
          80.948841065
        ],
        "inertiaKgM2": [
          0.0000010451891318,
          8.1250274406e-7,
          2.4490244372e-7,
          -9.9070047854e-9,
          1.8793668866e-8,
          4.1434846774e-7
        ],
        "sources": [
          "moving-parts_sg90_double_horn · 0.4 g measured · uniform bounding box",
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "lowerRod",
        "stages": 1,
        "axis": 1,
        "pivot": [
          35,
          -12.248711306,
          94
        ],
        "members": [
          {
            "instance": {
              "id": "right-lower-rod",
              "position": [
                35,
                -0.124356,
                71
              ],
              "rotation": [
                -90,
                27.795772,
                -90
              ],
              "part": "connector_link_010_062_03",
              "color": "#fff1cb"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "1b800ad2a65e83cf5928bee3"
            },
            "mass": {
              "grams": 1.33,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00133,
        "centerMm": [
          35,
          -0.12435609326,
          71.000000177
        ],
        "inertiaKgM2": [
          4.8121810439e-7,
          3.6950589752e-7,
          1.1370720687e-7,
          -6.464212815e-24,
          1.3804849317e-23,
          1.8673315778e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid"
        ]
      },
      {
        "id": "carrier",
        "stages": 1,
        "axis": null,
        "pivot": null,
        "members": [
          {
            "instance": {
              "id": "right-knee",
              "position": [
                24.5,
                -29.048711,
                106
              ],
              "rotation": [
                0,
                -90,
                180
              ],
              "part": "mount_sg90_fourbar_044_044_018",
              "color": "#263345"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "2d80f0290c336a8c80d43b6f"
            },
            "mass": {
              "grams": 6.12,
              "status": "estimated"
            }
          },
          {
            "instance": {
              "id": "right-lower-motor",
              "position": [
                17,
                -31.048711,
                94
              ],
              "rotation": [
                0,
                -90,
                180
              ],
              "helper": "motor_sg90"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "09a9ab059f26ded7ee2c23a2"
            },
            "mass": {
              "grams": 10,
              "status": "measured",
              "note": "approximate, including cable"
            }
          },
          {
            "instance": {
              "id": "right-top-drive-bolt",
              "position": [
                24.75,
                -36.248711,
                118
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "right-top-drive-nut",
              "position": [
                14.5,
                -36.248711,
                118
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          },
          {
            "instance": {
              "id": "right-top-idler-bolt",
              "position": [
                24.75,
                -12.248711,
                118
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "right-top-idler-nut",
              "position": [
                14.5,
                -12.248711,
                118
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          },
          {
            "instance": {
              "id": "right-base-idler-bolt",
              "position": [
                24.75,
                -12.248711,
                94
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "screw_m2p5_25_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "468047abfb79704730b6b8a3"
            }
          },
          {
            "instance": {
              "id": "right-base-idler-nut",
              "position": [
                14.5,
                -12.248711,
                94
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          }
        ],
        "massKg": 0.02002,
        "centerMm": [
          19.167955663,
          -26.677351319,
          101.34081467
        ],
        "inertiaKgM2": [
          0.0000054112371032,
          0.0000039071682715,
          0.0000039461152369,
          -2.7776371989e-7,
          -3.8007618778e-7,
          -3.5490135453e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid",
          "motor_sg90 · 10 g measured · uniform bounding box",
          "Estimated mass · uniform bounding box"
        ]
      },
      {
        "id": "fork",
        "stages": 2,
        "axis": null,
        "pivot": null,
        "members": [
          {
            "instance": {
              "id": "right-fork",
              "position": [
                23.5,
                0,
                32
              ],
              "rotation": [
                0,
                0,
                0
              ],
              "part": "mount_sg90_fork_020_034_042",
              "color": "#263345"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "7b2c8f56b40441c5faef8f4a"
            },
            "mass": {
              "grams": 7.24,
              "status": "estimated"
            }
          },
          {
            "instance": {
              "id": "right-roll",
              "position": [
                23.5,
                -4,
                26.2
              ],
              "rotation": [
                -90,
                0,
                0
              ],
              "helper": "motor_sg90"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "09a9ab059f26ded7ee2c23a2"
            },
            "mass": {
              "grams": 10,
              "status": "measured",
              "note": "approximate, including cable"
            }
          },
          {
            "instance": {
              "id": "right-toe-drive-bolt",
              "position": [
                31.25,
                -12,
                48
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "screw_m2p5_12_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "acb9c6e4e48f813793267b62"
            }
          },
          {
            "instance": {
              "id": "right-toe-drive-nut",
              "position": [
                26.5,
                -12,
                48
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          },
          {
            "instance": {
              "id": "right-toe-idler-bolt",
              "position": [
                31.25,
                12,
                48
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "screw_m2p5_12_button",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "acb9c6e4e48f813793267b62"
            }
          },
          {
            "instance": {
              "id": "right-toe-idler-nut",
              "position": [
                26.5,
                12,
                48
              ],
              "rotation": [
                0,
                -90,
                0
              ],
              "helper": "nut_m2p5_02",
              "color": "#8392a5"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "06ac250ef1f24169422aaa4c"
            }
          }
        ],
        "massKg": 0.01894,
        "centerMm": [
          24.054159872,
          -2.6981055244,
          32.669152204
        ],
        "inertiaKgM2": [
          0.0000044202750529,
          0.000003526582625,
          0.0000021673784762,
          -2.7635591428e-8,
          -1.549061158e-7,
          -3.1358105779e-7
        ],
        "sources": [
          "estimated mass · uniform printed solid",
          "motor_sg90 · 10 g measured · uniform bounding box",
          "Estimated mass · uniform bounding box"
        ]
      },
      {
        "id": "foot",
        "stages": 2,
        "axis": 2,
        "pivot": [
          23.5,
          0,
          21
        ],
        "members": [
          {
            "instance": {
              "id": "right-roll-horn",
              "position": [
                23.5,
                10.4,
                21
              ],
              "rotation": [
                -90,
                0,
                0
              ],
              "helper": "moving-parts_sg90_double_horn"
            },
            "encoded": {
              "src": "components/mesh-hardware.js",
              "key": "f3a6ddf963e4086b621aac5c"
            },
            "mass": {
              "grams": 0.4,
              "status": "measured",
              "note": "including one screw"
            }
          },
          {
            "instance": {
              "id": "right-foot",
              "position": [
                23.5,
                0,
                14
              ],
              "rotation": [
                0,
                0,
                0
              ],
              "part": "mount_sg90_sole_044_064_028",
              "color": "#ff651c"
            },
            "encoded": {
              "src": "parts/mesh-obj.js",
              "key": "f00ebfd917d6da9b7c8040a0"
            },
            "mass": {
              "grams": 7.59,
              "status": "estimated"
            }
          }
        ],
        "massKg": 0.00799,
        "centerMm": [
          23.5,
          6.5044797119,
          7.367479123
        ],
        "inertiaKgM2": [
          0.0000022770549877,
          0.0000018867819336,
          0.0000030053918446,
          -1.1754943508e-38,
          -3.2326094648e-38,
          -3.3617002493e-7
        ],
        "sources": [
          "moving-parts_sg90_double_horn · 0.4 g measured · uniform bounding box",
          "estimated mass · uniform printed solid"
        ]
      }
    ],
    "motors": [
      "right-upper-motor",
      "right-lower-motor",
      "right-roll"
    ],
    "gains": [
      -10,
      -10,
      -10
    ]
  }
};
const DeckTorso = {
  "id": "torso",
  "stages": 0,
  "axis": null,
  "pivot": null,
  "members": [
    {
      "instance": {
        "id": "hips",
        "position": [
          0,
          0,
          170.5
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "part": "mount_sg90_fourbar_067_054_033",
        "color": "#263345"
      },
      "encoded": {
        "src": "parts/mesh-obj.js",
        "key": "34bd5e7e9c5be5e0882e96ac"
      },
      "mass": {
        "grams": 10.52,
        "status": "estimated"
      }
    },
    {
      "instance": {
        "id": "expansion",
        "position": [
          0,
          -6,
          184.5
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "part": "mount_mb102_v3_100_094_021",
        "color": "#263345"
      },
      "encoded": {
        "src": "parts/mesh-obj.js",
        "key": "ba3437fcaa637464d50690a6"
      },
      "mass": {
        "grams": 10.76,
        "status": "estimated"
      }
    },
    {
      "instance": {
        "id": "breadboard",
        "position": [
          0,
          -21,
          194.5
        ],
        "rotation": [
          0,
          0,
          90
        ],
        "helper": "electronics_mb102_breadboard"
      },
      "encoded": {
        "src": "components/mesh-connector.js",
        "key": "0b6d51757066da8989601b9b"
      },
      "mass": {
        "grams": 33.5,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "pico",
        "position": [
          -13.35,
          -21,
          203.45
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "helper": "electronics_raspberry_pi_pico2"
      },
      "encoded": {
        "src": "components/mesh-controllers.js",
        "key": "146bff956c1c6192e4ca58f9"
      },
      "mass": {
        "grams": 4,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "imu",
        "position": [
          25.4,
          -23.91,
          203.124
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "helper": "electronics_mpu6050_gy521_compact"
      },
      "encoded": {
        "src": "components/mesh-boards.js",
        "key": "016e30333c1c5f203605ac16"
      },
      "mass": {
        "grams": 1.75,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "pico-front",
        "position": [
          -12.7,
          -29.89,
          201.27
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "helper": "electronics_header_1x20"
      },
      "encoded": {
        "src": "components/mesh-connector.js",
        "key": "63976c9490f8699de1710867"
      }
    },
    {
      "instance": {
        "id": "pico-rear",
        "position": [
          -12.7,
          -12.11,
          201.27
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "helper": "electronics_header_1x20"
      },
      "encoded": {
        "src": "components/mesh-connector.js",
        "key": "63976c9490f8699de1710867"
      }
    },
    {
      "instance": {
        "id": "imu-header",
        "position": [
          25.4,
          -17.19,
          201.27
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "helper": "electronics_header_1x8"
      },
      "encoded": {
        "src": "components/mesh-connector.js",
        "key": "43fcd7818dad8c7a547952fb"
      }
    },
    {
      "instance": {
        "id": "battery",
        "position": [
          -4,
          23,
          202
        ],
        "rotation": [
          0,
          0,
          0
        ],
        "helper": "electronics_18650_battery_shield_v3"
      },
      "encoded": {
        "src": "components/mesh-power.js",
        "key": "977ddf89351aeaa2c75da100"
      },
      "mass": {
        "grams": 21.9,
        "status": "measured",
        "note": "empty, without a cell"
      }
    },
    {
      "instance": {
        "id": "range",
        "position": [
          0,
          -53.78,
          190
        ],
        "rotation": [
          90,
          0,
          0
        ],
        "helper": "electronics_vl53l0x"
      },
      "encoded": {
        "src": "components/mesh-boards.js",
        "key": "9618599846294274d1e46f21"
      }
    },
    {
      "instance": {
        "id": "battery-bolt-0",
        "position": [
          -46.25,
          10.3,
          194.85
        ],
        "rotation": [
          180,
          0,
          0
        ],
        "helper": "screw_m2p5_06_small"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "93a8b751d1043ee4f433f01d"
      },
      "mass": {
        "grams": 0.64,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "battery-bolt-1",
        "position": [
          -46.25,
          35.7,
          194.85
        ],
        "rotation": [
          180,
          0,
          0
        ],
        "helper": "screw_m2p5_06_small"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "93a8b751d1043ee4f433f01d"
      },
      "mass": {
        "grams": 0.64,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "battery-bolt-2",
        "position": [
          46.25,
          10.3,
          194.85
        ],
        "rotation": [
          180,
          0,
          0
        ],
        "helper": "screw_m2p5_06_small"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "93a8b751d1043ee4f433f01d"
      },
      "mass": {
        "grams": 0.64,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "battery-bolt-3",
        "position": [
          46.25,
          35.7,
          194.85
        ],
        "rotation": [
          180,
          0,
          0
        ],
        "helper": "screw_m2p5_06_small"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "93a8b751d1043ee4f433f01d"
      },
      "mass": {
        "grams": 0.64,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "range-bolt-left",
        "position": [
          -10,
          -52.91,
          190
        ],
        "rotation": [
          -90,
          0,
          0
        ],
        "helper": "screw_m2p5_06_small"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "93a8b751d1043ee4f433f01d"
      },
      "mass": {
        "grams": 0.64,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "range-bolt-right",
        "position": [
          10,
          -52.91,
          190
        ],
        "rotation": [
          -90,
          0,
          0
        ],
        "helper": "screw_m2p5_06_small"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "93a8b751d1043ee4f433f01d"
      },
      "mass": {
        "grams": 0.64,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "left-upper-motor",
        "position": [
          -17,
          6.8,
          164
        ],
        "rotation": [
          0,
          -90,
          0
        ],
        "helper": "motor_sg90"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "09a9ab059f26ded7ee2c23a2"
      },
      "mass": {
        "grams": 10,
        "status": "measured",
        "note": "approximate, including cable"
      }
    },
    {
      "instance": {
        "id": "left-hip-idler-bolt",
        "position": [
          -24.75,
          -12,
          164
        ],
        "rotation": [
          0,
          90,
          0
        ],
        "helper": "screw_m2p5_25_button",
        "color": "#8392a5"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "468047abfb79704730b6b8a3"
      }
    },
    {
      "instance": {
        "id": "left-hip-idler-nut",
        "position": [
          -14.5,
          -12,
          164
        ],
        "rotation": [
          0,
          90,
          0
        ],
        "helper": "nut_m2p5_02",
        "color": "#8392a5"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "06ac250ef1f24169422aaa4c"
      }
    },
    {
      "instance": {
        "id": "right-upper-motor",
        "position": [
          17,
          -6.8,
          164
        ],
        "rotation": [
          0,
          -90,
          180
        ],
        "helper": "motor_sg90"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "09a9ab059f26ded7ee2c23a2"
      },
      "mass": {
        "grams": 10,
        "status": "measured",
        "note": "approximate, including cable"
      }
    },
    {
      "instance": {
        "id": "right-hip-idler-bolt",
        "position": [
          24.75,
          12,
          164
        ],
        "rotation": [
          0,
          -90,
          0
        ],
        "helper": "screw_m2p5_25_button",
        "color": "#8392a5"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "468047abfb79704730b6b8a3"
      }
    },
    {
      "instance": {
        "id": "right-hip-idler-nut",
        "position": [
          14.5,
          12,
          164
        ],
        "rotation": [
          0,
          -90,
          0
        ],
        "helper": "nut_m2p5_02",
        "color": "#8392a5"
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "06ac250ef1f24169422aaa4c"
      }
    },
    {
      "instance": {
        "id": "deck-front-left/screw",
        "helper": "screw_m3_06",
        "owner": "expansion",
        "color": "#9babbc",
        "rotation": [
          -90,
          0,
          0
        ],
        "position": [
          -15,
          -23.5,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "ab80af3417a456a5e6b3f886"
      }
    },
    {
      "instance": {
        "id": "deck-front-left/insert",
        "helper": "insert_m3_5p7",
        "owner": "expansion",
        "color": "#d7a23c",
        "rotation": [
          -90,
          0,
          0
        ],
        "position": [
          -15,
          -19.15,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "5a470f652c47a5280a2b9fe3"
      },
      "mass": {
        "grams": 0.3,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "deck-front-right/screw",
        "helper": "screw_m3_06",
        "owner": "expansion",
        "color": "#9babbc",
        "rotation": [
          -90,
          0,
          0
        ],
        "position": [
          15,
          -23.5,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "ab80af3417a456a5e6b3f886"
      }
    },
    {
      "instance": {
        "id": "deck-front-right/insert",
        "helper": "insert_m3_5p7",
        "owner": "expansion",
        "color": "#d7a23c",
        "rotation": [
          -90,
          0,
          0
        ],
        "position": [
          15,
          -19.15,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "5a470f652c47a5280a2b9fe3"
      },
      "mass": {
        "grams": 0.3,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "deck-rear-left/screw",
        "helper": "screw_m3_06",
        "owner": "expansion",
        "color": "#9babbc",
        "rotation": [
          90,
          0,
          0
        ],
        "position": [
          -15,
          23.5,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "ab80af3417a456a5e6b3f886"
      }
    },
    {
      "instance": {
        "id": "deck-rear-left/insert",
        "helper": "insert_m3_5p7",
        "owner": "expansion",
        "color": "#d7a23c",
        "rotation": [
          90,
          0,
          0
        ],
        "position": [
          -15,
          19.15,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "5a470f652c47a5280a2b9fe3"
      },
      "mass": {
        "grams": 0.3,
        "status": "measured"
      }
    },
    {
      "instance": {
        "id": "deck-rear-right/screw",
        "helper": "screw_m3_06",
        "owner": "expansion",
        "color": "#9babbc",
        "rotation": [
          90,
          0,
          0
        ],
        "position": [
          15,
          23.5,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "ab80af3417a456a5e6b3f886"
      }
    },
    {
      "instance": {
        "id": "deck-rear-right/insert",
        "helper": "insert_m3_5p7",
        "owner": "expansion",
        "color": "#d7a23c",
        "rotation": [
          90,
          0,
          0
        ],
        "position": [
          15,
          19.15,
          180
        ]
      },
      "encoded": {
        "src": "components/mesh-hardware.js",
        "key": "5a470f652c47a5280a2b9fe3"
      },
      "mass": {
        "grams": 0.3,
        "status": "measured"
      }
    }
  ],
  "massKg": 0.11717,
  "centerMm": [
    -0.99743961765,
    -4.2233046964,
    187.45518657
  ],
  "inertiaKgM2": [
    0.000090723099772,
    0.000096665916524,
    0.00013552057019,
    0.0000032708275309,
    0.0000017124869451,
    5.2826585782e-7
  ],
  "sources": [
    "estimated mass · uniform printed solid",
    "electronics_mb102_breadboard · 33.5 g measured · uniform bounding box",
    "electronics_raspberry_pi_pico2 · 4 g measured · uniform bounding box",
    "electronics_mpu6050_gy521_compact · 1.75 g measured · uniform bounding box",
    "Estimated mass · uniform bounding box",
    "electronics_18650_battery_shield_v3 · 21.9 g measured · uniform bounding box",
    "screw_m2p5_06_small · 0.64 g measured · uniform bounding box",
    "motor_sg90 · 10 g measured · uniform bounding box",
    "insert_m3_5p7 · 0.3 g measured · uniform bounding box"
  ]
};
const DeckDuoCell = {
  "helper": "electronics_18650_cell",
  "mass": {
    "grams": 44.7,
    "status": "measured"
  }
};
