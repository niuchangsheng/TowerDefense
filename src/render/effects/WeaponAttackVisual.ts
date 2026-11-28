import type Phaser from 'phaser'
import { Point, WuXing } from '@/types'
import { INK_WUXING } from '../typography'

/**
 * 攻击方武器形态特效与脚下「五行八卦大阵」渲染器
 *
 * 设计铁律：
 * 1. 颜色由五行决定（金=银金、木=石绿、水=花青、火=朱砂、土=赭金）；
 * 2. 形态由武器决定，严格区分【近战】与【远程】：
 *    - spear (枪 · 近战)：高速突刺枪影 + 螺旋破风环 + 枪尖寒芒
 *    - blade (刀 · 近战)：宽阔厚重变宽月牙大刀弧光 + 外锋锐光
 *    - sword (剑 · 近战)：轻灵极速双道交叉剑光 + 剑尖星芒
 *    - bow   (弓箭 · 远程)：高速流光箭矢 + 细长尾迹 + 命中爆点
 * 3. 脚下流转「五行八卦大阵」：半透明旋转八卦五芒阵盘，随相生依次点亮节点。
 */

export type WeaponVisualType = 'spear' | 'blade' | 'bow' | 'sword'

export interface WeaponAttackFXOptions {
  /** 是否为强化/暴击出手（放大体积与亮度） */
  enhanced?: boolean
  /** 命中目标回调（远程箭矢到达或近战挥砍峰值时触发） */
  onHit?: () => void
  /** 渲染层级，默认 24 */
  depth?: number
}

interface ElementAttackColors {
  primary: number
  highlight: number
  inkEdge: number
}

export const WUXING_ATTACK_COLORS: Record<WuXing, ElementAttackColors> = {
  metal: { primary: 0xcbd4da, highlight: 0xfff4d4, inkEdge: 0x54616b },
  wood:  { primary: 0x4d8546, highlight: 0xc8f2a2, inkEdge: 0x2c4f2b },
  water: { primary: 0x387ca8, highlight: 0xc8f0ff, inkEdge: 0x224a66 },
  fire:  { primary: 0xc83726, highlight: 0xffd15c, inkEdge: 0x6e1a12 },
  earth: { primary: 0xb0782c, highlight: 0xffe49e, inkEdge: 0x694416 }
}

/** 根据武器类型判断近战 / 远程 */
export function isRangedWeaponType(weaponType: WeaponVisualType): boolean {
  return weaponType === 'bow'
}

/**
 * 播放攻击方武器出手特效（颜色=五行，形态=枪/刀/弓箭/剑，严格区分近战与远程）
 */
