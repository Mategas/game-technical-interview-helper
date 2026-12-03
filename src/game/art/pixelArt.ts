/**
 * Procedural placeholder pixel art.
 *
 * Sprites are written as rows of palette characters ('.' = transparent) and turned into
 * textures at boot, so the game needs no downloaded art while we prototype. Palette:
 * "Sweetie 16" by GrafxKid (free to use; see CREDITS.md).
 */
export const PALETTE: Record<string, string> = {
  '0': '#1a1c2c',
  '1': '#5d275d',
  '2': '#b13e53',
  '3': '#ef7d57',
  '4': '#ffcd75',
  '5': '#a7f070',
  '6': '#38b764',
  '7': '#257179',
  '8': '#29366f',
  '9': '#3b5dc9',
  a: '#41a6f6',
  b: '#73eff7',
  c: '#f4f4f4',
  d: '#94b0c2',
  e: '#566c86',
  f: '#333c57',
};

export interface SpriteDef {
  rows: string[];
  /** Optional palette swap, e.g. { '6': '2' } recolours greens to red. */
  swap?: Record<string, string>;
}

/** Pads ragged rows so hand-drawn sprites never crash the game. */
export function normaliseRows(rows: string[]): string[] {
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(width, '.'));
}

export function drawToCanvas(def: SpriteDef, scale = 1): HTMLCanvasElement {
  const rows = normaliseRows(def.rows);
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const key = def.swap?.[ch] ?? ch;
      const colour = PALETTE[key];
      if (!colour || ch === '.') return;
      ctx.fillStyle = colour;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    });
  });
  return canvas;
}

// ---------------------------------------------------------------------------
// Sprite sheet (16x16 unless noted)
// ---------------------------------------------------------------------------

const HERO = [
  '......000.......',
  '.....09a0.......',
  '....09a990......',
  '...0999a990.....',
  '..09999999a0....',
  '.000000000000...',
  '...0dccccd0.....',
  '...0c0cc0c0.....',
  '...0cccccc0.....',
  '....0c22c0......',
  '...09999990.....',
  '..0999999990....',
  '..0c099990ee0...',
  '...009990ebbe0..',
  '....09909eeee0..',
  '....000.00000...',
];

const SLIME = [
  '................',
  '................',
  '................',
  '................',
  '......0000......',
  '....00666600....',
  '...0666666660...',
  '..066c666c6660..',
  '..06c0c66c0c60..',
  '.06666666666660.',
  '.06666600066660.',
  '.06666666666660.',
  '.05666666666650.',
  '..055666666550..',
  '...0000000000...',
  '................',
];

const GHOST = [
  '................',
  '.....000000.....',
  '...00dccccd00...',
  '..0dccccccccd0..',
  '..0cc00cc00cc0..',
  '.0dcc00cc00ccd0.',
  '.0cccccccccccc0.',
  '.0cccc0000cccc0.',
  '.0ccccc00ccccc0.',
  '.0dcccccccccccd0',
  '.0cccccccccccc0.',
  '.0dccccccccccd0.',
  '.0cc0dcc0dcc0c0.',
  '.0c0.0c0.0c0.00.',
  '.00...0...0.....',
  '................',
];

const GOLEM = [
  '................',
  '.....000000.....',
  '....0eeeeee0....',
  '....0e40e40e0...',
  '....0eeeeeee0...',
  '..000feeeeef000.',
  '.0eee0ffffff0ee0',
  '.0eeeeeeeeeeeee0',
  '.0ee0eeddeee0ee0',
  '.0ee0eeeeeee0ee0',
  '.0ff0eeeeeee0ff0',
  '..00.0eeeeee0.00',
  '.....0ee00ee0...',
  '.....0ee00ee0...',
  '....0fff00fff0..',
  '....00000.0000..',
];

const BAT = [
  '................',
  '................',
  '0..............0',
  '00............00',
  '0100...00...0010',
  '01110.0110.01110',
  '011110111101111.',
  '0111111111111110',
  '0111114114111110',
  '.01111111111110.',
  '..011101101110..',
  '...0100.00010...',
  '....00...00.....',
  '................',
  '................',
  '................',
];

const INTERVIEWER = [
  '.....00000......',
  '....0444440.....',
  '...044444440....',
  '...04cccccc0....',
  '...0c0cc0cc0....',
  '...0cccccccc0...',
  '....0cc22cc0....',
  '.....0cccc0.....',
  '...0088888800...',
  '..0888c88c8880..',
  '..08880cc08880..',
  '..0c888cc888c0..',
  '..0c08888880c0..',
  '...0.088880.0...',
  '.....0f00f0.....',
  '.....00..00.....',
];

