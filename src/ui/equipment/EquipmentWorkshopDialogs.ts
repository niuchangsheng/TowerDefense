import type Phaser from 'phaser'
import { EquipmentManager, EquipmentInstance } from '@/core/equipment/EquipmentManager'
import { SaveManager } from '@/core/save/SaveManager'
import { ProgressionManager, QUARTERMASTER_CATALOG } from '@/core/progression/ProgressionManager'
import { showProgressionGuideIfUnseen } from '@/ui/ProgressionGuideOverlay'
import {
  getGemName,
  getAffixPercentile,
  GEM_STAT_LABELS,
  GEM_STAT_RANGES
} from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { Gem, GemAffix, GemStatType, Rarity, RarityNames, WuXing } from '@/types'
import { WUXING_PALETTE } from '@/data/mechanics'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  INK_RARITY,
  inkText,
  createInkButton,
  createInkDialog
} from '@/ui/InkTheme'
import {
  formatCleanAffix,
  getGemAveragePercentile,
  extractForgeChips,
  formatForgeResonanceSummary
} from './equipmentTextFormatters'
import {
  renderGemCompendiumMatrixBody,
  getGemCompendiumStats,
  MATRIX_WUXINGS,
  GemCompendiumState
} from './GemCompendiumMatrixDialog'

export {
  formatCleanAffix,
  getGemAveragePercentile,
  extractForgeChips,
  formatForgeResonanceSummary
}

export interface EquipmentWorkshopHost {
  equipmentManager: EquipmentManager
  showMessage: (msg: string) => void
  renderHeaderResources: () => void
  updateDetailPanel: (equip: EquipmentInstance) => void
  selectEquipment: (equip: EquipmentInstance) => void
  selectGem: (gem: Gem) => void
  setCurrentTab: (tab: 'artifact' | 'weapon' | 'gem') => void
  navigateToHero: (heroId: string) => void
}

const ARTIFACT_BEAST_KEYS: Record<string, string> = {
  artifact_qinglong: 'beast_qinglong',
  artifact_sherigong: 'beast_zhuque',
  artifact_shemao: 'beast_qilin',
  artifact_zhanjin: 'beast_baihu',
  artifact_longdan: 'beast_xuanwu'
}

function getQualityBadge(pct: number): { label: string; color: string; fill: number } {
  if (pct >= 85) return { label: `极·${pct}%`, color: InkText.cinnabar, fill: 0xf6ece8 }
  if (pct >= 65) return { label: `上·${pct}%`, color: '#78520e', fill: 0xf4ecd8 }
  return { label: `中·${pct}%`, color: '#484236', fill: 0xf1ece0 }
}

function animateDialogEntrance(scene: Phaser.Scene, panel: Phaser.GameObjects.Container): void {
  panel.setAlpha(0)
  scene.tweens.add({
    targets: panel,
    alpha: 1,
    duration: 130,
    ease: 'Cubic.easeOut'
  })
}

