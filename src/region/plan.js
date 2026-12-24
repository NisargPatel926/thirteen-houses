// The plan of the region: every coast, range, river, road and town, traced from the picture map.
//
// Everything here is written in picture pixels (1280 x 905, x right, y down) and turned into world tiles by
// tile(). Towns are drawn at their place on the picture and then grown about their own centre by `grow`, so
// they come out as real towns rather than map symbols. tools/region/bake.mjs turns this file into the ground
// itself: run `npm run region` after changing anything but a name.

export const W = 2112, H = 1600; // tiles
export const S = 1.6; // tiles to a picture pixel
export const OX = 52, OZ = 72;
export const TOWN_GROW = 0.88; // all towns at once, on top of each one's own `grow`
export const SPINE = 1.78; // how much taller the great range stands than its ridge heights say
export const SEA = 0.3;
export const tile = ([x, y]) => [x * S + OX, y * S + OZ];

// ---- coasts ------------------------------------------------------------------------------------------------
export const LAND = [
  // the mainland, clockwise from the north-west tip of the snowfields
  [[410, 45], [430, 25], [470, 16], [520, 16], [560, 33], [590, 45], [600, 32], [612, 42], [612, 92], [600, 118], [625, 130], [642, 152], [665, 175], [682, 196], [702, 216], [720, 250], [746, 285], [776, 316], [802, 341], [832, 355], [862, 366], [886, 375], [884, 398], [888, 430], [894, 430], [893, 395], [898, 370], [906, 378], [910, 402], [922, 404], [945, 396], [985, 388], [1010, 394], [1032, 404], [1050, 376], [1062, 385], [1060, 420], [1052, 445], [1052, 520], [1078, 545], [1092, 565], [1096, 585], [1090, 600], [1108, 612], [1130, 598], [1150, 595], [1168, 598], [1202, 592], [1222, 608], [1216, 638], [1228, 655], [1230, 692], [1214, 708], [1190, 704], [1180, 692], [1152, 706], [1130, 694], [1106, 684], [1098, 670], [1050, 672], [1012, 684], [994, 712], [962, 736], [936, 746], [906, 758], [894, 752], [882, 742], [874, 748], [880, 758], [898, 765], [882, 786], [860, 796], [836, 802], [818, 820], [802, 826], [786, 811], [776, 804], [792, 830], [794, 846], [780, 854], [774, 852], [776, 866], [764, 872], [756, 888], [738, 892], [716, 876], [700, 866], [680, 882], [640, 884], [608, 896], [576, 888], [556, 866], [530, 866], [500, 858], [470, 872], [440, 883], [410, 888], [386, 884], [374, 860], [346, 836], [322, 816], [302, 806], [284, 806], [262, 815], [246, 840], [226, 858], [196, 876], [166, 886], [140, 884], [124, 876], [104, 866], [88, 850], [84, 830], [78, 815], [88, 800], [60, 795], [30, 800], [0, 806], [-16, 798], [-24, 760], [-22, 700], [-26, 640], [-14, 590], [10, 565], [30, 570], [40, 545], [70, 530], [100, 528], [116, 548], [134, 550], [166, 550], [182, 552], [190, 570], [196, 590], [202, 602], [212, 590], [205, 574], [215, 560], [235, 545], [245, 535], [240, 520], [230, 508], [235, 490], [248, 470], [262, 462], [243, 446], [243, 430], [255, 414], [275, 395], [300, 375], [330, 350], [345, 330], [343, 310], [355, 290], [385, 265], [383, 235], [385, 200], [395, 165], [400, 130], [412, 115], [400, 95], [403, 70]],
  // the battle island
  [[818, 45], [850, 32], [900, 26], [928, 12], [960, 12], [970, 40], [986, 70], [992, 92], [1014, 105], [1026, 130], [1034, 160], [1044, 180], [1056, 215], [1062, 235], [1054, 250], [1069, 262], [1084, 285], [1104, 306], [1114, 326], [1100, 344], [1082, 360], [1056, 366], [1042, 380], [1016, 372], [1006, 346], [1014, 325], [1006, 308], [1004, 290], [992, 276], [978, 262], [974, 240], [980, 215], [976, 200], [952, 184], [926, 192], [920, 206], [920, 226], [907, 245], [917, 275], [908, 290], [914, 312], [898, 328], [872, 346], [850, 344], [822, 328], [808, 306], [812, 294], [796, 284], [794, 270], [782, 256], [780, 235], [788, 210], [798, 180], [804, 150], [813, 125], [813, 100], [810, 80], [818, 65]],
  // the island of the Pokémon League, and the long sandbar running north from it
  [[1104, 398], [1100, 370], [1112, 342], [1140, 336], [1152, 356], [1165, 345], [1165, 325], [1182, 312], [1184, 280], [1172, 220], [1160, 160], [1148, 108], [1132, 96], [1126, 74], [1140, 58], [1158, 64], [1164, 86], [1158, 106], [1170, 160], [1182, 220], [1194, 280], [1200, 302], [1214, 296], [1248, 298], [1244, 326], [1226, 326], [1236, 342], [1216, 350], [1212, 366], [1194, 387], [1192, 407], [1178, 427], [1152, 442], [1146, 464], [1126, 471], [1100, 473], [1083, 465], [1070, 452], [1072, 425], [1078, 400], [1092, 392]],
  [[232, 358], [243, 335], [273, 317], [316, 313], [322, 326], [302, 347], [271, 367], [240, 377]],
];
// round islets: [x, y, radius, height, sand?]
export const ISLETS = [
  [228, 125, 30, 9], [330, 118, 22, 7], [335, 262, 9, 6], [360, 258, 10, 7], [940, 292, 21, 6], [957, 198, 12, 3],
  [283, 822, 16, 1.2, 1], [290, 838, 13, 7], [314, 845, 17, 1.4, 1], [314, 843, 11, 8], [280, 860, 10, 6], [250, 864, 8, 5],
  [989, 289, 5, 4], [972, 300, 4, 3], [927, 316, 4, 3], [1230, 344, 10, 5], [1036, 716, 0, 0],
];
// scattered sea stones: a stream of them between the Pokémon League and Sunyshore
export const STONES_AT = [[1118, 498], [1128, 490], [1140, 482], [1112, 512], [1125, 520], [1138, 516], [1150, 505], [1146, 492], [1120, 543], [1130, 552], [1124, 560], [1150, 552], [1158, 558], [1147, 562], [1165, 568], [1172, 580], [1128, 580], [1135, 590], [1152, 596], [1102, 488], [1110, 480], [1158, 530], [1134, 470], [1180, 600]];
export const BEACHES = [
  [[895, 758], [936, 748], [962, 738], [994, 714], [1012, 686], [1050, 674], [1100, 672]], [[284, 806], [300, 806], [322, 816]], [[1192, 390], [1214, 366]],
  [[1184, 300], [1172, 220], [1160, 160], [1148, 108]], [[1200, 300], [1182, 220], [1170, 160], [1158, 106]],
];

