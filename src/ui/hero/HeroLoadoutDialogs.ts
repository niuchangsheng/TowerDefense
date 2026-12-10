import Phaser from 'phaser'
import {
  Hero,
  RarityNames,
  Rarity,
  WuXing,
  Gem
} from '@/types'
import { EquipmentInstance, EquipmentManager } from '@/core/equipment/EquipmentManager'
import { DamageCalculator } from '@/core/battle/DamageCalculator'
import { getLevelStatBonus } from '@/data/heroes/levelConfig'
import { getGemName } from '@/data/equipment/gems'
import { artifacts, getWeapon } from '@/data/equipment'
import { WUXING_PALETTE } from '@/data/mechanics'
import {
  InkColor,
  InkText,
  InkRadius,
  InkDepth,
  INK_RARITY,
  createPanel,
  inkText,
  createInkButton,
  createInkDialog
} from '@/ui/InkTheme'
import { HeroDialogContext, showStarDestinyDetailDialog } from './HeroCultivationDialogs'

const SHORT_GEM_STAT_LABELS: Record<string, string> = {
  attack: '攻',
  attackSpeed: '速',
  attackRange: '距',
  critRate: '暴率',
  critDamage: '暴伤'
}

export function calcHeroExpectedDps(stats: {
  attack: number
  attackSpeed: number
  critRate: number
  critDamage: number
}): number {
  return Math.round(stats.attack * stats.attackSpeed * (1 + stats.critRate * stats.critDamage))
}

/**
 * 纯函数预演：在不改动背包状态的前提下，按战斗引擎唯一口径（含 <= +50% 局外上限）推演换装后的实战面板
 */
export function simulateHeroStatsWithEquipment(
  equipmentManager: EquipmentManager,
  hero: Hero,
  weaponInst: EquipmentInstance | null,
  artifactInst: EquipmentInstance | null
): {
  attack: number
  attackSpeed: number
  attackRange: number
  critRate: number
  critDamage: number
  expectedDps: number
} {
  let attackFlat = 0
  let attackPercent = 0
  let attackRangeFlat = 0
  let attackSpeedPercent = 0
  let critRateBonus = 0
  let critDamageBonus = 0

  if (weaponInst) {
    const weaponDetail = getWeapon(weaponInst.equipmentId)
    if (weaponDetail?.bonuses) {
      if (weaponDetail.bonuses.attack) attackFlat += weaponDetail.bonuses.attack
      if (weaponDetail.bonuses.attackSpeed) attackSpeedPercent += weaponDetail.bonuses.attackSpeed
      if (weaponDetail.bonuses.attackRange) attackRangeFlat += weaponDetail.bonuses.attackRange
    }
  }

  if (artifactInst) {
    const affixes = equipmentManager.ensureArtifactStatAffixes(artifactInst)
    for (const affix of affixes) {
      switch (affix.stat) {
        case 'attack':
          attackPercent += affix.value
          break
        case 'attackSpeed':
          attackSpeedPercent += affix.value
          break
        case 'attackRange':
          attackRangeFlat += affix.isPercentage ? Math.round(160 * affix.value) : affix.value
          break
        case 'critRate':
          critRateBonus += affix.value
          break
        case 'critDamage':
          critDamageBonus += affix.value
          break
      }
    }

    const { sameGem, generatingGem } = equipmentManager.getArtifactSocketedGems(artifactInst.instanceId)
    const activeGems: Gem[] = []
    if (sameGem && hero.star >= 2) activeGems.push(sameGem)
    if (generatingGem && hero.star >= 4 && generatingGem.id !== sameGem?.id) {
      activeGems.push(generatingGem)
    }
    for (const gem of activeGems) {
      for (const affix of gem.affixes || []) {
        switch (affix.stat) {
          case 'attack':
            attackPercent += affix.value
            break
          case 'attackSpeed':
            attackSpeedPercent += affix.value
            break
          case 'attackRange':
            attackRangeFlat += affix.isPercentage ? Math.round(160 * affix.value) : affix.value
            break
          case 'critRate':
            critRateBonus += affix.value
            break
          case 'critDamage':
            critDamageBonus += affix.value
            break
        }
      }
    }
  }

  const levelBonus = getLevelStatBonus(hero.level)
  const weaponFlatRatio = hero.baseStats.attack > 0 ? attackFlat / hero.baseStats.attack : 0
  const totalOutAtkBonus = DamageCalculator.clampOutOfBattleBonus(
    levelBonus + attackPercent + weaponFlatRatio
  )
  const attack = Math.floor(hero.baseStats.attack * (1 + totalOutAtkBonus))
  const totalOutSpdBonus = DamageCalculator.clampOutOfBattleBonus(attackSpeedPercent)
  const attackSpeed = Number((hero.baseStats.attackSpeed * (1 + totalOutSpdBonus)).toFixed(2))
  const attackRange = Math.round(hero.baseStats.attackRange + Math.min(48, attackRangeFlat))
  const critRate = Math.min(1.0, (hero.baseStats.critRate ?? 0.15) + critRateBonus)
  const critDamage = (hero.baseStats.critDamage ?? 0.5) + critDamageBonus
  const expectedDps = calcHeroExpectedDps({ attack, attackSpeed, critRate, critDamage })

  return { attack, attackSpeed, attackRange, critRate, critDamage, expectedDps }
}

/**
 * 统一格式化制式兵械（detail.bonuses）与神兵（statAffixes / detail.bonus）的精简词条文本
 */
export function formatEquipmentCompactStats(
  equipmentManager: EquipmentManager,
  equip: EquipmentInstance,
  maxItems: number = 2
): string {
  const detail = equipmentManager.getEquipmentDetail(equip.instanceId) as any
  const parts: string[] = []

  if (equip.type === 'weapon' && detail?.bonuses) {
    if (detail.bonuses.attack) parts.push(`攻+${detail.bonuses.attack}`)
    if (detail.bonuses.attackSpeed) {
      parts.push(`速+${Math.round(detail.bonuses.attackSpeed * 100)}%`)
    }
    if (detail.bonuses.attackRange) parts.push(`距+${detail.bonuses.attackRange}`)
  } else if (equip.type === 'artifact') {
    const affixes = equipmentManager.ensureArtifactStatAffixes(equip)
    for (const af of affixes.slice(0, maxItems)) {
      const lbl = SHORT_GEM_STAT_LABELS[af.stat] || af.stat
      const val = af.isPercentage ? `+${Math.round(af.value * 100)}%` : `+${af.value}`
      parts.push(`${lbl}${val}`)
    }
  } else if (detail?.bonus) {
    if (detail.bonus.attackPercent) parts.push(`攻+${Math.round(detail.bonus.attackPercent * 100)}%`)
    if (detail.bonus.attackSpeedPercent) {
      parts.push(`速+${Math.round(detail.bonus.attackSpeedPercent * 100)}%`)
    }
    if (detail.bonus.critRateBonus) parts.push(`暴+${Math.round(detail.bonus.critRateBonus * 100)}%`)
    if (detail.bonus.critDamageBonus) {
      parts.push(`暴伤+${Math.round(detail.bonus.critDamageBonus * 100)}%`)
    }
  }

  return parts.slice(0, maxItems).join(' · ')
}

/**
 * 渲染装备槽位卡片（兵械 | 神兵，宋明宣纸圆角卡片 + 对称按钮）
 */
