import type Phaser from 'phaser'
import { InkColor } from '../typography'

/**
 * 程序化披麻皴法山水与古松亭台绘制器 (shan-shui-inf 技术路线)
 *
 * 零外置素材，使用确定性伪随机 + 1D FBM 分形噪声实时生成：
 * - 层叠墨山与阴坡披麻皴笔触 (drawCunfaMountains)
 * - 苍劲曲干与横点苔松针古松 (drawInkPineTree)
 * - 飞檐凉亭剪影 (drawInkPavilion)
 * - 远水乌篷孤舟 (drawInkBoat)
 *
 * 既可作为 WebGL Shader 背景的前景矢量点缀，也可在 Canvas2D 环境独立撑起整幅水墨画卷。
 */

export interface CunfaMountainOptions {
  seed?: number
  baseY: number
  amplitude: number
  frequency: number
  fillAlpha: number
  strokeAlpha: number
  cunfaLength?: number
}

export interface ShanshuiAccentOptions {
  /** 随机种子，不同场景可固定不同画卷构图 */
  seed?: number
  /** 整体浓度系数：battle 场景偏淡(0.45)，title/scroll 偏浓(0.85~1.0) */
  intensity?: number
  /** 是否绘制山峦皴法层 */
  includeMountains?: boolean
  /** 是否绘制古松、凉亭与远舟点缀 */
  includeAccents?: boolean
  /** 渲染层级，默认 0 */
  depth?: number
}

/** 确定性 PRNG (mulberry32)，保证同一场景构图稳定 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createNoise1D(seed: number): (x: number) => number {
  const rand = createSeededRandom(seed)
  const table = new Float32Array(256)
  for (let i = 0; i < 256; i++) table[i] = rand()
  return (x: number) => {
    const xi = Math.floor(x) & 255
    const xf = x - Math.floor(x)
    const u = xf * xf * (3 - 2 * xf)
    return table[xi] + (table[(xi + 1) & 255] - table[xi]) * u
  }
}

function fbm1D(noise: (x: number) => number, x: number, octaves = 4): number {
  let value = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    value += amp * noise(x * freq)
    freq *= 2.04
    amp *= 0.48
  }
  return value
}

/**
 * 绘制一层程序化山峦 + 阴坡披麻皴法纹理
 */
export function drawCunfaMountains(
  g: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
  options: CunfaMountainOptions
): Array<[number, number]> {
  const {
    seed = 2026,
    baseY,
    amplitude,
    frequency,
    fillAlpha,
    strokeAlpha,
    cunfaLength = 22
  } = options

  const noise = createNoise1D(seed)
  const step = 16
  const points: Array<[number, number]> = []

  for (let x = 0; x <= width + step; x += step) {
    const n = fbm1D(noise, x * frequency, 4)
    const ridge = Math.pow(n, 1.35) * amplitude
    points.push([Math.round(x), Math.round(baseY - ridge)])
  }

  // 1. 山体淡墨填底
  g.fillStyle(InkColor.ink, fillAlpha)
  g.beginPath()
  g.moveTo(0, height)
  for (const [px, py] of points) {
    g.lineTo(px, py)
  }
  g.lineTo(width, height)
  g.closePath()
  g.fillPath()

  // 2. 山脊焦墨勾线
  g.lineStyle(1.3, InkColor.ink, strokeAlpha)
  g.beginPath()
  points.forEach(([px, py], idx) => {
    if (idx === 0) g.moveTo(px, py)
    else g.lineTo(px, py)
  })
  g.strokePath()

  // 3. 阴坡披麻皴斜笔纹理
  g.lineStyle(1, InkColor.ink, strokeAlpha * 0.48)
  for (let i = 2; i < points.length - 2; i += 2) {
    const [px, py] = points[i]
    const slope = points[i + 1][1] - points[i - 1][1]
    if (slope > -2) {
      const len = Math.round(10 + ((Math.sin(px * 0.045 + seed) + 1) * 0.5) * cunfaLength)
      g.lineBetween(px, py + 2, Math.round(px - 8 + slope * 0.4), py + len)
    }
  }

  return points
}

/**
 * 绘制一株水墨迎客古松（曲干 + 横斜枝桠 + 横点苔松针群）
 */
export function drawInkPineTree(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  scale = 1,
  seed = 101,
  alpha = 0.28
): void {
  const rand = createSeededRandom(seed)
  const rx = Math.round(x)
  const ry = Math.round(y)
  const lean = Math.round((rand() - 0.5) * 16 * scale)
  const trunkH = Math.round(44 * scale)

  // 曲干（两段折线逼近苍劲笔意）
  const midX = Math.round(rx + lean * 0.45)
  const midY = Math.round(ry - trunkH * 0.52)
  const topX = Math.round(rx + lean)
  const topY = Math.round(ry - trunkH)

  g.lineStyle(Math.max(1.5, 2.8 * scale), InkColor.inkStrong, alpha)
  g.lineBetween(rx, ry, midX, midY)
  g.lineBetween(midX, midY, topX, topY)

  // 枝桠与扁平松针墨团
  const branchCount = 3 + Math.floor(rand() * 2)
  for (let i = 0; i < branchCount; i++) {
    const t = 0.42 + (i / branchCount) * 0.56
    const bx = Math.round(rx + lean * t)
    const by = Math.round(ry - trunkH * t)
    const dir = i % 2 === 0 ? 1 : -1
    const bLen = Math.round((13 + rand() * 11) * scale * dir)
    const tipX = bx + bLen
    const tipY = Math.round(by + (rand() - 0.35) * 4 * scale)

    g.lineStyle(Math.max(1, 1.4 * scale), InkColor.ink, alpha * 0.9)
    g.lineBetween(bx, by, tipX, tipY)

    // 横点苔松针群
    g.fillStyle(InkColor.ink, alpha * 0.78)
    for (let k = 0; k < 5; k++) {
      const nx = Math.round(tipX + (rand() - 0.5) * 14 * scale)
      const ny = Math.round(tipY + (rand() - 0.5) * 5 * scale)
      const nw = Math.max(4, Math.round((10 + rand() * 7) * scale))
      const nh = Math.max(2, Math.round((3.4 + rand() * 2) * scale))
      g.fillEllipse(nx, ny, nw, nh)
    }
  }
}