// ---- high ground -------------------------------------------------------------------------------------------
// Ridges: [x, y, height, half-width px] along each crest. Mt. Coronet's range runs the length of the mainland.
export const RIDGES = [
  // the Coronet range: the great peak in the middle, and the wall running from the snows to the south sea
  { spine: true, sharp: 1.45, pts: [[570, 402, 92, 50], [576, 440, 128, 74], [582, 482, 172, 100], [576, 522, 146, 88], [566, 548, 122, 78], [556, 590, 112, 70], [556, 630, 120, 72], [562, 690, 112, 72], [572, 745, 120, 74], [580, 800, 102, 72], [586, 850, 78, 58], [594, 890, 36, 40]] },
  { spine: true, sharp: 1.4, pts: [[570, 402, 92, 50], [590, 356, 84, 42], [612, 318, 98, 50], [622, 280, 88, 46], [630, 246, 56, 38]] },
  { spine: true, sharp: 1.4, pts: [[545, 330, 78, 34], [532, 290, 92, 44], [545, 258, 84, 44], [560, 232, 66, 36]] },
  { spine: true, sharp: 1.35, pts: [[582, 482, 126, 72], [616, 492, 84, 50], [640, 500, 36, 36]] }, { spine: true, sharp: 1.35, pts: [[582, 482, 118, 66], [546, 494, 62, 42]] },
  { sharp: 1.3, pts: [[556, 560, 110, 60], [604, 700, 78, 56], [622, 780, 58, 50], [628, 840, 30, 40]] },
  // the snowline hills
  { sharp: 1.25, pts: [[500, 216, 42, 26], [530, 218, 52, 30], [560, 230, 60, 32]] },
  { pts: [[430, 60, 22, 40], [440, 130, 26, 44], [430, 200, 24, 44]] }, { pts: [[580, 150, 18, 40], [620, 190, 20, 44]] },
  // west of Eterna
  { sharp: 1.2, pts: [[490, 306, 62, 30], [455, 335, 50, 26], [425, 395, 50, 22], [424, 455, 44, 20], [430, 480, 24, 14]] },
  { pts: [[392, 402, 40, 20], [388, 450, 40, 18], [386, 488, 26, 12]] }, { pts: [[352, 420, 24, 14], [350, 446, 16, 10]] },
  // the wall between Jubilife and Oreburgh
  { sharp: 1.2, pts: [[378, 528, 36, 18], [392, 575, 48, 24], [398, 630, 52, 26], [428, 690, 34, 24], [446, 676, 26, 18]] },
  { pts: [[520, 598, 70, 26], [500, 700, 40, 24]] },
  // round Celestic
  { sharp: 1.2, pts: [[658, 334, 48, 24], [700, 345, 34, 20]] }, { sharp: 1.2, pts: [[640, 412, 40, 24], [680, 408, 44, 26], [740, 400, 38, 24]] },
  { pts: [[640, 460, 34, 24], [690, 448, 34, 22], [724, 436, 30, 20]] }, { pts: [[752, 345, 26, 14], [748, 400, 28, 16]] },
  // the Veil
  { sharp: 1.2, pts: [[850, 462, 44, 24], [880, 494, 58, 32], [918, 528, 62, 36], [945, 560, 46, 30]] }, { pts: [[868, 545, 28, 22], [905, 575, 26, 22]] },
  { pts: [[1022, 425, 24, 18], [1018, 460, 22, 16]] }, { sharp: 1.2, pts: [[1072, 625, 26, 18], [1108, 622, 34, 22], [1138, 604, 30, 20]] },
  { pts: [[905, 630, 16, 12], [925, 660, 14, 12]] },
  // western hills
  { sharp: 1.2, pts: [[36, 668, 28, 24], [64, 650, 46, 28], [100, 660, 48, 30]] }, { pts: [[70, 560, 24, 30], [106, 565, 24, 18]] }, { pts: [[246, 492, 16, 14], [246, 545, 12, 14]] },
  // the battle island
  { spine: true, sharp: 1.3, pts: [[860, 60, 70, 40], [905, 60, 88, 46], [945, 34, 96, 44], [960, 90, 54, 30]] },
  { sharp: 1.3, pts: [[880, 90, 84, 44], [880, 130, 62, 38], [845, 145, 40, 24]] }, { sharp: 1.2, pts: [[930, 110, 60, 36], [915, 148, 40, 26]] },
  { sharp: 1.2, pts: [[990, 190, 34, 16], [986, 230, 38, 18], [998, 264, 30, 14]] }, { sharp: 1.2, pts: [[1018, 160, 32, 14], [1036, 200, 40, 16], [1044, 245, 36, 16]] },
  // the Pokémon League, and the iron island
  { sharp: 1.3, pts: [[1122, 350, 66, 26], [1150, 380, 34, 24]] }, { pts: [[1090, 420, 24, 18], [1090, 450, 22, 14]] }, { pts: [[1204, 305, 18, 16], [1232, 306, 18, 14]] },
  { sharp: 1.2, pts: [[256, 350, 18, 16], [285, 332, 24, 18], [310, 322, 14, 10]] },
];
// round cones with a hollow in the top: [x, y, height, radius px, crater radius px, water|lava|null]
export const CONES = [
  { at: [1040, 558], h: 40, r: 36, crater: 11, fill: "water", level: 27 },
  { at: [918, 72], h: 104, r: 46, crater: 9, fill: "lava", level: 88 },
];
// what the open ground lies at, between ranges: [x, y, level]
export const LEVELS = [
  [205, 790, 6], [150, 800, 9], [100, 740, 8], [30, 740, 7], [40, 620, 9], [290, 748, 3.6], [240, 700, 9], [285, 640, 8], [360, 640, 12], [340, 720, 10], [340, 580, 12], [250, 570, 9], [315, 505, 13], [270, 420, 11], [370, 480, 15],
  [330, 400, 15], [385, 340, 20], [440, 370, 30], [495, 375, 34], [530, 375, 34], [480, 300, 36], [440, 300, 22], [380, 290, 13], [488, 240, 26], [500, 180, 20], [495, 130, 16], [430, 100, 14], [570, 85, 12], [640, 170, 10], [660, 240, 14], [720, 300, 12], [655, 300, 26],
  [480, 540, 17], [420, 505, 14], [465, 640, 17], [460, 720, 11], [455, 790, 8], [400, 850, 9], [330, 790, 8], [660, 375, 34], [720, 375, 24], [785, 360, 12], [785, 420, 14], [800, 510, 15], [840, 420, 12], [890, 410, 6], [955, 455, 20], [1025, 480, 14], [980, 550, 15], [1050, 600, 9], [1010, 620, 9],
  [690, 555, 12], [630, 560, 12], [610, 600, 11], [680, 650, 11], [640, 740, 8], [690, 820, 7], [740, 720, 5], [780, 640, 4.5], [855, 640, 3.6], [850, 725, 4.6], [900, 640, 8], [820, 780, 7], [960, 625, 8], [975, 690, 7], [1060, 665, 5], [1170, 650, 7],
  [860, 290, 7], [860, 180, 17], [810, 200, 9], [815, 140, 10], [950, 175, 10], [990, 120, 14], [1015, 200, 8], [1018, 260, 8], [1055, 320, 8], [1120, 420, 12], [1165, 385, 10], [1205, 340, 6], [1170, 200, 1.6], [1144, 80, 3], [270, 345, 6],
];

