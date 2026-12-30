/**
 * The cast: twelve strangers, the normal visitor, and a stand-in for people's own strangers.
 * Each is a bust behind a round peephole.
 *
 * The light tells the story. Porch light on: they got in. Half in the shade, like a door left
 * ajar: they struggled. Dark, with only the eyes still shining: they are outside. Mist: we
 * could not tell.
 *
 * Shapes end on the edge of the lens by their own geometry. That way no clip path is needed,
 * so there are no ids that could clash when many of them are on one page.
 */

import type { Verdict } from '../core/types.ts';
import { COLOR } from './brand.ts';
import { escapeAttribute, escapeHtml } from './text.ts';

/** Center and radius of the lens in the 120 by 120 box. The ring covers its edge. */
const C = 60;
const R = 54;

const { ink, white } = COLOR;

interface Eye {
  x: number;
  y: number;
  r: number;
}

interface Mouth {
  x: number;
  y: number;
  w: number;
}

interface Look {
  /** Everything except the face, back to front. */
  body: string;
  eyes: readonly [Eye, Eye];
  mouth?: Mouth;
  /** Eyes that stay closed. */
  closed?: boolean;
  /** Color of relaxed eyelids. */
  lids?: string;
}

type Draw = (verdict: Verdict) => Look;

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

const n = (value: number): string => String(Math.round(value * 100) / 100);

/** Half the width of the lens at height y. */
const halfWidth = (y: number): number => Math.sqrt(Math.max(0, R * R - (y - C) ** 2));

/** Lower and upper edge of the lens at x. */
const floorAt = (x: number): number => C + Math.sqrt(Math.max(0, R * R - (x - C) ** 2));
const ceilingAt = (x: number): number => 2 * C - floorAt(x);

const shape = (d: string, fill: string): string => `<path fill="${fill}" d="${d}"/>`;

const stroke = (d: string, color: string, width: number, extra = ''): string =>
  `<path fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round" d="${d}"${extra}/>`;

const circle = (x: number, y: number, r: number, fill: string, extra = ''): string =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${extra}/>`;

const box = (x: number, y: number, w: number, h: number, r: number, fill: string): string =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${fill}"/>`;

/** Closes a shape along the lower edge of the lens, from its right end back to its left end. */
const alongFloor = (left: number): string => `A${R} ${R} 0 0 1 ${n(left)} ${n(floorAt(left))}Z`;

/** Neck and shoulders. `top` is where the collar sits. */
function shoulders(color: string, cx: number, top: number, reach: number, neck?: string): string {
  const left = cx - reach;
  const right = cx + reach;
  const throat = neck ? box(cx - 8, top - 12, 16, 22, 6, neck) : '';
  return (
    throat +
    shape(
      `M${n(left)} ${n(floorAt(left))}C${n(left)} ${n(top + 13)} ${n(left + 12)} ${n(top + 4)} ${n(cx - 12)} ${n(top)}` +
        `C${n(cx - 8)} ${n(top + 9)} ${n(cx + 8)} ${n(top + 9)} ${n(cx + 12)} ${n(top)}` +
        `C${n(right - 12)} ${n(top + 4)} ${n(right)} ${n(top + 13)} ${n(right)} ${n(floorAt(right))}${alongFloor(left)}`,
      color,
    )
  );
}

function polygon(cx: number, cy: number, r: number, sides: number, turn: number): string {
  const points: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = turn + (i * 2 * Math.PI) / sides;
    points.push(`${n(cx + r * Math.cos(angle))} ${n(cy + r * Math.sin(angle))}`);
  }
  return `M${points.join('L')}Z`;
}

// ---------------------------------------------------------------------------
// The twelve
// ---------------------------------------------------------------------------

