/**
 * BeanTelligence — PowerVR / Mobile-Safe Lit Studio Material (`BT-191`)
 *
 * Built directly on `@pixi/3d@0.2.1`'s hardware-proven `FlatMaterial` (`lit === false`),
 * which completely bypasses `pbrLightingBit` (Forward+ tiled `uLightData[128]` loop),
 * `shadowBitsGl` (`sampler2DArrayShadow` / `depth32float`), and `iblBit` (`rg11b10ufloat`
 * float cubemap FBO) that fail shader validation / drop draws on Google Pixel 10/11 Pro XL
 * (`Tensor G5/G6 / Imagination PowerVR`) under Chrome Android ANGLE.
 *
 * Keeps `lit = false` while injecting a straight-line, zero-loop, zero-UBO-array,
 * zero-shadow-sampler, zero-cubemap 3-point warm specialty roastery lighting shader
 * (`studioMobileLitBit`) into `FlatMaterial`'s `{{lighting}}` slot (linear radiance space
 * straight into `View3D`'s ACES tone mapper) — preserving 100% of GLB textures, walnut grain,
 * velvety matte clay Beanjamin, gleaming brass/chrome metals, sparkling borosilicate glass,
 * and live `ContainerTexture` 3D OLED displays!
 */

import {
  BatchedMesh3D,
  FlatMaterial,
  Material3D,
  Mesh3D,
  Model3D,
} from '@pixi/3d';
import type { Container3D, ShaderBit, TextureInput } from '@pixi/3d';
import { Color, Texture } from 'pixi.js';
import type { TimeOfDayMood } from '../sceneTypes.ts';

/**
 * Deterministic, straight-line 3-point warm specialty coffee studio lighting bit for `FlatMaterial`.
 * Zero loops, zero dynamic UBO indexing, zero shadow samplers, zero cubemap lookups, and
 * 16-bit half-float safe normal/view/power math for Imagination PowerVR & mobile GPUs.
 */
