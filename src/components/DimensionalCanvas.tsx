import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface DimensionalCanvasProps {
  scrollProgressRef: React.MutableRefObject<number>;
}

/**
 * Scroll-driven Three.js dimensional glass sculpture:
 * - Faceted translucent crystal core (pastel lavender/blush/powder)
 * - Incomplete orbital ring with delicate plum-gold accent node
 * - Floating translucent glass shards that:
 *    - 0.00 - 0.25 (Hero): gently orbit an intact dimensional prism
 *    - 0.25 - 0.50 (The Fracture): fracture outward into 3 diverging directional clusters
 *    - 0.50 - 0.80 (Experience & Samples): drift softly in layered parallax depth
 *    - 0.80 - 1.00 (Final CTA): converge into a luminous dimensional gateway ring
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
      // Graceful fallback if WebGL is unavailable
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0, isMobile ? 10.5 : 8.5);

    // Soft First Pastel Palette Lighting
    const ambientLight = new THREE.AmbientLight('#fff6f2', 1.4);
    scene.add(ambientLight);

    const pinkLight = new THREE.PointLight('#fad2e1', 3.4, 24);
    pinkLight.position.set(-4.5, 3.2, 4.5);
    scene.add(pinkLight);

    const blueLight = new THREE.PointLight('#bee1e6', 3.2, 24);
    blueLight.position.set(4.5, -2.5, 4.0);
    scene.add(blueLight);

    const lavenderLight = new THREE.PointLight('#cddafd', 2.6, 20);
    lavenderLight.position.set(0, 4.5, -2.5);
    scene.add(lavenderLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Central faceted prism core (two opposing crystal cones suggesting an hourglass silhouette)
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#efe7f6'),
      emissive: new THREE.Color('#f7dce8'),
      emissiveIntensity: 0.16,
      roughness: 0.18,
      metalness: 0.05,
      transmission: 0.65,
      transparent: true,
      opacity: 0.85,
      ior: 1.42,
      thickness: 1.2,
      flatShading: true,
    });

    const wireMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#6d5270'),
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });

    const topCrystalGeo = new THREE.ConeGeometry(0.95, 1.45, 6);
    topCrystalGeo.rotateX(Math.PI);
    const topCrystal = new THREE.Mesh(topCrystalGeo, coreMat);
    topCrystal.position.y = 0.78;
    const topWire = new THREE.Mesh(topCrystalGeo, wireMat);
    topCrystal.add(topWire);

    const bottomCrystalGeo = new THREE.ConeGeometry(0.95, 1.45, 6);
    const bottomCrystal = new THREE.Mesh(bottomCrystalGeo, coreMat);
    bottomCrystal.position.y = -0.78;
    const bottomWire = new THREE.Mesh(bottomCrystalGeo, wireMat);
    bottomCrystal.add(bottomWire);

    const coreGroup = new THREE.Group();
    coreGroup.add(topCrystal, bottomCrystal);
    rootGroup.add(coreGroup);

    // Incomplete Orbital Ring (arc < 2π) — subtle pastel mauve so foreground typography stays effortlessly legible
    const orbitalGeo = new THREE.TorusGeometry(2.35, 0.018, 12, 96, Math.PI * 1.62);
    const orbitalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b69bb9'),
      roughness: 0.4,
      metalness: 0.15,
      transparent: true,
      opacity: 0.34,
    });
    const orbitalRing = new THREE.Mesh(orbitalGeo, orbitalMat);
    orbitalRing.rotation.set(0.45, -0.35, 0.38);
    rootGroup.add(orbitalRing);

    // Secondary outer hairline ring
    const outerRingGeo = new THREE.TorusGeometry(3.05, 0.01, 10, 96, Math.PI * 1.25);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#cbbad0'),
      transparent: true,
      opacity: 0.24,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.set(-0.52, 0.4, -0.6);
    rootGroup.add(outerRing);

    // Translucent glass shards grouped into 3 pathway clusters
    const shardColors = ['#fde2e4', '#bee1e6', '#e2ece9', '#dfe7fd', '#fad2e1', '#cddafd'];
    const shardMaterials = shardColors.map(
      (hex) =>
        new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(hex),
          roughness: 0.2,
          metalness: 0.02,
          transparent: true,
          opacity: 0.76,
          flatShading: true,
        })
    );

    const shardGeo = new THREE.OctahedronGeometry(0.28, 0);
    const shardCount = isMobile ? 15 : 24;
    interface ShardMeta {
      mesh: THREE.Mesh;
      basePos: THREE.Vector3;
      fractureDir: THREE.Vector3;
      gatewayAngle: number;
      floatSpeed: number;
      floatPhase: number;
      scale: number;
    }
    const shards: ShardMeta[] = [];

    for (let i = 0; i < shardCount; i++) {
      const mat = shardMaterials[i % shardMaterials.length];
      const mesh = new THREE.Mesh(shardGeo, mat);
      const scale = 0.5 + ((i * 37) % 10) * 0.08;
      mesh.scale.set(scale * 0.75, scale * 1.35, scale * 0.45);

      const angle = (i / shardCount) * Math.PI * 2;
      const radius = 2.0 + (i % 4) * 0.65;
      const basePos = new THREE.Vector3(
        Math.cos(angle) * radius,
        ((i % 5) - 2) * 0.55,
        Math.sin(angle) * radius * 0.7 - 0.4
      );

      // 3 distinct fracture pathways: left-up, center-right, down-left
      const pathwayIndex = i % 3;
      const pathwayTargets = [
        new THREE.Vector3(-3.3, 1.35, 0.3),
        new THREE.Vector3(0.15, 2.25, -0.4),
        new THREE.Vector3(3.25, -1.25, 0.45),
      ];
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
        scale,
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

    const renderFrame = () => {
      const elapsed = isReducedMotion ? 0 : clock.getElapsedTime();
      const p = Math.min(1, Math.max(0, scrollProgressRef.current));

      // Smooth pointer interpolation
      currentPointer.lerp(targetPointer, 0.05);

      // Fracture intensity peaks around Section 02 (scroll ~0.25) and settles into gateway at ~0.92
      const fractureWave = Math.sin(Math.min(1, p / 0.55) * Math.PI);
      const gatewayFactor = Math.max(0, (p - 0.75) / 0.25);

      // Core hourglass separation during fracture, reconvergence at gateway
      const coreSplit = fractureWave * 0.65 * (1 - gatewayFactor * 0.8);
      topCrystal.position.y = 0.78 + coreSplit;
      bottomCrystal.position.y = -0.78 - coreSplit;
      coreGroup.rotation.y = (isReducedMotion ? 0.35 : elapsed * 0.22) + p * Math.PI * 1.4;
      coreGroup.rotation.z = Math.sin(p * Math.PI) * 0.14;
      coreGroup.scale.setScalar(1 - gatewayFactor * 0.22);

      // Orbital rings respond to scroll
      orbitalRing.rotation.z = 0.38 + p * 2.1 + (isReducedMotion ? 0 : elapsed * 0.12);
      orbitalRing.rotation.x = 0.45 - gatewayFactor * 0.42;
      orbitalRing.scale.setScalar(1 + gatewayFactor * 0.32);

      outerRing.rotation.z = -0.6 - p * 1.6 - (isReducedMotion ? 0 : elapsed * 0.08);
      outerRing.scale.setScalar(1 + fractureWave * 0.16);

      // Root subtle depth shift
      rootGroup.position.x = currentPointer.x * 0.55 + Math.sin(p * Math.PI * 2) * 0.35;
      rootGroup.position.y = currentPointer.y * 0.45 - p * 0.15;

      // Update floating shards
      for (const s of shards) {
        const floatY = isReducedMotion ? 0 : Math.sin(elapsed * s.floatSpeed + s.floatPhase) * 0.16;
        const gatewayPos = new THREE.Vector3(
          Math.cos(s.gatewayAngle + p * 1.2) * 2.45,
          Math.sin(s.gatewayAngle + p * 1.2) * 2.45,
          0.35
        );

        const pos = s.basePos
          .clone()
          .lerp(s.fractureDir, fractureWave * 0.85)
          .lerp(gatewayPos, gatewayFactor);
        pos.y += floatY;
        s.mesh.position.copy(pos);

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

    // Initial render + loop
    renderFrame();
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      reducedMotionQuery.removeEventListener('change', onMotionChange);

      topCrystalGeo.dispose();
      bottomCrystalGeo.dispose();
      coreMat.dispose();
      wireMat.dispose();
      orbitalGeo.dispose();
      orbitalMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      shardGeo.dispose();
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
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
    />
  );
}
