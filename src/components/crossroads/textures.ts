import * as THREE from 'three';

export interface CrossroadsTextureSet {
  woolBump: THREE.CanvasTexture;
  knitBump: THREE.CanvasTexture;
  leatherBump: THREE.CanvasTexture;
  skinRoughness: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  softMote: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for procedural textures.');
  }
  return [canvas, ctx];
}

function configureRepeatTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

let cachedCanvases: {
  woolCanvas: HTMLCanvasElement;
  knitCanvas: HTMLCanvasElement;
  leatherCanvas: HTMLCanvasElement;
  skinCanvas: HTMLCanvasElement;
  stoneCanvas: HTMLCanvasElement;
  moteCanvas: HTMLCanvasElement;
} | null = null;

function getOrBuildProceduralCanvases() {
  if (cachedCanvases) return cachedCanvases;

  // 1. Tailored wool weave (diagonal twill pattern)
  const [woolCanvas, woolCtx] = makeCanvas(128);
  woolCtx.fillStyle = '#808080';
  woolCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const twill = ((x + y) % 8 < 4 ? 14 : -12) + ((x * 7 + y * 13) % 9) - 4;
      const v = Math.max(0, Math.min(255, 128 + twill));
      woolCtx.fillStyle = `rgb(${v},${v},${v})`;
      woolCtx.fillRect(x, y, 2, 2);
    }
  }

  // 2. Soft rib-knit sweater pattern
  const [knitCanvas, knitCtx] = makeCanvas(128);
  knitCtx.fillStyle = '#808080';
  knitCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    knitCtx.fillStyle = x % 8 === 0 ? '#969696' : '#6c6c6c';
    knitCtx.fillRect(x, 0, 2, 128);
  }
  for (let y = 0; y < 128; y += 4) {
    knitCtx.fillStyle = 'rgba(255,255,255,0.08)';
    knitCtx.fillRect(0, y, 128, 1);
  }

  // 3. Fine pebbled leather
  const [leatherCanvas, leatherCtx] = makeCanvas(128);
  leatherCtx.fillStyle = '#808080';
  leatherCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 650; i++) {
    const x = (i * 53) % 128;
    const y = (i * 97) % 128;
    const shade = 112 + (i % 34);
    leatherCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    leatherCtx.beginPath();
    leatherCtx.arc(x, y, 1.4, 0, Math.PI * 2);
    leatherCtx.fill();
  }

  // 4. Subtle skin micro-roughness (prevents plastic specular highlight)
  const [skinCanvas, skinCtx] = makeCanvas(128);
  skinCtx.fillStyle = '#9e9e9e';
  skinCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const x = (i * 41) % 128;
    const y = (i * 73) % 128;
    const v = 148 + (i % 24);
    skinCtx.fillStyle = `rgb(${v},${v},${v})`;
    skinCtx.fillRect(x, y, 2, 2);
  }

  // 5. Brushed mineral / travertine walkway texture
  const [stoneCanvas, stoneCtx] = makeCanvas(256);
  stoneCtx.fillStyle = '#848484';
  stoneCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = (i * 67) % 256;
    const y = (i * 113) % 256;
    const w = 4 + (i % 14);
    const v = 118 + (i % 30);
    stoneCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    stoneCtx.fillRect(x, y, w, 2);
  }

  // 6. Soft radial particle sprite
  const [moteCanvas, moteCtx] = makeCanvas(64);
  const grad = moteCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 252, 248, 1)');
  grad.addColorStop(0.35, 'rgba(255, 246, 240, 0.65)');
  grad.addColorStop(1, 'rgba(255, 246, 240, 0)');
  moteCtx.fillStyle = grad;
  moteCtx.fillRect(0, 0, 64, 64);

  cachedCanvases = {
    woolCanvas,
    knitCanvas,
    leatherCanvas,
    skinCanvas,
    stoneCanvas,
    moteCanvas,
  };
  return cachedCanvases;
}

/**
 * Generates lightweight procedural PBR bump, roughness, and particle textures
 * once on cached offscreen canvases so materials stay instant across visits.
 */
export function createCrossroadsTextures(): CrossroadsTextureSet {
  const { woolCanvas, knitCanvas, leatherCanvas, skinCanvas, stoneCanvas, moteCanvas } =
    getOrBuildProceduralCanvases();

  const woolBump = configureRepeatTexture(woolCanvas, 6, 6);
  const knitBump = configureRepeatTexture(knitCanvas, 5, 5);
  const leatherBump = configureRepeatTexture(leatherCanvas, 4, 4);
  const skinRoughness = configureRepeatTexture(skinCanvas, 3, 3);
  const stoneBump = configureRepeatTexture(stoneCanvas, 8, 8);

  const softMote = new THREE.CanvasTexture(moteCanvas);
  softMote.needsUpdate = true;

  return {
    woolBump,
    knitBump,
    leatherBump,
    skinRoughness,
    stoneBump,
    softMote,
    dispose: () => {
      woolBump.dispose();
      knitBump.dispose();
      leatherBump.dispose();
      skinRoughness.dispose();
      stoneBump.dispose();
      softMote.dispose();
    },
  };
}