const COFFEE = [
  '................',
  '.....d..d.......',
  '......d..d......',
  '.....d..d.......',
  '...000000000....',
  '...0cccccccc000.',
  '...0c3333332c.0.',
  '...0c3333332c.0.',
  '...0c3333332c00.',
  '...0cccccccc0...',
  '....0cccccc0....',
  '..000000000000..',
  '................',
];

const CHEST = [
  '................',
  '................',
  '..000000000000..',
  '.03333333333330.',
  '.03444444444430.',
  '.03333333333330.',
  '.00000044000000.',
  '.03333304033330.',
  '.03333300033330.',
  '.03333333333330.',
  '.03333333333330.',
  '.00000000000000.',
];

const ZOMBIE = [
  '.....00000......',
  '....0555550.....',
  '...055555550....',
  '...052552550....',
  '...055555550....',
  '...055000550....',
  '....0555550.....',
  '...00ffffff00...',
  '..0550ffff05550.',
  '..0550f99f05550.',
  '..0550f99f00000.',
  '...00ffffff0....',
  '....0ff00ff0....',
  '....0ff00ff0....',
  '...0eee00eee0...',
  '...00000.0000...',
];

const KRAKEN = [
  '.....000000.....',
  '....01111110....',
  '...0111111110...',
  '..011cc11cc110..',
  '..01c0c11c0c10..',
  '..011cc11cc110..',
  '..011111111110..',
  '...0111221110...',
  '..010101101010..',
  '.0101.0110.1010.',
  '.010..0110..010.',
  '0110..0110..0110',
  '010...0110...010',
  '00....0110....00',
  '......0110......',
  '.......00.......',
];

const HYDRA = [
  '.000...000...000',
  '06660.06660.0666',
  '06c60.06c60.06c6',
  '.0660..0660..066',
  '..060...060...06',
  '..060...060...06',
  '...060..060..060',
  '....060.060.060.',
  '.....066666660..',
  '....06666666660.',
  '...0666655666660',
  '...0665555556660',
  '...0665555556660',
  '....06666666660.',
  '....060....060..',
  '....000....000..',
];

// Class heroes: one base sprite per guild, recoloured per class (see HERO_LOOKS).

/** Builders: hard hat, work vest, wrench. */
const BUILDER = [
  '................',
  '.....00000......',
  '....0444440.....',
  '...044444440....',
  '..00333333300...',
  '...0cccccc0.....',
  '...0c0cc0c0.....',
  '...0cccccc0.....',
  '....0c22c0..0d0.',
  '...03333330.0d0.',
  '..0343333430dd0.',
  '..0c0333330dd0..',
  '...0333333000...',
  '....099990......',
  '....090090......',
  '...00000000.....',
];

/** Infrastructure: helmet with a plume, armour and a shield. */
const KNIGHT = [
  '......22........',
  '.....0220.......',
  '....0dddd0......',
  '...0ddddddd0....',
  '...0d0000dd0....',
  '...0ddddddd0....',
  '....0eddde0.....',
  '..00ddddddd0....',
  '.099dededed0....',
  '.09b9ddddddd0...',
  '.0bbb9ddddd0c0..',
  '.09b90dddd0.....',
  '..090.0dd0......',
  '...0..0ee0......',
  '.....0e00e0.....',
  '.....00..00.....',
];

/** Quality & Leadership: a hooded inspector with a magnifying glass. */
const INSPECTOR = [
  '.....0000.......',
  '....066660......',
  '...06655660.....',
  '..0665cccc0.....',
  '..066c0cc00.....',
  '..066cccccc0....',
  '..0660c22c0.0000',
  '..06660cc00.0bb0',
  '..0666666660bbb0',
  '.06666666660000.',
  '.0c06666660d0...',
  '..0066666600....',
  '...06666660.....',
  '....077770......',
  '....070070......',
  '...00000000.....',
];