export function renderLoadoutEquipCard(
  ctx: HeroDialogContext,
  panel: Phaser.GameObjects.Container,
  hero: Hero,
  equipment: EquipmentInstance | null,
  type: 'weapon' | 'artifact',
  slotName: string,
  x: number,
  y: number,
  w: number,
  h: number,
  onUnequip: (instanceId: string, heroId: string) => void
): void {
  const { scene, equipmentManager } = ctx
  const isExclusive = Boolean(
    equipment &&
      type === 'artifact' &&
      equipmentManager.isExclusiveForHero(equipment.instanceId, hero.id, hero.name)
  )
  const borderCol = equipment
    ? isExclusive
      ? InkColor.cinnabar
      : INK_RARITY[equipment.rarity as Rarity].border
    : InkColor.inkFaint

  const bg = scene.add.graphics()
  bg.fillStyle(equipment ? 0xfcf9f2 : 0xf4efe4, 0.98)
  bg.fillRoundedRect(x, y, w, h, 6)
  bg.lineStyle(equipment ? 1.3 : 1, borderCol, equipment ? 0.85 : 0.42)
  bg.strokeRoundedRect(x, y, w, h, 6)
  bg.fillStyle(borderCol, equipment ? 0.94 : 0.38)
  bg.fillRoundedRect(x, y, w, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
  panel.add(bg)

  panel.add(
    inkText(scene, x + 10, y + 16, slotName, {
      size: 12,
      color: '#484236',
      bold: true
    })
  )

  const isSpacious = h >= 115 && w >= 210

  if (equipment) {
    const detail = equipmentManager.getEquipmentDetail(equipment.instanceId) as any
    const badge =
      type === 'artifact'
        ? isExclusive
          ? '本命专属'
          : '通用神兵'
        : RarityNames[equipment.rarity as Rarity]

    panel.add(
      inkText(scene, x + w - 10, y + 16, badge, {
        size: 12,
        color: isExclusive ? InkText.cinnabar : '#78520e',
        bold: true,
        originX: 1
      })
    )

    let textLeft = x + 10
    if (isSpacious) {
      const iconS = 44
      const iconX = x + 10
      const iconY = y + 32
      const iconG = scene.add.graphics()
      iconG.fillStyle(0x26211b, 0.9)
      iconG.fillRoundedRect(iconX, iconY, iconS, iconS, 5)
      iconG.lineStyle(1.1, borderCol, 0.78)
      iconG.strokeRoundedRect(iconX, iconY, iconS, iconS, 5)
      panel.add(iconG)

      if (detail?.image && scene.textures.exists(detail.image)) {
        panel.add(
          scene.add
            .image(iconX + iconS / 2, iconY + iconS / 2, detail.image)
            .setDisplaySize(iconS - 4, iconS - 4)
        )
      } else {
        panel.add(
          inkText(scene, iconX + iconS / 2, iconY + iconS / 2, detail?.name?.[0] || '兵', {
            size: 18,
            variant: 'calligraphy',
            color: '#fbf7ee',
            bold: true,
            originX: 0.5
          })
        )
      }
      textLeft = iconX + iconS + 10
    }

    panel.add(
      inkText(
        scene,
        textLeft,
        isSpacious ? y + 43 : type === 'artifact' ? y + 44 : y + 37,
        detail?.name || '已佩装备',
        {
          size: 14,
          color: isExclusive ? InkText.cinnabar : '#1f1b16',
          bold: true
        }
      )
    )

    if (type === 'weapon') {
      const parts: string[] = []
      if (detail?.bonus) {
        if (detail.bonus.attackPercent)
          parts.push(`攻击+${Math.round(detail.bonus.attackPercent * 100)}%`)
        if (detail.bonus.attackSpeedPercent)
          parts.push(`攻速+${Math.round(detail.bonus.attackSpeedPercent * 100)}%`)
        if (detail.bonus.attackRangePercent)
          parts.push(`射程+${Math.round(detail.bonus.attackRangePercent * 100)}%`)
        if (detail.bonus.critRateBonus)
          parts.push(`暴率+${Math.round(detail.bonus.critRateBonus * 100)}%`)
        if (detail.bonus.critDamageBonus)
          parts.push(`暴伤+${Math.round(detail.bonus.critDamageBonus * 100)}%`)
      } else if (detail?.bonuses) {
        if (detail.bonuses.attack) parts.push(`攻击+${detail.bonuses.attack}`)
        if (detail.bonuses.attackSpeed) parts.push(`攻速+${detail.bonuses.attackSpeed.toFixed(1)}`)
        if (detail.bonuses.attackRange) parts.push(`射程+${detail.bonuses.attackRange}`)
      }

      panel.add(
        inkText(
          scene,
          textLeft,
          isSpacious ? y + 64 : y + 57,
          parts.slice(0, 2).join(' · ') || '制式过渡兵械',
          {
            size: 12,
            color: '#383228',
            bold: true
          }
        )
      )
    } else if (isExclusive) {
      const skillShort = detail?.exclusiveResonance?.hiddenSkillName || '本命器灵已觉醒'
      panel.add(
        inkText(scene, textLeft, isSpacious ? y + 64 : y + 61, skillShort, {
          size: 12,
          color: '#383228',
          bold: true
        })
      )
    } else {
      panel.add(
        inkText(scene, textLeft, isSpacious ? y + 64 : y + 61, '五行神兵基础增益', {
          size: 12,
          color: '#383228',
          bold: true
        })
      )
    }

    const btnY = y + h - 18
    const btnH = isSpacious ? 24 : 21
    const btnW = Math.floor((w - 24) / 2)
    const leftBtnCx = Math.round(x + 9 + btnW / 2)
    const rightBtnCx = Math.round(x + w - 9 - btnW / 2)

    const changeBtn = createInkButton(scene, leftBtnCx, btnY, btnW, btnH, '更换', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => showEquipmentSelection(ctx, type, hero.id)
    })
    const unequipBtn = createInkButton(scene, rightBtnCx, btnY, btnW, btnH, '卸下', {
      fill: 0xfcf9f2,
      hoverFill: 0xf1ece0,
      textColor: InkText.cinnabar,
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => onUnequip(equipment.instanceId, hero.id)
    })
    panel.add([changeBtn, unequipBtn])
  } else {
    const idleCount = equipmentManager
      .getUnequippedEquipment()
      .filter((e) => e.type === type).length

    panel.add(
      inkText(scene, Math.round(x + w / 2), isSpacious ? y + 54 : y + 44, '暂未佩带', {
        size: 13,
        color: '#484236',
        bold: true,
        originX: 0.5
      })
    )

    const equipBtn = createInkButton(
      scene,
      Math.round(x + w / 2),
      y + h - 19,
      w - 22,
      isSpacious ? 25 : 22,
      idleCount > 0
        ? `＋ 佩带 (${idleCount}件可用)`
        : type === 'artifact'
          ? '＋ 佩带 / 铸造'
          : '＋ 佩带兵械',
      {
        fill: idleCount > 0 ? InkColor.cinnabar : 0xefe9db,
        hoverFill: idleCount > 0 ? 0xb2362e : 0xfcf9f2,
        textColor: idleCount > 0 ? '#fbf7ee' : '#1f1b16',
        fontSize: 12,
        stroke: idleCount > 0 ? InkColor.cinnabar : InkColor.inkFaint,
        onClick: () => showEquipmentSelection(ctx, type, hero.id)
      }
    )
    panel.add(equipBtn)
  }
}

