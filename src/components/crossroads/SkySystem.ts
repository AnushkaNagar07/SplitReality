import * as THREE from 'three';
import { loadCachedHdrTexture, loadCachedTexture } from './assetCache';

export interface SkySystemHandle {
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  contactShadow: THREE.Mesh;
  update: (
    delta: number,
    elapsed: number,
    reducedMotion: boolean,
    travelerX: number,
    travelerY: number,
    travelerZ: number,
    cameraX: number,
    cameraZ: number,
    targetX: number,
    targetZ: number
  ) => void;
  dispose: () => void;
}

let cachedSunCanvas: HTMLCanvasElement | null = null;
function createSunGlowTexture(): THREE.CanvasTexture {
  if (!cachedSunCanvas) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 124);
      grad.addColorStop(0, 'rgba(255, 253, 240, 0.95)');
      grad.addColorStop(0.10, 'rgba(255, 232, 174, 0.78)');
      grad.addColorStop(0.28, 'rgba(255, 206, 146, 0.34)');
      grad.addColorStop(0.62, 'rgba(252, 208, 170, 0.10)');
      grad.addColorStop(1, 'rgba(252, 208, 170, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    cachedSunCanvas = canvas;
  }
  const tex = new THREE.CanvasTexture(cachedSunCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

let cachedContactCanvas: HTMLCanvasElement | null = null;
function createContactShadowTexture(): THREE.CanvasTexture {
  if (!cachedContactCanvas) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
      grad.addColorStop(0, 'rgba(38, 28, 34, 0.56)');
      grad.addColorStop(0.45, 'rgba(48, 35, 42, 0.28)');
      grad.addColorStop(1, 'rgba(48, 35, 42, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    cachedContactCanvas = canvas;
  }
  const tex = new THREE.CanvasTexture(cachedContactCanvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an unstretched cylindrical panoramic arc facing inward toward the camera,
 * preserving exact left-to-right UV mapping (u=0 on left sunrise glow, u=1 on right sky).
 */
function createCurvedBackdropGeometry(
  radius: number,
  height: number,
  arcAngle: number,
  bottomY: number,
  segments = 96
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const phi = -arcAngle * 0.5 + u * arcAngle;
    const x = radius * Math.sin(phi);
    const z = -radius * Math.cos(phi);

    positions.push(x, bottomY, z);
    uvs.push(u, 0);

    positions.push(x, bottomY + height, z);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Counter-clockwise viewed from inside the cylinder looking toward -Z
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Integrates the wide sunrise landscape panorama (splitreality-sunrise.png.png, 2172x724, 3:1)
 * on an unstretched camera-aware cylindrical arc behind the 3D meadow, paired with
 * upper-left golden morning directional light casting soft lower-right shadows.
 */
export function createSkySystem(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isLowPower: boolean,
  onHdriReady?: (pmremMs: number) => void,
  shadowResOverride?: number
): SkySystemHandle {
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  scene.background = new THREE.Color('#DAE5F4');
  // Very restrained distant aerial atmosphere that leaves distant mountains crisp
  scene.fog = new THREE.FogExp2('#DDE5EE', 0.0022);

  // Curved Panoramic Backdrop preserving exact 2172x724 (3.0:1) aspect ratio with cached decoding
  const backdropTex = loadCachedTexture('/assets/environment/splitreality-sunrise.png.png', {
    srgb: true,
    repeat: false,
    anisotropy: isLowPower ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  disposableTex.push(backdropTex);

  const radius = 96;
  const arcAngle = THREE.MathUtils.degToRad(112); // +-56 deg prevents edge exposure across orbits and Path 01/04 walks
  const arcLength = radius * arcAngle;
  const height = arcLength / 3.0; // Exact 3.0:1 aspect match (2172 / 724)
  const bottomY = -12.8;

  const backdropGeo = createCurvedBackdropGeometry(radius, height, arcAngle, bottomY, 96);
  const backdropMat = new THREE.MeshBasicMaterial({
    map: backdropTex,
    fog: false,
    depthWrite: true,
    toneMapped: isLowPower ? true : false,
  });

  const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
  backdropMesh.position.set(0, 0, -5.2);
  backdropMesh.renderOrder = -10;
  scene.add(backdropMesh);
  disposableGeos.push(backdropGeo);
  disposableMats.push(backdropMat);

  // Soft morning sun halo placed smoothly within the upper-left sky without harsh edges
  const sunGlowTex = createSunGlowTexture();
  disposableTex.push(sunGlowTex);
  const sunHaloMat = new THREE.SpriteMaterial({
    map: sunGlowTex,
    transparent: true,
    opacity: 0.64,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sunHalo = new THREE.Sprite(sunHaloMat);
  sunHalo.position.set(-42, 20.5, -81);
  sunHalo.scale.set(24, 24, 1);
  backdropMesh.add(sunHalo);
  disposableMats.push(sunHaloMat);

  // Warm Upper-Left Morning Sunlight + Golden Character Rim Lighting + Soft Lower-Right Shadows
  const hemiLight = new THREE.HemisphereLight('#D8E3FA', '#7A8D5E', 0.72);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#FFE1A8', 2.68);
  sunLight.position.set(-23, 8.8, -17);
  sunLight.target.position.set(0, 0, -1.5);
  scene.add(sunLight.target);
  sunLight.castShadow = true;
  const shadowRes = shadowResOverride ?? (isLowPower ? 1024 : 1536);
  sunLight.shadow.mapSize.set(shadowRes, shadowRes);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 58;
  const extent = 13;
  sunLight.shadow.camera.left = -extent;
  sunLight.shadow.camera.right = extent;
  sunLight.shadow.camera.top = extent;
  sunLight.shadow.camera.bottom = -extent;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.radius = 2.4;
  scene.add(sunLight);

  // Subtle warm golden rim light grazing traveler's hair & shoulders from upper left
  const rimLight = new THREE.DirectionalLight('#FFD28C', 1.22);
  rimLight.position.set(-9, 3.8, -10);
  rimLight.target.position.set(0, 0.9, 0);
  scene.add(rimLight.target);
  scene.add(rimLight);

  // Gentle cool sky fill from front-right preserving natural shadow contrast
  const bounceLight = new THREE.DirectionalLight('#E2EAFA', 0.42);
  bounceLight.position.set(8, 4.5, 14);
  scene.add(bounceLight);

  // Grounded Contact Shadow tightly seated beneath Traveler shoes
  const contactTex = createContactShadowTexture();
  disposableTex.push(contactTex);
  const contactGeo = new THREE.PlaneGeometry(0.68, 0.52);
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.set(0, 0.004, 0);
  contactShadow.renderOrder = 1;
  scene.add(contactShadow);
  disposableGeos.push(contactGeo);
  disposableMats.push(contactMat);

  // Cached Poly Haven 1K HDRI for subtle realistic PBR specular/IBL fill, generated after first paint
  let disposed = false;
  let envRT: THREE.WebGLRenderTarget | null = null;
  let idleTimer = 0;
  const pmrem = new THREE.PMREMGenerator(renderer);

  loadCachedHdrTexture('/assets/environment/hdri/autumn_field_puresky_1k.hdr')
    .then((hdrTexture) => {
      if (disposed) {
        hdrTexture.dispose();
        return;
      }
      idleTimer = window.setTimeout(() => {
        if (disposed) {
          hdrTexture.dispose();
          return;
        }
        const tPmrem0 = performance.now();
        pmrem.compileEquirectangularShader();
        envRT = pmrem.fromEquirectangular(hdrTexture);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.36;
        hdrTexture.dispose();
        onHdriReady?.(performance.now() - tPmrem0);
      }, 40);
    })
    .catch(() => {});

  return {
    sunLight,
    hemiLight,
    contactShadow,
    update: (_delta, _elapsed, _reducedMotion, travelerX, travelerY, travelerZ, cameraX, cameraZ, targetX, targetZ) => {
      contactShadow.position.set(travelerX, travelerY + 0.004, travelerZ);

      // Camera-aware distant horizon parallax (rotates backdrop smoothly with orbit/walk yaw so edges never expose)
      const camAzimuth = Math.atan2(cameraX - targetX, cameraZ - targetZ);
      backdropMesh.position.set(targetX, 0, targetZ);
      backdropMesh.rotation.y = camAzimuth * 0.90;
    },
    dispose: () => {
      disposed = true;
      window.clearTimeout(idleTimer);
      envRT?.dispose();
      pmrem.dispose();
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTex.forEach((t) => t.dispose());
    },
  };
}