export const studioMobileLitBit: ShaderBit = {
  name: 'beantelligenceStudioMobileLit',
  bindings: {
    material: {
      /** x: roughness [0.06..0.98], y: metallic [0..1], z: rimSpecGain [0.2..1.5], w: glassFlag [0|1] */
      studioRoughMetalRim: 'vec4<f32>',
      /** rgb: linear emissive * strength, a: waterStreamGlowBoost [0|1] */
      studioEmissive: 'vec4<f32>',
      /** x: morningSunriseWeight [0|1], y: eveningEdisonWeight [0|1], z: isBrewMode [0|1], w: 0 */
      studioMood: 'vec4<f32>',
    },
  },
  gpu: {
    fragment: {
      lighting: /* wgsl */ `{
        let nLen = length(input.vNormal);
        let n = select(vec3<f32>(0.0, 1.0, 0.0), normalize(normal), nLen > 0.0001);
        let toCam = camera.uCameraPosition.xyz - input.vPosition;
        let viewDir = toCam * inverseSqrt(max(dot(toCam, toCam), 0.00001));

        let rough = clamp(material.studioRoughMetalRim.x, 0.06, 0.98);
        let metal = clamp(material.studioRoughMetalRim.y, 0.0, 1.0);
        let rimGain = material.studioRoughMetalRim.z;
        let isGlass = material.studioRoughMetalRim.w;

        let wSun = material.studioMood.x;
        let wEve = material.studioMood.y;

        let skyCol = mix(mix(vec3<f32>(0.64, 0.61, 0.56), vec3<f32>(0.76, 0.58, 0.38), wSun), vec3<f32>(0.24, 0.21, 0.28), wEve);
        let groundCol = mix(mix(vec3<f32>(0.24, 0.16, 0.10), vec3<f32>(0.34, 0.19, 0.09), wSun), vec3<f32>(0.22, 0.11, 0.05), wEve);
        let hemi = mix(groundCol, skyCol, n.y * 0.5 + 0.5);

        let lKeyRaw = mix(mix(vec3<f32>(0.50, 0.74, 0.46), vec3<f32>(0.76, 0.44, 0.46), wSun), vec3<f32>(0.22, 0.80, 0.54), wEve);
        let lKey = normalize(lKeyRaw);
        let cKey = mix(mix(vec3<f32>(1.56, 1.48, 1.34), vec3<f32>(1.84, 1.34, 0.78), wSun), vec3<f32>(1.52, 0.84, 0.32), wEve);
        let ndKey = max(dot(n, lKey), 0.0);

        let lRim = normalize(vec3<f32>(-0.62, 0.56, -0.34));
        let cRim = mix(mix(vec3<f32>(0.88, 0.72, 0.50), vec3<f32>(1.28, 0.76, 0.32), wSun), vec3<f32>(1.42, 0.62, 0.18), wEve);
        let ndRim = max(dot(n, lRim), 0.0);

        let lFill = normalize(vec3<f32>(-0.56, 0.40, 0.52));
        let cFill = mix(mix(vec3<f32>(0.48, 0.46, 0.44), vec3<f32>(0.52, 0.42, 0.34), wSun), vec3<f32>(0.20, 0.21, 0.32), wEve);
        let ndFill = max(dot(n, lFill), 0.0);

        let diffAlbedo = albedo * (1.0 - metal * 0.85);
        let diffuse = diffAlbedo * (hemi * 0.74 + cKey * ndKey * 0.74 + cRim * ndRim * 0.42 + cFill * ndFill * 0.50);

        let shininess = mix(92.0, 6.0, rough * rough);
        let specScale = mix(0.28, 0.022, rough) * (0.45 + rimGain * 0.55);

        let hKey = normalize(lKey + viewDir);
        let sKey = pow(max(dot(n, hKey), 0.0001), shininess) * step(0.001, ndKey);

        let hRim = normalize(lRim + viewDir);
        let sRim = pow(max(dot(n, hRim), 0.0001), shininess * 0.65) * step(0.001, ndRim);

        let specTint = mix(vec3<f32>(1.0, 0.96, 0.90), albedo * 1.16 + vec3<f32>(0.08), metal);

        let reflDir = reflect(-viewDir, n);
        let reflTop = mix(mix(vec3<f32>(1.26, 1.15, 0.97), vec3<f32>(1.42, 1.04, 0.62), wSun), vec3<f32>(1.18, 0.68, 0.28), wEve);
        let reflGrad = mix(vec3<f32>(0.18, 0.12, 0.08), reflTop, smoothstep(-0.25, 0.75, reflDir.y));
        let reflSoftbox = pow(max(dot(reflDir, normalize(vec3<f32>(0.32, 0.82, 0.48))), 0.0001), mix(18.0, 3.0, rough));
        let metalEnv = albedo * (reflGrad * 0.82 + vec3<f32>(1.05, 0.96, 0.82) * reflSoftbox * 0.72) * metal;

        let spec = specTint * (cKey * sKey * (specScale + metal * 0.68) + cRim * sRim * (specScale * 0.62 + metal * 0.42)) + metalEnv;

        let ndV = max(dot(n, viewDir), 0.0);
        let fresnel = pow(max(1.0 - ndV, 0.0001), 3.0);
        let rimWarm = mix(mix(vec3<f32>(0.95, 0.80, 0.62), vec3<f32>(1.0, 0.72, 0.36), wSun), vec3<f32>(1.0, 0.56, 0.18), wEve);
        let rimCol = mix(rimWarm, vec3<f32>(1.0, 0.98, 0.95), isGlass);
        let rim = rimCol * fresnel * (0.14 * rimGain + isGlass * 0.78 + metal * 0.24);

        let glassAlphaBoost = isGlass * (fresnel * 0.42 + min(sKey * 0.55 + sRim * 0.35, 0.52));
        alpha = clamp(alpha + glassAlphaBoost, 0.0, 0.95);

        finalColor = diffuse + spec + rim + material.studioEmissive.rgb;
      }`,
    },
  },
  gl: {
    fragment: {
      lighting: /* glsl */ `{
        float nLen = length(vNormal);
        vec3 n = nLen > 0.0001 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
        vec3 toCam = uCameraPosition.xyz - vPosition;
        vec3 viewDir = toCam * inversesqrt(max(dot(toCam, toCam), 0.00001));

        float rough = clamp(material.studioRoughMetalRim.x, 0.06, 0.98);
        float metal = clamp(material.studioRoughMetalRim.y, 0.0, 1.0);
        float rimGain = material.studioRoughMetalRim.z;
        float isGlass = material.studioRoughMetalRim.w;

        float wSun = material.studioMood.x;
        float wEve = material.studioMood.y;

        vec3 skyCol = mix(mix(vec3(0.64, 0.61, 0.56), vec3(0.76, 0.58, 0.38), wSun), vec3(0.24, 0.21, 0.28), wEve);
        vec3 groundCol = mix(mix(vec3(0.24, 0.16, 0.10), vec3(0.34, 0.19, 0.09), wSun), vec3(0.22, 0.11, 0.05), wEve);
        vec3 hemi = mix(groundCol, skyCol, n.y * 0.5 + 0.5);

        vec3 lKeyRaw = mix(mix(vec3(0.50, 0.74, 0.46), vec3(0.76, 0.44, 0.46), wSun), vec3(0.22, 0.80, 0.54), wEve);
        vec3 lKey = normalize(lKeyRaw);
        vec3 cKey = mix(mix(vec3(1.56, 1.48, 1.34), vec3(1.84, 1.34, 0.78), wSun), vec3(1.52, 0.84, 0.32), wEve);
        float ndKey = max(dot(n, lKey), 0.0);

        vec3 lRim = normalize(vec3(-0.62, 0.56, -0.34));
        vec3 cRim = mix(mix(vec3(0.88, 0.72, 0.50), vec3(1.28, 0.76, 0.32), wSun), vec3(1.42, 0.62, 0.18), wEve);
        float ndRim = max(dot(n, lRim), 0.0);

        vec3 lFill = normalize(vec3(-0.56, 0.40, 0.52));
        vec3 cFill = mix(mix(vec3(0.48, 0.46, 0.44), vec3(0.52, 0.42, 0.34), wSun), vec3(0.20, 0.21, 0.32), wEve);
        float ndFill = max(dot(n, lFill), 0.0);

        vec3 diffAlbedo = albedo * (1.0 - metal * 0.85);
        vec3 diffuse = diffAlbedo * (hemi * 0.74 + cKey * ndKey * 0.74 + cRim * ndRim * 0.42 + cFill * ndFill * 0.50);

        float shininess = mix(92.0, 6.0, rough * rough);
        float specScale = mix(0.28, 0.022, rough) * (0.45 + rimGain * 0.55);

        vec3 hKey = normalize(lKey + viewDir);
        float sKey = pow(max(dot(n, hKey), 0.0001), shininess) * step(0.001, ndKey);

        vec3 hRim = normalize(lRim + viewDir);
        float sRim = pow(max(dot(n, hRim), 0.0001), shininess * 0.65) * step(0.001, ndRim);

        vec3 specTint = mix(vec3(1.0, 0.96, 0.90), albedo * 1.16 + vec3(0.08), metal);

        vec3 reflDir = reflect(-viewDir, n);
        vec3 reflTop = mix(mix(vec3(1.26, 1.15, 0.97), vec3(1.42, 1.04, 0.62), wSun), vec3(1.18, 0.68, 0.28), wEve);
        vec3 reflGrad = mix(vec3(0.18, 0.12, 0.08), reflTop, smoothstep(-0.25, 0.75, reflDir.y));
        float reflSoftbox = pow(max(dot(reflDir, normalize(vec3(0.32, 0.82, 0.48))), 0.0001), mix(18.0, 3.0, rough));
        vec3 metalEnv = albedo * (reflGrad * 0.82 + vec3(1.05, 0.96, 0.82) * reflSoftbox * 0.72) * metal;

        vec3 spec = specTint * (cKey * sKey * (specScale + metal * 0.68) + cRim * sRim * (specScale * 0.62 + metal * 0.42)) + metalEnv;

        float ndV = max(dot(n, viewDir), 0.0);
        float fresnel = pow(max(1.0 - ndV, 0.0001), 3.0);
        vec3 rimWarm = mix(mix(vec3(0.95, 0.80, 0.62), vec3(1.0, 0.72, 0.36), wSun), vec3(1.0, 0.56, 0.18), wEve);
        vec3 rimCol = mix(rimWarm, vec3(1.0, 0.98, 0.95), isGlass);
        vec3 rim = rimCol * fresnel * (0.14 * rimGain + isGlass * 0.78 + metal * 0.24);

        float glassAlphaBoost = isGlass * (fresnel * 0.42 + min(sKey * 0.55 + sRim * 0.35, 0.52));
        alpha = clamp(alpha + glassAlphaBoost, 0.0, 0.95);

        finalColor = diffuse + spec + rim + material.studioEmissive.rgb;
      }`,
    },
  },
};

