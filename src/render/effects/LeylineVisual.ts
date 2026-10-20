import Phaser from 'phaser'
import { WuXing } from '@/types'
import { InkColor, INK_WUXING } from '../typography'

/**
 * 水墨法术与阵脉视效生成器 (Ink Leyline & FX Renderer)
 *
 * 专门负责地面 160px 相生阵脉流光、节点光环与水墨粒子视觉绘制。
 */
export interface LeylinePoint {
  x: number
  y: number
  wuXing: WuXing
}

/**
 * 绘制单条 160px 五行相生阵脉双色流光墨线与中点金环节点
 */
export function drawResonanceLeyline(
  graphics: Phaser.GameObjects.Graphics,
  p1: LeylinePoint,
  p2: LeylinePoint,
  options: {
    bgWidth?: number
    lineWidth?: number
    nodeRadius?: number
    nodeBorderColor?: number
  } = {}
): void {
  const {
    bgWidth = 6,
    lineWidth = 2.5,
    nodeRadius = 7,
    nodeBorderColor = InkColor.cinnabar
  } = options

  const c1 = INK_WUXING[p1.wuXing]?.border ?? InkColor.cinnabar
  const c2 = INK_WUXING[p2.wuXing]?.border ?? InkColor.cinnabar

  const mx = (p1.x + p2.x) / 2
  const my = (p1.y + p2.y) / 2

  // 1. 外层水墨晕染底线
  graphics.lineStyle(bgWidth, InkColor.ink, 0.18)
  graphics.beginPath()
  graphics.moveTo(p1.x, p1.y)
  graphics.lineTo(p2.x, p2.y)
  graphics.strokePath()

  // 2. 双色五行相生流光连线（前半段 p1 五行色，后半段 p2 五行色）
  graphics.lineStyle(lineWidth, c1, 0.78)
  graphics.beginPath()
  graphics.moveTo(p1.x, p1.y)
  graphics.lineTo(mx, my)
  graphics.strokePath()

  graphics.lineStyle(lineWidth, c2, 0.78)
  graphics.beginPath()
  graphics.moveTo(mx, my)
  graphics.lineTo(p2.x, p2.y)
  graphics.strokePath()

  // 3. 连线中点阵脉金石节点
  graphics.fillStyle(InkColor.paperPanel, 0.92)
  graphics.fillCircle(mx, my, nodeRadius)
  graphics.lineStyle(1.5, nodeBorderColor, 0.85)
  graphics.strokeCircle(mx, my, nodeRadius)
}

export interface PreviewLeylinePartner {
  partnerX: number
  partnerY: number
  partnerWuXing: WuXing
  partnerRange: number
  partnerName: string
  reactionTitle: string
}

const GENERATING_REACTION_TITLE: Record<string, string> = {
  'water->wood': '水生木·滋养 +35%',
  'wood->water': '水生木·滋养 +35%',
  'wood->fire': '木生火·燎原 +35%',
  'fire->wood': '木生火·燎原 +35%',
  'fire->earth': '火生土·熔岩 +35%',
  'earth->fire': '火生土·熔岩 +35%',
  'earth->metal': '土生金·淬刃 +35%',
  'metal->earth': '土生金·淬刃 +35%',
  'metal->water': '金生水·碎冰 +35%',
  'water->metal': '金生水·碎冰 +35%'
}

export function getGeneratingReactionPreviewTitle(wx1: WuXing, wx2: WuXing): string | null {
  return GENERATING_REACTION_TITLE[`${wx1}->${wx2}`] ?? null
}

/**
 * 绘制拖拽武将时的 160px 相生阵脉实时预览：
 * 1. 自身 160px 阵脉感应虚线圆；
 * 2. 与 160px 内相生搭档的高亮预览连线；
 * 3. 双方射程圆微亮交叠区提示（直观看出 +35% 交叠火力区）。
 */
export function drawDragPreviewLeylines(
  graphics: Phaser.GameObjects.Graphics,
  dragPos: { x: number; y: number; wuXing: WuXing; range: number },
  partners: PreviewLeylinePartner[],
  maxDistance: number = 160
): void {
  const dragColor = INK_WUXING[dragPos.wuXing]?.border ?? InkColor.cinnabar

  // 1. 绘制 160px 阵脉感应虚线圈
  const segments = 36
  const step = (Math.PI * 2) / segments
  graphics.lineStyle(1.2, dragColor, 0.38)
  for (let i = 0; i < segments; i += 2) {
    const a1 = i * step
    const a2 = (i + 1) * step
    graphics.beginPath()
    graphics.arc(dragPos.x, dragPos.y, maxDistance, a1, a2, false)
    graphics.strokePath()
  }

  // 2. 绘制拖拽武将自身射程圆（淡墨底）
  graphics.fillStyle(dragColor, 0.05)
  graphics.fillCircle(dragPos.x, dragPos.y, dragPos.range)
  graphics.lineStyle(1.2, dragColor, 0.45)
  graphics.strokeCircle(dragPos.x, dragPos.y, dragPos.range)

  // 3. 若 160px 内存在可结阵的相生搭档，高亮双圆交叠与预览阵脉连线
  for (const p of partners) {
    const pColor = INK_WUXING[p.partnerWuXing]?.border ?? InkColor.cinnabar

    // 搭档射程圆微亮显示，直观呈現两圆交叠区
    graphics.fillStyle(pColor, 0.06)
    graphics.fillCircle(p.partnerX, p.partnerY, p.partnerRange)
    graphics.lineStyle(1.4, pColor, 0.55)
    graphics.strokeCircle(p.partnerX, p.partnerY, p.partnerRange)

    // 绘制预览阵脉流光线
    drawResonanceLeyline(
      graphics,
      { x: dragPos.x, y: dragPos.y, wuXing: dragPos.wuXing },
      { x: p.partnerX, y: p.partnerY, wuXing: p.partnerWuXing },
      { bgWidth: 8, lineWidth: 3, nodeRadius: 8, nodeBorderColor: InkColor.cinnabar }
    )
  }
}

