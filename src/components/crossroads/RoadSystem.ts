import * as THREE from 'three';
import type { RealityRecord } from '@shared/types';
import { getPathColorSpec } from './palette';
import {
  buildDivergingRoadCurves,
  getBranchHalfWidth,
  getTerrainHeight,
} from './terrainHeight';
import { loadCachedTexture } from './assetCache';
import { computeRoadFieldBuffers, type BranchPolySample } from './roadFieldKernel';
import RoadFieldWorker from './roadField.worker?worker';

export interface RoadEntry {
  reality: RealityRecord;
  index: number;
  curve: THREE.CatmullRomCurve3;
  colliderMesh: THREE.Mesh;
  anchorWorld: THREE.Vector3;
  roadHex: string;
}

export interface RoadFieldUniforms {
  uRoadMaskTex: { value: THREE.DataTexture };
  uBranchWeightTex: { value: THREE.DataTexture };
  uFieldBounds: { value: THREE.Vector4 }; // minX, minZ, spanX, spanZ
  uGravelDiff: { value: THREE.Texture };
  uGravelNor: { value: THREE.Texture };
  uGravelArm: { value: THREE.Texture };
  uSandColor: { value: THREE.Color };
  uPathColor0: { value: THREE.Color };
  uPathColor1: { value: THREE.Color };
  uPathColor2: { value: THREE.Color };
  uPathColor3: { value: THREE.Color };
  uHoverWeights: { value: THREE.Vector4 };
  uFlowHead: { value: THREE.Vector4 };
  uEnterDim: { value: number };
  uTime: { value: number };
}

export interface ActiveFlowState {
  index: number;
  curve: THREE.CatmullRomCurve3;
  intensity: number;
  flowHead: number;
  roadHex: string;
}

export interface RoadSystemHandle {
  curves: THREE.CatmullRomCurve3[];
  entries: RoadEntry[];
  interactiveMeshes: THREE.Object3D[];
  sharedUniforms: RoadFieldUniforms;
  queryFieldDist: (x: number, z: number) => number;
  getActiveFlow: () => ActiveFlowState | null;
  update: (
    delta: number,
    elapsed: number,
    hoveredId: string | null,
    selectedId: string | null,
    enteringId: string | null,
    reducedMotion: boolean
  ) => void;
  dispose: () => void;
}

const MIN_X = -20.0;
const MAX_X = 20.0;
const MIN_Z = -35.0;
const MAX_Z = 10.0;
const SPAN_X = MAX_X - MIN_X;
const SPAN_Z = MAX_Z - MIN_Z;

interface CachedRoadField {
  size: number;
  maskData: Uint8Array;
  weightData: Uint8Array;
}

const roadFieldCache = new Map<string, CachedRoadField>();
const inflightFieldWorkers = new Map<string, Promise<CachedRoadField>>();

function makeDataTexture(data: Uint8Array, size: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildBranchPolys(curves: THREE.CatmullRomCurve3[]): {
  cacheKey: string;
  branchPolys: BranchPolySample[][];
} {
  const branchPolys: BranchPolySample[][] = curves.slice(0, 4).map((curve) => {
    const pts: BranchPolySample[] = [];
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const p = curve.getPointAt(t);
      pts.push({ x: p.x, z: p.z, halfW: getBranchHalfWidth(t), t });
    }
    return pts;
  });

  const cacheKey = branchPolys
    .map((poly) => {
      const mid = poly[Math.floor(poly.length / 2)];
      const end = poly[poly.length - 1];
      return `${poly[0].x.toFixed(2)},${poly[0].z.toFixed(2)}:${mid.x.toFixed(2)},${mid.z.toFixed(2)}:${end.x.toFixed(2)},${end.z.toFixed(2)}`;
    })
    .join('|');

  return { cacheKey, branchPolys };
}

