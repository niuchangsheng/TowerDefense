import type Phaser from 'phaser'
import { WuXing, Point } from '@/types'
import { ElementalReactionType } from '@/types/elemental'
import { InkColor, InkText, INK_WUXING, inkText } from '../typography'
import { playDualInkReactionWash } from './InkWashSplatterFX'

/**
 * 敌军状态四层水墨反馈渲染器 (Enemy 4-Layer Status Visual Renderer)
 *
 * 严格遵循 AGENTS.md §6 视觉表现规范：
 * 1. 头顶篆刻印章（带 2.5s 实时扇形/圆环倒计时与叠毒层数，字号 >= 12px）
 * 2. 躯干紧凑水墨图元（裂=朱砂血痕、湿=水波双环、重=玄岳十字镇印、灼=升腾火苗、毒=青藤蚀纹）
 * 3. 双印合璧 0.25s 碰撞微横幅（左右五行方印合璧碰撞，浮现相生名，不遮挡血条与路径）
 * 4. 相生反应持续视觉（水生木藤蔓定身笼、金生水半透明六棱冰雕）
 */

export interface ActiveTorsoStatusState {
  bleed?: boolean
  wet?: boolean
  heavy?: boolean
  burn?: boolean
  poisonLayers?: number
  rooted?: boolean
  frozen?: boolean
  magma?: boolean
}

export interface CountdownSealEntry {
  key: string
  label: string
  colorHex: number
  textColor: string
  /** 剩余时间比例 (0 ~ 1) */
  remainingRatio: number
}

const REACTION_BANNER_META: Record<
  ElementalReactionType,
  { title: string; colorHex: number; textColor: string }
> = {
  nourish: { title: '滋养', colorHex: 0x2e6b47, textColor: '#f4f9f5' },
  wildfire: { title: '燎原', colorHex: 0x9e2b25, textColor: '#fdf6f5' },
  magma: { title: '熔岩', colorHex: 0xb85b22, textColor: '#fcf5f0' },
  spikes: { title: '锋芒', colorHex: 0xa0782f, textColor: '#fdfaf0' },
  shatter: { title: '碎冰', colorHex: 0x2b5b84, textColor: '#f2f7fb' },
  vaporize: { title: '云蒸', colorHex: 0x2b5b84, textColor: '#f2f7fb' }
}

/**
 * 第 1 层：绘制头顶篆刻印章底衬与 2.5s 实时倒计时外环
 */
export function drawStatusCountdownSeal(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  colorHex: number,
  remainingRatio: number = 1,
  boxSize: number = 16
): void {
  const half = Math.round(boxSize / 2)
  const clamped = Math.min(1, Math.max(0, remainingRatio))

  // 1. 宣纸深色墨底方印（保证 12px 汉字高对比度）
  graphics.fillStyle(0x1e1b16, 0.88)
  graphics.fillRoundedRect(x - half, y - half, boxSize, boxSize, 3)

  // 2. 内层淡印框
  graphics.lineStyle(1, colorHex, 0.35)
  graphics.strokeRoundedRect(x - half + 1, y - half + 1, boxSize - 2, boxSize - 2, 2)

  // 3. 外圈 2.5s 实时倒计时圆弧（从正上方 -90° 顺时针缩减）
  if (clamped > 0.02) {
    const radius = half + 2.5
    const startAngle = -Math.PI / 2
    const endAngle = startAngle + Math.PI * 2 * clamped
    graphics.lineStyle(1.8, colorHex, 0.95)
    graphics.beginPath()
    graphics.arc(x, y, radius, startAngle, endAngle, false)
    graphics.strokePath()
  }
}

/**
 * 第 2 & 4 层：绘制敌军躯干紧凑水墨状态图元与相生持续笼罩效果
 * 零粒子开销、矢量绘制，不遮挡底部血条与头顶印章
 */
