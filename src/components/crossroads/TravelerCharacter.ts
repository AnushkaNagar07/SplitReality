import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

export type TravelerGender = 'female' | 'male';

export interface TravelerRig {
  gender: TravelerGender;
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  walkSpeedMetersPerSec: number;
  actions: {
    idle: THREE.AnimationAction;
    walk: THREE.AnimationAction | null;
    turnLeft: THREE.AnimationAction | null;
    turnRight: THREE.AnimationAction | null;
  };
  ensureMovementClips: () => Promise<void>;
  playIdle: (fadeSeconds?: number) => void;
  playTurn: (direction: 'left' | 'right', fadeSeconds?: number) => void;
  playWalk: (fadeSeconds?: number) => void;
  setWalkTimeScale: (scale: number) => void;
  update: (delta: number) => void;
  dispose: () => void;
}

interface GenderAssetSpec {
  targetHeightMeters: number;
  walkSpeedMetersPerSec: number;
  idleUrl: string;
  walkUrl: string;
  turnLeftUrl: string;
  turnRightUrl: string;
}

const ASSET_SPECS: Record<TravelerGender, GenderAssetSpec> = {
  female: {
    targetHeightMeters: 1.68,
    walkSpeedMetersPerSec: 1.28,
    idleUrl: '/assets/splitreality-assets/FEMALE/FEMALE-Breathing%20Idle.fbx',
    walkUrl: '/assets/splitreality-assets/FEMALE/Walking.fbx',
    turnLeftUrl: '/assets/splitreality-assets/FEMALE/Left%20Turn.fbx',
    turnRightUrl: '/assets/splitreality-assets/FEMALE/female-Right%20Turn%20(1).fbx',
  },
  male: {
    targetHeightMeters: 1.76,
    walkSpeedMetersPerSec: 1.47,
    idleUrl: '/assets/splitreality-assets/MALE/Male-Breathing%20Idle.fbx',
    walkUrl: '/assets/splitreality-assets/MALE/Walking.fbx',
    turnLeftUrl: '/assets/splitreality-assets/MALE/Left%20Turn.fbx',
    turnRightUrl: '/assets/splitreality-assets/MALE/Right%20Turn%20(1).fbx',
  },
};

interface CachedMixamoBundle {
  gender: TravelerGender;
  modelRoot: THREE.Group;
  walkSpeedMetersPerSec: number;
  clips: {
    idle: THREE.AnimationClip;
    walk: THREE.AnimationClip | null;
    turnLeft: THREE.AnimationClip | null;
    turnRight: THREE.AnimationClip | null;
  };
  loadMovementClips: () => Promise<void>;
}

const assetCache = new Map<TravelerGender, Promise<CachedMixamoBundle>>();

function loadFbx(loader: FBXLoader, url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (obj) => resolve(obj),
      undefined,
      (err) => reject(err instanceof Error ? err : new Error(`Failed to load FBX: ${url}`))
    );
  });
}

function extractMainClip(group: THREE.Group, fallbackName: string): THREE.AnimationClip {
  const valid = group.animations.find((clip) => clip.duration > 0.1 && clip.tracks.length > 0);
  if (!valid) {
    throw new Error(`No valid animation clip found in ${fallbackName}`);
  }
  const cloned = valid.clone();
  cloned.name = fallbackName;
  return cloned;
}

/**
 * Removes horizontal root translation from `mixamorigHips.position` (preserving
 * vertical stride bounce) and optionally strips yaw rotation from `mixamorigHips.quaternion`
 * so world path rotation is driven cleanly by the parent container without double rotation.
 */
function sanitizeMixamoClip(
  clip: THREE.AnimationClip,
  options: { stripRootYaw: boolean; anchorHipsX: number; anchorHipsZ: number }
): THREE.AnimationClip {
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const q = new THREE.Quaternion();
  const qYawInv = new THREE.Quaternion();

  const nextTracks = clip.tracks.map((track) => {
    if (track.name === 'mixamorigHips.position') {
      const cloned = track.clone();
      const vals = cloned.values as Float32Array;
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = options.anchorHipsX;
        vals[i + 2] = options.anchorHipsZ;
      }
      return cloned;
    }

    if (options.stripRootYaw && track.name === 'mixamorigHips.quaternion') {
      const cloned = track.clone();
      const vals = cloned.values as Float32Array;
      for (let i = 0; i < vals.length; i += 4) {
        q.set(vals[i], vals[i + 1], vals[i + 2], vals[i + 3]);
        euler.setFromQuaternion(q, 'YXZ');
        qYawInv.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -euler.y);
        q.premultiply(qYawInv);
        vals[i] = q.x;
        vals[i + 1] = q.y;
        vals[i + 2] = q.z;
        vals[i + 3] = q.w;
      }
      return cloned;
    }

    return track;
  });

  return new THREE.AnimationClip(clip.name, clip.duration, nextTracks);
}

