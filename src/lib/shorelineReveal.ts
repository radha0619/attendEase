/**
 * Procedural domain-warped FBM noise field + Marching Squares SVG contour builder
 * for the organic shoreline / ink-bleed tab transition wipe.
 */

export const SHORE_COLS = 96;
export const SHORE_ROWS = 64;

const NX = SHORE_COLS + 2;
const NY = SHORE_ROWS + 2;
const H_TOTAL = NY * NX;
const EDGE_TOTAL = 2 * H_TOTAL;

export type WipeDirection = 'bottom-to-top' | 'top-to-bottom';

export interface ShorelineSolver {
  noise: Float32Array;
  val: Float32Array;
  adjA: Int32Array;
  adjB: Int32Array;
  ex: Float32Array;
  ey: Float32Array;
  crossed: Int32Array;
  visited: Uint8Array;
}

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);

  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}

function fbm(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise(x * freq, y * freq, seed + i * 97) - 0.5) * amp;
    norm += amp;
    amp *= 0.56;
    freq *= 2.12;
  }
  return norm > 0 ? sum / norm : 0;
}

export function createShorelineSolver(seed: number): ShorelineSolver {
  const noise = new Float32Array(NX * NY);

  for (let iy = 1; iy <= SHORE_ROWS; iy++) {
    const v = (iy - 1) / (SHORE_ROWS - 1);
    for (let ix = 1; ix <= SHORE_COLS; ix++) {
      const u = (ix - 1) / (SHORE_COLS - 1);
      // Domain warp produces natural shoreline bays, peninsulas, and archipelagos
      const wx = u + 0.16 * fbm(u * 2.8, v * 2.8, seed + 13, 3);
      const wy = v + 0.12 * fbm(u * 2.8 + 5.2, v * 2.8 + 1.9, seed + 37, 3);
      const macro = fbm(wx * 5.8, wy * 4.2, seed, 5);
      const fine = (valueNoise(wx * 18.0, wy * 14.0, seed + 71) - 0.5) * 0.16;
      const sample = Math.max(-0.5, Math.min(0.5, macro * 0.92 + fine));
      noise[iy * NX + ix] = sample;
    }
  }

  return {
    noise,
    val: new Float32Array(NX * NY),
    adjA: new Int32Array(EDGE_TOTAL).fill(-1),
    adjB: new Int32Array(EDGE_TOTAL).fill(-1),
    ex: new Float32Array(EDGE_TOTAL),
    ey: new Float32Array(EDGE_TOTAL),
    crossed: new Int32Array(EDGE_TOTAL),
    visited: new Uint8Array(EDGE_TOTAL),
  };
}

function edgePosX(ix: number): number {
  if (ix <= 1) return 0;
  if (ix >= SHORE_COLS) return 1;
  return (ix - 1) / (SHORE_COLS - 1);
}

function edgePosY(iy: number): number {
  if (iy <= 1) return 0;
  if (iy >= SHORE_ROWS) return 1;
  return (iy - 1) / (SHORE_ROWS - 1);
}

function sameOuterWall(x1: number, y1: number, x2: number, y2: number): boolean {
  return (
    (x1 === 0 && x2 === 0) ||
    (x1 === 1 && x2 === 1) ||
    (y1 === 0 && y2 === 0) ||
    (y1 === 1 && y2 === 1)
  );
}