export function drawTorsoStatusMotifs(
  graphics: Phaser.GameObjects.Graphics,
  state: ActiveTorsoStatusState,
  pulsePhase: number = 0
): void {
  graphics.clear()
  const waveOffset = Math.sin(pulsePhase) * 1.5

  // 1. 【水·湿】(wet) -> 脚底花青沧浪水波双环（宋明花青矿物色）
  if (state.wet) {
    graphics.lineStyle(1.4, 0x246896, 0.72)
    graphics.strokeEllipse(0, 12, 28 + waveOffset * 2, 9)
    graphics.lineStyle(0.9, 0x6ea8c9, 0.48)
    graphics.strokeEllipse(0, 12, 20 - waveOffset, 5.5)
  }

  // 2. 【火生土·熔岩焦土】(magma) -> 脚底焦赭朱砂裂纹池
  if (state.magma) {
    graphics.fillStyle(0x7a2b18, 0.24)
    graphics.fillEllipse(0, 13, 32, 11)
    graphics.lineStyle(1.4, 0xc84b24, 0.78)
    graphics.strokeEllipse(0, 13, 32, 11)
  }

  // 3. 【木·毒】(poison) -> 躯干石绿藤蔓蚀纹
  if (state.poisonLayers && state.poisonLayers > 0) {
    const alpha = Math.min(0.88, 0.48 + state.poisonLayers * 0.14)
    graphics.lineStyle(1.5, 0x38753e, alpha)
    graphics.beginPath()
    graphics.arc(-2, 0, 11, 0.3, Math.PI - 0.3, false)
    graphics.strokePath()
    // 石绿毒蚀叶片小点
    graphics.fillStyle(0x5c9654, alpha)
    graphics.fillCircle(-10, 2, 2)
    graphics.fillCircle(9, 3, 2)
    if (state.poisonLayers >= 2) {
      graphics.fillCircle(0, 8, 2.2)
    }
  }

  // 4. 【金·裂】(bleed) -> 躯干泥金破甲斜裂痕 + 朱砂滴血墨点
  if (state.bleed) {
    graphics.lineStyle(1.8, 0xc99732, 0.88)
    graphics.lineBetween(-8, -8, 7, 5)
    graphics.lineStyle(1.4, 0x9e2b25, 0.92)
    graphics.lineBetween(-6, -4, 8, 8)
    // 随步伐滴落的朱砂血珠
    graphics.fillStyle(0x9e2b25, 0.88)
    graphics.fillCircle(6, 9 + Math.abs(waveOffset), 2)
    graphics.fillCircle(-5, 6 + Math.abs(waveOffset) * 0.6, 1.6)
  }

  // 5. 【土·重】(heavy) -> 躯干赭金玄岳十字镇印（泰山压顶视觉）
  if (state.heavy) {
    const yOff = Math.abs(waveOffset) * 0.5
    graphics.lineStyle(1.8, 0x8a5a2b, 0.86)
    // 顶部横镇杠与十字中轴
    graphics.lineBetween(-11, -9 + yOff, 11, -9 + yOff)
    graphics.lineBetween(-7, -5 + yOff, 7, -5 + yOff)
    graphics.lineBetween(0, -11 + yOff, 0, 3 + yOff)
  }

  // 6. 【火·灼】(burn) -> 躯干两侧升腾朱砂余烬
  if (state.burn) {
    graphics.fillStyle(0xc83220, 0.78)
    graphics.fillTriangle(-12, 4, -9, -6 - waveOffset, -6, 4)
    graphics.fillTriangle(12, 3, 9, -7 + waveOffset, 6, 3)
    graphics.fillStyle(0xd9a844, 0.85)
    graphics.fillCircle(-9, 1, 1.8)
    graphics.fillCircle(9, 0, 1.8)
  }

  // 7. 【水生木·滋养定身】(rooted) -> 石青墨绿藤蔓定身囚笼
  if (state.rooted) {
    graphics.lineStyle(1.8, 0x2a5c32, 0.9)
    graphics.lineBetween(-12, 12, -8, -8)
    graphics.lineBetween(12, 12, 8, -8)
    graphics.lineBetween(-13, 4, 13, -2)
    graphics.lineBetween(-13, -2, 13, 5)
  }

  // 8. 【金生水·寒芒碎冰】(frozen) -> 宣纸适配花青霜冰六棱冰雕
  if (state.frozen) {
    const pts = [
      { x: 0, y: -22 },
      { x: 15, y: -11 },
      { x: 15, y: 9 },
      { x: 0, y: 18 },
      { x: -15, y: 9 },
      { x: -15, y: -11 }
    ]
    graphics.fillStyle(0x5b96b8, 0.34)
    graphics.beginPath()
    graphics.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) {
      graphics.lineTo(pts[i].x, pts[i].y)
    }
    graphics.closePath()
    graphics.fillPath()

    graphics.lineStyle(1.5, 0x246896, 0.85)
    graphics.strokePath()
    // 霜青内切棱线
    graphics.lineStyle(0.9, 0xe8f3f8, 0.7)
    graphics.lineBetween(-15, -11, 15, 9)
    graphics.lineBetween(15, -11, -15, 9)
  }
}

