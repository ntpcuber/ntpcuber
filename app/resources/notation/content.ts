// English and Thai text for the notation page, including the one-line
// explanation shown for each move. `explain()` builds that line from the move
// the pad played, e.g. "R'", "Uw2", "f", "M", "x'".

import type { PadGroup, PadTurn } from '@/components/notation/MovePad'

type Lang = 'en' | 'th'

// ─── Explanations for single moves ──────────────────────────────────────────

const LAYER: Record<Lang, Record<string, string>> = {
  en: { U: 'top layer', D: 'bottom layer', R: 'right layer', L: 'left layer', F: 'front layer', B: 'back layer' },
  th: { U: 'ชั้นบน', D: 'ชั้นล่าง', R: 'ชั้นขวา', L: 'ชั้นซ้าย', F: 'ชั้นหน้า', B: 'ชั้นหลัง' },
}

// Where you look from to judge "clockwise" for each face.
const VIEW: Record<Lang, Record<string, string>> = {
  en: {
    U: 'as if looking down at the top',
    D: 'as if looking up at it from below',
    R: 'as if looking straight at the right side',
    L: 'as if looking straight at the left side',
    F: 'as if looking straight at the front',
    B: 'as if looking at it from behind (from the front it looks the other way)',
  },
  th: {
    U: 'โดยมองลงมาจากด้านบน',
    D: 'โดยมองขึ้นไปจากด้านล่าง',
    R: 'โดยมองตรงไปที่ด้านขวา',
    L: 'โดยมองตรงไปที่ด้านซ้าย',
    F: 'โดยมองตรงไปที่ด้านหน้า',
    B: 'โดยมองจากด้านหลัง (ถ้ามองจากด้านหน้าจะเห็นเป็นทิศตรงกันข้าม)',
  },
}

const WIDE_LAYERS: Record<Lang, Record<string, string>> = {
  en: {
    U: 'top two layers', D: 'bottom two layers', R: 'right two layers',
    L: 'left two layers', F: 'front two layers', B: 'back two layers',
  },
  th: {
    U: 'สองชั้นบน', D: 'สองชั้นล่าง', R: 'สองชั้นขวา',
    L: 'สองชั้นซ้าย', F: 'สองชั้นหน้า', B: 'สองชั้นหลัง',
  },
}

// Slices and rotations each follow a face.
const FOLLOWS: Record<string, string> = { M: 'L', E: 'D', S: 'F', x: 'R', y: 'U', z: 'F' }
const SLICE_BETWEEN: Record<string, [string, string]> = { M: ['L', 'R'], E: ['U', 'D'], S: ['F', 'B'] }

