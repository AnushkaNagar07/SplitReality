import * as THREE from 'three';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes gently undulating, minimalist countryside hills matching the sculpted
 * rolling terrain composition:
 * - Soft rounded dome between inner paths 02 and 03
 * - Smooth secondary mounds between 01/02, 03/04, and outer flanks
 * - Undulating horizon swells descending softly toward the panoramic valley
 */
export function getBaseRollingHeight(x: number, z: number): number {
  // Primary central dome ahead of the traveler between Peach (02) and Mint (03)
  const cDx = x / 2.9;
  const cDz = (z + 10.6) / 4.6;
  const centralDome = 1.32 * Math.exp(-(cDx * cDx + cDz * cDz));

  // Left inner mound nestled between Pink (01) and Peach (02)
  const lDx = (x + 5.7) / 2.75;
  const lDz = (z + 9.4) / 4.2;
  const leftMound = 0.96 * Math.exp(-(lDx * lDx + lDz * lDz));

  // Right inner mound nestled between Mint (03) and Periwinkle (04)
  const rDx = (x - 5.7) / 2.75;
  const rDz = (z + 9.2) / 4.2;
  const rightMound = 1.02 * Math.exp(-(rDx * rDx + rDz * rDz));

  // Broad, gentle distant rolling hills blending smoothly into the panoramic horizon without steep cliffs
  const farLeftSwell = 0.88 * Math.exp(-(Math.pow((x + 9.2) / 6.8, 2) + Math.pow((z + 20.5) / 7.8, 2)));
  const farCenterSwell = 0.78 * Math.exp(-(Math.pow((x + 0.2) / 6.4, 2) + Math.pow((z + 22.0) / 7.8, 2)));
  const farRightSwell = 0.92 * Math.exp(-(Math.pow((x - 9.8) / 6.8, 2) + Math.pow((z + 20.2) / 7.8, 2)));

  // Soft foreground grassy shoulders gently sloping down toward the sandy trail
  const fgBank = smoothstep(1.3, 5.2, Math.abs(x)) * smoothstep(-3.8, 7.5, z) * 0.34;

  // Low-frequency organic ground undulation across outer meadow flanks
  const outerEnvelope = smoothstep(7.0, 26.0, Math.hypot(x, z + 3.0));
  const gentleWave =
    (Math.sin(x * 0.085 + 0.4) * Math.cos(z * 0.075 - 0.15) * 0.44 +
      Math.sin(x * 0.13 - z * 0.11) * 0.18 +
      smoothstep(14.5, 42.0, Math.abs(x)) * 1.45) *
    outerEnvelope;

  // Keep the arrival pad right beneath and immediately behind the traveler level & stable
  const originFlatten = smoothstep(1.4, 3.6, Math.hypot(x, z + 0.2));

  return (
    (centralDome +
      leftMound +
      rightMound +
      farLeftSwell +
      farCenterSwell +
      farRightSwell +
      fgBank +
      gentleWave) *
    originFlatten
  );
}

/**
 * Generates four gentle, elegant S-curved splines radiating smoothly from the sandy
 * foreground trail and gliding naturally over the undulating hills toward the horizon.
 */
export function buildDivergingRoadCurves(count: number): THREE.CatmullRomCurve3[] {
  const safeCount = Math.max(1, count);
  const curves: THREE.CatmullRomCurve3[] = [];

  const fourPresets: Array<Array<[number, number]>> = [
    // Path 01 — Far Left (Pink #FADADD): graceful S-curve sweeping left over rolling flank
    [
      [-0.24, -1.05],
      [-1.65, -2.65],
      [-4.65, -5.0],
      [-8.35, -8.4],
      [-9.3, -12.6],
      [-7.85, -17.2],
      [-9.5, -22.6],
      [-11.4, -30.5],
    ],
    // Path 02 — Inner Left (Peach #FDE4CF): gentle S-curve winding around left central hill
    [
      [-0.12, -1.25],
      [-0.88, -3.2],
      [-2.15, -5.9],
      [-3.55, -9.4],
      [-4.3, -13.2],
      [-3.05, -17.6],
      [-4.05, -23.0],
      [-4.8, -30.5],
    ],
    // Path 03 — Inner Right (Mint #BEE3DB): gentle S-curve winding around right central hill
    [
      [0.12, -1.25],
      [0.88, -3.2],
      [2.1, -5.9],
      [3.35, -9.2],
      [3.95, -12.8],
      [2.55, -17.4],
      [3.65, -22.8],
      [4.5, -30.5],
    ],
    // Path 04 — Far Right (Periwinkle #D0DDFB): graceful S-curve sweeping right over meadow ridge
    [
      [0.24, -1.05],
      [1.7, -2.65],
      [4.75, -5.0],
      [8.45, -8.4],
      [9.45, -12.6],
      [8.0, -17.2],
      [9.8, -22.6],
      [11.8, -30.5],
    ],
  ];

  const makeFromWaypoints = (waypoints: Array<[number, number]>) => {
    const pts = waypoints.map(([x, z]) => {
      // Smoothly follow gentle hill contours without cutting steep trenches across the horizon ridge
      const y = getBaseRollingHeight(x, z) * 0.76;
      return new THREE.Vector3(x, y, z);
    });
    return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  };

  if (safeCount === 4) {
    for (const wp of fourPresets) {
      curves.push(makeFromWaypoints(wp));
    }
    return curves;
  }

  const totalSpread = safeCount <= 2 ? Math.PI * 0.32 : safeCount === 3 ? Math.PI * 0.44 : Math.PI * 0.58;
  for (let i = 0; i < safeCount; i++) {
    const frac = safeCount === 1 ? 0 : i / (safeCount - 1) - 0.5;
    const angle = frac * totalSpread;
    const dirX = Math.sin(angle);
    const dirZ = -Math.cos(angle);
    const curveSweep = Math.sin(frac * Math.PI) * 1.8;

    const wps: Array<[number, number]> = [
      [frac * 0.5, -1.1],
      [dirX * 3.0 + curveSweep * 0.35, dirZ * 3.0],
      [dirX * 7.6 + curveSweep, dirZ * 7.6],
      [dirX * 13.5 + curveSweep * 0.4, dirZ * 13.5],
      [dirX * 20.5 - curveSweep * 0.2, dirZ * 20.5],
      [dirX * 29.0, dirZ * 29.0],
    ];
    curves.push(makeFromWaypoints(wps));
  }
  return curves;
}