/**
 * 第 3 层：播放双印合璧 0.25s 碰撞微横幅（不遮挡血条与路径）
 */
export function playDualSealReactionBanner(
  scene: Phaser.Scene | undefined,
  at: Point,
  sourceWuXing: WuXing,
  targetWuXing: WuXing,
  reactionType: ElementalReactionType
): void {
  if (!scene || !scene.add || !scene.tweens) return

  const meta = REACTION_BANNER_META[reactionType]
  if (!meta) return

  // 触发宣纸流体双色水墨对冲晕染 (inkwash 引擎)
  playDualInkReactionWash(scene, at.x, at.y, sourceWuXing, targetWuXing, 1)
  scene.events?.emit('wuxing:reaction', sourceWuXing, targetWuXing)

  const bannerX = Math.round(at.x)
  const bannerY = Math.round(at.y - 42)
  const container = scene.add.container(bannerX, bannerY)
  container.setDepth(46)

  const srcStyle = INK_WUXING[sourceWuXing] || INK_WUXING.wood
  const tgtStyle = INK_WUXING[targetWuXing] || INK_WUXING.fire

  // 1. 中央微印匾底衬（紧凑 48×20 两字古印，双印合璧瞬间展开，绝不遮挡周围怪群）
  const ribbonW = 48
  const ribbonH = 20
  const ribbonBg = scene.add.graphics()
  ribbonBg.fillStyle(0x1e1b16, 0.92)
  ribbonBg.fillRoundedRect(-ribbonW / 2, -ribbonH / 2, ribbonW, ribbonH, 3)
  ribbonBg.lineStyle(1.4, meta.colorHex, 0.95)
  ribbonBg.strokeRoundedRect(-ribbonW / 2, -ribbonH / 2, ribbonW, ribbonH, 3)
  ribbonBg.setScale(0.2, 1)
  ribbonBg.setAlpha(0)
  container.add(ribbonBg)

  const titleTxt = inkText(scene, 0, 0, meta.title, {
    size: 12,
    color: meta.textColor,
    bold: true,
    originX: 0.5,
    originY: 0.5
  })
  titleTxt.setAlpha(0)
  container.add(titleTxt)

  // 2. 左右双枚五行篆刻印（从两侧向中心合璧碰撞）
  const createMiniSeal = (wxStyle: typeof srcStyle, startX: number) => {
    const seal = scene.add.container(startX, 0)
    const g = scene.add.graphics()
    g.fillStyle(wxStyle.border, 0.95)
    g.fillRoundedRect(-8, -8, 16, 16, 2)
    g.lineStyle(1, 0xfdfbf7, 0.85)
    g.strokeRoundedRect(-8, -8, 16, 16, 2)
    const t = inkText(scene, 0, 0, wxStyle.label, {
      size: 12,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    seal.add([g, t])
    container.add(seal)
    return seal
  }

  const leftSeal = createMiniSeal(srcStyle, -26)
  const rightSeal = createMiniSeal(tgtStyle, 26)

  // 阶段 A（0 ~ 80ms）：双印疾驰合璧碰撞
  scene.tweens.add({
    targets: leftSeal,
    x: -ribbonW / 2 - 9,
    duration: 80,
    ease: 'Back.easeOut'
  })
  scene.tweens.add({
    targets: rightSeal,
    x: ribbonW / 2 + 9,
    duration: 80,
    ease: 'Back.easeOut',
    onComplete: () => {
      if (!container.active) return
      // 阶段 B（合璧瞬间展开 0.25s 横幅）
      ribbonBg.setAlpha(1)
      titleTxt.setAlpha(1)
      scene.tweens.add({
        targets: ribbonBg,
        scaleX: 1,
        duration: 80,
        ease: 'Quad.easeOut'
      })

      // 阶段 C（停留 0.25s 后上浮消散）
      scene.tweens.add({
        targets: container,
        y: bannerY - 12,
        alpha: 0,
        delay: 250,
        duration: 160,
        ease: 'Sine.easeIn',
        onComplete: () => {
          if (container.active) container.destroy()
        }
      })
    }
  })
}

/**
 * 宣纸矿物墨韵版三阶包覆粒子绘制器 (Lv.1 脚下 → Lv.2 半身 → Lv.3 全身冲天)
 *
 * 专对澄心堂浅宣纸底优化：
 * - 底部压一层极淡焦墨微晕，杜绝浅纸上粒子发白发飘；
 * - 严格使用国画矿物色（朱砂/石绿/花青/赭金/黛银）与泥金细星，零赛博荧光感；
 * - Lv.1：脚下紧凑旋涡 + 低空 4 星点；
 * - Lv.2：半身翻卷光流 + 8 升腾星点；
 * - Lv.3：全身冲天双螺旋流光带 + 14 密集星点（底部可选融入生者催生星屑）。
 */
export interface ThreeLevelAuraOptions {
  /** 主导元素 */
  wuXing: WuXing
  /** 包覆等级：1=脚下, 2=半身, 3=全身冲天(相生爆发) */
  level: 1 | 2 | 3
  /** 当前动画相位（秒） */
  timeSec: number
  /** 基础半径（普通怪 18、精英 24、Boss 34） */
  baseRadius?: number
  /** Lv.3 时可选的生者催生星屑颜色 */
  catalystWuXing?: WuXing
}

const MINERAL_AURA_PALETTE: Record<WuXing, { main: number; bright: number; ink: number }> = {
  fire:  { main: 0xc83220, bright: 0xf2b84b, ink: 0x3b120c },
  wood:  { main: 0x38753e, bright: 0x9cd978, ink: 0x17361a },
  water: { main: 0x246896, bright: 0x8ad4f5, ink: 0x102d42 },
  earth: { main: 0xa66820, bright: 0xf2cf72, ink: 0x3d240a },
  metal: { main: 0x607382, bright: 0xf5e8c2, ink: 0x222b32 }
}

export function drawThreeLevelBodyAura(
  g: Phaser.GameObjects.Graphics,
  x: number,
  footY: number,
  options: ThreeLevelAuraOptions
): void {
  const { wuXing, level, timeSec, baseRadius = 20, catalystWuXing } = options
  const pal = MINERAL_AURA_PALETTE[wuXing] ?? MINERAL_AURA_PALETTE.fire
  const rScale = level === 3 ? 1.42 : (level === 2 ? 1.15 : 0.95)
  const r = baseRadius * rScale
  const cx = Math.round(x)
  const fy = Math.round(footY)

  // 1. 宣纸压底微墨晕（增强浅宣纸对比度）
  g.fillStyle(0x1c1814, level === 3 ? 0.16 : 0.09)
  g.fillEllipse(cx, fy, r * 1.9, r * 0.68)

  // 2. 脚底矿物色旋转旋涡环
  const rings = level === 3 ? 3 : (level === 2 ? 2 : 1)
  for (let i = 0; i < rings; i++) {
    const rr = r * (0.65 + i * 0.22)
    g.lineStyle(level === 3 ? 2.2 : 1.5, i === 0 ? pal.main : pal.bright, level === 3 ? 0.78 : 0.56)
    g.strokeEllipse(cx, fy, rr * 2, rr * 0.66)
  }

  // 3. Lv.3 专属：全身冲天双螺旋矿物光带
  const maxH = level === 3 ? baseRadius * 3.4 : (level === 2 ? baseRadius * 1.9 : baseRadius * 0.85)
  if (level === 3) {
    g.lineStyle(2.0, pal.bright, 0.82)
    for (let arm = 0; arm < 2; arm++) {
      g.beginPath()
      const steps = 12
      for (let s = 0; s <= steps; s++) {
        const f = s / steps
        const ang = timeSec * 3.4 + arm * Math.PI + f * 4.8
        const rad = r * (0.68 - f * 0.36)
        const px = cx + Math.cos(ang) * rad
        const py = fy - f * maxH
        if (s === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      }
      g.strokePath()
    }
  }

  // 4. 升腾矿物细星与泥金星屑
  const particleCount = level === 3 ? 12 : (level === 2 ? 7 : 4)
  const catColor = catalystWuXing ? MINERAL_AURA_PALETTE[catalystWuXing]?.main : undefined
  for (let i = 0; i < particleCount; i++) {
    const f = ((i / particleCount) + timeSec * (0.55 + (i % 3) * 0.15)) % 1
    const ang = i * 2.399 + f * 2.2
    const spread = r * (0.35 + (i % 4) * 0.16) * (1 - f * 0.35)
    const px = cx + Math.cos(ang) * spread
    const py = fy - f * maxH
    const useCat = level === 3 && catColor !== undefined && i % 4 === 0 && f < 0.35
    const col = useCat ? catColor : (f < 0.35 ? pal.bright : pal.main)
    const alpha = Math.sin(f * Math.PI) * (level === 3 ? 0.92 : 0.78)
    g.fillStyle(col, alpha)
    g.fillCircle(px, py, (level === 3 ? 2.6 : 1.9) * (1 - f * 0.35))
  }
}
