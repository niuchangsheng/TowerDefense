import type Phaser from 'phaser'
import { Point, WuXing } from '@/types'
import { INK_WUXING } from '../typography'

/**
 * 攻击方精雕四大兵器特效与脚下「五行八卦大阵」渲染器 (v2 精雕定板版)
 *
 * 设计铁律：
 * 1. 颜色由五行决定（金=银金、木=石绿、水=花青、火=朱砂、土=赭金）；
 * 2. 形态由武器决定，严格区分【近战】与【远程】：
 *    - blade (刀 · 近战)：对称锐利「月牙形」刀芒（两端极尖、中腹饱满）+ 干笔飞白拉丝
 *    - spear (枪 · 近战)：长枪杆与飘动枪缨 + 锥形破空音爆锥 + 透视激波环
 *    - sword (剑 · 近战)：3 段不对称极细两端针尖居合斩线 + 白热刃心 + 十字爆闪
 *    - bow   (弓箭 · 远程)：反曲硬弓弦回弹 + 朝前倒钩三棱箭簇 & 向后燕尾箭羽 + 抛物线螺旋气浪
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

/** 绘制朝向 angle 的实体箭矢（前端倒钩三棱箭簇朝向敌人，尾端燕尾箭羽向后掠出） */
function drawFletchedArrow(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  scale: number,
  palette: ElementAttackColors
): void {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const tx = (lx: number, ly: number): number => x + (lx * cos - ly * sin) * scale
  const ty = (lx: number, ly: number): number => y + (lx * sin + ly * cos) * scale

  // 1. 箭杆（-34 → +10）
  g.lineStyle(2.2 * scale, 0x4a3520, 0.96)
  g.lineBetween(tx(-34, 0), ty(-34, 0), tx(10, 0), ty(10, 0))

  // 2. 向后掠出的燕尾箭羽（绝不形成朝后的假箭头）
  g.fillStyle(palette.primary, 0.95)
  g.fillTriangle(tx(-20, -1), ty(-20, -1), tx(-34, -7), ty(-34, -7), tx(-28, -1), ty(-28, -1))
  g.fillTriangle(tx(-20, 1), ty(-20, 1), tx(-34, 7), ty(-34, 7), tx(-28, 1), ty(-28, 1))

  // 3. 朝前锐利三棱倒钩箭簇（扎向敌人）
  g.fillStyle(palette.highlight, 0.98)
  g.fillTriangle(tx(20, 0), ty(20, 0), tx(6, -6), ty(6, -6), tx(10, 0), ty(10, 0))
  g.fillTriangle(tx(20, 0), ty(20, 0), tx(6, 6), ty(6, 6), tx(10, 0), ty(10, 0))
  g.lineStyle(1.1 * scale, palette.inkEdge, 0.9)
  g.lineBetween(tx(20, 0), ty(20, 0), tx(6, -6), ty(6, -6))
  g.lineBetween(tx(20, 0), ty(20, 0), tx(6, 6), ty(6, 6))
}

