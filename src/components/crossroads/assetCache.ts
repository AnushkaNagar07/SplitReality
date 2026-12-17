import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export interface CrossroadsQualityProfile {
  rendererName: string;
  isIntegratedGpu: boolean;
  isLowPower: boolean;
  pixelRatio: number;
  terrainSegs: number;
  shadowRes: number;
  enableBloom: boolean;
  maxAnisotropy: number;
  pollenCount: number;
  routeMoteCount: number;
}

const INTEGRATED_GPU_RE =
  /intel|uhd|iris|hd graphics|radeon\s*\(tm\)\s*graphics|vega|swiftshader|llvmpipe|microsoft basic/i;

export function detectCrossroadsQuality(
  renderer: THREE.WebGLRenderer,
  viewportWidth: number
): CrossroadsQualityProfile {
  let rendererName = 'unknown';
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'unknown');
    }
  } catch {
    // Ignore blocked extension queries
  }

  const isMobile = viewportWidth < 768;
  const lowCores =
    typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
  const isIntegratedGpu = INTEGRATED_GPU_RE.test(rendererName);
  const isLowPower = isMobile || lowCores || isIntegratedGpu;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  return {
    rendererName,
    isIntegratedGpu,
    isLowPower,
    pixelRatio: Math.min(dpr, isLowPower ? 1.25 : 1.5),
    terrainSegs: isLowPower ? 184 : 224,
    shadowRes: isLowPower ? 1024 : 1536,
    enableBloom: !isLowPower,
    maxAnisotropy: Math.min(isLowPower ? 4 : 8, renderer.capabilities.getMaxAnisotropy()),
    pollenCount: isLowPower ? 16 : 30,
    routeMoteCount: isLowPower ? 8 : 14,
  };
}

const imagePromiseCache = new Map<string, Promise<HTMLImageElement>>();
const decodedImageCache = new Map<string, HTMLImageElement>();

function loadDecodedImage(url: string): Promise<HTMLImageElement> {
  let promise = imagePromiseCache.get(url);
  if (!promise) {
    promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = async () => {
        try {
          if (typeof img.decode === 'function') {
            await img.decode();
          }
        } catch {
          // Safe fallback if decode rejects on already-decoded image
        }
        decodedImageCache.set(url, img);
        resolve(img);
      };
      img.onerror = () => reject(new Error(`Failed to load texture image: ${url}`));
      img.src = url;
    }).catch((err) => {
      imagePromiseCache.delete(url);
      throw err;
    });
    imagePromiseCache.set(url, promise);
  }
  return promise;
}

export interface CachedTextureOptions {
  srgb: boolean;
  repeat?: boolean;
  anisotropy: number;
  onReady?: () => void;
}

/**
 * Creates a Three.js Texture backed by a persistently cached decoded HTMLImageElement.
 * Leaves `tex.image` unset until decoded (matching native Three.js TextureLoader) so
 * WebGL2 never allocates an immutable 1x1 texStorage2D lock before the full image arrives,
 * then attaches cached images synchronously across StrictMode and Return mounts.
 */
export function loadCachedTexture(url: string, opts: CachedTextureOptions): THREE.Texture {
  const cachedImg = decodedImageCache.get(url);
  const tex = new THREE.Texture(cachedImg);
  tex.wrapS = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = opts.anisotropy;
  tex.generateMipmaps = true;
  if (opts.srgb) tex.colorSpace = THREE.SRGBColorSpace;

  if (cachedImg) {
    tex.needsUpdate = true;
    opts.onReady?.();
    return tex;
  }

  let disposed = false;
  const origDispose = tex.dispose.bind(tex);
  tex.dispose = () => {
    disposed = true;
    origDispose();
  };

  loadDecodedImage(url)
    .then((img) => {
      if (disposed) return;
      tex.image = img;
      tex.needsUpdate = true;
      opts.onReady?.();
    })
    .catch(() => {
      // Preserve clean fallback without crashing scene
    });

  return tex;
}

interface CachedHdrPayload {
  data: Float32Array | Uint16Array;
  width: number;
  height: number;
  type: THREE.TextureDataType;
}

const hdrCache = new Map<string, Promise<CachedHdrPayload>>();

/**
 * Fetches and parses an `.hdr` environment file once per session so StrictMode
 * remounts and Return-to-Crossroads navigations reuse the decoded float buffer
 * without repeating network or RGBE parsing overhead.
 */
export function loadCachedHdrTexture(url: string): Promise<THREE.DataTexture> {
  let promise = hdrCache.get(url);
  if (!promise) {
    promise = new RGBELoader()
      .setDataType(THREE.HalfFloatType)
      .loadAsync(url)
      .then((hdrTex) => {
        const img = hdrTex.image as {
          data: Float32Array | Uint16Array;
          width: number;
          height: number;
        };
        const payload: CachedHdrPayload = {
          data: img.data,
          width: img.width,
          height: img.height,
          type: hdrTex.type,
        };
        hdrTex.dispose();
        return payload;
      })
      .catch((err) => {
        hdrCache.delete(url);
        throw err;
      });
    hdrCache.set(url, promise);
  }

  return promise.then((payload) => {
    const dt = new THREE.DataTexture(
      payload.data,
      payload.width,
      payload.height,
      THREE.RGBAFormat,
      payload.type
    );
    dt.mapping = THREE.EquirectangularReflectionMapping;
    dt.magFilter = THREE.LinearFilter;
    dt.minFilter = THREE.LinearFilter;
    dt.needsUpdate = true;
    return dt;
  });
}
