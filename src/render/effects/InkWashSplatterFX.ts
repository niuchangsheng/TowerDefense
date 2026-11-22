import type Phaser from 'phaser'
import { WuXing } from '@/types'
import { InkColor, INK_WUXING } from '../typography'

/**
 * 宣纸流体水墨晕染视效引擎 (inkwash 技术路线)
 *
 * 零外置素材，在 Phaser 场景中以原生 Graphics + 非线性缓动模拟生宣吸水扩散：
 * - 不规则 18 顶点墨滴轮廓（模拟纸张毛细纤维各向异性渗透）
 * - 外扩渐淡的同时在边缘沉淀深色「水痕边 (Capillary drying edge)」
 * - 支持单色战法泼墨 (playSkillInkBloom) 与五行相生双色对冲晕染 (playDualInkReactionWash)
 */

export interface InkWashSplatterOptions {
  /** 墨色（十六进制） */
  colorHex?: number
  /** 最终晕染半径（像素） */
  maxRadius?: number
  /** 峰值透明度 */
  alpha?: number
  /** 晕染总时长（毫秒） */
  durationMs?: number
  /** 渲染层级（默认 8，处于地面之上、血条/印章之下） */
  depth?: number
  /** 是否附带周围飞溅微墨点 */
  withDroplets?: boolean
}

/** 五行对应的国画矿物水墨主色 */
const WUXING_WASH_COLOR: Record<WuXing, number> = {
  metal: 0x54616b, // 黛银
  wood:  0x486b42, // 石绿
  water: 0x2e5875, // 花青
  fire:  0xa83226, // 朱砂
  earth: 0x946224  // 赭石
}

/**
 * 在指定坐标播放一次宣纸水墨湿晕扩散动画
 */
export function playInkWashSplatter(
  scene: Phaser.Scene,
  x: number,
  y: number,
  options: InkWashSplatterOptions = {}
): Phaser.GameObjects.Graphics | null {
  if (!scene?.add?.graphics) return null

  const {
    colorHex = InkColor.ink,
    maxRadius = 46,
    alpha = 0.28,
    durationMs = 580,
    depth = 8,
    withDroplets = true
  } = options

  const cx = Math.round(x)
  const cy = Math.round(y)
  const g = scene.add.graphics()
  g.setDepth(depth)

  // 生成 18 个不规则毛细纤维顶点半径因子
  const vertexCount = 18
  const factors: number[] = []
  const angles: number[] = []
  for (let i = 0; i < vertexCount; i++) {
    angles.push((i / vertexCount) * Math.PI * 2)
    factors.push(0.76 + Math.random() * 0.44)
  }

  // 生成 4~6 颗飞溅微墨点
  const droplets: Array<{ angle: number; dist: number; r: number }> = []
  if (withDroplets) {
    const dropCount = 4 + Math.floor(Math.random() * 3)
    for (let i = 0; i < dropCount; i++) {
      droplets.push({
        angle: Math.random() * Math.PI * 2,
        dist: maxRadius * (0.85 + Math.random() * 0.55),
        r: 1.8 + Math.random() * 2.6
      })
    }
  }

  const drawFrame = (progress: number): void => {
    if (!g.scene) return
    g.clear()

    // 非线性生宣吸水扩散曲线（前期快扩，后期受纸纤维阻力变缓）
    const easeOut = 1 - Math.pow(1 - progress, 2.4)
    const curR = Math.max(6, maxRadius * (0.22 + 0.78 * easeOut))
    const fade = progress < 0.25 ? progress / 0.25 : 1 - (progress - 0.25) / 0.75
    const fillAlpha = Math.max(0, alpha * fade)

    if (fillAlpha <= 0.005) return

    // 1. 内部湿晕主体
    g.fillStyle(colorHex, fillAlpha)
    g.beginPath()
    for (let i = 0; i < vertexCount; i++) {
      const r = curR * factors[i]
      const px = cx + Math.cos(angles[i]) * r
      const py = cy + Math.sin(angles[i]) * r
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
    g.fillPath()

    // 2. 墨滴边缘沉淀「水痕边」(progress > 0.35 时显现)
    if (progress > 0.32) {
      const rimAlpha = Math.max(0, fillAlpha * 1.45 * Math.min(1, (progress - 0.32) / 0.3))
      g.lineStyle(1.4, colorHex, Math.min(0.65, rimAlpha))
      g.beginPath()
      for (let i = 0; i < vertexCount; i++) {
        const r = curR * factors[i]
        const px = cx + Math.cos(angles[i]) * r
        const py = cy + Math.sin(angles[i]) * r
        if (i === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      }
      g.closePath()
      g.strokePath()
    }

    // 3. 外沿飞溅微墨点
    if (droplets.length > 0) {
      g.fillStyle(colorHex, Math.min(0.55, fillAlpha * 1.5))
      for (const d of droplets) {
        const dx = cx + Math.cos(d.angle) * d.dist * easeOut
        const dy = cy + Math.sin(d.angle) * d.dist * easeOut
        g.fillCircle(dx, dy, d.r * (1 - progress * 0.35))
      }
    }
  }

  // 立即绘制首帧
  drawFrame(0.08)

  if (scene.tweens?.addCounter) {
    const tween = scene.tweens.addCounter({
      from: 0.08,
      to: 1,
      duration: durationMs,
      ease: 'Linear',
      onUpdate: (tw) => {
        drawFrame(tw.getValue() ?? 1)
      },
      onComplete: () => {
        if (g.scene) g.destroy()
      }
    })
    scene.events?.once('shutdown', () => {
      tween?.stop()
      if (g.scene) g.destroy()
    })
  } else {
    // 测试环境无 tweens 时自动销毁防泄漏
    g.destroy()
  }

  return g
}

/**
 * 五行相生反应专用：双色矿物水墨对冲晕染
 * 两团相生五行墨晕在目标位置左右错位爆开并渗透融合。
 */
export function playDualInkReactionWash(
  scene: Phaser.Scene,
  x: number,
  y: number,
  firstEl: WuXing,
  secondEl: WuXing,
  scale = 1
): void {
  const colorA = WUXING_WASH_COLOR[firstEl] ?? INK_WUXING[firstEl]?.border ?? InkColor.ink
  const colorB = WUXING_WASH_COLOR[secondEl] ?? INK_WUXING[secondEl]?.border ?? InkColor.cinnabar
  const offset = Math.round(14 * scale)

  playInkWashSplatter(scene, x - offset, y, {
    colorHex: colorA,
    maxRadius: Math.round(48 * scale),
    alpha: 0.30,
    durationMs: 620,
    depth: 8,
    withDroplets: true
  })

  playInkWashSplatter(scene, x + offset, y + Math.round(4 * scale), {
    colorHex: colorB,
    maxRadius: Math.round(52 * scale),
    alpha: 0.32,
    durationMs: 660,
    depth: 8,
    withDroplets: true
  })
}

/**
 * 武将战法/大招发动专用：单色五行墨韵绽放
 */
export function playSkillInkBloom(
  scene: Phaser.Scene,
  x: number,
  y: number,
  wuXing: WuXing,
  intensity: 'normal' | 'ultimate' = 'normal'
): void {
  const color = WUXING_WASH_COLOR[wuXing] ?? InkColor.ink
  const isUlt = intensity === 'ultimate'

  playInkWashSplatter(scene, x, y, {
    colorHex: color,
    maxRadius: isUlt ? 92 : 54,
    alpha: isUlt ? 0.36 : 0.24,
    durationMs: isUlt ? 820 : 540,
    depth: 8,
    withDroplets: true
  })
}