/** Each class: its guild's sprite and a palette swap so classes in a guild look different. */
export const HERO_LOOKS: Record<string, { rows: string[]; swap?: Record<string, string> }> = {
  // Builders (vest colour)
  backend: { rows: BUILDER },
  frontend: { rows: BUILDER, swap: { '3': '2' } },
  fullstack: { rows: BUILDER, swap: { '3': '1', '4': '3' } },
  mobile: { rows: BUILDER, swap: { '3': '6', '4': '5' } },
  'game-dev': { rows: BUILDER, swap: { '3': '9', '4': 'a' } },
  embedded: { rows: BUILDER, swap: { '3': 'e', '4': 'd' } },
  // Data & AI (robe colour)
  'data-engineer': { rows: HERO },
  'analytics-engineer': { rows: HERO, swap: { '9': '7', a: 'b' } },
  'data-analyst': { rows: HERO, swap: { '9': '6', a: '5' } },
  'data-scientist': { rows: HERO, swap: { '9': '1', a: '2' } },
  'ml-engineer': { rows: HERO, swap: { '9': '2', a: '3' } },
  'ai-engineer': { rows: HERO, swap: { '9': 'f', a: 'b' } },
  // Infrastructure (plume and shield)
  devops: { rows: KNIGHT },
  sre: { rows: KNIGHT, swap: { '2': '3', '9': '2', b: '4' } },
  'platform-cloud': { rows: KNIGHT, swap: { '2': 'a', '9': '7' } },
  security: { rows: KNIGHT, swap: { d: 'e', e: 'f', '2': '5', '9': '0', b: '5' } },
  dba: { rows: KNIGHT, swap: { '2': '4', '9': '6', b: '5' } },
  // Quality & Leadership (hood colour)
  'qa-sdet': { rows: INSPECTOR },
  'solutions-architect': { rows: INSPECTOR, swap: { '6': '9', '5': 'a', '7': '8' } },
  'engineering-manager': { rows: INSPECTOR, swap: { '6': '2', '5': '3', '7': '1' } },
};

/** The texture key of a class's hero (the wizard for classes without a look of their own). */
export function heroSprite(classId: string | undefined): string {
  return classId && HERO_LOOKS[classId] ? `hero-${classId}` : 'hero';
}

/** One hero per guild, for the title screen. */
export const GUILD_HEROES = ['hero-backend', 'hero-data-engineer', 'hero-devops', 'hero-qa-sdet'];

// Map node icons (8x8)
const NODE_ICONS: Record<string, string[]> = {
  encounter: [
    '......cc',
    '.....cc.',
    '....cc..',
    '4..cc...',
    '.4cc....',
    '.44.....',
    '4..4....',
    '........',
  ],
  elite: [
    '..cccc..',
    '.cccccc.',
    'cc0cc0cc',
    'cc0cc0cc',
    '.cccccc.',
    '..c00c..',
    '..cccc..',
    '........',
  ],
  'code-review': [
    '.0....0.',
    '..0..0..',
    '..2222..',
    '02222220',
    '.222222.',
    '02222220',
    '..2222..',
    '.0....0.',
  ],
  architecture: [
    'aaaaaaaa',
    'a..a...a',
    'a..aaaaa',
    'aaaa...a',
    'a..a...a',
    'a..aaaaa',
    'a......a',
    'aaaaaaaa',
  ],
  incident: [
    '...3....',
    '..33....',
    '..343...',
    '.33433..',
    '.344433.',
    '33444433',
    '.344443.',
    '..3333..',
  ],
  coffee: [
    '..d.d...',
    '...d.d..',
    'cccccc..',
    'c3333ccc',
    'c3333c.c',
    'c3333ccc',
    '.cccc...',
    '........',
  ],
  shop: [
    '.999999.',
    '9cccccc9',
    '9c0000c9',
    '9cccccc9',
    '9c0000c9',
    '9cccccc9',
    '.999999.',
    '........',
  ],
  event: [
    '..4444..',
    '.44..44.',
    '.....44.',
    '....44..',
    '...44...',
    '...44...',
    '........',
    '...44...',
  ],
  panel: [
    '........',
    '4..44..4',
    '44444444',
    '42444424',
    '44444444',
    '44444444',
    '........',
    '........',
  ],
};

export const SPRITES: Record<string, SpriteDef> = {
  hero: { rows: HERO },
  slime: { rows: SLIME },
  'slime-red': { rows: SLIME, swap: { '6': '2', '5': '3' } },
  'slime-blue': { rows: SLIME, swap: { '6': '9', '5': 'a' } },
  ghost: { rows: GHOST },
  golem: { rows: GOLEM },
  'golem-teal': { rows: GOLEM, swap: { e: '7', f: '8', d: 'b' } },
  bat: { rows: BAT },
  'bat-green': { rows: BAT, swap: { '1': '7' } },
  interviewer: { rows: INTERVIEWER },
  'interviewer-staff': { rows: INTERVIEWER, swap: { '4': 'e', '8': '7' } },
  'interviewer-raiser': { rows: INTERVIEWER, swap: { '4': '0', '8': '2' } },
  coffee: { rows: COFFEE },
  chest: { rows: CHEST },
  zombie: { rows: ZOMBIE },
  kraken: { rows: KRAKEN },
  'kraken-red': { rows: KRAKEN, swap: { '1': '2', c: '4' } },
  hydra: { rows: HYDRA },
  ...Object.fromEntries(Object.entries(HERO_LOOKS).map(([id, look]) => [`hero-${id}`, look])),
  ...Object.fromEntries(
    Object.entries(NODE_ICONS).map(([k, rows]) => [`node-${k}`, { rows }] as const),
  ),
};