// ---- water -------------------------------------------------------------------------------------------------
export const LAKES = [
  { id: "stillwater", at: [148, 712], rx: 33, ry: 26, level: 7.2, isle: 7 },
  { id: "ember", at: [957, 624], rx: 19, ry: 23, level: 7.0, isle: 6 },
  { id: "hoar", at: [510, 84], rx: 27, ry: 23, level: 11.5, isle: 7 },
  { id: "park", at: [500, 806], rx: 17, ry: 34, level: 7.2, isle: 8, isleAt: [497, 786] },
  { id: "pond1", at: [201, 834], rx: 8, ry: 5, level: 4.6 }, { id: "pond2", at: [661, 710], rx: 7, ry: 6, level: 6 }, { id: "bath", at: [965, 130], rx: 9, ry: 7, level: 13 },
];
// Rivers from source to mouth: w is the half-width in tiles
export const RIVERS = [
  { w: 4.2, pts: [[579, 262], [580, 300], [574, 335], [572, 356], [559, 368], [553, 392], [528, 428], [506, 452], [499, 480], [496, 508], [480, 520], [462, 518], [446, 506], [438, 491], [420, 486], [404, 495], [390, 508], [366, 506], [351, 492], [350, 470], [334, 456], [290, 452], [262, 456], [236, 452]] },
  { w: 3.6, pts: [[600, 548], [592, 576], [599, 602], [610, 625], [628, 650], [634, 680], [660, 710], [686, 748], [702, 768], [722, 768]] },
  { w: 4, pts: [[757, 536], [762, 560], [768, 580], [760, 600], [752, 622], [736, 640], [728, 670], [726, 720], [722, 768], [713, 792], [718, 820], [722, 850], [716, 884]] },
  { w: 4, pts: [[722, 768], [738, 795], [755, 825], [768, 850], [778, 876]] },
  { w: 3, pts: [[874, 556], [840, 558], [804, 566], [800, 590], [808, 622], [796, 640], [770, 634], [752, 628], [736, 642]] },
  { w: 2.4, pts: [[768, 580], [780, 600], [777, 622], [772, 634]] },
  { w: 3.4, pts: [[672, 282], [680, 305], [695, 328], [716, 343], [745, 346], [772, 350], [806, 364], [845, 382], [884, 392], [896, 404]] },
  { w: 2.6, pts: [[716, 343], [734, 360], [738, 384], [730, 404], [748, 428], [758, 470], [752, 505], [757, 536]] },
  { w: 3.6, pts: [[1121, 392], [1119, 418], [1116, 440], [1114, 478]] },
  { w: 2.6, pts: [[185, 740], [176, 744], [150, 745], [120, 760], [90, 790], [70, 806]], from: 7.2 },
];