function getHipsAnchorXZ(idleClip: THREE.AnimationClip): [number, number] {
  const posTrack = idleClip.tracks.find((t) => t.name === 'mixamorigHips.position');
  if (!posTrack || posTrack.values.length < 3) return [0, 0];
  return [posTrack.values[0], posTrack.values[2]];
}

function configureMaterialsAndShadows(modelRoot: THREE.Group): void {
  modelRoot.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;
    child.frustumCulled = false;

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (!mat) continue;
      if ('map' in mat && mat.map instanceof THREE.Texture) {
        if (mat.map.colorSpace === THREE.NoColorSpace) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
        }
        mat.map.anisotropy = 4;
        mat.map.needsUpdate = true;
      }

      // Crisp alpha cutout for layered hair and eyelash cards (prevents z-sorting dropouts)
      if ('alphaMap' in mat && mat.alphaMap) {
        mat.alphaTest = 0.42;
        mat.transparent = false;
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
      }
      mat.needsUpdate = true;
    }
  });
}

export interface TravelerLoadMetrics {
  fbxFetchParseMs: number;
  fbxSanitizeMeasureMs: number;
  cacheHit: boolean;
}

async function loadMixamoBundle(
  gender: TravelerGender,
  onMetrics?: (m: TravelerLoadMetrics) => void
): Promise<CachedMixamoBundle> {
  const spec = ASSET_SPECS[gender];
  const loader = new FBXLoader();

  const tFetch0 = performance.now();
  // Load ONLY the skin-bearing Breathing Idle FBX initially so the scene becomes interactive sooner;
  // Walk & Turn animation clips stream and parse asynchronously right afterward in background frames.
  const idleObj = await loadFbx(loader, spec.idleUrl);
  const fbxFetchParseMs = performance.now() - tFetch0;

  const tSan0 = performance.now();
  const idleClip = extractMainClip(idleObj, 'idle');
  const [anchorX, anchorZ] = getHipsAnchorXZ(idleClip);

  configureMaterialsAndShadows(idleObj);

  // Measure actual height in Idle frame 0 to normalize Female/Male scale cleanly
  const tempMixer = new THREE.AnimationMixer(idleObj);
  tempMixer.clipAction(idleClip).play();
  tempMixer.setTime(0);
  idleObj.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(idleObj);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const scale = rawSize.y > 0 ? spec.targetHeightMeters / rawSize.y : 0.01;

  tempMixer.stopAllAction();
  tempMixer.uncacheRoot(idleObj);

  idleObj.scale.setScalar(scale);
  // Mixamo characters face +Z by default; rotate 180° so local forward aligns with -Z crossroads
  idleObj.rotation.set(0, Math.PI, 0);
  idleObj.updateMatrixWorld(true);

  // Snap soles firmly flush onto ground surface (slight 6mm seat prevents shoe-arch daylight gap)
  const scaledBox = new THREE.Box3().setFromObject(idleObj);
  idleObj.position.set(0, -scaledBox.min.y - 0.006, 0);
  const fbxSanitizeMeasureMs = performance.now() - tSan0;
  onMetrics?.({ fbxFetchParseMs, fbxSanitizeMeasureMs, cacheHit: false });

  const bundle: CachedMixamoBundle = {
    gender,
    modelRoot: idleObj,
    walkSpeedMetersPerSec: spec.walkSpeedMetersPerSec,
    clips: {
      idle: idleClip,
      walk: null,
      turnLeft: null,
      turnRight: null,
    },
    loadMovementClips: () => Promise.resolve(),
  };

  let movementPromise: Promise<void> | null = null;
  const yieldFrame = () =>
    new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
      else setTimeout(resolve, 16);
    });

  bundle.loadMovementClips = () => {
    if (bundle.clips.walk && bundle.clips.turnLeft && bundle.clips.turnRight) {
      return Promise.resolve();
    }
    if (!movementPromise) {
      movementPromise = (async () => {
        const [walkObj, turnLeftObj, turnRightObj] = await Promise.all([
          loadFbx(loader, spec.walkUrl),
          loadFbx(loader, spec.turnLeftUrl),
          loadFbx(loader, spec.turnRightUrl),
        ]);
        bundle.clips.walk = sanitizeMixamoClip(extractMainClip(walkObj, 'walk'), {
          stripRootYaw: true,
          anchorHipsX: anchorX,
          anchorHipsZ: anchorZ,
        });
        await yieldFrame();
        bundle.clips.turnLeft = sanitizeMixamoClip(extractMainClip(turnLeftObj, 'turnLeft'), {
          stripRootYaw: true,
          anchorHipsX: anchorX,
          anchorHipsZ: anchorZ,
        });
        await yieldFrame();
        bundle.clips.turnRight = sanitizeMixamoClip(extractMainClip(turnRightObj, 'turnRight'), {
          stripRootYaw: true,
          anchorHipsX: anchorX,
          anchorHipsZ: anchorZ,
        });
      })().catch((err) => {
        movementPromise = null;
        throw err;
      });
    }
    return movementPromise;
  };

  // Start background warm-up shortly after idle mount so turns/walks are ready immediately on hover/click
  setTimeout(() => {
    bundle.loadMovementClips().catch(() => {});
  }, 120);

  return bundle;
}

