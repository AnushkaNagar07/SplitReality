import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ArrowRight, Bookmark, BookmarkCheck } from 'lucide-react';
import type { RealityRecord } from '@shared/types';
import { getPathColorSpec } from './palette';
import { createCrossroadsTextures } from './textures';
import { detectCrossroadsQuality } from './assetCache';
import { createTravelerRig, type TravelerGender, type TravelerRig } from './TravelerCharacter';
import { buildDivergingRoadCurves, buildRoadSamplePoints, getTerrainHeight } from './terrainHeight';
import { createRoadSystem } from './RoadSystem';
import { createTerrainSystem } from './TerrainSystem';
import { createSkySystem } from './SkySystem';
import { CrossroadsPerfSession } from './perfProfiler';
import { AtmosphereBackdrop } from '@/components/AtmosphereBackdrop';

interface CrossroadsSceneProps {
  realities: RealityRecord[];
  gender: TravelerGender;
  hoveredId: string | null;
  selectedId: string | null;
  enteringRealityId: string | null;
  savingId: string | null;
  resetCameraToken: number;
  skipTransitionToken?: number;
  transitionAwaitingData?: boolean;
  hideLabels?: boolean;
  onHoverChange: (realityId: string | null) => void;
  onSelectReality: (reality: RealityRecord | null) => void;
  onEnterReality: (reality: RealityRecord) => void;
  onToggleSave: (reality: RealityRecord) => void;
  onWalkComplete?: (reality: RealityRecord) => void;
}

interface LabelBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
}

/**
 * Resolves pairwise screen-space overlaps and prevents floating reality labels
 * from covering the centered traveler silhouette or clipping viewport margins.
 */
function resolveLabelCollisions(
  boxes: LabelBox[],
  canvasW: number,
  canvasH: number,
  charRect: { left: number; right: number; top: number; bottom: number } | null
): void {
  const topBound = canvasW < 640 ? 168 : 84;
  const bottomBound = canvasH - 30;
  const gapX = 12;
  const gapY = 10;

  const clampBox = (b: LabelBox) => {
    const hw = b.w * 0.5 + 10;
    const hh = b.h * 0.5 + 6;
    b.x = Math.max(hw, Math.min(canvasW - hw, b.x));
    b.y = Math.max(topBound + hh, Math.min(bottomBound - hh, b.y));
  };

  for (const b of boxes) {
    if (b.visible) clampBox(b);
  }

  for (let pass = 0; pass < 6; pass++) {
    // 1. Keep labels clear of the traveler character silhouette
    if (charRect) {
      const charCenterX = (charRect.left + charRect.right) * 0.5;
      for (const b of boxes) {
        if (!b.visible) continue;
        const hw = b.w * 0.5;
        const hh = b.h * 0.5;
        const overlapX = Math.min(b.x + hw, charRect.right) - Math.max(b.x - hw, charRect.left);
        const overlapY = Math.min(b.y + hh, charRect.bottom) - Math.max(b.y - hh, charRect.top);
        if (overlapX > 0 && overlapY > 0) {
          if (b.y <= charRect.top + 36) {
            b.y = charRect.top - hh - 8;
          } else if (b.x < charCenterX) {
            b.x = charRect.left - hw - 10;
          } else {
            b.x = charRect.right + hw + 10;
          }
          clampBox(b);
        }
      }
    }

    // 2. Pairwise label separation (keeps left-to-right road order legible)
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      if (!a.visible) continue;
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (!b.visible) continue;

        const reqX = (a.w + b.w) * 0.5 + gapX;
        const reqY = (a.h + b.h) * 0.5 + gapY;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const overlapX = reqX - Math.abs(dx);
        const overlapY = reqY - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY * 1.4) {
            const signX = dx >= 0 ? 1 : -1;
            const shift = overlapX * 0.52;
            a.x -= signX * shift;
            b.x += signX * shift;
          } else {
            const signY = dy >= 0 ? 1 : -1;
            const shift = overlapY * 0.55;
            a.y -= signY * shift;
            b.y += signY * shift;
          }
          clampBox(a);
          clampBox(b);
        }
      }
    }
  }
}

