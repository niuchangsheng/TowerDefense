import type Phaser from 'phaser'
import { WuXing } from '@/types'
import { InkColor, INK_WUXING } from '../typography'

/**
 * 被攻击方宣纸水墨晕染与五行相生具象爆发引擎 (v3 · 精准命中爆发 + LOD 节流)
 *
 * 零外置素材，严格区分「单元素附着/攻击」与「双状态相生大爆发」：
 * 1. 木生火【燎原】：单火仅 5 道标准朱砂火舌；木生火前段先见 5 条石绿藤枝向火心卷拢并焦化为赤红木炭助燃，
 *    随即引爆 9 道双层朱砂+炽金浓烈巨焰与漫天飞星；
 * 2. 水生木【滋养】：先由花青水涡与水珠浇灌中心，随后暴长出 7 条粗壮浓绿荆棘狂藤与密布嫩叶；
 * 3. 火生土【熔岩】：先由朱砂烈焰火环向内炙烤锻烧，淬炼出暗红熔岩池 + 7 道炽红裂地岩脉与隆起石块；
 * 4. 土生金【淬刃】：先由赭金厚土岩脉聚拢成铸炉金环，炉心锻成瞬间迸射 3 道贯穿鎏金淬刃剑气与耀眼十字金芒；
 * 5. 金生水【碎冰】：先由银青锐金双刃交叉切裂寒隙，寒水涌入瞬间凝结 6 枚锋利半透明六棱玄冰晶刺。
 *
 * 内置快节奏战斗保护：
 * - 60px / 120ms 同类相生空间聚合，防止 AOE 群爆糊屏；
 * - 并发上限动态预算，血条与篆刻印章永远置顶清晰。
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

export interface GeneratingPairOrder {
  /** 生者（催生方，如木生火中的木） */
  catalyst: WuXing
  /** 被生者（被放大的主效方，如木生火中的火） */
  amplified: WuXing
}

const WUXING_WASH_COLOR: Record<WuXing, number> = {
  metal: 0x54616b, // 黛银
  wood:  0x486b42, // 石绿
  water: 0x2e5875, // 花青
  fire:  0xa83226, // 朱砂
  earth: 0x946224  // 赭石
}

const GENERATING_NEXT: Record<WuXing, WuXing> = {
  water: 'wood',
  wood: 'fire',
  fire: 'earth',
  earth: 'metal',
  metal: 'water'
}

/** 轻量空间聚合与并发节流记录 */
interface RecentReactionRecord {
  key: string
  x: number
  y: number
  ts: number
}
const recentReactions: RecentReactionRecord[] = []
let activeReactionCount = 0
const MAX_CONCURRENT_REACTIONS = 6
const COALESCE_RADIUS_PX = 60
const COALESCE_WINDOW_MS = 120

/**
 * 归正五行相生顺序（双向无序触发统一归正为 { catalyst, amplified }）
 */
export function resolveGeneratingOrder(firstEl: WuXing, secondEl: WuXing): GeneratingPairOrder {
  if (GENERATING_NEXT[firstEl] === secondEl) {
    return { catalyst: firstEl, amplified: secondEl }
  }
  if (GENERATING_NEXT[secondEl] === firstEl) {
    return { catalyst: secondEl, amplified: firstEl }
  }
  return { catalyst: firstEl, amplified: secondEl }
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

  const vertexCount = 18
  const factors: number[] = []
  const angles: number[] = []
  for (let i = 0; i < vertexCount; i++) {
    angles.push((i / vertexCount) * Math.PI * 2)
    factors.push(0.76 + Math.random() * 0.44)
  }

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
    const cp = Math.max(0, Math.min(1, progress))

    const easeOut = 1 - Math.pow(1 - cp, 2.4)
    const curR = Math.max(6, maxRadius * (0.22 + 0.78 * easeOut))
    const fade = cp < 0.25 ? cp / 0.25 : 1 - (cp - 0.25) / 0.75
    const fillAlpha = Math.max(0, alpha * fade)

    if (fillAlpha <= 0.005) return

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

    if (cp > 0.32) {
      const rimAlpha = Math.max(0, fillAlpha * 1.45 * Math.min(1, (cp - 0.32) / 0.3))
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

    if (droplets.length > 0) {
      g.fillStyle(colorHex, Math.min(0.55, fillAlpha * 1.5))
      for (const d of droplets) {
        const dx = cx + Math.cos(d.angle) * d.dist * easeOut
        const dy = cy + Math.sin(d.angle) * d.dist * easeOut
        g.fillCircle(dx, dy, d.r * (1 - cp * 0.35))
      }
    }
  }

  drawFrame(0.08)

  if (scene.tweens?.addCounter) {
    const tween = scene.tweens.addCounter({
      from: 0.08,
      to: 1,
      duration: durationMs,
      ease: 'Linear',
      onUpdate: (tw) => drawFrame(tw.getValue() ?? 1),
      onComplete: () => {
        if (g.scene) g.destroy()
      }
    })
    scene.events?.once('shutdown', () => {
      tween?.stop()
      if (g.scene) g.destroy()
    })
  } else {
    g.destroy()
  }

  return g
}