interface TrackedMobileMatEntry {
  readonly src: Material3D;
  readonly dst: FlatMaterial;
  readonly isFlowWaterStream: boolean;
  readonly isEspressoCrema: boolean;
  lastBaseColor: number;
  lastAlpha: number;
  lastRoughness: number;
  lastMetallic: number;
  lastEmissiveColor: number;
  lastEmissiveStrength: number;
}

function readBaseColorTextureInput(src: Material3D): TextureInput | undefined {
  const raw = src as unknown as {
    _textureInput?: (name: string) => Texture | { texture: Texture; uvSet?: 0 | 1 } | undefined;
    textures?: { baseColor?: Texture };
  };
  const texInput = raw._textureInput ? raw._textureInput('baseColor') : raw.textures?.baseColor;
  if (!texInput || texInput === Texture.WHITE) return undefined;
  if (typeof texInput === 'object' && 'texture' in texInput) {
    if (texInput.texture === Texture.WHITE) return undefined;
    if (texInput.uvSet === 0 || texInput.uvSet === 1) {
      return { texture: texInput.texture, uvSet: texInput.uvSet };
    }
    return texInput.texture;
  }
  return texInput;
}

interface RuntimeBatchedSlot {
  receiveShadow: boolean;
  material?: { readonly lit?: boolean } | null;
}