export function CrossroadsScene({
  realities,
  gender,
  hoveredId,
  selectedId,
  enteringRealityId,
  savingId,
  resetCameraToken,
  skipTransitionToken = 0,
  transitionAwaitingData = false,
  hideLabels = false,
  onHoverChange,
  onSelectReality,
  onEnterReality,
  onToggleSave,
  onWalkComplete,
}: CrossroadsSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const stemLineRefs = useRef<Record<string, SVGLineElement | null>>({});
  const markerDotRefs = useRef<Record<string, SVGCircleElement | null>>({});
  const labelSmoothPosRef = useRef<Record<string, { x: number; y: number }>>({});
  const veilRef = useRef<HTMLDivElement>(null);
  const titleOverlayRef = useRef<HTMLDivElement>(null);

  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [scenePainted, setScenePainted] = useState(false);
  const [roadFieldReady, setRoadFieldReady] = useState(false);
  const [rigLoading, setRigLoading] = useState(true);
  const [rigError, setRigError] = useState<string | null>(null);
  const [rigRetryToken, setRigRetryToken] = useState(0);

  const sceneVisualReadyRef = useRef(false);

  const hoveredIdRef = useRef(hoveredId);
  hoveredIdRef.current = hoveredId;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const enteringIdRef = useRef(enteringRealityId);
  enteringIdRef.current = enteringRealityId;
  const skipTokenRef = useRef(skipTransitionToken);
  skipTokenRef.current = skipTransitionToken;
  const genderRef = useRef(gender);
  genderRef.current = gender;
  const hideLabelsRef = useRef(hideLabels);
  hideLabelsRef.current = hideLabels;

  const callbacksRef = useRef({ onHoverChange, onSelectReality, onEnterReality, onWalkComplete });
  callbacksRef.current = { onHoverChange, onSelectReality, onEnterReality, onWalkComplete };

  const resetCameraFlagRef = useRef(false);
  useEffect(() => {
    if (resetCameraToken > 0) {
      resetCameraFlagRef.current = true;
    }
  }, [resetCameraToken]);

  const perfSessionRef = useRef<CrossroadsPerfSession | null>(null);
  if (!perfSessionRef.current) {
    perfSessionRef.current = new CrossroadsPerfSession('crossroads-mount');
  }
  useEffect(() => {
    return () => {
      perfSessionRef.current?.disconnect();
    };
  }, []);

  const rigContainerRef = useRef<{
    scene: THREE.Scene;
    rig: TravelerRig | null;
    disposed: boolean;
    loadSeq: number;
    shadowDirty: boolean;
  } | null>(null);

  const orderedRealities = useMemo(
    () => [...realities].sort((a, b) => a.reality_number - b.reality_number),
    [realities]
  );
  const orderedRealitiesRef = useRef(orderedRealities);
  orderedRealitiesRef.current = orderedRealities;

  // Rebuild WebGL scene ONLY when path layout/colors change, never on Save/bookmark metadata toggles
  const pathSceneKey = useMemo(
    () => orderedRealities.map((r) => `${r.id}:${r.reality_number}:${r.accent_theme}`).join('|'),
    [orderedRealities]
  );

  // Swap cached Mixamo Male/Female character cleanly when gender toggles or user retries
  useEffect(() => {
    const holder = rigContainerRef.current;
    if (!holder || holder.disposed) return;

    const seq = ++holder.loadSeq;
    setRigLoading(true);
    setRigError(null);

    createTravelerRig(gender)
      .then((nextRig) => {
        if (holder.disposed || holder.loadSeq !== seq) {
          nextRig.dispose();
          return;
        }
        const prevRig = holder.rig;
        const prevRotY = prevRig ? prevRig.group.rotation.y : 0;
        const prevPos = prevRig ? prevRig.group.position.clone() : new THREE.Vector3(0, 0, 0);
        if (prevRig) {
          holder.scene.remove(prevRig.group);
          prevRig.dispose();
        }
        nextRig.group.position.copy(prevPos);
        nextRig.group.rotation.y = prevRotY;
        holder.scene.add(nextRig.group);
        holder.rig = nextRig;
        holder.shadowDirty = true;
        setRigLoading(false);
      })
      .catch((err) => {
        if (holder.disposed || holder.loadSeq !== seq) return;
        setRigError(err instanceof Error ? err.message : 'Unable to load 3D traveler character.');
        setRigLoading(false);
      });
  }, [gender, rigRetryToken]);

  // Ensure non-WebGL fallback still completes transitions cleanly
  useEffect(() => {
    if (!webglUnavailable || !enteringRealityId) return;
    const match = orderedRealities.find((r) => r.id === enteringRealityId);
    if (!match) return;
    const timer = window.setTimeout(() => {
      callbacksRef.current.onWalkComplete?.(match);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [webglUnavailable, enteringRealityId, orderedRealities]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isReducedMotion = reducedMotionQuery.matches;
    const handleMotionChange = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener('change', handleMotionChange);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const isMobile = width < 768;
    const sceneRealities = orderedRealitiesRef.current;

    const perfSession = perfSessionRef.current!;
    perfSession.recordMount();
    const tMountStart = performance.now();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
      return;
    }

    const quality = detectCrossroadsQuality(renderer, width);
    const isLowPower = quality.isLowPower;
    const pixelRatio = quality.pixelRatio;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.info.autoReset = false;
    container.appendChild(renderer.domElement);
    perfSession.addPhase('rendererInit', performance.now() - tMountStart);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 175);
    // Slightly elevated rear camera looking down gently over the 4 curved paths & centered traveler (~36% height)
    const defaultCamPos = new THREE.Vector3(0, isMobile ? 2.86 : 2.66, isMobile ? 6.25 : 5.45);
    const defaultTarget = new THREE.Vector3(0, isMobile ? 1.38 : 1.32, -5.2);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.rotateSpeed = 0.62;
    controls.zoomSpeed = 0.72;
    controls.target.copy(defaultTarget);
    controls.minDistance = 8.4;
    controls.maxDistance = 13.6;
    controls.minAzimuthAngle = -THREE.MathUtils.degToRad(25);
    controls.maxAzimuthAngle = THREE.MathUtils.degToRad(25);
    controls.minPolarAngle = Math.PI * 0.25;
    controls.maxPolarAngle = Math.PI * 0.472;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    const onControlStart = () => {
      resetCameraFlagRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // Restrained bloom + ACES output on discrete GPUs; direct ACES rendering on integrated/low-power GPUs
    let composer: EffectComposer | null = null;
    if (quality.enableBloom) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.10, 0.45, 0.90);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    const maxAnisotropy = quality.maxAnisotropy;
    const tTex0 = performance.now();
    const textures = createCrossroadsTextures();
    perfSession.addPhase('proceduralTextures', performance.now() - tTex0);

    const tCurves0 = performance.now();
    const roadCurves = buildDivergingRoadCurves(sceneRealities.length);
    const roadSamples = buildRoadSamplePoints(roadCurves);
    perfSession.addPhase('roadCurvesAndSamples', performance.now() - tCurves0);

    const holder = {
      scene,
      rig: null as TravelerRig | null,
      disposed: false,
      loadSeq: 1,
      shadowDirty: true,
    };
    rigContainerRef.current = holder;

    setScenePainted(false);
    sceneVisualReadyRef.current = false;
    setRoadFieldReady(false);
    let fieldWorkerReady = false;
    const tRoadSys0 = performance.now();
    const roadSystem = createRoadSystem(
      scene,
      sceneRealities,
      roadSamples,
      roadCurves,
      maxAnisotropy,
      (info) => {
        if (!holder.disposed) {
          fieldWorkerReady = true;
          setRoadFieldReady(true);
          perfSession.addPhase(info.cached ? 'roadFieldCacheHit' : 'roadFieldWorkerAsync', info.ms);
        }
      }
    );
    perfSession.addPhase('roadSystemInitSync', performance.now() - tRoadSys0);

    const tTerrain0 = performance.now();
    const terrainSystem = createTerrainSystem(
      scene,
      roadSamples,
      isLowPower,
      roadSystem,
      maxAnisotropy,
      quality.terrainSegs
    );
    perfSession.addPhase('terrainGeoAndMat', performance.now() - tTerrain0);

    const tSky0 = performance.now();
    const skySystem = createSkySystem(
      scene,
      renderer,
      isLowPower,
      (pmremMs) => {
        perfSession.addPhase('hdriPmrem', pmremMs);
        perfSession.markMilestone('hdriReady');
      },
      quality.shadowRes
    );
    perfSession.addPhase('skyAndLighting', performance.now() - tSky0);

    // Very sparse, tiny floating golden dust motes illuminated by morning sunlight
    const pollenCount = quality.pollenCount;
    const pollenPos = new Float32Array(pollenCount * 3);
    const pollenSeeds = new Float32Array(pollenCount);
    for (let i = 0; i < pollenCount; i++) {
      pollenPos[i * 3] = (Math.random() - 0.5) * 22;
      pollenPos[i * 3 + 1] = 0.35 + Math.random() * 3.4;
      pollenPos[i * 3 + 2] = 4.5 - Math.random() * 26;
      pollenSeeds[i] = Math.random() * Math.PI * 2;
    }
    const pollenGeo = new THREE.BufferGeometry();
    pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3));
    const pollenMat = new THREE.PointsMaterial({
      size: 0.055,
      map: textures.softMote,
      color: '#FFE9B5',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pollen = new THREE.Points(pollenGeo, pollenMat);
    pollen.renderOrder = 3;
    scene.add(pollen);

    // Pre-allocated warm particles that gently flow along an illuminated hovered/selected path
    const routeMoteCount = quality.routeMoteCount;
    const routeMotePos = new Float32Array(routeMoteCount * 3);
    const routeMotePhase = new Float32Array(routeMoteCount);
    for (let i = 0; i < routeMoteCount; i++) {
      routeMotePhase[i] = i / routeMoteCount;
    }
    const routeMoteGeo = new THREE.BufferGeometry();
    routeMoteGeo.setAttribute('position', new THREE.BufferAttribute(routeMotePos, 3));
    const routeMoteMat = new THREE.PointsMaterial({
      size: 0.075,
      map: textures.softMote,
      color: '#FFF0CB',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const routeMotes = new THREE.Points(routeMoteGeo, routeMoteMat);
    routeMotes.renderOrder = 4;
    scene.add(routeMotes);
    const routeColorTmp = new THREE.Color();
    const warmGoldTmp = new THREE.Color('#FFE9B8');

    // Initialize Mixamo Male/Female Traveler
    setRigLoading(true);
    setRigError(null);

    const tRigStart = performance.now();
    createTravelerRig(genderRef.current, (m) => {
      perfSession.addPhase('fbxFetchAndParse', m.fbxFetchParseMs);
      perfSession.addPhase('fbxSanitizeAndMeasure', m.fbxSanitizeMeasureMs);
      perfSession.addPhase('fbxCacheHitFlag', m.cacheHit ? 1 : 0);
    })
      .then((initialRig) => {
        if (holder.disposed || holder.loadSeq !== 1) {
          initialRig.dispose();
          return;
        }
        initialRig.group.position.set(0, getTerrainHeight(0, 0, roadSamples), 0);
        initialRig.group.rotation.y = 0;
        scene.add(initialRig.group);
        holder.rig = initialRig;
        holder.shadowDirty = true;
        perfSession.addPhase('rigTotalReady', performance.now() - tRigStart);
        perfSession.markMilestone('travelerInteractive');
        setRigLoading(false);
        const snap = perfSession.snapshot({
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          programs: renderer.info.programs?.length ?? 0,
          isLowPower,
          pixelRatio,
        });
        container.dataset.stagePerf = JSON.stringify(snap);
      })
      .catch((err) => {
        if (holder.disposed || holder.loadSeq !== 1) return;
        setRigError(err instanceof Error ? err.message : 'Unable to load 3D traveler character.');
        setRigLoading(false);
      });

    // Raycasting & Restrained Mouse Parallax
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2(-9, -9);
    const parallax = { x: 0, y: 0, targetX: 0, targetY: 0 };
    let pointerDownPos: { x: number; y: number } | null = null;

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      parallax.targetX = pointerNDC.x * 0.16;
      parallax.targetY = pointerNDC.y * 0.07;
    };

    const pickRoad = (): string | null => {
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(roadSystem.interactiveMeshes, false);
      if (hits.length === 0) return null;
      const id = hits[0].object.userData?.realityId;
      return typeof id === 'string' ? id : null;
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
      if (enteringIdRef.current) return;
      const hitId = pickRoad();
      renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      if (hitId !== hoveredIdRef.current) {
        callbacksRef.current.onHoverChange(hitId);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      updatePointer(e.clientX, e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownPos || enteringIdRef.current) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (dist > 7) return;

      updatePointer(e.clientX, e.clientY);
      const hitId = pickRoad();
      if (hitId) {
        const match = roadSystem.entries.find((entry) => entry.reality.id === hitId);
        if (match) callbacksRef.current.onSelectReality(match.reality);
      } else {
        callbacksRef.current.onSelectReality(null);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer?.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Animation & Rendering Loop
    const clock = new THREE.Clock();
    const projected = new THREE.Vector3();
    const charTopProj = new THREE.Vector3();
    const charBaseProj = new THREE.Vector3();
    const baseFogColor = new THREE.Color('#DDE5EE');
    const warmFogGoalColor = new THREE.Color('#F6EFE4');
    const transitionState = {
      activeId: null as string | null,
      phase: 'idle' as 'idle' | 'turn' | 'walk' | 'hold',
      walkCurve: null as THREE.CatmullRomCurve3 | null,
      walkTargetMeters: 5.5,
      startYaw: 0,
      targetYaw: 0,
      turnElapsed: 0,
      turnDuration: 0.48,
      turnStartedWalkBlend: false,
      walkElapsed: 0,
      walkedMeters: 0,
      holdElapsed: 0,
      holdDuration: 0.62,
      skipped: false,
      skipElapsed: 0,
      lastSeenSkipToken: skipTokenRef.current,
      noRigElapsed: 0,
      clipWarmRequested: false,
      completed: false,
    };
    const tempForward = new THREE.Vector3();
    const tempRight = new THREE.Vector3();
    const tempCamGoal = new THREE.Vector3();
    const tempLookGoal = new THREE.Vector3();
    const upAxis = new THREE.Vector3(0, 1, 0);
    let rafId = 0;
    let perfFrames = 0;
    let shadowFrameTick = 0;
    let perfLastTime = performance.now();

      let renderedFirstFrame = false;
      const animate = () => {
      rafId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const activeRig = rigContainerRef.current?.rig;
      const enteringId = enteringIdRef.current;

      const enteringEntry = enteringId
        ? roadSystem.entries.find((e) => e.reality.id === enteringId) ?? null
        : null;

      if (enteringEntry && transitionState.activeId !== enteringId) {
        const clipsReady = Boolean(activeRig?.actions.walk);
        if (activeRig && !clipsReady && !transitionState.clipWarmRequested) {
          transitionState.clipWarmRequested = true;
          activeRig.ensureMovementClips().catch(() => {});
        }
        if (!activeRig || (!clipsReady && !isReducedMotion)) {
          transitionState.noRigElapsed += delta;
          const skipNow = skipTokenRef.current !== transitionState.lastSeenSkipToken;
          if (skipNow || transitionState.noRigElapsed > 2.2 || isReducedMotion) {
            transitionState.activeId = enteringId;
            transitionState.completed = false;
            transitionState.skipped = true;
            transitionState.skipElapsed = skipNow || isReducedMotion ? 0.28 : 0;
            transitionState.lastSeenSkipToken = skipTokenRef.current;
            controls.enabled = false;
          }
        } else {
          transitionState.activeId = enteringId;
          transitionState.phase = 'turn';
          transitionState.noRigElapsed = 0;
          transitionState.clipWarmRequested = false;
          transitionState.skipped = false;
          transitionState.skipElapsed = 0;
          transitionState.lastSeenSkipToken = skipTokenRef.current;

          // Anchor walk curve at the traveler's exact idle origin so turn -> walk never snaps forward.
          const originPos = new THREE.Vector3(0, getTerrainHeight(0, 0, roadSamples), 0);
          const rawCurvePts = enteringEntry.curve.getSpacedPoints(18);
          const midBridge = new THREE.Vector3(
            rawCurvePts[0].x * 0.5,
            getTerrainHeight(rawCurvePts[0].x * 0.5, rawCurvePts[0].z * 0.5, roadSamples),
            rawCurvePts[0].z * 0.5
          );
          const walkCurve = new THREE.CatmullRomCurve3(
            [originPos, midBridge, ...rawCurvePts],
            false,
            'centripetal',
            0.45
          );
          transitionState.walkCurve = walkCurve;
          transitionState.walkTargetMeters = THREE.MathUtils.clamp(
            activeRig.walkSpeedMetersPerSec * 4.25,
            5.2,
            6.5
          );

          transitionState.startYaw = activeRig.group.rotation.y;
          const startTan = walkCurve.getTangentAt(0.03);
          transitionState.targetYaw = Math.atan2(-startTan.x, -startTan.z);
          const rawDelta = Math.atan2(
            Math.sin(transitionState.targetYaw - transitionState.startYaw),
            Math.cos(transitionState.targetYaw - transitionState.startYaw)
          );
          transitionState.turnDuration =
            Math.abs(rawDelta) > 0.08
              ? THREE.MathUtils.clamp(0.38 + Math.abs(rawDelta) * 0.26, 0.42, 0.64)
              : 0.06;
          transitionState.turnElapsed = 0;
          transitionState.turnStartedWalkBlend = false;
          transitionState.walkElapsed = 0;
          transitionState.walkedMeters = 0;
          transitionState.holdElapsed = 0;
          transitionState.completed = false;
          controls.enabled = false;
          resetCameraFlagRef.current = false;

          if (!isReducedMotion && Math.abs(rawDelta) > 0.08) {
            activeRig.playTurn(rawDelta > 0 ? 'left' : 'right', 0.22);
          }
        }
      } else if (!enteringId && transitionState.activeId !== null) {
        transitionState.activeId = null;
        transitionState.phase = 'idle';
        transitionState.walkCurve = null;
        transitionState.turnElapsed = 0;
        transitionState.walkElapsed = 0;
        transitionState.walkedMeters = 0;
        transitionState.holdElapsed = 0;
        transitionState.skipped = false;
        transitionState.skipElapsed = 0;
        transitionState.noRigElapsed = 0;
        transitionState.completed = false;
        controls.enabled = true;
        if (activeRig) {
          activeRig.group.position.set(0, getTerrainHeight(0, 0, roadSamples), 0);
          activeRig.group.rotation.y = 0;
          activeRig.playIdle(0.3);
        }
        camera.position.copy(defaultCamPos);
        controls.target.copy(defaultTarget);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(baseFogColor);
          scene.fog.density = 0.0022;
        }
        if (veilRef.current) {
          veilRef.current.style.opacity = '0';
        }
        if (titleOverlayRef.current) {
          titleOverlayRef.current.style.opacity = '0';
        }
      }

      let transitionProgress = 0;

      if (enteringEntry && transitionState.activeId === enteringId) {
        if (skipTokenRef.current !== transitionState.lastSeenSkipToken) {
          transitionState.lastSeenSkipToken = skipTokenRef.current;
          transitionState.skipped = true;
        }

        if (transitionState.skipped || isReducedMotion || !activeRig || !transitionState.walkCurve) {
          const skipDuration = isReducedMotion ? 0.34 : 0.36;
          transitionState.skipElapsed += delta;
          const p = Math.min(1, transitionState.skipElapsed / skipDuration);
          transitionProgress = Math.max(transitionProgress, 0.72 + p * 0.28);
          if (veilRef.current) {
            veilRef.current.style.backgroundColor = '#FAF7F2';
            veilRef.current.style.opacity = String(p);
          }
          if (titleOverlayRef.current) {
            titleOverlayRef.current.style.opacity = String(THREE.MathUtils.smoothstep(p, 0.15, 0.72));
          }
          if (p >= 1 && !transitionState.completed) {
            transitionState.completed = true;
            callbacksRef.current.onWalkComplete?.(enteringEntry.reality);
          }
          activeRig?.update(isReducedMotion ? 0 : delta * 0.5);
        } else {
          const walkCurve = transitionState.walkCurve;
          const walkTargetMeters = transitionState.walkTargetMeters;
          const totalCurveLen = Math.max(1, walkCurve.getLength());

          if (transitionState.phase === 'turn') {
            transitionState.turnElapsed += delta;
            const tRaw = Math.min(1, transitionState.turnElapsed / transitionState.turnDuration);
            const tEase = tRaw < 0.5 ? 2 * tRaw * tRaw : 1 - Math.pow(-2 * tRaw + 2, 2) / 2;
            const deltaYaw = Math.atan2(
              Math.sin(transitionState.targetYaw - transitionState.startYaw),
              Math.cos(transitionState.targetYaw - transitionState.startYaw)
            );
            activeRig.group.rotation.y = transitionState.startYaw + deltaYaw * tEase;

            const startTan = walkCurve.getTangentAt(0.03).normalize();
            tempForward.copy(startTan);
            tempRight.crossVectors(tempForward, upAxis).normalize();
            const originY = getTerrainHeight(0, 0, roadSamples);
            tempCamGoal
              .set(0, originY, 0)
              .addScaledVector(tempForward, -5.6)
              .addScaledVector(tempRight, 0.26);
            tempCamGoal.y = Math.max(
              originY + 2.15,
              getTerrainHeight(tempCamGoal.x, tempCamGoal.z, roadSamples) + 0.72
            );
            camera.position.lerp(tempCamGoal, 1 - Math.exp(-2.2 * delta));

            const lookPt = walkCurve.getPointAt(0.11);
            tempLookGoal.set(lookPt.x, lookPt.y + 1.32, lookPt.z);
            controls.target.lerp(tempLookGoal, 1 - Math.exp(-3.0 * delta));

            if (!transitionState.turnStartedWalkBlend && tRaw >= 0.72) {
              transitionState.turnStartedWalkBlend = true;
              activeRig.setWalkTimeScale(0.74);
              activeRig.playWalk(0.26);
            }

            if (tRaw >= 1) {
              transitionState.phase = 'walk';
              if (!transitionState.turnStartedWalkBlend) {
                activeRig.setWalkTimeScale(0.74);
                activeRig.playWalk(0.26);
              }
            }
          } else {
            transitionState.walkElapsed += delta;
            const accelScale = THREE.MathUtils.clamp(0.74 + transitionState.walkElapsed * 0.95, 0.74, 1.0);
            activeRig.setWalkTimeScale(accelScale);

            const stepSpeed = activeRig.walkSpeedMetersPerSec * accelScale;
            transitionState.walkedMeters = Math.min(
              walkTargetMeters,
              transitionState.walkedMeters + stepSpeed * delta
            );

            const walkFraction = transitionState.walkedMeters / walkTargetMeters;
            if (transitionState.phase === 'hold') {
              transitionState.holdElapsed += delta;
            } else if (walkFraction >= 1) {
              transitionState.phase = 'hold';
            }

            const curveU = Math.min(0.95, transitionState.walkedMeters / totalCurveLen);
            const posOnPath = walkCurve.getPointAt(curveU);
            const tanOnPath = walkCurve.getTangentAt(curveU).normalize();
            const roadSurfaceY = getTerrainHeight(posOnPath.x, posOnPath.z, roadSamples);

            activeRig.group.position.set(posOnPath.x, roadSurfaceY, posOnPath.z);
            const desiredYaw = Math.atan2(-tanOnPath.x, -tanOnPath.z);
            const yawDiff = Math.atan2(
              Math.sin(desiredYaw - activeRig.group.rotation.y),
              Math.cos(desiredYaw - activeRig.group.rotation.y)
            );
            activeRig.group.rotation.y += yawDiff * (1 - Math.exp(-8.5 * delta));

            const smoothFollow = THREE.MathUtils.smoothstep(walkFraction, 0, 1);
            const trailDist = THREE.MathUtils.lerp(5.6, 3.15, smoothFollow);
            const shoulderOffset = THREE.MathUtils.lerp(0.26, 0.42, smoothFollow);
            const camHeightOffset = THREE.MathUtils.lerp(2.15, 1.65, smoothFollow);

            tempForward.copy(tanOnPath);
            tempRight.crossVectors(tempForward, upAxis).normalize();
            tempCamGoal
              .copy(posOnPath)
              .addScaledVector(tempForward, -trailDist)
              .addScaledVector(tempRight, shoulderOffset);
            const camFloorY = getTerrainHeight(tempCamGoal.x, tempCamGoal.z, roadSamples) + 0.72;
            tempCamGoal.y = Math.max(roadSurfaceY + camHeightOffset, camFloorY);

            camera.position.lerp(tempCamGoal, 1 - Math.exp(-3.4 * delta));

            const lookPt = walkCurve.getPointAt(Math.min(1, curveU + 0.14));
            tempLookGoal.set(lookPt.x, lookPt.y + 1.32, lookPt.z);
            controls.target.lerp(tempLookGoal, 1 - Math.exp(-4.6 * delta));

            const warmBlend = THREE.MathUtils.smoothstep(walkFraction, 0.15, 0.92);
            if (scene.fog instanceof THREE.FogExp2) {
              scene.fog.color.copy(baseFogColor).lerp(warmFogGoalColor, warmBlend);
              scene.fog.density = THREE.MathUtils.lerp(0.0022, 0.056, warmBlend);
            }

            const veilAlpha = THREE.MathUtils.smoothstep(walkFraction, 0.52, 0.84);
            if (veilRef.current) {
              veilRef.current.style.backgroundColor = '#FAF7F2';
              veilRef.current.style.opacity = String(veilAlpha);
            }

            const holdFrac = Math.min(1, transitionState.holdElapsed / transitionState.holdDuration);
            const titleAlpha = THREE.MathUtils.smoothstep(walkFraction, 0.80, 0.98);
            if (titleOverlayRef.current) {
              titleOverlayRef.current.style.opacity = String(titleAlpha);
            }

            transitionProgress = Math.min(1, walkFraction * 0.88 + holdFrac * 0.12);

            if (transitionState.phase === 'hold' && holdFrac >= 1 && !transitionState.completed) {
              transitionState.completed = true;
              callbacksRef.current.onWalkComplete?.(enteringEntry.reality);
            }
          }
          activeRig.update(delta);
        }
      } else if (activeRig) {
        activeRig.update(isReducedMotion ? 0 : delta);
      }

      // Update Reset Camera lerp smoothly when requested (bypass OrbitControls damping fight)
      if (resetCameraFlagRef.current && controls.enabled) {
        const lerpAlpha = Math.min(1, delta * 8.5);
        camera.position.lerp(defaultCamPos, lerpAlpha);
        controls.target.lerp(defaultTarget, lerpAlpha);
        const prevDamping = controls.enableDamping;
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = prevDamping;
        if (
          camera.position.distanceTo(defaultCamPos) < 0.03 &&
          controls.target.distanceTo(defaultTarget) < 0.03
        ) {
          camera.position.copy(defaultCamPos);
          controls.target.copy(defaultTarget);
          controls.update();
          resetCameraFlagRef.current = false;
        }
      } else if (controls.enabled) {
        controls.update();
        // Prevent camera from ever clipping below rolling terrain hills
        const minCamY = getTerrainHeight(camera.position.x, camera.position.z, roadSamples) + 0.72;
        if (camera.position.y < minCamY) {
          camera.position.y = minCamY;
        }
      } else {
        camera.lookAt(controls.target);
      }

      // Environmental animations & restrained parallax
      if (!isReducedMotion) {
        parallax.x += (parallax.targetX - parallax.x) * 0.04;
        parallax.y += (parallax.targetY - parallax.y) * 0.04;

        const pAttr = pollenGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pollenCount; i++) {
          let y = pAttr.getY(i) + delta * 0.045;
          if (y > 3.8) y = 0.35;
          pAttr.setY(i, y);
          pAttr.setX(i, pAttr.getX(i) + Math.sin(elapsed * 0.4 + pollenSeeds[i]) * delta * 0.025);
        }
        pAttr.needsUpdate = true;
      }

      const travPos = activeRig?.group.position;
      skySystem.update(
        delta,
        elapsed,
        isReducedMotion,
        travPos?.x ?? 0,
        travPos?.y ?? 0,
        travPos?.z ?? 0,
        camera.position.x,
        camera.position.z,
        controls.target.x,
        controls.target.z
      );
      terrainSystem.update(elapsed, isReducedMotion);
      roadSystem.update(delta, elapsed, hoveredIdRef.current, selectedIdRef.current, enteringId, isReducedMotion);

      // Update sparse warm particles flowing along the active illuminated reality path
      const activeFlow = roadSystem.getActiveFlow();
      if (activeFlow && activeFlow.intensity > 0.02) {
        const rAttr = routeMoteGeo.getAttribute('position') as THREE.BufferAttribute;
        const maxU = Math.max(0.08, Math.min(0.88, activeFlow.flowHead));
        routeColorTmp.set(activeFlow.roadHex).lerp(warmGoldTmp, 0.45);
        routeMoteMat.color.copy(routeColorTmp);
        routeMoteMat.opacity = activeFlow.intensity * (isReducedMotion ? 0.25 : 0.48);

        for (let i = 0; i < routeMoteCount; i++) {
          const drift = isReducedMotion
            ? routeMotePhase[i]
            : (routeMotePhase[i] + elapsed * 0.14) % 1.0;
          const u = THREE.MathUtils.lerp(0.03, maxU, drift);
          const pt = activeFlow.curve.getPointAt(u);
          const groundY = getTerrainHeight(pt.x, pt.z, roadSamples);
          const swayX = Math.sin(elapsed * 1.1 + i * 1.7) * 0.18;
          const floatY = groundY + 0.14 + Math.sin(elapsed * 1.4 + i * 2.1) * 0.06 + (i % 3) * 0.05;
          rAttr.setXYZ(i, pt.x + swayX, floatY, pt.z);
        }
        rAttr.needsUpdate = true;
        routeMotes.visible = true;
      } else {
        routeMoteMat.opacity = 0;
        routeMotes.visible = false;
      }

      shadowFrameTick++;
      if (Boolean(enteringId) || !renderedFirstFrame || holder.shadowDirty || shadowFrameTick % 2 === 0) {
        renderer.shadowMap.needsUpdate = true;
        holder.shadowDirty = false;
      }

      renderer.info.reset();
      const tRenderStart = renderedFirstFrame ? 0 : performance.now();
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
      if (!renderedFirstFrame) {
        renderedFirstFrame = true;
        perfSession.addPhase('firstFrameAndShaderCompile', performance.now() - tRenderStart);
        perfSession.markMilestone('firstFramePainted');
        const snap = perfSession.snapshot({
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          programs: renderer.info.programs?.length ?? 0,
          isLowPower,
          pixelRatio,
        });
        container.dataset.stagePerf = JSON.stringify(snap);
      }

      if (!sceneVisualReadyRef.current && renderedFirstFrame && fieldWorkerReady) {
        sceneVisualReadyRef.current = true;
        setScenePainted(true);
      }

      perfFrames++;
      const nowMs = performance.now();
      if (nowMs - perfLastTime >= 600) {
        const dt = nowMs - perfLastTime;
        const fps = Math.round((perfFrames * 1000) / dt);
        container.dataset.perf = JSON.stringify({
          fps,
          frameMs: Number((dt / Math.max(1, perfFrames)).toFixed(2)),
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          isLowPower,
        });
        perfFrames = 0;
        perfLastTime = nowMs;
      }

      // Project road anchor dots & collision-resolve floating reality labels above each path
      const canvasW = renderer.domElement.clientWidth;
      const canvasH = renderer.domElement.clientHeight;
      const activeLabelId = hoveredIdRef.current || selectedIdRef.current;
      const hideAllDuringEntry =
        Boolean(enteringId) && (transitionState.phase !== 'turn' || transitionProgress > 0.06);
      const labelsSuppressed = hideLabelsRef.current || hideAllDuringEntry || !sceneVisualReadyRef.current;

      let charRect: { left: number; right: number; top: number; bottom: number } | null = null;
      if (activeRig) {
        charTopProj.set(activeRig.group.position.x, activeRig.group.position.y + 1.72, activeRig.group.position.z).project(camera);
        charBaseProj.set(activeRig.group.position.x, activeRig.group.position.y, activeRig.group.position.z).project(camera);
        if (charTopProj.z < 1 && charBaseProj.z < 1) {
          const cx = (charTopProj.x * 0.5 + 0.5) * canvasW;
          const topY = (-charTopProj.y * 0.5 + 0.5) * canvasH;
          const botY = (-charBaseProj.y * 0.5 + 0.5) * canvasH;
          const halfSpan = Math.max(76, Math.min(116, Math.abs(botY - topY) * 0.36));
          charRect = {
            left: cx - halfSpan,
            right: cx + halfSpan,
            top: topY - 26,
            bottom: botY + 14,
          };
        }
      }

      const anchorMap: Record<string, { x: number; y: number; visible: boolean }> = {};
      const boxes: LabelBox[] = roadSystem.entries.map((entry, idx) => {
        const el = labelRefs.current[entry.reality.id];
        projected.copy(entry.anchorWorld).project(camera);
        const entryVisibleDuringTurn = !enteringId || entry.reality.id === enteringId;
        const visible =
          !labelsSuppressed &&
          entryVisibleDuringTurn &&
          projected.z <= 1 &&
          projected.z >= -1 &&
          Boolean(el);
        const dotX = (projected.x * 0.5 + 0.5) * canvasW;
        const dotY = (-projected.y * 0.5 + 0.5) * canvasH;
        anchorMap[entry.reality.id] = { x: dotX, y: dotY, visible };

        const isExpanded = entry.reality.id === activeLabelId;
        const measuredW = el?.offsetWidth || (isExpanded ? 260 : 182);
        const measuredH = el?.offsetHeight || (isExpanded ? 165 : 54);
        // Elevate floating label cleanly above its road marker dot via a thin vertical stem
        const stemLift = isExpanded ? 120 : idx === 1 || idx === 2 ? 78 : 70;
        return {
          id: entry.reality.id,
          x: dotX,
          y: dotY - stemLift,
          w: measuredW,
          h: measuredH,
          visible,
        };
      });

      resolveLabelCollisions(boxes, canvasW, canvasH, charRect);

      for (const box of boxes) {
        const el = labelRefs.current[box.id];
        const stem = stemLineRefs.current[box.id];
        const dot = markerDotRefs.current[box.id];
        const anchor = anchorMap[box.id];
        if (!el) continue;

        if (!box.visible || !anchor?.visible) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          if (stem) stem.style.opacity = '0';
          if (dot) dot.style.opacity = '0';
          continue;
        }
        const prev = labelSmoothPosRef.current[box.id];
        const sx = prev ? THREE.MathUtils.lerp(prev.x, box.x, 0.28) : box.x;
        const sy = prev ? THREE.MathUtils.lerp(prev.y, box.y, 0.28) : box.y;
        labelSmoothPosRef.current[box.id] = { x: sx, y: sy };

        const isFocused = activeLabelId === box.id;
        const shouldDim = Boolean(activeLabelId) && !isFocused;
        const targetOpacity = shouldDim ? '0.36' : '1';
        el.style.opacity = targetOpacity;
        el.style.pointerEvents = enteringId ? 'none' : 'auto';
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;

        if (stem) {
          const lineTopY = Math.min(anchor.y - 6, sy + box.h * 0.5);
          stem.setAttribute('x1', sx.toFixed(1));
          stem.setAttribute('y1', lineTopY.toFixed(1));
          stem.setAttribute('x2', anchor.x.toFixed(1));
          stem.setAttribute('y2', anchor.y.toFixed(1));
          stem.style.opacity = shouldDim ? '0.28' : '0.92';
        }
        if (dot) {
          dot.setAttribute('cx', anchor.x.toFixed(1));
          dot.setAttribute('cy', anchor.y.toFixed(1));
          dot.style.opacity = shouldDim ? '0.45' : '1';
        }
      }
    };

    perfSession.addPhase('useEffectSyncTotal', performance.now() - tMountStart);
    perfSession.markMilestone('useEffectInitEnd');

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      holder.disposed = true;
      holder.rig?.dispose();
      rigContainerRef.current = null;
      skySystem.dispose();
      terrainSystem.dispose();
      roadSystem.dispose();
      pollenGeo.dispose();
      pollenMat.dispose();
      routeMoteGeo.dispose();
      routeMoteMat.dispose();
      textures.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [pathSceneKey]);

  if (webglUnavailable) {
    return (
      <div className="rounded-3xl pastel-glass-strong p-8 text-center space-y-3 m-6">
        <p className="text-sm text-[var(--plum-700)]">
          3D acceleration is unavailable in this browser. Open Explore Paths above to enter any reality.
        </p>
      </div>
    );
  }

  const activeLabelId = hoveredId || selectedId;

  return (
    <div className="relative w-full h-full select-none overflow-hidden">
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label="Interactive 3D dreamscape crossroads. Drag to orbit, scroll or pinch to zoom, or hover and tap a floating reality label."
      />

      {/* Lightweight Atmospheric Backdrop Preventing Blank Flash Until 3D Frame & Paths Are Ready */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-500 ease-out ${
          scenePainted && roadFieldReady ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <AtmosphereBackdrop variant="crossroads-loading" className="w-full h-full" />
      </div>

      {/* Minimalist Tethered Floating Reality Labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-30">
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {orderedRealities.map((reality, idx) => {
            const colorSpec = getPathColorSpec(idx, orderedRealities.length);
            return (
              <g key={`tether-${reality.id}`}>
                <line
                  ref={(node) => {
                    stemLineRefs.current[reality.id] = node;
                  }}
                  x1={0}
                  y1={0}
                  x2={0}
                  y2={0}
                  stroke="rgba(255, 255, 255, 0.88)"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  style={{ opacity: 0, filter: 'drop-shadow(0 1px 2px rgba(36, 20, 39, 0.22))' }}
                />
                <circle
                  ref={(node) => {
                    markerDotRefs.current[reality.id] = node;
                  }}
                  cx={0}
                  cy={0}
                  r={4.8}
                  fill={colorSpec.roadHex}
                  stroke="rgba(255, 255, 255, 0.94)"
                  strokeWidth={1.6}
                  style={{ opacity: 0, filter: 'drop-shadow(0 1px 4px rgba(36, 20, 39, 0.28))' }}
                />
              </g>
            );
          })}
        </svg>

        {orderedRealities.map((reality, idx) => {
          const isExpanded = activeLabelId === reality.id;
          const colorSpec = getPathColorSpec(idx, orderedRealities.length);

          return (
            <div
              key={reality.id}
              ref={(node) => {
                labelRefs.current[reality.id] = node;
                if (node && !sceneVisualReadyRef.current) {
                  node.style.opacity = '0';
                  node.style.pointerEvents = 'none';
                }
              }}
              onMouseEnter={() => {
                if (!enteringRealityId && !hideLabels) onHoverChange(reality.id);
              }}
              onMouseLeave={() => {
                if (!enteringRealityId && !hideLabels) onHoverChange(null);
              }}
              style={{
                backgroundColor: isExpanded ? 'rgba(250, 247, 242, 0.96)' : 'rgba(250, 247, 242, 0.84)',
                borderColor: isExpanded ? 'var(--plum-900)' : colorSpec.badgeBorder,
              }}
              className={`absolute top-0 left-0 rounded-2xl border backdrop-blur-md transition-[opacity,background-color,border-color,box-shadow] duration-300 ${
                isExpanded
                  ? 'w-[252px] sm:w-[280px] p-3.5 shadow-[0_20px_44px_-16px_rgba(36,20,39,0.28)] z-40'
                  : 'min-w-[146px] max-w-[198px] px-3.5 py-2 shadow-[0_8px_22px_-10px_rgba(36,20,39,0.16)] z-10'
              }`}
            >
              <button
                type="button"
                onFocus={() => onHoverChange(reality.id)}
                onClick={() => onSelectReality(selectedId === reality.id ? null : reality)}
                className={`w-full cursor-pointer focus:outline-none ${isExpanded ? 'text-left' : 'text-center'}`}
              >
                <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--mauve-600)]">
                  Path {String(reality.reality_number).padStart(2, '0')}
                </span>
                <span className="mt-0.5 block font-display text-sm sm:text-base font-semibold text-[var(--plum-950)] leading-snug line-clamp-2">
                  {reality.title}
                </span>
              </button>

              {isExpanded && (
                <div className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
                  <p className="text-xs text-[var(--plum-800)] leading-relaxed line-clamp-3">
                    {reality.description}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={savingId === reality.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSave(reality);
                      }}
                      aria-label={reality.is_saved ? 'Remove saved reality' : 'Save reality'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/85 hover:bg-white border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--plum-800)] cursor-pointer min-h-[32px]"
                    >
                      {reality.is_saved ? (
                        <>
                          <BookmarkCheck className="w-3 h-3" aria-hidden="true" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <Bookmark className="w-3 h-3" aria-hidden="true" />
                          <span>Save</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(enteringRealityId)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEnterReality(reality);
                      }}
                      className="btn-plum !min-h-[34px] !py-1 !px-3.5 text-xs"
                    >
                      <span>{reality.active_conversation_id ? 'Continue' : 'Walk Path'}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Progressive Non-Blocking Loading Status / Retry Pill */}
      {(rigLoading || !roadFieldReady) && !rigError && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-28 xl:top-20 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-white/88 backdrop-blur-md border border-[var(--border-subtle)] text-xs font-medium text-[var(--plum-800)] shadow-sm"
        >
          <span className="inline-block w-3 h-3 rounded-full border-2 border-[var(--mauve-300)] border-t-[var(--plum-900)] animate-spin" />
          <span>
            {!roadFieldReady
              ? 'Refining crossroads paths…'
              : `Preparing ${gender} traveler…`}
          </span>
          <span className="text-[10px] font-semibold text-[var(--mauve-600)]">
            {!roadFieldReady ? '55%' : '85%'}
          </span>
        </div>
      )}
      {rigError && (
        <div
          role="alert"
          className="absolute top-20 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-[#fde2e4] border border-[#d68c9a] text-xs text-[#5c1e2e] shadow-sm"
        >
          <span>{rigError}</span>
          <button
            type="button"
            onClick={() => setRigRetryToken((n) => n + 1)}
            className="px-2.5 py-1 rounded-full bg-white/90 hover:bg-white text-[11px] font-semibold text-[#5c1e2e] cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Warm Ivory Atmospheric Dissolve Veil & Reality Title Reveal */}
      <div
        ref={veilRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-30 opacity-0"
        style={{ backgroundColor: '#FAF7F2' }}
      />
      {(() => {
        const enteringIdx = orderedRealities.findIndex((r) => r.id === enteringRealityId);
        const enteringReality = enteringIdx >= 0 ? orderedRealities[enteringIdx] : null;
        const enteringAccent =
          enteringIdx >= 0 ? getPathColorSpec(enteringIdx, orderedRealities.length) : null;
        return (
          <div
            ref={titleOverlayRef}
            aria-live="polite"
            className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center px-6 text-center opacity-0"
          >
            {enteringReality && (
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/70 border border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--mauve-600)]">
                  {enteringAccent && (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: enteringAccent.roadHex }}
                    />
                  )}
                  <span>Path {String(enteringReality.reality_number).padStart(2, '0')}</span>
                </div>
                <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-semibold text-[var(--plum-950)] leading-tight">
                  {enteringReality.title}
                </h2>
                {transitionAwaitingData && (
                  <p className="text-xs sm:text-sm text-[var(--plum-700)] animate-pulse">
                    Entering this reality…
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