const translator: Draw = () => ({
  body:
    shoulders('#0E4A63', 43, 90, 29, '#0F7F7B') +
    circle(43, 65, 23.5, '#18A39D') +
    shape(
      'M18 74C13 48 25 38 43 38C61 38 73 48 68 74C64 74 62 70 62 62C62 58 60 55 57 53C47 58 34 57 27 53C24 56 24 60 24 63C24 70 22 74 18 74Z',
      '#0E4A63',
    ) +
    shape(
      'M67 18.500H89.500A9 9 0 0 1 98.500 27.500V38.500A9 9 0 0 1 89.500 47.500H83L71 61.500L72 47.500H67A9 9 0 0 1 58 38.500V27.500A9 9 0 0 1 67 18.500Z',
      white,
    ) +
    stroke('M63 40L68 26.500L73 40M64.800 36H71.200', ink, 3.2) +
    stroke(
      'M79 29H93M86 25.500V29M90.500 29C89 33.500 85.500 38 80 40.500M82 33C84 36.500 87.500 39.500 92.500 40.500',
      ink,
      2.9,
    ),
  eyes: [
    { x: 34, y: 66.5, r: 7.6 },
    { x: 52, y: 66.5, r: 7.6 },
  ],
  mouth: { x: 43, y: 78, w: 13 },
});

const blocker: Draw = () => ({
  body:
    shoulders('#2A3550', 60, 88, 37, '#B1341D') +
    shape('M48 88L60 107L72 88L66 85.500L60 93L54 85.500Z', white) +
    shape('M57 92.500H63L64.500 103.500L60 109.500L55.500 103.500Z', '#B1341D') +
    shape(polygon(C, 52.5, 37, 8, Math.PI / 8), '#E5472B') +
    `<path fill="none" stroke="${white}" stroke-width="3.400" stroke-linejoin="round" d="${polygon(C, 52.5, 31, 8, Math.PI / 8)}"/>`,
  eyes: [
    { x: 48.5, y: 49.5, r: 9.4 },
    { x: 71.5, y: 49.5, r: 9.4 },
  ],
  mouth: { x: 60, y: 65, w: 19 },
});

const decliner: Draw = () => ({
  body:
    shoulders('#1D7450', 38, 90, 27, '#D96A88') +
    stroke('M52 103L84 81', '#1D7450', 14) +
    circle(37, 64, 22.5, '#F68FAB') +
    shape(
      'M13.500 66C10 48 17 36 30 36C32 28 46 24 58 29C66 33 65 44 60 55C54 55 49 52 46 48C40 54 28 56 21 53C18 56 17 61 13.500 66Z',
      '#7D2239',
    ) +
    // A cookie with one bite taken out of it, and that was enough.
    shape(
      'M96.500 35A17 17 0 1 1 74.300 49.500A6.200 6.200 0 0 0 81.500 44.500A6.500 6.500 0 0 0 90.500 40A6 6 0 0 0 96.500 35Z',
      '#C9823F',
    ) +
    [
      [89, 48.5],
      [98.5, 45.5],
      [96.5, 57],
      [85.5, 58.5],
    ]
      .map(([x = 0, y = 0]) => circle(x, y, 2.7, '#5C3115'))
      .join('') +
    circle(89.5, 75, 7.6, '#F68FAB') +
    stroke('M86.500 72L88 65.500', '#F68FAB', 5.4),
  eyes: [
    { x: 28.5, y: 66, r: 7.4 },
    { x: 46, y: 66, r: 7.4 },
  ],
  mouth: { x: 37, y: 77, w: 12 },
});

const tabber: Draw = () => ({
  body:
    shoulders('#1C4BC0', 60, 93, 36, '#7E8FB0') +
    // The ring that shows where the keyboard is.
    `<rect x="24" y="15.500" width="72" height="75" rx="18" fill="none" stroke="#2466F0" stroke-width="5"/>` +
    box(31, 22.5, 58, 61, 13, '#A9B6CE') +
    box(35, 22.5, 50, 52, 11, '#EEF2FA') +
    stroke('M47.500 33.500H61.500M57 29L61.500 33.500L57 38M67.500 28.500V38.500', '#1C4BC0', 3.6),
  eyes: [
    { x: 50, y: 52.5, r: 8.6 },
    { x: 70, y: 52.5, r: 8.6 },
  ],
  mouth: { x: 60, y: 65, w: 14 },
});

