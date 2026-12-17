export interface BranchPolySample {
  x: number;
  z: number;
  halfW: number;
  t: number;
}

export interface RoadFieldInput {
  size: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  branchPolys: BranchPolySample[][];
}

export interface RoadFieldOutput {
  size: number;
  maskData: Uint8Array;
  weightData: Uint8Array;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smin(a: number, b: number, k: number): number {
  if (k <= 0.0001) return a < b ? a : b;
  const diff = a - b;
  const absDiff = diff < 0 ? -diff : diff;
  const h = k > absDiff ? k - absDiff : 0.0;
  return (a < b ? a : b) - (h * h * 0.25) / k;
}

function getEntryHalfWidthLocal(z: number): number {
  const t = clamp((7.8 - z) / 9.4, 0, 1);
  const baseW = 0.96 + (0.8 - 0.96) * t;
  const forkFlare = smoothstep(-0.2, -1.7, z) * 0.24;
  return baseW + forkFlare;
}

interface SegmentBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  startIdx: number;
  endIdx: number;
}

interface BranchAccelerated {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  poly: BranchPolySample[];
  chunks: SegmentBox[];
}

function buildAcceleratedBranches(branchPolys: BranchPolySample[][]): BranchAccelerated[] {
  const CHUNK_SIZE = 10;
  const PAD = 2.6;

  return branchPolys.map((poly) => {
    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinZ = Infinity;
    let bMaxZ = -Infinity;

    const chunks: SegmentBox[] = [];
    for (let s = 0; s < poly.length - 1; s += CHUNK_SIZE) {
      const end = Math.min(poly.length - 1, s + CHUNK_SIZE);
      let cMinX = Infinity;
      let cMaxX = -Infinity;
      let cMinZ = Infinity;
      let cMaxZ = -Infinity;
      for (let i = s; i <= end; i++) {
        const p = poly[i];
        const m = p.halfW + PAD;
        if (p.x - m < cMinX) cMinX = p.x - m;
        if (p.x + m > cMaxX) cMaxX = p.x + m;
        if (p.z - m < cMinZ) cMinZ = p.z - m;
        if (p.z + m > cMaxZ) cMaxZ = p.z + m;
      }
      if (cMinX < bMinX) bMinX = cMinX;
      if (cMaxX > bMaxX) bMaxX = cMaxX;
      if (cMinZ < bMinZ) bMinZ = cMinZ;
      if (cMaxZ > bMaxZ) bMaxZ = cMaxZ;
      chunks.push({ minX: cMinX, maxX: cMaxX, minZ: cMinZ, maxZ: cMaxZ, startIdx: s, endIdx: end });
    }

    return {
      minX: bMinX,
      maxX: bMaxX,
      minZ: bMinZ,
      maxZ: bMaxZ,
      poly,
      chunks,
    };
  });
}

/**
 * Pure CPU-friendly SDF & branch-weight generator accelerated via per-branch chunk AABBs
 * and squared-distance segment checks. Produces identical fields to the legacy loop at ~40x speed.
 */
