export const BOARD_SIZE = 500;
export const GRID_N = 5;
export const ORIGIN = 70;
export const STEP = 90;
export const R_LASSO = 21;
export const DOT_CLEARANCE = 13;
export const SEG_CLEARANCE = 6.5;
export const BOARD_MARGIN = 14;

const COL_LABELS = ["A", "B", "C", "D", "E"];

export function createInitialState() {
  const dots = [];
  for (let row = 0; row < GRID_N; row++) {
    for (let col = 0; col < GRID_N; col++) {
      const id = row * GRID_N + col;
      dots.push({
        id,
        row,
        col,
        x: ORIGIN + col * STEP,
        y: ORIGIN + row * STEP,
        label: `${COL_LABELS[col]}${row + 1}`,
        startCount: 0,
        lassoed: false,
      });
    }
  }

  return {
    dots,
    moves: [], // { player, startId, endId, points, svgPath, lassoCenter, entryAngle }
    currentPlayer: 1, // 1 or 2
    winner: null, // null | 1 | 2
  };
}

export function cloneState(state) {
  return {
    dots: state.dots.map((d) => ({ ...d })),
    moves: state.moves.map((m) => ({
      ...m,
      points: m.points,
      lassoCenter: m.lassoCenter,
    })),
    currentPlayer: state.currentPlayer,
    winner: state.winner,
  };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distPointToSegment(p, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-9) return dist(p, a);
  let t = ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = a.x + t * vx;
  const projY = a.y + t * vy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function orientation(a, b, c) {
  const val = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  if (Math.abs(val) < 1e-9) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(a, b, c) {
  return (
    b.x <= Math.max(a.x, c.x) + 1e-9 &&
    b.x >= Math.min(a.x, c.x) - 1e-9 &&
    b.y <= Math.max(a.y, c.y) - 1e-9 &&
    b.y >= Math.min(a.y, c.y) - 1e-9
  );
}

function segmentsIntersect(a1, a2, b1, b2) {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a1, b1, a2)) return true;
  if (o2 === 0 && onSegment(a1, b2, a2)) return true;
  if (o3 === 0 && onSegment(b1, a1, b2)) return true;
  if (o4 === 0 && onSegment(b1, a2, b2)) return true;
  return false;
}

function segmentToSegmentDist(a1, a2, b1, b2) {
  if (segmentsIntersect(a1, a2, b1, b2)) return 0;
  return Math.min(
    distPointToSegment(a1, b1, b2),
    distPointToSegment(a2, b1, b2),
    distPointToSegment(b1, a1, a2),
    distPointToSegment(b2, a1, a2)
  );
}

export function canUseAsStart(dot) {
  return !dot.lassoed && dot.startCount < 2;
}

export function canUseAsEnd(dot, startId) {
  return dot.id !== startId && !dot.lassoed && dot.startCount === 0;
}

function isLassoSpotClear(state, endDot) {
  // Check that endDot's lasso circle does not intersect any existing polyline or lasso circle
  for (const move of state.moves) {
    if (dist(endDot, move.lassoCenter) < R_LASSO * 2 + 4) {
      return false;
    }
    const pts = move.points;
    for (let i = 0; i < pts.length - 1; i++) {
      if (distPointToSegment(endDot, pts[i], pts[i + 1]) < R_LASSO + 4) {
        return false;
      }
    }
  }
  return true;
}

function insideBoard(p) {
  return (
    p.x >= BOARD_MARGIN &&
    p.x <= BOARD_SIZE - BOARD_MARGIN &&
    p.y >= BOARD_MARGIN &&
    p.y <= BOARD_SIZE - BOARD_MARGIN
  );
}

function isPolylineValid(state, points, startId, endId) {
  if (!points || points.length < 2) return false;

  for (const p of points) {
    if (!insideBoard(p)) return false;
  }

  // Check clearance from all other dots
  for (const dot of state.dots) {
    if (dot.id === startId || dot.id === endId) continue;
    for (let i = 0; i < points.length - 1; i++) {
      if (distPointToSegment(dot, points[i], points[i + 1]) < DOT_CLEARANCE) {
        return false;
      }
    }
  }

  // Check against existing moves (polylines and lasso circles)
  for (const move of state.moves) {
    // Check against existing lasso circle
    for (let i = 0; i < points.length - 1; i++) {
      if (distPointToSegment(move.lassoCenter, points[i], points[i + 1]) < R_LASSO + 3) {
        return false;
      }
    }

    const mPts = move.points;
    const sharesStart = move.startId === startId;

    // If sharing start dot, ensure initial departure angle is distinct
    if (sharesStart && points.length >= 2 && mPts.length >= 2) {
      const a1 = Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x);
      const a2 = Math.atan2(mPts[1].y - mPts[0].y, mPts[1].x - mPts[0].x);
      let diff = Math.abs(a1 - a2);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff < 0.35) return false; // ~20 degrees minimum separation
    }

    for (let i = 0; i < points.length - 1; i++) {
      for (let j = 0; j < mPts.length - 1; j++) {
        // Skip the very first segment pair right at the shared start dot
        if (sharesStart && i === 0 && j === 0) continue;
        // Skip checking segment 0 against segment 1 at shared start if within 12px of start
        const d = segmentToSegmentDist(points[i], points[i + 1], mPts[j], mPts[j + 1]);
        if (sharesStart && (i === 0 || j === 0)) {
          if (segmentsIntersect(points[i], points[i + 1], mPts[j], mPts[j + 1])) {
            return false;
          }
        } else if (d < SEG_CLEARANCE) {
          return false;
        }
      }
    }
  }

  // Self-intersection check (for routed paths)
  for (let i = 0; i < points.length - 3; i++) {
    for (let j = i + 2; j < points.length - 1; j++) {
      if (segmentsIntersect(points[i], points[i + 1], points[j], points[j + 1])) {
        return false;
      }
    }
  }

  return true;
}