const listener: Draw = () => ({
  body:
    shoulders('#0F5638', 60, 90, 36, '#1F8A54') +
    circle(60, 60, 27.5, '#33B571') +
    stroke('M29.500 60A30.500 30.500 0 0 1 90.500 60', ink, 7) +
    box(20, 48, 16, 30, 7.5, ink) +
    box(84, 48, 16, 30, 7.5, ink) +
    box(30, 51, 7.5, 24, 3.7, '#FF7D5C') +
    box(82.5, 51, 7.5, 24, 3.7, '#FF7D5C'),
  eyes: [
    { x: 49.5, y: 61, r: 7.2 },
    { x: 70.5, y: 61, r: 7.2 },
  ],
  closed: true,
  mouth: { x: 60, y: 73, w: 16 },
});

const magnifier: Draw = () => ({
  body:
    shoulders('#154268', 50, 90, 35, '#3A8AC4') +
    circle(49, 60, 27, '#5DB3EE') +
    shape(
      'M21.500 64C16 40 30 29 48 29C66 29 77 38 76 50C63 53 50 48 44 41C41 51 31 55 25 56C23 58 23 61 21.500 64Z',
      '#154268',
    ) +
    stroke('M88 73L99 86', '#8A4728', 9.5) +
    circle(75, 57, 21.5, '#E6F4FF', ` stroke="${ink}" stroke-width="6"`),
  eyes: [
    { x: 38, y: 62, r: 7.2 },
    { x: 75, y: 57, r: 15.5 },
  ],
  mouth: { x: 44, y: 77.5, w: 12 },
});

const oldPhone: Draw = (verdict) => {
  const bar = verdict === 'turned-away' ? white : ink;
  const bars = [0, 1, 2, 3]
    .map((i) => {
      const h = 7.5 + i * 5.5;
      const x = 83 + i * 6.6;
      const y = 72 - h;
      return i === 0
        ? box(x, y, 5, h, 1.6, bar)
        : `<rect x="${n(x + 0.7)}" y="${n(y + 0.7)}" width="3.600" height="${n(h - 1.4)}" rx="1.300" fill="none" stroke="${bar}" stroke-width="1.400" opacity=".6"/>`;
    })
    .join('');
  return {
    body:
      shoulders('#5F6A82', 53, 99, 31, '#27304A') +
      box(65, 9.5, 6.5, 14, 3, '#27304A') +
      box(29, 16, 48, 82, 10, '#4C5B86') +
      box(34, 29, 38, 46, 4, '#C4EEDC') +
      stroke('M46.500 22.500H59.500', '#A9B5D1', 3.2) +
      `<circle cx="53" cy="86.500" r="5" fill="none" stroke="#A9B5D1" stroke-width="2.800"/>` +
      bars,
    eyes: [
      { x: 44, y: 46.5, r: 7.8 },
      { x: 62, y: 46.5, r: 7.8 },
    ],
    mouth: { x: 53, y: 60.5, w: 14 },
  };
};

const assistant: Draw = () => ({
  body:
    shoulders('#2B867D', 60, 84, 36, '#1F6A62') +
    stroke('M60 30V20', ink, 4) +
    circle(60, 17.5, 5.6, '#F0563A') +
    box(22.5, 43, 12, 19, 5, '#2B867D') +
    box(85.5, 43, 12, 19, 5, '#2B867D') +
    box(29, 28, 62, 48, 16, '#85DCCD') +
    `<g transform="rotate(-5 60 94)">` +
    shape('M41 79H75L82 86V110H41Z', white) +
    shape('M75 79L82 86H75Z', '#C3CCDC') +
    stroke('M48 88H67M48 96H74', '#8D98AF', 3.6) +
    `</g>` +
    circle(39.5, 97, 6.8, '#85DCCD') +
    circle(83.5, 93, 6.8, '#85DCCD'),
  eyes: [
    { x: 48, y: 48.5, r: 9.2 },
    { x: 72, y: 48.5, r: 9.2 },
  ],
  mouth: { x: 60, y: 62.5, w: 15 },
});

