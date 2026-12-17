import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface DimensionalCanvasProps {
  scrollProgressRef: React.MutableRefObject<number>;
}

/**
 * Apply vertical + radial glass-edge depth gradient to a chamber BufferGeometry.
 */
function applyGlassChamberColors(
  geometry: THREE.BufferGeometry,
  halfHeight: number,
  lightHex: string,
  deepHex: string,
  rimHex: string,
  brightAtTop: boolean
) {
  const pos = geometry.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const cLight = new THREE.Color(lightHex);
  const cDeep = new THREE.Color(deepHex);
  const cRim = new THREE.Color(rimHex);
  const cTemp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const yNorm = THREE.MathUtils.clamp((y + halfHeight) / (halfHeight * 2), 0, 1);
    const verticalT = brightAtTop ? yNorm : 1 - yNorm;
    const radialNorm = THREE.MathUtils.clamp(Math.hypot(x, z) / 0.95, 0, 1);

    cTemp.copy(cDeep).lerp(cLight, verticalT * 0.85);
    cTemp.lerp(cRim, radialNorm * 0.16);
    colors[i * 3] = cTemp.r;
    colors[i * 3 + 1] = cTemp.g;
    colors[i * 3 + 2] = cTemp.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function createSoftSandTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(244, 222, 178, 1)');
  grad.addColorStop(0.45, 'rgba(212, 173, 114, 0.92)');
  grad.addColorStop(1, 'rgba(212, 173, 114, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Scroll-driven Three.js dimensional coloured glass hourglass sculpture:
 * - Upper Dusty Rose (#D89DA9) & Lower Muted Lavender (#A6A4D6) faceted chambers with Deep Plum (#50394F) edges
 * - Champagne Gold (#D4AD72) sand stream & resting cones synchronized with scroll/rotation
 * - Muted Bronze (#AC8E78) incomplete orbital rings
 * - Four muted crossroads reality fragments: Dusty rose (#D89DA9), Soft peach (#E6B18C),
 *   Muted sage (#91B8AA), and Periwinkle (#A6AED8):
 *    - 0.00 - 0.25 (Hero): gently orbit an intact hourglass prism
 *    - 0.25 - 0.50 (The Fracture): chambers split & fragments diverge along pathways
 *    - 0.50 - 0.80 (Experience & Samples): drift softly in layered parallax depth
 *    - 0.80 - 1.00 (Final CTA): reconverge into a luminous gateway ring
 */
export function DimensionalCanvas({ scrollProgressRef }: DimensionalCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isReducedMotion = reducedMotionQuery.matches;

    const isMobile = window.innerWidth < 768;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    const heroCamZ = isMobile ? 9.8 : 7.45;
    const scrollCamZ = isMobile ? 10.5 : 8.5;
    camera.position.set(0, 0, heroCamZ);

    // Balanced luminous daylight illumination so rose/lavender glass, champagne gold rings & sand glow cleanly
    const ambientLight = new THREE.AmbientLight('#FAF7F2', 1.75);
    scene.add(ambientLight);

    const morningSun = new THREE.DirectionalLight('#FFF6E6', 2.2);
    morningSun.position.set(-5.2, 4.0, 5.4);
    scene.add(morningSun);

    const blushLight = new THREE.PointLight('#FADADD', 2.8, 26);
    blushLight.position.set(-4.5, 3.2, 4.5);
    scene.add(blushLight);

    const skyFillLight = new THREE.PointLight('#D0DDFB', 2.8, 26);
    skyFillLight.position.set(4.5, -2.0, 4.5);
    scene.add(skyFillLight);

    const crownLight = new THREE.PointLight('#FDE4CF', 2.4, 22);
    crownLight.position.set(0, 4.6, -2.0);
    scene.add(crownLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Luminous semi-transparent Rose & Lavender crystal glass enriched to read clearly over the landscape
    const upperGlassMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      emissive: new THREE.Color('#DE8CA1'),
      emissiveIntensity: 0.26,
      roughness: 0.12,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.92,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      side: THREE.DoubleSide,
      flatShading: true,
    });

    const lowerGlassMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      emissive: new THREE.Color('#9F99DF'),
      emissiveIntensity: 0.24,
      roughness: 0.12,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.92,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      side: THREE.DoubleSide,
      flatShading: true,
    });

    const topEdgeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#A85870'),
      transparent: true,
      opacity: 0.4,
    });

    const bottomEdgeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#6F68B2'),
      transparent: true,
      opacity: 0.36,
    });

    // Upper chamber: Dusty rose crystal (#D47B93 -> #F0B0BF)
    const coneHalfH = 0.725;
    const topCrystalGeo = new THREE.ConeGeometry(0.95, 1.45, 6);
    topCrystalGeo.rotateX(Math.PI);
    applyGlassChamberColors(topCrystalGeo, coneHalfH, '#F2BBC8', '#D47B93', '#A85870', true);

    const topCrystal = new THREE.Mesh(topCrystalGeo, upperGlassMat);
    topCrystal.position.y = 0.78;
    topCrystal.renderOrder = 2;

    const topEdgesGeo = new THREE.EdgesGeometry(topCrystalGeo, 12);
    const topEdges = new THREE.LineSegments(topEdgesGeo, topEdgeMat);
    topCrystal.add(topEdges);

    // Lower chamber: Muted lavender crystal (#9A93D9 -> #C3BDF0)
    const bottomCrystalGeo = new THREE.ConeGeometry(0.95, 1.45, 6);
    applyGlassChamberColors(bottomCrystalGeo, coneHalfH, '#C6C0F0', '#9A93D9', '#6F68B2', false);

    const bottomCrystal = new THREE.Mesh(bottomCrystalGeo, lowerGlassMat);
    bottomCrystal.position.y = -0.78;
    bottomCrystal.renderOrder = 2;

    const bottomEdgesGeo = new THREE.EdgesGeometry(bottomCrystalGeo, 12);
    const bottomEdges = new THREE.LineSegments(bottomEdgesGeo, bottomEdgeMat);
    bottomCrystal.add(bottomEdges);

    // Delicate tonal glass lip bevels + subtle champagne-gold pinched waist accent
    const collarGeo = new THREE.TorusGeometry(0.945, 0.008, 8, 6);
    collarGeo.rotateX(Math.PI / 2);
    const topCollarMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#C47A8E'),
      roughness: 0.25,
      metalness: 0.12,
      transparent: true,
      opacity: 0.38,
    });
    const bottomCollarMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8A84C4'),
      roughness: 0.25,
      metalness: 0.12,
      transparent: true,
      opacity: 0.32,
    });
    const waistMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#DFC086'),
      emissive: new THREE.Color('#C9A15C'),
      emissiveIntensity: 0.22,
      roughness: 0.22,
      metalness: 0.48,
      transparent: true,
      opacity: 0.85,
    });

    const topCollar = new THREE.Mesh(collarGeo, topCollarMat);
    topCollar.position.y = 0.718;
    topCollar.rotation.y = Math.PI / 6;
    topCrystal.add(topCollar);

    const bottomCollar = new THREE.Mesh(collarGeo, bottomCollarMat);
    bottomCollar.position.y = -0.718;
    bottomCollar.rotation.y = Math.PI / 6;
    bottomCrystal.add(bottomCollar);

    const waistRingGeo = new THREE.TorusGeometry(0.095, 0.015, 10, 28);
    waistRingGeo.rotateX(Math.PI / 2);
    const waistRing = new THREE.Mesh(waistRingGeo, waistMat);

    // Interior Champagne Gold (#D4AD72) sand beds + delicate pouring stream
    const sandMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#E3C188'),
      emissive: new THREE.Color('#D4AD72'),
      emissiveIntensity: 0.38,
      roughness: 0.55,
      metalness: 0.12,
      transparent: true,
      opacity: 0.96,
      flatShading: true,
    });

    const topSandGeo = new THREE.ConeGeometry(0.28, 0.42, 6);
    topSandGeo.rotateX(Math.PI);
    const topSand = new THREE.Mesh(topSandGeo, sandMat);
    topSand.position.y = -0.46;
    topSand.renderOrder = 1;
    topCrystal.add(topSand);

    const bottomSandGeo = new THREE.ConeGeometry(0.66, 0.54, 6);
    const bottomSand = new THREE.Mesh(bottomSandGeo, sandMat);
    bottomSand.position.y = -0.44;
    bottomSand.renderOrder = 1;
    bottomCrystal.add(bottomSand);

    // Delicate golden stream connecting neck tip into lower sand crest
    const streamGeo = new THREE.CylinderGeometry(0.018, 0.026, 1.02, 8);
    const streamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ECD098'),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const sandStream = new THREE.Mesh(streamGeo, streamMat);
    sandStream.position.y = -0.48;
    sandStream.renderOrder = 1;

    // Animated falling sand grains (single lightweight Points draw call)
    const grainCount = isMobile ? 14 : 22;
    const grainPositions = new Float32Array(grainCount * 3);
    const grainOffsets = new Float32Array(grainCount);
    for (let i = 0; i < grainCount; i++) {
      grainOffsets[i] = i / grainCount;
      const spread = (i % 3 - 1) * 0.014;
      grainPositions[i * 3] = spread;
      grainPositions[i * 3 + 1] = 0.04 - grainOffsets[i] * 1.0;
      grainPositions[i * 3 + 2] = ((i * 7) % 3 - 1) * 0.014;
    }
    const grainGeo = new THREE.BufferGeometry();
    grainGeo.setAttribute('position', new THREE.BufferAttribute(grainPositions, 3));
    const grainTexture = createSoftSandTexture();
    const grainMat = new THREE.PointsMaterial({
      color: new THREE.Color('#E3C38B'),
      size: 0.11,
      map: grainTexture ?? undefined,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const sandGrains = new THREE.Points(grainGeo, grainMat);
    sandGrains.renderOrder = 1;

    const coreGroup = new THREE.Group();
    coreGroup.add(topCrystal, bottomCrystal, waistRing, sandStream, sandGrains);
    rootGroup.add(coreGroup);

    // Dual Champagne-Gold (#D8B77C) Orbital Rings & brushed-gold node
    const orbitalArc = Math.PI * 1.66;
    const orbitalRadius = 2.24;
    const orbitalGeo = new THREE.TorusGeometry(orbitalRadius, 0.023, 14, 108, orbitalArc);
    const orbitalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#E2C387'),
      emissive: new THREE.Color('#C9A15C'),
      emissiveIntensity: 0.22,
      roughness: 0.22,
      metalness: 0.48,
      transparent: true,
      opacity: 0.9,
    });
    const orbitalRing = new THREE.Mesh(orbitalGeo, orbitalMat);
    orbitalRing.rotation.set(0.42, -0.32, 0.34);

    const orbitNodeGeo = new THREE.SphereGeometry(0.068, 16, 16);
    const orbitNodeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ECCE92'),
      emissive: new THREE.Color('#CFA55E'),
      emissiveIntensity: 0.3,
      roughness: 0.2,
      metalness: 0.52,
    });
    const orbitNode = new THREE.Mesh(orbitNodeGeo, orbitNodeMat);
    orbitNode.position.set(
      Math.cos(orbitalArc) * orbitalRadius,
      Math.sin(orbitalArc) * orbitalRadius,
      0
    );
    orbitalRing.add(orbitNode);
    rootGroup.add(orbitalRing);

    // Secondary outer champagne-gold counter-sweeping arc
    const outerRingGeo = new THREE.TorusGeometry(2.54, 0.015, 12, 108, Math.PI * 1.42);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#DEC088'),
      emissive: new THREE.Color('#C49B55'),
      emissiveIntensity: 0.18,
      roughness: 0.24,
      metalness: 0.45,
      transparent: true,
      opacity: 0.78,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.set(-0.46, 0.34, -0.52);
    rootGroup.add(outerRing);

    // Four muted crossroads path shards: Dusty rose, Soft peach, Muted sage, Periwinkle
    const shardColors = ['#D89DA9', '#E6B18C', '#91B8AA', '#A6AED8'];
    const shardMaterials = shardColors.map(
      (hex) =>
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(hex),
          emissive: new THREE.Color(hex),
          emissiveIntensity: 0.18,
          roughness: 0.16,
          metalness: 0.02,
          clearcoat: 0.88,
          clearcoatRoughness: 0.1,
          transparent: true,
          opacity: 0.78,
          flatShading: true,
        })
    );

    const shardEdgeMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#FFF8EC'),
      transparent: true,
      opacity: 0.24,
    });

    const shardGeo = new THREE.OctahedronGeometry(0.28, 0);
    const shardEdgesGeo = new THREE.EdgesGeometry(shardGeo, 1);
    const shardCount = isMobile ? 15 : 24;

    interface ShardMeta {
      mesh: THREE.Mesh;
      basePos: THREE.Vector3;
      fractureDir: THREE.Vector3;
      gatewayAngle: number;
      floatSpeed: number;
      floatPhase: number;
    }
    const shards: ShardMeta[] = [];

    const pathwayTargets = [
      new THREE.Vector3(-3.3, 1.35, 0.3),
      new THREE.Vector3(0.15, 2.25, -0.4),
      new THREE.Vector3(3.25, -1.25, 0.45),
    ];

    for (let i = 0; i < shardCount; i++) {
      const mat = shardMaterials[i % shardMaterials.length];
      const mesh = new THREE.Mesh(shardGeo, mat);
      const scale = 0.5 + ((i * 37) % 10) * 0.08;
      mesh.scale.set(scale * 0.75, scale * 1.35, scale * 0.45);
      mesh.add(new THREE.LineSegments(shardEdgesGeo, shardEdgeMat));

      const angle = (i / shardCount) * Math.PI * 2;
      const radius = 2.05 + (i % 4) * 0.62;
      let baseX = Math.cos(angle) * radius;
      const baseY = ((i % 5) - 2) * 0.56;
      const baseZ = Math.sin(angle) * radius * 0.7 - 0.4;
      // Keep the Hero central typography corridor clear of overlapping floating crystals
      const minClearX = isMobile ? 1.55 : 1.95;
      if (Math.abs(baseX) < minClearX && Math.abs(baseY) < 1.35) {
        baseX = (baseX >= 0 ? 1 : -1) * (minClearX + (i % 3) * 0.35);
      }
      const basePos = new THREE.Vector3(baseX, baseY, baseZ);

      const pathwayIndex = i % 3;
      const fractureDir = pathwayTargets[pathwayIndex]
        .clone()
        .add(new THREE.Vector3((i % 3) * 0.35 - 0.35, ((i % 4) - 1.5) * 0.25, 0));

      mesh.position.copy(basePos);
      mesh.rotation.set(i * 0.5, i * 0.8, i * 0.3);
      rootGroup.add(mesh);

      shards.push({
        mesh,
        basePos,
        fractureDir,
        gatewayAngle: angle,
        floatSpeed: 0.45 + (i % 5) * 0.12,
        floatPhase: i * 0.7,
      });
    }

    // Subtle pointer parallax
    const targetPointer = new THREE.Vector2(0, 0);
    const currentPointer = new THREE.Vector2(0, 0);
    const onPointerMove = (e: PointerEvent) => {
      if (isReducedMotion) return;
      targetPointer.x = (e.clientX / window.innerWidth - 0.5) * 0.6;
      targetPointer.y = (e.clientY / window.innerHeight - 0.5) * -0.4;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize, { passive: true });

    let isVisible = true;
    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01 }
    );
    observer.observe(container);

    const onMotionChange = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener('change', onMotionChange);

    let rafId = 0;
    const clock = new THREE.Clock();

    // Pre-allocated vectors for zero per-frame allocations
    const gatewayPos = new THREE.Vector3();
    const scratchPos = new THREE.Vector3();

    const renderFrame = () => {
      const elapsed = isReducedMotion ? 0 : clock.getElapsedTime();
      const p = Math.min(1, Math.max(0, scrollProgressRef.current));

      // Smooth pointer interpolation
      currentPointer.lerp(targetPointer, 0.05);

      // Smooth Hero closer framing (66% vertical presence matching reference), easing cleanly back for lower sections
      const heroBlend = THREE.MathUtils.smoothstep(p, 0, 0.22);
      camera.position.z = THREE.MathUtils.lerp(heroCamZ, scrollCamZ, heroBlend);

      // Fracture intensity peaks around Section 02 (scroll ~0.25) and settles into gateway at ~0.92
      const fractureWave = Math.sin(Math.min(1, p / 0.55) * Math.PI);
      const gatewayFactor = Math.max(0, (p - 0.75) / 0.25);

      // Core hourglass separation during fracture, reconvergence at gateway
      const coreSplit = fractureWave * 0.65 * (1 - gatewayFactor * 0.8);
      topCrystal.position.y = 0.78 + coreSplit;
      bottomCrystal.position.y = -0.78 - coreSplit;

      const rotY = (isReducedMotion ? 0.35 : elapsed * 0.22) + p * Math.PI * 1.4;
      coreGroup.rotation.y = rotY;
      coreGroup.rotation.z = Math.sin(p * Math.PI) * 0.14;
      const heroScale = THREE.MathUtils.lerp(1.16, 1.0, heroBlend);
      coreGroup.scale.setScalar(heroScale * (1 - gatewayFactor * 0.22));

      // Golden sand stream synchronized with chamber continuity & hourglass turn
      const intactFactor = Math.max(0, 1 - fractureWave * 0.9);
      const sandCycle = isReducedMotion ? 0.45 : (elapsed * 0.065 + p * 0.25) % 1;
      topSand.scale.setScalar(0.86 + (1 - sandCycle) * 0.14);
      bottomSand.scale.setScalar(0.84 + sandCycle * 0.16);

      const flowOpacity = intactFactor * (0.68 + 0.14 * Math.sin(rotY * 2));
      streamMat.opacity = flowOpacity;
      grainMat.opacity = intactFactor * 0.92;
      sandStream.visible = intactFactor > 0.08;
      sandGrains.visible = intactFactor > 0.08;
      waistRing.scale.setScalar(1 + fractureWave * 0.15);

      if (!isReducedMotion && sandGrains.visible) {
        const posAttr = grainGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < grainCount; i++) {
          const t = (grainOffsets[i] + elapsed * 0.52) % 1;
          posAttr.setY(i, 0.04 - t * 1.0);
        }
        posAttr.needsUpdate = true;
      }

      // Orbital rings respond smoothly to scroll
      orbitalRing.rotation.z = 0.38 + p * 2.1 + (isReducedMotion ? 0 : elapsed * 0.12);
      orbitalRing.rotation.x = 0.45 - gatewayFactor * 0.42;
      orbitalRing.scale.setScalar(1 + gatewayFactor * 0.32);

      outerRing.rotation.z = -0.6 - p * 1.6 - (isReducedMotion ? 0 : elapsed * 0.08);
      outerRing.scale.setScalar(1 + fractureWave * 0.16);

      // Root subtle depth shift
      rootGroup.position.x = currentPointer.x * 0.55 + Math.sin(p * Math.PI * 2) * 0.35;
      rootGroup.position.y = currentPointer.y * 0.45 + THREE.MathUtils.lerp(-0.04, -0.15, p);

      // Update floating shards along original pathway trajectories
      for (const s of shards) {
        const floatY = isReducedMotion ? 0 : Math.sin(elapsed * s.floatSpeed + s.floatPhase) * 0.16;
        gatewayPos.set(
          Math.cos(s.gatewayAngle + p * 1.2) * 2.45,
          Math.sin(s.gatewayAngle + p * 1.2) * 2.45,
          0.35
        );

        scratchPos
          .copy(s.basePos)
          .lerp(s.fractureDir, fractureWave * 0.85)
          .lerp(gatewayPos, gatewayFactor);
        scratchPos.y += floatY;
        s.mesh.position.copy(scratchPos);

        if (!isReducedMotion) {
          s.mesh.rotation.x += 0.004;
          s.mesh.rotation.y += 0.006;
        }
      }

      renderer.render(scene, camera);
    };

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden || !isVisible) return;
      renderFrame();
    };

    renderFrame();
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      reducedMotionQuery.removeEventListener('change', onMotionChange);

      topCrystalGeo.dispose();
      topEdgesGeo.dispose();
      bottomCrystalGeo.dispose();
      bottomEdgesGeo.dispose();
      collarGeo.dispose();
      waistRingGeo.dispose();
      topSandGeo.dispose();
      bottomSandGeo.dispose();
      streamGeo.dispose();
      grainGeo.dispose();
      grainTexture?.dispose();
      orbitalGeo.dispose();
      outerRingGeo.dispose();
      orbitNodeGeo.dispose();
      shardGeo.dispose();
      shardEdgesGeo.dispose();

      upperGlassMat.dispose();
      lowerGlassMat.dispose();
      topEdgeMat.dispose();
      bottomEdgeMat.dispose();
      topCollarMat.dispose();
      bottomCollarMat.dispose();
      waistMat.dispose();
      sandMat.dispose();
      streamMat.dispose();
      grainMat.dispose();
      orbitalMat.dispose();
      orbitNodeMat.dispose();
      outerRingMat.dispose();
      shardEdgeMat.dispose();
      shardMaterials.forEach((m) => m.dispose());

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [scrollProgressRef]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[1] overflow-hidden"
    />
  );
}
