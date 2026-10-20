import Phaser from 'phaser'
import { EquipmentManager, EquipmentInstance } from '@/core/equipment/EquipmentManager'
import {
  getGemName,
  getAffixPercentile,
  GEM_STAT_LABELS,
  GEM_STAT_RANGES
} from '@/data/equipment/gems'
import { Gem, GemAffix, GemStatType, WuXing } from '@/types'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  INK_WUXING,
  inkText,
  createInkButton,
  createInkDialog
} from '@/ui/InkTheme'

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

export function formatCleanAffix(affix: GemAffix): string {
  const label = GEM_STAT_LABELS[affix.stat]
  const val = affix.isPercentage ? `+${(affix.value * 100).toFixed(1)}%` : `+${affix.value}`
  return `${label} ${val}`
}

export function getGemAveragePercentile(gem: Gem): number {
  if (!gem.affixes || gem.affixes.length === 0) return 0
  const total = gem.affixes.reduce((sum, af) => sum + getAffixPercentile(af), 0)
  return total / gem.affixes.length
}

/**
 * 神兵玄铁洗练结果对比弹窗
 */
export function showArtifactReforgeChoiceDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  equip: EquipmentInstance,
  statIndex: number,
  oldAffix: GemAffix,
  newAffix: GemAffix
): void {
  const dialogW = 420
  const dialogH = 240
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  panel.add(
    inkText(scene, dialogW / 2, 28, '神兵玄铁洗练结果', {
      size: 18,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5
    })
  )

  panel.add(
    inkText(scene, dialogW / 2, 84, `原属性：${formatCleanAffix(oldAffix)}`, {
      size: 15,
      color: InkText.ink,
      originX: 0.5
    })
  )

  panel.add(
    inkText(scene, dialogW / 2, 126, `新属性：${formatCleanAffix(newAffix)}`, {
      size: 16,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5
    })
  )

  const keepBtn = createInkButton(scene, dialogW / 2 - 76, dialogH - 36, 128, 32, '保留原属性', {
    fill: InkColor.paperPanel,
    hoverFill: InkColor.paper,
    textColor: InkText.ink,
    fontSize: 13,
    stroke: InkColor.inkFaint,
    onClick: () => {
      closeAll()
      host.updateDetailPanel(equip)
    }
  })

  const applyBtn = createInkButton(scene, dialogW / 2 + 76, dialogH - 36, 128, 32, '替换为新属性', {
    fill: InkColor.paperDeep,
    hoverFill: InkColor.paper,
    textColor: InkText.cinnabar,
    fontSize: 13,
    stroke: InkColor.cinnabar,
    onClick: () => {
      host.equipmentManager.applyReforgedArtifactStat(equip.instanceId, statIndex, newAffix)
      SoundFX.stamp(0.4)
      closeAll()
      host.updateDetailPanel(equip)
    }
  })

  panel.add([keepBtn, applyBtn])
}

/**
 * 灵石 Lv.1 ~ Lv.5 五大属性随机区间总表弹窗
 */