function computeHighResFieldAsync(
  cacheKey: string,
  branchPolys: BranchPolySample[][]
): Promise<CachedRoadField> {
  const cached = roadFieldCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = inflightFieldWorkers.get(cacheKey);
  if (existing) return existing;

  const job = new Promise<CachedRoadField>((resolve) => {
    if (typeof Worker === 'undefined') {
      const out = computeRoadFieldBuffers({
        size: 1024,
        minX: MIN_X,
        maxX: MAX_X,
        minZ: MIN_Z,
        maxZ: MAX_Z,
        branchPolys,
      });
      roadFieldCache.set(cacheKey, out);
      resolve(out);
      return;
    }

    const worker = new RoadFieldWorker();
    worker.onmessage = (
      ev: MessageEvent<{ size: number; maskBuffer: ArrayBuffer; weightBuffer: ArrayBuffer }>
    ) => {
      const out: CachedRoadField = {
        size: ev.data.size,
        maskData: new Uint8Array(ev.data.maskBuffer),
        weightData: new Uint8Array(ev.data.weightBuffer),
      };
      roadFieldCache.set(cacheKey, out);
      worker.terminate();
      resolve(out);
    };
    worker.onerror = () => {
      worker.terminate();
      const out = computeRoadFieldBuffers({
        size: 1024,
        minX: MIN_X,
        maxX: MAX_X,
        minZ: MIN_Z,
        maxZ: MAX_Z,
        branchPolys,
      });
      roadFieldCache.set(cacheKey, out);
      resolve(out);
    };
    worker.postMessage({
      size: 1024,
      minX: MIN_X,
      maxX: MAX_X,
      minZ: MIN_Z,
      maxZ: MAX_Z,
      branchPolys,
    });
  }).finally(() => {
    inflightFieldWorkers.delete(cacheKey);
  });

  inflightFieldWorkers.set(cacheKey, job);
  return job;
}