const firewalled: Draw = () => {
  const top = 68;
  const course = 12;
  const joints: string[] = [];
  for (let row = 0; top + row * course < C + R; row++) {
    const y = top + row * course;
    if (row > 0) joints.push(`M${n(C - halfWidth(y))} ${n(y)}H${n(C + halfWidth(y))}`);
    for (let x = row % 2 ? 12 : 24; x < 2 * C; x += 24) {
      const end = Math.min(y + course, floorAt(x));
      if (Math.abs(x - C) < R - 2 && end - y > 2) joints.push(`M${n(x)} ${n(y)}V${n(end)}`);
    }
  }
  const left = C - halfWidth(top);
  const fingers = [26, 33.6, 41.2, 78.8, 86.4, 94]
    .map((x) => box(x - 3.7, top - 7.5, 7.4, 16, 3.7, '#4B8DF2'))
    .join('');
  return {
    body:
      circle(60, 54, 28, '#4B8DF2') +
      shape(
        'M30.500 58C25 34 40 21 60 21C80 21 95 34 89.500 58C85 55 84 49 83 43C75 45 66 42 60 35C54 42 45 45 37 43C36 49 35 55 30.500 58Z',
        '#1A2F5C',
      ) +
      shape(`M${n(left)} ${top}H${n(C + halfWidth(top))}${alongWall(left, top)}`, '#C2553A') +
      stroke(joints.join(''), '#F3CDB9', 2.6) +
      stroke(`M${n(left)} ${top}H${n(C + halfWidth(top))}`, '#F3CDB9', 2.6) +
      fingers,
    eyes: [
      { x: 48.5, y: 54, r: 8.8 },
      { x: 71.5, y: 54, r: 8.8 },
    ],
  };
};

/** The rest of a wall: from its right end down along the lens and back up to its left end. */
const alongWall = (left: number, top: number): string => `A${R} ${R} 0 0 1 ${n(left)} ${n(top)}Z`;

const nightOwl: Draw = () => ({
  body:
    shape(
      `M21 ${n(floorAt(21))}C15 76 19 48 23 23C33 25 41 30 47 35C55 32 65 32 73 35C79 30 87 25 97 23C101 48 105 76 99 ${n(floorAt(99))}${alongFloor(21)}`,
      '#38558A',
    ) +
    circle(42.5, 57, 18.5, '#F7E8CA') +
    circle(77.5, 57, 18.5, '#F7E8CA') +
    shape('M60 61L66.800 69.500L60 79L53.200 69.500Z', '#EF7C32') +
    shape('M66 85A11.500 11.500 0 1 0 66 104.500A9.800 9.800 0 0 1 66 85Z', '#F7E8CA'),
  eyes: [
    { x: 43.5, y: 57, r: 12 },
    { x: 76.5, y: 57, r: 12 },
  ],
});

const calmOne: Draw = () => ({
  body:
    stroke('M90 60V104', '#7A5636', 5) +
    circle(89.5, 45, 17.5, white, ` stroke="${ink}" stroke-width="4"`) +
    stroke('M84 38V52M95 38V52', ink, 5.2) +
    // Head to one side, chin in a thick collar.
    `<g transform="rotate(-7 44 64)">` +
    shape('M20 68C17 46 27 34 44 34C61 34 71 46 68 68C66 84 22 84 20 68Z', '#B7C6D8') +
    `</g>` +
    shape(
      `M12 ${n(floorAt(12))}C15 90 22 86 28 85H64C76 86 84 90 90 ${n(floorAt(90) - 8)}V${n(floorAt(90))}${alongFloor(12)}`,
      '#2C7A74',
    ) +
    box(24, 77, 44, 14, 7, '#3E9A92') +
    circle(90, 88, 7.4, '#B7C6D8'),
  eyes: [
    { x: 34.5, y: 60.5, r: 8.2 },
    { x: 54, y: 58.5, r: 8.2 },
  ],
  lids: '#B7C6D8',
  mouth: { x: 45, y: 70, w: 12 },
});