function renderWorkshopHeader(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container,
  dialogW: number,
  opts: {
    sealChar: string
    sealColor: number
    title: string
    pills?: Array<{ text: string; fill: number; border: number; hex: string }>
    onClose: () => void
  }
): void {
  const headY = 26
  const hG = scene.add.graphics()
  hG.fillStyle(opts.sealColor, 0.96)
  hG.fillRoundedRect(22, headY - 13, 26, 26, 4)
  hG.lineStyle(0.9, 0xf8f3e6, 0.65)
  hG.strokeRoundedRect(24.5, headY - 10.5, 21, 21, 2.5)
  hG.lineStyle(1, InkColor.inkFaint, 0.25)
  hG.lineBetween(22, 46, dialogW - 22, 46)
  parent.add(hG)

  parent.add(
    inkText(scene, 35, headY, opts.sealChar, {
      size: 14,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  parent.add(
    inkText(scene, 56, headY, opts.title, {
      size: 18,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )

  parent.add(
    createInkButton(scene, dialogW - 34, headY, 26, 24, '✕', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: opts.onClose
    })
  )

  if (opts.pills && opts.pills.length > 0) {
    let cursorR = dialogW - 56
    for (let i = opts.pills.length - 1; i >= 0; i--) {
      const p = opts.pills[i]
      const pg = scene.add.graphics()
      const pt = inkText(scene, 0, headY, p.text, {
        size: 12,
        color: p.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const pw = Math.round(pt.width + 16)
      pt.setX(Math.round(cursorR - pw / 2))
      pg.fillStyle(p.fill, 0.96)
      pg.fillRoundedRect(cursorR - pw, headY - 11, pw, 22, 4)
      pg.lineStyle(1, p.border, 0.55)
      pg.strokeRoundedRect(cursorR - pw, headY - 11, pw, 22, 4)
      parent.add([pg, pt])
      cursorR -= pw + 8
    }
  }
}

/**
 * 通用洗练/淬炼对比决策卡片（并排「原词条 → 新词条」+ 实时增减差值印章，0.3 秒速判留换）
 */
function renderReforgeCompareBody(
  scene: Phaser.Scene,
  panel: Phaser.GameObjects.Container,
  dialogW: number,
  title: string,
  oldAffix: GemAffix,
  newAffix: GemAffix,
  onKeep: () => void,
  onReplace: () => void
): void {
  renderWorkshopHeader(scene, panel, dialogW, {
    sealChar: '炼',
    sealColor: InkColor.cinnabar,
    title,
    onClose: onKeep
  })

  const sameStat = oldAffix.stat === newAffix.stat
  const diff = newAffix.value - oldAffix.value
  const isUpgrade = sameStat && diff > 0.0001
  const isDowngrade = sameStat && diff < -0.0001
  const deltaStr = sameStat
    ? isUpgrade
      ? `提升 +${(diff * 100).toFixed(1)}%`
      : isDowngrade
        ? `降低 ${(diff * 100).toFixed(1)}%`
        : '数值持平'
    : '词条转换'
  const deltaColor = isUpgrade ? '#2c5929' : isDowngrade ? '#78520e' : InkText.cinnabar
  const deltaFill = isUpgrade ? 0xe7efe2 : isDowngrade ? 0xf4ecd8 : 0xf6ece8

  const cardY = 66
  const cardH = 98
  const cardW = 196
  const leftX = 24
  const rightX = dialogW - 24 - cardW

  const cG = scene.add.graphics()
  cG.fillStyle(0xf4efe4, 0.98)
  cG.fillRoundedRect(leftX, cardY, cardW, cardH, 6)
  cG.lineStyle(1.1, InkColor.inkFaint, 0.52)
  cG.strokeRoundedRect(leftX, cardY, cardW, cardH, 6)

  cG.fillStyle(0xfcf9f2, 0.98)
  cG.fillRoundedRect(rightX, cardY, cardW, cardH, 6)
  cG.lineStyle(1.5, isUpgrade ? 0x3b6b38 : InkColor.cinnabar, 0.85)
  cG.strokeRoundedRect(rightX, cardY, cardW, cardH, 6)
  cG.fillStyle(isUpgrade ? 0x3b6b38 : InkColor.cinnabar, 0.94)
  cG.fillRoundedRect(rightX, cardY, cardW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
  panel.add(cG)

  panel.add(
    inkText(scene, leftX + Math.round(cardW / 2), cardY + 22, '当前保留', {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  panel.add(
    inkText(scene, leftX + Math.round(cardW / 2), cardY + 56, formatCleanAffix(oldAffix), {
      size: 15,
      color: '#1f1b16',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )

  panel.add(
    inkText(scene, Math.round(dialogW / 2), cardY + Math.round(cardH / 2), '→', {
      size: 20,
      color: '#484236',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )

  panel.add(
    inkText(scene, rightX + Math.round(cardW / 2), cardY + 22, '洗练新得', {
      size: 12,
      color: isUpgrade ? '#2c5929' : InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  panel.add(
    inkText(scene, rightX + Math.round(cardW / 2), cardY + 52, formatCleanAffix(newAffix), {
      size: 16,
      color: isUpgrade ? '#2c5929' : InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )

  const dG = scene.add.graphics()
  const dt = inkText(scene, rightX + Math.round(cardW / 2), cardY + 79, deltaStr, {
    size: 12,
    color: deltaColor,
    bold: true,
    originX: 0.5,
    originY: 0.5
  })
  const dw = Math.round(dt.width + 16)
  dG.fillStyle(deltaFill, 0.96)
  dG.fillRoundedRect(rightX + Math.round(cardW / 2 - dw / 2), cardY + 69, dw, 20, 4)
  panel.add([dG, dt])

  const btnY = 204
  const keepBtn = createInkButton(scene, Math.round(dialogW / 2 - 84), btnY, 140, 34, '保留原词条', {
    fill: isDowngrade ? InkColor.cinnabar : 0xf1ece0,
    hoverFill: isDowngrade ? 0xb2362e : 0xfcf9f2,
    textColor: isDowngrade ? '#fbf7ee' : '#1f1b16',
    fontSize: 13,
    stroke: isDowngrade ? InkColor.cinnabar : InkColor.inkFaint,
    onClick: onKeep
  })
  const applyBtn = createInkButton(scene, Math.round(dialogW / 2 + 84), btnY, 140, 34, '替换为新词条', {
    fill: isUpgrade ? InkColor.cinnabar : 0xfcf9f2,
    hoverFill: isUpgrade ? 0xb2362e : 0xf6ece8,
    textColor: isUpgrade ? '#fbf7ee' : InkText.cinnabar,
    fontSize: 13,
    stroke: InkColor.cinnabar,
    onClick: onReplace
  })
  panel.add([keepBtn, applyBtn])
}

/**
 * 神兵玄铁洗练结果对比弹窗（V3 并排差值速判版）
 */
export function showArtifactReforgeChoiceDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  equip: EquipmentInstance,
  statIndex: number,
  oldAffix: GemAffix,
  newAffix: GemAffix
): void {
  const dialogW = 480
  const dialogH = 240
  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    onClose: () => {
      closeAll()
      host.updateDetailPanel(equip)
    }
  })

  closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }
  animateDialogEntrance(scene, panel)

  renderReforgeCompareBody(
    scene,
    panel,
    dialogW,
    '神兵玄铁洗练抉择',
    oldAffix,
    newAffix,
    () => {
      closeAll()
      host.updateDetailPanel(equip)
    },
    () => {
      host.equipmentManager.applyReforgedArtifactStat(equip.instanceId, statIndex, newAffix)
      SoundFX.stamp(0.4)
      closeAll()
      host.updateDetailPanel(equip)
    }
  )
}

/**
 * 灵石 Lv.1 ~ Lv.5 五大属性随机区间总表弹窗（V3 明宣表册版）
 */
export function showGemStatRangesDialog(scene: Phaser.Scene, gem: Gem): void {
  const dialogW = 680
  const dialogH = 386
  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    closeOnBackdrop: true,
    onClose: () => closeAll()
  })

  closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }
  animateDialogEntrance(scene, panel)

  renderWorkshopHeader(scene, panel, dialogW, {
    sealChar: '表',
    sealColor: InkColor.cinnabar,
    title: '五行灵石 · Lv.1 ~ Lv.5 随机区间表',
    onClose: closeAll
  })

  panel.add(
    inkText(
      scene,
      dialogW / 2,
      62,
      '每颗灵石固定 2 条随机基础属性  ·  三合一升阶 100% 锁定继承主石词条类型',
      { size: 12, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
    )
  )

  const statKeys: GemStatType[] = ['attack', 'attackSpeed', 'critRate', 'critDamage', 'attackRange']
  const colW = 104
  const startX = 132
  const tableY = 92

  for (let lv = 1; lv <= 5; lv++) {
    const isCur = lv === gem.level
    const hx = startX + (lv - 1) * colW + Math.round(colW / 2)
    if (isCur) {
      const hg = scene.add.graphics()
      hg.fillStyle(0xf6ece8, 0.96)
      hg.fillRoundedRect(hx - 42, tableY - 11, 84, 22, 4)
      hg.lineStyle(1, InkColor.cinnabar, 0.55)
      hg.strokeRoundedRect(hx - 42, tableY - 11, 84, 22, 4)
      panel.add(hg)
    }
    panel.add(
      inkText(scene, hx, tableY, isCur ? `Lv.${lv} 当前` : `Lv.${lv}`, {
        size: 12,
        color: isCur ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
  }

  statKeys.forEach((sk, rIdx) => {
    const ry = tableY + 24 + rIdx * 44
    const rG = scene.add.graphics()
    rG.fillStyle(rIdx % 2 === 0 ? 0xfcf9f2 : 0xf5f0e5, 0.98)
    rG.fillRoundedRect(24, ry, dialogW - 48, 38, 5)
    rG.lineStyle(0.9, InkColor.inkFaint, 0.3)
    rG.strokeRoundedRect(24, ry, dialogW - 48, 38, 5)
    panel.add(rG)

    panel.add(
      inkText(scene, 38, ry + 19, GEM_STAT_LABELS[sk], {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    for (let lv = 1; lv <= 5; lv++) {
      const rangeCfg = GEM_STAT_RANGES[sk][lv]
      const isCur = lv === gem.level
      const cx = startX + (lv - 1) * colW + Math.round(colW / 2)
      panel.add(
        inkText(
          scene,
          cx,
          ry + 19,
          `${(rangeCfg.min * 100).toFixed(1)}%~${(rangeCfg.max * 100).toFixed(1)}%`,
          {
            size: 12,
            color: isCur ? InkText.cinnabar : '#26211b',
            bold: isCur,
            originX: 0.5,
            originY: 0.5
          }
        )
      )
    }
  })

  panel.add(
    createInkButton(scene, dialogW / 2, dialogH - 26, 104, 30, '关闭总表', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closeAll
    })
  )
}

/**
 * 灵砂淬炼结果对比弹窗（V3 并排差值速判版）
 */
export function showReforgeChoiceDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  gem: Gem,
  affixIndex: number,
  oldAffix: GemAffix,
  newAffix: GemAffix
): void {
  const dialogW = 480
  const dialogH = 240
  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    onClose: () => {
      closeAll()
      host.selectGem(gem)
    }
  })

  closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }
  animateDialogEntrance(scene, panel)

  renderReforgeCompareBody(
    scene,
    panel,
    dialogW,
    '灵砂淬炼词条抉择',
    oldAffix,
    newAffix,
    () => {
      closeAll()
      host.selectGem(gem)
    },
    () => {
      host.equipmentManager.applyReforgedGemAffix(gem.id, affixIndex, newAffix)
      SoundFX.stamp(0.45)
      closeAll()
      host.selectGem(gem)
    }
  )
}

/**
 * 灵石三合一 · 跨石自选词条确认弹窗（供单石快捷升阶入口调用）
 */
export function showGemSynthesizeAffixSelectDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  focusGem: Gem,
  preselectedFodderIds?: string[]
): void {
  const allSame = host.equipmentManager.getGemsByWuXingAndLevel(focusGem.wuXing, focusGem.level)
  if (allSame.length < 3) {
    host.showMessage('需 3 颗同系同级灵石方可合成')
    return
  }

  let fodderGems: Gem[] = []
  if (preselectedFodderIds && preselectedFodderIds.length === 2) {
    fodderGems = preselectedFodderIds
      .map((id) => allSame.find((g) => g.id === id && g.id !== focusGem.id))
      .filter((g): g is Gem => Boolean(g))
  }
  if (fodderGems.length < 2) {
    const otherGems = allSame
      .filter((g) => g.id !== focusGem.id)
      .sort((a, b) => {
        const sockA = Number(host.equipmentManager.isGemSocketedAnywhere(a.id))
        const sockB = Number(host.equipmentManager.isGemSocketedAnywhere(b.id))
        if (sockA !== sockB) return sockA - sockB
        return getGemAveragePercentile(a) - getGemAveragePercentile(b)
      })
    fodderGems = otherGems.slice(0, 2)
  }

  const toConsume = [focusGem, ...fodderGems.slice(0, 2)]
  const pal = WUXING_PALETTE[focusGem.wuXing]
  const nextLv = Math.min(5, focusGem.level + 1)

  const candidates: {
    gemIdx: number
    isMain: boolean
    affix: GemAffix
    stat: GemStatType
    percentile: number
    expectedVal: number
  }[] = []

  toConsume.forEach((g, gIdx) => {
    ;(g.affixes || []).forEach((af) => {
      const pct = getAffixPercentile(af)
      const nextRange = GEM_STAT_RANGES[af.stat][nextLv]
      const expVal = nextRange.min + (nextRange.max - nextRange.min) * pct
      candidates.push({
        gemIdx: gIdx + 1,
        isMain: gIdx === 0,
        affix: af,
        stat: af.stat,
        percentile: pct,
        expectedVal: expVal
      })
    })
  })

  let selectedIndices: number[] = candidates.length >= 2 ? [0, 1] : [0]

  const dialogW = 620
  const dialogH = 432
  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    closeOnBackdrop: true,
    onClose: () => closeAll()
  })

  closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }
  animateDialogEntrance(scene, panel)

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const renderContent = () => {
    dynamicGroup.removeAll(true)

    renderWorkshopHeader(scene, dynamicGroup, dialogW, {
      sealChar: '选',
      sealColor: pal.color,
      title: `跨石自选词条 · ${pal.char}系 Lv.${focusGem.level} → Lv.${nextLv}`,
      pills: [
        {
          text: `已选 ${selectedIndices.length}/2 条`,
          fill: selectedIndices.length === 2 ? 0xe7efe2 : 0xf6ece8,
          border: selectedIndices.length === 2 ? 0x3b6b38 : InkColor.cinnabar,
          hex: selectedIndices.length === 2 ? '#2c5929' : InkText.cinnabar
        }
      ],
      onClose: closeAll
    })

    const colW = 280
    const rowH = 68
    const gapX = 16
    const gapY = 10
    const startX = Math.round((dialogW - (colW * 2 + gapX)) / 2)
    const startY = 62

    candidates.slice(0, 6).forEach((cand, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const cx = startX + col * (colW + gapX)
      const cy = startY + row * (rowH + gapY)
      const isSelected = selectedIndices.includes(idx)

      const cG = scene.add.graphics()
      cG.fillStyle(isSelected ? 0xfffaf4 : 0xfcf9f2, 0.98)
      cG.fillRoundedRect(cx, cy, colW, rowH, 6)
      cG.lineStyle(isSelected ? 1.6 : 1, isSelected ? InkColor.cinnabar : InkColor.inkFaint, isSelected ? 0.95 : 0.45)
      cG.strokeRoundedRect(cx, cy, colW, rowH, 6)
      cG.fillStyle(isSelected ? InkColor.cinnabar : pal.color, isSelected ? 0.96 : 0.45)
      cG.fillRoundedRect(cx, cy, 4, rowH, { tl: 6, bl: 6, tr: 0, br: 0 })
      dynamicGroup.add(cG)

      const statTitle = inkText(
        scene,
        cx + 16,
        cy + 22,
        `${GEM_STAT_LABELS[cand.stat]} +${(cand.affix.value * 100).toFixed(1)}%`,
        {
          size: 15,
          color: isSelected ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )
      const checkTag = isSelected ? (cand.isMain ? '✓ 主石继承' : '✓ 已选保留') : '点选保留'
      const tagTxt = inkText(scene, cx + colW - 14, cy + 22, checkTag, {
        size: 12,
        color: isSelected ? InkText.cinnabar : '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const roleLabel = cand.isMain ? '★ 主石' : `副石 #${cand.gemIdx - 1}`
      const expInfo = inkText(
        scene,
        cx + 16,
        cy + 48,
        `${roleLabel}  ·  升至 Lv.${nextLv} 预计 +${(cand.expectedVal * 100).toFixed(1)}%`,
        {
          size: 12,
          color: isSelected ? '#2c5929' : '#484236',
          bold: isSelected,
          originX: 0,
          originY: 0.5
        }
      )

      const hit = scene.add
        .zone(cx + Math.round(colW / 2), cy + Math.round(rowH / 2), colW, rowH)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => {
        SoundFX.bowSnap(0.2)
        if (isSelected) {
          if (selectedIndices.length > 1) {
            selectedIndices = selectedIndices.filter((i) => i !== idx)
          }
        } else {
          if (selectedIndices.length >= 2) {
            selectedIndices = [selectedIndices[1], idx]
          } else {
            selectedIndices.push(idx)
          }
        }
        renderContent()
      })
      dynamicGroup.add([statTitle, tagTxt, expInfo, hit])
    })

    const previewY = 304
    const pG = scene.add.graphics()
    pG.fillStyle(0xf5f0e5, 0.96)
    pG.fillRoundedRect(22, previewY, dialogW - 44, 42, 6)
    pG.lineStyle(1, pal.border, 0.45)
    pG.strokeRoundedRect(22, previewY, dialogW - 44, 42, 6)
    dynamicGroup.add(pG)

    const nextGemName = getGemName({ id: '', wuXing: focusGem.wuXing, level: nextLv })
    const previewStr =
      selectedIndices.length === 2
        ? `产出 Lv.${nextLv} ${nextGemName}：${selectedIndices
            .map(
              (i) =>
                `${GEM_STAT_LABELS[candidates[i].stat]} +${(candidates[i].expectedVal * 100).toFixed(1)}%`
            )
            .join('  ·  ')}`
        : '请选满 2 条想要保留的属性词条'

    dynamicGroup.add(
      inkText(scene, Math.round(dialogW / 2), previewY + 21, previewStr, {
        size: 13,
        color: selectedIndices.length === 2 ? '#2c5929' : InkText.cinnabar,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const cancelBtn = createInkButton(scene, Math.round(dialogW / 2 - 88), dialogH - 34, 120, 34, '返回', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closeAll
    })

    const canConfirm = selectedIndices.length === 2
    const confirmBtn = createInkButton(
      scene,
      Math.round(dialogW / 2 + 88),
      dialogH - 34,
      160,
      34,
      `确认合成 Lv.${nextLv}`,
      {
        fill: canConfirm ? InkColor.cinnabar : 0xf1ece0,
        hoverFill: canConfirm ? 0xb2362e : 0xe8e0ce,
        textColor: canConfirm ? '#fbf7ee' : '#484236',
        fontSize: 13,
        stroke: canConfirm ? InkColor.cinnabar : InkColor.inkFaint,
        onClick: () => {
          if (!canConfirm) {
            host.showMessage('请选择 2 条想要保留的属性词条')
            return
          }
          const chosenAffixes = selectedIndices.map((i) => ({
            stat: candidates[i].stat,
            percentile: candidates[i].percentile
          }))
          const newGem = host.equipmentManager.synthesizeGems(
            focusGem.wuXing,
            focusGem.level,
            focusGem.id,
            chosenAffixes,
            toConsume.map((g) => g.id)
          )
          if (newGem) {
            SoundFX.stamp(0.45)
            closeAll()
            host.showMessage(`升阶成功：${getGemName(newGem)} Lv.${newGem.level}`)
            host.setCurrentTab('gem')
            host.selectGem(newGem)
          }
        }
      }
    )

    dynamicGroup.add([cancelBtn, confirmBtn])
  }

  renderContent()
}

export interface GemWorkshopDialogOptions {
  initialMode?: 'synth' | 'compendium'
  initialFilterWx?: WuXing | 'all'
  initialWuXing?: WuXing
  initialLevel?: 1 | 2 | 3 | 4 | 5
}

/**
 * 【三才炼石坊 · 双模式统一工坊】（与【蒲元熔炉】严格对称）
 * - 模式 A（三才合炼升阶）：顺生快筛 + 分页分组目录 + 深宣聚鼎祭坛 + 原位六选二锁词台 + 连合高阶直通车
 * - 模式 B（灵石鉴 · 5×5 顺生矩阵）：25 阶藏石收集总览 + 相对满阶数值刻度尺 + 神兵同源/相生寻主，满 3 颗支持零闪烁原地切入模式 A 合炼
 */
export function showGemWorkshopDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  options: GemWorkshopDialogOptions = {}
): void {
  const dialogW = 940
  const dialogH = 588
  let closed = false
  let navKeyHandler: ((e: KeyboardEvent) => void) | undefined
  const activeTweens: Phaser.Tweens.Tween[] = []
  const clearTweens = () => {
    while (activeTweens.length > 0) activeTweens.pop()?.stop()
  }
  const cleanupListeners = () => {
    if (navKeyHandler && scene.input?.keyboard) {
      scene.input.keyboard.off('keydown', navKeyHandler)
      navKeyHandler = undefined
    }
  }

  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    closeOnBackdrop: true,
    onClose: () => closeAll()
  })

  closeAll = () => {
    if (closed) return
    closed = true
    clearTweens()
    cleanupListeners()
    overlay.destroy()
    panel.destroy()
  }
  overlay.once('destroy', cleanupListeners)
  animateDialogEntrance(scene, panel)

  let mode: 'synth' | 'compendium' = options.initialMode ?? 'synth'
  let filterWx: WuXing | 'all' = options.initialFilterWx ?? 'all'
  let groupPage = 0
  let syncPageToSelected = false
  let selectedGroupKey: string | null = null
  let selectedMainGemId: string | null = null
  let selectedFodderIds: string[] = []
  let lockedAffixIndices: number[] = [0, 1]
  let lastCraftedGem: Gem | null = null
  let latestGroupKeys: string[] = []

  const compState: GemCompendiumState = {
    selectedWx:
      options.initialWuXing ||
      (options.initialFilterWx && options.initialFilterWx !== 'all'
        ? options.initialFilterWx
        : 'wood'),
    selectedLv: options.initialLevel ?? 5,
    adaptTab: 'same'
  }

  const syncCompendiumFromActiveGroup = () => {
    if (!selectedGroupKey) return
    const [wxRaw, lvRaw] = selectedGroupKey.split('_')
    if (MATRIX_WUXINGS.includes(wxRaw as WuXing)) {
      compState.selectedWx = wxRaw as WuXing
    }
    const parsedLv = parseInt(lvRaw, 10)
    if (parsedLv >= 1 && parsedLv <= 5) {
      compState.selectedLv = parsedLv as 1 | 2 | 3 | 4 | 5
    }
  }

  const syncSynthFromCompendium = () => {
    if (
      compState.selectedLv < 5 &&
      host.equipmentManager.getGemCountByWuXingAndLevel(compState.selectedWx, compState.selectedLv) > 0
    ) {
      filterWx = 'all'
      selectedGroupKey = `${compState.selectedWx}_${compState.selectedLv}`
      syncPageToSelected = true
      selectedMainGemId = null
      selectedFodderIds = []
      lockedAffixIndices = [0, 1]
    }
  }

  if (scene.input?.keyboard) {
    navKeyHandler = (e: KeyboardEvent) => {
      if (closed) return
      const key = e.key
      if (key === 'q' || key === 'Q' || key === 'e' || key === 'E') {
        e.preventDefault()
        if (mode === 'synth') {
          syncCompendiumFromActiveGroup()
          mode = 'compendium'
        } else {
          syncSynthFromCompendium()
          mode = 'synth'
        }
        SoundFX.tick(0.22)
        renderModal()
        return
      }

      if (mode === 'synth') {
        if (latestGroupKeys.length <= 1) return
        if (key === 'ArrowUp' || key === 'ArrowDown') {
          e.preventDefault()
          const curIdx = Math.max(0, latestGroupKeys.indexOf(selectedGroupKey || ''))
          const nextIdx =
            key === 'ArrowUp'
              ? (curIdx - 1 + latestGroupKeys.length) % latestGroupKeys.length
              : (curIdx + 1) % latestGroupKeys.length
          selectedGroupKey = latestGroupKeys[nextIdx]
          groupPage = Math.floor(nextIdx / 6)
          selectedMainGemId = null
          selectedFodderIds = []
          lockedAffixIndices = [0, 1]
          SoundFX.tick(0.18)
          renderModal()
        }
      } else {
        const wxIdx = MATRIX_WUXINGS.indexOf(compState.selectedWx)
        if (key === 'ArrowUp') {
          e.preventDefault()
          compState.selectedWx =
            MATRIX_WUXINGS[(wxIdx - 1 + MATRIX_WUXINGS.length) % MATRIX_WUXINGS.length]
          SoundFX.tick(0.18)
          renderModal()
        } else if (key === 'ArrowDown') {
          e.preventDefault()
          compState.selectedWx = MATRIX_WUXINGS[(wxIdx + 1) % MATRIX_WUXINGS.length]
          SoundFX.tick(0.18)
          renderModal()
        } else if (key === 'ArrowLeft') {
          e.preventDefault()
          if (compState.selectedLv > 1) {
            compState.selectedLv = (compState.selectedLv - 1) as 1 | 2 | 3 | 4 | 5
            SoundFX.tick(0.18)
            renderModal()
          }
        } else if (key === 'ArrowRight') {
          e.preventDefault()
          if (compState.selectedLv < 5) {
            compState.selectedLv = (compState.selectedLv + 1) as 1 | 2 | 3 | 4 | 5
            SoundFX.tick(0.18)
            renderModal()
          }
        }
      }
    }
    scene.input.keyboard.on('keydown', navKeyHandler)
  }

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const autoFillLowPercentileFodder = (mainGem: Gem, groupGems: Gem[]): string[] => {
    const candidates = groupGems.filter((g) => g.id !== mainGem.id)
    const unequipped = candidates
      .filter((g) => !host.equipmentManager.isGemSocketedAnywhere(g.id))
      .sort((a, b) => getGemAveragePercentile(a) - getGemAveragePercentile(b))

    if (unequipped.length >= 2) {
      return [unequipped[0].id, unequipped[1].id]
    }
    const fallback = candidates.sort((a, b) => {
      const sockA = Number(host.equipmentManager.isGemSocketedAnywhere(a.id))
      const sockB = Number(host.equipmentManager.isGemSocketedAnywhere(b.id))
      if (sockA !== sockB) return sockA - sockB
      return getGemAveragePercentile(a) - getGemAveragePercentile(b)
    })
    return fallback.slice(0, 2).map((g) => g.id)
  }

  const spawnFusionBurst = (x: number, y: number, color: number) => {
    const ring = scene.add.circle(x, y, 16, 0xe8c468, 0.35)
    ring.setStrokeStyle(2.8, color, 0.98)
    panel.add(ring)
    activeTweens.push(
      scene.tweens.add({
        targets: ring,
        scale: { from: 0.7, to: 3.4 },
        alpha: { from: 0.98, to: 0 },
        duration: 520,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy()
      })
    )
  }

  const renderModal = () => {
    clearTweens()
    dynamicGroup.removeAll(true)

    const { collectedCells, readySynthGroups } = getGemCompendiumStats(host)

    renderWorkshopHeader(scene, dynamicGroup, dialogW, {
      sealChar: '炼',
      sealColor: InkColor.cinnabar,
      title: '三才炼石坊 · 升阶与灵石鉴',
      pills: [
        {
          text: readySynthGroups > 0 ? `可升阶 ${readySynthGroups} 组` : '暂未满 3 颗',
          fill: readySynthGroups > 0 ? 0xeaf0e3 : 0xf1ece0,
          border: readySynthGroups > 0 ? 0x3b6b38 : InkColor.inkFaint,
          hex: readySynthGroups > 0 ? '#2c5929' : '#484236'
        },
        {
          text: `图鉴收录 ${collectedCells}/25`,
          fill: 0xf4ecd8,
          border: 0xa0782f,
          hex: '#78520e'
        }
      ],
      onClose: closeAll
    })

    // 顶部双模式切换带（与蒲元熔炉完全对称）
    const modeY = 66
    dynamicGroup.add(
      createInkButton(
        scene,
        136,
        modeY,
        228,
        28,
        readySynthGroups > 0 ? `◆ 三才合炼升阶（可升 ${readySynthGroups} 组）` : '◆ 三才合炼升阶',
        {
          fill: mode === 'synth' ? InkColor.cinnabar : readySynthGroups > 0 ? 0xf4ecd8 : 0xf1ece0,
          hoverFill: mode === 'synth' ? 0xb2362e : 0xfcf9f2,
          textColor: mode === 'synth' ? '#fbf7ee' : readySynthGroups > 0 ? '#78520e' : '#1f1b16',
          fontSize: 12,
          stroke: mode === 'synth' ? InkColor.cinnabar : readySynthGroups > 0 ? 0xa0782f : InkColor.inkFaint,
          onClick: () => {
            if (mode === 'synth') return
            SoundFX.tick(0.22)
            syncSynthFromCompendium()
            mode = 'synth'
            renderModal()
          }
        }
      )
    )
    dynamicGroup.add(
      createInkButton(
        scene,
        388,
        modeY,
        244,
        28,
        `◆ 灵石鉴 · 5×5 顺生矩阵 (${collectedCells}/25)`,
        {
          fill: mode === 'compendium' ? InkColor.cinnabar : 0xf1ece0,
          hoverFill: mode === 'compendium' ? 0xb2362e : 0xfcf9f2,
          textColor: mode === 'compendium' ? '#fbf7ee' : '#1f1b16',
          fontSize: 12,
          stroke: mode === 'compendium' ? InkColor.cinnabar : InkColor.inkFaint,
          onClick: () => {
            if (mode === 'compendium') return
            SoundFX.tick(0.22)
            syncCompendiumFromActiveGroup()
            mode = 'compendium'
            renderModal()
          }
        }
      )
    )
    dynamicGroup.add(
      inkText(
        scene,
        dialogW - 22,
        modeY,
        mode === 'synth'
          ? '满 3 颗同系同阶可升 · 主石词条 100% 继承'
          : '金→水→木→火→土顺生 · 查满阶上限与神兵寻主',
        {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
    )

    const topY = 88
    const bodyH = 462

    if (mode === 'compendium') {
      renderGemCompendiumMatrixBody(
        scene,
        dynamicGroup,
        host,
        compState,
        {
          onStateChange: renderModal,
          onSwitchToSynth: (wx, lv) => {
            mode = 'synth'
            filterWx = 'all'
            selectedGroupKey = `${wx}_${lv}`
            syncPageToSelected = true
            selectedMainGemId = null
            selectedFodderIds = []
            lockedAffixIndices = [0, 1]
            renderModal()
          },
          onOpenQuartermaster: () => {
            closeAll()
            showQuartermasterDialog(scene, host)
          },
          onClose: closeAll
        },
        topY,
        bodyH
      )
    } else {
      const wuXingsAll: WuXing[] = ['metal', 'water', 'wood', 'fire', 'earth']
      const wuXings: WuXing[] = filterWx === 'all' ? wuXingsAll : [filterWx]
      const groups: { key: string; wuXing: WuXing; level: number; gems: Gem[] }[] = []

      wuXings.forEach((wx) => {
        for (let lv = 1; lv < 5; lv++) {
          const g = host.equipmentManager.getGemsByWuXingAndLevel(wx, lv)
          if (g.length > 0) {
            groups.push({ key: `${wx}_${lv}`, wuXing: wx, level: lv, gems: g })
          }
        }
      })

      groups.sort((a, b) => {
        const canA = a.gems.length >= 3 ? 1 : 0
        const canB = b.gems.length >= 3 ? 1 : 0
        if (canA !== canB) return canB - canA
        if (b.gems.length !== a.gems.length) return b.gems.length - a.gems.length
        return b.level - a.level
      })
      latestGroupKeys = groups.map((g) => g.key)

      // ===== 左栏：顺生快筛 + 完整分页分组目录（x = 22, w = 286, h = 462） =====
      const leftX = 22
      const leftW = 286

      const leftShell = scene.add.graphics()
      leftShell.fillStyle(0xf8f4ea, 0.97)
      leftShell.fillRoundedRect(leftX, topY, leftW, bodyH, 6)
      leftShell.lineStyle(1.1, InkColor.inkFaint, 0.45)
      leftShell.strokeRoundedRect(leftX, topY, leftW, bodyH, 6)
      dynamicGroup.add(leftShell)

      // 顺生 6 键快筛
      const filterItems: { key: WuXing | 'all'; label: string }[] = [
        { key: 'all', label: '全' },
        { key: 'metal', label: '金' },
        { key: 'water', label: '水' },
        { key: 'wood', label: '木' },
        { key: 'fire', label: '火' },
        { key: 'earth', label: '土' }
      ]
      const fBtnW = 40
      const fGap = 5
      const fStartX = leftX + 11
      filterItems.forEach((f, idx) => {
        const fx = fStartX + idx * (fBtnW + fGap) + Math.round(fBtnW / 2)
        const act = filterWx === f.key
        const palCol = f.key === 'all' ? InkColor.cinnabar : WUXING_PALETTE[f.key].color
        dynamicGroup.add(
          createInkButton(scene, fx, topY + 20, fBtnW, 24, f.label, {
            fill: act ? palCol : 0xf1ece0,
            hoverFill: act ? palCol : 0xfcf9f2,
            stroke: act ? palCol : InkColor.inkFaint,
            textColor: act ? '#fbf7ee' : '#383228',
            fontSize: 12,
            onClick: () => {
              SoundFX.tick(0.2)
              filterWx = f.key
              groupPage = 0
              selectedGroupKey = null
              selectedMainGemId = null
              selectedFodderIds = []
              lockedAffixIndices = [0, 1]
              renderModal()
            }
          })
        )
      })

      if (groups.length === 0) {
        dynamicGroup.add(
          inkText(
            scene,
            leftX + Math.round(leftW / 2),
            topY + 210,
            '当前筛选下暂无\nLv.1 ~ Lv.4 灵石',
            { size: 13, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
          )
        )
        const rEmptyG = scene.add.graphics()
        rEmptyG.fillStyle(0xfcf9f2, 0.98)
        rEmptyG.fillRoundedRect(320, topY, 598, bodyH, 6)
        rEmptyG.lineStyle(1.1, InkColor.inkFaint, 0.45)
        rEmptyG.strokeRoundedRect(320, topY, 598, bodyH, 6)
        dynamicGroup.add(rEmptyG)
        dynamicGroup.add(
          inkText(
            scene,
            619,
            topY + 210,
            '暂无可用于三才升阶的低阶灵石\n通关 15 波战役或无尽北伐后可获得大量五行灵石',
            { size: 14, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
          )
        )
      } else {
        const pageSize = 6
        const totalPages = Math.max(1, Math.ceil(groups.length / pageSize))
        if (syncPageToSelected && selectedGroupKey) {
          const foundIdx = groups.findIndex((g) => g.key === selectedGroupKey)
          if (foundIdx >= 0) groupPage = Math.floor(foundIdx / pageSize)
          syncPageToSelected = false
        }
        groupPage = Math.max(0, Math.min(groupPage, totalPages - 1))

        const activeGrp = groups.find((g) => g.key === selectedGroupKey) || groups[0]
        selectedGroupKey = activeGrp.key

        const sortedByHigh = [...activeGrp.gems].sort(
          (a, b) => getGemAveragePercentile(b) - getGemAveragePercentile(a)
        )
        const mainGem = activeGrp.gems.find((g) => g.id === selectedMainGemId) || sortedByHigh[0]
        selectedMainGemId = mainGem.id

        selectedFodderIds = selectedFodderIds.filter(
          (id) => id !== mainGem.id && activeGrp.gems.some((g) => g.id === id)
        )
        if (activeGrp.gems.length >= 3 && selectedFodderIds.length < 2) {
          selectedFodderIds = autoFillLowPercentileFodder(mainGem, activeGrp.gems)
        }

        // 渲染左栏当前页分组（最多 6 组/页）
        const pageGroups = groups.slice(groupPage * pageSize, (groupPage + 1) * pageSize)
        const gRowH = 58
        const gGap = 6
        const gStartY = topY + 40

        pageGroups.forEach((grp, idx) => {
          const gy = gStartY + idx * (gRowH + gGap)
          const p = WUXING_PALETTE[grp.wuXing]
          const canS = grp.gems.length >= 3
          const isSel = grp.key === activeGrp.key
          const gw = leftW - 18
          const gx = leftX + 9

          const gBg = scene.add.graphics()
          const drawGroupCard = (hovered: boolean) => {
            gBg.clear()
            gBg.fillStyle(
              isSel ? 0xfffaf2 : hovered ? 0xfffdf8 : 0xfcf9f2,
              canS || isSel || hovered ? 0.99 : 0.84
            )
            gBg.fillRoundedRect(gx, gy, gw, gRowH, 5)
            gBg.lineStyle(
              isSel ? 1.6 : hovered ? 1.3 : 1,
              isSel ? InkColor.cinnabar : hovered ? p.color : canS ? p.border : InkColor.inkFaint,
              isSel ? 0.96 : hovered ? 0.88 : 0.45
            )
            gBg.strokeRoundedRect(gx, gy, gw, gRowH, 5)
            gBg.fillStyle(isSel ? InkColor.cinnabar : p.color, canS || isSel || hovered ? 0.94 : 0.45)
            gBg.fillRoundedRect(gx, gy, 4, gRowH, { tl: 5, bl: 5, tr: 0, br: 0 })
          }
          drawGroupCard(false)
          dynamicGroup.add(gBg)

          const iconKey = `gem_icon_${grp.wuXing}_${grp.level}`
          if (scene.textures.exists(iconKey)) {
            dynamicGroup.add(scene.add.image(gx + 26, gy + Math.round(gRowH / 2), iconKey).setScale(0.56))
          }

          dynamicGroup.add(
            inkText(scene, gx + 48, gy + 19, `${p.char} · ${getGemName(grp.gems[0])}`, {
              size: 13,
              color: isSel ? InkText.cinnabar : '#1f1b16',
              bold: true,
              originX: 0,
              originY: 0.5
            })
          )
          dynamicGroup.add(
            inkText(scene, gx + 48, gy + 40, `Lv.${grp.level} → Lv.${grp.level + 1} · 存 ${grp.gems.length} 颗`, {
              size: 12,
              color: canS ? '#2c5929' : '#484236',
              bold: canS,
              originX: 0,
              originY: 0.5
            })
          )

          if (canS) {
            const tagG = scene.add.graphics()
            tagG.fillStyle(isSel ? InkColor.cinnabar : 0x3b6b38, 0.95)
            tagG.fillRoundedRect(gx + gw - 42, gy + 19, 34, 20, 4)
            dynamicGroup.add(tagG)
            dynamicGroup.add(
              inkText(scene, gx + gw - 25, gy + 29, '可升', {
                size: 12,
                color: '#fbf7ee',
                bold: true,
                originX: 0.5,
                originY: 0.5
              })
            )
          } else {
            dynamicGroup.add(
              inkText(scene, gx + gw - 10, gy + 29, `${grp.gems.length}/3`, {
                size: 12,
                color: '#484236',
                bold: true,
                originX: 1,
                originY: 0.5
              })
            )
          }

          const hit = scene.add
            .zone(gx + Math.round(gw / 2), gy + Math.round(gRowH / 2), gw, gRowH)
            .setInteractive({ useHandCursor: true })
          hit.on('pointerover', () => {
            if (!isSel) drawGroupCard(true)
          })
          hit.on('pointerout', () => {
            if (!isSel) drawGroupCard(false)
          })
          hit.on('pointerup', () => {
            SoundFX.tick(0.2)
            selectedGroupKey = grp.key
            selectedMainGemId = null
            selectedFodderIds = []
            lockedAffixIndices = [0, 1]
            renderModal()
          })
          dynamicGroup.add(hit)
        })

        // 左栏底部分页栏
        const pBarY = topY + bodyH - 22
        dynamicGroup.add(
          inkText(
            scene,
            leftX + Math.round(leftW / 2),
            pBarY,
            `共 ${groups.length} 组 · 第 ${groupPage + 1}/${totalPages} 页`,
            { size: 12, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
          )
        )
        if (totalPages > 1) {
          if (groupPage > 0) {
            dynamicGroup.add(
              createInkButton(scene, leftX + 34, pBarY, 48, 22, '‹ 上页', {
                fill: 0xf1ece0,
                hoverFill: 0xfcf9f2,
                textColor: '#1f1b16',
                fontSize: 12,
                stroke: InkColor.inkFaint,
                onClick: () => {
                  groupPage--
                  renderModal()
                }
              })
            )
          }
          if (groupPage < totalPages - 1) {
            dynamicGroup.add(
              createInkButton(scene, leftX + leftW - 34, pBarY, 48, 22, '下页 ›', {
                fill: 0xf1ece0,
                hoverFill: 0xfcf9f2,
                textColor: '#1f1b16',
                fontSize: 12,
                stroke: InkColor.inkFaint,
                onClick: () => {
                  groupPage++
                  renderModal()
                }
              })
            )
          }
        }

        // ===== 右栏：三才合炼祭坛 + 原位六选二词条锁台（x = 320, w = 598, h = 462） =====
        const rx = 320
        const rw = 598
        const pal = WUXING_PALETTE[activeGrp.wuXing]
        const canSynth = activeGrp.gems.length >= 3
        const nextLv = Math.min(5, activeGrp.level + 1)
        const nextGemName = getGemName({ id: '', wuXing: activeGrp.wuXing, level: nextLv })

        const fodder1 = activeGrp.gems.find((g) => g.id === selectedFodderIds[0]) || null
        const fodder2 = activeGrp.gems.find((g) => g.id === selectedFodderIds[1]) || null
        const toConsume = [mainGem, ...(fodder1 ? [fodder1] : []), ...(fodder2 ? [fodder2] : [])]

        // 汇总三石 6 条候选词条（默认锁定主石的 0, 1 两条）
        const candidates: Array<{
          gemRole: string
          isMain: boolean
          affix: GemAffix
          stat: GemStatType
          percentile: number
          expectedVal: number
        }> = []
        toConsume.forEach((g, idx) => {
          ;(g.affixes || []).forEach((af) => {
            const pct = getAffixPercentile(af)
            const rNext = GEM_STAT_RANGES[af.stat][nextLv]
            candidates.push({
              gemRole: idx === 0 ? '主石' : `副石${idx}`,
              isMain: idx === 0,
              affix: af,
              stat: af.stat,
              percentile: pct,
              expectedVal: rNext.min + (rNext.max - rNext.min) * pct
            })
          })
        })

        lockedAffixIndices = lockedAffixIndices.filter((i) => i >= 0 && i < candidates.length)
        if (lockedAffixIndices.length < Math.min(2, candidates.length)) {
          lockedAffixIndices = candidates.length >= 2 ? [0, 1] : candidates.length === 1 ? [0] : []
        }

        // --- 右栏上：深宣三才合炼祭坛（y = 88, h = 188） ---
        const altarY = topY
        const altarH = 188
        const altarG = scene.add.graphics()
        altarG.fillStyle(0x181410, 0.98)
        altarG.fillRoundedRect(rx, altarY, rw, altarH, 6)
        altarG.lineStyle(1.4, pal.border, 0.82)
        altarG.strokeRoundedRect(rx, altarY, rw, altarH, 6)
        altarG.fillStyle(pal.color, 0.94)
        altarG.fillRoundedRect(rx, altarY, rw, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })

        // 汇聚金线：左三石 → 右产出圆盘
        const convJoinX = rx + 370
        const outBoxX = rx + 402
        const outBoxW = 182
        const outCenterX = Math.round(outBoxX + outBoxW / 2)
        const outCenterY = altarY + 95
        altarG.lineStyle(1.8, canSynth ? 0xd4af37 : 0x6b604f, canSynth ? 0.85 : 0.45)
        altarG.lineBetween(rx + 346, altarY + 66, convJoinX, outCenterY)
        altarG.lineBetween(rx + 346, altarY + 132, convJoinX, outCenterY)
        altarG.lineStyle(2.4, canSynth ? InkColor.cinnabar : 0x6b604f, canSynth ? 0.95 : 0.45)
        altarG.lineBetween(convJoinX, outCenterY, outBoxX, outCenterY)
        altarG.fillStyle(canSynth ? 0xe8c468 : 0x6b604f, 0.95)
        altarG.fillCircle(convJoinX, outCenterY, 5)

        // 右侧产出圆盘光环
        altarG.fillStyle(pal.color, 0.16)
        altarG.fillRoundedRect(outBoxX, altarY + 15, outBoxW, 158, 6)
        altarG.lineStyle(1.4, nextLv === 5 ? 0xd4af37 : pal.glow, 0.88)
        altarG.strokeRoundedRect(outBoxX, altarY + 15, outBoxW, 158, 6)
        altarG.lineStyle(1, 0xe8c468, 0.4)
        altarG.strokeCircle(outCenterX, altarY + 61, 30)
        dynamicGroup.add(altarG)

        // 祭坛左上标题 + 快捷工具钮
        dynamicGroup.add(
          inkText(scene, rx + 14, altarY + 19, `◆ 三才聚鼎 · ${pal.char}系 Lv.${activeGrp.level} → Lv.${nextLv}`, {
            size: 13,
            color: '#f5dfa2',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        if (canSynth) {
          dynamicGroup.add(
            createInkButton(scene, rx + 342, altarY + 19, 96, 22, '优选低品副石', {
              fill: 0x2c241c,
              hoverFill: 0x3b3024,
              textColor: '#f5dfa2',
              fontSize: 12,
              stroke: 0xa0782f,
              onClick: () => {
                selectedFodderIds = autoFillLowPercentileFodder(mainGem, activeGrp.gems)
                lockedAffixIndices = [0, 1]
                SoundFX.tick(0.22)
                host.showMessage('已优选 2 颗最低分位闲置副石')
                renderModal()
              }
            })
          )
        }

        // 主石槽（宽条 x = rx+14, y = altarY+37, w = 332, h = 58）
        const mainPct = Math.round(getGemAveragePercentile(mainGem) * 100)
        const mainSocketed = host.equipmentManager.isGemSocketedAnywhere(mainGem.id)
        const mainG = scene.add.graphics()
        mainG.fillStyle(0x2b201b, 0.98)
        mainG.fillRoundedRect(rx + 14, altarY + 37, 332, 58, 5)
        mainG.lineStyle(1.6, InkColor.cinnabar, 0.95)
        mainG.strokeRoundedRect(rx + 14, altarY + 37, 332, 58, 5)
        dynamicGroup.add(mainG)

        const mainIcon = `gem_icon_${mainGem.wuXing}_${mainGem.level}`
        if (scene.textures.exists(mainIcon)) {
          dynamicGroup.add(scene.add.image(rx + 40, altarY + 66, mainIcon).setScale(0.6))
        }
        dynamicGroup.add(
          inkText(
            scene,
            rx + 66,
            altarY + 53,
            mainSocketed ? `★ 主石 · ${mainPct}% · 已嵌(自动回嵌)` : `★ 主石 · 品相 ${mainPct}%`,
            {
              size: 12,
              color: '#f5dfa2',
              bold: true,
              originX: 0,
              originY: 0.5
            }
          )
        )
        dynamicGroup.add(
          inkText(
            scene,
            rx + 66,
            altarY + 75,
            (mainGem.affixes || []).map((a) => formatCleanAffix(a)).join('  ·  '),
            { size: 12, color: '#fbf7ee', bold: true, originX: 0, originY: 0.5 }
          )
        )
        if (activeGrp.gems.length > 1) {
          dynamicGroup.add(
            createInkButton(scene, rx + 304, altarY + 53, 72, 22, '换主石 ↻', {
              fill: 0x3b2c22,
              hoverFill: 0x4f3b2e,
              textColor: '#fbf7ee',
              fontSize: 12,
              stroke: 0xa0782f,
              onClick: () => {
                const curIdx = activeGrp.gems.findIndex((g) => g.id === mainGem.id)
                const nextGem = activeGrp.gems[(curIdx + 1) % activeGrp.gems.length]
                selectedMainGemId = nextGem.id
                selectedFodderIds =
                  activeGrp.gems.length >= 3
                    ? autoFillLowPercentileFodder(nextGem, activeGrp.gems)
                    : []
                lockedAffixIndices = [0, 1]
                SoundFX.tick(0.2)
                renderModal()
              }
            })
          )
        }

        // 两枚副石槽并排（y = altarY + 103, h = 70, w = 162 × 2）
        const fodW = 162
        const canSwapFodder = activeGrp.gems.length > 3
        ;[
          { gem: fodder1, idx: 0, label: '副石 1' },
          { gem: fodder2, idx: 1, label: '副石 2' }
        ].forEach((fd, i) => {
          const fx = rx + 14 + i * (fodW + 8)
          const fy = altarY + 103
          const fg = scene.add.graphics()
          const drawFodder = (hovered: boolean) => {
            fg.clear()
            fg.fillStyle(fd.gem ? (hovered ? 0x342a20 : 0x241f1a) : 0x1e1a16, 0.96)
            fg.fillRoundedRect(fx, fy, fodW, 70, 5)
            fg.lineStyle(
              hovered ? 1.5 : 1.1,
              hovered ? 0xe8c468 : fd.gem ? pal.border : 0x5c5244,
              hovered ? 0.95 : 0.75
            )
            fg.strokeRoundedRect(fx, fy, fodW, 70, 5)
          }
          drawFodder(false)
          dynamicGroup.add(fg)

          if (fd.gem) {
            const pct = Math.round(getGemAveragePercentile(fd.gem) * 100)
            const ik = `gem_icon_${fd.gem.wuXing}_${fd.gem.level}`
            if (scene.textures.exists(ik)) {
              dynamicGroup.add(scene.add.image(fx + 22, fy + 36, ik).setScale(0.48))
            }
            dynamicGroup.add(
              inkText(scene, fx + 42, fy + 18, `${fd.label} · ${pct}%`, {
                size: 12,
                color: '#e8d5a8',
                bold: true,
                originX: 0,
                originY: 0.5
              })
            )
            if (canSwapFodder) {
              dynamicGroup.add(
                inkText(scene, fx + fodW - 8, fy + 18, '↻', {
                  size: 12,
                  color: '#f5dfa2',
                  bold: true,
                  originX: 1,
                  originY: 0.5
                })
              )
            }
            const af0 = fd.gem.affixes?.[0] ? formatCleanAffix(fd.gem.affixes[0]) : ''
            const af1 = fd.gem.affixes?.[1] ? formatCleanAffix(fd.gem.affixes[1]) : ''
            dynamicGroup.add(
              inkText(scene, fx + 42, fy + 38, af0, { size: 12, color: '#d6cab4', originX: 0, originY: 0.5 })
            )
            if (af1) {
              dynamicGroup.add(
                inkText(scene, fx + 42, fy + 55, af1, { size: 12, color: '#d6cab4', originX: 0, originY: 0.5 })
              )
            }
            if (canSwapFodder) {
              const hit = scene.add
                .zone(fx + Math.round(fodW / 2), fy + 35, fodW, 70)
                .setInteractive({ useHandCursor: true })
              hit.on('pointerover', () => drawFodder(true))
              hit.on('pointerout', () => drawFodder(false))
              hit.on('pointerup', () => {
                const otherIdx = fd.idx === 0 ? 1 : 0
                const locked = new Set([mainGem.id, selectedFodderIds[otherIdx]])
                const pool = activeGrp.gems.filter((g) => !locked.has(g.id))
                if (pool.length > 1) {
                  const curPos = pool.findIndex((g) => g.id === selectedFodderIds[fd.idx])
                  selectedFodderIds[fd.idx] = pool[(curPos + 1) % pool.length].id
                  lockedAffixIndices = [0, 1]
                  SoundFX.tick(0.2)
                  renderModal()
                }
              })
              dynamicGroup.add(hit)
            }
          } else {
            dynamicGroup.add(
              inkText(scene, fx + Math.round(fodW / 2), fy + 35, `缺 ${fd.label}`, {
                size: 12,
                color: '#8a7d68',
                bold: true,
                originX: 0.5,
                originY: 0.5
              })
            )
          }
        })

        // 右侧高阶灵石实时产出圆盘
        const outIconKey = `gem_icon_${activeGrp.wuXing}_${nextLv}`
        if (scene.textures.exists(outIconKey)) {
          dynamicGroup.add(scene.add.image(outCenterX, altarY + 61, outIconKey).setScale(0.84))
        }
        dynamicGroup.add(
          inkText(scene, outCenterX, altarY + 104, `Lv.${nextLv} ${nextGemName}`, {
            size: 14,
            variant: 'calligraphy',
            color: nextLv === 5 ? '#f5dfa2' : '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )

        const chosenPreviewLines = lockedAffixIndices
          .map((i) => candidates[i])
          .filter(Boolean)
          .map((c) => `${GEM_STAT_LABELS[c.stat]} +${(c.expectedVal * 100).toFixed(1)}%`)

        dynamicGroup.add(
          inkText(scene, outCenterX, altarY + 131, chosenPreviewLines[0] || '请锁定 2 条词条', {
            size: 12,
            color: '#a8e6a3',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
        if (chosenPreviewLines[1]) {
          dynamicGroup.add(
            inkText(scene, outCenterX, altarY + 151, chosenPreviewLines[1], {
              size: 12,
              color: '#a8e6a3',
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
          )
        }

        // --- 右栏中：原位【六选二词条直锁台】（y = 284, h = 198） ---
        const pickY = altarY + altarH + 8
        const pickH = 198
        const pickG = scene.add.graphics()
        pickG.fillStyle(0xfcf9f2, 0.98)
        pickG.fillRoundedRect(rx, pickY, rw, pickH, 6)
        pickG.lineStyle(1.1, InkColor.inkFaint, 0.48)
        pickG.strokeRoundedRect(rx, pickY, rw, pickH, 6)
        dynamicGroup.add(pickG)

        dynamicGroup.add(
          inkText(scene, rx + 14, pickY + 19, '◆ 跨石词条继承台（点选任意 2 条实时锁入产出）', {
            size: 12,
            color: '#1f1b16',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        if (candidates.length >= 2) {
          dynamicGroup.add(
            createInkButton(scene, rx + rw - 114, pickY + 19, 92, 20, '优选最高2条', {
              fill: 0xf4ecd8,
              hoverFill: 0xfffdf8,
              textColor: '#78520e',
              fontSize: 12,
              stroke: 0xa0782f,
              onClick: () => {
                const topTwo = candidates
                  .map((c, idx) => ({ idx, pct: c.percentile }))
                  .sort((a, b) => b.pct - a.pct)
                  .slice(0, 2)
                  .map((x) => x.idx)
                lockedAffixIndices = topTwo
                SoundFX.tick(0.22)
                renderModal()
              }
            })
          )
        }
        dynamicGroup.add(
          inkText(scene, rx + rw - 14, pickY + 19, `已锁 ${lockedAffixIndices.length}/2`, {
            size: 12,
            color: lockedAffixIndices.length === 2 ? '#2c5929' : InkText.cinnabar,
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )

        const cColW = 280
        const cRowH = 44
        const cGapX = 12
        const cGapY = 7
        const cStartX = rx + 13
        const cStartY = pickY + 36

        candidates.slice(0, 6).forEach((cand, idx) => {
          const col = idx % 2
          const row = Math.floor(idx / 2)
          const cx = cStartX + col * (cColW + cGapX)
          const cy = cStartY + row * (cRowH + cGapY)
          const isLocked = lockedAffixIndices.includes(idx)

          const cg = scene.add.graphics()
          const drawCand = (hovered: boolean) => {
            cg.clear()
            cg.fillStyle(isLocked ? 0xfffaf2 : hovered ? 0xfffdf8 : 0xf6f2e8, 0.98)
            cg.fillRoundedRect(cx, cy, cColW, cRowH, 5)
            cg.lineStyle(
              isLocked ? 1.5 : hovered ? 1.3 : 1,
              isLocked ? InkColor.cinnabar : hovered ? pal.color : InkColor.inkFaint,
              isLocked ? 0.94 : hovered ? 0.85 : 0.36
            )
            cg.strokeRoundedRect(cx, cy, cColW, cRowH, 5)
            cg.fillStyle(isLocked ? InkColor.cinnabar : cand.isMain ? 0xa0782f : pal.color, isLocked ? 0.96 : 0.55)
            cg.fillRoundedRect(cx, cy, 3.5, cRowH, { tl: 5, bl: 5, tr: 0, br: 0 })
          }
          drawCand(false)
          dynamicGroup.add(cg)

          const roleG = scene.add.graphics()
          roleG.fillStyle(cand.isMain ? 0xf6ece8 : 0xeee8da, 0.96)
          roleG.fillRoundedRect(cx + 10, cy + 12, 36, 20, 3)
          dynamicGroup.add(roleG)
          dynamicGroup.add(
            inkText(scene, cx + 28, cy + 22, cand.gemRole, {
              size: 12,
              color: cand.isMain ? InkText.cinnabar : '#484236',
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
          )

          dynamicGroup.add(
            inkText(
              scene,
              cx + 52,
              cy + 22,
              `${GEM_STAT_LABELS[cand.stat]} +${(cand.affix.value * 100).toFixed(1)}%`,
              {
                size: 12,
                color: isLocked ? InkText.cinnabar : '#1f1b16',
                bold: true,
                originX: 0,
                originY: 0.5
              }
            )
          )
          dynamicGroup.add(
            inkText(
              scene,
              cx + cColW - 10,
              cy + 22,
              `${isLocked ? '✓ 升' : '升'} +${(cand.expectedVal * 100).toFixed(1)}%`,
              {
                size: 12,
                color: isLocked ? '#2c5929' : '#484236',
                bold: isLocked,
                originX: 1,
                originY: 0.5
              }
            )
          )

          const hit = scene.add
            .zone(cx + Math.round(cColW / 2), cy + Math.round(cRowH / 2), cColW, cRowH)
            .setInteractive({ useHandCursor: true })
          hit.on('pointerover', () => drawCand(true))
          hit.on('pointerout', () => drawCand(false))
          hit.on('pointerup', () => {
            SoundFX.tick(0.2)
            if (isLocked) {
              if (lockedAffixIndices.length > 1) {
                lockedAffixIndices = lockedAffixIndices.filter((i) => i !== idx)
              }
            } else {
              if (lockedAffixIndices.length >= 2) {
                lockedAffixIndices = [lockedAffixIndices[1], idx]
              } else {
                lockedAffixIndices.push(idx)
              }
            }
            renderModal()
          })
          dynamicGroup.add(hit)
        })

        // --- 右栏底部合炼行动条（支持连合高阶直通车） ---
        const actY = topY + bodyH - 22
        const readyToCraft = canSynth && lockedAffixIndices.length === 2
        const canChainNextTier = Boolean(
          lastCraftedGem &&
            lastCraftedGem.level < 5 &&
            host.equipmentManager.canSynthesize(lastCraftedGem.wuXing, lastCraftedGem.level)
        )
        const mainBtnW = lastCraftedGem ? 396 : rw
        const mainBtnCx = lastCraftedGem ? rx + Math.round(mainBtnW / 2) : Math.round(rx + rw / 2)

        dynamicGroup.add(
          createInkButton(
            scene,
            mainBtnCx,
            actY,
            mainBtnW,
            38,
            readyToCraft
              ? `◆ 三才合炼 · 铸成 Lv.${nextLv} ${nextGemName} ◆`
              : !canSynth
                ? `尚缺 ${3 - activeGrp.gems.length} 颗同系同级灵石（当前 ${activeGrp.gems.length}/3）`
                : '请先点选锁定 2 条继承词条',
            {
              fill: readyToCraft ? InkColor.cinnabar : 0xf1ece0,
              hoverFill: readyToCraft ? 0xb2362e : 0xe8e0ce,
              textColor: readyToCraft ? '#fbf7ee' : '#484236',
              fontSize: 13,
              stroke: readyToCraft ? InkColor.cinnabar : InkColor.inkFaint,
              onClick: () => {
                if (!readyToCraft) {
                  host.showMessage(
                    !canSynth
                      ? `需满 3 颗同系同级灵石方可升阶（当前 ${activeGrp.gems.length}/3）`
                      : '请锁定 2 条想要继承的词条'
                  )
                  return
                }
                const fodders =
                  selectedFodderIds.length === 2
                    ? selectedFodderIds
                    : autoFillLowPercentileFodder(mainGem, activeGrp.gems)
                const chosenAffixes = lockedAffixIndices.map((i) => ({
                  stat: candidates[i].stat,
                  percentile: candidates[i].percentile
                }))
                const newGem = host.equipmentManager.synthesizeGems(
                  activeGrp.wuXing,
                  activeGrp.level,
                  mainGem.id,
                  chosenAffixes,
                  [mainGem.id, ...fodders]
                )
                if (newGem) {
                  SoundFX.chime(0.42, 1.15)
                  lastCraftedGem = newGem
                  selectedMainGemId = null
                  selectedFodderIds = []
                  lockedAffixIndices = [0, 1]
                  host.renderHeaderResources()
                  host.showMessage(`三才升阶成功！出炉 Lv.${newGem.level} ${getGemName(newGem)}`)
                  renderModal()
                  spawnFusionBurst(outCenterX, altarY + 61, pal.glow)
                }
              }
            }
          )
        )

        if (lastCraftedGem) {
          const craftedRef = lastCraftedGem
          dynamicGroup.add(
            createInkButton(
              scene,
              rx + rw - 96,
              actY,
              192,
              38,
              canChainNextTier
                ? `继续合 Lv.${craftedRef.level}→${craftedRef.level + 1} ▸`
                : `检视新石 Lv.${craftedRef.level} ▸`,
              {
                fill: canChainNextTier ? 0xf6ece8 : 0xeaf0e3,
                hoverFill: 0xfcf9f2,
                textColor: canChainNextTier ? InkText.cinnabar : '#2c5929',
                fontSize: 12,
                stroke: canChainNextTier ? InkColor.cinnabar : 0x3b6b38,
                onClick: () => {
                  if (canChainNextTier) {
                    SoundFX.tick(0.22)
                    selectedGroupKey = `${craftedRef.wuXing}_${craftedRef.level}`
                    syncPageToSelected = true
                    selectedMainGemId = craftedRef.id
                    selectedFodderIds = []
                    lockedAffixIndices = [0, 1]
                    lastCraftedGem = null
                    renderModal()
                  } else {
                    SoundFX.tick(0.22)
                    closeAll()
                    host.setCurrentTab('gem')
                    host.selectGem(craftedRef)
                  }
                }
              }
            )
          )
        }
      }
    }

    dynamicGroup.add(
      inkText(
        scene,
        24,
        dialogH - 20,
        mode === 'synth'
          ? '↑/↓ 切换灵石组 · Q/E 切灵石鉴 · Esc 关闭'
          : '↑↓←→ 切换矩阵格 · Q/E 切三才升阶 · Esc 关闭',
        {
          size: 12,
          color: '#484236',
          bold: false,
          originX: 0,
          originY: 0.5
        }
      )
    )
    dynamicGroup.add(
      createInkButton(scene, Math.round(dialogW / 2), dialogH - 20, 118, 28, '关闭炼石坊', {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 13,
        stroke: InkColor.inkFaint,
        onClick: closeAll
      })
    )
  }

  renderModal()
}

/** 兼容入口：直接打开【三才炼石坊】的「三才合炼升阶」模式 */
export function showGemSynthesisPanel(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  initialFilterWx: WuXing | 'all' = 'all'
): void {
  showGemWorkshopDialog(scene, host, {
    initialMode: 'synth',
    initialFilterWx
  })
}

/** 兼容入口：直接打开【三才炼石坊】的「灵石鉴 · 5×5 矩阵」模式 */
export function showGemCompendiumMatrixDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  initialWuXing: WuXing = 'wood',
  initialLevel: 1 | 2 | 3 | 4 | 5 = 5
): void {
  showGemWorkshopDialog(scene, host, {
    initialMode: 'compendium',
    initialWuXing,
    initialLevel
  })
}

/**
 * 【蒲元铸剑 · 熔炉双态锻造台】（V3 结构与交互级重塑）
 * - 模式 A（本命神兵定向锻造）：左栏五虎神兵锻谱 + 右栏深宣铸剑展台（神兵大图 + 圣兽暗纹 + 主材/玄铁双台 + 阶Ⅱ战法质变与圣兽大招预展 + 原位开炉锻造礼赞）
 * - 模式 B（制式兵械熔炼炉）：彻底告别「盲目一键全熔」，逐件展示闲置制式兵械面板与产出玄铁，支持逐件勾选保护心仪过渡兵器，安全熔炼
 */
export function showPuyuanForgeDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  initialMode: 'forge' | 'smelt' = 'forge'
): void {
  const dialogW = 920
  const dialogH = 568
  let closed = false
  let navKeyHandler: ((e: KeyboardEvent) => void) | undefined
  const activeTweens: Phaser.Tweens.Tween[] = []
  const clearTweens = () => {
    while (activeTweens.length > 0) activeTweens.pop()?.stop()
  }
  const cleanupListeners = () => {
    if (navKeyHandler && scene.input?.keyboard) {
      scene.input.keyboard.off('keydown', navKeyHandler)
      navKeyHandler = undefined
    }
  }

  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    closeOnBackdrop: true,
    onClose: () => closeAll()
  })

  closeAll = () => {
    if (closed) return
    closed = true
    clearTweens()
    cleanupListeners()
    overlay.destroy()
    panel.destroy()
  }
  overlay.once('destroy', cleanupListeners)
  animateDialogEntrance(scene, panel)

  const rarityIronMap: Record<string, number> = {
    common: 15,
    rare: 30,
    epic: 50,
    legendary: 80
  }

  const recipes = EquipmentManager.DIVINE_FORGE_RECIPES
  const initialForgeable = recipes.find(
    (r) =>
      !host.equipmentManager.hasOwnedEquipmentId(r.artifactId) &&
      host.equipmentManager.getDivineMaterialCount(r.materialId) >= 1
  )

  let mode: 'forge' | 'smelt' = initialMode
  let selectedArtifactId: string = initialForgeable?.artifactId || recipes[0]?.artifactId || 'artifact_qinglong'
  let smeltPage = 0
  let checkedWeaponIds: Set<string> | null = null

  if (scene.input?.keyboard) {
    navKeyHandler = (e: KeyboardEvent) => {
      if (closed) return
      if (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E') {
        e.preventDefault()
        mode = mode === 'forge' ? 'smelt' : 'forge'
        SoundFX.tick(0.22)
        renderContent()
        return
      }
      if (mode !== 'forge') return
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        const curIdx = Math.max(0, recipes.findIndex((r) => r.artifactId === selectedArtifactId))
        const nextIdx =
          e.key === 'ArrowUp'
            ? (curIdx - 1 + recipes.length) % recipes.length
            : (curIdx + 1) % recipes.length
        selectedArtifactId = recipes[nextIdx].artifactId
        SoundFX.tick(0.18)
        renderContent()
      }
    }
    scene.input.keyboard.on('keydown', navKeyHandler)
  }

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const spawnAnvilBurst = (x: number, y: number) => {
    const ring = scene.add.circle(x, y, 18, 0xe8c468, 0.38)
    ring.setStrokeStyle(3, InkColor.cinnabar, 0.98)
    panel.add(ring)
    activeTweens.push(
      scene.tweens.add({
        targets: ring,
        scale: { from: 0.7, to: 3.6 },
        alpha: { from: 1, to: 0 },
        duration: 540,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy()
      })
    )
  }

  const renderContent = () => {
    clearTweens()
    dynamicGroup.removeAll(true)

    const ironCount = host.equipmentManager.getRefinedIron()
    const ownedMatCount = recipes.filter(
      (r) => host.equipmentManager.getDivineMaterialCount(r.materialId) > 0
    ).length
    const idleWeapons = host.equipmentManager
      .getOwnedEquipment()
      .filter((e) => e.type === 'weapon' && !e.isEquipped)
    const totalIdleYield = idleWeapons.reduce(
      (sum, w) => sum + (rarityIronMap[w.rarity] || 20),
      0
    )

    // 同步勾选集合（首次仅默认勾选当前第 1 页可见闲置兵械，绝不静默勾选不可见页导致误熔）
    if (checkedWeaponIds === null) {
      checkedWeaponIds = new Set(idleWeapons.slice(0, 8).map((w) => w.instanceId))
    } else {
      const validIds = new Set(idleWeapons.map((w) => w.instanceId))
      checkedWeaponIds = new Set([...checkedWeaponIds].filter((id) => validIds.has(id)))
    }

    const goldHeader = SaveManager.getInstance().getGold()
    renderWorkshopHeader(scene, dynamicGroup, dialogW, {
      sealChar: '炉',
      sealColor: InkColor.cinnabar,
      title: '蒲元铸剑 · 神兵熔炉',
      pills: [
        { text: `神材 ${ownedMatCount}/${recipes.length}`, fill: 0xf4ecd8, border: 0xa0782f, hex: '#78520e' },
        { text: `百炼玄铁 ${ironCount}`, fill: 0xf6ece8, border: InkColor.cinnabar, hex: InkText.cinnabar },
        { text: `军饷 ${goldHeader} 金`, fill: 0xefe9db, border: InkColor.inkFaint, hex: '#383228' }
      ],
      onClose: closeAll
    })

    // 顶部模式切换带（本命神兵锻造 | 制式兵械熔炼炉）
    const modeY = 68
    dynamicGroup.add(
      createInkButton(scene, 132, modeY, 220, 28, '◆ 五虎本命神兵锻造 (5)', {
        fill: mode === 'forge' ? InkColor.cinnabar : 0xf1ece0,
        hoverFill: mode === 'forge' ? 0xb2362e : 0xfcf9f2,
        textColor: mode === 'forge' ? '#fbf7ee' : '#1f1b16',
        fontSize: 12,
        stroke: mode === 'forge' ? InkColor.cinnabar : InkColor.inkFaint,
        onClick: () => {
          SoundFX.bowSnap(0.18)
          mode = 'forge'
          renderContent()
        }
      })
    )
    dynamicGroup.add(
      createInkButton(
        scene,
        382,
        modeY,
        256,
        28,
        idleWeapons.length > 0
          ? `◆ 制式兵械熔炼炉（${idleWeapons.length}件 · +${totalIdleYield}铁）`
          : '◆ 制式兵械熔炼炉（暂无闲置）',
        {
          fill: mode === 'smelt' ? InkColor.cinnabar : idleWeapons.length > 0 ? 0xf4ecd8 : 0xf1ece0,
          hoverFill: mode === 'smelt' ? 0xb2362e : 0xfcf9f2,
          textColor: mode === 'smelt' ? '#fbf7ee' : idleWeapons.length > 0 ? '#78520e' : '#484236',
          fontSize: 12,
          stroke: mode === 'smelt' ? InkColor.cinnabar : idleWeapons.length > 0 ? 0xa0782f : InkColor.inkFaint,
          onClick: () => {
            SoundFX.bowSnap(0.18)
            mode = 'smelt'
            renderContent()
          }
        }
      )
    )
    dynamicGroup.add(
      inkText(scene, dialogW - 22, modeY, '斩第 15 波统帅必掉主材 · 一生仅铸 1 把', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const bodyTop = 92
    const bodyH = 428

    if (mode === 'forge') {
      // ===== 模式 A：左神兵锻谱（296px） + 右深宣铸剑展台（568px） =====
      const leftX = 22
      const leftW = 296
      const rowH = 78
      const rowGap = 9

      const goldCount = SaveManager.getInstance().getGold()
      recipes.forEach((r, idx) => {
        const ry = bodyTop + idx * (rowH + rowGap)
        const isOwned = host.equipmentManager.hasOwnedEquipmentId(r.artifactId)
        const matCount = host.equipmentManager.getDivineMaterialCount(r.materialId)
        const matCost = r.materialCost || 3
        const canForge =
          !isOwned && matCount >= matCost && ironCount >= r.ironCost && goldCount >= r.goldCost
        const isSel = selectedArtifactId === r.artifactId
        const pal = WUXING_PALETTE[r.wuXing]
        const artCfg = artifacts.find((a) => a.id === r.artifactId)

        const cG = scene.add.graphics()
        const drawRecipeCard = (hovered: boolean) => {
          cG.clear()
          cG.fillStyle(isSel ? 0xfffaf2 : hovered ? 0xfffdf8 : isOwned ? 0xf5f0e5 : 0xfcf9f2, 0.98)
          cG.fillRoundedRect(leftX, ry, leftW, rowH, 6)
          cG.lineStyle(
            isSel ? 1.7 : hovered ? 1.35 : 1,
            isSel ? InkColor.cinnabar : hovered ? pal.color : canForge ? InkColor.cinnabar : pal.border,
            isSel ? 0.96 : hovered ? 0.9 : canForge ? 0.72 : 0.45
          )
          cG.strokeRoundedRect(leftX, ry, leftW, rowH, 6)
          cG.fillStyle(isSel ? InkColor.cinnabar : pal.color, isOwned && !isSel && !hovered ? 0.65 : 0.95)
          cG.fillRoundedRect(leftX, ry, 4, rowH, { tl: 6, bl: 6, tr: 0, br: 0 })

          // 左侧 46×46 神兵缩略框
          cG.fillStyle(0x26211b, 0.94)
          cG.fillRoundedRect(leftX + 12, ry + 16, 46, 46, 5)
          cG.lineStyle(1, pal.border, 0.78)
          cG.strokeRoundedRect(leftX + 12, ry + 16, 46, 46, 5)
        }
        drawRecipeCard(false)
        dynamicGroup.add(cG)

        if (artCfg?.image && scene.textures.exists(artCfg.image)) {
          dynamicGroup.add(scene.add.image(leftX + 35, ry + 39, artCfg.image).setDisplaySize(40, 40))
        }

        dynamicGroup.add(
          inkText(scene, leftX + 68, ry + 26, r.artifactName, {
            size: 14,
            color: isSel ? InkText.cinnabar : '#1f1b16',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        dynamicGroup.add(
          inkText(scene, leftX + 68, ry + 50, `${r.heroName}专属 · ${pal.char}系`, {
            size: 12,
            color: '#484236',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )

        const stLbl = isOwned ? '✓ 已铸成' : canForge ? '◆ 可铸造' : `主材 ${matCount}/${matCost}`
        const stCol = isOwned ? '#2c5929' : canForge ? InkText.cinnabar : '#484236'
        const stFill = isOwned ? 0xeaf0e3 : canForge ? 0xf6ece8 : 0xf1ece0
        const sG = scene.add.graphics()
        const sT = inkText(scene, leftX + leftW - 18, ry + 26, stLbl, {
          size: 12,
          color: stCol,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        const sw = Math.round(sT.width + 12)
        sG.fillStyle(stFill, 0.96)
        sG.fillRoundedRect(leftX + leftW - 12 - sw, ry + 16, sw, 20, 4)
        dynamicGroup.add([sG, sT])

        const hit = scene.add
          .zone(leftX + Math.round(leftW / 2), ry + Math.round(rowH / 2), leftW, rowH)
          .setInteractive({ useHandCursor: true })
        hit.on('pointerover', () => {
          if (!isSel) drawRecipeCard(true)
        })
        hit.on('pointerout', () => {
          if (!isSel) drawRecipeCard(false)
        })
        hit.on('pointerup', () => {
          SoundFX.tick(0.2)
          selectedArtifactId = r.artifactId
          renderContent()
        })
        dynamicGroup.add(hit)
      })

      // ===== 右栏：选定神兵深宣铸剑展台（x = 330, w = 568, h = 428） =====
      const rx = 330
      const rw = 568
      const r = recipes.find((rec) => rec.artifactId === selectedArtifactId) || recipes[0]
      const artCfg = artifacts.find((a) => a.id === r.artifactId) as any
      const resCfg = artCfg?.exclusiveResonance
      const pal = WUXING_PALETTE[r.wuXing]
      const isOwned = host.equipmentManager.hasOwnedEquipmentId(r.artifactId)
      const matCount = host.equipmentManager.getDivineMaterialCount(r.materialId)
      const matCost = r.materialCost || 3
      const curGold = SaveManager.getInstance().getGold()
      const hasMat = matCount >= matCost
      const hasIron = ironCount >= r.ironCost
      const hasGold = curGold >= r.goldCost
      const canForge = !isOwned && hasMat && hasIron && hasGold
      const bossClean = r.bossName.replace(/\s*\([^)]*\)/g, '').trim()

      // 上区：深宣铸剑祭坛（h = 170）
      const anvH = 170
      const anvG = scene.add.graphics()
      anvG.fillStyle(0x181410, 0.98)
      anvG.fillRoundedRect(rx, bodyTop, rw, anvH, 6)
      anvG.lineStyle(1.5, canForge ? InkColor.cinnabar : 0xd4af37, 0.85)
      anvG.strokeRoundedRect(rx, bodyTop, rw, anvH, 6)
      anvG.fillStyle(pal.color, 0.95)
      anvG.fillRoundedRect(rx, bodyTop, rw, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      anvG.fillStyle(pal.color, 0.2)
      anvG.fillCircle(rx + 84, bodyTop + 88, 56)
      anvG.lineStyle(1.2, 0xd4af37, 0.65)
      anvG.strokeCircle(rx + 84, bodyTop + 88, 50)
      dynamicGroup.add(anvG)

      // 圣兽暗纹背景 + 神兵大图
      const beastKey = ARTIFACT_BEAST_KEYS[r.artifactId]
      if (beastKey && scene.textures.exists(beastKey)) {
        dynamicGroup.add(
          scene.add
            .image(rx + 84, bodyTop + 88, beastKey)
            .setDisplaySize(134, 134)
            .setBlendMode('SCREEN')
            .setAlpha(0.36)
        )
      }
      if (artCfg?.image && scene.textures.exists(artCfg.image)) {
        dynamicGroup.add(scene.add.image(rx + 84, bodyTop + 88, artCfg.image).setDisplaySize(90, 90))
      }

      const infoL = rx + 162
      dynamicGroup.add(
        inkText(scene, infoL, bodyTop + 28, `《${r.artifactName}》`, {
          size: 20,
          variant: 'calligraphy',
          color: '#f5dfa2',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(
          scene,
          rx + rw - 16,
          bodyTop + 28,
          isOwned ? '✓ 本命神兵已铸成' : canForge ? '◆ 材齐火旺 · 可开炉' : '待集齐锻材',
          {
            size: 12,
            color: isOwned ? '#a8e6a3' : canForge ? '#f5dfa2' : '#d6cab4',
            bold: true,
            originX: 1,
            originY: 0.5
          }
        )
      )
      dynamicGroup.add(
        inkText(
          scene,
          infoL,
          bodyTop + 54,
          `${r.heroName}本命专属 · ${pal.char}系  ｜  主材掉自：${bossClean}`,
          { size: 12, color: '#d6cab4', bold: true, originX: 0, originY: 0.5 }
        )
      )

      // 3 座锻材基座（双行分区布局：上排标题+实时存量/状态，下排需求全宽展示，彻底杜绝重叠与已铸误标 ✓）
      const pedW = 126
      const pedH = 68
      const pedY = bodyTop + 80
      ;[
        {
          title: '宿命主材',
          val: r.materialName,
          qty: isOwned ? `存 ${matCount}` : `${hasMat ? '✓ ' : ''}${matCount}/${matCost}`,
          ok: hasMat,
          neutral: isOwned
        },
        {
          title: '百炼玄铁',
          val: `需 ${r.ironCost} 玄铁`,
          qty: isOwned ? `存 ${ironCount}` : `${hasIron ? '✓ ' : ''}存${ironCount}`,
          ok: hasIron,
          neutral: isOwned
        },
        {
          title: '铸剑工费',
          val: `需 ${r.goldCost} 金`,
          qty: isOwned ? `存 ${curGold}` : `${hasGold ? '✓ ' : ''}存${curGold}`,
          ok: hasGold,
          neutral: isOwned
        }
      ].forEach((ped, idx) => {
        const px = infoL + idx * (pedW + 6)
        const pg = scene.add.graphics()
        pg.fillStyle(ped.neutral ? 0x22201c : ped.ok ? 0x1e2c1d : 0x2c201b, 0.96)
        pg.fillRoundedRect(px, pedY, pedW, pedH, 5)
        pg.lineStyle(1.1, ped.neutral ? 0x7a705e : ped.ok ? 0x5c9c58 : InkColor.cinnabar, 0.78)
        pg.strokeRoundedRect(px, pedY, pedW, pedH, 5)
        dynamicGroup.add(pg)

        dynamicGroup.add(
          inkText(scene, px + 9, pedY + 18, ped.title, {
            size: 12,
            color: '#c9bca4',
            bold: false,
            originX: 0,
            originY: 0.5
          })
        )
        dynamicGroup.add(
          inkText(scene, px + pedW - 9, pedY + 18, ped.qty, {
            size: 12,
            color: ped.neutral ? '#c9bca4' : ped.ok ? '#a8e6a3' : '#f5a67a',
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )
        dynamicGroup.add(
          inkText(scene, px + 9, pedY + 46, ped.val, {
            size: 13,
            color: ped.neutral ? '#e6dec9' : '#fbf7ee',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
      })

      // 中区：铸成战法质变与三才共鸣预展（y = bodyTop + 180, h = 192）
      const prevY = bodyTop + anvH + 10
      const prevH = 192
      const pvG = scene.add.graphics()
      pvG.fillStyle(0xfcf9f2, 0.98)
      pvG.fillRoundedRect(rx, prevY, rw, prevH, 6)
      pvG.lineStyle(1.1, pal.border, 0.58)
      pvG.strokeRoundedRect(rx, prevY, rw, prevH, 6)
      pvG.fillStyle(pal.color, 0.94)
      pvG.fillRoundedRect(rx, prevY, 4, prevH, { tl: 6, bl: 6, tr: 0, br: 0 })
      pvG.lineStyle(1, InkColor.inkFaint, 0.22)
      pvG.lineBetween(rx + 16, prevY + 116, rx + rw - 16, prevY + 116)
      dynamicGroup.add(pvG)

      dynamicGroup.add(
        inkText(scene, rx + 16, prevY + 20, `◆ 阶Ⅱ 战法形态质变 · 佩带《${r.artifactName}》立即生效`, {
          size: 13,
          color: InkText.cinnabar,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const evoDesc = (resCfg?.evolvedSkillDesc || '佩带本命神兵后主动战法形态质变。')
        .replace(/\n/g, ' ')
        .trim()
      const chips = extractForgeChips(evoDesc)
      let chX = rx + 16
      chips.forEach((lbl) => {
        const cg = scene.add.graphics()
        const ct = inkText(scene, 0, prevY + 45, lbl, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const cw = Math.round(ct.width + 12)
        if (chX + cw > rx + rw - 16) {
          ct.destroy()
          cg.destroy()
          return
        }
        ct.setX(Math.round(chX + cw / 2))
        cg.fillStyle(0xf6ece8, 0.96)
        cg.fillRoundedRect(chX, prevY + 35, cw, 20, 4)
        dynamicGroup.add([cg, ct])
        chX += cw + 6
      })

      dynamicGroup.add(
        inkText(scene, rx + 16, prevY + 62, evoDesc, {
          size: 12,
          color: '#1f1b16',
          wrapWidth: rw - 32,
          lineSpacing: 3,
          originX: 0,
          originY: 0
        })
      )

      // 下半并列预展：2★同源满阶（按完整分句提炼，零半截数值/零截字） + 5★圣兽终极大招
      const subW = Math.floor((rw - 42) / 2)
      const sameCleanSummary = formatForgeResonanceSummary(
        resCfg?.sameLevelDescs?.[5] || resCfg?.sameEffectDesc || ''
      )
      const ultTitle = (resCfg?.ultimateName || '五行圣兽法相').replace(/[《》]/g, '')

      ;[
        {
          title: `2★ 同源共鸣（Lv.5 巅峰）`,
          body: sameCleanSummary,
          col: pal.hex
        },
        {
          title: `5★ 圣兽终极大招 · 《${ultTitle}》`,
          body: '双槽嵌满 Lv.5 灵石唤醒圣兽法相与诗号卷轴横扫战场',
          col: InkText.cinnabar
        }
      ].forEach((blk, idx) => {
        const bx = rx + 16 + idx * (subW + 10)
        const by = prevY + 122
        const subH = 62
        const bg = scene.add.graphics()
        bg.fillStyle(0xf5f0e5, 0.96)
        bg.fillRoundedRect(bx, by, subW, subH, 4)
        dynamicGroup.add(bg)
        dynamicGroup.add(
          inkText(scene, bx + 10, by + 14, blk.title, {
            size: 12,
            color: blk.col,
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        const bodyTxt = inkText(scene, bx + 10, by + 26, blk.body, {
          size: 12,
          color: '#383228',
          wrapWidth: subW - 20,
          lineSpacing: 1,
          originX: 0,
          originY: 0
        })
        if (bodyTxt.height > subH - 30) {
          bodyTxt.setScale(Math.max(0.86, (subH - 30) / bodyTxt.height))
        }
        dynamicGroup.add(bodyTxt)
      })

      // 底部锻造主操作条（y = bodyTop + bodyH - 22）
      const ctaY = bodyTop + bodyH - 22
      if (isOwned) {
        const halfW = 276
        dynamicGroup.add(
          createInkButton(scene, rx + Math.round(halfW / 2), ctaY, halfW, 38, `查看《${r.artifactName}》洗练/嵌石 ▸`, {
            fill: InkColor.cinnabar,
            hoverFill: 0xb2362e,
            textColor: '#fbf7ee',
            fontSize: 13,
            stroke: InkColor.cinnabar,
            onClick: () => {
              const inst = host.equipmentManager
                .getOwnedEquipment()
                .find((e) => e.equipmentId === r.artifactId)
              if (inst) {
                SoundFX.bowSnap(0.22)
                closeAll()
                host.setCurrentTab('artifact')
                host.selectEquipment(inst)
              }
            }
          })
        )
        dynamicGroup.add(
          createInkButton(scene, rx + rw - Math.round(halfW / 2), ctaY, halfW, 38, `前往【${r.heroName}】佩带与升星 ▸`, {
            fill: 0xf1ece0,
            hoverFill: 0xfcf9f2,
            textColor: '#1f1b16',
            fontSize: 13,
            stroke: InkColor.inkFaint,
            onClick: () => {
              if (resCfg?.heroId) {
                SoundFX.bowSnap(0.22)
                closeAll()
                host.navigateToHero(resCfg.heroId)
              }
            }
          })
        )
      } else if (canForge) {
        dynamicGroup.add(
          createInkButton(
            scene,
            Math.round(rx + rw / 2),
            ctaY,
            rw,
            38,
            `◆ 消耗主材×${matCost} · ${r.ironCost}玄铁 · ${r.goldCost}金 · 铸成《${r.artifactName}》 ◆`,
            {
              fill: InkColor.cinnabar,
              hoverFill: 0xb2362e,
              textColor: '#fbf7ee',
              fontSize: 13,
              stroke: InkColor.cinnabar,
              onClick: () => {
                const res = host.equipmentManager.forgeExclusiveArtifact(r.materialId)
                host.showMessage(res.message)
                if (res.success && res.instance) {
                  SoundFX.gong(0.35)
                  host.renderHeaderResources()
                  renderContent()
                  spawnAnvilBurst(rx + 84, bodyTop + 88)
                }
              }
            }
          )
        )
      } else if (hasMat && !hasIron && idleWeapons.length > 0) {
        dynamicGroup.add(
          createInkButton(
            scene,
            Math.round(rx + rw / 2),
            ctaY,
            rw,
            38,
            `玄铁尚差 ${r.ironCost - ironCount} · 切换熔炼炉熔兵得 +${totalIdleYield} 铁 ▸`,
            {
              fill: 0xf4ecd8,
              hoverFill: 0xfcf9f2,
              textColor: InkText.cinnabar,
              fontSize: 13,
              stroke: InkColor.cinnabar,
              onClick: () => {
                SoundFX.bowSnap(0.22)
                mode = 'smelt'
                renderContent()
              }
            }
          )
        )
      } else {
        const lockG = scene.add.graphics()
        lockG.fillStyle(0xf3eee3, 0.96)
        lockG.fillRoundedRect(rx, ctaY - 19, rw, 38, 6)
        lockG.lineStyle(1, InkColor.inkFaint, 0.45)
        lockG.strokeRoundedRect(rx, ctaY - 19, rw, 38, 6)
        dynamicGroup.add(lockG)
        dynamicGroup.add(
          inkText(
            scene,
            Math.round(rx + rw / 2),
            ctaY,
            !hasMat
              ? `宿命主材不足（${matCount}/${matCost}） · 击败第 15 波统帅【${bossClean}】必掉（首通×2）`
              : !hasIron
                ? `百炼玄铁不足（需 ${r.ironCost} · 存 ${ironCount}），可熔炼兵械或在军需坊兑换`
                : `军饷金币不足（铸剑工费需 ${r.goldCost} 金 · 存 ${curGold} 金）`,
            { size: 12, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
          )
        )
      }
    } else {
      // ===== 模式 B：制式兵械安全勾选熔炼炉（拒绝盲熔！） =====
      const boxW = dialogW - 44
      const shell = scene.add.graphics()
      shell.fillStyle(0xfcf9f2, 0.98)
      shell.fillRoundedRect(22, bodyTop, boxW, bodyH, 6)
      shell.lineStyle(1.2, InkColor.inkFaint, 0.52)
      shell.strokeRoundedRect(22, bodyTop, boxW, bodyH, 6)
      shell.fillStyle(0xa0782f, 0.94)
      shell.fillRoundedRect(22, bodyTop, boxW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      dynamicGroup.add(shell)

      dynamicGroup.add(
        inkText(
          scene,
          38,
          bodyTop + 24,
          '◆ 逐件勾选待熔闲置兵械（取消勾选可安全保护过渡兵器，绝不误熔已装备兵械）',
          { size: 12, color: '#1f1b16', bold: true, originX: 0, originY: 0.5 }
        )
      )

      if (idleWeapons.length > 0) {
        const pageSize = 8
        const totalPages = Math.max(1, Math.ceil(idleWeapons.length / pageSize))
        smeltPage = Math.max(0, Math.min(smeltPage, totalPages - 1))
        const currentPageSlice = idleWeapons.slice(smeltPage * pageSize, (smeltPage + 1) * pageSize)

        dynamicGroup.add(
          createInkButton(scene, dialogW - 304, bodyTop + 24, 78, 22, '仅选白/蓝', {
            fill: 0xf4ecd8,
            hoverFill: 0xfcf9f2,
            textColor: '#78520e',
            fontSize: 12,
            stroke: 0xa0782f,
            onClick: () => {
              checkedWeaponIds = new Set(
                idleWeapons
                  .filter((w) => w.rarity === 'common' || w.rarity === 'rare')
                  .map((w) => w.instanceId)
              )
              SoundFX.tick(0.2)
              renderContent()
            }
          })
        )
        dynamicGroup.add(
          createInkButton(scene, dialogW - 220, bodyTop + 24, 74, 22, '勾选本页', {
            fill: 0xf1ece0,
            hoverFill: 0xfcf9f2,
            textColor: '#1f1b16',
            fontSize: 12,
            stroke: InkColor.inkFaint,
            onClick: () => {
              currentPageSlice.forEach((w) => checkedWeaponIds!.add(w.instanceId))
              SoundFX.tick(0.2)
              renderContent()
            }
          })
        )
        dynamicGroup.add(
          createInkButton(scene, dialogW - 140, bodyTop + 24, 74, 22, `全选(${idleWeapons.length})`, {
            fill: 0xf1ece0,
            hoverFill: 0xfcf9f2,
            textColor: InkText.cinnabar,
            fontSize: 12,
            stroke: InkColor.cinnabar,
            onClick: () => {
              checkedWeaponIds = new Set(idleWeapons.map((w) => w.instanceId))
              SoundFX.tick(0.2)
              renderContent()
            }
          })
        )
        dynamicGroup.add(
          createInkButton(scene, dialogW - 68, bodyTop + 24, 58, 22, '清空', {
            fill: 0xf1ece0,
            hoverFill: 0xfcf9f2,
            textColor: '#484236',
            fontSize: 12,
            stroke: InkColor.inkFaint,
            onClick: () => {
              checkedWeaponIds = new Set()
              SoundFX.tick(0.2)
              renderContent()
            }
          })
        )
      }

      if (idleWeapons.length === 0) {
        dynamicGroup.add(
          inkText(
            scene,
            Math.round(dialogW / 2),
            bodyTop + 204,
            '当前库藏暂无闲置制式兵械\n通关战役或无尽北伐掉落的过渡兵械将自动收纳于此供提炼百炼玄铁',
            { size: 14, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
          )
        )
      } else {
        const pageSize = 8
        const totalPages = Math.max(1, Math.ceil(idleWeapons.length / pageSize))
        smeltPage = Math.max(0, Math.min(smeltPage, totalPages - 1))
        const slice = idleWeapons.slice(smeltPage * pageSize, (smeltPage + 1) * pageSize)

        const colW = 414
        const rowH = 68
        const gapX = 16
        const gapY = 10
        const gridX = 38
        const gridY = bodyTop + 48

        slice.forEach((w, idx) => {
          const col = idx % 2
          const row = Math.floor(idx / 2)
          const cx = gridX + col * (colW + gapX)
          const cy = gridY + row * (rowH + gapY)
          const checked = checkedWeaponIds!.has(w.instanceId)
          const detail = host.equipmentManager.getEquipmentDetail(w.instanceId) as any
          const yieldIron = rarityIronMap[w.rarity] || 20
          const rStyle = INK_RARITY[w.rarity as Rarity]

          const cg = scene.add.graphics()
          const drawSmeltCard = (hovered: boolean) => {
            cg.clear()
            cg.fillStyle(checked ? (hovered ? 0xfffdf8 : 0xfffaf2) : hovered ? 0xfcf9f2 : 0xf4efe4, 0.98)
            cg.fillRoundedRect(cx, cy, colW, rowH, 5)
            cg.lineStyle(
              checked ? 1.5 : hovered ? 1.3 : 1,
              checked ? InkColor.cinnabar : hovered ? rStyle.border : InkColor.inkFaint,
              checked ? 0.92 : hovered ? 0.85 : 0.4
            )
            cg.strokeRoundedRect(cx, cy, colW, rowH, 5)
            cg.fillStyle(rStyle.border, 0.94)
            cg.fillRoundedRect(cx, cy, 4, rowH, { tl: 5, bl: 5, tr: 0, br: 0 })

            // 复选框
            cg.fillStyle(checked ? InkColor.cinnabar : 0xfcf9f2, 1)
            cg.fillRoundedRect(cx + 14, cy + 23, 22, 22, 4)
            cg.lineStyle(1.2, checked || hovered ? InkColor.cinnabar : InkColor.inkFaint, 0.85)
            cg.strokeRoundedRect(cx + 14, cy + 23, 22, 22, 4)
          }
          drawSmeltCard(false)
          dynamicGroup.add(cg)

          if (checked) {
            dynamicGroup.add(
              inkText(scene, cx + 25, cy + 34, '✓', {
                size: 13,
                color: '#fbf7ee',
                bold: true,
                originX: 0.5,
                originY: 0.5
              })
            )
          }

          const nameT = inkText(scene, cx + 48, cy + 22, detail?.name || '制式兵械', {
            size: 14,
            color: '#1f1b16',
            bold: true,
            originX: 0,
            originY: 0.5
          })
          dynamicGroup.add(nameT)
          dynamicGroup.add(
            inkText(scene, Math.round(cx + 48 + nameT.width + 8), cy + 22, RarityNames[w.rarity as Rarity], {
              size: 12,
              color: rStyle.text,
              bold: true,
              originX: 0,
              originY: 0.5
            })
          )

          const parts: string[] = []
          if (detail?.bonuses) {
            if (detail.bonuses.attack) parts.push(`攻击+${detail.bonuses.attack}`)
            if (detail.bonuses.attackSpeed) {
              const spdPct = Math.round(detail.bonuses.attackSpeed * 100)
              parts.push(`攻速+${spdPct}%`)
            }
            if (detail.bonuses.attackRange) parts.push(`射程+${detail.bonuses.attackRange}`)
          }
          dynamicGroup.add(
            inkText(scene, cx + 48, cy + 46, parts.join(' · ') || '制式过渡兵械', {
              size: 12,
              color: '#484236',
              originX: 0,
              originY: 0.5
            })
          )

          const yG = scene.add.graphics()
          const yT = inkText(scene, cx + colW - 18, cy + 34, `+${yieldIron} 玄铁`, {
            size: 13,
            color: checked ? InkText.cinnabar : '#484236',
            bold: true,
            originX: 1,
            originY: 0.5
          })
          const yw = Math.round(yT.width + 14)
          yG.fillStyle(checked ? 0xf6ece8 : 0xebe5d7, 0.96)
          yG.fillRoundedRect(cx + colW - 11 - yw, cy + 22, yw, 24, 4)
          dynamicGroup.add([yG, yT])

          const hit = scene.add
            .zone(cx + Math.round(colW / 2), cy + Math.round(rowH / 2), colW, rowH)
            .setInteractive({ useHandCursor: true })
          hit.on('pointerover', () => drawSmeltCard(true))
          hit.on('pointerout', () => drawSmeltCard(false))
          hit.on('pointerup', () => {
            SoundFX.tick(0.18)
            if (checked) checkedWeaponIds!.delete(w.instanceId)
            else checkedWeaponIds!.add(w.instanceId)
            renderContent()
          })
          dynamicGroup.add(hit)
        })

        // 底部勾选统计 + 多页翻页控件 + 安全熔炼主钮
        const selWeapons = idleWeapons.filter((w) => checkedWeaponIds!.has(w.instanceId))
        const selIron = selWeapons.reduce((sum, w) => sum + (rarityIronMap[w.rarity] || 20), 0)
        const footY = bodyTop + bodyH - 28

        const fLine = scene.add.graphics()
        fLine.lineStyle(1, InkColor.inkFaint, 0.24)
        fLine.lineBetween(38, footY - 26, dialogW - 38, footY - 26)
        dynamicGroup.add(fLine)

        if (totalPages > 1) {
          const pagerY = gridY + 4 * (rowH + gapY) + 2
          dynamicGroup.add(
            createInkButton(scene, Math.round(dialogW / 2 - 96), pagerY, 72, 24, '◀ 上页', {
              fill: 0xf1ece0,
              hoverFill: 0xfcf9f2,
              textColor: '#1f1b16',
              fontSize: 12,
              stroke: InkColor.inkFaint,
              disabled: smeltPage <= 0,
              onClick: () => {
                smeltPage = Math.max(0, smeltPage - 1)
                SoundFX.bowSnap(0.16)
                renderContent()
              }
            })
          )
          dynamicGroup.add(
            inkText(scene, Math.round(dialogW / 2), pagerY, `第 ${smeltPage + 1} / ${totalPages} 页`, {
              size: 12,
              color: '#383228',
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
          )
          dynamicGroup.add(
            createInkButton(scene, Math.round(dialogW / 2 + 96), pagerY, 72, 24, '下页 ▶', {
              fill: 0xf1ece0,
              hoverFill: 0xfcf9f2,
              textColor: '#1f1b16',
              fontSize: 12,
              stroke: InkColor.inkFaint,
              disabled: smeltPage >= totalPages - 1,
              onClick: () => {
                smeltPage = Math.min(totalPages - 1, smeltPage + 1)
                SoundFX.bowSnap(0.16)
                renderContent()
              }
            })
          )
        }

        const pageNote = totalPages > 1 ? `（共 ${totalPages} 页）` : ''
        dynamicGroup.add(
          inkText(
            scene,
            38,
            footY,
            `已勾选 ${selWeapons.length}/${idleWeapons.length} 件${pageNote}  ｜  +${selIron} 玄铁（熔后 ${ironCount + selIron}）`,
            { size: 13, color: '#1f1b16', bold: true, originX: 0, originY: 0.5 }
          )
        )

        dynamicGroup.add(
          createInkButton(
            scene,
            dialogW - 156,
            footY,
            234,
            36,
            selWeapons.length > 0 ? `◆ 投入熔炉 · 提炼 +${selIron} 玄铁 ◆` : '请先勾选待熔兵械',
            {
              fill: selWeapons.length > 0 ? InkColor.cinnabar : 0xf1ece0,
              hoverFill: selWeapons.length > 0 ? 0xb2362e : 0xe8e0ce,
              textColor: selWeapons.length > 0 ? '#fbf7ee' : '#484236',
              fontSize: 13,
              stroke: selWeapons.length > 0 ? InkColor.cinnabar : InkColor.inkFaint,
              onClick: () => {
                if (selWeapons.length === 0) {
                  host.showMessage('请先勾选至少一件闲置兵械')
                  return
                }
                let gained = 0
                let count = 0
                for (const w of selWeapons) {
                  const res = host.equipmentManager.salvageGenericWeapon(w.instanceId)
                  if (res.success) {
                    gained += res.ironGained
                    count++
                  }
                }
                if (count > 0) {
                  SoundFX.chime(0.38, 1.05)
                  checkedWeaponIds = new Set()
                  host.renderHeaderResources()
                  host.showMessage(`熔炼 ${count} 件闲置兵械，提炼【百炼玄铁】+${gained}`)
                  renderContent()
                  spawnAnvilBurst(dialogW - 156, footY)
                }
              }
            }
          )
        )
      }
    }

    dynamicGroup.add(
      inkText(
        scene,
        24,
        dialogH - 22,
        mode === 'forge' ? '↑/↓ 切换神兵 · Q/E 切熔炼炉 · Esc 关闭' : 'Q/E 切神兵锻造 · Esc 关闭熔炉',
        {
          size: 12,
          color: '#484236',
          bold: false,
          originX: 0,
          originY: 0.5
        }
      )
    )
    dynamicGroup.add(
      createInkButton(scene, Math.round(dialogW / 2), dialogH - 22, 118, 28, '关闭熔炉', {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 13,
        stroke: InkColor.inkFaint,
        onClick: closeAll
      })
    )
  }

  renderContent()
}

/**
 * 【工坊神兵直嵌灵石窗】（V3 宋明统一升级：品相评级印 + 槽位状态条 + 直达三才升阶闭环）
 */
export function showWorkshopGemSocketDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  artifact: EquipmentInstance,
  slotType: 'same' | 'generating',
  slotWuXing: WuXing,
  ownerInfo?: { heroId?: string; heroName?: string; star?: number }
): void {
  const pal = WUXING_PALETTE[slotWuXing]
  const requiredStar = slotType === 'same' ? 2 : 4
  const slotTitle = slotType === 'same' ? '2★ 同源灵石槽' : '4★ 相生灵石槽'
  const starLocked = Boolean(ownerInfo?.star !== undefined && ownerInfo.star < requiredStar)

  const dialogW = 580
  const dialogH = 516
  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: pal.border,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    closeOnBackdrop: true,
    onClose: () => closeAll()
  })

  closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }
  animateDialogEntrance(scene, panel)

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  let pageIndex = 0
  const pageSize = 4

  const renderPicker = () => {
    dynamicGroup.removeAll(true)

    const { sameGem, generatingGem } = host.equipmentManager.getArtifactSocketedGems(
      artifact.instanceId
    )
    const currentSocketed = slotType === 'same' ? sameGem : generatingGem
    const matching = host.equipmentManager
      .getOwnedGems()
      .filter((g) => g.wuXing === slotWuXing)
      .sort(
        (a, b) =>
          b.level - a.level || getGemAveragePercentile(b) - getGemAveragePercentile(a)
      )

    renderWorkshopHeader(scene, dynamicGroup, dialogW, {
      sealChar: pal.char,
      sealColor: pal.color,
      title: `镶嵌${pal.char}系灵石 · ${slotTitle}`,
      pills: [
        {
          text: `库藏 ${matching.length} 颗`,
          fill: pal.fill,
          border: pal.border,
          hex: pal.hex
        }
      ],
      onClose: closeAll
    })

    let cursorY = 56

    if (starLocked && ownerInfo?.heroName) {
      const tipH = 36
      const tipG = scene.add.graphics()
      tipG.fillStyle(0xf6eed8, 0.96)
      tipG.fillRoundedRect(22, cursorY, dialogW - 44, tipH, 5)
      tipG.lineStyle(1.1, 0xa0782f, 0.72)
      tipG.strokeRoundedRect(22, cursorY, dialogW - 44, tipH, 5)
      dynamicGroup.add(tipG)

      dynamicGroup.add(
        inkText(
          scene,
          34,
          cursorY + Math.round(tipH / 2),
          `${ownerInfo.heroName}当前 ${ownerInfo.star}★ · 需晋升至 ${requiredStar}★ 打通【${slotTitle}】`,
          { size: 12, color: '#78520e', bold: true, originX: 0, originY: 0.5 }
        )
      )

      if (ownerInfo.heroId) {
        dynamicGroup.add(
          createInkButton(scene, dialogW - 68, cursorY + Math.round(tipH / 2), 78, 24, '去升星 ▸', {
            fill: InkColor.cinnabar,
            hoverFill: 0xb2362e,
            textColor: '#fbf7ee',
            fontSize: 12,
            stroke: InkColor.cinnabar,
            onClick: () => {
              closeAll()
              host.navigateToHero(ownerInfo.heroId!)
            }
          })
        )
      }
      cursorY += tipH + 10
    }

    if (currentSocketed) {
      const curH = 48
      const curG = scene.add.graphics()
      curG.fillStyle(0xfffaf2, 0.98)
      curG.fillRoundedRect(22, cursorY, dialogW - 44, curH, 6)
      curG.lineStyle(1.3, InkColor.cinnabar, 0.72)
      curG.strokeRoundedRect(22, cursorY, dialogW - 44, curH, 6)
      curG.fillStyle(InkColor.cinnabar, 0.94)
      curG.fillRoundedRect(22, cursorY, 4, curH, { tl: 6, bl: 6, tr: 0, br: 0 })
      dynamicGroup.add(curG)

      const curAffStr = (currentSocketed.affixes || [])
        .map((af) => formatCleanAffix(af))
        .join(' · ')
      dynamicGroup.add(
        inkText(
          scene,
          36,
          cursorY + 16,
          `当前已嵌：Lv.${currentSocketed.level} ${getGemName(currentSocketed)}`,
          { size: 13, color: InkText.cinnabar, bold: true, originX: 0, originY: 0.5 }
        )
      )
      dynamicGroup.add(
        inkText(scene, 36, cursorY + 34, curAffStr || '已激活共鸣', {
          size: 12,
          color: '#383228',
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        createInkButton(scene, dialogW - 70, cursorY + Math.round(curH / 2), 82, 26, '卸下灵石', {
          fill: 0xf1ece0,
          hoverFill: 0xfcf9f2,
          textColor: InkText.cinnabar,
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            host.equipmentManager.unsocketGemSlotFromArtifact(artifact.instanceId, slotType)
            SoundFX.bowSnap(0.25)
            host.showMessage('已卸下灵石')
            host.renderHeaderResources()
            host.selectEquipment(artifact)
            closeAll()
          }
        })
      )
      cursorY += curH + 10
    }

    if (matching.length === 0) {
      dynamicGroup.add(
        inkText(
          scene,
          Math.round(dialogW / 2),
          cursorY + 94,
          `库藏暂无【${pal.char}系】灵石，战役通关或无尽北伐后可获取`,
          { size: 14, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
        )
      )
    } else {
      const totalPages = Math.max(1, Math.ceil(matching.length / pageSize))
      pageIndex = Math.max(0, Math.min(pageIndex, totalPages - 1))
      const slice = matching.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)

      const rowH = 60
      const rowGap = 7
      const curSocketedPct = currentSocketed ? Math.round(getGemAveragePercentile(currentSocketed) * 100) : 0
      slice.forEach((gem, idx) => {
        const ry = cursorY + idx * (rowH + rowGap)
        const isCurrent = currentSocketed?.id === gem.id
        const loc = host.equipmentManager.getGemSocketLocation(gem.id)
        const avgPct = Math.round(getGemAveragePercentile(gem) * 100)
        const qBadge = getQualityBadge(avgPct)

        const rG = scene.add.graphics()
        const drawGemRow = (hovered: boolean) => {
          rG.clear()
          rG.fillStyle(isCurrent ? 0xfffaf2 : hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
          rG.fillRoundedRect(22, ry, dialogW - 44, rowH, 6)
          rG.lineStyle(
            isCurrent || hovered ? 1.4 : 1.1,
            isCurrent ? InkColor.cinnabar : hovered ? pal.color : pal.border,
            isCurrent ? 0.92 : hovered ? 0.88 : 0.55
          )
          rG.strokeRoundedRect(22, ry, dialogW - 44, rowH, 6)
          rG.fillStyle(isCurrent ? InkColor.cinnabar : pal.color, 0.92)
          rG.fillRoundedRect(22, ry, 4, rowH, { tl: 6, bl: 6, tr: 0, br: 0 })
        }
        drawGemRow(false)
        dynamicGroup.add(rG)

        const rowHover = scene.add
          .zone(Math.round(dialogW / 2) - 48, ry + Math.round(rowH / 2), dialogW - 148, rowH)
          .setInteractive()
        rowHover.on('pointerover', () => {
          if (!isCurrent) drawGemRow(true)
        })
        rowHover.on('pointerout', () => {
          if (!isCurrent) drawGemRow(false)
        })
        dynamicGroup.add(rowHover)

        const iconKey = `gem_icon_${gem.wuXing}_${gem.level}`
        if (scene.textures.exists(iconKey)) {
          dynamicGroup.add(scene.add.image(48, ry + Math.round(rowH / 2), iconKey).setScale(0.62))
        }

        const nameT = inkText(scene, 74, ry + 19, `Lv.${gem.level} ${getGemName(gem)}`, {
          size: 14,
          color: gem.level === 5 ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        dynamicGroup.add(nameT)

        // 品相评级胶囊
        const qx = Math.round(74 + nameT.width + 10)
        const qG = scene.add.graphics()
        const qT = inkText(scene, qx + 7, ry + 19, qBadge.label, {
          size: 12,
          color: qBadge.color,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const qw = Math.round(qT.width + 14)
        qG.fillStyle(qBadge.fill, 0.96)
        qG.fillRoundedRect(qx, ry + 10, qw, 18, 3)
        dynamicGroup.add([qG, qT])

        // 若当前槽位已有灵石，为其他候选灵石展示极简强弱对比标签
        if (!isCurrent && currentSocketed) {
          let cmpLabel = ''
          let cmpCol = '#484236'
          if (gem.level > currentSocketed.level) {
            cmpLabel = `▲ 阶位 +${gem.level - currentSocketed.level}`
            cmpCol = '#2c5929'
          } else if (gem.level === currentSocketed.level && avgPct > curSocketedPct + 1) {
            cmpLabel = `▲ 品相 +${avgPct - curSocketedPct}%`
            cmpCol = '#2c5929'
          } else if (loc) {
            cmpLabel = `已嵌《${loc.artifactName}》`
            cmpCol = '#484236'
          }
          if (cmpLabel) {
            dynamicGroup.add(
              inkText(scene, dialogW - 122, ry + 19, cmpLabel, {
                size: 12,
                color: cmpCol,
                bold: true,
                originX: 1,
                originY: 0.5
              })
            )
          }
        } else if (!isCurrent && loc) {
          dynamicGroup.add(
            inkText(scene, dialogW - 122, ry + 19, `已嵌《${loc.artifactName}》`, {
              size: 12,
              color: '#484236',
              bold: true,
              originX: 1,
              originY: 0.5
            })
          )
        }

        const affStr = (gem.affixes || []).map((af) => formatCleanAffix(af)).join('  ·  ')
        dynamicGroup.add(
          inkText(scene, 74, ry + 41, affStr || '基础灵石', {
            size: 12,
            color: '#26211b',
            originX: 0,
            originY: 0.5
          })
        )

        if (isCurrent) {
          const curTagG = scene.add.graphics()
          curTagG.fillStyle(0xf6ece8, 0.98)
          curTagG.fillRoundedRect(dialogW - 111, ry + Math.round(rowH / 2) - 13, 82, 26, 4)
          curTagG.lineStyle(1, InkColor.cinnabar, 0.65)
          curTagG.strokeRoundedRect(dialogW - 111, ry + Math.round(rowH / 2) - 13, 82, 26, 4)
          dynamicGroup.add(curTagG)
          dynamicGroup.add(
            inkText(scene, dialogW - 70, ry + Math.round(rowH / 2), '✓ 当前已嵌', {
              size: 12,
              color: InkText.cinnabar,
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
          )
        } else {
          const btnLbl = starLocked ? `需 ${requiredStar}★` : loc ? '移嵌此槽' : '镶嵌'
          dynamicGroup.add(
            createInkButton(scene, dialogW - 70, ry + Math.round(rowH / 2), 82, 28, btnLbl, {
              fill: starLocked ? 0xe8e2d4 : InkColor.cinnabar,
              hoverFill: starLocked ? 0xdfd7c5 : 0xb53a32,
              textColor: starLocked ? '#5a5244' : '#fbf7ee',
              fontSize: 12,
              stroke: starLocked ? InkColor.inkFaint : InkColor.cinnabar,
              onClick: () => {
                const detailArt = host.equipmentManager.getEquipmentDetail(artifact.instanceId) as any
                const ownerHeroId =
                  artifact.equippedHeroId ||
                  detailArt?.exclusiveResonance?.heroId ||
                  detailArt?.exclusiveHeroes?.[1]
                const heroStar = ownerHeroId
                  ? SaveManager.getInstance().getHeroStar(ownerHeroId)
                  : undefined
                const ok = host.equipmentManager.socketGemToArtifact(
                  artifact.instanceId,
                  gem.id,
                  slotType,
                  heroStar
                )
                if (ok) {
                  SoundFX.chime(0.38, 1.08)
                  host.showMessage(`已镶嵌 Lv.${gem.level} ${getGemName(gem)}`)
                  host.renderHeaderResources()
                  host.selectEquipment(artifact)
                  closeAll()
                } else if (typeof heroStar === 'number') {
                  SoundFX.thud(0.22)
                  const gate = EquipmentManager.canSocketSlotByStar(slotType, heroStar)
                  host.showMessage(gate.reason || '灵石镶嵌失败')
                }
              }
            })
          )
        }
      })

      if (totalPages > 1) {
        const pageY = dialogH - 68
        dynamicGroup.add(
          inkText(
            scene,
            Math.round(dialogW / 2),
            pageY,
            `第 ${pageIndex + 1} / ${totalPages} 页（共 ${matching.length} 颗）`,
            { size: 12, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
          )
        )
        if (pageIndex > 0) {
          dynamicGroup.add(
            createInkButton(scene, Math.round(dialogW / 2 - 132), pageY, 72, 24, '‹ 上一页', {
              fill: 0xf1ece0,
              hoverFill: 0xfcf9f2,
              textColor: '#1f1b16',
              fontSize: 12,
              stroke: InkColor.inkFaint,
              onClick: () => {
                pageIndex--
                renderPicker()
              }
            })
          )
        }
        if (pageIndex < totalPages - 1) {
          dynamicGroup.add(
            createInkButton(scene, Math.round(dialogW / 2 + 132), pageY, 72, 24, '下一页 ›', {
              fill: 0xf1ece0,
              hoverFill: 0xfcf9f2,
              textColor: '#1f1b16',
              fontSize: 12,
              stroke: InkColor.inkFaint,
              onClick: () => {
                pageIndex++
                renderPicker()
              }
            })
          )
        }
      }
    }

    // 底部三键闭环（三才升阶 | 灵石库 | 关闭）
    const footY = dialogH - 26
    dynamicGroup.add(
      createInkButton(scene, Math.round(dialogW / 2 - 134), footY, 134, 30, '三才升阶提阶 ▸', {
        fill: 0xf6ece8,
        hoverFill: 0xfcf9f2,
        textColor: InkText.cinnabar,
        fontSize: 12,
        stroke: InkColor.cinnabar,
        onClick: () => {
          closeAll()
          showGemSynthesisPanel(scene, host, slotWuXing)
        }
      })
    )
    dynamicGroup.add(
      createInkButton(scene, Math.round(dialogW / 2 + 6), footY, 122, 30, '前往灵石库 ▸', {
        fill: 0xfcf9f2,
        hoverFill: 0xf1ece0,
        textColor: pal.hex,
        fontSize: 12,
        stroke: pal.border,
        onClick: () => {
          closeAll()
          host.setCurrentTab('gem')
          const firstMatch = host.equipmentManager
            .getOwnedGems()
            .find((g) => g.wuXing === slotWuXing)
          if (firstMatch) host.selectGem(firstMatch)
        }
      })
    )
    dynamicGroup.add(
      createInkButton(scene, Math.round(dialogW / 2 + 136), footY, 96, 30, '关闭', {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 12,
        stroke: InkColor.inkFaint,
        onClick: closeAll
      })
    )
  }

  renderPicker()
}

/**
 * 军需坊 · 每周金币限购弹窗（为军饷金币提供定向补齐灵石、玄铁、灵砂、将魂的策略回收阀）
 */
export function showQuartermasterDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost
): void {
  const dialogW = 860
  const dialogH = 548
  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: 0x8f6b18,
    strokeWidth: 2,
    overlayAlpha: 0.46,
    closeOnEsc: true,
    closeOnBackdrop: true,
    onClose: () => closeAll()
  })
  closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }
  animateDialogEntrance(scene, panel)

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const spawnPurchasePulse = (x: number, y: number, goldCost: number) => {
    const floatTxt = inkText(scene, x, y - 16, `-${goldCost} 金`, {
      size: 13,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    panel.add(floatTxt)
    scene.tweens.add({
      targets: floatTxt,
      y: y - 44,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.easeOut',
      onComplete: () => floatTxt.destroy()
    })
  }

  const renderContent = () => {
    dynamicGroup.removeAll(true)
    const saveMgr = SaveManager.getInstance()
    const gold = saveMgr.getGold()
    const iron = host.equipmentManager.getRefinedIron()
    const dust = host.equipmentManager.getSpiritDust()

    renderWorkshopHeader(scene, dynamicGroup, dialogW, {
      sealChar: '坊',
      sealColor: 0x8f6b18,
      title: '军需补给坊 · 每周金币限购',
      pills: [
        { text: `军饷 ${gold} 金`, fill: 0xf4ecd8, border: 0xa0782f, hex: '#78520e' },
        { text: `玄铁 ${iron} · 灵砂 ${dust}`, fill: 0xefe9db, border: InkColor.inkFaint, hex: '#383228' }
      ],
      onClose: closeAll
    })

    dynamicGroup.add(
      inkText(
        scene,
        24,
        66,
        '◆ 每周一自动刷新限购 · 实显当前库藏与三合缺口，定向补齐灵石、玄铁、灵砂与虎将将魂',
        {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )
    )

    const colW = 398
    const colGap = 16
    const rowH = 94
    const rowGap = 10
    const startX = 24
    const startY = 86

    QUARTERMASTER_CATALOG.forEach((item, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const cx = startX + col * (colW + colGap)
      const cy = startY + row * (rowH + rowGap)

      const bought = saveMgr.getQuartermasterPurchased(item.id)
      const remaining = Math.max(0, item.weeklyLimit - bought)
      const affordable = gold >= item.goldCost
      const canBuy = remaining > 0 && affordable
      const pal = item.wuXing ? WUXING_PALETTE[item.wuXing] : null
      const accent = pal ? pal.color : item.category === 'soul' ? InkColor.cinnabar : 0x8f6b18

      // 实时库存策略洞察（买 1 颗刚好凑齐三合一时直接朱砂点亮！）
      let stockNote = ''
      let stockHighlight = false
      if (item.category === 'gem' && item.wuXing) {
        const lv = item.gemLevel || 2
        const ownedCnt = host.equipmentManager.getGemCountByWuXingAndLevel(item.wuXing, lv)
        if (ownedCnt % 3 === 2) {
          stockNote = `库藏 ${ownedCnt} 颗 · 购1可三合!`
          stockHighlight = true
        } else {
          stockNote = `库藏 Lv.${lv} ×${ownedCnt}`
        }
      } else if (item.ironAmount) {
        stockNote = `当前存铁 ${iron} · 可洗 ${Math.floor(iron / 10)} 次`
      } else if (item.dustAmount) {
        stockNote = `当前存砂 ${dust} · 可淬 ${Math.floor(dust / 20)} 次`
      } else if (item.category === 'soul') {
        stockNote = '加速点亮将星命盘 · 2★/4★开槽'
      }

      const cG = scene.add.graphics()
      const drawCard = (hovered: boolean) => {
        cG.clear()
        cG.fillStyle(
          remaining > 0 ? (hovered ? 0xfffdf8 : 0xfcf9f2) : 0xf1ece0,
          0.98
        )
        cG.fillRoundedRect(cx, cy, colW, rowH, 6)
        cG.lineStyle(
          hovered && canBuy ? 1.5 : 1.1,
          stockHighlight && remaining > 0 ? InkColor.cinnabar : remaining > 0 ? accent : InkColor.inkFaint,
          hovered && canBuy ? 0.92 : remaining > 0 ? 0.65 : 0.4
        )
        cG.strokeRoundedRect(cx, cy, colW, rowH, 6)
        cG.fillStyle(accent, remaining > 0 ? 0.92 : 0.45)
        cG.fillRoundedRect(cx, cy, 4, rowH, { tl: 6, bl: 6, tr: 0, br: 0 })
      }
      drawCard(false)
      dynamicGroup.add(cG)

      if (canBuy) {
        const hoverZone = scene.add
          .zone(cx + Math.round((colW - 104) / 2), cy + Math.round(rowH / 2), colW - 104, rowH)
          .setInteractive()
        hoverZone.on('pointerover', () => drawCard(true))
        hoverZone.on('pointerout', () => drawCard(false))
        dynamicGroup.add(hoverZone)
      }

      // 灵石类展示真实实景灵石图标标本盒，其余资材展示古典朱砂/泥金方印
      const gemIconKey = item.wuXing ? `gem_icon_${item.wuXing}_${item.gemLevel || 2}` : ''
      if (item.category === 'gem' && gemIconKey && scene.textures.exists(gemIconKey)) {
        const boxG = scene.add.graphics()
        boxG.fillStyle(0x221d18, 0.94)
        boxG.fillRoundedRect(cx + 12, cy + 16, 42, 42, 6)
        boxG.lineStyle(1.1, pal ? pal.border : accent, 0.85)
        boxG.strokeRoundedRect(cx + 12, cy + 16, 42, 42, 6)
        dynamicGroup.add(boxG)
        dynamicGroup.add(scene.add.image(cx + 33, cy + 37, gemIconKey).setScale(0.62))
      } else {
        const sealChar = pal ? pal.char : item.category === 'soul' ? '魂' : item.ironAmount ? '铁' : '砂'
        const sG = scene.add.graphics()
        sG.fillStyle(accent, 0.94)
        sG.fillRoundedRect(cx + 14, cy + 16, 38, 38, 5)
        sG.lineStyle(0.9, 0xf8f3e6, 0.58)
        sG.strokeRoundedRect(cx + 16.5, cy + 18.5, 33, 33, 3)
        dynamicGroup.add(sG)
        dynamicGroup.add(
          inkText(scene, cx + 33, cy + 35, sealChar, {
            size: 17,
            variant: 'calligraphy',
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      dynamicGroup.add(
        inkText(scene, cx + 62, cy + 19, item.name, {
          size: 13,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, cx + colW - 14, cy + 19, `本周余 ${remaining}/${item.weeklyLimit}`, {
          size: 12,
          color: remaining > 0 ? '#2c5929' : '#484236',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, cx + 62, cy + 34, item.desc, {
          size: 12,
          color: '#383228',
          wrapWidth: colW - 168,
          lineSpacing: 1,
          originX: 0,
          originY: 0
        })
      )

      // 底部实时库存决策胶囊
      if (stockNote) {
        const snTxt = inkText(scene, cx + 68, cy + rowH - 15, stockNote, {
          size: 12,
          color: stockHighlight ? InkText.cinnabar : '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const snW = Math.round(snTxt.width + 12)
        const snG = scene.add.graphics()
        snG.fillStyle(stockHighlight ? 0xf6ece8 : 0xf1ece0, 0.96)
        snG.fillRoundedRect(cx + 62, cy + rowH - 24, snW, 18, 3)
        if (stockHighlight) {
          snG.lineStyle(0.9, InkColor.cinnabar, 0.6)
          snG.strokeRoundedRect(cx + 62, cy + rowH - 24, snW, 18, 3)
        }
        dynamicGroup.add([snG, snTxt])
      }

      const btnText =
        remaining <= 0 ? '已售罄' : !affordable ? `缺${item.goldCost - gold}金` : `${item.goldCost} 金购`
      dynamicGroup.add(
        createInkButton(
          scene,
          cx + colW - 52,
          cy + rowH - 24,
          88,
          28,
          btnText,
          {
            fill: canBuy ? InkColor.cinnabar : 0xe5dfd0,
            hoverFill: canBuy ? 0xb53a32 : 0xdfd7c5,
            textColor: canBuy ? '#fbf7ee' : '#5a5244',
            fontSize: 12,
            stroke: canBuy ? InkColor.cinnabar : InkColor.inkFaint,
            disabled: remaining <= 0,
            onClick: () => {
              const res = ProgressionManager.purchaseQuartermasterItem(item.id, saveMgr)
              host.showMessage(res.message)
              if (res.success) {
                SoundFX.chime(0.36, 1.08)
                host.renderHeaderResources()
                renderContent()
                spawnPurchasePulse(cx + colW - 52, cy + rowH - 24, item.goldCost)
              } else {
                SoundFX.thud(0.22)
              }
            }
          }
        )
      )
    })

    dynamicGroup.add(
      inkText(scene, 24, dialogH - 24, '每把神兵铸造另需 800 金 · Esc 关闭', {
        size: 12,
        color: '#484236',
        bold: false,
        originX: 0,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      createInkButton(scene, Math.round(dialogW / 2), dialogH - 24, 128, 30, '关闭军需坊', {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 12,
        stroke: InkColor.inkFaint,
        onClick: closeAll
      })
    )
  }

  renderContent()
  showProgressionGuideIfUnseen(scene, 'guide_quartermaster')
}