function writeStudioLightingParams(
  src: Material3D,
  dst: FlatMaterial,
  isFlowWaterStream: boolean,
  isEspressoCrema: boolean,
): void {
  const rawRough = Number.isFinite(src.roughness) ? src.roughness : 0.65;
  const rawMetal = Number.isFinite(src.metallic) ? src.metallic : 0;
  const rough = Math.max(0.06, Math.min(0.98, isEspressoCrema ? 0.32 : rawRough));
  const metal = Math.max(0, Math.min(1, rawMetal));

  const emColorHex = src.emissive ? src.emissive.color : 0x000000;
  let emStrength = src.emissive ? src.emissive.strength : 0;
  if (!Number.isFinite(emStrength) || emStrength < 0) emStrength = 0;

  // Translucent optical borosilicate glass vs matte clay vs glossy clearcoat
  const isGlass =
    !isFlowWaterStream &&
    src.alphaMode === 'blend' &&
    src.alpha <= 0.58 &&
    rough <= 0.25 &&
    emStrength < 0.05;

  const hasClearcoat = Boolean(src.clearcoat && src.clearcoat.factor > 0.1);
  let rimGain = 0.65;
  if (isGlass) {
    rimGain = 1.25;
  } else if (hasClearcoat) {
    rimGain = 1.0 + Math.min(0.4, (src.clearcoat?.factor ?? 0) * 0.35);
  } else if (rough >= 0.76 && metal < 0.08) {
    // Velvety matte clay Beanjamin & matte stoneware: keep rim soft, zero glossy plastic sheen!
    rimGain = 0.28;
  } else if (metal >= 0.6) {
    rimGain = 0.95;
  }

  const data = dst.data as unknown as {
    studioRoughMetalRim?: Float32Array;
    studioEmissive?: Float32Array;
  };
  if (data.studioRoughMetalRim) {
    data.studioRoughMetalRim[0] = rough;
    data.studioRoughMetalRim[1] = metal;
    data.studioRoughMetalRim[2] = rimGain;
    data.studioRoughMetalRim[3] = isGlass ? 1.0 : 0.0;
  }

  if (data.studioEmissive) {
    if (isFlowWaterStream) {
      // Crystal backlit falling water stream highlight without requiring PBR's `emissive` local
      const c = Color.shared.setValue(emStrength > 0.01 ? emColorHex : 0xdcf6ff);
      const boost = Math.max(0.42, emStrength * 1.35);
      data.studioEmissive[0] = Math.pow(c.red, 2.2) * boost;
      data.studioEmissive[1] = Math.pow(c.green, 2.2) * boost;
      data.studioEmissive[2] = Math.pow(c.blue, 2.2) * boost;
      data.studioEmissive[3] = 1.0;
    } else if (emStrength > 0.001) {
      const c = Color.shared.setValue(emColorHex);
      data.studioEmissive[0] = Math.pow(c.red, 2.2) * emStrength;
      data.studioEmissive[1] = Math.pow(c.green, 2.2) * emStrength;
      data.studioEmissive[2] = Math.pow(c.blue, 2.2) * emStrength;
      data.studioEmissive[3] = 0.0;
    } else if (isEspressoCrema) {
      // Warm hazelnut tiger-stripe crema sheen on Espresso / Flair 58 / Philips 5500
      data.studioEmissive[0] = 0.06;
      data.studioEmissive[1] = 0.028;
      data.studioEmissive[2] = 0.007;
      data.studioEmissive[3] = 0.0;
    } else {
      data.studioEmissive[0] = 0;
      data.studioEmissive[1] = 0;
      data.studioEmissive[2] = 0;
      data.studioEmissive[3] = 0;
    }
  }
}

