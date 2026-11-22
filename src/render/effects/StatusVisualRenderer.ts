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

  // 1. 【水·湿】(wet) -> 脚底沧浪水波双环
  if (state.wet) {
    graphics.lineStyle(1.5, 0x29b6f6, 0.75)
    graphics.strokeEllipse(0, 12, 28 + waveOffset * 2, 9)
    graphics.lineStyle(1, 0x81d4fa, 0.5)
    graphics.strokeEllipse(0, 12, 20 - waveOffset, 5.5)
  }

  // 2. 【火生土·熔岩焦土】(magma) -> 脚底赤金熔岩裂纹池
  if (state.magma) {
    graphics.fillStyle(0xbf360c, 0.28)
    graphics.fillEllipse(0, 13, 32, 11)
    graphics.lineStyle(1.4, 0xff6d00, 0.8)
    graphics.strokeEllipse(0, 13, 32, 11)
  }

  // 3. 【木·毒】(poison) -> 躯干青翠藤蔓蚀纹
  if (state.poisonLayers && state.poisonLayers > 0) {
    const alpha = Math.min(0.9, 0.45 + state.poisonLayers * 0.15)
    graphics.lineStyle(1.6, 0x43a047, alpha)
    graphics.beginPath()
    graphics.arc(-2, 0, 11, 0.3, Math.PI - 0.3, false)
    graphics.strokePath()
    // 毒蚀叶片小点
    graphics.fillStyle(0x66bb6a, alpha)
    graphics.fillCircle(-10, 2, 2)
    graphics.fillCircle(9, 3, 2)
    if (state.poisonLayers >= 2) {
      graphics.fillCircle(0, 8, 2.2)
    }
  }

  // 4. 【金·裂】(bleed) -> 躯干朱砂破甲斜裂痕 + 滴血墨点
  if (state.bleed) {
    graphics.lineStyle(2, 0xffca28, 0.9)
    graphics.lineBetween(-8, -8, 7, 5)
    graphics.lineStyle(1.5, 0xd32f2f, 0.95)
    graphics.lineBetween(-6, -4, 8, 8)
    // 随步伐滴落的朱砂血珠
    graphics.fillStyle(0xd32f2f, 0.9)
    graphics.fillCircle(6, 9 + Math.abs(waveOffset), 2)
    graphics.fillCircle(-5, 6 + Math.abs(waveOffset) * 0.6, 1.6)
  }

  // 5. 【土·重】(heavy) -> 躯干玄岳十字镇印（泰山压顶视觉）
  if (state.heavy) {
    const yOff = Math.abs(waveOffset) * 0.5
    graphics.lineStyle(2, 0x8d6e63, 0.88)
    // 顶部横镇杠与十字中轴
    graphics.lineBetween(-11, -9 + yOff, 11, -9 + yOff)
    graphics.lineBetween(-7, -5 + yOff, 7, -5 + yOff)
    graphics.lineBetween(0, -11 + yOff, 0, 3 + yOff)
  }

  // 6. 【火·灼】(burn) -> 躯干两侧升腾赤火余烬
  if (state.burn) {
    graphics.fillStyle(0xff5722, 0.82)
    graphics.fillTriangle(-12, 4, -9, -6 - waveOffset, -6, 4)
    graphics.fillTriangle(12, 3, 9, -7 + waveOffset, 6, 3)
    graphics.fillStyle(0xffca28, 0.85)
    graphics.fillCircle(-9, 1, 1.8)
    graphics.fillCircle(9, 0, 1.8)
  }

  // 7. 【水生木·滋养定身】(rooted) -> 藤蔓定身囚笼（第 4 层反应持续视觉）
  if (state.rooted) {
    graphics.lineStyle(2, 0x2e7d32, 0.92)
    graphics.lineBetween(-12, 12, -8, -8)
    graphics.lineBetween(12, 12, 8, -8)
    graphics.lineBetween(-13, 4, 13, -2)
    graphics.lineBetween(-13, -2, 13, 5)
  }

  // 8. 【金生水·寒芒碎冰】(frozen) -> 半透明六棱冰雕（第 4 层反应持续视觉）
  if (state.frozen) {
    const pts = [
      { x: 0, y: -22 },
      { x: 15, y: -11 },
      { x: 15, y: 9 },
      { x: 0, y: 18 },
      { x: -15, y: 9 },
      { x: -15, y: -11 }
    ]
    graphics.fillStyle(0x80d8ff, 0.42)
    graphics.beginPath()
    graphics.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) {
      graphics.lineTo(pts[i].x, pts[i].y)
    }
    graphics.closePath()
    graphics.fillPath()

    graphics.lineStyle(1.6, 0xe1f5fe, 0.9)
    graphics.strokePath()
    // 冰晶内切棱线
    graphics.lineStyle(0.9, 0xffffff, 0.55)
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