// ---- roads -------------------------------------------------------------------------------------------------
// tunnel: [from, to] in point indices, where the road goes under the mountain
export const ROADS = [
  { pts: [[205, 762], [204, 750], [240, 747], [268, 749], [288, 748]] }, { pts: [[204, 750], [186, 742], [176, 730]] },
  { pts: [[292, 732], [288, 715], [300, 702], [304, 690]] }, { pts: [[232, 629], [215, 629], [196, 631], [180, 628]] },
  { pts: [[312, 592], [314, 572], [318, 556], [317, 540]] }, { pts: [[334, 636], [352, 637], [368, 634], [382, 632], [414, 632], [424, 632]], tunnel: [3, 4] },
  { pts: [[296, 762], [293, 784], [300, 802]] }, { pts: [[322, 746], [352, 762], [382, 786], [390, 812], [398, 834], [424, 838], [444, 828]] },
  { pts: [[333, 516], [352, 515], [372, 512], [402, 511], [436, 510], [452, 522], [464, 536], [478, 548]] }, { pts: [[372, 512], [371, 480], [368, 452], [371, 440]] },
  { pts: [[480, 540], [488, 556], [476, 568], [484, 590]] },
  { pts: [[442, 372], [418, 366], [402, 372], [392, 352], [386, 344]] }, { pts: [[402, 372], [372, 398], [346, 412], [322, 428], [298, 434]] },
  { pts: [[494, 338], [470, 312], [462, 282], [482, 258], [486, 232], [482, 206], [500, 182], [494, 156], [506, 134], [522, 122], [546, 116]] },
  { pts: [[556, 372], [572, 373], [586, 372], [622, 374], [636, 375]], tunnel: [0.5, 3.4] }, { pts: [[690, 375], [716, 377], [745, 374], [768, 370], [783, 362], [790, 385], [784, 410], [788, 438], [794, 456]] },
  { pts: [[788, 438], [820, 440], [850, 434], [880, 440], [914, 448]] }, { pts: [[974, 506], [975, 530], [984, 560], [988, 600], [992, 640], [984, 664]] },
  { pts: [[790, 584], [782, 592], [760, 593], [738, 592]] }, { pts: [[634, 592], [616, 594], [606, 594], [592, 595], [578, 596], [522, 600], [508, 602]], tunnel: [1.2, 5.7] },
  { pts: [[658, 604], [648, 625], [646, 660], [652, 694], [682, 702], [700, 730], [712, 752], [734, 754], [770, 752], [800, 742], [826, 734]] },
  { pts: [[896, 700], [920, 702], [944, 700], [956, 696]] }, { pts: [[1000, 676], [1020, 666], [1046, 660], [1090, 659], [1112, 668], [1130, 672]] },
  { pts: [[988, 600], [1004, 590], [1012, 576]] }, { pts: [[991, 634], [984, 630], [978, 628]] },
  { pts: [[862, 270], [864, 257], [876, 252], [884, 240], [883, 226], [872, 216], [862, 206]] }, { pts: [[867, 256], [865, 246.5]] }, { pts: [[884, 184], [908, 180], [934, 178], [955, 170], [980, 184], [1008, 182], [1014, 205], [1012, 232], [1020, 256], [1022, 276], [1038, 292]] },
  { pts: [[866, 164], [876, 152], [894, 118], [908, 108], [906, 92]] },
  { pts: [[1108, 424], [1132, 426], [1152, 408], [1160, 376], [1184, 352], [1196, 330], [1190, 298], [1178, 220], [1166, 160], [1153, 106], [1146, 88]] },
  { pts: [[534, 818], [540, 846], [520, 852]] },
];

