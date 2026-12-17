import * as THREE from 'three';
import type { RoadSystemHandle } from './RoadSystem';
import { loadCachedTexture } from './assetCache';
import { getTerrainHeight, queryNearestRoad } from './terrainHeight';

export interface TerrainSystemHandle {
  update: (elapsed: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

interface CachedTerrainBuffers {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  index: Uint16Array | Uint32Array;
}

const terrainGeometryCache = new Map<string, CachedTerrainBuffers>();

function getOrBuildTerrainGeometry(
  terrainSegs: number,
  roadSamples: Array<{ x: number; y: number; z: number; halfW?: number }>,
  cacheKey: string
): THREE.BufferGeometry {
  let cached = terrainGeometryCache.get(cacheKey);
  if (!cached) {
    const tempGeo = new THREE.PlaneGeometry(118, 118, terrainSegs, terrainSegs);
    tempGeo.rotateX(-Math.PI / 2);

    const posAttr = tempGeo.getAttribute('position') as THREE.BufferAttribute;
    const vColors = new Float32Array(posAttr.count * 3);

    // Soft natural sage-green & muted olive palette
    const deepSage = new THREE.Color('#82946A');
    const midSage = new THREE.Color('#91A47B');
    const airySage = new THREE.Color('#A3B18A');
    const crestHighlight = new THREE.Color('#B5BF98');
    const tmpColor = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = getTerrainHeight(x, z, roadSamples);
      posAttr.setY(i, y);

      const { dist, halfW } = queryNearestRoad(x, z, roadSamples);
      const vergeBlend = 1 - THREE.MathUtils.smoothstep(dist, halfW * 0.9, halfW * 2.5);
      const elev = THREE.MathUtils.clamp(y / 1.48, 0, 1);
      const sunwardBias = THREE.MathUtils.clamp((-x * 0.04 - z * 0.03) * 0.5 + 0.5, 0, 1);

      tmpColor.copy(deepSage).lerp(midSage, THREE.MathUtils.smoothstep(elev, 0.0, 0.35));
      tmpColor.lerp(airySage, THREE.MathUtils.smoothstep(elev, 0.25, 0.72));
      tmpColor.lerp(crestHighlight, Math.pow(elev * 0.78 + sunwardBias * 0.22 * elev, 1.15) * 0.85);
      tmpColor.lerp(midSage, vergeBlend * 0.32);

      vColors[i * 3] = tmpColor.r;
      vColors[i * 3 + 1] = tmpColor.g;
      vColors[i * 3 + 2] = tmpColor.b;
    }
    tempGeo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
    tempGeo.computeVertexNormals();

    cached = {
      positions: new Float32Array(posAttr.array as Float32Array),
      normals: new Float32Array((tempGeo.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array),
      uvs: new Float32Array((tempGeo.getAttribute('uv') as THREE.BufferAttribute).array as Float32Array),
      colors: vColors,
      index:
        tempGeo.index!.array instanceof Uint32Array
          ? new Uint32Array(tempGeo.index!.array)
          : new Uint16Array(tempGeo.index!.array),
    };
    terrainGeometryCache.set(cacheKey, cached);
    tempGeo.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(cached.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(cached.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(cached.uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(cached.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(cached.index, 1));
  return geo;
}

/**
 * Builds Stage 3.5 minimalist terrain with:
 * - Soft sage-green & muted olive palette (#82946A, #91A47B, #A3B18A, #B5BF98)
 * - Adaptive smooth rolling hills (176x176 discrete / 128x128 integrated) & cached vertex buffers
 * - Dual-scale fine ground micro-texture eliminating blur/stretching
 * - 1024px SDF + screen-space derivative (fwidth) antialiasing for jagged-free curved borders
 * - Shader-based flowing pastel reality path illumination & subtle dimming of inactive paths
 */
export function createTerrainSystem(
  scene: THREE.Scene,
  roadSamples: Array<{ x: number; y: number; z: number; halfW?: number }>,
  isLowPower: boolean,
  roadSystem: RoadSystemHandle,
  maxAnisotropy = 8,
  terrainSegsOverride?: number
): TerrainSystemHandle {
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  const loadGrassTex = (file: string, srgb: boolean) => {
    const tex = loadCachedTexture(`/assets/environment/grass/${file}`, {
      srgb,
      repeat: true,
      anisotropy: isLowPower ? Math.min(4, maxAnisotropy) : Math.min(8, maxAnisotropy),
    });
    disposableTex.push(tex);
    return tex;
  };

  const grassDiff = loadGrassTex('grass_ground_diff_1k.jpg', true);
  const grassNor = loadGrassTex('grass_ground_nor_gl_1k.jpg', false);
  const grassArm = loadGrassTex('grass_ground_arm_1k.jpg', false);

  const terrainSegs = terrainSegsOverride ?? (isLowPower ? 128 : 176);
  const cacheKey = `${terrainSegs}:${roadSystem.entries.length}`;
  const terrainGeo = getOrBuildTerrainGeometry(terrainSegs, roadSamples, cacheKey);

  const terrainMat = new THREE.MeshStandardMaterial({
    map: grassDiff,
    normalMap: grassNor,
    normalScale: new THREE.Vector2(0.45, 0.45),
    aoMap: grassArm,
    aoMapIntensity: 0.36,
    roughnessMap: grassArm,
    roughness: 0.93,
    metalness: 0.0,
    vertexColors: true,
    transparent: true,
    depthWrite: true,
  });

  terrainMat.onBeforeCompile = (shader) => {
    const ru = roadSystem.sharedUniforms;
    shader.uniforms.uRoadMaskTex = ru.uRoadMaskTex;
    shader.uniforms.uBranchWeightTex = ru.uBranchWeightTex;
    shader.uniforms.uFieldBounds = ru.uFieldBounds;
    shader.uniforms.uGravelDiff = ru.uGravelDiff;
    shader.uniforms.uGravelNor = ru.uGravelNor;
    shader.uniforms.uGravelArm = ru.uGravelArm;
    shader.uniforms.uSandColor = ru.uSandColor;
    shader.uniforms.uPathColor0 = ru.uPathColor0;
    shader.uniforms.uPathColor1 = ru.uPathColor1;
    shader.uniforms.uPathColor2 = ru.uPathColor2;
    shader.uniforms.uPathColor3 = ru.uPathColor3;
    shader.uniforms.uHoverWeights = ru.uHoverWeights;
    shader.uniforms.uFlowHead = ru.uFlowHead;
    shader.uniforms.uEnterDim = ru.uEnterDim;
    shader.uniforms.uTime = ru.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMeadowWorldPos;
         varying vec3 vWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vMeadowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vWorldNormal = normalize(mat3(modelMatrix) * normal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMeadowWorldPos;
         varying vec3 vWorldNormal;
         uniform sampler2D uRoadMaskTex;
         uniform sampler2D uBranchWeightTex;
         uniform vec4 uFieldBounds;
         uniform sampler2D uGravelDiff;
         uniform sampler2D uGravelNor;
         uniform sampler2D uGravelArm;
         uniform vec3 uSandColor;
         uniform vec3 uPathColor0;
         uniform vec3 uPathColor1;
         uniform vec3 uPathColor2;
         uniform vec3 uPathColor3;
         uniform vec4 uHoverWeights;
         uniform vec4 uFlowHead;
         uniform float uEnterDim;
         uniform float uTime;`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
           // Crisp dual-scale rotated turf micro-sampling preventing stretch/blur while neutralizing yellow soil tints
           vec2 turfUvA = vMeadowWorldPos.xz * 1.32;
           vec2 turfUvB = vec2(
             vMeadowWorldPos.x * 0.80 - vMeadowWorldPos.z * 0.60,
             vMeadowWorldPos.x * 0.60 + vMeadowWorldPos.z * 0.80
           ) * 1.93 + vec2(0.29, 0.63);
           float turfMix = 0.5 + 0.5 * sin(vMeadowWorldPos.x * 0.42 + cos(vMeadowWorldPos.z * 0.37) * 1.5);
           vec3 tDiff = mix(texture2D(map, turfUvA).rgb, texture2D(map, turfUvB).rgb, turfMix);
           float grassLuma = dot(tDiff, vec3(0.299, 0.587, 0.114));
           float fineTurfGrain = mix(0.86, 1.14, clamp(grassLuma * 1.35, 0.0, 1.0));
           float softWave = sin(vMeadowWorldPos.x * 0.28 + 0.4) * cos(vMeadowWorldPos.z * 0.25 - 0.5);
           float organicShade = mix(0.93, 1.08, clamp(softWave * 0.5 + 0.5, 0.0, 1.0));
           diffuseColor.rgb *= fineTurfGrain * organicShade;
         #endif`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Subtle golden crest highlights and muted sage shading in terrain depressions
         vec3 sunSlopeDir = normalize(vec3(-0.74, 0.34, -0.58));
         float slopeSun = clamp(dot(normalize(vWorldNormal), sunSlopeDir) * 0.5 + 0.5, 0.0, 1.0);
         float elevFactor = smoothstep(0.18, 1.38, vMeadowWorldPos.y);
         diffuseColor.rgb = mix(
           diffuseColor.rgb * vec3(0.92, 0.95, 0.96),
           diffuseColor.rgb * vec3(1.10, 1.08, 0.92),
           slopeSun * elevFactor * 0.48
         );

         float srRoadBlend = 0.0;
         vec2 srGravelUv = vMeadowWorldPos.xz * 1.52;
         vec2 srGravelUvRot = vec2(
           vMeadowWorldPos.x * 0.80 - vMeadowWorldPos.z * 0.60,
           vMeadowWorldPos.x * 0.60 + vMeadowWorldPos.z * 0.80
         ) * 2.21 + vec2(0.37, 0.71);
         float srTexMix = 0.5 + 0.5 * sin(vMeadowWorldPos.x * 0.65 + cos(vMeadowWorldPos.z * 0.55) * 1.8);
         vec3 srBranchColor = vec3(1.0);
         float srSandMix = 0.0;
         float srRoadProgress = 0.0;
         vec4 srBranchWeights = vec4(0.0);

         vec2 srFieldUv = vec2(
           (vMeadowWorldPos.x - uFieldBounds.x) / uFieldBounds.z,
           (vMeadowWorldPos.z - uFieldBounds.y) / uFieldBounds.w
         );
         if (srFieldUv.x >= 0.0 && srFieldUv.x <= 1.0 && srFieldUv.y >= 0.0 && srFieldUv.y <= 1.0) {
           vec4 maskData = texture2D(uRoadMaskTex, srFieldUv);
           vec4 rawWeights = texture2D(uBranchWeightTex, srFieldUv);
           float signedDist = (0.5 - maskData.r) * 2.4;

           vec3 gDiffA = texture2D(uGravelDiff, srGravelUv).rgb;
           vec3 gDiffB = texture2D(uGravelDiff, srGravelUvRot).rgb;
           float pebbleLuma = dot(mix(gDiffA, gDiffB, srTexMix), vec3(0.299, 0.587, 0.114));
           float fineGrit = fract(sin(dot(floor(vMeadowWorldPos.xz * 32.0), vec2(12.9898, 78.233))) * 43758.5453);

           // Smooth organic irregularity free from diagonal pixel stair-stepping via fwidth AA
           float organicWobble =
             sin(vMeadowWorldPos.x * 1.65 + vMeadowWorldPos.z * 1.35) * 0.028 +
             cos(vMeadowWorldPos.x * 3.4 - vMeadowWorldPos.z * 3.1) * 0.014 +
             (pebbleLuma - 0.5) * 0.026;
           float perturbedDist = signedDist + organicWobble;
           float edgeAA = max(0.032, fwidth(perturbedDist) * 1.35);
           float endFade = 1.0 - smoothstep(0.92, 1.0, maskData.b);
           srRoadBlend = (1.0 - smoothstep(-edgeAA - 0.022, edgeAA + 0.022, perturbedDist)) * endFade;
           float vergeWear = (1.0 - smoothstep(0.02, 0.24, perturbedDist)) * (1.0 - srRoadBlend) * endFade;

           float wSum = max(rawWeights.r + rawWeights.g + rawWeights.b + rawWeights.a, 0.0001);
           srBranchWeights = rawWeights / wSum;
           srBranchColor = srBranchWeights.r * uPathColor0
                         + srBranchWeights.g * uPathColor1
                         + srBranchWeights.b * uPathColor2
                         + srBranchWeights.a * uPathColor3;
           srSandMix = maskData.g;
           srRoadProgress = maskData.b;

           vec3 roadTint = mix(uSandColor, srBranchColor, srSandMix);
           float pebbleContrast = mix(0.87, 1.11, clamp(pebbleLuma * 1.35, 0.0, 1.0)) * (0.95 + fineGrit * 0.10);
           vec3 gravelAlbedo = roadTint * pebbleContrast;

           // Slightly dim inactive paths on hover, and dim them further when entering a chosen reality
           float maxActive = max(max(uHoverWeights.x, uHoverWeights.y), max(uHoverWeights.z, uHoverWeights.w));
           float thisActive = dot(srBranchWeights, uHoverWeights);
           float dimStrength = mix(0.22, 0.56, uEnterDim);
           float dimFactor = 1.0 - maxActive * (1.0 - thisActive) * smoothstep(0.06, 0.24, srSandMix) * dimStrength;
           gravelAlbedo *= dimFactor;

           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.46, 0.34), vergeWear * 0.22);
           diffuseColor.rgb = mix(diffuseColor.rgb, gravelAlbedo, srRoadBlend);
         }

         // Distance-based color & aerial blending seamlessly merging hills into panoramic foothills
         float horizonDist = length(vec2(vMeadowWorldPos.x * 0.78, max(0.0, -vMeadowWorldPos.z + 2.0)));
         float rimWarm = smoothstep(18.0, 40.0, horizonDist);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.40, 0.22), rimWarm * 0.52);
         diffuseColor.a *= 1.0 - smoothstep(26.0, 48.0, horizonDist);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         if (srRoadBlend > 0.001) {
           float gRoughA = texture2D(uGravelArm, srGravelUv).g;
           float gRoughB = texture2D(uGravelArm, srGravelUvRot).g;
           float gravelRough = clamp(mix(gRoughA, gRoughB, srTexMix) * 1.04, 0.66, 0.96);
           roughnessFactor = mix(roughnessFactor, gravelRough, srRoadBlend);
         }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
           vec2 turfNorUvA = vMeadowWorldPos.xz * 1.32;
           vec2 turfNorUvB = vec2(
             vMeadowWorldPos.x * 0.80 - vMeadowWorldPos.z * 0.60,
             vMeadowWorldPos.x * 0.60 + vMeadowWorldPos.z * 0.80
           ) * 1.93 + vec2(0.29, 0.63);
           float turfNorMix = 0.5 + 0.5 * sin(vMeadowWorldPos.x * 0.42 + cos(vMeadowWorldPos.z * 0.37) * 1.5);
           vec3 tNor = normalize(mix(
             texture2D(normalMap, turfNorUvA).xyz * 2.0 - 1.0,
             texture2D(normalMap, turfNorUvB).xyz * 2.0 - 1.0,
             turfNorMix
           ));
           tNor.xy *= normalScale;
           if (srRoadBlend > 0.001) {
             vec3 gNorA = texture2D(uGravelNor, srGravelUv).xyz * 2.0 - 1.0;
             vec3 gNorB = texture2D(uGravelNor, srGravelUvRot).xyz * 2.0 - 1.0;
             vec3 gNor = normalize(mix(gNorA, gNorB, srTexMix));
             gNor.xy *= 0.85;
             tNor = normalize(mix(tNor, gNor, srRoadBlend));
           }
           normal = normalize( tbn * tNor );
         #endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         if (srRoadBlend > 0.001) {
           float thisActive = dot(srBranchWeights, uHoverWeights);
           if (thisActive > 0.002) {
             float head = dot(srBranchWeights, uFlowHead);
             float t = srRoadProgress;
             // Travelling glow starting cleanly ahead of feet and moving to the horizon
             float trailReveal = 1.0 - smoothstep(head - 0.14, head + 0.015, t);
             float waveDist = abs(t - head);
             float leadingCrest = exp(-(waveDist * waveDist) / (2.0 * 0.055 * 0.055)) * smoothstep(0.0, 0.07, head);
             float horizonFade = 1.0 - smoothstep(0.84, 0.99, t);
             float footStart = smoothstep(-0.45, 0.15, -vMeadowWorldPos.z + 0.35);
             float breathe = 0.92 + 0.08 * sin(uTime * 2.2 - t * 6.0);
             vec3 pastelGlow = mix(srBranchColor, vec3(1.0, 0.98, 0.94), 0.30);
             float glowStrength = (trailReveal * 0.24 * breathe + leadingCrest * 0.44)
                                * thisActive * horizonFade * footStart * srRoadBlend;
             totalEmissiveRadiance += pastelGlow * glowStrength * 0.56;
           }
         }`
      );
  };
  terrainMat.customProgramCacheKey = () => 'splitreality-stage35-meadow-v1';

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.renderOrder = 0;
  scene.add(terrainMesh);
  disposableGeos.push(terrainGeo);
  disposableMats.push(terrainMat);

  return {
    update: () => {},
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTex.forEach((t) => t.dispose());
    },
  };
}