export function showGemStatRangesDialog(scene: Phaser.Scene, gem: Gem): void {
  const dialogW = 680
  const dialogH = 380
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  panel.add(
    inkText(scene, dialogW / 2, 26, '五行灵石 · Lv.1 ~ Lv.5 词条随机区间总表', {
      size: 18,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5
    })
  )
  panel.add(
    inkText(
      scene,
      dialogW / 2,
      52,
      '每颗灵石固定携带 2 条随机基础属性；三合一升阶时指定【主石】100% 锁定继承词条类型',
      {
        size: 12,
        color: InkText.wash,
        originX: 0.5
      }
    )
  )

  const statKeys: GemStatType[] = ['attack', 'attackSpeed', 'critRate', 'critDamage', 'attackRange']
  const colW = 104
  const startX = 132
  const tableY = 86

  for (let lv = 1; lv <= 5; lv++) {
    const isCur = lv === gem.level
    const hx = startX + (lv - 1) * colW + colW / 2
    panel.add(
      inkText(scene, hx, tableY, `Lv.${lv}${isCur ? ' (当前)' : ''}`, {
        size: 13,
        color: isCur ? InkText.cinnabar : InkText.strong,
        bold: true,
        originX: 0.5
      })
    )
  }

  statKeys.forEach((sk, rIdx) => {
    const ry = tableY + 30 + rIdx * 42
    const rowBg = scene.add.rectangle(
      dialogW / 2,
      ry + 14,
      dialogW - 48,
      36,
      rIdx % 2 === 0 ? InkColor.paperDeep : InkColor.paperPanel,
      0.85
    )
    panel.add(rowBg)

    panel.add(
      inkText(scene, 38, ry + 6, GEM_STAT_LABELS[sk], {
        size: 13,
        color: InkText.strong,
        bold: true
      })
    )

    for (let lv = 1; lv <= 5; lv++) {
      const rangeCfg = GEM_STAT_RANGES[sk][lv]
      const isCur = lv === gem.level
      const cx = startX + (lv - 1) * colW + colW / 2
      panel.add(
        inkText(
          scene,
          cx,
          ry + 7,
          `${(rangeCfg.min * 100).toFixed(1)}% ~ ${(rangeCfg.max * 100).toFixed(1)}%`,
          {
            size: 12,
            color: isCur ? InkText.cinnabar : InkText.ink,
            bold: isCur,
            originX: 0.5
          }
        )
      )
    }
  })

  panel.add(
    createInkButton(scene, dialogW / 2, dialogH - 28, 96, 30, '关闭', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 13,
      onClick: closeAll
    })
  )
}

/**
 * 灵砂淬炼结果对比弹窗
 */
export function showReforgeChoiceDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  gem: Gem,
  affixIndex: number,
  oldAffix: GemAffix,
  newAffix: GemAffix
): void {
  const dialogW = 420
  const dialogH = 240
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  panel.add(
    inkText(scene, dialogW / 2, 28, '灵砂淬炼结果', {
      size: 18,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5
    })
  )

  panel.add(
    inkText(scene, dialogW / 2, 84, `原词条：${formatCleanAffix(oldAffix)}`, {
      size: 15,
      color: InkText.ink,
      originX: 0.5
    })
  )

  panel.add(
    inkText(scene, dialogW / 2, 126, `新词条：${formatCleanAffix(newAffix)}`, {
      size: 16,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5
    })
  )

  const keepBtn = createInkButton(scene, dialogW / 2 - 76, dialogH - 36, 128, 32, '保留原词条', {
    fill: InkColor.paperPanel,
    hoverFill: InkColor.paper,
    textColor: InkText.ink,
    fontSize: 13,
    stroke: InkColor.inkFaint,
    onClick: () => {
      closeAll()
      host.selectGem(gem)
    }
  })

  const replaceBtn = createInkButton(
    scene,
    dialogW / 2 + 76,
    dialogH - 36,
    128,
    32,
    '替换新词条',
    {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.cinnabar,
      fontSize: 13,
      stroke: InkColor.cinnabar,
      onClick: () => {
        host.equipmentManager.applyReforgedGemAffix(gem.id, affixIndex, newAffix)
        SoundFX.stamp(0.45)
        closeAll()
        host.selectGem(gem)
      }
    }
  )

  panel.add([keepBtn, replaceBtn])
}