/** One or two sentences on what a move does, in the page's language. */
export function explain(move: string, lang: Lang): string {
  const m = /^([URFDLB]w|[urfdlb]|[URFDLBMESxyz])(2)?(')?$/.exec(move)
  if (!m) return ''
  const [, letter, two, prime] = m
  const th = lang === 'th'
  const lower = /^[urfdlb]$/.test(letter)
  const face = letter[0].toUpperCase()
  const amount = (s: { cw: string; ccw: string; double: string }) => (two ? s.double : prime ? s.ccw : s.cw)

  // Face turns
  if (/^[URFDLB]$/.test(letter)) {
    const layer = LAYER[lang][face]
    const view = VIEW[lang][face]
    return th
      ? amount({
          cw: `หมุน${layer}ตามเข็มนาฬิกา 90 องศา ${view}`,
          ccw: `หมุน${layer}ทวนเข็มนาฬิกา 90 องศา ${view} เป็นทิศตรงข้ามกับ ${letter}`,
          double: `หมุน${layer} 180 องศา (สองครั้ง) จะหมุนทางไหนก็ได้ ผลลัพธ์เหมือนกัน`,
        })
      : amount({
          cw: `Turn the ${layer} a quarter turn clockwise, ${view}.`,
          ccw: `Turn the ${layer} a quarter turn anticlockwise, ${view}. It is the opposite of ${letter}.`,
          double: `Turn the ${layer} twice (180°). Either direction ends the same way.`,
        })
  }

  // Wide turns: Rw, or r written in lowercase
  if (letter.endsWith('w') || lower) {
    const layers = WIDE_LAYERS[lang][face]
    // The other spelling keeps the 2 or ': r' ↔ Rw'.
    const other = (lower ? `${face}w` : face.toLowerCase()) + (two ? '2' : '') + (prime ? "'" : '')
    const same = th ? `(${other} คือท่าเดียวกัน แค่เขียนอีกแบบ)` : `${other} is the same move, written another way.`
    const dir = th
      ? amount({ cw: `ทิศเดียวกับ ${face}`, ccw: `ทิศเดียวกับ ${face}'`, double: `180 องศา เหมือน ${face}2` })
      : amount({ cw: `the same way as ${face}`, ccw: `the same way as ${face}'`, double: `180°, like ${face}2` })
    return th
      ? `หมุน${layers}พร้อมกัน (ชั้นนอกกับชั้นกลาง) ${dir} ${same}`
      : `Turn the ${layers} together (the outer layer and the middle layer), ${dir}. ${same}`
  }

  // Slice moves: M, E, S
  if (letter in SLICE_BETWEEN) {
    const [a, b] = SLICE_BETWEEN[letter]
    const f = FOLLOWS[letter]
    return th
      ? amount({
          cw: `หมุนชั้นกลางระหว่าง ${a} กับ ${b} ทิศเดียวกับ ${f}`,
          ccw: `หมุนชั้นกลางระหว่าง ${a} กับ ${b} ทิศเดียวกับ ${f}' (ตรงข้ามกับ ${letter})`,
          double: `หมุนชั้นกลางระหว่าง ${a} กับ ${b} 180 องศา`,
        })
      : amount({
          cw: `Turn the middle layer between ${a} and ${b}, the same way as ${f}.`,
          ccw: `Turn the middle layer between ${a} and ${b}, the same way as ${f}' (the opposite of ${letter}).`,
          double: `Turn the middle layer between ${a} and ${b} 180°.`,
        })
  }

  // Rotations: x, y, z
  const f = FOLLOWS[letter]
  const stays = th
    ? 'ตัวอักษรไม่ย้ายตามลูก: ด้านที่หันเข้าหาเราตอนนี้เรียกว่า F เสมอ'
    : 'The letters stay put: whichever side now faces you is F.'
  const dir = th
    ? amount({ cw: `ทิศเดียวกับ ${f}`, ccw: `ทิศเดียวกับ ${f}'`, double: `180 องศา เหมือน ${f}2` })
    : amount({ cw: `the same way as ${f}`, ccw: `the same way as ${f}'`, double: `180°, like ${f}2` })
  return th ? `หมุนทั้งลูก ${dir} ${stays}` : `Turn the whole cube, ${dir}. ${stays}`
}

// ─── Page text ──────────────────────────────────────────────────────────────

export interface GuideSection {
  title: string
  body: string[]
  /** Moves the reader can tap to try on the cube. */
  tryMoves: string[]
}

export const content = {
  en: {
    title: 'Cubing Notation',
    soon: 'Soon',
    eventLabel: 'Puzzle',
    desc: 'Each letter is a move. Pick a puzzle, then tap a move to see exactly what it means. Drag the puzzle to look around; double-click it to reset the view.',
    cube: '3D puzzle',
    reset: 'Reset',
    undo: 'Undo',
    speed: 'Speed',
    speeds: { slow: 'Slow', normal: 'Normal', fast: 'Fast' },
    played: 'Played',
    tapHint: 'Tap a move below to see what it means.',
    guideTitle: 'How to read notation',
    tryLabel: 'Try it',
    sections: [
      {
        title: 'Hold the cube the same way',
        body: [
          'Hold the cube with white on top and green in front. This is how official WCA scrambles are done.',
          'Each letter names a side by its position, not its colour: U (up), D (down), R (right), L (left), F (front), B (back). Whatever side faces you is always F.',
        ],
        tryMoves: [],
      },
      {
        title: "Clockwise, prime ' and double 2",
        body: [
          'A letter on its own means turn that side a quarter turn clockwise, as if you were looking straight at it.',
          "A prime ' means anticlockwise: R' undoes R. A 2 means turn it twice (180°), so R2 is the same as R R.",
        ],
        tryMoves: ['R', "R'", 'R2', 'U', "U'", 'U2'],
      },
      {
        title: 'Wide turns: Rw or r',
        body: [
          'A wide turn moves the outer layer and the middle layer next to it together, in the same direction as the outer layer.',
          'Rw and r are two ways of writing the same move. You will see both in algorithms.',
        ],
        tryMoves: ['Rw', 'r', "Uw'", 'f2'],
      },
      {
        title: 'Slice moves: M, E, S',
        body: [
          'Slice moves turn only a middle layer. Each one follows a face: M turns like L, E turns like D, and S turns like F.',
        ],
        tryMoves: ['M', "M'", 'E', 'S'],
      },
      {
        title: 'Rotations: x, y, z',
        body: [
          'Rotations turn the whole cube in your hands. x turns like R, y turns like U, and z turns like F.',
          'After a rotation the letters still name positions: the side that now faces you is F.',
        ],
        tryMoves: ['x', "y'", 'z2'],
      },
    ] as GuideSection[],
  },
  th: {
    title: 'สัญลักษณ์การหมุน',
    soon: 'เร็ว ๆ นี้',
    eventLabel: 'ประเภท',
    desc: 'ตัวอักษรแต่ละตัวคือท่าหมุนหนึ่งท่า เลือกประเภทรูบิก แล้วกดที่ท่าหมุนเพื่อดูว่าหมายถึงอะไร ลากที่รูบิกเพื่อหมุนดูรอบ ๆ ดับเบิลคลิกเพื่อกลับมุมมองเดิม',
    cube: 'รูบิก 3 มิติ',
    reset: 'รีเซ็ต',
    undo: 'ย้อนกลับ',
    speed: 'ความเร็ว',
    speeds: { slow: 'ช้า', normal: 'ปกติ', fast: 'เร็ว' },
    played: 'หมุนไปแล้ว',
    tapHint: 'กดท่าหมุนด้านล่างเพื่อดูความหมาย',
    guideTitle: 'วิธีอ่านสัญลักษณ์',
    tryLabel: 'ลองดู',
    sections: [
      {
        title: 'ถือลูกบาศก์ให้เหมือนกันทุกครั้ง',
        body: [
          'ถือให้สีขาวอยู่ด้านบน และสีเขียวอยู่ด้านหน้า แบบเดียวกับการสแครมเบิลในการแข่งขัน WCA',
          'ตัวอักษรเรียกตามตำแหน่งของด้าน ไม่ใช่ตามสี: U (บน), D (ล่าง), R (ขวา), L (ซ้าย), F (หน้า), B (หลัง) ด้านที่หันเข้าหาเราคือ F เสมอ',
        ],
        tryMoves: [],
      },
      {
        title: "ตามเข็ม, ทวนเข็ม ' และสองรอบ 2",
        body: [
          'ตัวอักษรตัวเดียวหมายถึงหมุนด้านนั้นตามเข็มนาฬิกา 90 องศา โดยมองตรงไปที่ด้านนั้น',
          "เครื่องหมาย ' หมายถึงทวนเข็มนาฬิกา: R' คือท่าที่ย้อน R กลับ ส่วนเลข 2 หมายถึงหมุนสองครั้ง (180 องศา) R2 จึงเท่ากับ R R",
        ],
        tryMoves: ['R', "R'", 'R2', 'U', "U'", 'U2'],
      },
      {
        title: 'หมุนสองชั้น: Rw หรือ r',
        body: [
          'การหมุนสองชั้นคือหมุนชั้นนอกพร้อมกับชั้นกลางที่อยู่ติดกัน ในทิศเดียวกับชั้นนอก',
          'Rw และ r คือท่าเดียวกัน แค่เขียนต่างกัน ในสูตรต่าง ๆ จะเจอทั้งสองแบบ',
        ],
        tryMoves: ['Rw', 'r', "Uw'", 'f2'],
      },
      {
        title: 'หมุนชั้นกลาง: M, E, S',
        body: [
          'การหมุนชั้นกลางจะหมุนแค่ชั้นกลางชั้นเดียว แต่ละท่าหมุนตามด้านหนึ่ง: M หมุนเหมือน L, E หมุนเหมือน D และ S หมุนเหมือน F',
        ],
        tryMoves: ['M', "M'", 'E', 'S'],
      },
      {
        title: 'หมุนทั้งลูก: x, y, z',
        body: [
          'การหมุนทั้งลูกคือการพลิกลูกบาศก์ทั้งลูกในมือ x หมุนเหมือน R, y หมุนเหมือน U และ z หมุนเหมือน F',
          'หลังหมุนทั้งลูก ตัวอักษรยังเรียกตามตำแหน่ง: ด้านที่หันเข้าหาเราตอนนี้คือ F',
        ],
        tryMoves: ['x', "y'", 'z2'],
      },
    ] as GuideSection[],
  },
}

// ─── Events ─────────────────────────────────────────────────────────────────
// WCA event ids. An event that isn't ready shows as "Soon" and can't be picked.

export type EventId = '333' | '222' | 'skewb' | 'minx'

export const EVENTS: { id: EventId; name: string; ready: boolean }[] = [
  { id: '333', name: '3x3', ready: true },
  { id: '222', name: '2x2', ready: true },
  { id: 'skewb', name: 'Skewb', ready: true },
  { id: 'minx', name: 'Megaminx', ready: true },
]

export function isEventId(v: string | null): v is EventId {
  return EVENTS.some(e => e.id === v)
}

const FACES = ['U', 'D', 'R', 'L', 'F', 'B']
const CUBE_TURNS: PadTurn[] = ['', "'", '2']

const faceGroup: PadGroup = { id: 'face', label: { en: 'Face', th: 'หน้า' }, moves: FACES, turns: CUBE_TURNS }
const rotateGroup: PadGroup = { id: 'rotate', label: { en: 'Rotate', th: 'ทั้งลูก' }, moves: ['x', 'y', 'z'], turns: CUBE_TURNS }

/** The move pad groups for each ready event. */
export const PAD_GROUPS: Partial<Record<EventId, PadGroup[]>> = {
  '333': [
    faceGroup,
    { id: 'wide', label: { en: 'Wide', th: 'สองชั้น' }, moves: FACES.map(f => `${f}w`), turns: CUBE_TURNS, wideSwitch: true },
    { id: 'slice', label: { en: 'Slice', th: 'ชั้นกลาง' }, moves: ['M', 'E', 'S'], turns: CUBE_TURNS },
    rotateGroup,
  ],
  '222': [faceGroup, rotateGroup],
  skewb: [
    { id: 'wca', label: { en: 'WCA', th: 'WCA' }, moves: ['R', 'U', 'L', 'B'], turns: ['', "'"] },
    { id: 'rubikskewb', label: { en: 'Rubikskewb', th: 'Rubikskewb' }, moves: ['f', 'r', 'b', 'l', 'F', 'R', 'B', 'L'], turns: ['', "'"], prefix: 'rs:' },
    rotateGroup,
  ],
  minx: [
    { id: 'face', label: { en: 'Faces', th: 'หน้า' }, moves: ['U', 'F', 'R', 'L', 'BR', 'BL'], turns: ['', "'", '2', "2'"] },
    { id: 'wca', label: { en: 'WCA', th: 'WCA' }, moves: ['R++', 'R--', 'D++', 'D--', 'U', "U'"] },
    { id: 'rotate', label: { en: 'Rotate', th: 'ทั้งลูก' }, moves: ['y'], turns: ['', "'", '2', "2'"] },
  ],
}

// ─── Guides ─────────────────────────────────────────────────────────────────
// The 2x2 shares the 3x3's sections on holding, turns and rotations, and adds
// one on why it has no slice or wide moves.

const noMiddleLayer: Record<Lang, GuideSection> = {
  en: {
    title: 'No middle layer',
    body: [
      'A 2x2 has no middle layer, so there are no slice moves (M, E, S).',
      'A wide turn like Rw would move both layers, which is just turning the whole cube (x). That is why 2x2 algorithms use x, y and z instead of wide turns.',
    ],
    tryMoves: ['x', 'y', 'z'],
  },
  th: {
    title: 'ไม่มีชั้นกลาง',
    body: [
      'รูบิก 2x2 ไม่มีชั้นกลาง จึงไม่มีท่าหมุนชั้นกลาง (M, E, S)',
      'ท่าหมุนสองชั้นอย่าง Rw จะหมุนทั้งสองชั้นพร้อมกัน ซึ่งก็คือการหมุนทั้งลูก (x) สูตร 2x2 จึงใช้ x, y, z แทนท่าหมุนสองชั้น',
    ],
    tryMoves: ['x', 'y', 'z'],
  },
}

/** Guide sections for each ready event. */
export function guideFor(event: EventId, lang: Lang): GuideSection[] {
  const s = content[lang].sections
  if (event === '222') return [s[0], s[1], s[4], noMiddleLayer[lang]]
  if (event === 'skewb') return skewbGuide[lang]
  if (event === 'minx') return minxGuide[lang]
  return s
}

// ─── Skewb ──────────────────────────────────────────────────────────────────
// Corners as named on the page. WCA letters follow Regulation 12h; Rubikskewb
// letters turn the four bottom corners (see lib/notation/skewb.ts).

const SKEWB_CORNER: Record<string, { en: string; th: string; note: { en: string; th: string } }> = {
  R: { en: 'bottom-back-right corner (DBR)', th: 'มุมล่าง-หลัง-ขวา (DBR)', note: { en: 'WCA notation.', th: 'สัญลักษณ์แบบ WCA' } },
  U: { en: 'top-back-left corner (UBL)', th: 'มุมบน-หลัง-ซ้าย (UBL)', note: { en: 'WCA notation. This is the only WCA move that moves the top centre.', th: 'สัญลักษณ์แบบ WCA เป็นท่าเดียวของ WCA ที่ทำให้เซ็นเตอร์ด้านบนขยับ' } },
  L: { en: 'bottom-front-left corner (DFL)', th: 'มุมล่าง-หน้า-ซ้าย (DFL)', note: { en: 'WCA notation.', th: 'สัญลักษณ์แบบ WCA' } },
  B: { en: 'bottom-back-left corner (DBL), the one you can’t see', th: 'มุมล่าง-หลัง-ซ้าย (DBL) มุมที่มองไม่เห็น', note: { en: 'WCA notation.', th: 'สัญลักษณ์แบบ WCA' } },
  f: { en: 'bottom-front-right corner (DFR)', th: 'มุมล่าง-หน้า-ขวา (DFR)', note: { en: 'Rubikskewb notation: the top centre never moves.', th: 'สัญลักษณ์แบบ Rubikskewb: เซ็นเตอร์ด้านบนไม่ขยับ' } },
  r: { en: 'bottom-back-right corner (DBR)', th: 'มุมล่าง-หลัง-ขวา (DBR)', note: { en: 'Rubikskewb notation: the top centre never moves.', th: 'สัญลักษณ์แบบ Rubikskewb: เซ็นเตอร์ด้านบนไม่ขยับ' } },
  b: { en: 'bottom-back-left corner (DBL)', th: 'มุมล่าง-หลัง-ซ้าย (DBL)', note: { en: 'Rubikskewb notation: the top centre never moves.', th: 'สัญลักษณ์แบบ Rubikskewb: เซ็นเตอร์ด้านบนไม่ขยับ' } },
  l: { en: 'bottom-front-left corner (DFL)', th: 'มุมล่าง-หน้า-ซ้าย (DFL)', note: { en: 'Rubikskewb notation: the top centre never moves.', th: 'สัญลักษณ์แบบ Rubikskewb: เซ็นเตอร์ด้านบนไม่ขยับ' } },
  rsF: { en: 'top-front-right corner (UFR)', th: 'มุมบน-หน้า-ขวา (UFR)', note: { en: 'Rubikskewb notation (capital F).', th: 'สัญลักษณ์แบบ Rubikskewb (F ตัวพิมพ์ใหญ่)' } },
  rsR: { en: 'top-back-right corner (UBR)', th: 'มุมบน-หลัง-ขวา (UBR)', note: { en: 'Rubikskewb notation (capital R): not the same as WCA R.', th: 'สัญลักษณ์แบบ Rubikskewb (R ตัวพิมพ์ใหญ่) ไม่ใช่ท่าเดียวกับ R ของ WCA' } },
  rsB: { en: 'top-back-left corner (UBL)', th: 'มุมบน-หลัง-ซ้าย (UBL)', note: { en: 'Rubikskewb notation (capital B): the same turn as WCA U.', th: 'สัญลักษณ์แบบ Rubikskewb (B ตัวพิมพ์ใหญ่) เป็นท่าเดียวกับ U ของ WCA' } },
  rsL: { en: 'top-front-left corner (UFL)', th: 'มุมบน-หน้า-ซ้าย (UFL)', note: { en: 'Rubikskewb notation (capital L): not the same as WCA L.', th: 'สัญลักษณ์แบบ Rubikskewb (L ตัวพิมพ์ใหญ่) ไม่ใช่ท่าเดียวกับ L ของ WCA' } },
}

/** One or two sentences on what a Skewb move does. */
export function explainSkewb(move: string, lang: Lang): string {
  const m = /^(rs:)?([RULBFfrbl]|[xyz])(2)?(')?$/.exec(move)
  if (!m) return ''
  const [, rs, letter, two, prime] = m
  const th = lang === 'th'
  if ('xyz'.includes(letter)) {
    const f = FOLLOWS[letter]
    const amount = two ? (th ? '180 องศา' : '180°') : th ? `90 องศา ทิศเดียวกับ ${f}${prime ? "'" : ''} บนรูบิก 3x3` : `a quarter turn, the same way as ${f}${prime ? "'" : ''} on a cube`
    return th ? `พลิกรูบิกทั้งลูก ${amount}` : `Turn the whole puzzle ${amount}.`
  }
  const c = SKEWB_CORNER[rs && /[FRBL]/.test(letter) ? 'rs' + letter : letter]
  if (!c) return ''
  return th
    ? `หมุนครึ่งลูกรอบ${c.th} ${prime ? 'ทวนเข็มนาฬิกา' : 'ตามเข็มนาฬิกา'} 120 องศา โดยมองที่มุมนั้น ${c.note.th}`
    : `Turn the half of the puzzle around the ${c.en} a third of a turn (120°) ${prime ? 'anticlockwise' : 'clockwise'}, as if looking at that corner. ${c.note.en}`
}

const skewbGuide: Record<Lang, GuideSection[]> = {
  en: [
    {
      title: 'Skewb turns around corners',
      body: [
        'Hold the Skewb with white on top and green in front, like a cube. Every move turns half of the puzzle around one corner, a third of a turn (120°).',
        "A letter on its own is clockwise, as if you were looking at that corner. A prime ' is anticlockwise. Three turns of the same corner bring it back.",
      ],
      tryMoves: ['R', "R'", 'U'],
    },
    {
      title: 'WCA notation: R, U, L, B',
      body: [
        'Official scrambles use these four letters, with U, F and R in view: R turns the bottom-back-right corner, U the top-back-left corner, L the bottom-front-left corner, and B the back corner you can’t see.',
      ],
      tryMoves: ['R', 'U', 'L', 'B', "R'"],
    },
    {
      title: 'Rubikskewb notation: f, r, b, l',
      body: [
        'Many Skewb algorithms use this notation. Lowercase letters turn the four bottom corners: f (front-right), r (back-right), b (back-left), l (front-left). Capitals turn the four top corners: F (front-right), R (back-right), B (back-left), L (front-left).',
        'The lowercase moves never move the top centre, which makes algorithms easy to follow. You will see them in methods like NS. Careful: Rubikskewb R, B and L are not the same moves as WCA R, B and L.',
      ],
      tryMoves: ['rs:f', 'rs:r', 'rs:F', 'rs:R', "rs:R'"],
    },
    {
      title: 'Rotations: x, y, z',
      body: [
        'Rotations turn the whole Skewb in your hands, the same way as on a cube: x like R, y like U, z like F.',
      ],
      tryMoves: ['x', "y'", 'z2'],
    },
  ],
  th: [
    {
      title: 'Skewb หมุนรอบมุม',
      body: [
        'ถือ Skewb ให้สีขาวอยู่ด้านบน และสีเขียวอยู่ด้านหน้า เหมือนรูบิก 3x3 ทุกท่าจะหมุนครึ่งลูกรอบมุมหนึ่งมุม ครั้งละหนึ่งในสามรอบ (120 องศา)',
        "ตัวอักษรตัวเดียวคือหมุนตามเข็มนาฬิกา โดยมองที่มุมนั้น ส่วนเครื่องหมาย ' คือทวนเข็มนาฬิกา หมุนมุมเดิมสามครั้งจะกลับมาที่เดิม",
      ],
      tryMoves: ['R', "R'", 'U'],
    },
    {
      title: 'สัญลักษณ์แบบ WCA: R, U, L, B',
      body: [
        'การสแครมเบิลในการแข่งขันใช้ตัวอักษรสี่ตัวนี้ โดยมองเห็นด้าน U, F และ R: R หมุนมุมล่าง-หลัง-ขวา, U หมุนมุมบน-หลัง-ซ้าย, L หมุนมุมล่าง-หน้า-ซ้าย และ B หมุนมุมด้านหลังที่มองไม่เห็น',
      ],
      tryMoves: ['R', 'U', 'L', 'B', "R'"],
    },
    {
      title: 'สัญลักษณ์แบบ Rubikskewb: f, r, b, l',
      body: [
        'สูตร Skewb จำนวนมากใช้สัญลักษณ์นี้ ตัวพิมพ์เล็กคือมุมล่างทั้งสี่: f (หน้า-ขวา), r (หลัง-ขวา), b (หลัง-ซ้าย), l (หน้า-ซ้าย) ส่วนตัวพิมพ์ใหญ่คือมุมบนทั้งสี่: F (หน้า-ขวา), R (หลัง-ขวา), B (หลัง-ซ้าย), L (หน้า-ซ้าย)',
        'ท่าตัวพิมพ์เล็กไม่ทำให้เซ็นเตอร์ด้านบนขยับเลย ทำให้ตามสูตรได้ง่าย พบได้ในวิธีอย่าง NS ระวัง: R, B, L ตัวพิมพ์ใหญ่ของ Rubikskewb ไม่ใช่ท่าเดียวกับ R, B, L ของ WCA',
      ],
      tryMoves: ['rs:f', 'rs:r', 'rs:F', 'rs:R', "rs:R'"],
    },
    {
      title: 'หมุนทั้งลูก: x, y, z',
      body: [
        'การหมุนทั้งลูกคือการพลิก Skewb ทั้งลูกในมือ แบบเดียวกับรูบิก 3x3: x หมุนเหมือน R, y หมุนเหมือน U, z หมุนเหมือน F',
      ],
      tryMoves: ['x', "y'", 'z2'],
    },
  ],
}

// ─── Megaminx ───────────────────────────────────────────────────────────────
// Solving notation (faces, fifths of a turn) and WCA scramble notation
// (Regulation 12d: R++, D++ and U). See lib/notation/megaminx.ts.

const MINX_FACE: Record<string, { en: string; th: string }> = {
  U: { en: 'top face (U)', th: 'ด้านบน (U)' },
  F: { en: 'front face (F)', th: 'ด้านหน้า (F)' },
  R: { en: 'right face (R)', th: 'ด้านขวา (R)' },
  L: { en: 'left face (L)', th: 'ด้านซ้าย (L)' },
  BR: { en: 'back-right face (BR)', th: 'ด้านหลังขวา (BR)' },
  BL: { en: 'back-left face (BL)', th: 'ด้านหลังซ้าย (BL)' },
}

/** One or two sentences on what a Megaminx move does. */
export function explainMinx(move: string, lang: Lang): string {
  const th = lang === 'th'
  const big = /^([RD])(\+\+|--)$/.exec(move)
  if (big) {
    const cw = big[2] === '++'
    const dirEn = cw ? 'clockwise' : 'anticlockwise'
    const dirTh = cw ? 'ตามเข็มนาฬิกา' : 'ทวนเข็มนาฬิกา'
    if (big[1] === 'R') {
      return th
        ? `ท่าสแครมเบิลของ WCA: จับด้านซ้าย (L) ไว้นิ่ง ๆ แล้วหมุนส่วนที่เหลือทั้งหมด${dirTh} สองในห้ารอบ (144 องศา) ทิศเดียวกับ R${cw ? '' : "'"} บนรูบิก 3x3`
        : `WCA scramble move: hold the left face (L) still and turn the rest of the puzzle two fifths of a turn (144°) ${dirEn}, the way R${cw ? '' : "'"} turns on a cube.`
    }
    return th
      ? `ท่าสแครมเบิลของ WCA: จับชั้นบน (U) ไว้นิ่ง ๆ แล้วหมุนส่วนล่างทั้งหมด${dirTh} สองในห้ารอบ (144 องศา) ทิศเดียวกับ D${cw ? '' : "'"} บนรูบิก 3x3`
      : `WCA scramble move: hold the top layer (U) still and turn everything below it two fifths of a turn (144°) ${dirEn}, the way D${cw ? '' : "'"} turns on a cube.`
  }

  const m = /^(BR|BL|[UFRL]|y)(2)?(')?$/.exec(move)
  if (!m) return ''
  const [, letter, two, prime] = m
  const amountEn = two ? 'two fifths of a turn (144°)' : 'a fifth of a turn (72°)'
  const amountTh = two ? 'สองในห้ารอบ (144 องศา)' : 'หนึ่งในห้ารอบ (72 องศา)'
  const dirEn = prime ? 'anticlockwise' : 'clockwise'
  const dirTh = prime ? 'ทวนเข็มนาฬิกา' : 'ตามเข็มนาฬิกา'
  const twoNote = two
    ? (th ? ' บน Megaminx เลข 2 ไม่ใช่ครึ่งรอบ แต่เป็นสองในห้ารอบ' : ' On a Megaminx, 2 is not a half turn: it is two fifths.')
    : ''
  if (letter === 'y') {
    return th
      ? `พลิก Megaminx ทั้งลูก ${amountTh} ทิศเดียวกับ U${prime ? "'" : ''}`
      : `Turn the whole puzzle ${amountEn}, the same way as U${prime ? "'" : ''}.`
  }
  const face = MINX_FACE[letter]
  return th
    ? `หมุน${face.th} ${dirTh} ${amountTh} โดยมองตรงไปที่ด้านนั้น${twoNote}`
    : `Turn the ${face.en} ${amountEn} ${dirEn}, as if looking straight at it.${twoNote}`
}

const minxGuide: Record<Lang, GuideSection[]> = {
  en: [
    {
      title: 'Hold it with white on top',
      body: [
        'Hold the Megaminx with white (U) on top and green (F) in front. Around the top, from the front going right: F, R, BR (back-right), BL (back-left) and L.',
        'Algorithms mostly use these six faces around the top.',
      ],
      tryMoves: ['U', 'F', 'R', 'L', 'BR', 'BL'],
    },
    {
      title: "Fifths of a turn: ', 2 and 2'",
      body: [
        "A face has five sides, so a letter on its own turns it a fifth of a turn (72°) clockwise. A prime ' turns it anticlockwise.",
        "A 2 is two fifths (144°), not a half turn, and 2' is two fifths the other way. That is why Megaminx algorithms use both U2 and U2'.",
      ],
      tryMoves: ['R', "R'", 'R2', "R2'"],
    },
    {
      title: 'WCA scramble notation: R++, D++, U',
      body: [
        "Official scrambles use a different notation. U and U' turn the top face a fifth of a turn.",
        'R++ holds the left face still and turns the rest of the puzzle two fifths clockwise, like a big R move. D++ holds the top layer and turns everything below it two fifths clockwise, like a big D move. R-- and D-- turn the other way.',
      ],
      tryMoves: ['R++', 'R--', 'D++', 'D--', 'U'],
    },
    {
      title: 'Rotation: y',
      body: [
        'y turns the whole Megaminx a fifth of a turn, the same way as U. Algorithms use it to bring another face to the front.',
      ],
      tryMoves: ['y', "y'", 'y2'],
    },
  ],
  th: [
    {
      title: 'ถือให้สีขาวอยู่ด้านบน',
      body: [
        'ถือ Megaminx ให้สีขาว (U) อยู่ด้านบน และสีเขียว (F) อยู่ด้านหน้า รอบด้านบนเริ่มจากด้านหน้าไปทางขวา: F, R, BR (หลังขวา), BL (หลังซ้าย) และ L',
        'สูตรส่วนใหญ่ใช้หกด้านนี้ที่อยู่รอบด้านบน',
      ],
      tryMoves: ['U', 'F', 'R', 'L', 'BR', 'BL'],
    },
    {
      title: "หมุนทีละหนึ่งในห้ารอบ: ', 2 และ 2'",
      body: [
        "แต่ละด้านมีห้าเหลี่ยม ตัวอักษรตัวเดียวจึงหมายถึงหมุนด้านนั้นตามเข็มนาฬิกา หนึ่งในห้ารอบ (72 องศา) ส่วนเครื่องหมาย ' คือทวนเข็มนาฬิกา",
        "เลข 2 คือสองในห้ารอบ (144 องศา) ไม่ใช่ครึ่งรอบ และ 2' คือสองในห้ารอบในทิศตรงข้าม สูตร Megaminx จึงมีทั้ง U2 และ U2'",
      ],
      tryMoves: ['R', "R'", 'R2', "R2'"],
    },
    {
      title: 'สัญลักษณ์สแครมเบิลของ WCA: R++, D++, U',
      body: [
        "การสแครมเบิลในการแข่งขันใช้สัญลักษณ์อีกแบบ U และ U' หมุนด้านบนหนึ่งในห้ารอบ",
        'R++ คือจับด้านซ้ายไว้นิ่ง ๆ แล้วหมุนส่วนที่เหลือตามเข็มนาฬิกาสองในห้ารอบ เหมือนท่า R ขนาดใหญ่ ส่วน D++ คือจับชั้นบนไว้ แล้วหมุนส่วนล่างทั้งหมดตามเข็มนาฬิกาสองในห้ารอบ เหมือนท่า D ขนาดใหญ่ R-- และ D-- หมุนทิศตรงข้าม',
      ],
      tryMoves: ['R++', 'R--', 'D++', 'D--', 'U'],
    },
    {
      title: 'หมุนทั้งลูก: y',
      body: [
        'y คือการพลิก Megaminx ทั้งลูกหนึ่งในห้ารอบ ทิศเดียวกับ U สูตรใช้ท่านี้เพื่อหมุนด้านอื่นมาไว้ด้านหน้า',
      ],
      tryMoves: ['y', "y'", 'y2'],
    },
  ],
}