export function getBranchHalfWidth(t: number): number {
  return THREE.MathUtils.lerp(0.66, 0.33, Math.pow(t, 0.72));
}

export function getEntryHalfWidth(z: number): number {
  const t = THREE.MathUtils.clamp((7.8 - z) / 9.4, 0, 1);
  const baseW = THREE.MathUtils.lerp(0.96, 0.80, t);
  const forkFlare = smoothstep(-0.2, -1.7, z) * 0.24;
  return baseW + forkFlare;
}

/**
 * Samples the sandy arrival trail, unified fork apron, and all curved paths
 * so terrain conforms continuously to every path elevation without clipping.
 */
export function buildRoadSamplePoints(
  curves: THREE.CatmullRomCurve3[]
): Array<{ x: number; y: number; z: number; halfW: number }> {
  const samples: Array<{ x: number; y: number; z: number; halfW: number }> = [];

  for (let i = 0; i <= 34; i++) {
    const z = THREE.MathUtils.lerp(7.8, -1.75, i / 34);
    const halfW = getEntryHalfWidth(z);
    samples.push({ x: 0, y: 0, z, halfW });
  }

  samples.push({ x: 0, y: 0, z: -1.65, halfW: 1.45 });

  for (const curve of curves) {
    for (let i = 0; i <= 130; i++) {
      const t = i / 130;
      const p = curve.getPointAt(t);
      const halfW = getBranchHalfWidth(t);
      samples.push({ x: p.x, y: p.y, z: p.z, halfW });
    }
  }
  return samples;
}

interface RoadSpatialIndex {
  minZ: number;
  bucketSize: number;
  bucketCount: number;
  buckets: Array<Array<{ x: number; y: number; z: number; halfW?: number }>>;
}

const spatialIndexCache = new WeakMap<
  Array<{ x: number; y: number; z: number; halfW?: number }>,
  RoadSpatialIndex
>();

function getSpatialIndex(
  roadSamples: Array<{ x: number; y: number; z: number; halfW?: number }>
): RoadSpatialIndex {
  const existing = spatialIndexCache.get(roadSamples);
  if (existing) return existing;

  const minZ = -32;
  const maxZ = 10;
  const bucketSize = 1.25;
  const bucketCount = Math.ceil((maxZ - minZ) / bucketSize);
  const buckets: Array<Array<{ x: number; y: number; z: number; halfW?: number }>> = Array.from(
    { length: bucketCount },
    () => []
  );

  for (let i = 0; i < roadSamples.length; i++) {
    const s = roadSamples[i];
    const bIdx = Math.max(0, Math.min(bucketCount - 1, Math.floor((s.z - minZ) / bucketSize)));
    buckets[bIdx].push(s);
  }

  const index: RoadSpatialIndex = { minZ, bucketSize, bucketCount, buckets };
  spatialIndexCache.set(roadSamples, index);
  return index;
}

export function queryNearestRoad(
  x: number,
  z: number,
  roadSamples: Array<{ x: number; y: number; z: number; halfW?: number }>
): { dist: number; roadY: number; halfW: number } {
  let minSq = Infinity;
  let nearestY = 0;
  let nearestHalfW = 0.65;

  const idx = getSpatialIndex(roadSamples);
  const centerBucket = Math.max(
    0,
    Math.min(idx.bucketCount - 1, Math.floor((z - idx.minZ) / idx.bucketSize))
  );
  const searchRadius = 3; // covers +-3.75m in Z immediately before widening if empty
  const startB = Math.max(0, centerBucket - searchRadius);
  const endB = Math.min(idx.bucketCount - 1, centerBucket + searchRadius);

  for (let b = startB; b <= endB; b++) {
    const list = idx.buckets[b];
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minSq) {
        minSq = dSq;
        nearestY = s.y;
        nearestHalfW = s.halfW ?? 0.65;
      }
    }
  }

  if (minSq === Infinity || minSq > 11) {
    for (let i = 0; i < roadSamples.length; i++) {
      const s = roadSamples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minSq) {
        minSq = dSq;
        nearestY = s.y;
        nearestHalfW = s.halfW ?? 0.65;
      }
    }
  }

  return { dist: Math.sqrt(minSq), roadY: nearestY, halfW: nearestHalfW };
}

export function getTerrainHeight(
  x: number,
  z: number,
  roadSamples?: Array<{ x: number; y: number; z: number; halfW?: number }>
): number {
  const baseH = getBaseRollingHeight(x, z);
  if (!roadSamples || roadSamples.length === 0) return baseH;

  const { dist, roadY, halfW } = queryNearestRoad(x, z, roadSamples);
  const roadBlend = smoothstep(halfW * 0.94, halfW * 2.55, dist);
  return THREE.MathUtils.lerp(roadY, baseH, roadBlend);
}