/**
 * 灵石三合一 · 主石词条继承与候选词条确认弹窗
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
      .map(id => allSame.find(g => g.id === id && g.id !== focusGem.id))
      .filter((g): g is Gem => Boolean(g))
  }
  if (fodderGems.length < 2) {
    const otherGems = allSame
      .filter(g => g.id !== focusGem.id)
      .sort((a, b) => {
        const sockA = Number(host.equipmentManager.isGemSocketedAnywhere(a.id))
        const sockB = Number(host.equipmentManager.isGemSocketedAnywhere(b.id))
        if (sockA !== sockB) return sockA - sockB
        return getGemAveragePercentile(a) - getGemAveragePercentile(b)
      })
    fodderGems = otherGems.slice(0, 2)
  }

  const toConsume = [focusGem, ...fodderGems.slice(0, 2)]
  const wxStyle = INK_WUXING[focusGem.wuXing]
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
    ;(g.affixes || []).forEach(af => {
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

  // 默认 100% 锁定继承主石（#1）的 2 条词条
  let selectedIndices: number[] = candidates.length >= 2 ? [0, 1] : [0]

  const dialogW = 600
  const dialogH = 410
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const renderContent = () => {
    dynamicGroup.removeAll(true)

    dynamicGroup.add(
      inkText(
        scene,
        dialogW / 2,
        26,
        `${wxStyle.label}系灵石三合一（Lv.${focusGem.level} → Lv.${nextLv}）`,
        {
          size: 18,
          color: InkText.cinnabar,
          bold: true,
          originX: 0.5,
          originY: 0.5
        }
      )
    )

    dynamicGroup.add(
      inkText(
        scene,
        dialogW / 2,
        52,
        `默认 100% 继承主石词条，亦可点击微调保留的 2 条词条（已选 ${selectedIndices.length}/2）`,
        {
          size: 12,
          color: InkText.wash,
          originX: 0.5,
          originY: 0.5
        }
      )
    )

    const colW = 264
    const rowH = 66
    const gapX = 16
    const gapY = 12
    const startX = (dialogW - (colW * 2 + gapX)) / 2
    const startY = 76

    candidates.slice(0, 6).forEach((cand, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const cx = startX + col * (colW + gapX)
      const cy = startY + row * (rowH + gapY)
      const isSelected = selectedIndices.includes(idx)

      const cardBg = scene.add.rectangle(
        cx + colW / 2,
        cy + rowH / 2,
        colW,
        rowH,
        isSelected ? wxStyle.fill : InkColor.paperDeep,
        0.95
      )
      cardBg.setStrokeStyle(
        isSelected ? 2 : 1,
        isSelected ? InkColor.cinnabar : InkColor.inkFaint
      )
      cardBg.setInteractive({ useHandCursor: true })
      cardBg.on('pointerdown', () => {
        SoundFX.bowSnap(0.2)
        if (isSelected) {
          if (selectedIndices.length > 1) {
            selectedIndices = selectedIndices.filter(i => i !== idx)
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

      const checkTag = isSelected
        ? cand.isMain
          ? '☑ 主石继承'
          : '☑ 已选保留'
        : '☐ 点击选择'
      const tagTxt = inkText(scene, cx + colW - 12, cy + 18, checkTag, {
        size: 12,
        color: isSelected ? InkText.cinnabar : InkText.wash,
        bold: isSelected,
        originX: 1,
        originY: 0.5
      })

      const statTitle = inkText(
        scene,
        cx + 14,
        cy + 18,
        `${GEM_STAT_LABELS[cand.stat]} +${(cand.affix.value * 100).toFixed(1)}%`,
        {
          size: 15,
          color: isSelected ? InkText.cinnabar : InkText.strong,
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )

      const roleLabel = cand.isMain ? '★主石' : `副石#${cand.gemIdx - 1}`
      const expInfo = inkText(
        scene,
        cx + 14,
        cy + 44,
        `${roleLabel}  ·  升至 Lv.${nextLv} 预计 +${(cand.expectedVal * 100).toFixed(1)}%`,
        {
          size: 12,
          color: isSelected ? wxStyle.text : InkText.wash,
          originX: 0,
          originY: 0.5
        }
      )

      dynamicGroup.add([cardBg, statTitle, tagTxt, expInfo])
    })

    const previewY = 324
    const previewStr =
      selectedIndices.length === 2
        ? `升阶后保留：${selectedIndices
            .map(
              i =>
                `${GEM_STAT_LABELS[candidates[i].stat]} (+${(candidates[i].expectedVal * 100).toFixed(1)}%)`
            )
            .join('  +  ')}`
        : '请选满 2 条想要保留的属性词条'

    dynamicGroup.add(
      inkText(scene, dialogW / 2, previewY, previewStr, {
        size: 14,
        color: selectedIndices.length === 2 ? InkText.strong : InkText.cinnabar,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const cancelBtn = createInkButton(scene, dialogW / 2 - 86, dialogH - 34, 120, 34, '取消', {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closeAll
    })

    const canConfirm = selectedIndices.length === 2
    const confirmBtn = createInkButton(
      scene,
      dialogW / 2 + 86,
      dialogH - 34,
      148,
      34,
      `确认合成 Lv.${nextLv}`,
      {
        fill: canConfirm ? InkColor.paperDeep : InkColor.paperPanel,
        hoverFill: InkColor.paper,
        textColor: canConfirm ? InkText.cinnabar : InkText.faint,
        fontSize: 13,
        stroke: canConfirm ? InkColor.cinnabar : InkColor.inkFaint,
        onClick: () => {
          if (!canConfirm) {
            host.showMessage('请选择 2 条想要保留的属性词条')
            return
          }
          const chosenAffixes = selectedIndices.map(i => ({
            stat: candidates[i].stat,
            percentile: candidates[i].percentile
          }))
          const newGem = host.equipmentManager.synthesizeGems(
            focusGem.wuXing,
            focusGem.level,
            focusGem.id,
            chosenAffixes,
            toConsume.map(g => g.id)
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

/**
 * 灵石三合一升阶工坊面板（支持选择主石 100% 锁定继承词条 + ⚡ 智能预填同品阶低分位闲置副石）
 */