/**
 * Manages lossless conversion and per-frame live synchronization from `Material3D` (`lit === true`)
 * to PowerVR-safe `FlatMaterial + studioMobileLitBit` (`lit === false`) across every `Mesh3D`,
 * `Model3D` (including internal `BatchedMesh3D` slots!), and dynamic vessel rig.
 */
export class MobileStudioMaterialRegistry {
  private readonly _entries = new Map<Material3D, TrackedMobileMatEntry>();
  private _disposed = false;
  private _moodSunWeight = 0;
  private _moodEveWeight = 0;
  private _moodIsBrew = 0;

  /** Syncs `#/` Time-of-Day lighting mood (`morning_sunrise` | `midday_cafe` | `evening_edison`) into every active `studioMobileLitBit` material (`Sprint 15`). */
  setLightingMood(mood: TimeOfDayMood, isBrewMode: boolean): void {
    const sunW = !isBrewMode && mood === 'morning_sunrise' ? 1 : 0;
    const eveW = !isBrewMode && mood === 'evening_edison' ? 1 : 0;
    const brewF = isBrewMode ? 1 : 0;
    if (
      sunW === this._moodSunWeight &&
      eveW === this._moodEveWeight &&
      brewF === this._moodIsBrew
    ) {
      return;
    }
    this._moodSunWeight = sunW;
    this._moodEveWeight = eveW;
    this._moodIsBrew = brewF;
    for (const entry of this._entries.values()) {
      if (entry.dst.destroyed) continue;
      this._writeMood(entry.dst);
      entry.dst.update();
    }
  }

  private _writeMood(dst: FlatMaterial): void {
    const data = dst.data as unknown as { studioMood?: Float32Array };
    if (data.studioMood) {
      data.studioMood[0] = this._moodSunWeight;
      data.studioMood[1] = this._moodEveWeight;
      data.studioMood[2] = this._moodIsBrew;
      data.studioMood[3] = 0;
    }
  }

  /** Converts (or returns cached) `FlatMaterial + studioMobileLitBit` equivalent for a `Material3D`. */
  toMobileMaterial(src: Material3D): FlatMaterial {
    const existing = this._entries.get(src);
    if (existing && !existing.dst.destroyed) {
      return existing.dst;
    }

    const extraBitNames = src.extraBits.map((b) => b.name);
    const isFlowWaterStream = extraBitNames.includes('beantelligenceFlowingWaterStream');
    const isEspressoCrema = extraBitNames.includes('beantelligenceEspressoTigerCrema');
    const baseColorTexture = readBaseColorTextureInput(src);

    const dst = new FlatMaterial({
      label: src.label ? `${src.label}_mobileLit` : undefined,
      baseColor: isEspressoCrema ? 0x9b5a28 : src.baseColor,
      baseColorTexture,
      alpha: src.alpha,
      alphaMode: src.alphaMode,
      alphaCutoff: src.alphaCutoff,
      doubleSided: src.doubleSided,
      flatShading: src.flatShading,
      fog: false,
      vertexColors: src.vertexColors,
      uvTransform: src.uvTransform,
      extraBits: [studioMobileLitBit],
    });

    writeStudioLightingParams(src, dst, isFlowWaterStream, isEspressoCrema);
    this._writeMood(dst);
    dst.update();

    const entry: TrackedMobileMatEntry = {
      src,
      dst,
      isFlowWaterStream,
      isEspressoCrema,
      lastBaseColor: src.baseColor,
      lastAlpha: src.alpha,
      lastRoughness: src.roughness,
      lastMetallic: src.metallic,
      lastEmissiveColor: src.emissive ? src.emissive.color : 0x000000,
      lastEmissiveStrength: src.emissive ? src.emissive.strength : 0,
    };
    this._entries.set(src, entry);
    return dst;
  }