const realName: Draw = () => ({
  body:
    shoulders('#96324F', 60, 68, 44, '#D46F55') +
    circle(60, 44, 21.5, '#F4957A') +
    [
      [40.5, 40],
      [44, 28],
      [54, 21.5],
      [66, 21.5],
      [76, 28],
      [79.5, 40],
    ]
      .map(([x = 0, y = 0]) => circle(x, y, 8, '#3A2130'))
      .join('') +
    shape('M41 40C44 28 52 24 60 24C68 24 76 28 79 40C70 37 64 34 60 31C56 34 50 37 41 40Z', '#3A2130') +
    box(28, 74, 64, 31, 5.5, white) +
    shape('M28 82.500V79.500A5.500 5.500 0 0 1 33.500 74H86.500A5.500 5.500 0 0 1 92 79.500V82.500Z', '#2466F0') +
    // "Nguyễn", as people who have that name write it.
    stroke(
      'M35.500 100V90.500L42 100V90.500' +
        'M51.500 95.800A3 3 0 1 1 51.500 95.600M51.500 93V100.300A2.900 2.900 0 0 1 46.500 101.600' +
        'M55 93.200V97A2.700 2.700 0 0 0 60.400 97V93.200M60.400 97V100' +
        'M63.500 93.200L66.500 99.600M69.600 93.200L65.600 102.300' +
        'M72.400 96.500H78A2.900 2.900 0 1 0 77 99' +
        'M72.600 90.900L75.200 88.900L77.800 90.900M72.800 87C73.800 85.500 74.800 85.700 75.400 86.200S77 86.900 78 85.500' +
        'M81.500 100V93.200M81.500 96A2.700 2.700 0 0 1 86.900 96V100',
      ink,
      2.1,
    ),
  eyes: [
    { x: 51, y: 45.5, r: 7.5 },
    { x: 69, y: 45.5, r: 7.5 },
  ],
  mouth: { x: 60, y: 56, w: 13 },
});

/** The normal visitor: nothing in the way, and a mouse. */
const you: Draw = () => ({
  body:
    shoulders('#56657F', 54, 90, 36, '#AEB7C8') +
    circle(54, 59, 27, '#DDE3EE') +
    `<path fill="${ink}" stroke="${white}" stroke-width="3.400" stroke-linejoin="round" d="M77 58V92L85.300 84.800L91.300 97.800L98 94.700L92 82L103 81Z"/>`,
  eyes: [
    { x: 44.5, y: 59, r: 8.4 },
    { x: 64, y: 59, r: 8.4 },
  ],
  mouth: { x: 54, y: 72, w: 16 },
});

// ---------------------------------------------------------------------------
// Everybody else
// ---------------------------------------------------------------------------

const GUESTS = [
  { face: '#F4957A', dark: '#C9694F', wear: '#1D5F8A', hair: '#3A2130' },
  { face: '#5DB3EE', dark: '#3A8AC4', wear: '#A33B2A', hair: '#123A5C' },
  { face: '#33B571', dark: '#1F8A54', wear: '#263A66', hair: '#0D4029' },
  { face: '#F68FAB', dark: '#D96A88', wear: '#0E5F5B', hair: '#6E1D33' },
  { face: '#85DCCD', dark: '#55B3A4', wear: '#8A3350', hair: '#155A54' },
  { face: '#B7C6D8', dark: '#8EA2BA', wear: '#1D7450', hair: '#5A6D92' },
] as const;

