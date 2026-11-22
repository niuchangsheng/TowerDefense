import type Phaser from 'phaser'
import { WeatherType } from '@/types/militarySituation'

/**
 * 纯 GLSL 实时水墨山水背景着色器 (Leonxlnx/shanshui 技术路线)
 *
 * 零外置贴图，利用 5 层 FBM 分形噪声在 GPU 端 60fps 实时演算：
 * - 四层焦墨崖壁与淡墨渐隐山体
 * - 翻涌流动云海（随动态天时平滑调整浓度）
 * - 湖面波纹倒影与远空振翅飞鸟
 * - 宣纸纤维微噪与四角淡墨晕染
 *
 * 若运行环境非 WebGL（Canvas2D 或无头测试环境），自动安全降级返回 null，
 * 由 ProceduralCunfaPainter 接管静态/半动态水墨山水绘制。
 */

export const SHANSHUI_SHADER_KEY = 'wuxing_shanshui_ink_bg'

export type ShanshuiPreset = 'title' | 'battle' | 'scroll'

export interface ShanshuiShaderOptions {
  /** 视觉浓度预设：title 最浓郁、scroll 适中、battle 最克制不抢战局前景 */
  preset?: ShanshuiPreset
  /** 渲染层级，默认 0（与原 drawPaperBackground 对齐） */
  depth?: number
}

export interface ShanshuiShaderHandle {
  shader: Phaser.GameObjects.Shader
  setWeatherMood: (weather: WeatherType) => void
  destroy: () => void
}

const PRESET_PARAMS: Record<ShanshuiPreset, { mist: number; ink: number; water: number }> = {
  title:  { mist: 0.58, ink: 0.52, water: 0.65 },
  scroll: { mist: 0.62, ink: 0.36, water: 0.50 },
  battle: { mist: 0.68, ink: 0.24, water: 0.42 }
}

const WEATHER_MODIFIERS: Record<WeatherType, { mist: number; ink: number; water: number }> = {
  clear: { mist: 0.0,  ink: 0.0,  water: 0.0 },
  fog:   { mist: 0.28, ink: -0.05, water: -0.15 },
  rain:  { mist: 0.14, ink: 0.12, water: 0.55 },
  sun:   { mist: -0.18, ink: -0.04, water: -0.1 },
  wind:  { mist: 0.08, ink: 0.04, water: 0.45 }
}

export const SHANSHUI_FRAGMENT_SHADER = `
precision mediump float;

uniform float time;
uniform vec2 resolution;
uniform float uMist;
uniform float uInk;
uniform float uWater;

varying vec2 fragCoord;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.03;
    a *= 0.5;
  }
  return v;
}

float ridge(float x, float seed, float freq) {
  float n = fbm(vec2(x * freq + seed, seed * 0.37));
  float r = 1.0 - abs(n * 2.0 - 1.0);
  return pow(r, 1.6);
}

void main(void) {
  vec2 uv = gl_FragCoord.xy / max(resolution, vec2(1.0));
  float aspect = resolution.x / max(resolution.y, 1.0);
  float t = time;

  // 澄心堂宣纸底色 (#e8e0cf = 0.910, 0.878, 0.812)
  float grain = (noise(uv * resolution * 0.32) - 0.5) * 0.025;
  vec3 paper = mix(vec3(0.922, 0.890, 0.824), vec3(0.895, 0.858, 0.785), 1.0 - uv.y) + grain;
  vec3 col = paper;

  // 远天微红烟日晕
  vec2 sunPos = vec2(0.80, 0.82);
  float dSun = length((uv - sunPos) * vec2(aspect, 1.0));
  col = mix(col, vec3(0.76, 0.36, 0.28), smoothstep(0.085, 0.062, dSun) * 0.16 * uInk);

  // 下方 22% 为淡墨水波倒影区
  float waterLine = 0.22;
  bool isWater = uv.y < waterLine;
  vec2 sampleUv = uv;
  if (isWater) {
    float depth = (waterLine - uv.y) / waterLine;
    float ripple = sin(uv.y * 120.0 - t * 2.2 * uWater + noise(vec2(uv.x * 14.0, t * 0.4)) * 3.5) * 0.006 * depth;
    sampleUv.y = waterLine + (waterLine - uv.y) * 1.1;
    sampleUv.x += ripple;
  }

  // 三层远近水墨山峰 + 层间流云
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float shift = t * (0.003 + fi * 0.0025);
    float baseH = 0.52 - fi * 0.09;
    float amp = 0.22 - fi * 0.03;
    float h = baseH + ridge(sampleUv.x + shift, fi * 7.3 + 2.1, 2.0 + fi * 0.75) * amp - 0.13;

    if (sampleUv.y < h) {
      float distFromRidge = h - sampleUv.y;
      float rim = exp(-distFromRidge * 40.0);
      float tex = fbm(vec2((sampleUv.x + shift) * (16.0 + fi * 5.0), sampleUv.y * 24.0));
      float inkStrength = (0.16 + fi * 0.13) * uInk;
      float fadeBase = smoothstep(0.0, 0.20, distFromRidge);
      float alpha = clamp(inkStrength * (1.0 - fadeBase * 0.62) + rim * 0.16 * uInk + (tex - 0.5) * 0.09 * uInk, 0.0, 0.72);
      vec3 mountainInk = mix(vec3(0.24, 0.25, 0.24), vec3(0.14, 0.14, 0.13), fi / 2.0);
      col = mix(col, mountainInk, alpha);
    }

    float cloudBand = exp(-pow((sampleUv.y - (baseH - 0.08)) * 9.0, 2.0));
    float cloudNoise = fbm(vec2(sampleUv.x * 3.2 - t * (0.032 + fi * 0.012), sampleUv.y * 4.5 + fi * 2.7));
    float cloudAlpha = smoothstep(0.38, 0.78, cloudNoise) * cloudBand * uMist * 0.75;
    col = mix(col, paper * 1.02, clamp(cloudAlpha, 0.0, 0.78));
  }

  // 湖面淡墨柔化
  if (isWater) {
    float depth = (waterLine - uv.y) / waterLine;
    col = mix(col, paper * 0.98, 0.45 + depth * 0.30);
  }

  // 远空极简飞鸟
  if (!isWater) {
    for (int b = 0; b < 3; b++) {
      float fb = float(b);
      vec2 bp = vec2(fract(0.18 + fb * 0.075 + t * 0.018), 0.76 + sin(t * 1.1 + fb * 1.8) * 0.02 + fb * 0.014);
      vec2 d = (uv - bp) * vec2(aspect, 1.0);
      float flap = sin(t * 7.0 + fb * 2.2) * 0.004;
      float wing = abs(d.y - abs(d.x) * (0.35 + flap * 38.0));
      if (abs(d.x) < 0.011 && wing < 0.0018) {
        col = mix(col, vec3(0.18, 0.17, 0.15), 0.55 * uInk);
      }
    }
  }

  gl_FragColor = vec4(col, 1.0);
}
`