/**
 * 播放攻击方精雕武器出手特效（颜色=五行，形态=枪/刀/弓箭/剑，严格区分近战与远程）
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
      // 【近战 · 枪戳】：长枪杆与飘动枪缨 + 锥形破空音爆锥 + 透视激波环
      const thrust = cp < 0.45 ? cp / 0.45 : Math.max(0, 1 - (cp - 0.45) / 0.55)
      const fade = cp < 0.18 ? cp / 0.18 : Math.max(0, 1 - (cp - 0.18) / 0.82)
      const reach = Math.min(dist, 108 * scale) * (0.28 + 0.72 * thrust)
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const pt = (lx: number, ly: number): [number, number] => [
        from.x + lx * cos - ly * sin,
        from.y + lx * sin + ly * cos
      ]

      // 1. 锥形破空音爆锥
      const [tipX, tipY] = pt(reach + 16 * scale, 0)
      const [cTopX, cTopY] = pt(reach - 66 * scale, -18 * scale)
      const [cBotX, cBotY] = pt(reach - 66 * scale, 18 * scale)
      g.fillStyle(palette.primary, fade * 0.42)
      g.fillTriangle(tipX, tipY, cTopX, cTopY, cBotX, cBotY)
      const [hiTopX, hiTopY] = pt(reach - 42 * scale, -9 * scale)
      const [hiBotX, hiBotY] = pt(reach - 42 * scale, 9 * scale)
      g.fillStyle(palette.highlight, fade * 0.65)
      g.fillTriangle(tipX, tipY, hiTopX, hiTopY, hiBotX, hiBotY)

      // 2. 长枪杆 + 飘动枪缨 + 菱形枪头
      const [s0x, s0y] = pt(Math.max(-18, reach - 88 * scale), 0)
      const [s1x, s1y] = pt(reach - 18 * scale, 0)
      g.lineStyle(3.2 * scale, 0x4a3724, fade * 0.92)
      g.lineBetween(s0x, s0y, s1x, s1y)

      const [t0x, t0y] = pt(reach - 18 * scale, 0)
      const [t1x, t1y] = pt(reach - 40 * scale, -7 * scale)
      const [t2x, t2y] = pt(reach - 40 * scale, 7 * scale)
      g.fillStyle(palette.primary, fade * 0.92)
      g.fillTriangle(t0x, t0y, t1x, t1y, t2x, t2y)

      const [hTipX, hTipY] = pt(reach + 10 * scale, 0)
      const [hTopX, hTopY] = pt(reach - 16 * scale, -5.5 * scale)
      const [hBotX, hBotY] = pt(reach - 16 * scale, 5.5 * scale)
      g.fillStyle(palette.highlight, fade * 0.98)
      g.fillTriangle(hTipX, hTipY, hTopX, hTopY, hBotX, hBotY)

      // 3. 透视激波破风环
      const [rx, ry] = pt(reach - 28 * scale, 0)
      g.lineStyle(1.8 * scale, palette.highlight, fade * 0.85)
      g.strokeEllipse(rx, ry, 8 * scale, (26 + cp * 14) * scale)

      if (cp >= 0.42) fireHitOnce()
    } else if (weaponType === 'blade') {
      // 【近战 · 月牙刀芒】：对称两端极尖、中腹饱满弯月刀芒 + 外锋白刃
      const sweep = 1 - Math.pow(1 - Math.min(1, cp / 0.55), 2.5)
      const fade = cp < 0.48 ? 1 : Math.max(0, 1 - (cp - 0.48) / 0.52)
      const startA = angle - 1.15
      const endA = angle + 1.15
      const curA = startA + (endA - startA) * sweep
      const tailA = startA + (endA - startA) * Math.max(0, sweep - 0.78)
      const arcR = Math.min(Math.max(54, dist * 0.78), 86) * scale
      const steps = 20

      const outer: Array<[number, number]> = []
      const inner: Array<[number, number]> = []
      for (let i = 0; i <= steps; i++) {
        const f = i / steps
        const a = tailA + (curA - tailA) * f
        const crescent = Math.pow(Math.sin(f * Math.PI), 0.85)
        const thick = crescent * 26 * scale
        outer.push([from.x + Math.cos(a) * (arcR + thick * 0.25), from.y + Math.sin(a) * (arcR + thick * 0.25)])
        inner.push([from.x + Math.cos(a) * (arcR - thick), from.y + Math.sin(a) * (arcR - thick)])
      }

      // 填充对称月牙刀芒
      g.fillStyle(palette.primary, fade * 0.88)
      g.beginPath()
      outer.forEach(([ox, oy], i) => (i === 0 ? g.moveTo(ox, oy) : g.lineTo(ox, oy)))
      for (let i = inner.length - 1; i >= 0; i--) {
        g.lineTo(inner[i][0], inner[i][1])
      }
      g.closePath()
      g.fillPath()

      // 外锋极亮白热刀口 + 干笔墨韵拉丝
      g.lineStyle(2.4 * scale, palette.highlight, fade * 0.96)
      g.beginPath()
      outer.forEach(([ox, oy], i) => (i === 0 ? g.moveTo(ox, oy) : g.lineTo(ox, oy)))
      g.strokePath()

      g.lineStyle(1.4 * scale, palette.inkEdge, fade * 0.48)
      g.beginPath()
      g.arc(from.x, from.y, arcR - 12 * scale, tailA + 0.12, curA - 0.08, false)
      g.strokePath()

      if (cp >= 0.44) fireHitOnce()
    } else if (weaponType === 'sword') {
      // 【近战 · 剑锋】：3 段不对称两端针尖居合斩线 + 白热刃心 + 十字爆闪
      const cuts: Array<[number, number, number]> = [
        [-0.55, 0.0, 88 * scale],
        [0.24, 0.14, 74 * scale],
        [0.72, 0.28, 102 * scale]
      ]
      const cx = from.x + Math.cos(angle) * Math.min(dist, 72 * scale)
      const cy = from.y + Math.sin(angle) * Math.min(dist, 72 * scale)

      for (const [ca, delay, len] of cuts) {
        const lp = (cp - delay) / 0.65
        if (lp <= 0 || lp >= 1) continue
        const ext = Math.min(1, lp / 0.24)
        const f = lp < 0.24 ? 1 : Math.max(0, 1 - (lp - 0.24) / 0.76)
        const cw = 4.6 * scale * (1 - lp * 0.7)
        const cos = Math.cos(ca)
        const sin = Math.sin(ca)
        const halfL = len * 0.52 * ext

        // 两端极尖细长菱形剑锋
        const x0 = cx - cos * halfL
        const y0 = cy - sin * halfL
        const x1 = cx + cos * halfL
        const y1 = cy + sin * halfL
        const nx = -sin * cw
        const ny = cos * cw

        g.fillStyle(palette.primary, f * 0.9)
        g.fillTriangle(x0, y0, cx + nx * 1.3, cy + ny * 1.3, x1, y1)
        g.fillTriangle(x0, y0, cx - nx * 1.3, cy - ny * 1.3, x1, y1)

        g.fillStyle(palette.highlight, f * 0.98)
        g.fillTriangle(x0, y0, cx + nx * 0.5, cy + ny * 0.5, x1, y1)
        g.fillTriangle(x0, y0, cx - nx * 0.5, cy - ny * 0.5, x1, y1)
      }

      if (cp < 0.55) {
        const sr = 16 * scale * (1 - cp / 0.55)
        g.lineStyle(1.8 * scale, palette.highlight, 0.95)
        g.lineBetween(cx - sr, cy, cx + sr, cy)
        g.lineBetween(cx, cy - sr, cx, cy + sr)
      }

      if (cp >= 0.40) fireHitOnce()
    } else {
      // 【远程 · 弓箭】：抛物线螺旋气浪 + 实体燕尾三棱箭矢
      const arcH = Math.min(54, dist * 0.18)
      const ax = from.x + (to.x - from.x) * cp
      const ay = from.y + (to.y - from.y) * cp - Math.sin(cp * Math.PI) * arcH
      const flyAngle = Math.atan2(
        (to.y - from.y) - Math.cos(cp * Math.PI) * Math.PI * arcH,
        to.x - from.x
      )

      const prevT = Math.max(0, cp - 0.22)
      const px = from.x + (to.x - from.x) * prevT
      const py = from.y + (to.y - from.y) * prevT - Math.sin(prevT * Math.PI) * arcH

      g.lineStyle(3.4 * scale, palette.primary, 0.72)
      g.lineBetween(px, py, ax, ay)
      g.lineStyle(1.4 * scale, palette.highlight, 0.92)
      g.lineBetween(px, py, ax, ay)

      drawFletchedArrow(g, ax, ay, flyAngle, scale, palette)

      if (cp >= 0.92) fireHitOnce()
    }
  }

  drawFrame(0.08)

  const durationMs = weaponType === 'bow' ? 340 : (weaponType === 'sword' ? 260 : 280)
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

  public lightNode(wuXing: WuXing): boolean {
    this.litNodes.add(wuXing)
    this.redraw()
    return this.litNodes.size >= 5
  }

  public resetNodes(): void {
    this.litNodes.clear()
    this.redraw()
  }

  public getLitCount(): number {
    return this.litNodes.size
  }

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

    g.lineStyle(1.8, 0xa0782f, baseAlpha)
    g.strokeEllipse(this.cx, this.cy, (this.radius + 18) * 2, (this.radius + 18) * 1.56)
    g.lineStyle(1.2, 0x484236, baseAlpha * 0.85)
    g.strokeEllipse(this.cx, this.cy, this.radius * 2, this.radius * 1.56)

    const pts: Array<{ el: WuXing; x: number; y: number }> = this.order.map((el, i) => {
      const a = this.rotation - Math.PI / 2 + (i / 5) * Math.PI * 2
      return {
        el,
        x: Math.round(this.cx + Math.cos(a) * this.radius),
        y: Math.round(this.cy + Math.sin(a) * this.radius * 0.78)
      }
    })

    g.lineStyle(1.4, 0xa0782f, baseAlpha * 0.9)
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      g.lineBetween(a.x, a.y, b.x, b.y)
    }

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