// ============================================================================
// 被攻击方：五组精准相生催生前段 + 具象爆发主段（优化曲线与命中冲击波）
// ============================================================================

/**
 * 前段催生演出（生者汇聚、焦化、浇灌、锻烧、聚炉、劈隙）
 */
function drawCatalystFeed(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  catalyst: WuXing,
  p: number,
  scale: number
): void {
  if (p > 0.72) return
  const localP = Math.min(1, p / 0.65)
  const alpha = localP < 0.28 ? localP / 0.28 : Math.max(0, 1 - (localP - 0.28) / 0.72)

  if (catalyst === 'wood') {
    // 木生火前段：5 条变径石绿藤枝从四周向火心卷拢，并实时焦化为赤红木炭助燃！
    const isCharred = localP >= 0.42
    const stemColor = isCharred ? 0x7c2a14 : 0x3b6e3f
    const leafColor = isCharred ? 0xe86c24 : 0x5c964a
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3
      const outerR = (58 - localP * 24) * scale
      const midR = outerR * 0.56
      const innerR = (10 + localP * 6) * scale
      const sx = cx + Math.cos(a) * outerR
      const sy = cy + Math.sin(a) * outerR
      const mx = cx + Math.cos(a + 0.34) * midR
      const my = cy + Math.sin(a + 0.34) * midR
      const ex = cx + Math.cos(a + 0.14) * innerR
      const ey = cy + Math.sin(a + 0.14) * innerR

      g.lineStyle(3.2 * scale, stemColor, alpha * 0.92)
      g.lineBetween(sx, sy, mx, my)
      g.lineStyle(1.8 * scale, stemColor, alpha * 0.92)
      g.lineBetween(mx, my, ex, ey)

      g.fillStyle(leafColor, alpha * 0.95)
      g.fillEllipse(mx, my, 9 * scale, 4.5 * scale)
      if (isCharred) {
        g.fillStyle(0xffc94d, alpha * 0.92)
        g.fillCircle(ex, ey, 2.6 * scale)
      }
    }
  } else if (catalyst === 'water') {
    // 水生木前段：花青水涡与 6 颗水珠螺旋浇灌中心
    const r = Math.max(8, (58 - localP * 40) * scale)
    g.lineStyle(2.6 * scale, 0x2e5875, alpha * 0.88)
    g.strokeCircle(cx, cy, r)
    g.lineStyle(1.5 * scale, 0x5ca2cc, alpha * 0.72)
    g.strokeCircle(cx, cy, r * 0.68)
    g.fillStyle(0x4a8cb8, alpha * 0.94)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + localP * 2.5
      g.fillCircle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3.6 * scale)
    }
  } else if (catalyst === 'fire') {
    // 火生土前段：朱砂烈焰火环向内炙烤锻烧
    const r = Math.max(10, (56 - localP * 34) * scale)
    g.lineStyle(3.4 * scale, 0xc83726, alpha * 0.9)
    g.strokeCircle(cx, cy, r)
    g.lineStyle(1.8 * scale, 0xffbe3d, alpha * 0.85)
    g.strokeCircle(cx, cy, r * 0.82)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - localP * 2.1
      const px = cx + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      g.fillStyle(0xe88224, alpha * 0.88)
      g.fillEllipse(px, py - 3 * scale, 6 * scale, 11 * scale)
    }
  } else if (catalyst === 'earth') {
    // 土生金前段：赭金厚土岩脉聚拢成铸炉金环
    const r = Math.max(12, (52 - localP * 30) * scale)
    g.lineStyle(3.0 * scale, 0x946224, alpha * 0.92)
    g.strokeCircle(cx, cy, r)
    g.lineStyle(1.8 * scale, 0xd4a238, alpha * 0.85)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      g.lineBetween(
        cx + Math.cos(a) * (r + 18 * scale),
        cy + Math.sin(a) * (r + 18 * scale),
        cx + Math.cos(a) * r,
        cy + Math.sin(a) * r
      )
    }
  } else if (catalyst === 'metal') {
    // 金生水前段：银青锐金双刃交叉切裂寒隙
    const len = (26 + localP * 36) * scale
    g.lineStyle(3.2 * scale, 0x9eb2bf, alpha * 0.9)
    g.lineBetween(cx - len, cy - len * 0.45, cx + len, cy + len * 0.45)
    g.lineBetween(cx - len * 0.85, cy + len * 0.55, cx + len * 0.85, cy - len * 0.55)
    g.lineStyle(1.6 * scale, 0xf2f8fc, alpha * 0.98)
    g.lineBetween(cx - len, cy - len * 0.45, cx + len, cy + len * 0.45)
    g.lineBetween(cx - len * 0.85, cy + len * 0.55, cx + len * 0.85, cy - len * 0.55)
  }
}