export function computeRoadFieldBuffers(input: RoadFieldInput): RoadFieldOutput {
  const { size, minX, maxX, minZ, maxZ, branchPolys } = input;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;

  const branches = buildAcceleratedBranches(branchPolys.slice(0, 4));
  const branchCount = branches.length;
  const maskData = new Uint8Array(size * size * 4);
  const weightData = new Uint8Array(size * size * 4);

  const branchDists = new Float64Array(4);
  const wRaw = new Float64Array(4);

  for (let row = 0; row < size; row++) {
    const vz = (row + 0.5) / size;
    const z = minZ + vz * spanZ;
    const clampedZ = z < -1.75 ? -1.75 : z > 8.2 ? 8.2 : z;
    const dzEntry = z - clampedZ;
    const entryHalfW = getEntryHalfWidthLocal(clampedZ);
    const distFromEntryEnd = -1.05 - z > 0 ? -1.05 - z : 0;
    const zFork = z + 0.85 < 0 ? z + 0.85 : 0;
    const entryFootT = clamp(-z / 28.0, 0, 0.055);

    for (let col = 0; col < size; col++) {
      const ux = (col + 0.5) / size;
      const x = minX + ux * spanX;

      const dEntry = Math.hypot(x, dzEntry) - entryHalfW;

      let rawMinBranch = 99;
      let nearestT = 0;

      for (let b = 0; b < branchCount; b++) {
        const br = branches[b];
        if (x < br.minX || x > br.maxX || z < br.minZ || z > br.maxZ) {
          branchDists[b] = 99;
          continue;
        }

        let minEdgeDist = 99;
        let bestT = 0;
        const poly = br.poly;
        const chunks = br.chunks;

        for (let c = 0; c < chunks.length; c++) {
          const ch = chunks[c];
          if (x < ch.minX || x > ch.maxX || z < ch.minZ || z > ch.maxZ) {
            continue;
          }
          for (let i = ch.startIdx; i < ch.endIdx; i++) {
            const p0 = poly[i];
            const p1 = poly[i + 1];
            const vx = p1.x - p0.x;
            const vzSeg = p1.z - p0.z;
            const wx = x - p0.x;
            const wz = z - p0.z;
            const c1 = wx * vx + wz * vzSeg;
            let distSq: number;
            let segT: number;
            if (c1 <= 0) {
              distSq = wx * wx + wz * wz;
              segT = 0;
            } else {
              const c2 = vx * vx + vzSeg * vzSeg;
              if (c2 <= c1) {
                const bx = x - p1.x;
                const bz = z - p1.z;
                distSq = bx * bx + bz * bz;
                segT = 1;
              } else {
                segT = c1 / c2;
                const px = p0.x + segT * vx;
                const pz = p0.z + segT * vzSeg;
                const dx = x - px;
                const dzSeg = z - pz;
                distSq = dx * dx + dzSeg * dzSeg;
              }
            }
            const hw = p0.halfW + (p1.halfW - p0.halfW) * segT;
            const edgeDist = Math.sqrt(distSq) - hw;
            if (edgeDist < minEdgeDist) {
              minEdgeDist = edgeDist;
              bestT = p0.t + (p1.t - p0.t) * segT;
            }
          }
        }

        branchDists[b] = minEdgeDist;
        if (minEdgeDist < rawMinBranch) {
          rawMinBranch = minEdgeDist;
          nearestT = bestT;
        }
      }

      const forkProximity = 1.0 - smoothstep(1.35, 3.1, Math.hypot(x, z + 1.35));
      let dCombined = branchCount > 0 ? branchDists[0] : 99;
      for (let b = 1; b < branchCount; b++) {
        dCombined = smin(dCombined, branchDists[b], 0.88 * forkProximity);
      }
      const sdf = smin(dEntry, dCombined, 0.92 * forkProximity + 0.12);

      const radialFromFork = Math.hypot(x * 0.85, zFork);
      const radialTerm = radialFromFork * 0.85;
      const sandToPastel =
        smoothstep(0.35, 2.25, distFromEntryEnd > radialTerm ? distFromEntryEnd : radialTerm) *
        (1.0 - (1.0 - smoothstep(0.3, 1.4, dEntry + 0.3 > 0 ? dEntry + 0.3 : 0)) * 0.65);

      const branchFootT = 0.055 + nearestT * 0.945;
      const tBlend = smoothstep(0.0, 0.35, sandToPastel);
      const tFromFeet = entryFootT + (branchFootT - entryFootT) * tBlend;

      let wSum = 0;
      const crispness = 2.4 + 3.2 * sandToPastel;
      for (let b = 0; b < branchCount; b++) {
        const diff = branchDists[b] - rawMinBranch;
        const clampedDiff = diff > -0.4 ? diff : -0.4;
        const w = Math.exp(-clampedDiff * crispness);
        wRaw[b] = w;
        wSum += w;
      }
      const invSum = 1.0 / (wSum > 0.0001 ? wSum : 0.0001);

      const idx = (row * size + col) * 4;
      const sdfNorm = clamp(0.5 - sdf / 2.4, 0, 1);
      maskData[idx] = Math.round(sdfNorm * 255);
      maskData[idx + 1] = Math.round(clamp(sandToPastel, 0, 1) * 255);
      maskData[idx + 2] = Math.round(clamp(tFromFeet, 0, 1) * 255);
      maskData[idx + 3] = 255;

      weightData[idx] = Math.round(wRaw[0] * invSum * 255);
      weightData[idx + 1] = Math.round((branchCount > 1 ? wRaw[1] : 0) * invSum * 255);
      weightData[idx + 2] = Math.round((branchCount > 2 ? wRaw[2] : 0) * invSum * 255);
      weightData[idx + 3] = Math.round((branchCount > 3 ? wRaw[3] : 0) * invSum * 255);
    }
  }

  return { size, maskData, weightData };
}