export function computeShorelinePaths(
  solver: ShorelineSolver,
  progress: number,
  direction: WipeDirection
): { clipPath: string; crestPath: string } {
  if (progress <= 0) {
    return { clipPath: 'M0,0 L0,0 Z', crestPath: '' };
  }
  if (progress >= 1) {
    return { clipPath: 'M0,0 L1,0 L1,1 L0,1 Z', crestPath: '' };
  }

  const { noise, val, adjA, adjB, ex, ey, crossed, visited } = solver;
  const amp = 0.48;
  const shore = 1.28 - progress * 1.56;

  // Populate sentinel-bordered scalar field (-99 sentinel guarantees every contour closes inside [0..1])
  for (let iy = 0; iy < NY; iy++) {
    const isRowBorder = iy === 0 || iy === NY - 1;
    const v = isRowBorder ? 0 : (iy - 1) / (SHORE_ROWS - 1);
    const yAxis = direction === 'bottom-to-top' ? v : 1 - v;
    const rowOff = iy * NX;

    for (let ix = 0; ix < NX; ix++) {
      if (isRowBorder || ix === 0 || ix === NX - 1) {
        val[rowOff + ix] = -99;
      } else {
        let s = yAxis - shore + noise[rowOff + ix] * amp;
        if (Math.abs(s) < 1e-6) s = 1e-6;
        val[rowOff + ix] = s;
      }
    }
  }

  let crossedCount = 0;

  const setEdgePoint = (edgeId: number, x0: number, y0: number, v0: number, x1: number, y1: number, v1: number) => {
    if (adjA[edgeId] !== -1) return;
    const t = v1 !== v0 ? Math.max(0, Math.min(1, -v0 / (v1 - v0))) : 0.5;
    ex[edgeId] = x0 + (x1 - x0) * t;
    ey[edgeId] = y0 + (y1 - y0) * t;
  };

  const linkEdges = (e1: number, e2: number) => {
    if (adjA[e1] === -1) {
      adjA[e1] = e2;
      crossed[crossedCount++] = e1;
    } else if (adjB[e1] === -1) {
      adjB[e1] = e2;
    }
    if (adjA[e2] === -1) {
      adjA[e2] = e1;
      crossed[crossedCount++] = e2;
    } else if (adjB[e2] === -1) {
      adjB[e2] = e1;
    }
  };

  const maxCx = NX - 2;
  const maxCy = NY - 2;

  for (let cy = 0; cy <= maxCy; cy++) {
    const yTop = edgePosY(cy);
    const yBot = edgePosY(cy + 1);
    const row0 = cy * NX;
    const row1 = (cy + 1) * NX;

    for (let cx = 0; cx <= maxCx; cx++) {
      const a = val[row0 + cx];
      const b = val[row0 + cx + 1];
      const c = val[row1 + cx + 1];
      const d = val[row1 + cx];

      const mask = (a >= 0 ? 8 : 0) | (b >= 0 ? 4 : 0) | (c >= 0 ? 2 : 0) | (d >= 0 ? 1 : 0);
      if (mask === 0 || mask === 15) continue;

      const xLeft = edgePosX(cx);
      const xRight = edgePosX(cx + 1);

      const e0 = row0 + cx; // top horizontal
      const e1 = H_TOTAL + row0 + cx + 1; // right vertical
      const e2 = row1 + cx; // bottom horizontal
      const e3 = H_TOTAL + row0 + cx; // left vertical

      const emitPair = (p1: number, p2: number) => {
        const edgeIds = [e0, e1, e2, e3];
        for (const e of [p1, p2]) {
          if (e === 0) setEdgePoint(e0, xLeft, yTop, a, xRight, yTop, b);
          else if (e === 1) setEdgePoint(e1, xRight, yTop, b, xRight, yBot, c);
          else if (e === 2) setEdgePoint(e2, xLeft, yBot, d, xRight, yBot, c);
          else setEdgePoint(e3, xLeft, yTop, a, xLeft, yBot, d);
        }
        linkEdges(edgeIds[p1], edgeIds[p2]);
      };

      switch (mask) {
        case 1: emitPair(3, 2); break;
        case 2: emitPair(2, 1); break;
        case 3: emitPair(3, 1); break;
        case 4: emitPair(1, 0); break;
        case 5: {
          if ((a + b + c + d) * 0.25 >= 0) {
            emitPair(3, 0);
            emitPair(1, 2);
          } else {
            emitPair(3, 2);
            emitPair(1, 0);
          }
          break;
        }
        case 6: emitPair(2, 0); break;
        case 7: emitPair(3, 0); break;
        case 8: emitPair(0, 3); break;
        case 9: emitPair(0, 2); break;
        case 10: {
          if ((a + b + c + d) * 0.25 >= 0) {
            emitPair(0, 1);
            emitPair(2, 3);
          } else {
            emitPair(0, 3);
            emitPair(2, 1);
          }
          break;
        }
        case 11: emitPair(0, 1); break;
        case 12: emitPair(1, 3); break;
        case 13: emitPair(1, 2); break;
        case 14: emitPair(2, 3); break;
      }
    }
  }

  const clipParts: string[] = [];
  const crestParts: string[] = [];

  for (let i = 0; i < crossedCount; i++) {
    const start = crossed[i];
    if (visited[start]) continue;

    visited[start] = 1;
    const sx = ex[start];
    const sy = ey[start];
    clipParts.push(`M${sx.toFixed(4)},${sy.toFixed(4)}`);

    let prev = start;
    let px = sx;
    let py = sy;
    let curr = adjA[start];
    let guard = 0;

    while (curr !== -1 && curr !== start && guard < 18000) {
      guard += 1;
      visited[curr] = 1;
      const cx = ex[curr];
      const cy = ey[curr];
      clipParts.push(`L${cx.toFixed(4)},${cy.toFixed(4)}`);

      if (!sameOuterWall(px, py, cx, cy)) {
        crestParts.push(`M${px.toFixed(4)},${py.toFixed(4)} L${cx.toFixed(4)},${cy.toFixed(4)}`);
      }

      px = cx;
      py = cy;
      const next = adjA[curr] === prev ? adjB[curr] : adjA[curr];
      prev = curr;
      curr = next;
    }

    if (curr === start && !sameOuterWall(px, py, sx, sy)) {
      crestParts.push(`M${px.toFixed(4)},${py.toFixed(4)} L${sx.toFixed(4)},${sy.toFixed(4)}`);
    }
    clipParts.push('Z');
  }

  // Clean only touched slots to stay allocation-free across frames
  for (let i = 0; i < crossedCount; i++) {
    const id = crossed[i];
    adjA[id] = -1;
    adjB[id] = -1;
    visited[id] = 0;
  }

  return {
    clipPath: clipParts.join(' '),
    crestPath: crestParts.join(' '),
  };
}