function sampleQuadraticBezier(p0, cp, p2, steps = 22) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * cp.y + t * t * p2.y,
    });
  }
  return pts;
}

function clipPolylineToLassoRim(rawPoints, endDot) {
  // Walk from start to end and stop when entering R_LASSO of endDot
  const clipped = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = rawPoints[i - 1];
    const curr = rawPoints[i];
    const dCurr = dist(curr, endDot);
    if (dCurr <= R_LASSO) {
      // Interpolate exact intersection with circle R_LASSO
      const dPrev = dist(prev, endDot);
      const denom = dPrev - dCurr;
      const t = denom > 1e-6 ? (dPrev - R_LASSO) / denom : 1;
      const clampedT = Math.max(0, Math.min(1, t));
      clipped.push({
        x: prev.x + (curr.x - prev.x) * clampedT,
        y: prev.y + (curr.y - prev.y) * clampedT,
      });
      break;
    }
    clipped.push(curr);
  }
  return clipped;
}

function pointsToSmoothSvgPath(points) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function findGridPath(state, startDot, endDot) {
  // Fine grid A* fallback for complex late-game boards
  const G = 25;
  const minC = 20;
  const maxC = 480;
  const cell = (maxC - minC) / (G - 1);

  const toIdx = (gx, gy) => gy * G + gx;
  const toCoord = (gx, gy) => ({ x: minC + gx * cell, y: minC + gy * cell });
  const nearestGrid = (p) => ({
    gx: Math.max(0, Math.min(G - 1, Math.round((p.x - minC) / cell))),
    gy: Math.max(0, Math.min(G - 1, Math.round((p.y - minC) / cell))),
  });

  const startG = nearestGrid(startDot);
  const endG = nearestGrid(endDot);

  const blocked = new Uint8Array(G * G);
  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      const p = toCoord(gx, gy);
      let isBlocked = false;
      for (const dot of state.dots) {
        if (dot.id === startDot.id || dot.id === endDot.id) continue;
        if (dist(p, dot) < DOT_CLEARANCE + 2) {
          isBlocked = true;
          break;
        }
      }
      if (!isBlocked) {
        for (const move of state.moves) {
          if (dist(p, move.lassoCenter) < R_LASSO + 5) {
            isBlocked = true;
            break;
          }
          const mPts = move.points;
          for (let i = 0; i < mPts.length - 1; i++) {
            const d = distPointToSegment(p, mPts[i], mPts[i + 1]);
            if (d < SEG_CLEARANCE + 3) {
              // Allow nodes very close to startDot if sharing start
              if (!(move.startId === startDot.id && dist(p, startDot) < 16)) {
                isBlocked = true;
                break;
              }
            }
          }
          if (isBlocked) break;
        }
      }
      blocked[toIdx(gx, gy)] = isBlocked ? 1 : 0;
    }
  }

  blocked[toIdx(startG.gx, startG.gy)] = 0;
  blocked[toIdx(endG.gx, endG.gy)] = 0;

  const gScore = new Float32Array(G * G).fill(Infinity);
  const parent = new Int32Array(G * G).fill(-1);
  const closed = new Uint8Array(G * G);
  const startIdx = toIdx(startG.gx, startG.gy);
  const endIdx = toIdx(endG.gx, endG.gy);
  gScore[startIdx] = 0;

  const open = [{ idx: startIdx, gx: startG.gx, gy: startG.gy, f: dist(startDot, endDot) }];
  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  let found = false;
  while (open.length > 0) {
    let bestI = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestI].f) bestI = i;
    }
    const curr = open.splice(bestI, 1)[0];
    if (curr.idx === endIdx) {
      found = true;
      break;
    }
    if (closed[curr.idx]) continue;
    closed[curr.idx] = 1;

    for (const [dx, dy, cost] of dirs) {
      const nx = curr.gx + dx;
      const ny = curr.gy + dy;
      if (nx < 0 || nx >= G || ny < 0 || ny >= G) continue;
      const nIdx = toIdx(nx, ny);
      if (closed[nIdx] || blocked[nIdx]) continue;
      const tentative = gScore[curr.idx] + cost;
      if (tentative < gScore[nIdx]) {
        gScore[nIdx] = tentative;
        parent[nIdx] = curr.idx;
        const h = Math.hypot(endG.gx - nx, endG.gy - ny);
        open.push({ idx: nIdx, gx: nx, gy: ny, f: tentative + h });
      }
    }
  }

  if (!found) return null;

  const raw = [];
  let cur = endIdx;
  while (cur !== -1) {
    const gx = cur % G;
    const gy = Math.floor(cur / G);
    raw.push(toCoord(gx, gy));
    cur = parent[cur];
  }
  raw.reverse();
  raw[0] = { x: startDot.x, y: startDot.y };
  raw[raw.length - 1] = { x: endDot.x, y: endDot.y };

  // Subsample for smoother curve
  const simplified = [raw[0]];
  for (let i = 1; i < raw.length - 1; i += 2) {
    simplified.push(raw[i]);
  }
  simplified.push(raw[raw.length - 1]);

  const clipped = clipPolylineToLassoRim(simplified, endDot);
  if (isPolylineValid(state, clipped, startDot.id, endDot.id)) {
    return clipped;
  }
  return null;
}