function getOrLoadMixamoBundle(
  gender: TravelerGender,
  onMetrics?: (m: TravelerLoadMetrics) => void
): Promise<CachedMixamoBundle> {
  let promise = assetCache.get(gender);
  if (!promise) {
    promise = loadMixamoBundle(gender, onMetrics).catch((err) => {
      assetCache.delete(gender);
      throw err;
    });
    assetCache.set(gender, promise);
  } else {
    promise.then(() => {
      onMetrics?.({ fbxFetchParseMs: 0, fbxSanitizeMeasureMs: 0, cacheHit: true });
    });
  }
  return promise;
}

/**
 * Loads (or reuses cached) rigged Mixamo Male/Female character with Idle, Turn Left,
 * Turn Right, and Walk animations bound to its existing skeleton.
 */
export async function createTravelerRig(
  gender: TravelerGender,
  onMetrics?: (m: TravelerLoadMetrics) => void
): Promise<TravelerRig> {
  const bundle = await getOrLoadMixamoBundle(gender, onMetrics);

  // Detach from any previous scene group before mounting
  if (bundle.modelRoot.parent) {
    bundle.modelRoot.parent.remove(bundle.modelRoot);
  }

  const group = new THREE.Group();
  group.name = `traveler-${gender}`;
  group.add(bundle.modelRoot);

  const mixer = new THREE.AnimationMixer(bundle.modelRoot);
  const idle = mixer.clipAction(bundle.clips.idle);
  idle.setLoop(THREE.LoopRepeat, Infinity);

  const actions: TravelerRig['actions'] = {
    idle,
    walk: null,
    turnLeft: null,
    turnRight: null,
  };

  const bindMovementActions = () => {
    if (!actions.walk && bundle.clips.walk) {
      actions.walk = mixer.clipAction(bundle.clips.walk);
      actions.walk.setLoop(THREE.LoopRepeat, Infinity);
    }
    if (!actions.turnLeft && bundle.clips.turnLeft) {
      actions.turnLeft = mixer.clipAction(bundle.clips.turnLeft);
      actions.turnLeft.setLoop(THREE.LoopOnce, 1);
      actions.turnLeft.clampWhenFinished = true;
    }
    if (!actions.turnRight && bundle.clips.turnRight) {
      actions.turnRight = mixer.clipAction(bundle.clips.turnRight);
      actions.turnRight.setLoop(THREE.LoopOnce, 1);
      actions.turnRight.clampWhenFinished = true;
    }
  };
  bindMovementActions();

  let activeAction: THREE.AnimationAction = idle;
  idle.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play();

  const crossFadeTo = (next: THREE.AnimationAction | null, fadeSeconds: number) => {
    if (!next || activeAction === next) return;
    next.enabled = true;
    next.reset();
    next.setEffectiveWeight(1);
    next.play();
    activeAction.crossFadeTo(next, fadeSeconds, true);
    activeAction = next;
  };

  return {
    gender,
    group,
    mixer,
    walkSpeedMetersPerSec: bundle.walkSpeedMetersPerSec,
    actions,
    ensureMovementClips: async () => {
      await bundle.loadMovementClips();
      bindMovementActions();
    },
    playIdle: (fadeSeconds = 0.35) => {
      crossFadeTo(idle, fadeSeconds);
    },
    playTurn: (direction, fadeSeconds = 0.22) => {
      bindMovementActions();
      const action = direction === 'left' ? actions.turnLeft : actions.turnRight;
      if (action) {
        action.setEffectiveTimeScale(1.1);
        crossFadeTo(action, fadeSeconds);
      }
    },
    playWalk: (fadeSeconds = 0.28) => {
      bindMovementActions();
      crossFadeTo(actions.walk, fadeSeconds);
    },
    setWalkTimeScale: (scale: number) => {
      bindMovementActions();
      actions.walk?.setEffectiveTimeScale(scale);
    },
    update: (delta: number) => {
      mixer.update(delta);
    },
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(bundle.modelRoot);
      if (bundle.modelRoot.parent === group) {
        group.remove(bundle.modelRoot);
      }
    },
  };
}