export function showGemSynthesisPanel(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  initialFilterWx: WuXing | 'all' = 'all'
): void {
  const dialogW = 680
  const dialogH = 490
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  let filterWx: WuXing | 'all' = initialFilterWx
  let selectedGroupKey: string | null = null
  let selectedMainGemId: string | null = null
  let selectedFodderIds: string[] = []

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const formatGemBriefAffixes = (g: Gem): string =>
    (g.affixes || [])
      .map(
        a =>
          `${GEM_STAT_LABELS[a.stat].replace('攻击', '攻').replace('暴击', '暴')}+${(a.value * 100).toFixed(1)}%`
      )
      .join(' / ') || '无词条'

  const autoFillLowPercentileFodder = (mainGem: Gem, groupGems: Gem[]): string[] => {
    const candidates = groupGems.filter(g => g.id !== mainGem.id)
    // 优先挑选未镶嵌的闲置宝石，并按平均分位从低到高排序
    const unequipped = candidates
      .filter(g => !host.equipmentManager.isGemSocketedAnywhere(g.id))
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
    return fallback.slice(0, 2).map(g => g.id)
  }

  const renderModal = () => {
    dynamicGroup.removeAll(true)

    dynamicGroup.add(
      inkText(scene, dialogW / 2, 24, '灵石三合一升阶坊（主石 100% 继承词条 · 智能预填副石）', {
        size: 18,
        color: InkText.cinnabar,
        bold: true,
        originX: 0.5
      })
    )

    // 五行筛选按钮条
    const filterItems: { key: WuXing | 'all'; label: string }[] = [
      { key: 'all', label: '全部' },
      { key: 'metal', label: '金系' },
      { key: 'wood', label: '木系' },
      { key: 'water', label: '水系' },
      { key: 'fire', label: '火系' },
      { key: 'earth', label: '土系' }
    ]
    const pillW = 76
    const pillGap = 10
    const filterStartX = Math.round(
      (dialogW - (filterItems.length * pillW + (filterItems.length - 1) * pillGap)) / 2
    )
    filterItems.forEach((f, idx) => {
      const px = filterStartX + idx * (pillW + pillGap) + Math.round(pillW / 2)
      const active = filterWx === f.key
      const btn = createInkButton(scene, px, 56, pillW, 24, f.label, {
        fill: active ? InkColor.paperDeep : InkColor.paperPanel,
        hoverFill: InkColor.paperDeep,
        stroke: active ? InkColor.cinnabar : InkColor.inkFaint,
        textColor: active ? InkText.cinnabar : InkText.ink,
        fontSize: 12,
        onClick: () => {
          filterWx = f.key
          selectedGroupKey = null
          selectedMainGemId = null
          selectedFodderIds = []
          renderModal()
        }
      })
      dynamicGroup.add(btn)
    })

    const wuXings: WuXing[] =
      filterWx === 'all' ? ['metal', 'wood', 'water', 'fire', 'earth'] : [filterWx]
    const groups: { key: string; wuXing: WuXing; level: number; gems: Gem[] }[] = []

    wuXings.forEach(wx => {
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

    if (groups.length === 0) {
      dynamicGroup.add(
        inkText(scene, dialogW / 2, dialogH / 2, '当前筛选下暂无 Lv.1 ~ Lv.4 灵石', {
          size: 14,
          color: InkText.faint,
          originX: 0.5
        })
      )
    } else {
      const activeGrp = groups.find(g => g.key === selectedGroupKey) || groups[0]
      selectedGroupKey = activeGrp.key

      // 确保主石有效（默认选分位最高的1颗作为主石）
      const sortedByHigh = [...activeGrp.gems].sort(
        (a, b) => getGemAveragePercentile(b) - getGemAveragePercentile(a)
      )
      const mainGem =
        activeGrp.gems.find(g => g.id === selectedMainGemId) || sortedByHigh[0]
      selectedMainGemId = mainGem.id

      // 过滤无效副石
      selectedFodderIds = selectedFodderIds.filter(
        id => id !== mainGem.id && activeGrp.gems.some(g => g.id === id)
      )

      // 上半部分：候选同系同级分组列表（最多展示 3 组紧凑行）
      const startY = 80
      const rowH = 52
      const rowGap = 6
      groups.slice(0, 3).forEach((grp, idx) => {
        const ry = startY + idx * (rowH + rowGap)
        const wxStyle = INK_WUXING[grp.wuXing]
        const canSynth = grp.gems.length >= 3
        const isGroupSelected = grp.key === activeGrp.key

        const rowBg = scene.add.rectangle(
          dialogW / 2,
          ry + rowH / 2,
          dialogW - 40,
          rowH,
          isGroupSelected ? wxStyle.fill : InkColor.paperPanel,
          canSynth ? 0.94 : 0.65
        )
        rowBg.setStrokeStyle(
          isGroupSelected ? 2 : 1,
          isGroupSelected ? InkColor.cinnabar : canSynth ? wxStyle.border : InkColor.inkFaint
        )
        rowBg.setInteractive({ useHandCursor: true })
        rowBg.on('pointerdown', () => {
          SoundFX.bowSnap(0.2)
          selectedGroupKey = grp.key
          selectedMainGemId = null
          selectedFodderIds = []
          renderModal()
        })
        dynamicGroup.add(rowBg)

        const iconKey = `gem_icon_${grp.wuXing}_${grp.level}`
        if (scene.textures.exists(iconKey)) {
          dynamicGroup.add(scene.add.image(44, ry + rowH / 2, iconKey).setScale(0.65))
        }

        dynamicGroup.add(
          inkText(
            scene,
            72,
            ry + 17,
            `${wxStyle.label}系 · ${getGemName(grp.gems[0])}   Lv.${grp.level} → Lv.${grp.level + 1}   （拥有 ${grp.gems.length}/3 颗）`,
            {
              size: 13,
              color: isGroupSelected ? InkText.cinnabar : InkText.strong,
              bold: true,
              originX: 0,
              originY: 0.5
            }
          )
        )

        const allStatsPreview = grp.gems
          .slice(0, 3)
          .map((g, gIdx) => `#${gIdx + 1}[${formatGemBriefAffixes(g)}]`)
          .join('  ')

        dynamicGroup.add(
          inkText(scene, 72, ry + 37, `库藏词条：${allStatsPreview}`, {
            size: 12,
            color: InkText.wash,
            originX: 0,
            originY: 0.5
          })
        )

        dynamicGroup.add(
          inkText(
            scene,
            dialogW - 34,
            ry + rowH / 2,
            canSynth ? (isGroupSelected ? '▸ 当前操作组' : '点击选择') : `差 ${3 - grp.gems.length} 颗`,
            {
              size: 12,
              color: canSynth ? InkText.cinnabar : InkText.faint,
              bold: isGroupSelected,
              originX: 1,
              originY: 0.5
            }
          )
        )
      })

      // 下半部分：当前选中组的【主石锁定 + 智能预填副石工作台】
      const benchY = 258
      const benchH = 182
      const wxStyle = INK_WUXING[activeGrp.wuXing]
      const canSynth = activeGrp.gems.length >= 3

      const benchBg = scene.add.rectangle(
        dialogW / 2,
        benchY + benchH / 2,
        dialogW - 40,
        benchH,
        InkColor.paperDeep,
        0.92
      )
      benchBg.setStrokeStyle(1.5, wxStyle.border)
      dynamicGroup.add(benchBg)

      // 标题 + 主石切换按钮 + ⚡ 智能预填副石按钮
      dynamicGroup.add(
        inkText(
          scene,
          36,
          benchY + 20,
          `★ 主石（100% 锁定继承词条）：${getGemName(mainGem)} [${formatGemBriefAffixes(mainGem)}]`,
          {
            size: 13,
            color: InkText.cinnabar,
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )
      )

      if (activeGrp.gems.length > 1) {
        const switchMainBtn = createInkButton(
          scene,
          dialogW - 216,
          benchY + 20,
          88,
          26,
          '切换主石',
          {
            fill: InkColor.paperPanel,
            hoverFill: InkColor.paper,
            textColor: InkText.ink,
            fontSize: 12,
            stroke: InkColor.inkFaint,
            onClick: () => {
              const curIdx = activeGrp.gems.findIndex(g => g.id === mainGem.id)
              const nextGem = activeGrp.gems[(curIdx + 1) % activeGrp.gems.length]
              selectedMainGemId = nextGem.id
              selectedFodderIds = selectedFodderIds.filter(id => id !== nextGem.id)
              SoundFX.bowSnap(0.2)
              renderModal()
            }
          }
        )
        dynamicGroup.add(switchMainBtn)
      }

      const autoFillBtn = createInkButton(
        scene,
        dialogW - 96,
        benchY + 20,
        136,
        26,
        '⚡ 智能预填副石',
        {
          fill: InkColor.paper,
          hoverFill: InkColor.paperPanel,
          textColor: canSynth ? InkText.cinnabar : InkText.faint,
          fontSize: 12,
          stroke: canSynth ? InkColor.cinnabar : InkColor.inkFaint,
          onClick: () => {
            if (!canSynth) {
              host.showMessage(`同系同级灵石不足 3 颗（当前 ${activeGrp.gems.length}/3）`)
              return
            }
            selectedFodderIds = autoFillLowPercentileFodder(mainGem, activeGrp.gems)
            SoundFX.bowSnap(0.28)
            host.showMessage('已智能预填 2 颗最低分位闲置副石，主石词条已 100% 锁定！')
            renderModal()
          }
        }
      )
      dynamicGroup.add(autoFillBtn)

      // 三槽可视化（主石槽 + 副石槽 1 + 副石槽 2）
      const slotW = 196
      const slotH = 78
      const slotGap = 14
      const slotsStartX = Math.round((dialogW - (slotW * 3 + slotGap * 2)) / 2)
      const slotsY = benchY + 42

      const fodder1 = activeGrp.gems.find(g => g.id === selectedFodderIds[0]) || null
      const fodder2 = activeGrp.gems.find(g => g.id === selectedFodderIds[1]) || null
      const slotItems = [
        { role: '★ 主石槽 (锁定词条)', gem: mainGem, isMain: true },
        { role: '副石槽 1 (低分位优先)', gem: fodder1, isMain: false },
        { role: '副石槽 2 (低分位优先)', gem: fodder2, isMain: false }
      ]

      slotItems.forEach((slot, sIdx) => {
        const sx = slotsStartX + sIdx * (slotW + slotGap)
        const sBg = scene.add.rectangle(
          sx + slotW / 2,
          slotsY + slotH / 2,
          slotW,
          slotH,
          slot.gem ? wxStyle.fill : InkColor.paperPanel,
          0.92
        )
        sBg.setStrokeStyle(
          slot.isMain ? 2 : 1,
          slot.isMain ? InkColor.cinnabar : slot.gem ? wxStyle.border : InkColor.inkFaint
        )
        dynamicGroup.add(sBg)

        dynamicGroup.add(
          inkText(scene, sx + 10, slotsY + 16, slot.role, {
            size: 12,
            color: slot.isMain ? InkText.cinnabar : InkText.strong,
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )

        if (slot.gem) {
          const avgPct = Math.round(getGemAveragePercentile(slot.gem) * 100)
          const isSock = host.equipmentManager.isGemSocketedAnywhere(slot.gem.id)
          dynamicGroup.add(
            inkText(scene, sx + 10, slotsY + 40, formatGemBriefAffixes(slot.gem), {
              size: 12,
              color: InkText.ink,
              bold: true,
              originX: 0,
              originY: 0.5
            })
          )
          dynamicGroup.add(
            inkText(
              scene,
              sx + 10,
              slotsY + 60,
              `品质分位 ${avgPct}%  ·  ${isSock ? '已镶嵌' : '闲置'}`,
              {
                size: 12,
                color: isSock ? InkText.cinnabar : InkText.wash,
                originX: 0,
                originY: 0.5
              }
            )
          )
        } else {
          dynamicGroup.add(
            inkText(
              scene,
              sx + slotW / 2,
              slotsY + 48,
              canSynth ? '点击右上【⚡智能预填副石】' : '同级副石不足',
              {
                size: 12,
                color: InkText.faint,
                originX: 0.5,
                originY: 0.5
              }
            )
          )
        }
      })

      // 底部操作按钮：一键主石继承升阶 & 自选词条升阶
      const directSynthBtn = createInkButton(
        scene,
        dialogW / 2 - 90,
        benchY + benchH - 24,
        196,
        32,
        canSynth ? `主石继承升阶 Lv.${activeGrp.level + 1}` : `差 ${3 - activeGrp.gems.length} 颗同级灵石`,
        {
          fill: canSynth ? InkColor.paper : InkColor.paperPanel,
          hoverFill: InkColor.paperPanel,
          textColor: canSynth ? InkText.cinnabar : InkText.faint,
          fontSize: 13,
          stroke: canSynth ? InkColor.cinnabar : InkColor.inkFaint,
          onClick: () => {
            if (!canSynth) {
              host.showMessage(`需满 3 颗同系同级灵石方可升阶（当前 ${activeGrp.gems.length}/3）`)
              return
            }
            const fodders =
              selectedFodderIds.length === 2
                ? selectedFodderIds
                : autoFillLowPercentileFodder(mainGem, activeGrp.gems)
            const inherited = (mainGem.affixes || []).map(a => ({
              stat: a.stat,
              percentile: getAffixPercentile(a)
            }))
            const newGem = host.equipmentManager.synthesizeGems(
              activeGrp.wuXing,
              activeGrp.level,
              mainGem.id,
              inherited,
              [mainGem.id, ...fodders]
            )
            if (newGem) {
              SoundFX.stamp(0.45)
              closeAll()
              host.showMessage(`升阶成功：${getGemName(newGem)} Lv.${newGem.level}（已100%继承主石词条）`)
              host.setCurrentTab('gem')
              host.selectGem(newGem)
            }
          }
        }
      )

      const customSynthBtn = createInkButton(
        scene,
        dialogW / 2 + 114,
        benchY + benchH - 24,
        164,
        32,
        '跨石自选词条 →',
        {
          fill: canSynth ? InkColor.paperDeep : InkColor.paperPanel,
          hoverFill: InkColor.paper,
          textColor: canSynth ? InkText.ink : InkText.faint,
          fontSize: 12,
          stroke: canSynth ? InkColor.ink : InkColor.inkFaint,
          onClick: () => {
            if (!canSynth) {
              host.showMessage(`需满 3 颗同系同级灵石方可升阶`)
              return
            }
            const fodders =
              selectedFodderIds.length === 2
                ? selectedFodderIds
                : autoFillLowPercentileFodder(mainGem, activeGrp.gems)
            closeAll()
            showGemSynthesizeAffixSelectDialog(scene, host, mainGem, fodders)
          }
        }
      )

      dynamicGroup.add([directSynthBtn, customSynthBtn])
    }

    dynamicGroup.add(
      createInkButton(scene, dialogW / 2, dialogH - 22, 96, 28, '关闭', {
        fill: InkColor.paperDeep,
        hoverFill: InkColor.paper,
        textColor: InkText.ink,
        fontSize: 13,
        onClick: closeAll
      })
    )
  }

  renderModal()
}

/**
 * 蒲元铸剑坊弹窗（五大统帅宿命主材定向铸造五虎本命神兵）
 */
export function showPuyuanForgeDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost
): void {
  const dialogW = 580
  const dialogH = 430
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  panel.add(
    inkText(
      scene,
      dialogW / 2,
      28,
      `蒲元铸剑坊（当前百炼玄铁：${host.equipmentManager.getRefinedIron()}）`,
      {
        size: 18,
        color: InkText.cinnabar,
        bold: true,
        originX: 0.5
      }
    )
  )

  const recipes = EquipmentManager.DIVINE_FORGE_RECIPES
  const startY = 66
  const rowH = 56

  recipes.forEach((r, idx) => {
    const ry = startY + idx * (rowH + 6)
    const isOwned = host.equipmentManager.hasOwnedEquipmentId(r.artifactId)
    const matCount = host.equipmentManager.getDivineMaterialCount(r.materialId)
    const wxStyle = INK_WUXING[r.wuXing]

    const rowBg = scene.add.rectangle(
      dialogW / 2,
      ry + rowH / 2,
      dialogW - 40,
      rowH,
      isOwned ? InkColor.paperDeep : wxStyle.fill,
      0.9
    )
    rowBg.setStrokeStyle(1, isOwned ? InkColor.cinnabar : wxStyle.border)
    panel.add(rowBg)

    panel.add(
      inkText(scene, 36, ry + 16, `${r.artifactName}  ·  ${r.heroName}专属`, {
        size: 14,
        color: InkText.strong,
        bold: true
      })
    )

    panel.add(
      inkText(
        scene,
        36,
        ry + 38,
        `主材：${r.materialName} (${matCount}/1)  ·  玄铁 ${r.ironCost}  ·  ${r.bossName}`,
        {
          size: 12,
          color: InkText.wash
        }
      )
    )

    const actBtn = createInkButton(
      scene,
      dialogW - 76,
      ry + rowH / 2,
      88,
      28,
      isOwned ? '已铸成' : '铸造',
      {
        fill: isOwned ? InkColor.paperPanel : InkColor.paper,
        hoverFill: InkColor.paperDeep,
        textColor: InkText.cinnabar,
        fontSize: 12,
        stroke: InkColor.cinnabar,
        onClick: () => {
          if (isOwned) {
            const inst = host.equipmentManager
              .getOwnedEquipment()
              .find(e => e.equipmentId === r.artifactId)
            if (inst) {
              closeAll()
              host.setCurrentTab('artifact')
              host.selectEquipment(inst)
            }
          } else {
            const res = host.equipmentManager.forgeExclusiveArtifact(r.materialId)
            host.showMessage(res.message)
            if (res.success && res.instance) {
              SoundFX.stamp(0.45)
              closeAll()
              host.setCurrentTab('artifact')
              host.selectEquipment(res.instance)
            }
          }
        }
      }
    )
    panel.add(actBtn)
  })

  panel.add(
    createInkButton(scene, dialogW / 2, dialogH - 24, 88, 28, '关闭', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 12,
      onClick: closeAll
    })
  )
}
