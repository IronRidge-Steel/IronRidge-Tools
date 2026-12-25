// Physical constraints from the CCI sheets (also enforced server-side by the engine).
// Returns a normalized spec plus customer-facing notes. Never prices anything.

export const LIMITS = {
  w: [12, 100], l: [20, 100], lStep: 5, h: [6, 20],
  verticalRequiredAt: 35, // ft wide and wider: vertical roof only
  commercialAt: 32, // ft wide and wider: commercial width
  liftWidthOver: 30, // ft
  liftHeightOver: 14, // ft (brief: "14-15 ft tall")
  liftDoorAt: 12, // ft, roll-up width or height (ASSUMPTION: "big doors")
  roofLongerBy: 1, // ft: roof is 1 ft longer than the stated building / frame length
  wainscot: 3, // ft
  doorHeadroom: 1, // ft between top of a roll-up/frameout and the eave (ASSUMPTION)
  edgeGap: 0.5, // ft min between an opening and a wall edge / another opening (ASSUMPTION)
  windowTop: 80 / 12, // windows line up with the top of a walk-in door
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function wallLength(spec, wall) {
  return wall === 'F' || wall === 'B' ? spec.w : spec.l;
}

export function openingBottom(o) {
  return o.t === 'N' ? LIMITS.windowTop - o.h : 0;
}

export function applyConstraints(input) {
  const spec = structuredClone(input);
  const notes = [];
  const note = (level, text) => notes.push({ level, text });

  spec.w = clamp(Math.round(spec.w), ...LIMITS.w);
  spec.l = clamp(Math.round(spec.l / LIMITS.lStep) * LIMITS.lStep, ...LIMITS.l);
  spec.h = clamp(Math.round(spec.h), ...LIMITS.h);

  if (spec.w >= LIMITS.verticalRequiredAt && spec.roof !== 'vert') {
    spec.roof = 'vert';
    note('info', `Buildings ${LIMITS.verticalRequiredAt} ft wide and wider are vertical roof only, so the roof was set to Vertical.`);
  }
  if (spec.w >= LIMITS.commercialAt) {
    note('info', `Commercial width (${LIMITS.commercialAt} ft+): top-only delivery.`);
  }

  // Openings: resolve positions, check fit. Each opening gets _pos (resolved center, ft)
  // and _ok (false = not drawn, with a note explaining why).
  const byWall = { F: [], B: [], L: [], R: [] };
  spec.ops.forEach((o) => byWall[o.wall].push(o));
  for (const [wall, ops] of Object.entries(byWall)) {
    const len = wallLength(spec, wall);
    // Openings without a position are spaced with equal gaps across the wall.
    // Then each is nudged clear of any door/window that has a fixed position.
    const auto = ops.filter((o) => o.pos == null);
    const gap = Math.max(0, (len - auto.reduce((s, o) => s + o.w, 0)) / (auto.length + 1));
    let cursor = 0;
    auto.forEach((o) => { cursor += gap; o._pos = cursor + o.w / 2; cursor += o.w; });
    ops.forEach((o) => { o._ok = false; });
    // Fixed positions first, so auto-placed ones fit around them.
    for (const o of [...ops.filter((x) => x.pos != null), ...auto]) {
      if (o.pos != null) o._pos = o.pos;
      const label = `${o.t === 'R' ? 'Roll-up door' : o.t === 'W' ? 'Walk-in door' : o.t === 'N' ? 'Window' : 'Frameout'} on the ${wallName(wall)}`;
      if (spec.walls[wall] !== 'c') {
        o._ok = false;
        note('error', `${label}: that wall is not enclosed. Enclose it to add doors or windows.`);
        continue;
      }
      if (o.w > len - 2 * LIMITS.edgeGap) {
        o._ok = false;
        note('error', `${label} (${fmt(o.w)} wide) doesn't fit a ${fmt(len)} wall.`);
        continue;
      }
      const top = openingBottom(o) + o.h;
      const maxTop = o.t === 'N' || o.t === 'W' ? spec.h - 0.25 : spec.h - LIMITS.doorHeadroom;
      if (top > maxTop) {
        o._ok = false;
        note('error', `${label} is too tall for ${spec.h} ft side walls.`);
        continue;
      }
      const lo = o.w / 2 + LIMITS.edgeGap;
      const hi = len - o.w / 2 - LIMITS.edgeGap;
      o._pos = clamp(o._pos, lo, hi);
      // Never draw overlapping openings: each one (fixed positions included, e.g. from a link
      // Sam wrote, or after the building got narrower) is slid clear of the ones already placed.
      const free = nearestFreePos(spec, spec.ops.indexOf(o), wall, o._pos);
      if (free == null) {
        note('error', `${label}: no room left on that wall, so it was left off. Move or remove another door or window.`);
        continue;
      }
      if (o.pos != null && Math.abs(free - o._pos) > 0.25) {
        note('info', `${label} was moved to ${+free.toFixed(1)} ft so it doesn't overlap another opening.`);
      }
      o._pos = free;
      o._ok = true;
    }
  }

  const lift = [];
  if (spec.w > LIMITS.liftWidthOver) lift.push(`over ${LIMITS.liftWidthOver} ft wide`);
  if (spec.h > LIMITS.liftHeightOver) lift.push(`over ${LIMITS.liftHeightOver} ft tall`);
  if (spec.ops.some((o) => o.t === 'R' && o._ok && (o.w >= LIMITS.liftDoorAt || o.h >= LIMITS.liftDoorAt))) {
    lift.push(`roll-up door ${LIMITS.liftDoorAt} ft or larger`);
  }
  if (lift.length) note('warn', `A lift is required on site for install (${lift.join(', ')}).`);

  const frameL = spec.l;
  spec._frameL = frameL;
  spec._roofL = frameL + LIMITS.roofLongerBy;
  spec._slabSqft = spec.w * frameL;
  if (spec.slab) note('info', `Concrete slab sized to the frame: ${spec.w} x ${frameL} ft (${spec._slabSqft.toLocaleString()} sq ft). The roof is 1 ft longer than the frame.`);

  return { spec, notes };
}

// Closest center position to `want` where opening i fits on `wall` without overlapping any other
// opening there (openings can't share wall space, e.g. no roll-up over a walk-in).
// `spec` is a constrained spec (has _pos/_ok). Returns null when there's no room on that wall.
export function nearestFreePos(spec, i, wall, want) {
  const o = spec.ops[i];
  if (spec.walls[wall] !== 'c') return null;
  const len = wallLength(spec, wall);
  const lo = o.w / 2 + LIMITS.edgeGap, hi = len - o.w / 2 - LIMITS.edgeGap;
  if (hi < lo) return null;
  const blocked = spec.ops
    .filter((x, j) => j !== i && x.wall === wall && x._ok)
    .map((x) => {
      const half = (x.w + o.w) / 2 + LIMITS.edgeGap;
      return [x._pos - half, x._pos + half];
    });
  const free = (c) => c >= lo - 1e-6 && c <= hi + 1e-6 && blocked.every(([a, b]) => c <= a + 1e-6 || c >= b - 1e-6);
  const candidates = [clamp(want, lo, hi), lo, hi, ...blocked.flat()].filter(free);
  if (!candidates.length) return null;
  return candidates.reduce((best, c) => (Math.abs(c - want) < Math.abs(best - want) ? c : best));
}

export function wallName(wall) {
  return { F: 'front end', B: 'back end', L: 'left side', R: 'right side' }[wall];
}

function fmt(ft) { return `${+ft.toFixed(1)} ft`; }