/**
 * 绘制远山飞檐凉亭剪影
 */
export function drawInkPavilion(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  scale = 1,
  alpha = 0.26
): void {
  const rx = Math.round(x)
  const ry = Math.round(y)
  const s = scale

  g.fillStyle(InkColor.ink, alpha * 0.85)
  // 下层飞檐
  g.fillTriangle(
    Math.round(rx - 18 * s), Math.round(ry - 18 * s),
    rx, Math.round(ry - 27 * s),
    Math.round(rx + 18 * s), Math.round(ry - 18 * s)
  )
  // 上层攒尖顶
  g.fillTriangle(
    Math.round(rx - 12 * s), Math.round(ry - 25 * s),
    rx, Math.round(ry - 35 * s),
    Math.round(rx + 12 * s), Math.round(ry - 25 * s)
  )

  // 亭柱与台基
  g.lineStyle(Math.max(1, 1.4 * s), InkColor.inkStrong, alpha)
  g.lineBetween(Math.round(rx - 8 * s), Math.round(ry - 18 * s), Math.round(rx - 8 * s), ry)
  g.lineBetween(Math.round(rx + 8 * s), Math.round(ry - 18 * s), Math.round(rx + 8 * s), ry)
  g.lineBetween(Math.round(rx - 13 * s), ry, Math.round(rx + 13 * s), ry)
}

/**
 * 绘制湖面乌篷孤舟与微澜
 */
export function drawInkBoat(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  alpha = 0.28
): void {
  const rx = Math.round(x)
  const ry = Math.round(y)

  g.fillStyle(InkColor.ink, alpha)
  g.fillEllipse(rx, ry, 34, 6)
  // 船篷
  g.fillCircle(rx - 3, ry - 3, 5)
  // 淡墨水纹
  g.lineStyle(1, InkColor.ink, alpha * 0.45)
  g.lineBetween(rx - 28, ry + 6, rx + 26, ry + 6)
  g.lineBetween(rx - 16, ry + 10, rx + 18, ry + 10)
}

/**
 * 一键为场景叠加程序化水墨皴法山峦 + 古松 + 亭台 + 远舟点缀
 */
export function drawShanshuiAccents(
  scene: Phaser.Scene,
  options: ShanshuiAccentOptions = {}
): Phaser.GameObjects.Graphics {
  const {
    seed = 2026,
    intensity = 0.65,
    includeMountains = true,
    includeAccents = true,
    depth = 0
  } = options

  const w = Math.round(scene.cameras?.main?.width || 1280)
  const h = Math.round(scene.cameras?.main?.height || 720)
  const g = scene.add.graphics()
  g.setDepth(depth)

  let midPts: Array<[number, number]> = []

  if (includeMountains) {
    // 远山层（极淡墨 + 轻皴）
    drawCunfaMountains(g, w, h, {
      seed: seed + 11,
      baseY: Math.round(h - 125),
      amplitude: 105,
      frequency: 0.0028,
      fillAlpha: 0.026 * intensity,
      strokeAlpha: 0.09 * intensity,
      cunfaLength: 16
    })

    // 近岭层（披麻皴更清晰）
    midPts = drawCunfaMountains(g, w, h, {
      seed: seed + 73,
      baseY: Math.round(h - 62),
      amplitude: 74,
      frequency: 0.0041,
      fillAlpha: 0.042 * intensity,
      strokeAlpha: 0.14 * intensity,
      cunfaLength: 24
    })
  }

  if (includeAccents) {
    const pickY = (ratioX: number, fallbackOffset: number): number => {
      if (midPts.length > 0) {
        const idx = Math.min(midPts.length - 1, Math.max(0, Math.floor(midPts.length * ratioX)))
        return midPts[idx][1] + 4
      }
      return Math.round(h - fallbackOffset)
    }

    // 左右山脊点缀迎客古松
    drawInkPineTree(g, w * 0.09, pickY(0.09, 86), 0.95, seed + 201, 0.24 * intensity)
    drawInkPineTree(g, w * 0.14, pickY(0.14, 72), 0.72, seed + 209, 0.19 * intensity)
    drawInkPineTree(g, w * 0.91, pickY(0.91, 90), 1.0, seed + 307, 0.24 * intensity)

    // 远峰点缀一座飞檐凉亭
    drawInkPavilion(g, w * 0.83, pickY(0.83, 108), 0.85, 0.22 * intensity)

    // 远水汀渚与孤舟
    drawInkBoat(g, w * 0.74, h - 24, 0.24 * intensity)
    g.lineStyle(1, InkColor.ink, 0.06 * intensity)
    g.lineBetween(72, h - 32, 310, h - 32)
    g.lineBetween(w - 340, h - 20, w - 88, h - 20)
  }

  return g
}