export function playWeaponAttackFX(
  scene: Phaser.Scene,
  from: Point,
  to: Point,
  weaponType: WeaponVisualType,
  wuXing: WuXing,
  options: WeaponAttackFXOptions = {}
): Phaser.GameObjects.Graphics | null {
  if (!scene?.add?.graphics) {
    options.onHit?.()
    return null
  }

  const { enhanced = false, onHit, depth = 24 } = options
  const palette = WUXING_ATTACK_COLORS[wuXing] ?? {
    primary: INK_WUXING[wuXing]?.border ?? 0x2a2a2a,
    highlight: 0xfff4d4,
    inkEdge: 0x1a1a1a
  }
  const scale = enhanced ? 1.32 : 1.0
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const dist = Math.max(24, Math.hypot(to.x - from.x, to.y - from.y))

  const g = scene.add.graphics()
  g.setDepth(depth)

  let hitFired = false
  const fireHitOnce = (): void => {
    if (!hitFired) {
      hitFired = true
      onHit?.()
    }
  }

  const drawFrame = (p: number): void => {
    if (!g.scene) return
    g.clear()
    const cp = Math.max(0, Math.min(1, p))

    if (weaponType === 'spear') {
      // 【近战 · 枪】：高速直线突刺枪影 + 螺旋破风环 + 枪尖寒芒
      const thrust = cp < 0.45 ? cp / 0.45 : Math.max(0, 1 - (cp - 0.45) / 0.55)
      const fade = cp < 0.2 ? cp / 0.2 : Math.max(0, 1 - (cp - 0.2) / 0.8)
      const reach = Math.min(dist, 92 * scale) * (0.25 + 0.75 * thrust)
      const tipX = from.x + Math.cos(angle) * reach
      const tipY = from.y + Math.sin(angle) * reach
      const tailX = from.x + Math.cos(angle) * Math.max(0, reach - 64 * scale)
      const tailY = from.y + Math.sin(angle) * Math.max(0, reach - 64 * scale)

      // 枪身主芒 + 炽亮核心
      g.lineStyle(5.5 * scale, palette.primary, fade * 0.88)
      g.lineBetween(tailX, tailY, tipX, tipY)
      g.lineStyle(2.2 * scale, palette.highlight, fade * 0.96)
      g.lineBetween(tailX, tailY, tipX, tipY)

      // 螺旋破风环（垂直于枪身方向椭圆环）
      const ringX = from.x + Math.cos(angle) * (reach * 0.62)
      const ringY = from.y + Math.sin(angle) * (reach * 0.62)
      g.lineStyle(2.0 * scale, palette.highlight, fade * 0.8)
      g.strokeCircle(ringX, ringY, (11 + cp * 12) * scale)

      // 枪尖菱形寒芒
      const nx = -Math.sin(angle) * 6 * scale
      const ny = Math.cos(angle) * 6 * scale
      const tipForwardX = tipX + Math.cos(angle) * 14 * scale
      const tipForwardY = tipY + Math.sin(angle) * 14 * scale
      g.fillStyle(palette.highlight, fade * 0.95)
      g.fillTriangle(tipForwardX, tipForwardY, tipX + nx, tipY + ny, tipX - nx, tipY - ny)

      if (cp >= 0.42) fireHitOnce()
    } else if (weaponType === 'blade') {
      // 【近战 · 刀】：宽阔厚重扇形月牙大刀弧光 + 外锋锐光
      const sweep = Math.min(1, cp * 1.6)
      const fade = cp < 0.18 ? cp / 0.18 : Math.max(0, 1 - (cp - 0.18) / 0.82)
      const arcR = Math.min(Math.max(48, dist * 0.72), 82) * scale
      const span = 1.95
      const startA = angle - span * 0.5
      const endA = startA + span * sweep

      // 厚重外墨边 + 五行主刀光 + 极亮内刃
      g.lineStyle(11 * scale, palette.inkEdge, fade * 0.42)
      g.beginPath()
      g.arc(from.x, from.y, arcR, startA, endA, false)
      g.strokePath()

      g.lineStyle(7.2 * scale, palette.primary, fade * 0.9)
      g.beginPath()
      g.arc(from.x, from.y, arcR, startA, endA, false)
      g.strokePath()

      g.lineStyle(2.6 * scale, palette.highlight, fade * 0.98)
      g.beginPath()
      g.arc(from.x, from.y, arcR + 2.5 * scale, startA + 0.12, endA, false)
      g.strokePath()

      if (cp >= 0.45) fireHitOnce()
    } else if (weaponType === 'sword') {
      // 【近战 · 剑】：轻灵极速双道交叉细锐剑光 + 剑尖十字星芒
      const fade = cp < 0.15 ? cp / 0.15 : Math.max(0, 1 - (cp - 0.15) / 0.85)
      const midX = from.x + Math.cos(angle) * Math.min(dist, 68 * scale)
      const midY = from.y + Math.sin(angle) * Math.min(dist, 68 * scale)
      const len = 38 * scale * Math.min(1, cp * 2.1)

      const drawSlash = (aOffset: number, delay: number): void => {
        if (cp < delay) return
        const a = angle + aOffset
        const sx = midX - Math.cos(a) * len
        const sy = midY - Math.sin(a) * len
        const ex = midX + Math.cos(a) * len
        const ey = midY + Math.sin(a) * len
        g.lineStyle(3.8 * scale, palette.primary, fade * 0.88)
        g.lineBetween(sx, sy, ex, ey)
        g.lineStyle(1.6 * scale, palette.highlight, fade * 0.98)
        g.lineBetween(sx, sy, ex, ey)
      }

      drawSlash(0.62, 0)
      drawSlash(-0.62, 0.16)

      // 剑意中心星芒
      const sr = 12 * scale * (1 - cp * 0.4)
      g.lineStyle(1.6 * scale, palette.highlight, fade * 0.95)
      g.lineBetween(midX - sr, midY, midX + sr, midY)
      g.lineBetween(midX, midY - sr, midX, midY + sr)

      if (cp >= 0.40) fireHitOnce()
    } else {
      // 【远程 · 弓箭】：高速流光箭矢 + 羽毛拖尾 + 抛物弧度
      const ease = cp * cp * (3 - 2 * cp)
      const arcLift = Math.sin(cp * Math.PI) * Math.min(46, dist * 0.16)
      const ax = from.x + (to.x - from.x) * ease
      const ay = from.y + (to.y - from.y) * ease - arcLift

      const prevT = Math.max(0, cp - 0.14)
      const prevEase = prevT * prevT * (3 - 2 * prevT)
      const px = from.x + (to.x - from.x) * prevEase
      const py = from.y + (to.y - from.y) * prevEase - Math.sin(prevT * Math.PI) * Math.min(46, dist * 0.16)
      const flyAngle = Math.atan2(ay - py, ax - px)

      // 细长流光箭尾迹
      g.lineStyle(3.6 * scale, palette.primary, 0.72)
      g.lineBetween(px, py, ax, ay)
      g.lineStyle(1.6 * scale, palette.highlight, 0.96)
      g.lineBetween(px, py, ax, ay)

      // 锐利箭簇
      const tipX = ax + Math.cos(flyAngle) * 11 * scale
      const tipY = ay + Math.sin(flyAngle) * 11 * scale
      const nx = -Math.sin(flyAngle) * 4.5 * scale
      const ny = Math.cos(flyAngle) * 4.5 * scale
      g.fillStyle(palette.highlight, 0.98)
      g.fillTriangle(tipX, tipY, ax + nx, ay + ny, ax - nx, ay - ny)

      if (cp >= 0.95) fireHitOnce()
    }
  }

  drawFrame(0.08)

  const durationMs = weaponType === 'bow' ? 320 : (weaponType === 'sword' ? 240 : 280)
  if (scene.tweens?.addCounter) {
    const tween = scene.tweens.addCounter({
      from: 0.08,
      to: 1,
      duration: durationMs,
      ease: 'Linear',
      onUpdate: (tw) => drawFrame(tw.getValue() ?? 1),
      onComplete: () => {
        fireHitOnce()
        if (g.scene) g.destroy()
      }
    })
    scene.events?.once('shutdown', () => {
      tween?.stop()
      if (g.scene) g.destroy()
    })
  } else {
    fireHitOnce()
    g.destroy()
  }

  return g
}