/**
 * 命中爆发冲击环（在主段触发瞬间炸开一圈能量爆点）
 */
function drawHitBurstRing(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  colorHex: number,
  p: number,
  scale: number,
  boosted: boolean
): void {
  if (p > 0.48) return
  const bp = p / 0.48
  const r = (boosted ? 62 : 34) * (0.25 + 0.75 * (1 - Math.pow(1 - bp, 2))) * scale
  const a = (1 - bp) * (boosted ? 0.85 : 0.55)
  g.lineStyle((boosted ? 3.2 : 1.8) * scale, colorHex, a)
  g.strokeCircle(cx, cy, r)
}

/**
 * 主元素具象爆发图元（boosted=true 为相生倍增态）
 */
function drawElementMotif(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  el: WuXing,
  p: number,
  scale: number,
  boosted: boolean
): void {
  const cp = Math.max(0, Math.min(1, p))
  const ease = 1 - Math.pow(1 - cp, 2.2)
  const fade = cp < 0.2 ? cp / 0.2 : Math.max(0, 1 - (cp - 0.2) / 0.8)
  if (fade <= 0.01) return

  const amp = boosted ? 1.48 : 1.0
  drawHitBurstRing(g, cx, cy, WUXING_WASH_COLOR[el], cp, scale, boosted)

  if (el === 'fire') {
    // 【木生火 / 单火】：单火 5 道标准朱砂火舌；木生火 9 道双层朱砂+炽金浓烈巨焰与漫天飞星
    const flameCount = boosted ? 9 : 5
    const baseR = (28 * amp) * (0.4 + 0.6 * ease) * scale

    g.fillStyle(0xb82e20, fade * (boosted ? 0.36 : 0.20))
    g.fillCircle(cx, cy, baseR * 1.15)
    if (boosted) {
      g.fillStyle(0xf2a938, fade * 0.34)
      g.fillCircle(cx, cy, baseR * 0.72)
    }

    for (let i = 0; i < flameCount; i++) {
      const a = (i / flameCount) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.14)
      const dist = baseR * (0.38 + (i % 3) * 0.22)
      const fx = cx + Math.cos(a) * dist
      const fy = cy + Math.sin(a) * dist * 0.7 - cp * (boosted ? 24 : 12) * scale
      const fh = (22 + (i % 3) * 9) * amp * scale * (1 - cp * 0.3)
      const fw = (7.5 + (i % 2) * 3) * amp * scale
      const sway = Math.sin(cp * 12 + i * 1.8) * 5 * scale

      // 柔性水滴火舌（椭圆火腹 + 摇曳火尖，告别生硬直三角）
      g.fillStyle(0xb82e20, fade * (boosted ? 0.92 : 0.78))
      g.fillEllipse(fx, fy - fh * 0.22, fw * 2, fh * 0.56)
      g.fillTriangle(fx + sway, fy - fh, fx - fw * 0.85, fy - fh * 0.22, fx + fw * 0.85, fy - fh * 0.22)

      // 内层炽金焰心
      g.fillStyle(0xf5bf42, fade * (boosted ? 0.92 : 0.74))
      g.fillEllipse(fx, fy - fh * 0.16, fw * 1.1, fh * 0.36)
      g.fillTriangle(fx + sway * 0.6, fy - fh * 0.66, fx - fw * 0.48, fy - fh * 0.16, fx + fw * 0.48, fy - fh * 0.16)
    }

    // 漫天飞星余烬
    const emberCount = boosted ? 14 : 5
    for (let i = 0; i < emberCount; i++) {
      const a = (i / emberCount) * Math.PI * 2 + 0.5
      const ex = cx + Math.cos(a) * baseR * (0.7 + ease * 0.9)
      const ey = cy + Math.sin(a) * baseR * 0.55 - cp * (42 * amp) * scale
      g.fillStyle(i % 2 === 0 ? 0xffe484 : 0xd63b22, fade * 0.95)
      g.fillCircle(ex, ey, (boosted ? 2.8 : 1.8) * scale)
    }
  } else if (el === 'wood') {
    // 【水生木 / 单木】：水生木暴长 7 条粗壮浓绿荆棘狂藤（变径+二级分叉）与密布嫩叶
    const vineCount = boosted ? 7 : 4
    const maxLen = (46 * amp) * ease * scale
    for (let i = 0; i < vineCount; i++) {
      const a = (i / vineCount) * Math.PI * 2 + 0.2
      const mx = cx + Math.cos(a + 0.30) * (maxLen * 0.54)
      const my = cy + Math.sin(a + 0.30) * (maxLen * 0.54)
      const ex = cx + Math.cos(a - 0.12) * maxLen
      const ey = cy + Math.sin(a - 0.12) * maxLen

      // 根粗梢细书法曲藤
      g.lineStyle((boosted ? 4.2 : 2.6) * scale, 0x2f5e32, fade * 0.94)
      g.lineBetween(cx, cy, mx, my)
      g.lineStyle((boosted ? 2.4 : 1.5) * scale, 0x3e783f, fade * 0.94)
      g.lineBetween(mx, my, ex, ey)

      // 密布嫩叶（双叶簇 + 泥金叶点）
      g.fillStyle(boosted ? 0x5ea348 : 0x4b7d42, fade * 0.94)
      g.fillEllipse(mx, my, (boosted ? 13 : 8) * scale, (boosted ? 6 : 4) * scale)
      g.fillEllipse(ex, ey, (boosted ? 11 : 7) * scale, (boosted ? 5.2 : 3.5) * scale)
      if (boosted) {
        const subX = mx + Math.cos(a + 0.85) * (maxLen * 0.34)
        const subY = my + Math.sin(a + 0.85) * (maxLen * 0.34)
        g.lineStyle(1.6 * scale, 0x488246, fade * 0.88)
        g.lineBetween(mx, my, subX, subY)
        g.fillStyle(0xf5e8c2, fade * 0.92)
        g.fillCircle(subX, subY, 3.0 * scale)
      }
    }
  } else if (el === 'earth') {
    // 【火生土 / 单土】：暗红熔岩池 + 7 道炽红裂地岩脉与隆起石块
    const r = (38 * amp) * ease * scale
    if (boosted) {
      g.fillStyle(0x8f2618, fade * 0.36)
      g.fillCircle(cx, cy, r * 0.95)
      g.fillStyle(0xe87a24, fade * 0.28)
      g.fillCircle(cx, cy, r * 0.56)
    }
    g.lineStyle((boosted ? 3.2 : 2.2) * scale, 0x8f5b22, fade * 0.88)
    g.strokeCircle(cx, cy, r)

    const cracks = boosted ? 7 : 4
    for (let i = 0; i < cracks; i++) {
      const a = (i / cracks) * Math.PI * 2 + 0.35
      const midX = cx + Math.cos(a + 0.16) * (r * 0.55)
      const midY = cy + Math.sin(a + 0.16) * (r * 0.55)
      const endX = cx + Math.cos(a) * (r * 1.18)
      const endY = cy + Math.sin(a) * (r * 1.18)
      g.lineStyle(3.2 * scale, 0x3b2416, fade * 0.9)
      g.lineBetween(cx, cy, midX, midY)
      g.lineBetween(midX, midY, endX, endY)
      if (boosted) {
        g.lineStyle(1.8 * scale, 0xff8429, fade * 0.96)
        g.lineBetween(cx, cy, midX, midY)
        g.lineBetween(midX, midY, endX, endY)
      }
      // 隆起石块
      const lift = Math.sin(cp * Math.PI) * 8 * scale
      g.fillStyle(boosted ? 0x5c3622 : 0x7c5324, fade * 0.92)
      g.fillTriangle(
        midX, midY - 8 * scale - lift,
        midX - 7 * scale, midY + 5 * scale - lift,
        midX + 7 * scale, midY + 5 * scale - lift
      )
    }
  } else if (el === 'metal') {
    // 【土生金 / 单金】：3 道贯穿鎏金淬刃月牙剑气与耀眼十字金芒
    const slashes = boosted ? 3 : 1
    const arcR = (38 * amp) * ease * scale
    for (let i = 0; i < slashes; i++) {
      const rot = (i - (slashes - 1) / 2) * 1.05 - 0.35
      const rCur = arcR + i * 7 * scale
      g.lineStyle((boosted ? 5.2 : 3.4) * scale, 0xd4a238, fade * 0.88)
      g.beginPath()
      g.arc(cx, cy, rCur, rot - 1.0, rot + 1.0, false)
      g.strokePath()
      g.lineStyle((boosted ? 2.2 : 1.5) * scale, 0xfff9eb, fade * 0.98)
      g.beginPath()
      g.arc(cx, cy, rCur + 2 * scale, rot - 0.9, rot + 0.9, false)
      g.strokePath()
    }
    // 耀眼十字金芒
    const starR = (boosted ? 26 : 14) * scale * (1 - cp * 0.25)
    g.lineStyle(2.4 * scale, 0xfff3c4, fade * 0.98)
    g.lineBetween(cx - starR, cy, cx + starR, cy)
    g.lineBetween(cx, cy - starR, cx, cy + starR)
  } else if (el === 'water') {
    // 【金生水 / 单水】：6 枚锋利半透明双棱面六棱玄冰晶刺 + 水波涟漪
    const r = (38 * amp) * ease * scale
    g.lineStyle(2.4 * scale, 0x2e5875, fade * 0.88)
    g.strokeCircle(cx, cy, r)
    g.lineStyle(1.6 * scale, 0x5ca2cc, fade * 0.68)
    g.strokeCircle(cx, cy, r * 0.62)

    if (boosted) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2
        const tipX = cx + Math.cos(a) * (r * 1.24)
        const tipY = cy + Math.sin(a) * (r * 1.24)
        const baseD = r * 0.42
        const side1X = cx + Math.cos(a + 0.24) * baseD
        const side1Y = cy + Math.sin(a + 0.24) * baseD
        const side2X = cx + Math.cos(a - 0.24) * baseD
        const side2Y = cy + Math.sin(a - 0.24) * baseD
        // 受光面（莹白冰青）+ 背光面（深沧溟）
        g.fillStyle(0xc8ecff, fade * 0.82)
        g.fillTriangle(cx, cy, tipX, tipY, side1X, side1Y)
        g.fillStyle(0x468cb8, fade * 0.72)
        g.fillTriangle(cx, cy, tipX, tipY, side2X, side2Y)
        g.lineStyle(1.4 * scale, 0xf2fbff, fade * 0.96)
        g.lineBetween(cx, cy, tipX, tipY)
      }
    }
  }
}

