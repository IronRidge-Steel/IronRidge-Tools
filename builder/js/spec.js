// Building spec <-> URL query string.
// The whole build lives in the URL so Sam can write links. See README.md for the format.

// CCI (Carolina Carports) color chart, 2024-11-21. Hex values are approximations of the printed swatches.
export const COLORS = {
  'vintage-burgundy': { name: 'Vintage Burgundy', hex: '#5a2a35' },
  'king-blue': { name: 'King Blue', hex: '#2f8ac4' },
  'cardinal-red': { name: 'Cardinal Red', hex: '#930c16' },
  'true-burgundy': { name: 'True Burgundy', hex: '#630628' },
  'white': { name: 'White', hex: '#efefef' },
  'clay': { name: 'Clay', hex: '#9a9184' },
  'black': { name: 'Black', hex: '#231f20' },
  'brown': { name: 'Brown', hex: '#5f4439' },
  'tan': { name: 'Tan', hex: '#c89b67' },
  'pewter-gray': { name: 'Pewter Gray', hex: '#77777a' },
  'sandstone': { name: 'Sandstone', hex: '#c8c09f' },
  'barn-red': { name: 'Barn Red', hex: '#973723' },
  'beige': { name: 'Beige', hex: '#ded4b4' },
  'slate-blue': { name: 'Slate Blue', hex: '#4f7285' },
  'evergreen': { name: 'Evergreen', hex: '#3a5543' },
  'quaker-gray': { name: 'Quaker Gray', hex: '#6a6a6c' },
};

export const ROOFS = { reg: 'Regular', boxed: 'Boxed Eave', vert: 'Vertical' };
export const WALL_STATES = { o: 'Open', p: 'Partial', c: 'Enclosed' };
export const WALLS = { F: 'Front end', B: 'Back end', L: 'Left side', R: 'Right side' };
export const OPENING_TYPES = { R: 'Roll-up door', W: 'Walk-in door', N: 'Window', F: 'Frameout' };

// Roll-up doors and frameouts are sized in feet ("10x10"); walk-ins and windows in inches ("36x80").
export const INCH_TYPES = new Set(['W', 'N']);
export const PRESETS = {
  W: [[36, 80], [32, 72]],
  N: [[30, 30], [24, 36]],
};
export const ROLLUP_RANGE = [6, 16];

export const DEFAULT_SPEC = {
  w: 24, l: 30, h: 10, roof: 'vert', ori: 'end',
  walls: { F: 'c', B: 'c', L: 'c', R: 'c' },
  ops: [{ t: 'R', wall: 'F', w: 10, h: 8, pos: null }, { t: 'W', wall: 'R', w: 3, h: 80 / 12, pos: null }],
  ga: 14, rc: 'pewter-gray', wc: 'white', tc: 'pewter-gray', wn: '',
  region: 'NC', slab: false, zip: '', promo: '',
  mfr: '', // manufacturer slug (e.g. 'cci'); empty = engine picks the default for the ZIP
  cert: '', // certification tier id from the engine's cert_options; empty = tier included for the ZIP
};

// Engine-supplied ids (mfr, cert): short slugs only, never free text.
const slug = (v) => (v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);

const WALL_ALIASES = { o: 'o', open: 'o', p: 'p', partial: 'p', c: 'c', closed: 'c', enclosed: 'c' };
const ROOF_ALIASES = { reg: 'reg', regular: 'reg', boxed: 'boxed', 'boxed-eave': 'boxed', vert: 'vert', vertical: 'vert' };

function num(v, fallback) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function color(v, fallback) {
  if (v == null) return fallback;
  const key = String(v).toLowerCase().trim().replace(/[\s_]+/g, '-').replace(/^vint\.?-/, 'vintage-');
  return COLORS[key] ? key : fallback;
}

// "R:F:10x10:12" -> { t, wall, w, h, pos } (w/h always stored in feet)
export function parseOpening(token) {
  const [t, wall, size, pos] = token.split(':');
  const T = (t || '').toUpperCase();
  const W = (wall || '').toUpperCase();
  if (!OPENING_TYPES[T] || !WALLS[W]) return null;
  const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i.exec(size || '');
  let ow, oh;
  if (m) { ow = +m[1]; oh = +m[2]; }
  else if (PRESETS[T]) { [ow, oh] = PRESETS[T][0]; }
  else { ow = 10; oh = 10; }
  if (INCH_TYPES.has(T)) { ow /= 12; oh /= 12; }
  const p = pos === undefined || pos === '' ? null : num(pos, null);
  return { t: T, wall: W, w: ow, h: oh, pos: p };
}

function fmtSize(o) {
  const f = INCH_TYPES.has(o.t) ? 12 : 1;
  return `${+(o.w * f).toFixed(2)}x${+(o.h * f).toFixed(2)}`;
}