/**
 * 脚下流转「五行八卦大阵」渲染器
 * 半透明八卦五芒流转光阵，随相生连击依次点亮五行节点；满 5 节点触发齐鸣回调。
 */
export class WuxingBaguaArray {
  private g: Phaser.GameObjects.Graphics | null = null
  private litNodes = new Set<WuXing>()
  private rotation = 0
  private readonly order: WuXing[] = ['water', 'wood', 'fire', 'earth', 'metal']

  constructor(
    private scene: Phaser.Scene,
    private cx: number,
    private cy: number,
    private radius = 148,
    depth = 4
  ) {
    if (scene?.add?.graphics) {
      this.g = scene.add.graphics()
      this.g.setDepth(depth)
      this.redraw()
    }
  }

  /** 点亮一个五行节点；返回是否刚刚凑齐全部 5 节点 */
  public lightNode(wuXing: WuXing): boolean {
    this.litNodes.add(wuXing)
    this.redraw()
    return this.litNodes.size >= 5
  }

  /** 重置已点亮节点（大阵齐射后调用） */
  public resetNodes(): void {
    this.litNodes.clear()
    this.redraw()
  }

  public getLitCount(): number {
    return this.litNodes.size
  }

  /** 每帧缓慢流转 */
  public update(deltaMs: number): void {
    this.rotation += deltaMs * 0.00045
    this.redraw()
  }

  public redraw(): void {
    if (!this.g || !this.g.scene) return
    const g = this.g
    g.clear()

    const litRatio = this.litNodes.size / 5
    const baseAlpha = 0.16 + litRatio * 0.24

    // 外八卦双圆环（透视压扁 0.78 贴合地面）
    g.lineStyle(1.8, 0xa0782f, baseAlpha)
    g.strokeEllipse(this.cx, this.cy, (this.radius + 18) * 2, (this.radius + 18) * 1.56)
    g.lineStyle(1.2, 0x484236, baseAlpha * 0.85)
    g.strokeEllipse(this.cx, this.cy, this.radius * 2, this.radius * 1.56)

    // 5 个五行节点位置（随 rotation 缓缓旋转）
    const pts: Array<{ el: WuXing; x: number; y: number }> = this.order.map((el, i) => {
      const a = this.rotation - Math.PI / 2 + (i / 5) * Math.PI * 2
      return {
        el,
        x: Math.round(this.cx + Math.cos(a) * this.radius),
        y: Math.round(this.cy + Math.sin(a) * this.radius * 0.78)
      }
    })

    // 相生五边形流转连线
    g.lineStyle(1.4, 0xa0782f, baseAlpha * 0.9)
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      g.lineBetween(a.x, a.y, b.x, b.y)
    }

    // 节点光印（点亮后发出对应五行矿物亮光）
    for (const pt of pts) {
      const isLit = this.litNodes.has(pt.el)
      const col = WUXING_ATTACK_COLORS[pt.el].primary
      if (isLit) {
        g.fillStyle(col, 0.32)
        g.fillCircle(pt.x, pt.y, 14)
        g.fillStyle(col, 0.92)
        g.fillCircle(pt.x, pt.y, 6)
      } else {
        g.lineStyle(1.2, col, 0.35)
        g.strokeCircle(pt.x, pt.y, 5)
      }
    }
  }

  public destroy(): void {
    if (this.g && this.g.scene) {
      this.g.destroy()
    }
    this.g = null
  }
}
