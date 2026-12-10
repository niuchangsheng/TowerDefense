import type Phaser from 'phaser'
import {
  getGemName,
  GEM_STAT_LABELS,
  GEM_STAT_RANGES
} from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { GemStatType, WuXing, WuXingGenerate, WuXingGeneratedBy } from '@/types'
import { WUXING_PALETTE } from '@/data/mechanics'
import { GEM_RARITY_LABELS } from '@/rendering/GemIconRenderer'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  inkText,
  createInkButton
} from '@/ui/InkTheme'
import type { EquipmentWorkshopHost } from './EquipmentWorkshopDialogs'
import { getGemAveragePercentile } from './equipmentTextFormatters'

// 按真正五行顺生闭环排布：金 → 水 → 木 → 火 → 土（每行生下一行）
export const MATRIX_WUXINGS: readonly WuXing[] = ['metal', 'water', 'wood', 'fire', 'earth']
const MATRIX_STATS: readonly GemStatType[] = [
  'attack',
  'attackSpeed',
  'attackRange',
  'critRate',
  'critDamage'
]

const TIGER_ARTIFACT_IDS = new Set([
  'artifact_qinglong',
  'artifact_shemao',
  'artifact_longdan',
  'artifact_sherigong',
  'artifact_zhanjin'
])

export interface GemCompendiumState {
  selectedWx: WuXing
  selectedLv: 1 | 2 | 3 | 4 | 5
  adaptTab: 'same' | 'gen'
}

export interface GemCompendiumCallbacks {
  onStateChange: () => void
  onSwitchToSynth: (wx: WuXing, lv: number) => void
  onOpenQuartermaster: () => void
  onClose: () => void
}

/**
 * 提炼 2 枚带语义标签的关键数值芯片（杜绝裸数字）
 */
function extractMatrixEffectChips(raw: string): string[] {
  const clean = raw.replace(/\s+/g, '')
  const matches = clean.match(
    /(?:伤害(?:提升至)?|额外造成|暴击[率伤]?|暴伤|爆炸[伤半][害径]|半径|范围|攻速|冷却|定身|冰封|破甲|易伤|增伤|减速|流血|真伤|持续|最大生命|削减)[^，。；、!！（）()]{0,3}[+-]?\d+(?:\.\d+)?[%s秒层倍码]?|\d+(?:\.\d+)?%[\u4e00-\u9fa5]{2,5}/g
  )
  if (!matches) return []
  const uniq: string[] = []
  for (const m of matches) {
    const s = m.trim()
    if (s.length >= 3 && s.length <= 12 && /[\u4e00-\u9fa5]/.test(s) && !uniq.includes(s)) {
      uniq.push(s)
      if (uniq.length >= 2) break
    }
  }
  return uniq
}

/**
 * 统计 5×5 灵石图谱已收录格数与当前可三合一升阶组数
 */
export function getGemCompendiumStats(host: EquipmentWorkshopHost): {
  collectedCells: number
  readySynthGroups: number
} {
  let collectedCells = 0
  let readySynthGroups = 0
  for (const wx of MATRIX_WUXINGS) {
    for (let lv = 1; lv <= 5; lv++) {
      const cnt = host.equipmentManager.getGemCountByWuXingAndLevel(wx, lv)
      if (cnt > 0) collectedCells++
      if (cnt >= 3 && lv < 5) readySynthGroups++
    }
  }
  return { collectedCells, readySynthGroups }
}

/**
 * 【灵石鉴 · 5×5 顺生矩阵与鉴石台】主体渲染器（内嵌于【三才炼石坊】双模式弹窗）
 * - 左屏：按「金 → 水 → 木 → 火 → 土」真五行顺生闭环排布 5×5 藏石矩阵，行列头与闭环皆可快切，满 3 颗格轻标翡翠「升」角标
 * - 右屏：深宣标本台 + 五大基础词条相对满阶刻度尺（标出库藏最佳点位）+ 原位切换「2★同源 | 4★相生」神兵寻主卡 + 零闪烁原地切至三才升阶
 */