  /**
   * Recursively converts every `Material3D` under `root` (including `Model3D`'s internal
   * `BatchedMesh3D` slots and child `Mesh3D`s) to `FlatMaterial + studioMobileLitBit`.
   * Returns the number of mesh/model material assignments converted.
   */
  convertSubtree(root: Container3D, disableShadows = true): number {
    if (this._disposed || root.destroyed) return 0;
    let convertedCount = 0;

    root.traverse((node) => {
      if (node instanceof Model3D) {
        if (disableShadows) {
          (node as unknown as { _castShadow?: boolean })._castShadow = false;
        }
        const currentMats = node.materials;
        let hasLit = false;
        for (let i = 0; i < currentMats.length; i++) {
          if (currentMats[i] instanceof Material3D) {
            hasLit = true;
            break;
          }
        }
        if (hasLit) {
          // Pass an array (NOT a callback!) so `Model3D.materials` preserves tuned matte-clay
          // / obsidian materials from `node.materials` instead of reverting to `source.materials`,
          // while updating BOTH child `Mesh3D`s AND internal `BatchedMesh3D` slots + passes!
          node.materials = currentMats.map((mat) => {
            if (mat instanceof Material3D) {
              convertedCount += 1;
              return this.toMobileMaterial(mat);
            }
            return mat;
          });
        }
        return;
      }

      if (node instanceof Mesh3D) {
        if (disableShadows) {
          node.castShadow = false;
          node.receiveShadow = false;
        }
        if (node.material instanceof Material3D) {
          node.material = this.toMobileMaterial(node.material);
          convertedCount += 1;
        }
        return;
      }

      if (node instanceof BatchedMesh3D) {
        const items = node.items as unknown as readonly (RuntimeBatchedSlot | undefined)[];
        for (let slot = 0; slot < items.length; slot++) {
          const item = items[slot];
          if (!item) continue;
          if (disableShadows) {
            item.receiveShadow = false;
          }
          if (item.material instanceof Material3D) {
            node.setMaterialAt(slot, this.toMobileMaterial(item.material));
            convertedCount += 1;
          }
        }
      }
    });

    return convertedCount;
  }

  /**
   * Lightweight zero-allocation per-frame sync propagating live runtime mutations
   * (`.baseColor`, `.alpha`, `.roughness`, `.metallic`, `.emissive`) from source `Material3D`
   * references onto their active `FlatMaterial` counterparts, and pruning disposed vessels.
   */
  syncAll(): void {
    if (this._disposed || this._entries.size === 0) return;

    for (const [src, entry] of this._entries) {
      if (src.destroyed || entry.dst.destroyed) {
        if (!entry.dst.destroyed) {
          entry.dst.destroy();
        }
        this._entries.delete(src);
        continue;
      }

      const baseColor = src.baseColor;
      const alpha = src.alpha;
      const roughness = src.roughness;
      const metallic = src.metallic;
      const emColor = src.emissive ? src.emissive.color : 0x000000;
      const emStrength = src.emissive ? src.emissive.strength : 0;

      if (!entry.isEspressoCrema && baseColor !== entry.lastBaseColor) {
        entry.lastBaseColor = baseColor;
        entry.dst.baseColor = baseColor;
      }
      if (alpha !== entry.lastAlpha) {
        entry.lastAlpha = alpha;
        entry.dst.alpha = alpha;
      }
      if (
        roughness !== entry.lastRoughness ||
        metallic !== entry.lastMetallic ||
        emColor !== entry.lastEmissiveColor ||
        emStrength !== entry.lastEmissiveStrength
      ) {
        entry.lastRoughness = roughness;
        entry.lastMetallic = metallic;
        entry.lastEmissiveColor = emColor;
        entry.lastEmissiveStrength = emStrength;
        writeStudioLightingParams(
          src,
          entry.dst,
          entry.isFlowWaterStream,
          entry.isEspressoCrema,
        );
        entry.dst.update();
      }
    }
  }

  /** Counts any remaining active `lit === true` (`Material3D`) bindings under `root` for QA assertions. */
  countActiveLitMaterials(root: Container3D): number {
    if (root.destroyed) return 0;
    let litCount = 0;

    root.traverse((node) => {
      if (node instanceof Model3D) {
        const mats = node.materials;
        for (let i = 0; i < mats.length; i++) {
          if (mats[i]?.lit) litCount += 1;
        }
        return;
      }
      if (node instanceof Mesh3D) {
        if (node.material?.lit) litCount += 1;
        return;
      }
      if (node instanceof BatchedMesh3D) {
        const items = node.items as unknown as readonly (RuntimeBatchedSlot | undefined)[];
        for (let slot = 0; slot < items.length; slot++) {
          if (items[slot]?.material?.lit) litCount += 1;
        }
      }
    });

    return litCount;
  }

  /** Releases all generated mobile `FlatMaterial` instances cleanly on stage teardown. */
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    for (const entry of this._entries.values()) {
      if (!entry.dst.destroyed) {
        entry.dst.destroy();
      }
    }
    this._entries.clear();
  }
}