// ---- towns -------------------------------------------------------------------------------------------------
// box: [x0, y0, x1, y1] on the picture. streets: [half-width in tiles, points...]. squares: [x, y, radius in tiles].
// marks: landmarks, built by name in landmarks.js: [builder, x, y, turn in degrees, radius kept clear in tiles, options]
// style: roofs and walls to draw from; tall: how many storeys a house may have; dense: how tightly the blocks fill.
export const TOWNS = [
  {
    id: "twinleaf", name: "Twinleaf", full: "Twinleaf Town", sub: "Four lanes and a duck pond", box: [186, 768, 222, 814], grow: 1.9, level: 6, music: "field",
    streets: [[1.6, [204, 766], [204, 814]], [1.4, [188, 780], [222, 780]], [1.4, [186, 800], [222, 800]]], squares: [[204, 791, 5]],
    marks: [["well", 204, 791, 0, 3]], style: { roofs: ["#2f8f86", "#3a9a92", "#2a7a80"], walls: ["#f2ead8", "#e8dcc4", "#dfe2dc"], tall: 1, dense: 0.3, pave: "road", yards: 0.9, mix: { cottage: 0.6, gable: 0.4 } },
  },
  {
    id: "sandgem", name: "Sandgem", full: "Sandgem Town", sub: "Salt wind and white sand", box: [262, 726, 322, 770], grow: 1.5, level: 3.8, music: "field",
    streets: [[1.8, [292, 726], [294, 770]], [1.8, [262, 748], [322, 746]], [1.4, [272, 734], [292, 736]]], squares: [[293, 747, 5]],
    marks: [["laboratory", 273, 733, 0, 9], ["pier", 300, 789, 180, 3]], style: { roofs: ["#3f74b8", "#2f8f86", "#4a86a8"], walls: ["#f4ecdc", "#e8e2d4"], tall: 1, dense: 0.45, pave: "road", yards: 0.7, mix: { cottage: 0.45, gable: 0.4, arch: 0.15 } },
  },
  {
    id: "jubilife", name: "Jubilife", full: "Jubilife City", sub: "The great western city", box: [238, 590, 332, 688], grow: 1.25, level: 8, music: "castle",
    streets: [[3.4, [308, 590], [308, 688]], [3, [238, 628], [332, 632]], [2.4, [238, 663], [332, 663]], [2, [276, 600], [276, 688]], [2, [252, 628], [252, 688]], [1.8, [238, 608], [308, 610]], [1.8, [308, 612], [330, 612]], [1.8, [276, 645], [332, 647]], [1.8, [238, 645], [276, 645]], [1.8, [252, 678], [330, 679]]],
    squares: [[308, 630, 9], [276, 663, 6]],
    marks: [["broadcast", 288, 616, 0, 12], ["fountain", 308, 630, 0, 5], ["hall", 262, 653, 0, 11, { roof: "#8d99a8", dome: true }], ["clock", 292, 655, 0, 6], ["gatehouse", 308, 590, 0, 5]],
    style: { floor: ["pave", 1], roofs: ["#7d8894", "#8a7458", "#9aa4ac"], walls: ["#8f8d92", "#8a6e50", "#8fa3b4", "#b4b6ba", "#6f6d74", "#a48868"], tall: 6, dense: 0.96, pave: "pave", yards: 0.1, mix: { tower: 0.82, arch: 0.08, row: 0.1 } },
  },
  {
    id: "canalave", name: "Canalave", full: "Canalave City", sub: "Ships ride the canal to the sea", box: [120, 556, 180, 640], grow: 1.3, level: 3.6, music: "castle",
    canal: { w: 7.5, pts: [[148, 545], [149, 632]] },
    streets: [[2.2, [134, 560], [135, 636]], [2.2, [163, 560], [163, 636]], [1.8, [122, 590], [178, 590]], [1.8, [122, 616], [180, 616]], [2, [163, 628], [180, 628]]], squares: [[163, 612, 5]],
    marks: [["canalBridge", 149, 590, 0, 4], ["canalBridge", 149, 616, 0, 4], ["beacon", 137, 554, 0, 4], ["beacon", 161, 554, 0, 4], ["library", 172, 566, 0, 8]],
    style: { floor: ["pave", 0.95], roofs: ["#3f78b8", "#5a94c8", "#b8743c", "#c88a48"], walls: ["#f6f4f0", "#e6eaf0", "#dfe4ea"], tall: 3, dense: 0.86, pave: "pave", yards: 0.1, domes: 0.12, mix: { hip: 0.4, arch: 0.2, row: 0.25, gable: 0.15 } },
  },
  {
    id: "floaroma", name: "Floaroma", full: "Floaroma Town", sub: "A town grown out of its flowers", box: [298, 470, 334, 532], grow: 1.45, level: 13, music: "field",
    streets: [[1.6, [316, 474], [318, 532]], [1.5, [298, 512], [336, 514]], [1.5, [300, 492], [334, 494]]], squares: [[316, 503, 5]],
    marks: [["flowerfield", 316, 478, 0, 14, { r: 20 }], ["flowerfield", 303, 524, 0, 8, { r: 9 }], ["florist", 306, 500, 90, 6]], style: { roofs: ["#c4443c", "#a83a4a", "#8a5a8a", "#d8743a"], walls: ["#f6eee0", "#f0e0d0"], tall: 1, dense: 0.4, pave: "road", yards: 1, mix: { gable: 0.6, cottage: 0.4 } },
  },
  {
    id: "oreburgh", yaw: -24, name: "Oreburgh", full: "Oreburgh City", sub: "The furnaces never go out", box: [414, 592, 506, 690], grow: 1.12, level: 17, music: "ash",
    streets: [[2.4, [484, 592], [484, 664]], [2.2, [416, 632], [500, 634]], [2, [424, 612], [484, 612]], [2, [426, 612], [426, 634]], [2, [484, 650], [504, 650]], [2, [466, 634], [468, 688]], [1.8, [468, 672], [504, 672]], [1.8, [446, 612], [446, 634]]], squares: [[484, 633, 6]],
    marks: [["mine", 488, 680, 0, 11], ["furnace", 474, 652, 0, 7], ["furnace", 500, 640, 0, 6], ["hall", 440, 622, 0, 8, { roof: "#8a5a40" }], ["museum", 468, 600, 0, 9]],
    style: { floor: ["sand", 1], roofs: ["#5a5660", "#6a5a50", "#4a5260", "#8a5a3c"], walls: ["#c8c8cc", "#aeb2ba", "#c8b296", "#9a9298"], tall: 2, dense: 0.8, pave: "road", yards: 0.12, chimneys: true, mix: { row: 0.4, arch: 0.18, gable: 0.42 } },
  },
  {
    id: "eterna", yaw: -52, name: "Eterna", full: "Eterna City", sub: "The old town under the mountain", box: [446, 338, 552, 414], grow: 1.18, level: 34, music: "castle",
    streets: [[2.6, [494, 338], [493, 408], [480, 416]], [2.2, [446, 372], [552, 372]], [1.8, [470, 352], [530, 352]], [1.8, [470, 392], [516, 392]], [1.8, [470, 352], [470, 392]], [1.8, [530, 352], [530, 372]]], squares: [[494, 372, 7]],
    marks: [["ribdome", 474, 341, 0, 8], ["gatelodge", 480, 411, 0, 5], ["statue", 494, 372, 0, 4], ["manor", 487, 346, 0, 11], ["cathedral", 512, 344, 0, 11], ["garden", 520, 360, 0, 9]],
    style: { floor: ["pave", 0.6], roofs: ["#2f7a72", "#3a8a80", "#2a6a6c"], walls: ["#8a6a48", "#7a5c40", "#9a7a54", "#a48a64"], cottageWalls: ["#e8e4ee", "#dcd8e4", "#f0ece4"], tall: 4, dense: 0.8, pave: "pave", yards: 0.35, mix: { tower: 0.5, cottage: 0.36, arch: 0.14 }, north: 0.5 },
  },
  {
    id: "celestic", yaw: 58, name: "Celestic", full: "Celestic Town", sub: "Teal gables round a red shrine", box: [636, 352, 690, 398], grow: 1.4, level: 34, music: "castle",
    streets: [[1.6, [640, 375], [686, 375]], [1.5, [648, 362], [678, 362], [680, 375], [676, 389], [650, 389], [646, 375], [648, 362]]], squares: [[662, 375, 8]],
    marks: [["elderhall", 662, 356, 0, 9], ["redshrine", 662, 375, 0, 3]], style: { roofs: ["#2f7a72", "#3a8a80", "#356f74"], walls: ["#ece8f0", "#e0dce8"], tall: 1, dense: 0.45, pave: "road", yards: 0.8, mix: { cottage: 1 } },
  },
  {
    id: "snowpoint", name: "Snowpoint", full: "Snowpoint City", sub: "Where the road runs out into snow", box: [544, 58, 596, 122], grow: 1.32, shift: [6, 2], level: 12, music: "snow",
    streets: [[2, [568, 66], [568, 122]], [1.8, [546, 88], [596, 88]], [1.8, [546, 110], [594, 110]]], squares: [[568, 88, 6]],
    marks: [["icetemple", 568, 62, 0, 13], ["pier", 606, 104, 90, 3]], style: { roofs: ["#eef2fa", "#dfe6f4", "#c8d4ec"], walls: ["#9a7a5c", "#a88a6c", "#b8a894"], tall: 2, dense: 0.62, pave: "pave", yards: 0.4, chimneys: true, snow: true, mix: { gable: 0.75, cottage: 0.25 } },
  },
  {
    id: "hearthome", yaw: 28, name: "Hearthome", full: "Hearthome City", sub: "All roads meet at the great dome", box: [648, 512, 734, 600], grow: 1.28, level: 12, music: "castle",
    streets: [[3, [706, 530], [706, 598]], [2.4, [643, 578], [740, 582]], [2.2, [676, 548], [734, 548]], [2, [656, 530], [676, 548]], [2, [656, 530], [656, 578]], [2, [676, 548], [678, 596]], [2, [690, 564], [734, 564]], [1.8, [656, 562], [690, 562]], [1.8, [724, 530], [726, 580]], [1.8, [706, 530], [724, 530]]], squares: [[706, 548, 9], [678, 580, 5]],
    marks: [["gatelodge", 706, 603, 0, 5], ["gatelodge", 741, 581, 90, 5], ["gatelodge", 646, 578, 90, 5], ["dome", 688, 527, 0, 16], ["fountain", 706, 548, 0, 5], ["cathedral", 718, 520, 0, 10], ["garden", 640, 546, 0, 9]],
    style: { floor: ["pave", 0.72], roofs: ["#b8602e", "#8a4a34", "#c8683a", "#6a4238", "#5a9a5c", "#a8743e"], walls: ["#f0e6d8", "#e6d8c4", "#d8ccc4"], tall: 3, dense: 0.82, pave: "pave", yards: 0.3, mix: { hip: 0.38, arch: 0.2, gable: 0.27, row: 0.15 } },
  },
  {
    id: "solaceon", name: "Solaceon", full: "Solaceon Town", sub: "Pasture, ponds and an old tower", box: [770, 456, 836, 566], grow: 1.12, level: 15, music: "field",
    streets: [[1.8, [794, 448], [792, 566]], [1.5, [774, 498], [836, 500]], [1.5, [776, 524], [826, 526]]], squares: [[793, 510, 5]],
    marks: [["oldtower", 796, 556, 0, 7], ["pasture", 818, 482, 0, 13, { w: 26, d: 18 }], ["pasture", 776, 540, 0, 10, { w: 18, d: 14 }], ["mill", 826, 512, 0, 5], ["barn", 806, 486, 90, 6]],
    style: { roofs: ["#9a7440", "#a8844c", "#86643a"], walls: ["#a87a4c", "#c89a68", "#ecdcbc"], tall: 1, dense: 0.35, pave: "road", yards: 0.9, mix: { cottage: 0.75, gable: 0.25 } },
  },
  {
    id: "veilstone", name: "Veilstone", full: "Veilstone City", sub: "Built where a star came down", box: [920, 412, 994, 502], grow: 1.25, level: 20, music: "castle",
    streets: [[2.6, [940, 426], [940, 496]], [2.4, [920, 448], [992, 452]], [2, [940, 474], [992, 476]], [2, [974, 452], [974, 502]], [1.8, [956, 426], [956, 474]], [1.8, [924, 426], [956, 426]], [1.8, [924, 488], [974, 490]]], squares: [[956, 450, 7]],
    marks: [["gatelodge", 940, 500, 0, 5], ["emporium", 975, 424, 0, 18], ["starstone", 928, 424, 0, 9], ["fountain", 956, 450, 0, 4], ["hall", 982, 464, 0, 8, { roof: "#8a5a86" }]],
    style: { floor: ["pave", 1], roofs: ["#5a6890", "#4a5a7e", "#6a7a4a", "#7a6a80"], walls: ["#d8c8c0", "#c8b8b8", "#bcc0cc", "#cdb8a4"], tall: 3, dense: 0.9, pave: "pave", yards: 0.1, mix: { row: 0.5, tower: 0.2, hip: 0.18, arch: 0.12 } },
  },
  {
    id: "pastoria", name: "Pastoria", full: "Pastoria City", sub: "Boardwalks over the reeds", box: [822, 690, 902, 758], grow: 1.2, level: 4.6, music: "field",
    streets: [[2, [856, 686], [854, 752]], [1.8, [826, 734], [872, 736]], [1.8, [842, 712], [898, 704]], [1.5, [826, 712], [842, 712]]], squares: [[855, 725, 6]],
    marks: [["observatory", 866, 696, 0, 9], ["boardwalk", 856, 652, 0, 0], ["lookout", 856, 678, 0, 6], ["pier", 878, 752, 180, 3]],
    style: { roofs: ["#7a7238", "#8a8040", "#6a6430"], walls: ["#d8c49c", "#c8b48c", "#a88a60"], tall: 1, dense: 0.5, pave: "road", yards: 0.6, mix: { hip: 0.72, arch: 0.28 } },
  },
  {
    id: "sunyshore", name: "Sunyshore", full: "Sunyshore City", sub: "First light in all the land", box: [1132, 604, 1220, 698], grow: 1.1, level: 7, music: "castle",
    streets: [[2.4, [1130, 672], [1204, 672]], [2.2, [1180, 612], [1190, 672]], [2, [1140, 648], [1196, 648]], [2, [1146, 612], [1146, 672]], [1.8, [1146, 614], [1182, 614]], [1.8, [1168, 648], [1168, 690]]], squares: [[1168, 660, 7], [1204, 672, 6]],
    marks: [["lighthouse", 1212, 672, 0, 9], ["skywalk", 1172, 640, 0, 0, { way: [[1180, 648], [1146, 648], [1146, 672], [1146, 678]] }], ["sunmirrors", 1158, 632, 0, 9], ["hall", 1156, 660, 0, 8, { roof: "#4a78b0" }], ["pier", 1186, 704, 180, 3], ["pier", 1226, 622, 90, 3]],
    style: { floor: ["pave", 0.75], roofs: ["#3f78b0", "#c8683c", "#4a88c0", "#5a6070"], walls: ["#f2ece0", "#e4dcd0", "#b8705a", "#d8d4d0"], tall: 3, dense: 0.8, pave: "pave", yards: 0.15, mix: { row: 0.3, hip: 0.3, tower: 0.2, arch: 0.2 } },
  },
  {
    id: "fight", name: "Fight Area", sub: "Champions sharpen here", box: [818, 268, 900, 318], grow: 1.12, level: 7.5, music: "castle",
    streets: [[2.4, [862, 262], [864, 306]], [2.2, [820, 298], [900, 298]], [1.8, [834, 276], [834, 312]], [1.8, [884, 282], [884, 312]], [1.8, [834, 282], [884, 282]]], squares: [[862, 298, 7]],
    marks: [["fountain", 862, 298, 0, 4], ["arena", 864, 228, 0, 0]], style: { floor: ["pave", 0.6], roofs: ["#e8dcc0", "#d8ccb0", "#7a4a92"], walls: ["#f6f0e2", "#eae2d4"], tall: 2, dense: 0.62, pave: "pave", yards: 0.4, mix: { hip: 0.5, arch: 0.2, row: 0.3 } },
  },
  {
    id: "survival", name: "Survival Area", sub: "Living under the volcano", box: [838, 160, 890, 200], grow: 1.35, shift: [0, 4], level: 17, music: "ash",
    streets: [[1.7, [862, 160], [862, 200]], [1.6, [840, 178], [892, 182]]], squares: [[862, 180, 5]],
    marks: [["well", 862, 180, 0, 3]], style: { roofs: ["#e6d8b8", "#d0c4a8", "#7a4a92"], walls: ["#e8dcc8", "#d0c0ac"], tall: 1, dense: 0.45, pave: "road", yards: 0.5, chimneys: true, mix: { hip: 0.6, gable: 0.4 } },
  },
  {
    id: "resort", name: "Resort Area", sub: "Nobody here is in a hurry", box: [1034, 296, 1078, 342], grow: 1.5, level: 8, music: "desert",
    streets: [[1.8, [1040, 294], [1042, 342]], [1.7, [1036, 322], [1078, 324]], [1.6, [1058, 302], [1058, 324]]], squares: [[1058, 324, 5]],
    marks: [["villa", 1070, 306, 0, 10], ["pool", 1062, 338, 0, 6]], style: { roofs: ["#7a3aa8", "#e8dcc0", "#9a5ac0"], walls: ["#faf4ea", "#f4eada"], tall: 2, dense: 0.45, pave: "pave", yards: 0.9, palms: true, mix: { hip: 0.7, arch: 0.3 } },
  },
  {
    id: "grandlake", name: "Hotel Grand Lake", sub: "Summer houses down to the water", box: [952, 662, 1000, 716], grow: 1.2, level: 7, music: "desert",
    streets: [[1.8, [956, 694], [1000, 676]], [1.6, [978, 666], [978, 714]], [1.5, [960, 672], [962, 712]]], squares: [[978, 686, 5]],
    marks: [["fountain", 978, 686, 0, 4], ["pier", 984, 730, 170, 3]], style: { roofs: ["#2f9ad0", "#48b0dc", "#2a86c0"], walls: ["#ffffff", "#f6f4f0"], tall: 2, dense: 0.5, pave: "pave", yards: 1, palms: true, domes: 0.2, mix: { hip: 0.8, arch: 0.2 } },
  },
];

