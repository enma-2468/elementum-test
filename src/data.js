/* Every chapter is a time range inside elementum.mp4 (seconds). Copy is the film's own captions.
   spot = hotspot position on the hub frame, as 0..1 of the film's width and height. */
export const HUB = 157.4, INTRO = 150.9;   // the night pull-back from the office windows ends on the hub frame
export const CH = [
  { n: 'Location', title: 'Elementum at one-north', text: 'Positioned in the leading biomedical sciences hub at the heart of Asia.', clip: [5.6, 24.4], rate: 1.6, spot: [.26, .47] },
  { n: 'Connectivity', title: 'Excellent connectivity', text: 'A 5-min walk to Buona Vista MRT and 2 mins drive to expressway.', clip: [25.4, 38.3], rate: 1.5, spot: [.22, .64] },
  { n: 'Architecture', title: 'Smart and future-proof', text: 'Designed by Skidmore, Owings & Merrill and DCA Architects.', clip: [38.7, 42.2], rate: 1, spot: [.72, .22], floors: Array.from({ length: 12 }, (_, i) => 12 - i) },
  { n: 'Sustainability', title: 'Designed with sustainability in mind', text: 'Awarded the BCA Green Mark Platinum Award, with green features optimised to improve overall energy performance.', clip: [43.7, 62.6], rate: 1.8, spot: [.45, .36] },
  { n: 'Ecosystem', title: 'A ready-made ecosystem', list: ['Collaborative ecosystem', 'Ready pool of talents', 'Integrated lifestyle amenities', 'Vast community spaces'], clip: [63.2, 71.4], rate: 1, spot: [.59, .51] },
  { n: 'A day here', title: 'A day at Elementum', clip: [74.6, 106.6], rate: 1, day: [
    [74.6, '08:50', 'Arrive at Elementum'], [79.9, '09:00', 'Run experiments at lab'],
    [82.9, '11:00', 'Brainstorming at biophilic terraces'], [85.4, '13:00', 'Collaborative discussion at sky terrace'],
    [89.6, '14:00', 'Meet consultants in the office'], [94.9, '15:00', 'Present to investors at cafés'],
    [99.1, '17:00', 'Join a community event at the plaza'], [102.4, '18:00', 'Pick up your bicycle from the bicycle station']] },
  { n: 'Rail corridor', title: 'Rail Corridor · Buona Vista node', text: 'Experience a space designed to co-exist with nature.', clip: [107.2, 114.3], rate: 1, spot: [.33, .75] },
  { n: 'The Plaza', title: 'The Plaza', text: 'Designed for individuals to congregate, collaborate and create.', clip: [114.6, 134.8], rate: 1.8, spot: [.55, .71] },
  { n: 'Security', title: 'State-of-the-art security', text: 'Real-time security monitoring system, 24-hour patrols and secured access.', clip: [135.7, 142.9], rate: 1.2 },
  { n: 'Labs', title: 'Spanning 12 storeys', text: 'Over 280,000 sq ft of biomedical business park space.', clip: [143.5, 150.5], rate: 1, spot: [.67, .42] },
];

/* Architecture lands on the tower (the 42.2 s frame), and its 12 terraced floors are drawn over it in the film's pixels (1920×1080).
   Each line is one floor slab, top down (ceiling of level 12 … floor of level 1): up the curved left face, along its terrace,
   across the right tower. Traced from that frame by tools/trace_floors.cjs: rerun it if the clip's end frame changes. */
export const SLABS = [
  '700,237 780,171 804,173 820,171 836,178 872,181 930,192 944,192 982,198 998,205 1016,206 1018,211 1320,191 1388,237',
  '700,272 772,213 788,206 1034,240 1036,245 1320,227 1388,270',
  '700,306 772,253 796,242 930,259 954,261 968,259 986,266 1022,271 1042,272 1058,269 1064,272 1066,277 1320,263 1388,302',
  '700,334 772,311 796,308 816,302 950,302 1006,297 1034,305 1062,308 1064,313 1320,299 1388,335',
  '700,373 816,316 976,330 1050,341 1052,346 1320,336 1388,368',
  '700,411 826,354 930,364 964,365 1052,377 1054,383 1320,373 1388,402',
  '700,440 844,394 1050,412 1052,416 1320,410 1388,431',
  '700,484 856,436 1060,450 1062,455 1320,446 1388,468',
  '700,519 868,480 900,483 914,480 970,487 984,485 1000,488 1058,490 1098,495 1110,493 1112,489 1320,483 1388,502',
  '700,555 900,526 918,529 974,528 988,532 1018,533 1036,529 1084,536 1086,540 1320,546 1388,545',
  '700,592 908,575 1036,579 1060,577 1146,585 1158,583 1160,578 1320,569 1388,569',
  '700,628 928,624 1136,627 1138,631 1320,632 1388,632',
  '700,665 944,675 1142,675 1144,680 1320,681 1388,681',
].map(s => s.split(' ').map(p => p.split(',').map(Number)));

export const pad = n => String(n).padStart(2, '0');