const HAIR = [
  // A cap.
  'M31 52C29 32 43 25 58 25C73 25 87 32 85 52C91 52 96 54 96 57H31Z',
  // Two buns.
  'M31 58C27 38 40 29 58 29C76 29 89 38 85 58C81 52 80 47 78 44C68 46 48 46 38 44C36 47 35 52 31 58ZM22 31A10 10 0 1 1 42 31A10 10 0 1 1 22 31ZM74 31A10 10 0 1 1 94 31A10 10 0 1 1 74 31Z',
  // Long, with a middle parting.
  'M30 84C22 48 34 27 58 27C82 27 94 48 86 84H78C82 66 80 52 74 46C66 46 60 42 58 37C56 42 50 46 42 46C36 52 34 66 38 84Z',
] as const;

/** A guest who is not one of the twelve. The id picks the look, so it stays the same every time. */
function guest(id: string): Draw {
  let hash = 7;
  for (const char of id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  const look = GUESTS[hash % GUESTS.length] ?? GUESTS[0];
  const hair = HAIR[Math.floor(hash / GUESTS.length) % HAIR.length] ?? HAIR[0];
  return () => ({
    body:
      shoulders(look.wear, 58, 91, 37, look.dark) +
      circle(58, 60, 27, look.face) +
      shape(hair, look.hair) +
      circle(29, 86, 13.5, white, ` stroke="${ink}" stroke-width="3.600"`) +
      stroke('M22.500 86H29.500M26 82.500V89.500M33.500 91V81L31.800 82.400', ink, 2.6),
    eyes: [
      { x: 48.5, y: 62, r: 8.2 },
      { x: 67.5, y: 62, r: 8.2 },
    ],
    mouth: { x: 58, y: 75, w: 15 },
  });
}

const CAST: Record<string, Draw> = {
  you,
  translator,
  blocker,
  decliner,
  tabber,
  listener,
  magnifier,
  'old-phone': oldPhone,
  assistant,
  firewalled,
  'night-owl': nightOwl,
  'calm-one': calmOne,
  'real-name': realName,
};

// ---------------------------------------------------------------------------
// Mood
// ---------------------------------------------------------------------------

function eye({ x, y, r }: Eye, look: Look, verdict: Verdict): string {
  if (look.closed) {
    const smiling = verdict === 'got-in';
    const from = smiling ? y + r * 0.35 : y - r * 0.2;
    const bend = smiling ? y - r * 1.05 : y + r * 1.05;
    return stroke(
      `M${n(x - r)} ${n(from)}Q${n(x)} ${n(bend)} ${n(x + r)} ${n(from)}`,
      verdict === 'turned-away' ? white : ink,
      4,
    );
  }
  const pupil = r * 0.6;
  let out =
    circle(x, y, r, white) + circle(x, y, pupil, ink) + circle(x - pupil * 0.36, y - pupil * 0.4, pupil * 0.34, white);
  if (look.lids && verdict === 'got-in') {
    // Relaxed, not bored: the lids are lower on the outside and leave the pupil free.
    const nose = x < look.eyes[1].x ? 1 : -1;
    const at = (angle: number): string =>
      `${n(x + (r + 0.8) * Math.cos(angle) * nose)} ${n(y - (r + 0.8) * Math.sin(angle))}`;
    out += shape(
      `M${at(Math.PI * 1.02)}A${n(r + 0.8)} ${n(r + 0.8)} 0 0 ${nose === 1 ? 1 : 0} ${at(Math.PI * 0.2)}Q${n(x)} ${n(y - r * 0.5)} ${at(Math.PI * 1.02)}Z`,
      look.lids,
    );
  }
  return out;
}

function brows([left, right]: Look['eyes'], verdict: Verdict): string {
  if (verdict !== 'struggled' && verdict !== 'unsure') return '';
  /** `inner` is how much the end near the nose is raised, `lift` the distance from the eye. */
  const brow = ({ x, y, r }: Eye, nose: 1 | -1, inner: number, lift: number): string => {
    const w = Math.min(r, 9.5) * 0.72 * nose;
    const at = y - r - lift;
    return stroke(`M${n(x - w)} ${n(at + inner)}L${n(x + w)} ${n(at - inner)}`, ink, 3.3);
  };
  return verdict === 'struggled'
    ? brow(left, 1, 2.2, 3.6) + brow(right, -1, 2.2, 3.6)
    : brow(left, 1, 0, 3.4) + brow(right, -1, -1.5, 6);
}

function mouth({ x, y, w }: Mouth, verdict: Verdict): string {
  const half = w / 2;
  switch (verdict) {
    case 'got-in':
      return stroke(
        `M${n(x - half)} ${n(y - 1)}C${n(x - half * 0.6)} ${n(y + w * 0.4)} ${n(x + half * 0.6)} ${n(y + w * 0.4)} ${n(x + half)} ${n(y - 1)}`,
        ink,
        3.6,
      );
    case 'struggled':
      return stroke(
        `M${n(x - half)} ${n(y + 2)}Q${n(x - half / 2)} ${n(y - 2.6)} ${n(x)} ${n(y + 0.8)}T${n(x + half)} ${n(y - 0.4)}`,
        ink,
        3.4,
      );
    case 'turned-away':
      return stroke(`M${n(x - half * 0.62)} ${n(y + 1.5)}H${n(x + half * 0.62)}`, ink, 3.4);
    case 'unsure':
      return stroke(`M${n(x - half * 0.62)} ${n(y + 2.4)}L${n(x + half * 0.62)} ${n(y)}`, ink, 3.4);
  }
}

/** Shade that falls over the character, but never over the eyes. */
function shade(verdict: Verdict): string {
  if (verdict === 'turned-away') return circle(C, C, R, ink, ' opacity=".36"');
  if (verdict === 'unsure') return circle(C, C, R, COLOR.mist, ' opacity=".34"');
  if (verdict === 'struggled') {
    const top = 77;
    const bottom = 41;
    return `<path fill="${ink}" opacity=".56" d="M${top} ${n(ceilingAt(top))}L${bottom} ${n(floorAt(bottom))}A${R} ${R} 0 0 1 ${top} ${n(ceilingAt(top))}Z"/>`;
  }
  return '';
}

const question =
  circle(90, 33, 13.5, white, ` stroke="${ink}" stroke-width="3.600"`) +
  stroke('M85.800 30A4.300 4.300 0 1 1 91.700 34C90.500 34.600 90 35.300 90 36.300', ink, 3.4) +
  circle(90, 40.6, 2, ink);

const BEHIND: Record<Verdict, string> = {
  'got-in': COLOR.porch,
  struggled: COLOR.porch,
  'turned-away': COLOR.night,
  unsure: COLOR.mist,
};

export interface CharacterOptions {
  verdict?: Verdict;
  size?: number;
  title?: string;
  ring?: boolean;
}

/**
 * Draws somebody as an inline SVG. Without a verdict the light is on.
 *
 * The ring has the class `s12-ring`, so a page can give it another color on dark backgrounds.
 * Open eyes have the class `s12-eyes`, so a page can let them blink.
 */
export function character(id: string, options: CharacterOptions = {}): string {
  const verdict = options.verdict ?? 'got-in';
  const draw = Object.hasOwn(CAST, id) ? CAST[id] : undefined;
  const look = (draw ?? guest(id))(verdict);
  const size = options.size === undefined ? '' : ` width="${n(options.size)}" height="${n(options.size)}"`;
  const name = options.title
    ? ` role="img" aria-label="${escapeAttribute(options.title)}"><title>${escapeHtml(options.title)}</title>`
    : ' aria-hidden="true" focusable="false">';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"${size}${name}` +
    circle(C, C, R, BEHIND[verdict]) +
    look.body +
    shade(verdict) +
    brows(look.eyes, verdict) +
    `<g${look.closed ? '' : ' class="s12-eyes"'}>${look.eyes.map((one) => eye(one, look, verdict)).join('')}</g>` +
    (look.mouth ? mouth(look.mouth, verdict) : '') +
    (verdict === 'unsure' ? question : '') +
    (options.ring === false
      ? ''
      : `<circle class="s12-ring" cx="60" cy="60" r="55.500" fill="none" stroke="${ink}" stroke-width="5"/>`) +
    '</svg>'
  );
}