export function openingToken(o) {
  return [o.t, o.wall, fmtSize(o)].concat(o.pos == null ? [] : [+o.pos.toFixed(1)]).join(':');
}

export function openingLabel(o) {
  const unit = INCH_TYPES.has(o.t) ? '"' : "'";
  const f = INCH_TYPES.has(o.t) ? 12 : 1;
  return `${OPENING_TYPES[o.t]} ${+(o.w * f).toFixed(1)}${unit} x ${+(o.h * f).toFixed(1)}${unit}`;
}

export function parseSpec(search) {
  const q = new URLSearchParams(search);
  const d = DEFAULT_SPEC;
  const has = (k) => q.has(k);
  const spec = structuredClone(d);

  spec.w = num(q.get('w'), d.w);
  spec.l = num(q.get('l'), d.l);
  spec.h = num(q.get('h'), d.h);
  spec.roof = ROOF_ALIASES[(q.get('roof') || '').toLowerCase()] || d.roof;
  spec.ori = (q.get('ori') || '').toLowerCase() === 'side' ? 'side' : 'end';

  const enc = WALL_ALIASES[(q.get('enc') || '').toLowerCase()];
  if (enc) {
    // "partial" as a whole-building shortcut = sides partial, ends gable-only.
    for (const k of Object.keys(spec.walls)) spec.walls[k] = enc;
  }
  for (const k of Object.keys(WALLS)) {
    const v = WALL_ALIASES[(q.get('w' + k.toLowerCase()) || '').toLowerCase()];
    if (v) spec.walls[k] = v;
  }

  if (has('op')) {
    spec.ops = (q.get('op') || '').split(',').map((s) => s.trim()).filter(Boolean)
      .map(parseOpening).filter(Boolean);
  } else if (has('w') || has('enc')) {
    // A link that specifies a building but no openings gets no openings.
    spec.ops = [];
  }

  spec.ga = q.get('ga') === '12' ? 12 : 14;
  spec.rc = color(q.get('rc'), d.rc);
  spec.wc = color(q.get('wc'), d.wc);
  spec.tc = color(q.get('tc'), d.tc);
  spec.wn = color(q.get('wn'), '');
  spec.region = (q.get('region') || '').toUpperCase() === 'PA' ? 'PA' : 'NC';
  spec.slab = ['1', 'true', 'yes'].includes((q.get('slab') || '').toLowerCase());
  spec.zip = (q.get('zip') || '').replace(/[^\d-]/g, '').slice(0, 10);
  spec.promo = (q.get('promo') || '').slice(0, 40);
  spec.mfr = slug(q.get('mfr'));
  spec.cert = slug(q.get('cert'));
  return spec;
}

// Readable query string (keeps ':' and ',' unescaped so links stay short in SMS).
export function specToQuery(spec) {
  const enc = (v) => encodeURIComponent(v).replace(/%3A/gi, ':').replace(/%2C/gi, ',');
  const pairs = [
    ['w', spec.w], ['l', spec.l], ['h', spec.h], ['roof', spec.roof],
    ['wf', spec.walls.F], ['wb', spec.walls.B], ['wl', spec.walls.L], ['wr', spec.walls.R],
    ['op', spec.ops.map(openingToken).join(',')],
    ['rc', spec.rc], ['wc', spec.wc], ['tc', spec.tc], ['wn', spec.wn],
    ['ga', spec.ga], ['region', spec.region], ['slab', spec.slab ? 1 : 0],
  ];
  if (spec.ori === 'side') pairs.push(['ori', 'side']);
  if (spec.mfr) pairs.push(['mfr', spec.mfr]);
  if (spec.cert) pairs.push(['cert', spec.cert]);
  if (spec.zip) pairs.push(['zip', spec.zip]);
  if (spec.promo) pairs.push(['promo', spec.promo]);
  return pairs.filter(([k, v]) => v !== '' || k === 'op').map(([k, v]) => `${k}=${enc(v)}`).join('&');
}

// Body for POST /price: the URL keys, plus region/zip/promo_code per the contract,
// plus a parsed copy of the openings so the engine doesn't have to re-parse "op".
export function specToPricePayload(spec, extra = {}) {
  return {
    w: spec.w, l: spec.l, h: spec.h, roof: spec.roof, ori: spec.ori,
    wf: spec.walls.F, wb: spec.walls.B, wl: spec.walls.L, wr: spec.walls.R,
    op: spec.ops.map(openingToken).join(','),
    openings: spec.ops.map((o) => ({ type: o.t, wall: o.wall, width_ft: o.w, height_ft: o.h, pos_ft: o.pos })),
    rc: spec.rc, wc: spec.wc, tc: spec.tc, wn: spec.wn, ga: spec.ga,
    slab: spec.slab, region: spec.region, zip: spec.zip, promo_code: spec.promo || undefined,
    mfr: spec.mfr || undefined, cert: spec.cert || undefined,
    ...extra,
  };
}