/**
 * 为当前场景挂载纯 GLSL 实时水墨山水背景。
 * 若运行在非 WebGL 环境或测试 mock 环境中，自动安全返回 null。
 */
export function createShanshuiShaderBackground(
  scene: Phaser.Scene,
  options: ShanshuiShaderOptions = {}
): ShanshuiShaderHandle | null {
  const { preset = 'scroll', depth = 0 } = options

  // 仅在 WebGL 渲染器 (type === 2) 且 BaseShader 与 scene.add.shader 可用时启用
  const PhaserRuntime = (globalThis as any).Phaser
  const BaseShaderCtor = PhaserRuntime?.Display?.BaseShader
  const isWebGL = scene?.game?.renderer?.type === 2
  if (!isWebGL || typeof scene?.add?.shader !== 'function' || !BaseShaderCtor) {
    return null
  }

  const baseParams = PRESET_PARAMS[preset]
  const w = Math.round(scene.cameras?.main?.width || 1280)
  const h = Math.round(scene.cameras?.main?.height || 720)

  try {
    const baseShader = new BaseShaderCtor(SHANSHUI_SHADER_KEY, SHANSHUI_FRAGMENT_SHADER, undefined, {
      uMist: { type: '1f', value: baseParams.mist },
      uInk: { type: '1f', value: baseParams.ink },
      uWater: { type: '1f', value: baseParams.water }
    })

    const shader = scene.add.shader(baseShader, Math.round(w / 2), Math.round(h / 2), w, h)
    shader.setDepth(depth)
    shader.setScrollFactor(0)

    const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

    const setWeatherMood = (weather: WeatherType): void => {
      const mod = WEATHER_MODIFIERS[weather] ?? WEATHER_MODIFIERS.clear
      const targetMist = clamp(baseParams.mist + mod.mist, 0.15, 0.95)
      const targetInk = clamp(baseParams.ink + mod.ink, 0.15, 0.85)
      const targetWater = clamp(baseParams.water + mod.water, 0.15, 1.5)
      shader.setUniform('uMist.value', targetMist)
      shader.setUniform('uInk.value', targetInk)
      shader.setUniform('uWater.value', targetWater)
    }

    const destroy = (): void => {
      if (shader && shader.scene) {
        shader.destroy()
      }
    }

    scene.events?.once('shutdown', destroy)
    return { shader, setWeatherMood, destroy }
  } catch {
    // 某些驱动/低配 WebGL1 环境若不支持，安全降级由 ProceduralCunfaPainter 兜底
    return null
  }
}
