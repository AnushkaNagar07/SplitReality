import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PastelAccent } from '@shared/types';
import { CROSSROADS_PALETTE, getRealityVisualTheme } from '@/components/crossroads/palette';
import { createCrossroadsTextures } from '@/components/crossroads/textures';

interface RealityRoomCanvasProps {
  accentTheme: PastelAccent;
  isThinking?: boolean;
  fadeFromTransition?: boolean;
}

/**
 * Architectural, softly lit 3D sanctuary room themed to the active reality's
 * pastel atmosphere. Uses restrained ambient camera drift and gentle floating
 * light motes so conversation typography remains the clear focal point.
 */
export function RealityRoomCanvas({
  accentTheme,
  isThinking = false,
  fadeFromTransition = false,
}: RealityRoomCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [veilVisible, setVeilVisible] = useState(fadeFromTransition);

  const isThinkingRef = useRef(isThinking);
  isThinkingRef.current = isThinking;

  const theme = getRealityVisualTheme(accentTheme);

  useEffect(() => {
    if (!fadeFromTransition) return;
    const timer = window.setTimeout(() => setVeilVisible(false), 60);
    return () => window.clearTimeout(timer);
  }, [fadeFromTransition]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isReducedMotion = reducedMotionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener('change', onMotionChange);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const isMobile = width < 768;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      reducedMotionQuery.removeEventListener('change', onMotionChange);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const backdropColor = new THREE.Color(theme.roomBackdropHex);
    scene.background = backdropColor;
    scene.fog = new THREE.FogExp2(theme.roomBackdropHex, 0.042);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.38;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(0, 1.85, 6.4);
    camera.lookAt(0, 1.5, -4);

    // Physically inspired pastel sanctuary lighting
    const hemi = new THREE.HemisphereLight(CROSSROADS_PALETTE.warmOffWhite, theme.roomSecondaryHex, 1.05);
    scene.add(hemi);

    const skylight = new THREE.DirectionalLight('#FFF6ED', 1.45);
    skylight.position.set(2.5, 8.5, 3.0);
    scene.add(skylight);

    const accentPoint = new THREE.PointLight(theme.glowHex, 4.2, 22);
    accentPoint.position.set(0, 3.2, -5.5);
    scene.add(accentPoint);

    const textures = createCrossroadsTextures();
    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];

    // Travertine sanctuary floor
    const floorGeo = new THREE.PlaneGeometry(42, 42);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(CROSSROADS_PALETTE.warmOffWhite),
      roughness: 0.9,
      metalness: 0.02,
      bumpMap: textures.stoneBump,
      bumpScale: 0.003,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.2;
    scene.add(floor);
    disposableGeos.push(floorGeo);
    disposableMats.push(floorMat);

    // Curved sanctuary alcove wall behind the conversation space
    const alcoveGeo = new THREE.CylinderGeometry(11, 11, 10, 48, 1, true, Math.PI * 0.65, Math.PI * 0.7);
    const alcoveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.roomBackdropHex).lerp(new THREE.Color(CROSSROADS_PALETTE.softCream), 0.45),
      roughness: 0.92,
      metalness: 0.01,
      side: THREE.BackSide,
    });
    const alcove = new THREE.Mesh(alcoveGeo, alcoveMat);
    alcove.position.set(0, 4.5, -1.5);
    scene.add(alcove);
    disposableGeos.push(alcoveGeo);
    disposableMats.push(alcoveMat);

    // Luminous sanctuary portal arch on the far horizon wall
    const archGeo = new THREE.TorusGeometry(2.6, 0.045, 20, 96, Math.PI * 1.35);
    const archMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(theme.roadHex),
      emissive: new THREE.Color(theme.glowHex),
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.08,
      transparent: true,
      opacity: 0.72,
    });
    const archMesh = new THREE.Mesh(archGeo, archMat);
    archMesh.position.set(0, 2.35, -7.8);
    archMesh.rotation.z = -Math.PI * 0.175;
    scene.add(archMesh);
    disposableGeos.push(archGeo);
    disposableMats.push(archMat);

    // Subtle floating frosted glass memory spheres
    const orbGeo = new THREE.SphereGeometry(0.22, 24, 24);
    const orbMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(theme.roadHex),
      roughness: 0.22,
      metalness: 0.04,
      transmission: 0.45,
      transparent: true,
      opacity: 0.68,
    });
    disposableGeos.push(orbGeo);
    disposableMats.push(orbMat);

    const orbSpecs = [
      { pos: new THREE.Vector3(-3.4, 2.4, -4.6), scale: 1.15, phase: 0.4 },
      { pos: new THREE.Vector3(3.6, 2.8, -5.2), scale: 0.95, phase: 1.9 },
      { pos: new THREE.Vector3(-2.1, 0.95, -6.2), scale: 0.7, phase: 3.1 },
      { pos: new THREE.Vector3(2.4, 1.15, -6.4), scale: 0.8, phase: 4.5 },
    ];
    const orbs = orbSpecs.map((spec) => {
      const m = new THREE.Mesh(orbGeo, orbMat);
      m.position.copy(spec.pos);
      m.scale.setScalar(spec.scale);
      scene.add(m);
      return { mesh: m, baseY: spec.pos.y, phase: spec.phase };
    });

    // Soft floating atmospheric light motes
    const moteCount = isMobile ? 45 : 90;
    const motePositions = new Float32Array(moteCount * 3);
    const moteSeeds = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 14;
      motePositions[i * 3 + 1] = 0.1 + Math.random() * 4.8;
      motePositions[i * 3 + 2] = 1 - Math.random() * 11;
      moteSeeds[i] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      size: 0.14,
      map: textures.softMote,
      color: '#FFF8F2',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);
    disposableGeos.push(moteGeo);
    disposableMats.push(moteMat);

    // Subtle pointer parallax
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      pointer.targetX = ((e.clientX / w) * 2 - 1) * 0.28;
      pointer.targetY = -((e.clientY / h) * 2 - 1) * 0.14;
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
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let rafId = 0;
    let thinkingMix = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      thinkingMix += ((isThinkingRef.current ? 1 : 0) - thinkingMix) * Math.min(1, delta * 3.5);
      archMat.emissiveIntensity = 0.24 + thinkingMix * 0.24;
      accentPoint.intensity = 4.0 + thinkingMix * 2.2;

      if (!isReducedMotion) {
        pointer.x += (pointer.targetX - pointer.x) * 0.04;
        pointer.y += (pointer.targetY - pointer.y) * 0.04;
        camera.position.x = pointer.x + Math.sin(elapsed * 0.18) * 0.12;
        camera.position.y = 1.85 + pointer.y + Math.cos(elapsed * 0.14) * 0.06;
        camera.lookAt(0, 1.5, -4);

        for (const o of orbs) {
          o.mesh.position.y = o.baseY + Math.sin(elapsed * 0.55 + o.phase) * 0.14;
        }

        const speedBoost = 1 + thinkingMix * 1.4;
        const posAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < moteCount; i++) {
          let y = posAttr.getY(i) + delta * 0.08 * speedBoost;
          if (y > 5.0) y = 0.1;
          posAttr.setY(i, y);
          posAttr.setX(i, posAttr.getX(i) + Math.sin(elapsed * 0.5 + moteSeeds[i]) * delta * 0.03);
        }
        posAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      reducedMotionQuery.removeEventListener('change', onMotionChange);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      textures.dispose();
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      envRT.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [theme.roomBackdropHex, theme.roomSecondaryHex, theme.roadHex, theme.glowHex]);

  return (
    <div
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      style={{
        background: webglUnavailable
          ? `radial-gradient(circle at 50% 20%, ${theme.roomSecondaryHex} 0%, ${theme.roomBackdropHex} 55%, ${CROSSROADS_PALETTE.warmOffWhite} 100%)`
          : theme.roomBackdropHex,
      }}
      aria-hidden="true"
    >
      {!webglUnavailable && <div ref={containerRef} className="w-full h-full" />}
      <div
        className={`absolute inset-0 transition-opacity duration-700 ease-out ${
          veilVisible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ backgroundColor: CROSSROADS_PALETTE.warmOffWhite }}
      />
    </div>
  );
}