function buildBranchColliderGeometry(
  curve: THREE.CatmullRomCurve3,
  roadSamples: Array<{ x: number; y: number; z: number; halfW?: number }>
): THREE.BufferGeometry {
  const segments = 72;
  const positions: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const hw = getBranchHalfWidth(t) * 1.15;

    const pL = p.clone().addScaledVector(right, -hw);
    const pR = p.clone().addScaledVector(right, hw);
    const yL = getTerrainHeight(pL.x, pL.z, roadSamples) + 0.04;
    const yR = getTerrainHeight(pR.x, pR.z, roadSamples) + 0.04;
    positions.push(pL.x, yL, pL.z, pR.x, yR, pR.z);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = (i + 1) * 2;
    const c = b + 1;
    const d = a + 1;
    indices.push(a, d, b, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds the 1024px high-resolution unified road SDF field, fine gravel PBR textures,
 * invisible pick colliders, and per-branch flowing pastel illumination state machine.
 */
export function createRoadSystem(
  scene: THREE.Scene,
  realities: RealityRecord[],
  roadSamples: Array<{ x: number; y: number; z: number; halfW?: number }>,
  precomputedCurves?: THREE.CatmullRomCurve3[],
  maxAnisotropy = 8,
  onHighResFieldReady?: (info: { cached: boolean; ms: number }) => void
): RoadSystemHandle {
  const curves = precomputedCurves ?? buildDivergingRoadCurves(realities.length);
  const entries: RoadEntry[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];
  let systemDisposed = false;

  const loadGravelMap = (file: string, srgb: boolean) => {
    const tex = loadCachedTexture(`/assets/environment/gravel/${file}`, {
      srgb,
      repeat: true,
      anisotropy: Math.min(8, maxAnisotropy),
    });
    disposableTex.push(tex);
    return tex;
  };

  const gravelDiff = loadGravelMap('coral_gravel_diff_1k.jpg', true);
  const gravelNor = loadGravelMap('coral_gravel_nor_gl_1k.jpg', false);
  const gravelArm = loadGravelMap('coral_gravel_arm_1k.jpg', false);

  const { cacheKey, branchPolys } = buildBranchPolys(curves);
  const bounds = new THREE.Vector4(MIN_X, MIN_Z, SPAN_X, SPAN_Z);

  const cachedField = roadFieldCache.get(cacheKey);
  const initialField: CachedRoadField = cachedField
    ? cachedField
    : computeRoadFieldBuffers({
        size: 128,
        minX: MIN_X,
        maxX: MAX_X,
        minZ: MIN_Z,
        maxZ: MAX_Z,
        branchPolys,
      });

  let activeField = initialField;
  let maskTex = makeDataTexture(initialField.maskData, initialField.size);
  let weightTex = makeDataTexture(initialField.weightData, initialField.size);
  disposableTex.push(maskTex, weightTex);

  const sampleSignedDist = (x: number, z: number): number => {
    const u = (x - MIN_X) / SPAN_X;
    const v = (z - MIN_Z) / SPAN_Z;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return 99;
    const size = activeField.size;
    const col = Math.min(size - 1, Math.max(0, Math.floor(u * size)));
    const row = Math.min(size - 1, Math.max(0, Math.floor(v * size)));
    const rByte = activeField.maskData[(row * size + col) * 4];
    return (0.5 - rByte / 255) * 2.4;
  };

  const branchSurfaceAlbedos: Record<string, string> = {
    '#FADADD': '#EEA8B6',
    '#FDE4CF': '#F0B88C',
    '#F1F0EA': '#E6E3D7',
    '#BEE3DB': '#A1D7CB',
    '#D0DDFB': '#AFC0F7',
  };

  const colorHex = (idx: number) => {
    const pal = getPathColorSpec(Math.min(idx, Math.max(0, realities.length - 1)), realities.length);
    return branchSurfaceAlbedos[pal.roadHex] ?? pal.roadHex;
  };

  const sharedUniforms: RoadFieldUniforms = {
    uRoadMaskTex: { value: maskTex },
    uBranchWeightTex: { value: weightTex },
    uFieldBounds: { value: bounds },
    uGravelDiff: { value: gravelDiff },
    uGravelNor: { value: gravelNor },
    uGravelArm: { value: gravelArm },
    uSandColor: { value: new THREE.Color('#D5BA9F') },
    uPathColor0: { value: new THREE.Color(colorHex(0)) },
    uPathColor1: { value: new THREE.Color(colorHex(1)) },
    uPathColor2: { value: new THREE.Color(colorHex(2)) },
    uPathColor3: { value: new THREE.Color(colorHex(3)) },
    uHoverWeights: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFlowHead: { value: new THREE.Vector4(0, 0, 0, 0) },
    uEnterDim: { value: 0 },
    uTime: { value: 0 },
  };

  if (cachedField) {
    onHighResFieldReady?.({ cached: true, ms: 0 });
  } else {
    const tWorker0 = performance.now();
    computeHighResFieldAsync(cacheKey, branchPolys).then((highResField) => {
      if (systemDisposed) return;
      const oldMask = maskTex;
      const oldWeight = weightTex;
      maskTex = makeDataTexture(highResField.maskData, highResField.size);
      weightTex = makeDataTexture(highResField.weightData, highResField.size);
      disposableTex.push(maskTex, weightTex);
      activeField = highResField;
      sharedUniforms.uRoadMaskTex.value = maskTex;
      sharedUniforms.uBranchWeightTex.value = weightTex;
      oldMask.dispose();
      oldWeight.dispose();
      onHighResFieldReady?.({ cached: false, ms: performance.now() - tWorker0 });
    });
  }

  const colliderMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  disposableMats.push(colliderMat);

  realities.forEach((reality, idx) => {
    const curve = curves[idx];
    const pal = getPathColorSpec(idx, realities.length);
    const colliderGeo = buildBranchColliderGeometry(curve, roadSamples);
    const colliderMesh = new THREE.Mesh(colliderGeo, colliderMat);
    colliderMesh.userData = { realityId: reality.id, roadIndex: idx };
    scene.add(colliderMesh);
    interactiveMeshes.push(colliderMesh);
    disposableGeos.push(colliderGeo);

    const anchorT = idx === 0 || idx === realities.length - 1 ? 0.50 : 0.54;
    const anchorPt = curve.getPointAt(anchorT);
    const anchorTerrainY = getTerrainHeight(anchorPt.x, anchorPt.z, roadSamples);
    const anchorWorld = new THREE.Vector3(anchorPt.x, anchorTerrainY + 0.04, anchorPt.z);

    entries.push({
      reality,
      index: idx,
      curve,
      colliderMesh,
      anchorWorld,
      roadHex: pal.roadHex,
    });
  });

  // Independent per-branch state for smooth overlapping crossfades on rapid hover switching
  const branchIntensity = [0, 0, 0, 0];
  const branchFlowHead = [0, 0, 0, 0];
  let currentActiveIdx = -1;

  return {
    curves,
    entries,
    interactiveMeshes,
    sharedUniforms,
    queryFieldDist: sampleSignedDist,
    getActiveFlow: () => {
      if (currentActiveIdx < 0 || currentActiveIdx >= entries.length) return null;
      const entry = entries[currentActiveIdx];
      return {
        index: currentActiveIdx,
        curve: entry.curve,
        intensity: branchIntensity[currentActiveIdx],
        flowHead: branchFlowHead[currentActiveIdx],
        roadHex: entry.roadHex,
      };
    },
    update: (delta, elapsed, hoveredId, selectedId, enteringId, reducedMotion) => {
      const targetId = enteringId || hoveredId || selectedId;
      let nextActiveIdx = -1;
      for (let i = 0; i < entries.length && i < 4; i++) {
        if (entries[i].reality.id === targetId) {
          nextActiveIdx = i;
          break;
        }
      }
      currentActiveIdx = nextActiveIdx;

      for (let i = 0; i < 4; i++) {
        const isTarget = i === nextActiveIdx;
        if (isTarget) {
          // Fresh activation starts travelling cleanly from the traveler's feet (t = 0)
          if (branchIntensity[i] < 0.08) {
            branchFlowHead[i] = 0.0;
          }
          const targetInt = 1.0;
          branchIntensity[i] += (targetInt - branchIntensity[i]) * Math.min(1, delta * 7.5);
          if (reducedMotion) {
            branchFlowHead[i] = 1.18;
          } else {
            // Smooth 1.75s wave from traveler feet to horizon; accelerates cleanly on confirmation
            const durationSec = enteringId ? 0.68 : 1.75;
            branchFlowHead[i] = Math.min(1.18, branchFlowHead[i] + delta / durationSec);
          }
        } else {
          // Smooth fade-out when hovering ends or switching to another road
          branchIntensity[i] += (0 - branchIntensity[i]) * Math.min(1, delta * 4.2);
          if (branchIntensity[i] < 0.005) {
            branchIntensity[i] = 0;
            branchFlowHead[i] = 0;
          }
        }
      }

      sharedUniforms.uHoverWeights.value.set(
        branchIntensity[0],
        branchIntensity[1],
        branchIntensity[2],
        branchIntensity[3]
      );
      sharedUniforms.uFlowHead.value.set(
        branchFlowHead[0],
        branchFlowHead[1],
        branchFlowHead[2],
        branchFlowHead[3]
      );
      const enterTarget = enteringId ? 1.0 : 0.0;
      sharedUniforms.uEnterDim.value +=
        (enterTarget - sharedUniforms.uEnterDim.value) * (reducedMotion ? 1.0 : Math.min(1, delta * 3.8));
      if (!reducedMotion) {
        sharedUniforms.uTime.value = elapsed;
      }
    },
    dispose: () => {
      systemDisposed = true;
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTex.forEach((t) => t.dispose());
    },
  };
}