/**
 * 五行相生反应专用：两段式「生者催生 → 被生者倍增命中爆发」（内置空间聚合与并发节流）
 */
export function playDualInkReactionWash(
  scene: Phaser.Scene,
  x: number,
  y: number,
  firstEl: WuXing,
  secondEl: WuXing,
  scale = 1
): void {
  const { catalyst, amplified } = resolveGeneratingOrder(firstEl, secondEl)
  const pairKey = `${catalyst}_${amplified}`
  const now = Date.now()

  // 清理过期聚合记录
  for (let i = recentReactions.length - 1; i >= 0; i--) {
    if (now - recentReactions[i].ts > COALESCE_WINDOW_MS) {
      recentReactions.splice(i, 1)
    }
  }

  // 60px / 120ms 内同类相生空间聚合防糊屏（仅保留极轻墨闪，不重复叠大特效）
  const isCoalesced = recentReactions.some(
    (rec) => rec.key === pairKey && Math.hypot(rec.x - x, rec.y - y) < COALESCE_RADIUS_PX
  )
  if (isCoalesced && typeof scene.tweens?.addCounter === 'function') {
    playInkWashSplatter(scene, x, y, {
      colorHex: WUXING_WASH_COLOR[amplified] ?? InkColor.cinnabar,
      maxRadius: Math.round(28 * scale),
      alpha: 0.18,
      durationMs: 260,
      depth: 8,
      withDroplets: false
    })
    return
  }
  recentReactions.push({ key: pairKey, x, y, ts: now })

  const budgetScale = activeReactionCount >= MAX_CONCURRENT_REACTIONS ? 0.72 : (activeReactionCount >= 4 ? 0.86 : 1.0)
  const finalScale = scale * budgetScale

  const colorCat = WUXING_WASH_COLOR[catalyst] ?? INK_WUXING[catalyst]?.border ?? InkColor.ink
  const colorAmp = WUXING_WASH_COLOR[amplified] ?? INK_WUXING[amplified]?.border ?? InkColor.cinnabar
  const offset = Math.round(12 * finalScale)

  playInkWashSplatter(scene, x - offset, y, {
    colorHex: colorCat,
    maxRadius: Math.round(44 * finalScale),
    alpha: 0.24,
    durationMs: 540,
    depth: 8,
    withDroplets: false
  })

  playInkWashSplatter(scene, x + Math.round(offset * 0.5), y, {
    colorHex: colorAmp,
    maxRadius: Math.round(64 * finalScale),
    alpha: 0.34,
    durationMs: 700,
    depth: 8,
    withDroplets: activeReactionCount < MAX_CONCURRENT_REACTIONS
  })

  if (!scene?.add?.graphics) return
  const cx = Math.round(x)
  const cy = Math.round(y)
  const g = scene.add.graphics()
  g.setDepth(18)

  const renderStep = (p: number): void => {
    if (!g.scene) return
    g.clear()
    drawCatalystFeed(g, cx, cy, catalyst, p, finalScale)
    if (p >= 0.14) {
      const ampP = Math.min(1, (p - 0.14) / 0.86)
      drawElementMotif(g, cx, cy, amplified, ampP, finalScale, true)
    }
  }

  renderStep(0.1)

  if (scene.tweens?.addCounter) {
    activeReactionCount++
    let released = false
    const release = (): void => {
      if (!released) {
        released = true
        activeReactionCount = Math.max(0, activeReactionCount - 1)
      }
    }
    const tween = scene.tweens.addCounter({
      from: 0.08,
      to: 1,
      duration: Math.round(740 * budgetScale),
      ease: 'Linear',
      onUpdate: (tw) => renderStep(tw.getValue() ?? 1),
      onComplete: () => {
        release()
        if (g.scene) g.destroy()
      }
    })
    scene.events?.once('shutdown', () => {
      release()
      tween?.stop()
      if (g.scene) g.destroy()
    })
  } else {
    g.destroy()
  }
}

/**
 * 武将战法/大招发动专用：单元素宣纸晕染 + 对应五行具象图元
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
    maxRadius: isUlt ? 86 : 50,
    alpha: isUlt ? 0.34 : 0.22,
    durationMs: isUlt ? 780 : 520,
    depth: 8,
    withDroplets: true
  })

  if (!scene?.add?.graphics) return
  const cx = Math.round(x)
  const cy = Math.round(y)
  const g = scene.add.graphics()
  g.setDepth(18)

  const renderStep = (p: number): void => {
    if (!g.scene) return
    g.clear()
    drawElementMotif(g, cx, cy, wuXing, p, isUlt ? 1.35 : 0.95, isUlt)
  }

  renderStep(0.12)

  if (scene.tweens?.addCounter) {
    const tween = scene.tweens.addCounter({
      from: 0.08,
      to: 1,
      duration: isUlt ? 760 : 520,
      ease: 'Linear',
      onUpdate: (tw) => renderStep(tw.getValue() ?? 1),
      onComplete: () => {
        if (g.scene) g.destroy()
      }
    })
    scene.events?.once('shutdown', () => {
      tween?.stop()
      if (g.scene) g.destroy()
    })
  } else {
    g.destroy()
  }
}