/**
 * 渲染宝石槽位卡片（2★同源宝石 | 4★相生宝石，紧凑词条防溢出 + 宋明矿物色）
 */
export function renderLoadoutGemCard(
  ctx: HeroDialogContext,
  panel: Phaser.GameObjects.Container,
  hero: Hero,
  artifact: EquipmentInstance | null,
  slotType: 'same' | 'generating',
  requiredStar: number,
  slotWuXing: WuXing,
  socketedGem: Gem | null,
  slotName: string,
  x: number,
  y: number,
  w: number,
  h: number,
  onOpenStarDialog: () => void
): void {
  const { scene, equipmentManager } = ctx
  const pal = WUXING_PALETTE[slotWuXing]
  const isStarUnlocked = hero.star >= requiredStar

  const isSpacious = h >= 115 && w >= 210

  const bg = scene.add.graphics()
  bg.fillStyle(socketedGem ? 0xfcf9f2 : 0xf4efe4, 0.98)
  bg.fillRoundedRect(x, y, w, h, 6)
  bg.lineStyle(socketedGem ? 1.3 : 1, socketedGem ? pal.border : InkColor.inkFaint, socketedGem ? 0.88 : 0.42)
  bg.strokeRoundedRect(x, y, w, h, 6)
  bg.fillStyle(pal.color, socketedGem ? 0.94 : 0.48)
  bg.fillRoundedRect(x, y, w, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
  panel.add(bg)

  panel.add(
    inkText(scene, x + 10, y + 16, slotName, {
      size: 12,
      color: pal.hex,
      bold: true
    })
  )

  panel.add(
    inkText(scene, x + w - 10, y + 16, isStarUnlocked ? `${requiredStar}★已开` : `${requiredStar}★未启`, {
      size: 12,
      color: isStarUnlocked ? '#2c5929' : '#78520e',
      bold: true,
      originX: 1
    })
  )

  if (!isStarUnlocked) {
    panel.add(
      inkText(scene, Math.round(x + w / 2), isSpacious ? y + 54 : y + 44, `需升至 ${requiredStar}★ 开启槽位`, {
        size: 13,
        color: '#383228',
        bold: true,
        originX: 0.5
      })
    )
    const unlockBtn = createInkButton(
      scene,
      Math.round(x + w / 2),
      y + h - 19,
      w - 22,
      isSpacious ? 25 : 22,
      '查看将星升星条件 ▸',
      {
        fill: 0xefe9db,
        hoverFill: 0xfcf9f2,
        textColor: '#78520e',
        fontSize: 12,
        stroke: 0x9c7b38,
        onClick: onOpenStarDialog
      }
    )
    panel.add(unlockBtn)
    return
  }

  if (!artifact) {
    panel.add(
      inkText(scene, Math.round(x + w / 2), isSpacious ? y + 54 : y + 44, '需先佩带本命神兵', {
        size: 13,
        color: '#383228',
        bold: true,
        originX: 0.5
      })
    )
    const equipArtBtn = createInkButton(
      scene,
      Math.round(x + w / 2),
      y + h - 19,
      w - 22,
      isSpacious ? 25 : 22,
      '去佩带本命神兵 ▸',
      {
        fill: 0xefe9db,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 12,
        stroke: InkColor.inkFaint,
        onClick: () => showEquipmentSelection(ctx, 'artifact', hero.id)
      }
    )
    panel.add(equipArtBtn)
    return
  }

  if (socketedGem) {
    const iconKey = `gem_icon_${socketedGem.wuXing}_${socketedGem.level}`
    if (scene.textures.exists(iconKey)) {
      panel.add(
        scene.add
          .image(isSpacious ? x + 28 : x + 22, isSpacious ? y + 52 : y + 39, iconKey)
          .setScale(isSpacious ? 0.62 : 0.48)
      )
    }

    const txtLeft = isSpacious ? x + 52 : x + 38
    panel.add(
      inkText(
        scene,
        txtLeft,
        isSpacious ? y + 40 : y + 39,
        `Lv.${socketedGem.level} ${getGemName(socketedGem)}`,
        {
          size: isSpacious ? 14 : 13,
          color: socketedGem.level === 5 ? InkText.cinnabar : '#1f1b16',
          bold: true
        }
      )
    )

    if (isSpacious) {
      const lines = (socketedGem.affixes || []).slice(0, 2).map((af) => ctx.formatGemAffixText(af))
      panel.add(
        inkText(scene, txtLeft, y + 60, lines[0] || '已激活灵石共鸣', {
          size: 12,
          color: '#383228',
          bold: true
        })
      )
      if (lines[1]) {
        panel.add(
          inkText(scene, txtLeft, y + 77, lines[1], {
            size: 12,
            color: '#383228',
            bold: true
          })
        )
      }
    } else {
      const compactAffixes = (socketedGem.affixes || [])
        .slice(0, 2)
        .map((af) => {
          const shortLabel = SHORT_GEM_STAT_LABELS[af.stat] || af.stat
          const valStr = af.isPercentage ? `+${(af.value * 100).toFixed(1)}%` : `+${af.value}`
          return `${shortLabel}${valStr}`
        })
        .join(' · ')

      panel.add(
        inkText(scene, x + 10, y + 60, compactAffixes || '已激活灵石共鸣', {
          size: 12,
          color: '#383228',
          bold: true
        })
      )
    }

    const btnY = y + h - 18
    const btnH = isSpacious ? 24 : 21
    const btnW = Math.floor((w - 24) / 2)
    const leftBtnCx = Math.round(x + 9 + btnW / 2)
    const rightBtnCx = Math.round(x + w - 9 - btnW / 2)

    const changeBtn = createInkButton(scene, leftBtnCx, btnY, btnW, btnH, '换石', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 12,
      stroke: pal.border,
      onClick: () => showHeroGemSocketDialog(ctx, hero, artifact, slotType, slotWuXing)
    })
    const removeBtn = createInkButton(scene, rightBtnCx, btnY, btnW, btnH, '卸下', {
      fill: 0xfcf9f2,
      hoverFill: 0xf1ece0,
      textColor: InkText.cinnabar,
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => {
        equipmentManager.unsocketGemSlotFromArtifact(artifact.instanceId, slotType)
        ctx.autoSave()
        ctx.onHeroUpdated(hero.id)
        ctx.showMessage('已卸下灵石')
      }
    })
    panel.add([changeBtn, removeBtn])
  } else {
    const starGate = EquipmentManager.canSocketSlotByStar(slotType, hero.star)
    const availCount = equipmentManager
      .getOwnedGems()
      .filter((g) => g.wuXing === slotWuXing).length

    panel.add(
      inkText(
        scene,
        Math.round(x + w / 2),
        isSpacious ? y + 54 : y + 44,
        starGate.allowed ? '暂未镶嵌灵石' : `需升至 ${starGate.requiredStar}★ 开启`,
        {
          size: 13,
          color: '#484236',
          bold: true,
          originX: 0.5
        }
      )
    )

    const socketBtn = createInkButton(
      scene,
      Math.round(x + w / 2),
      y + h - 19,
      w - 22,
      isSpacious ? 25 : 22,
      !starGate.allowed
        ? `封 · ${starGate.requiredStar}★开窍`
        : availCount > 0
          ? `＋ 镶嵌 (${availCount}颗可用)`
          : '＋ 镶嵌 / 获取',
      {
        fill: !starGate.allowed ? 0xe5dfd0 : availCount > 0 ? InkColor.cinnabar : 0xefe9db,
        hoverFill: !starGate.allowed ? 0xe5dfd0 : availCount > 0 ? 0xb2362e : 0xfcf9f2,
        textColor: !starGate.allowed ? '#484236' : availCount > 0 ? '#fbf7ee' : '#1f1b16',
        fontSize: 12,
        stroke: !starGate.allowed
          ? InkColor.inkFaint
          : availCount > 0
            ? InkColor.cinnabar
            : InkColor.inkFaint,
        onClick: () => {
          if (!starGate.allowed) {
            ctx.showMessage(starGate.reason || `需晋升至 ${starGate.requiredStar}★ 打通此槽`)
            return
          }
          showHeroGemSocketDialog(ctx, hero, artifact, slotType, slotWuXing)
        }
      }
    )
    panel.add(socketBtn)
  }
}