export function renderGemCompendiumMatrixBody(
  scene: Phaser.Scene,
  dynamicGroup: Phaser.GameObjects.Container,
  host: EquipmentWorkshopHost,
  state: GemCompendiumState,
  callbacks: GemCompendiumCallbacks,
  topY: number = 88,
  bodyH: number = 462
): void {
  const findTigerArtifactByWuXing = (wx: WuXing) =>
    artifacts.find(
      (a) => TIGER_ARTIFACT_IDS.has(a.id) && a.gemSocket?.requiredWuXing === wx
    )

  const selectedWx = state.selectedWx
  const selectedLv = state.selectedLv
  const adaptTab = state.adaptTab

  // ===== 1. 左屏：5×5 五行顺生藏石矩阵（x = 22..556, y = topY..topY+bodyH） =====
  const leftX = 22
  const leftW = 534
  const gridStartX = 82
  const colHeadY = topY + 14
  const gridStartY = topY + 28
  const colW = 88
  const colGap = 6
  const rowH = 72
  const rowGap = 6

  const matrixBg = scene.add.graphics()
  matrixBg.fillStyle(0xf8f4ea, 0.96)
  matrixBg.fillRoundedRect(leftX, topY, leftW, bodyH, 6)
  matrixBg.lineStyle(1.1, InkColor.inkFaint, 0.42)
  matrixBg.strokeRoundedRect(leftX, topY, leftW, bodyH, 6)
  dynamicGroup.add(matrixBg)

  // 左上角顺生标识
  dynamicGroup.add(
    inkText(scene, 53, colHeadY, '顺生↓', {
      size: 12,
      color: '#78520e',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )

  // 列头：Lv.1 ~ Lv.5（点击整列切阶，带悬停高光）
  for (let lv = 1; lv <= 5; lv++) {
    const cx = gridStartX + (lv - 1) * (colW + colGap) + Math.round(colW / 2)
    const isLvActive = lv === selectedLv
    const shortRarity = ['凡', '良', '精', '珍', '神'][lv - 1]
    const lg = scene.add.graphics()
    const drawColHead = (hovered: boolean) => {
      lg.clear()
      lg.fillStyle(isLvActive ? InkColor.cinnabar : hovered ? 0xfffdf8 : 0xf1ece0, 0.96)
      lg.fillRoundedRect(cx - 42, colHeadY - 10, 84, 20, 4)
      lg.lineStyle(
        isLvActive || hovered ? 1.1 : 0.9,
        isLvActive || hovered ? InkColor.cinnabar : InkColor.inkFaint,
        isLvActive ? 0.95 : hovered ? 0.85 : 0.4
      )
      lg.strokeRoundedRect(cx - 42, colHeadY - 10, 84, 20, 4)
    }
    drawColHead(false)
    dynamicGroup.add(lg)

    dynamicGroup.add(
      inkText(scene, cx, colHeadY, `Lv.${lv}·${shortRarity}`, {
        size: 12,
        color: isLvActive ? '#fbf7ee' : '#383228',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    const hit = scene.add.zone(cx, colHeadY, 84, 22).setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      if (!isLvActive) drawColHead(true)
    })
    hit.on('pointerout', () => {
      if (!isLvActive) drawColHead(false)
    })
    hit.on('pointerup', () => {
      SoundFX.tick(0.2)
      state.selectedLv = lv as 1 | 2 | 3 | 4 | 5
      callbacks.onStateChange()
    })
    dynamicGroup.add(hit)
  }

  MATRIX_WUXINGS.forEach((wx, rIdx) => {
    const ry = gridStartY + rIdx * (rowH + rowGap)
    const pal = WUXING_PALETTE[wx]
    const isRowActive = wx === selectedWx

    // 行标（点击整行切五行，带悬停提亮）
    const rhG = scene.add.graphics()
    const drawRowHead = (hovered: boolean) => {
      rhG.clear()
      rhG.fillStyle(isRowActive ? pal.color : hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
      rhG.fillRoundedRect(30, ry, 46, rowH, 5)
      rhG.lineStyle(1.2, pal.border, isRowActive || hovered ? 0.98 : 0.58)
      rhG.strokeRoundedRect(30, ry, 46, rowH, 5)
      if (!isRowActive) {
        rhG.fillStyle(pal.color, 0.92)
        rhG.fillRoundedRect(30, ry, 3.5, rowH, { tl: 5, bl: 5, tr: 0, br: 0 })
      }
    }
    drawRowHead(false)
    dynamicGroup.add(rhG)

    dynamicGroup.add(
      inkText(scene, 53, ry + Math.round(rowH / 2), pal.char, {
        size: 16,
        variant: 'calligraphy',
        color: isRowActive ? '#fbf7ee' : pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    const rHit = scene.add
      .zone(53, ry + Math.round(rowH / 2), 46, rowH)
      .setInteractive({ useHandCursor: true })
    rHit.on('pointerover', () => {
      if (!isRowActive) drawRowHead(true)
    })
    rHit.on('pointerout', () => {
      if (!isRowActive) drawRowHead(false)
    })
    rHit.on('pointerup', () => {
      SoundFX.tick(0.2)
      state.selectedWx = wx
      callbacks.onStateChange()
    })
    dynamicGroup.add(rHit)

    for (let lv = 1; lv <= 5; lv++) {
      const cx = gridStartX + (lv - 1) * (colW + colGap)
      const isSelected = wx === selectedWx && lv === selectedLv
      const ownedCount = host.equipmentManager.getGemCountByWuXingAndLevel(wx, lv)
      const owned = ownedCount > 0
      const canSynthCell = ownedCount >= 3 && lv < 5
      const gemName = getGemName({ id: '', wuXing: wx, level: lv })

      const cellG = scene.add.graphics()
      const drawCell = (hovered: boolean) => {
        cellG.clear()
        if (isSelected) {
          cellG.fillStyle(0xc9a342, 0.24)
          cellG.fillRoundedRect(cx - 2, ry - 2, colW + 4, rowH + 4, 7)
        }
        cellG.fillStyle(
          isSelected ? 0xfffdf8 : hovered ? 0xfffdf6 : owned ? 0xfcf9f2 : 0xf2ede2,
          owned || isSelected || hovered ? 0.99 : 0.84
        )
        cellG.fillRoundedRect(cx, ry, colW, rowH, 5)
        cellG.lineStyle(
          isSelected ? 1.8 : hovered ? 1.4 : 1,
          isSelected ? InkColor.cinnabar : hovered ? pal.color : owned ? pal.border : InkColor.inkFaint,
          isSelected ? 0.98 : hovered ? 0.92 : owned ? 0.65 : 0.34
        )
        cellG.strokeRoundedRect(cx, ry, colW, rowH, 5)
        if (owned || isSelected || hovered) {
          cellG.fillStyle(isSelected ? InkColor.cinnabar : pal.color, 0.94)
          cellG.fillRoundedRect(cx, ry, colW, 3, { tl: 5, tr: 5, bl: 0, br: 0 })
        }
      }
      drawCell(false)
      dynamicGroup.add(cellG)

      const iconKey = `gem_icon_${wx}_${lv}`
      if (scene.textures.exists(iconKey)) {
        dynamicGroup.add(
          scene.add
            .image(cx + Math.round(colW / 2), ry + 26, iconKey)
            .setScale(0.58)
            .setAlpha(owned || isSelected ? 1 : 0.45)
        )
      }

      // 左上角拥有数 / 右上角轻翡翠「升」角标（区别于合炼主按钮朱砂，保持图谱静谧辨识度）
      if (owned) {
        dynamicGroup.add(
          inkText(scene, cx + 6, ry + 12, `×${ownedCount}`, {
            size: 12,
            color: pal.hex,
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
      }
      if (canSynthCell) {
        const upG = scene.add.graphics()
        upG.fillStyle(0x3b6b38, 0.94)
        upG.fillRoundedRect(cx + colW - 21, ry + 5, 17, 15, 3)
        dynamicGroup.add(upG)
        dynamicGroup.add(
          inkText(scene, cx + colW - 13, ry + 12, '升', {
            size: 12,
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      dynamicGroup.add(
        inkText(scene, cx + Math.round(colW / 2), ry + 56, gemName, {
          size: 12,
          color: isSelected ? InkText.cinnabar : owned ? '#1f1b16' : '#5e5546',
          bold: isSelected || owned,
          originX: 0.5,
          originY: 0.5
        })
      )

      const hit = scene.add
        .zone(cx + Math.round(colW / 2), ry + Math.round(rowH / 2), colW, rowH)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => {
        if (!isSelected) drawCell(true)
      })
      hit.on('pointerout', () => {
        if (!isSelected) drawCell(false)
      })
      hit.on('pointerup', () => {
        SoundFX.tick(0.2)
        state.selectedWx = wx
        state.selectedLv = lv as 1 | 2 | 3 | 4 | 5
        callbacks.onStateChange()
      })
      dynamicGroup.add(hit)
    }
  })

  // 左侧底部：统一命名五行顺生闭环带（明确元素名，含「↺金」首尾闭环提示）
  const cycY = topY + bodyH - 42
  const cycH = 34
  const cycMidY = cycY + Math.round(cycH / 2)
  const cycG = scene.add.graphics()
  cycG.fillStyle(0xfcf9f2, 0.98)
  cycG.fillRoundedRect(30, cycY, leftW - 16, cycH, 5)
  cycG.lineStyle(1, InkColor.inkFaint, 0.35)
  cycG.strokeRoundedRect(30, cycY, leftW - 16, cycH, 5)
  dynamicGroup.add(cycG)

  const genByWx = WuXingGeneratedBy[selectedWx]
  const genToWx = WuXingGenerate[selectedWx]
  const curSelPal = WUXING_PALETTE[selectedWx]
  dynamicGroup.add(
    inkText(scene, 40, cycMidY, '顺生闭环', {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )

  const nodeStartX = 102
  const nodeW = 60
  const nodeStep = 78
  MATRIX_WUXINGS.forEach((wx, idx) => {
    const nx = nodeStartX + idx * nodeStep
    const p = WUXING_PALETTE[wx]
    const isSel = wx === selectedWx
    const isGenBy = wx === genByWx
    const isGenTo = wx === genToWx
    const isRel = isGenBy || isGenTo

    const ng = scene.add.graphics()
    const drawNode = (hovered: boolean) => {
      ng.clear()
      ng.fillStyle(isSel ? p.color : isRel ? p.fill : hovered ? 0xfffdf8 : 0xf2ede2, 0.98)
      ng.fillRoundedRect(nx, cycY + 6, nodeW, 22, 4)
      ng.lineStyle(isSel || isRel || hovered ? 1.2 : 0.8, p.border, isSel || isRel || hovered ? 0.92 : 0.42)
      ng.strokeRoundedRect(nx, cycY + 6, nodeW, 22, 4)
    }
    drawNode(false)
    dynamicGroup.add(ng)

    const tag = isSel
      ? `${p.char}·当前`
      : isGenBy
        ? `${p.char}生${curSelPal.char}`
        : isGenTo
          ? `${curSelPal.char}生${p.char}`
          : `${p.char}系`
    dynamicGroup.add(
      inkText(scene, nx + Math.round(nodeW / 2), cycMidY, tag, {
        size: 12,
        color: isSel ? '#fbf7ee' : p.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    if (idx < 4) {
      dynamicGroup.add(
        inkText(scene, nx + nodeW + 9, cycMidY, '→', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    }
    const nHit = scene.add
      .zone(nx + Math.round(nodeW / 2), cycMidY, nodeW, 24)
      .setInteractive({ useHandCursor: true })
    nHit.on('pointerover', () => {
      if (!isSel) drawNode(true)
    })
    nHit.on('pointerout', () => {
      if (!isSel) drawNode(false)
    })
    nHit.on('pointerup', () => {
      SoundFX.tick(0.2)
      state.selectedWx = wx
      callbacks.onStateChange()
    })
    dynamicGroup.add(nHit)
  })

  // 末位补齐闭环回绕提示（土 → ↺金）
  dynamicGroup.add(
    inkText(scene, 536, cycMidY, '↺金', {
      size: 12,
      color: '#78520e',
      bold: true,
      originX: 1,
      originY: 0.5
    })
  )

  // ===== 2. 右屏：深宣鉴石台与神兵寻主（x = 568, w = 350, y = topY..topY+bodyH） =====
  const rx = 568
  const rw = 350
  const selPal = WUXING_PALETTE[selectedWx]
  const selGemName = getGemName({ id: '', wuXing: selectedWx, level: selectedLv })
  const ownedGemsInCell = host.equipmentManager.getGemsByWuXingAndLevel(selectedWx, selectedLv)
  const selOwnedCount = ownedGemsInCell.length
  const bestOwnedGem =
    selOwnedCount > 0
      ? [...ownedGemsInCell].sort(
          (a, b) => getGemAveragePercentile(b) - getGemAveragePercentile(a)
        )[0]
      : null
  const bestPct = bestOwnedGem ? Math.round(getGemAveragePercentile(bestOwnedGem) * 100) : 0
  const rarityFull = GEM_RARITY_LABELS[selectedLv] || `Lv.${selectedLv}`

  // --- 卡片 1：深宣实景灵石标本台（h = 78） ---
  const specY = topY
  const specH = 78
  const specG = scene.add.graphics()
  specG.fillStyle(0x181410, 0.98)
  specG.fillRoundedRect(rx, specY, rw, specH, 6)
  specG.lineStyle(1.4, selectedLv === 5 ? 0xd4af37 : selPal.border, 0.85)
  specG.strokeRoundedRect(rx, specY, rw, specH, 6)
  specG.fillStyle(selPal.color, 0.24)
  specG.fillCircle(rx + 44, specY + 39, 28)
  specG.lineStyle(1.2, selPal.glow, 0.85)
  specG.strokeCircle(rx + 44, specY + 39, 24)
  dynamicGroup.add(specG)

  const bigIconKey = `gem_icon_${selectedWx}_${selectedLv}`
  if (scene.textures.exists(bigIconKey)) {
    dynamicGroup.add(scene.add.image(rx + 44, specY + 39, bigIconKey).setScale(0.82))
  }

  dynamicGroup.add(
    inkText(scene, rx + 84, specY + 20, `Lv.${selectedLv} ${selGemName}`, {
      size: 17,
      variant: 'calligraphy',
      color: selectedLv === 5 ? '#f5dfa2' : '#fbf7ee',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  dynamicGroup.add(
    inkText(scene, rx + 84, specY + 41, `${selPal.char}系灵石 · ${rarityFull}`, {
      size: 12,
      color: '#d6cab4',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )

  const statusStr =
    selOwnedCount > 0 ? `库藏 ×${selOwnedCount}  ｜  最高品相 ${bestPct}%` : '暂未收录此阶灵石'
  dynamicGroup.add(
    inkText(scene, rx + 84, specY + 61, statusStr, {
      size: 12,
      color: selOwnedCount > 0 ? '#a8e6a3' : '#b8ad98',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )

  // --- 卡片 2：五大词条 [Min ~ Max] 相对满阶刻度尺（h = 146） ---
  const rngY = specY + specH + 7
  const rngH = 146
  const rngG = scene.add.graphics()
  rngG.fillStyle(0xfcf9f2, 0.98)
  rngG.fillRoundedRect(rx, rngY, rw, rngH, 6)
  rngG.lineStyle(1.1, selPal.border, 0.58)
  rngG.strokeRoundedRect(rx, rngY, rw, rngH, 6)
  rngG.fillStyle(selPal.color, 0.94)
  rngG.fillRoundedRect(rx, rngY, 4, rngH, { tl: 6, bl: 6, tr: 0, br: 0 })
  dynamicGroup.add(rngG)

  dynamicGroup.add(
    inkText(scene, rx + 14, rngY + 16, '◆ 词条随机区间（相对 Lv.5 满阶）', {
      size: 12,
      color: selPal.hex,
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  if (selOwnedCount > 0) {
    dynamicGroup.add(
      inkText(scene, rx + rw - 12, rngY + 16, '◆ 标点=库藏最佳', {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )
  }

  const bestStatInCell: Partial<Record<GemStatType, number>> = {}
  ownedGemsInCell.forEach((g) => {
    ;(g.affixes || []).forEach((af) => {
      const prev = bestStatInCell[af.stat] ?? -1
      if (af.value > prev) bestStatInCell[af.stat] = af.value
    })
  })

  MATRIX_STATS.forEach((stat, idx) => {
    const sy = rngY + 36 + idx * 22
    const rCur = GEM_STAT_RANGES[stat][selectedLv]
    const rMax5 = GEM_STAT_RANGES[stat][5].max

    dynamicGroup.add(
      inkText(scene, rx + 14, sy, GEM_STAT_LABELS[stat], {
        size: 12,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const trackX = rx + 72
    const trackW = 112
    const barG = scene.add.graphics()
    barG.fillStyle(0xe8e1d2, 0.96)
    barG.fillRoundedRect(trackX, sy - 4, trackW, 8, 4)

    const startFrac = Math.min(1, rCur.min / rMax5)
    const endFrac = Math.min(1, rCur.max / rMax5)
    const segX = trackX + Math.round(trackW * startFrac)
    const segW = Math.max(8, Math.round(trackW * (endFrac - startFrac)))
    barG.fillStyle(selectedLv === 5 ? InkColor.cinnabar : selPal.color, 0.88)
    barG.fillRoundedRect(segX, sy - 4, segW, 8, 4)

    const ownedBest = bestStatInCell[stat]
    if (ownedBest !== undefined) {
      const dotX = trackX + Math.round(trackW * Math.min(1, ownedBest / rMax5))
      barG.fillStyle(InkColor.cinnabar, 1)
      barG.fillCircle(dotX, sy, 4.5)
      barG.lineStyle(1.2, 0xfff8e1, 0.95)
      barG.strokeCircle(dotX, sy, 4.5)
    }
    dynamicGroup.add(barG)

    const rangeText = `${(rCur.min * 100).toFixed(1)}~${(rCur.max * 100).toFixed(1)}%`
    if (ownedBest !== undefined) {
      dynamicGroup.add(
        inkText(scene, rx + rw - 12, sy, `优${(ownedBest * 100).toFixed(1)}% (${rangeText})`, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    } else {
      dynamicGroup.add(
        inkText(scene, rx + rw - 12, sy, rangeText, {
          size: 12,
          color: selectedLv === 5 ? InkText.cinnabar : '#383228',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    }
  })

  // --- 卡片 3：双槽适配神兵共鸣卡（支持原位切换 2★同源 | 4★相生） ---
  const adY = rngY + rngH + 7
  const adH = 178
  const sameArt = findTigerArtifactByWuXing(selectedWx)
  const genArt = findTigerArtifactByWuXing(genToWx)
  const genPal = WUXING_PALETTE[genToWx]

  const adG = scene.add.graphics()
  adG.fillStyle(0xfcf9f2, 0.98)
  adG.fillRoundedRect(rx, adY, rw, adH, 6)
  adG.lineStyle(1.1, adaptTab === 'same' ? selPal.border : genPal.border, 0.62)
  adG.strokeRoundedRect(rx, adY, rw, adH, 6)
  dynamicGroup.add(adG)

  const tabBtnW = 160
  const adTabs: Array<{ key: 'same' | 'gen'; label: string; col: number }> = [
    { key: 'same', label: `2★ 同源 · ${(sameArt?.name || '本命').slice(0, 4)}`, col: selPal.color },
    { key: 'gen', label: `4★ ${selPal.char}生${genPal.char} · ${(genArt?.name || '相生').slice(0, 4)}`, col: genPal.color }
  ]
  adTabs.forEach((t, idx) => {
    const act = adaptTab === t.key
    const bx = rx + 12 + idx * (tabBtnW + 6) + Math.round(tabBtnW / 2)
    dynamicGroup.add(
      createInkButton(scene, bx, adY + 20, tabBtnW, 24, t.label, {
        fill: act ? t.col : 0xf1ece0,
        hoverFill: act ? t.col : 0xfcf9f2,
        textColor: act ? '#fbf7ee' : '#383228',
        fontSize: 12,
        stroke: act ? t.col : InkColor.inkFaint,
        onClick: () => {
          SoundFX.tick(0.2)
          state.adaptTab = t.key
          callbacks.onStateChange()
        }
      })
    )
  })

  const activeArt = adaptTab === 'same' ? sameArt : genArt
  const activePal = adaptTab === 'same' ? selPal : genPal
  const rawEff =
    adaptTab === 'same'
      ? sameArt?.exclusiveResonance?.sameLevelDescs?.[selectedLv] ||
        sameArt?.exclusiveResonance?.sameEffectDesc ||
        ''
      : genArt?.exclusiveResonance?.generatingLevelDescs?.[selectedLv] ||
        genArt?.exclusiveResonance?.generatingEffectDesc ||
        ''
  const cleanEff = rawEff
    .replace(/^Lv\.\d+\s*[^:：]+[:：]\s*/, '')
    .replace(/\n/g, ' ')
    .replace(/[！!。]+$/, '')
    .trim()

  const iconBoxG = scene.add.graphics()
  iconBoxG.fillStyle(0x26211b, 0.92)
  iconBoxG.fillRoundedRect(rx + 12, adY + 38, 40, 40, 5)
  iconBoxG.lineStyle(1, activePal.border, 0.78)
  iconBoxG.strokeRoundedRect(rx + 12, adY + 38, 40, 40, 5)
  dynamicGroup.add(iconBoxG)

  if (activeArt?.image && scene.textures.exists(activeArt.image)) {
    dynamicGroup.add(scene.add.image(rx + 32, adY + 58, activeArt.image).setDisplaySize(36, 36))
  }

  const heroName = activeArt?.exclusiveResonance?.heroName || '五虎上将'
  const heroId = activeArt?.exclusiveResonance?.heroId || ''
  dynamicGroup.add(
    inkText(scene, rx + 60, adY + 47, `《${activeArt?.name || '本命神兵'}》 · ${heroName}`, {
      size: 13,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )

  const chips = extractMatrixEffectChips(cleanEff)
  let cxChip = rx + 60
  chips.forEach((lbl) => {
    const cg = scene.add.graphics()
    const ct = inkText(scene, 0, adY + 69, lbl, {
      size: 12,
      color: activePal.hex,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const cw = Math.round(ct.width + 12)
    if (cxChip + cw > rx + rw - 12) {
      ct.destroy()
      cg.destroy()
      return
    }
    ct.setX(Math.round(cxChip + cw / 2))
    cg.fillStyle(activePal.fill, 0.95)
    cg.fillRoundedRect(cxChip, adY + 60, cw, 18, 3)
    dynamicGroup.add([cg, ct])
    cxChip += cw + 5
  })

  const effTxt = inkText(scene, rx + 12, adY + 84, cleanEff, {
    size: 12,
    color: '#26211b',
    wrapWidth: rw - 24,
    lineSpacing: 2,
    originX: 0,
    originY: 0
  })
  const maxEffH = adH - 118
  if (effTxt.height > maxEffH && maxEffH > 16) {
    effTxt.setScale(Math.max(0.86, maxEffH / effTxt.height))
  }
  dynamicGroup.add(effTxt)

  if (activeArt) {
    dynamicGroup.add(
      createInkButton(scene, rx + 96, adY + adH - 18, 152, 24, '查看此神兵 ▸', {
        fill: 0xf6ece8,
        hoverFill: 0xfcf9f2,
        textColor: InkText.cinnabar,
        fontSize: 12,
        stroke: InkColor.cinnabar,
        onClick: () => {
          const inst = host.equipmentManager
            .getOwnedEquipment()
            .find((e) => e.equipmentId === activeArt.id)
          if (inst) {
            SoundFX.tick(0.22)
            callbacks.onClose()
            host.setCurrentTab('artifact')
            host.selectEquipment(inst)
          } else {
            host.showMessage(`尚未铸成《${activeArt.name}》，可前往【蒲元熔炉】查看`)
          }
        }
      })
    )
    dynamicGroup.add(
      createInkButton(scene, rx + rw - 96, adY + adH - 18, 152, 24, `前往${heroName} ▸`, {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 12,
        stroke: InkColor.inkFaint,
        onClick: () => {
          if (heroId) {
            SoundFX.tick(0.22)
            callbacks.onClose()
            host.navigateToHero(heroId)
          }
        }
      })
    )
  }

  // --- 卡片 4：底部原地切页行动条（零关窗闪烁，同弹窗直切至三才合炼！） ---
  const ctaY = topY + bodyH - 19
  const prevLvCount =
    selectedLv > 1
      ? host.equipmentManager.getGemCountByWuXingAndLevel(selectedWx, selectedLv - 1)
      : 0

  if (selOwnedCount >= 3 && selectedLv < 5) {
    dynamicGroup.add(
      createInkButton(
        scene,
        Math.round(rx + rw / 2),
        ctaY,
        rw,
        36,
        `◆ 库藏 ${selOwnedCount} 颗 · 原地切至三才升阶至 Lv.${selectedLv + 1} ▸`,
        {
          fill: InkColor.cinnabar,
          hoverFill: 0xb2362e,
          textColor: '#fbf7ee',
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            SoundFX.tick(0.24)
            callbacks.onSwitchToSynth(selectedWx, selectedLv)
          }
        }
      )
    )
  } else if (selectedLv > 1 && prevLvCount >= 3) {
    dynamicGroup.add(
      createInkButton(
        scene,
        Math.round(rx + rw / 2),
        ctaY,
        rw,
        36,
        `◆ 已有 ${prevLvCount} 颗 Lv.${selectedLv - 1} · 切至三才升阶至此阶 ▸`,
        {
          fill: InkColor.cinnabar,
          hoverFill: 0xb2362e,
          textColor: '#fbf7ee',
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            SoundFX.tick(0.24)
            callbacks.onSwitchToSynth(selectedWx, selectedLv - 1)
          }
        }
      )
    )
  } else if (bestOwnedGem) {
    dynamicGroup.add(
      createInkButton(
        scene,
        Math.round(rx + rw / 2),
        ctaY,
        rw,
        36,
        `前往灵石库检视此阶最佳灵石（品相 ${bestPct}%）▸`,
        {
          fill: InkColor.inkStrong,
          hoverFill: InkColor.ink,
          textColor: '#fbf7ee',
          fontSize: 12,
          stroke: InkColor.inkStrong,
          onClick: () => {
            SoundFX.tick(0.22)
            callbacks.onClose()
            host.setCurrentTab('gem')
            host.selectGem(bestOwnedGem)
          }
        }
      )
    )
  } else if (selectedLv === 2) {
    dynamicGroup.add(
      createInkButton(
        scene,
        Math.round(rx + rw / 2),
        ctaY,
        rw,
        36,
        `军需坊每周可购 Lv.2 ${selPal.char}系灵石 · 前往补齐 ▸`,
        {
          fill: 0x2c5929,
          hoverFill: 0x3a7036,
          textColor: '#fbf7ee',
          fontSize: 12,
          stroke: 0x2c5929,
          onClick: () => {
            SoundFX.stamp(0.26)
            callbacks.onOpenQuartermaster()
          }
        }
      )
    )
  } else {
    const tipG = scene.add.graphics()
    tipG.fillStyle(0xf4efe4, 0.96)
    tipG.fillRoundedRect(rx, ctaY - 18, rw, 36, 5)
    tipG.lineStyle(1, InkColor.inkFaint, 0.4)
    tipG.strokeRoundedRect(rx, ctaY - 18, rw, 36, 5)
    dynamicGroup.add(tipG)
    dynamicGroup.add(
      inkText(
        scene,
        Math.round(rx + rw / 2),
        ctaY,
        selectedLv > 1
          ? `来源：战役 / 无尽掉落，或由 3 颗 Lv.${selectedLv - 1} 三才升阶`
          : '来源：通关 15 波战役或无尽北伐掉落',
        { size: 12, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
      )
    )
  }
}