export function findPath(state, startId, endId) {
  const startDot = state.dots[startId];
  const endDot = state.dots[endId];
  if (!startDot || !endDot) return null;
  if (!canUseAsStart(startDot) || !canUseAsEnd(endDot, startId)) return null;
  if (!isLassoSpotClear(state, endDot)) return null;

  const midX = (startDot.x + endDot.x) / 2;
  const midY = (startDot.y + endDot.y) / 2;
  const dx = endDot.x - startDot.x;
  const dy = endDot.y - startDot.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  // 1. Try straight line, then gentle-to-wide quadratic Bezier arcs
  const offsets = [0, 32, -32, 64, -64, 98, -98, 134, -134];
  for (const off of offsets) {
    const cp = { x: midX + nx * off, y: midY + ny * off };
    const raw =
      off === 0
        ? sampleQuadraticBezier(startDot, { x: midX, y: midY }, endDot, 16)
        : sampleQuadraticBezier(startDot, cp, endDot, 22);
    const clipped = clipPolylineToLassoRim(raw, endDot);
    if (isPolylineValid(state, clipped, startId, endId)) {
      const tip = clipped[clipped.length - 1];
      const entryAngle = Math.atan2(tip.y - endDot.y, tip.x - endDot.x);
      return {
        startId,
        endId,
        points: clipped,
        svgPath: pointsToSmoothSvgPath(clipped),
        lassoCenter: { x: endDot.x, y: endDot.y },
        entryAngle,
      };
    }
  }

  // 2. Grid A* fallback
  const routed = findGridPath(state, startDot, endDot);
  if (routed) {
    const tip = routed[routed.length - 1];
    const entryAngle = Math.atan2(tip.y - endDot.y, tip.x - endDot.x);
    return {
      startId,
      endId,
      points: routed,
      svgPath: pointsToSmoothSvgPath(routed),
      lassoCenter: { x: endDot.x, y: endDot.y },
      entryAngle,
    };
  }

  return null;
}

export function getLegalTargets(state, startId) {
  const startDot = state.dots[startId];
  if (!startDot || !canUseAsStart(startDot)) return [];

  const targets = [];
  for (const dot of state.dots) {
    if (!canUseAsEnd(dot, startId)) continue;
    const move = findPath(state, startId, dot.id);
    if (move) targets.push(move);
  }
  return targets;
}

export function getLegalStarts(state) {
  const starts = [];
  for (const dot of state.dots) {
    if (!canUseAsStart(dot)) continue;
    // Quick check: does it have at least 1 legal target?
    for (const target of state.dots) {
      if (!canUseAsEnd(target, dot.id)) continue;
      if (findPath(state, dot.id, target.id)) {
        starts.push(dot.id);
        break;
      }
    }
  }
  return starts;
}

export function getAllLegalMoves(state, limit = Infinity) {
  const moves = [];
  for (const dot of state.dots) {
    if (!canUseAsStart(dot)) continue;
    for (const target of state.dots) {
      if (!canUseAsEnd(target, dot.id)) continue;
      const move = findPath(state, dot.id, target.id);
      if (move) {
        moves.push(move);
        if (moves.length >= limit) return moves;
      }
    }
  }
  return moves;
}

export function applyMove(state, move) {
  const next = cloneState(state);
  const startDot = next.dots[move.startId];
  const endDot = next.dots[move.endId];

  startDot.startCount += 1;
  endDot.lassoed = true;

  next.moves.push({
    ...move,
    player: next.currentPlayer,
  });

  next.currentPlayer = next.currentPlayer === 1 ? 2 : 1;

  // Check if the next player has any legal move
  const hasNextMove = getAllLegalMoves(next, 1).length > 0;
  if (!hasNextMove) {
    // Last player to draw a lasso wins!
    next.winner = state.currentPlayer;
  }

  return next;
}