/**
 * 灵石镶嵌弹窗（V3 极简版：零 Emoji、明宣圆角行、一键跃迁炼石坊）
 */
export function showHeroGemSocketDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  artifact: EquipmentInstance,
  slotType: 'same' | 'generating',
  slotWuXing: WuXing
): void {
  const { scene, equipmentManager } = ctx
  const pal = WUXING_PALETTE[slotWuXing]
  const matchingGems = equipmentManager
    .getOwnedGems()
    .filter((g) => g.wuXing === slotWuXing)
    .sort((a, b) => b.level - a.level)

  if (matchingGems.length === 0) {
    showAcquisitionGuideDialog(ctx, 'gem', hero, slotWuXing)
    return
  }

  const pageSize = 5
  const totalPages = Math.max(1, Math.ceil(matchingGems.length / pageSize))
  let curPage = 0
  const pagerH = totalPages > 1 ? 30 : 0
  const dialogW = 520
  const dialogH = 388 + pagerH
  let closeAll = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: pal.border,
    strokeWidth: 2,
    closeOnBackdrop: true,
    onClose: () => closeAll()
  })

  let closed = false
  closeAll = () => {
    if (closed) return
    closed = true
    overlay.destroy()
    panel.destroy()
  }

  const slotLabel = slotType === 'same' ? '2★ 同源灵石槽' : '4★ 相生灵石槽'
  const headG = scene.add.graphics()
  headG.fillStyle(pal.color, 0.96)
  headG.fillRoundedRect(20, 15, 24, 24, 4)
  headG.lineStyle(1, InkColor.inkFaint, 0.25)
  headG.lineBetween(20, 46, dialogW - 20, 46)
  panel.add(headG)

  panel.add(
    inkText(scene, 32, 27, pal.char, {
      size: 13,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  panel.add(
    inkText(scene, 52, 27, `选择${pal.char}系灵石 · ${slotLabel} (${matchingGems.length})`, {
      size: 16,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  panel.add(
    createInkButton(scene, dialogW - 32, 27, 26, 24, '✕', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closeAll
    })
  )

  const listGroup = scene.add.container(0, 0)
  panel.add(listGroup)

  const renderPage = () => {
    listGroup.removeAll(true)
    const startY = 58
    const itemH = 50
    const gap = 6
    const slice = matchingGems.slice(curPage * pageSize, (curPage + 1) * pageSize)
    slice.forEach((g, idx) => {
      const ry = startY + idx * (itemH + gap)
      const loc = equipmentManager.getGemSocketLocation(g.id)
      const rowG = scene.add.graphics()
      rowG.fillStyle(0xfcf9f2, 0.98)
      rowG.fillRoundedRect(20, ry, dialogW - 40, itemH, 5)
      rowG.lineStyle(1.1, pal.border, 0.55)
      rowG.strokeRoundedRect(20, ry, dialogW - 40, itemH, 5)
      rowG.fillStyle(pal.color, 0.92)
      rowG.fillRoundedRect(20, ry, 4, itemH, { tl: 5, bl: 5, tr: 0, br: 0 })
      listGroup.add(rowG)

      const iconKey = `gem_icon_${g.wuXing}_${g.level}`
      if (scene.textures.exists(iconKey)) {
        listGroup.add(scene.add.image(44, ry + Math.round(itemH / 2), iconKey).setScale(0.62))
      }

      const affStr = g.affixes?.map((a) => ctx.formatGemAffixText(a)).join(' · ') || ''
      const locTag = loc ? ` · 已嵌于《${loc.artifactName.slice(0, 2)}》` : ''
      listGroup.add(
        inkText(scene, 68, ry + 16, `Lv.${g.level} ${getGemName(g)}${locTag}`, {
          size: 13,
          color: g.level === 5 ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      listGroup.add(
        inkText(scene, 68, ry + 35, affStr, {
          size: 12,
          color: '#383228',
          originX: 0,
          originY: 0.5
        })
      )

      const btn = createInkButton(scene, dialogW - 64, ry + Math.round(itemH / 2), 68, 28, '镶嵌', {
        fill: InkColor.cinnabar,
        hoverFill: 0xb2362e,
        textColor: '#fbf7ee',
        fontSize: 12,
        stroke: InkColor.cinnabar,
        onClick: () => {
          const ok = equipmentManager.socketGemToArtifact(
            artifact.instanceId,
            g.id,
            slotType,
            hero.star
          )
          if (!ok) {
            const gate = EquipmentManager.canSocketSlotByStar(slotType, hero.star)
            ctx.showMessage(gate.reason || '灵石镶嵌失败')
            return
          }
          ctx.autoSave()
          closeAll()
          ctx.onHeroUpdated(hero.id)
          ctx.showMessage(`已镶嵌【${getGemName(g)} Lv.${g.level}】`)
        }
      })
      listGroup.add(btn)
    })

    if (totalPages > 1) {
      const py = dialogH - 64
      listGroup.add(
        createInkButton(scene, Math.round(dialogW / 2 - 88), py, 68, 24, '◀ 上页', {
          fill: 0xf1ece0,
          hoverFill: 0xfcf9f2,
          textColor: '#1f1b16',
          fontSize: 12,
          stroke: InkColor.inkFaint,
          disabled: curPage <= 0,
          onClick: () => {
            curPage = Math.max(0, curPage - 1)
            renderPage()
          }
        })
      )
      listGroup.add(
        inkText(scene, Math.round(dialogW / 2), py, `第 ${curPage + 1} / ${totalPages} 页`, {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      listGroup.add(
        createInkButton(scene, Math.round(dialogW / 2 + 88), py, 68, 24, '下页 ▶', {
          fill: 0xf1ece0,
          hoverFill: 0xfcf9f2,
          textColor: '#1f1b16',
          fontSize: 12,
          stroke: InkColor.inkFaint,
          disabled: curPage >= totalPages - 1,
          onClick: () => {
            curPage = Math.min(totalPages - 1, curPage + 1)
            renderPage()
          }
        })
      )
    }
  }
  renderPage()

  const synthBtn = createInkButton(
    scene,
    Math.round(dialogW / 2),
    dialogH - 26,
    180,
    30,
    '前往炼石坊升阶 ▸',
    {
      fill: 0xfcf9f2,
      hoverFill: 0xf6ece8,
      textColor: InkText.cinnabar,
      fontSize: 12,
      stroke: InkColor.cinnabar,
      onClick: () => {
        closeAll()
        ctx.navigateToEquipment({
          returnScene: 'HeroListScene',
          returnHeroId: hero.id,
          tab: 'gem',
          targetHeroId: hero.id,
          openSynthesis: true,
          gemWuXing: slotWuXing
        })
      }
    }
  )
  panel.add(synthBtn)
}

/**
 * 未启封灵石槽专属预览弹窗（点击 2★同源 / 4★相生 灵石槽不再突兀跳入将星命盘，
 * 先清晰呈现该槽位五行属性、共鸣特效、背包可用灵石存量，再由玩家自主决定前往升星或炼石坊）
 */
export function showGemSlotLockedPreviewDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  slotType: 'same' | 'generating',
  requiredStar: number,
  slotWuXing: WuXing
): void {
  const { scene, equipmentManager } = ctx
  const pal = WUXING_PALETTE[slotWuXing]
  const roleLabel = slotType === 'same' ? '同源' : '相生'
  const exclusiveCfg = artifacts.find(
    (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
  ) as any
  const resCfg = exclusiveCfg?.exclusiveResonance
  const levelDescs: Record<number, string> =
    (slotType === 'same' ? resCfg?.sameLevelDescs : resCfg?.generatingLevelDescs) || {}
  const effectTitle =
    (slotType === 'same' ? resCfg?.sameEffectTitle : resCfg?.generatingEffectTitle) ||
    `【${roleLabel}灵石共鸣】`
  const lv1Desc = (levelDescs[1] || `镶嵌${pal.char}系灵石激发初阶${roleLabel}特效`)
    .replace(/^Lv\.\d+\s*[^:：]+[:：]\s*/, '')
    .trim()
  const lv5Desc = (levelDescs[5] || `镶嵌满级${pal.char}系灵石激发巅峰${roleLabel}增幅`)
    .replace(/^Lv\.\d+\s*[^:：]+[:：]\s*/, '')
    .trim()

  const bagCount = equipmentManager
    .getOwnedGems()
    .filter((g) => g.wuXing === slotWuXing).length

  const dialogW = 556
  const dialogH = 356
  let closeHandler = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: pal.border,
    strokeWidth: 2,
    closeOnBackdrop: true,
    onClose: () => closeHandler()
  })
  let closed = false
  const closeAll = () => {
    if (closed) return
    closed = true
    overlay.destroy()
    panel.destroy()
  }
  closeHandler = closeAll

  // 顶部标题栏
  const hG = scene.add.graphics()
  hG.fillStyle(pal.color, 0.96)
  hG.fillRoundedRect(22, 16, 24, 24, 4)
  hG.lineStyle(1, InkColor.inkFaint, 0.25)
  hG.lineBetween(22, 48, dialogW - 22, 48)
  panel.add(hG)

  panel.add(
    inkText(scene, 34, 28, pal.char, {
      size: 13,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  panel.add(
    inkText(scene, 54, 28, `${hero.name} · ${requiredStar}★ ${roleLabel}灵石槽`, {
      size: 17,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  panel.add(
    createInkButton(scene, dialogW - 34, 28, 26, 24, '✕', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closeAll
    })
  )

  // 上卡：灵石槽位身份 + 启封条件 + 背包存量
  const topG = scene.add.graphics()
  topG.fillStyle(0xfcf9f2, 0.98)
  topG.fillRoundedRect(22, 60, dialogW - 44, 78, 6)
  topG.lineStyle(1.2, pal.border, 0.55)
  topG.strokeRoundedRect(22, 60, dialogW - 44, 78, 6)
  topG.fillStyle(pal.fill, 0.92)
  topG.fillRoundedRect(36, 73, 52, 52, 6)
  topG.lineStyle(1.1, pal.border, 0.72)
  topG.strokeRoundedRect(36, 73, 52, 52, 6)
  panel.add(topG)

  const previewGemKey = `gem_icon_${slotWuXing}_5`
  if (scene.textures.exists(previewGemKey)) {
    panel.add(scene.add.image(62, 99, previewGemKey).setScale(0.7))
  } else {
    panel.add(
      inkText(scene, 62, 99, pal.char, {
        size: 18,
        variant: 'calligraphy',
        color: pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
  }

  panel.add(
    inkText(
      scene,
      102,
      82,
      `需镶嵌【${pal.char}系】灵石  ·  专属特效 ${effectTitle}`,
      { size: 13, color: '#1f1b16', bold: true, originX: 0, originY: 0.5 }
    )
  )
  panel.add(
    inkText(
      scene,
      102,
      104,
      `当前 ${hero.star}★，晋升至 ${requiredStar}★ 并佩带《${exclusiveCfg?.name || '本命神兵'}》即自动启封`,
      { size: 12, color: InkText.cinnabar, bold: true, originX: 0, originY: 0.5 }
    )
  )
  panel.add(
    inkText(
      scene,
      102,
      123,
      bagCount > 0
        ? `✓ 背包已有 ${bagCount} 颗可用${pal.char}系灵石，启封后可立即镶嵌`
        : `○ 背包暂无${pal.char}系灵石，可通过战役结算、无尽北伐与三才炼石炉获取`,
      { size: 12, color: bagCount > 0 ? '#2c5929' : '#484236', bold: true, originX: 0, originY: 0.5 }
    )
  )

  // 中卡：Lv.1 初启 vs Lv.5 满阶共鸣预览
  const midY = 148
  const midH = 136
  const midG = scene.add.graphics()
  midG.fillStyle(0xf7f2e7, 0.98)
  midG.fillRoundedRect(22, midY, dialogW - 44, midH, 6)
  midG.lineStyle(1, InkColor.inkFaint, 0.36)
  midG.strokeRoundedRect(22, midY, dialogW - 44, midH, 6)
  midG.fillStyle(pal.color, 0.92)
  midG.fillRoundedRect(22, midY, 4, midH, { tl: 6, bl: 6, tr: 0, br: 0 })
  midG.lineStyle(1, InkColor.inkFaint, 0.18)
  midG.lineBetween(36, midY + 68, dialogW - 36, midY + 68)
  panel.add(midG)

  const drawTierPreview = (yOff: number, tag: string, tagFill: number, tagColor: string, desc: string) => {
    const bG = scene.add.graphics()
    bG.fillStyle(tagFill, 0.96)
    bG.fillRoundedRect(36, midY + yOff, 68, 20, 4)
    panel.add([
      bG,
      inkText(scene, 70, midY + yOff + 10, tag, {
        size: 12,
        color: tagColor,
        bold: true,
        originX: 0.5,
        originY: 0.5
      }),
      inkText(scene, 114, midY + yOff + 2, desc, {
        size: 12,
        color: '#1f1b16',
        bold: true,
        wrapWidth: dialogW - 150,
        lineSpacing: 3,
        originX: 0,
        originY: 0
      })
    ])
  }
  drawTierPreview(12, 'Lv.1 初启', pal.fill, pal.hex, lv1Desc)
  drawTierPreview(78, 'Lv.5 巅峰', 0xf6ece8, InkText.cinnabar, lv5Desc)

  // 底部双自愿行动钮（绝不替玩家擅自跳页）
  const btnY = dialogH - 34
  panel.add(
    createInkButton(
      scene,
      Math.round(dialogW / 2 - 118),
      btnY,
      216,
      34,
      `前往将星命盘升至 ${requiredStar}★ ▸`,
      {
        fill: InkColor.cinnabar,
        hoverFill: 0xb2362e,
        textColor: '#fbf7ee',
        fontSize: 13,
        stroke: InkColor.cinnabar,
        onClick: () => {
          closeAll()
          showStarDestinyDetailDialog(ctx, hero, requiredStar - 1)
        }
      }
    )
  )
  panel.add(
    createInkButton(
      scene,
      Math.round(dialogW / 2 + 118),
      btnY,
      216,
      34,
      `前往炼石坊查看${pal.char}系灵石 ▸`,
      {
        fill: 0xf4ecd8,
        hoverFill: 0xfcf9f2,
        textColor: '#78520e',
        fontSize: 13,
        stroke: 0xa0782f,
        onClick: () => {
          closeAll()
          ctx.navigateToEquipment({
            returnScene: 'HeroListScene',
            returnHeroId: hero.id,
            tab: 'gem',
            targetHeroId: hero.id,
            gemWuXing: slotWuXing
          })
        }
      }
    )
  )
}

/**
 * 装备 / 神兵 / 宝石获取途径指引与工坊一键跳转弹窗（V3 极简版：零 Emoji）
 */
export function showAcquisitionGuideDialog(
  ctx: HeroDialogContext,
  category: 'weapon' | 'artifact' | 'gem',
  hero: Hero,
  targetWuXing?: WuXing
): void {
  const { scene } = ctx
  const dialogW = 560
  const dialogH = 320
  let closeHandler = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2,
    closeOnBackdrop: true,
    onClose: () => closeHandler()
  })
  let closed = false
  const closeAll = () => {
    if (closed) return
    closed = true
    overlay.destroy()
    panel.destroy()
  }
  closeHandler = closeAll

  const exclusiveCfg = artifacts.find(
    (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
  ) as any
  const effectiveWuXing = targetWuXing || hero.wuXing
  const wxLabel = WUXING_PALETTE[effectiveWuXing].char

  const sealMap = { weapon: '兵', artifact: '器', gem: '石' }
  const titleMap = {
    weapon: '制式兵械获取途径',
    artifact: `本命神兵《${exclusiveCfg?.name || '专属神兵'}》获取途径`,
    gem: `${wxLabel}系五行灵石获取与升阶`
  }

  const linesMap = {
    weapon: [
      '当前背包暂无闲置制式兵械可供佩带。',
      '① 战役通关：出征 15 波战役关卡，结算必得精良兵械。',
      '② 工坊调配：前往【神兵灵石】查看已佩带于他将的兵械。'
    ],
    artifact: [
      `${hero.name}本命神兵为《${exclusiveCfg?.name || '专属神兵'}》，佩带后战法形态质变。`,
      '① 斩帅掉材：击败战役第 15 波守关统帅必掉宿命主材（一生仅铸 1 把）。',
      '② 蒲元铸剑：前往【神兵灵石 · 蒲元熔炉】使用主材定向锻造。'
    ],
    gem: [
      `当前背包暂无可用的【${wxLabel}系】五行灵石。`,
      '① 战役掉落：15 波战役结算与【无尽北伐 (Wave 16+)】持续掉落灵石。',
      '② 三才升阶：3 颗同系同级灵石可三合一升阶（100% 继承主石词条）。'
    ]
  }

  const hG = scene.add.graphics()
  hG.fillStyle(InkColor.cinnabar, 0.96)
  hG.fillRoundedRect(22, 16, 24, 24, 4)
  hG.lineStyle(1, InkColor.inkFaint, 0.25)
  hG.lineBetween(22, 48, dialogW - 22, 48)
  panel.add(hG)

  panel.add(
    inkText(scene, 34, 28, sealMap[category], {
      size: 13,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  panel.add(
    inkText(scene, 54, 28, titleMap[category], {
      size: 17,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  panel.add(
    createInkButton(scene, dialogW - 34, 28, 26, 24, '✕', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closeAll
    })
  )

  const boxG = scene.add.graphics()
  boxG.fillStyle(0xfcf9f2, 0.98)
  boxG.fillRoundedRect(22, 62, dialogW - 44, 186, 6)
  boxG.lineStyle(1.1, InkColor.inkFaint, 0.48)
  boxG.strokeRoundedRect(22, 62, dialogW - 44, 186, 6)
  boxG.fillStyle(InkColor.cinnabar, 0.92)
  boxG.fillRoundedRect(22, 62, 4, 186, { tl: 6, bl: 6, tr: 0, br: 0 })
  panel.add(boxG)

  linesMap[category].forEach((line, idx) => {
    panel.add(
      inkText(scene, 38, 82 + idx * 54, line, {
        size: 13,
        color: idx === 0 ? InkText.cinnabar : '#1f1b16',
        bold: idx === 0,
        originX: 0,
        originY: 0,
        wrapWidth: dialogW - 76,
        lineSpacing: 3
      })
    )
  })

  const jumpBtnLabel =
    category === 'gem'
      ? '前往炼石坊升阶 ▸'
      : category === 'artifact'
        ? '前往蒲元熔炉铸造 ▸'
        : '前往神兵工坊 ▸'
  const jumpBtnW = category === 'artifact' ? 182 : 158

  const goEquipBtn = createInkButton(
    scene,
    Math.round(dialogW / 2),
    dialogH - 30,
    Math.max(jumpBtnW, 186),
    32,
    jumpBtnLabel,
    {
      fill: InkColor.cinnabar,
      hoverFill: 0xb2362e,
      textColor: '#fbf7ee',
      fontSize: 13,
      stroke: InkColor.cinnabar,
      onClick: () => {
        closeAll()
        if (category === 'artifact') {
          ctx.navigateToEquipment({
            returnScene: 'HeroListScene',
            returnHeroId: hero.id,
            tab: 'artifact',
            targetHeroId: hero.id,
            openForge: true
          })
        } else if (category === 'gem') {
          ctx.navigateToEquipment({
            returnScene: 'HeroListScene',
            returnHeroId: hero.id,
            tab: 'gem',
            targetHeroId: hero.id,
            openSynthesis: true,
            gemWuXing: effectiveWuXing
          })
        } else {
          ctx.navigateToEquipment({
            returnScene: 'HeroListScene',
            returnHeroId: hero.id,
            tab: 'weapon',
            targetHeroId: hero.id
          })
        }
      }
    }
  )
  panel.add(goEquipBtn)
}

/**
 * 装备选择弹窗（V3 极简版：明宣圆角条、零 Emoji、清晰属性直显）
 */
export function showEquipmentSelection(
  ctx: HeroDialogContext,
  type: 'weapon' | 'artifact',
  heroId: string
): void {
  const { scene, equipmentManager } = ctx
  const hero = ctx.getHero(heroId)
  if (!hero) return

  const currentHeroEquip = equipmentManager.getHeroEquipment(heroId)
  const currentSlotInst = type === 'weapon' ? currentHeroEquip.weapon : currentHeroEquip.artifact
  const currentStats = simulateHeroStatsWithEquipment(
    equipmentManager,
    hero,
    currentHeroEquip.weapon,
    currentHeroEquip.artifact
  )

  // 合并候选池：1) 背包闲置器物；2) 他将当前佩带器物（支持跨将一键借调/智能互换）
  const allOfType = equipmentManager.getEquipmentByType(type)
  const candidates = allOfType.filter((e) => e.equippedHeroId !== heroId)

  const ownedArtifacts = equipmentManager.getEquipmentByType('artifact')
  const isExclusiveForged = Boolean(
    ownedArtifacts.some((inst) =>
      equipmentManager.isExclusiveForHero(inst.instanceId, heroId, hero.name)
    )
  )
  const showForgeExclusiveBtn = Boolean(type === 'artifact' && !isExclusiveForged)

  if (candidates.length === 0 && !showForgeExclusiveBtn) {
    showAcquisitionGuideDialog(ctx, type, hero)
    return
  }

  // 预计算每个候选的期望秒伤净差值并排序：闲置优先、本命优先、秒伤增幅高优先
  const rarityRank: Record<string, number> = {
    mythic: 5,
    legendary: 4,
    epic: 3,
    rare: 2,
    common: 1
  }
  const scoredCandidates = candidates
    .map((equip) => {
      const simStats = simulateHeroStatsWithEquipment(
        equipmentManager,
        hero,
        type === 'weapon' ? equip : currentHeroEquip.weapon,
        type === 'artifact' ? equip : currentHeroEquip.artifact
      )
      const dpsDelta = simStats.expectedDps - currentStats.expectedDps
      const isExclusive =
        type === 'artifact' &&
        equipmentManager.isExclusiveForHero(equip.instanceId, heroId, hero.name)
      const otherHero = equip.equippedHeroId ? ctx.getHero(equip.equippedHeroId) : undefined
      return {
        equip,
        simStats,
        dpsDelta,
        isExclusive,
        isBorrowed: Boolean(equip.isEquipped && equip.equippedHeroId && equip.equippedHeroId !== heroId),
        ownerName: otherHero?.name || (equip.equippedHeroId ? '他将' : '')
      }
    })
    .sort((a, b) => {
      if (a.isBorrowed !== b.isBorrowed) return a.isBorrowed ? 1 : -1
      if (a.isExclusive !== b.isExclusive) return b.isExclusive ? 1 : -1
      if (b.dpsDelta !== a.dpsDelta) return b.dpsDelta - a.dpsDelta
      return (rarityRank[b.equip.rarity] || 0) - (rarityRank[a.equip.rarity] || 0)
    })

  const idleCount = scoredCandidates.filter((c) => !c.isBorrowed).length
  const borrowedCount = scoredCandidates.length - idleCount

  const panelW = 588
  const rowGap = 48
  const pageSize = 6
  const totalPages = Math.max(1, Math.ceil(scoredCandidates.length / pageSize))
  let curPage = 0
  const visibleCount = Math.min(scoredCandidates.length, pageSize)
  const pagerH = totalPages > 1 ? 32 : 0
  const extraForgeRow = showForgeExclusiveBtn ? 44 : 0
  const currentBarH = 40
  const listRowsH = visibleCount > 0 ? visibleCount * rowGap : 52
  const panelH = Math.min(112 + currentBarH + listRowsH + pagerH + extraForgeRow + 44, 560)

  let closePopup = () => {}
  const { overlay, panel: popup } = createInkDialog(scene, panelW, panelH, {
    fill: InkColor.paper,
    stroke: InkColor.ink,
    strokeWidth: 2,
    radius: InkRadius.md,
    overlayAlpha: 0.52,
    closeOnBackdrop: true,
    onClose: () => closePopup()
  })

  let closed = false
  closePopup = () => {
    if (closed) return
    closed = true
    overlay.destroy()
    popup.destroy()
  }

  const hG = scene.add.graphics()
  hG.fillStyle(type === 'artifact' ? InkColor.cinnabar : InkColor.inkStrong, 0.96)
  hG.fillRoundedRect(20, 14, 24, 24, 4)
  hG.lineStyle(1, InkColor.inkFaint, 0.25)
  hG.lineBetween(20, 46, panelW - 20, 46)
  popup.add(hG)

  popup.add(
    inkText(scene, 32, 26, type === 'weapon' ? '兵' : '器', {
      size: 13,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  const countSub =
    borrowedCount > 0
      ? `（闲置 ${idleCount} · 可借调 ${borrowedCount}）`
      : idleCount > 0
        ? `（${idleCount}）`
        : ''
  popup.add(
    inkText(scene, 52, 26, `${hero.name} · 选配${type === 'weapon' ? '制式兵械' : '本命神兵'}${countSub}`, {
      size: 16,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  popup.add(
    createInkButton(scene, panelW - 32, 26, 26, 24, '✕', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closePopup
    })
  )

  // 顶部「当前已佩」对比基准条
  const curBarY = 54
  const curG = scene.add.graphics()
  curG.fillStyle(0xf1ece0, 0.96)
  curG.fillRoundedRect(20, curBarY, panelW - 40, 32, 5)
  curG.lineStyle(1, InkColor.inkFaint, 0.36)
  curG.strokeRoundedRect(20, curBarY, panelW - 40, 32, 5)
  popup.add(curG)

  const curDetail = currentSlotInst
    ? (equipmentManager.getEquipmentDetail(currentSlotInst.instanceId) as any)
    : null
  const curStatStr = currentSlotInst
    ? formatEquipmentCompactStats(equipmentManager, currentSlotInst, 3)
    : ''
  popup.add(
    inkText(
      scene,
      32,
      curBarY + 16,
      curDetail
        ? `当前已佩：${curDetail.name}${curStatStr ? `（${curStatStr}）` : ''}`
        : `当前未佩带${type === 'weapon' ? '制式兵械' : '本命神兵'}`,
      {
        size: 12,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      }
    )
  )
  popup.add(
    inkText(scene, panelW - 32, curBarY + 16, `当前期望秒伤 ${currentStats.expectedDps}`, {
      size: 12,
      color: '#78520e',
      bold: true,
      originX: 1,
      originY: 0.5
    })
  )

  const rowsGroup = scene.add.container(0, 0)
  popup.add(rowsGroup)

  const rowsTop = curBarY + currentBarH
  const renderRowsPage = () => {
    rowsGroup.removeAll(true)
    if (scoredCandidates.length === 0) {
      rowsGroup.add(
        inkText(scene, Math.round(panelW / 2), rowsTop + 24, '当前暂无可佩带或可借调的神兵', {
          size: 13,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      return
    }

    const slice = scoredCandidates.slice(curPage * pageSize, (curPage + 1) * pageSize)
    for (let i = 0; i < slice.length; i++) {
      const item = slice[i]
      const { equip, dpsDelta, isExclusive, isBorrowed, ownerName } = item
      const detail = equipmentManager.getEquipmentDetail(equip.instanceId) as any
      if (!detail) continue

      const hasExclusiveConfig = Boolean(
        detail.exclusiveHero || (detail.exclusiveHeroes && detail.exclusiveHeroes.length > 0)
      )
      const ry = rowsTop + i * rowGap
      const rarityStyle = INK_RARITY[equip.rarity as Rarity]
      const stripeCol = isExclusive
        ? InkColor.cinnabar
        : isBorrowed
          ? 0x8f6b18
          : rarityStyle.border

      const rG = scene.add.graphics()
      const drawRow = (hover: boolean) => {
        rG.clear()
        rG.fillStyle(hover ? 0xfffdf8 : isBorrowed ? 0xf6f1e6 : 0xfcf9f2, 0.98)
        rG.fillRoundedRect(20, ry, panelW - 40, 42, 5)
        rG.lineStyle(hover ? 1.5 : 1.1, stripeCol, hover ? 0.96 : 0.62)
        rG.strokeRoundedRect(20, ry, panelW - 40, 42, 5)
        rG.fillStyle(stripeCol, 0.94)
        rG.fillRoundedRect(20, ry, 4, 42, { tl: 5, bl: 5, tr: 0, br: 0 })
      }
      drawRow(false)
      rowsGroup.add(rG)

      const midY = ry + 21
      const nameT = inkText(scene, 34, midY, detail.name, {
        size: 14,
        color: isExclusive ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      rowsGroup.add(nameT)

      const rarX = Math.round(34 + nameT.width + 8)
      const rarT = inkText(scene, rarX, midY, RarityNames[equip.rarity as Rarity], {
        size: 12,
        color: rarityStyle.text,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      rowsGroup.add(rarT)

      // 归属/借调小签（区分闲置 / 专属 / 他将佩带一键互换）
      let tagText = ''
      let tagColor = '#484236'
      let tagFill = 0xeee8da
      if (isBorrowed) {
        tagText = `${ownerName}佩带·${currentSlotInst ? '互换' : '借调'}`
        tagColor = '#78520e'
        tagFill = 0xf5ebd5
      } else if (type === 'artifact') {
        tagText = isExclusive
          ? '本命专属'
          : hasExclusiveConfig
            ? `${detail.exclusiveHero || '他将'}专属`
            : '通用古宝'
        tagColor = isExclusive ? InkText.cinnabar : '#484236'
        tagFill = isExclusive ? 0xfbeee6 : 0xeee8da
      }

      if (tagText) {
        const tagX = Math.round(rarX + rarT.width + 8)
        const tagT = inkText(scene, tagX + 6, midY, tagText, {
          size: 12,
          color: tagColor,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const tagG = scene.add.graphics()
        tagG.fillStyle(tagFill, 0.96)
        tagG.fillRoundedRect(tagX, midY - 10, Math.round(tagT.width + 12), 20, 4)
        rowsGroup.add([tagG, tagT])
      }

      // 真实装备属性摘要（统一读取 weapon.bonuses 与 artifact.statAffixes）
      const statSummary = formatEquipmentCompactStats(equipmentManager, equip, 2)
      rowsGroup.add(
        inkText(scene, panelW - 122, midY, statSummary || '基础器物', {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )

      // 穿戴前期望秒伤净差值徽章（含 50% 局外上限真实结算）
      const deltaLabel =
        dpsDelta > 0 ? `秒伤 +${dpsDelta}` : dpsDelta < 0 ? `秒伤 ${dpsDelta}` : '秒伤 持平'
      const deltaColor =
        dpsDelta > 0 ? '#2c5929' : dpsDelta < 0 ? InkText.cinnabar : '#484236'
      const deltaFill = dpsDelta > 0 ? 0xeaf2e4 : dpsDelta < 0 ? 0xfbeee6 : 0xeee8da
      const dPillW = 84
      const dPillX = panelW - 28 - dPillW
      const dG = scene.add.graphics()
      dG.fillStyle(deltaFill, 0.98)
      dG.fillRoundedRect(dPillX, midY - 11, dPillW, 22, 4)
      rowsGroup.add([
        dG,
        inkText(scene, dPillX + Math.round(dPillW / 2), midY, deltaLabel, {
          size: 12,
          color: deltaColor,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      ])

      const hit = scene.add
        .zone(Math.round(panelW / 2), midY, panelW - 40, 42)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => drawRow(true))
      hit.on('pointerout', () => drawRow(false))
      hit.on('pointerdown', () => {
        const prevOwnerId = equip.equippedHeroId
        const prevOwnerHero =
          prevOwnerId && prevOwnerId !== heroId ? ctx.getHero(prevOwnerId) : undefined
        const swappedOldInst = currentSlotInst && prevOwnerHero ? currentSlotInst : null
        const swappedOldDetail = swappedOldInst
          ? (equipmentManager.getEquipmentDetail(swappedOldInst.instanceId) as any)
          : null

        equipmentManager.equipToHero(equip.instanceId, heroId, hero.name)

        // 若从他将借调且当前武将原有同槽装备，自动将原装备交予他将完成智能互换
        if (prevOwnerHero && swappedOldInst) {
          equipmentManager.equipToHero(swappedOldInst.instanceId, prevOwnerHero.id, prevOwnerHero.name)
        }

        const heroEq = equipmentManager.getHeroEquipment(heroId)
        hero.equipment = {
          weapon: heroEq.weapon?.equipmentId || null,
          artifact: heroEq.artifact?.equipmentId || null
        }
        if (prevOwnerHero) {
          const prevEq = equipmentManager.getHeroEquipment(prevOwnerHero.id)
          prevOwnerHero.equipment = {
            weapon: prevEq.weapon?.equipmentId || null,
            artifact: prevEq.artifact?.equipmentId || null
          }
        }

        ctx.autoSave()
        closePopup()
        ctx.onHeroUpdated(heroId)
        if (prevOwnerHero && swappedOldDetail) {
          ctx.showMessage(
            `已与【${prevOwnerHero.name}】互换：【${detail.name}】⇄【${swappedOldDetail.name}】`
          )
        } else if (prevOwnerHero) {
          ctx.showMessage(`已从【${prevOwnerHero.name}】调配【${detail.name}】`)
        } else if (isExclusive) {
          ctx.showMessage(`器灵认主！佩带本命神兵【${detail.name}】`)
        } else {
          ctx.showMessage(`已佩带【${detail.name}】`)
        }
      })
      rowsGroup.add(hit)
    }

    if (totalPages > 1) {
      const py = panelH - (showForgeExclusiveBtn ? 96 : 54)
      rowsGroup.add(
        createInkButton(scene, Math.round(panelW / 2 - 88), py, 68, 24, '◀ 上页', {
          fill: 0xf1ece0,
          hoverFill: 0xfcf9f2,
          textColor: '#1f1b16',
          fontSize: 12,
          stroke: InkColor.inkFaint,
          disabled: curPage <= 0,
          onClick: () => {
            curPage = Math.max(0, curPage - 1)
            renderRowsPage()
          }
        })
      )
      rowsGroup.add(
        inkText(scene, Math.round(panelW / 2), py, `第 ${curPage + 1} / ${totalPages} 页`, {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      rowsGroup.add(
        createInkButton(scene, Math.round(panelW / 2 + 88), py, 68, 24, '下页 ▶', {
          fill: 0xf1ece0,
          hoverFill: 0xfcf9f2,
          textColor: '#1f1b16',
          fontSize: 12,
          stroke: InkColor.inkFaint,
          disabled: curPage >= totalPages - 1,
          onClick: () => {
            curPage = Math.min(totalPages - 1, curPage + 1)
            renderRowsPage()
          }
        })
      )
    }
  }
  renderRowsPage()

  if (showForgeExclusiveBtn) {
    const forgeBtnY = panelH - 56
    popup.add(
      createInkButton(
        scene,
        Math.round(panelW / 2),
        forgeBtnY,
        228,
        32,
        '前往蒲元熔炉铸造本命神兵 ▸',
        {
          fill: InkColor.cinnabar,
          hoverFill: 0xb2362e,
          textColor: '#fbf7ee',
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            closePopup()
            ctx.navigateToEquipment({
              returnScene: 'HeroListScene',
              returnHeroId: hero.id,
              tab: 'artifact',
              targetHeroId: hero.id,
              openForge: true
            })
          }
        }
      )
    )
  }

  popup.add(
    inkText(
      scene,
      Math.round(panelW / 2),
      panelH - 22,
      borrowedCount > 0
        ? '点击闲置器物直接佩带 · 点击他将器物一键智能互换'
        : '点击列表条目即可佩带 · 点弹窗外或按 ESC 退出',
      {
        size: 12,
        color: InkText.faint,
        originX: 0.5,
        originY: 0.5
      }
    )
  )
}