// Places outside the towns: a landmark, its clearing (radius in tiles) and the ground it needs.
export const SITES = [
  { id: "verity", name: "Lake Verity", sub: "Something sleeps under the island", at: [148, 712], view: 110, mark: ["cavern", 148, 712, 0], music: "field" },
  { id: "valor", name: "Lake Valor", sub: "Red at every sunset", at: [957, 624], view: 90, mark: ["cavern", 957, 624, 0], music: "field" },
  { id: "acuity", name: "Lake Acuity", sub: "It has never once thawed whole", at: [510, 84], view: 100, mark: ["cavern", 510, 84, 0], music: "snow" },
  { id: "coronet", tag: [574, 748], name: "Mt. Coronet", sub: "Spear Pillar stands above the clouds", at: [582, 482], view: 230, level: 238, r: 15, mark: ["summit", 582, 482, 0], music: "cold", tilt: 20 },
  { id: "windworks", name: "Valley Windworks", sub: "Seven sails over the river", at: [424, 498], view: 90, level: 14.5, r: 9, mark: ["windworks", 418, 500, 0], music: "field" },
  { id: "cycling", name: "Cycling Road", sub: "One bridge, a mile of sky", at: [480, 480], view: 170, music: "field", span: [[480, 418, 33.4], [480, 543, 17.6]], tilt: 30, yaw: -60 },
  { id: "route205", name: "Route 205", sub: "A rest house on the way to the forest", at: [371, 434], view: 50, level: 19, r: 10, mark: ["resthouse", 371, 434, 0], music: "field" },
  { id: "chateau", name: "Old Chateau", sub: "A light moves in the attic", at: [385, 336], view: 60, level: 20, r: 14, mark: ["chateau", 385, 335, 0], music: "cold" },
  { id: "ironworks", name: "Fuego Ironworks", sub: "Three furnaces, never cold", at: [309, 414], view: 60, level: 12, r: 15, mark: ["ironworks", 309, 413, 0], music: "ash" },
  { id: "palpark", name: "Pal Park", sub: "Hedges, lawns and a drowned tower", at: [465, 790], view: 170, level: 8.4, r: 0, mark: ["park", 470, 790, 0], music: "field" },
  { id: "mansion", name: "Pokémon Mansion", sub: "A garden longer than the house", at: [678, 654], view: 110, level: 11, rect: [660, 614, 697, 694], mark: ["estate", 678, 654, 0], music: "castle" },
  { id: "marsh", name: "The Great Marsh", sub: "Mind the boards", at: [856, 646], view: 110, level: 3.2, rect: [826, 624, 888, 674], music: "field", marsh: true },
  { id: "sendoff", name: "Sendoff Spring", sub: "A lake inside a dead volcano", at: [1040, 558], view: 120, music: "cold", tilt: 40 },
  { id: "stark", name: "Stark Mountain", sub: "Not a dead volcano", at: [918, 74], view: 200, music: "ash", tilt: 24 },
  { id: "league", name: "Pokémon League", sub: "The last castle, over the falls", at: [1120, 388], view: 140, level: 33, r: 22, mark: ["league", 1121, 374, 0], music: "castle", tilt: 34 },
  { id: "seabreak", name: "Seabreak Path", sub: "Sand all the way to the end", at: [1166, 170], view: 150, music: "desert" },
  { id: "paradise", name: "Flower Paradise", sub: "Flowers at the end of the sand", at: [1145, 80], view: 60, level: 3.4, r: 15, mark: ["starmeadow", 1145, 80, 0], music: "field" },
  { id: "iron", name: "Iron Island", sub: "Worked out, mostly", at: [277, 344], view: 90, level: 8, r: 8, mark: ["ironmine", 268, 350, 0], music: "ash" },
  { id: "fullmoon", name: "Fullmoon Island", sub: "One pool, no path", at: [228, 125], view: 70, level: 7, r: 9, mark: ["moonpool", 228, 125, 0], music: "cold" },
  { id: "battletower", name: "Battle Tower", sub: "A hundred floors of argument", at: [865, 233], view: 90, level: 9, r: 21, mark: ["proving", 865, 232, 0], music: "castle" },
  { id: "battlepark", name: "Battle Park", sub: "Terraces, moats and dares", at: [830, 226], view: 90, level: 9, rect: [806, 196, 846, 258], mark: ["battlepark", 826, 227, 0], music: "castle" },
  { id: "route228", name: "Route 228", sub: "Sand between two walls", at: [1016, 226], view: 110, music: "desert", tilt: 36 },
  { id: "route226", name: "Route 226", sub: "Hot water, cold air", at: [965, 134], view: 60, level: 13.4, r: 14, mark: ["baths", 965, 134, 0], music: "cold" },
  { id: "route217", name: "Route 217", sub: "Three lodges between the drifts", at: [492, 180], view: 110, music: "snow" },
  { id: "eternaforest", name: "Eterna Forest", sub: "Easy to walk into", at: [350, 372], view: 130, music: "cold" },
  { id: "temple", name: "Snowpoint Temple", sub: "Older than the snow", at: [574, 63], view: 46, music: "snow", tilt: 30 },
  { id: "mine", name: "Oreburgh Mine", sub: "Coal, all the way down", at: [488, 682], view: 50, music: "ash" },
];
// small houses along the roads: [x, y, turn, roof, wall]
export const LONE = [
  [516, 146, 0, "#d99a35", "#a88a6c", 1], [480, 168, 60, "#d99a35", "#a88a6c", 1], [478, 240, 90, "#d99a35", "#a88a6c", 1], [1078, 654, 0, "#c86a3c", "#e4d2ba"], [1090, 654, 0, "#c86a3c", "#e4d2ba"], [926, 696, 0, "#c86a3c", "#e4d2ba"],
  [796, 434, 20, "#d06a9a", "#f4e8e0"], [781, 354, 0, "#d99a35", "#e6d6b8"], [734, 748, 0, "#c0683a", "#d8b88a"], [388, 806, -80, "#4a7ab0", "#e8dcc0"], [1100, 418, 0, "#d99a35", "#e2dccf"], [950, 160, 0, "#4a8a50", "#d8ccd4"], [444, 820, 0, "#d99a35", "#ecdcc2"], [772, 498, 90, "#d99a35", "#ecdcbc"],
];
// open country: [x, y, radius px, how open 0..1, flowers]
export const MEADOWS = [
  [318, 498, 44, 1, 1], [790, 500, 52, 0.9, 0.5], [660, 375, 36, 1, 0.3], [204, 790, 24, 1, 0.4], [420, 512, 34, 0.8, 0.4], [465, 790, 62, 1, 0.6], [678, 654, 28, 1, 0], [820, 436, 34, 0.7, 0.3], [785, 400, 24, 0.7, 0.4], [320, 546, 30, 0.7, 0.2], [385, 640, 18, 0.6, 0.2], [292, 710, 20, 0.7, 0.2],
  [360, 800, 20, 0.5, 0.2], [1144, 80, 22, 1, 1], [850, 640, 40, 0.75, 0.1], [1040, 660, 40, 0.7, 0.2], [990, 580, 22, 0.6, 0.3], [820, 750, 30, 0.6, 0.2], [770, 595, 26, 0.7, 0.1], [865, 290, 40, 0.8, 0.2], [1045, 300, 30, 0.6, 0.4], [1190, 345, 26, 0.7, 0.4], [928, 182, 30, 0.9, 0.3], [492, 180, 26, 0.7, 0], [300, 434, 22, 0.5, 0.2], [940, 292, 16, 1, 0.3], [495, 552, 20, 0.8, 0.3],
];
// look of the light: [look, x, y, radius px, weight]
export const LOOKS_AT = [["wood", 640, 700, 60, 0.7], ["wood", 620, 540, 30, 0.6], ["wood", 330, 390, 50, 0.5], ["oasis", 1060, 320, 50, 0.7], ["oasis", 1016, 220, 36, 0.8], ["oasis", 1040, 690, 60, 0.5], ["lava", 910, 60, 34, 0.4], ["winter", 580, 470, 46, 0.5]];
