import Phaser from 'phaser'
import {
  Hero,
  RarityNames,
  Rarity,
  WuXing,
  Gem
} from '@/types'
import { EquipmentInstance } from '@/core/equipment/EquipmentManager'
import { getGemName } from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { WUXING_PALETTE } from '@/data/mechanics'
import {
  InkColor,
  InkText,
  InkFontSize,
  InkRadius,
  InkDepth,
  INK_WUXING,
  INK_RARITY,
  createPanel,
  inkText,
  createInkButton,
  createInkDialog
} from '@/ui/InkTheme'
import { HeroDialogContext } from './HeroCultivationDialogs'

const SHORT_GEM_STAT_LABELS: Record<string, string> = {
  attack: '攻',
  attackSpeed: '速',
  attackRange: '距',
  critRate: '暴率',
  critDamage: '暴伤'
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
    const availCount = equipmentManager
      .getOwnedGems()
      .filter((g) => g.wuXing === slotWuXing).length

    panel.add(
      inkText(scene, Math.round(x + w / 2), isSpacious ? y + 54 : y + 44, '暂未镶嵌灵石', {
        size: 13,
        color: '#484236',
        bold: true,
        originX: 0.5
      })
    )

    const socketBtn = createInkButton(
      scene,
      Math.round(x + w / 2),
      y + h - 19,
      w - 22,
      isSpacious ? 25 : 22,
      availCount > 0 ? `＋ 镶嵌 (${availCount}颗可用)` : '＋ 镶嵌 / 获取',
      {
        fill: availCount > 0 ? InkColor.cinnabar : 0xefe9db,
        hoverFill: availCount > 0 ? 0xb2362e : 0xfcf9f2,
        textColor: availCount > 0 ? '#fbf7ee' : '#1f1b16',
        fontSize: 12,
        stroke: availCount > 0 ? InkColor.cinnabar : InkColor.inkFaint,
        onClick: () => showHeroGemSocketDialog(ctx, hero, artifact, slotType, slotWuXing)
      }
    )
    panel.add(socketBtn)
  }
}

/**
 * 灵石镶嵌弹窗（含一键跳转【⚗️ 前往炼石坊升阶】无缝路由）
 */
export function showHeroGemSocketDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  artifact: EquipmentInstance,
  slotType: 'same' | 'generating',
  slotWuXing: WuXing
): void {
  const { scene, equipmentManager } = ctx
  const wxStyle = INK_WUXING[slotWuXing]
  const matchingGems = equipmentManager
    .getOwnedGems()
    .filter(g => g.wuXing === slotWuXing)
    .sort((a, b) => b.level - a.level)

  if (matchingGems.length === 0) {
    showAcquisitionGuideDialog(ctx, 'gem', hero, slotWuXing)
    return
  }

  const dialogW = 500
  const dialogH = 376
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  const slotLabel = slotType === 'same' ? '2★ 同源灵石槽' : '4★ 相生灵石槽'
  panel.add(
    inkText(scene, Math.round(dialogW / 2), 28, `选择【${wxStyle.label}】系灵石 · ${slotLabel}`, {
      size: 18,
      color: InkText.strong,
      bold: true,
      originX: 0.5
    })
  )

  const startY = 70
  const itemH = 48
  matchingGems.slice(0, 5).forEach((g, idx) => {
    const itemY = startY + idx * (itemH + 6)
    const loc = equipmentManager.getGemSocketLocation(g.id)
    const itemBg = scene.add.rectangle(
      Math.round(dialogW / 2),
      itemY,
      dialogW - 40,
      itemH,
      wxStyle.fill,
      0.92
    )
    itemBg.setStrokeStyle(1, wxStyle.border)
    panel.add(itemBg)

    const iconKey = `gem_icon_${g.wuXing}_${g.level}`
    if (scene.textures.exists(iconKey)) {
      panel.add(scene.add.image(42, itemY, iconKey).setScale(0.68))
    }

    const affStr = g.affixes?.map(a => ctx.formatGemAffixText(a)).join('  ·  ') || ''
    const locTag = loc ? ` [已嵌于${loc.artifactName.slice(0, 2)}]` : ''
    panel.add(
      inkText(scene, 68, itemY - 9, `${getGemName(g)} Lv.${g.level}${locTag}`, {
        size: 13,
        color: InkText.strong,
        bold: true
      })
    )
    panel.add(
      inkText(scene, 68, itemY + 10, affStr, {
        size: 12,
        color: InkText.ink
      })
    )

    const btn = createInkButton(scene, dialogW - 64, itemY, 68, 28, '镶嵌', {
      fill: InkColor.paper,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.cinnabar,
      fontSize: 12,
      stroke: InkColor.cinnabar,
      onClick: () => {
        equipmentManager.socketGemToArtifact(artifact.instanceId, g.id, slotType)
        ctx.autoSave()
        closeAll()
        ctx.onHeroUpdated(hero.id)
        ctx.showMessage(`已镶嵌【${getGemName(g)} Lv.${g.level}】`)
      }
    })
    panel.add(btn)
  })

  const synthBtn = createInkButton(
    scene,
    Math.round(dialogW / 2 - 72),
    dialogH - 28,
    168,
    30,
    '⚗️ 前往炼石坊升阶',
    {
      fill: InkColor.cinnabar,
      hoverFill: 0xb2362e,
      textColor: InkText.paper,
      fontSize: 12,
      stroke: 0xa0782f,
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

  const closeBtn = createInkButton(scene, Math.round(dialogW / 2 + 88), dialogH - 28, 96, 30, '关闭', {
    fill: InkColor.paperDeep,
    hoverFill: InkColor.paper,
    textColor: InkText.ink,
    fontSize: 12,
    onClick: closeAll
  })
  panel.add([synthBtn, closeBtn])
}

/**
 * 装备 / 神兵 / 宝石获取途径指引与工坊一键跳转弹窗
 */
export function showAcquisitionGuideDialog(
  ctx: HeroDialogContext,
  category: 'weapon' | 'artifact' | 'gem',
  hero: Hero,
  targetWuXing?: WuXing
): void {
  const { scene } = ctx
  const dialogW = 560
  const dialogH = 330
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2
  })
  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  const exclusiveCfg = artifacts.find(
    (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
  ) as any
  const effectiveWuXing = targetWuXing || hero.wuXing
  const wxLabel = INK_WUXING[effectiveWuXing].label

  const titleMap = {
    weapon: '【🗡️ 兵械获取途径】',
    artifact: `【🔥 本命神兵《${exclusiveCfg?.name || '专属神兵'}》获取途径】`,
    gem: `【💎 ${wxLabel}系五行宝石获取与升阶途径】`
  }

  const linesMap = {
    weapon: [
      '• 当前背包暂无闲置【兵械】可供佩带。',
      '• 获取方式 ①：出征通关 15 波战役关卡，结算奖励必得精良兵械。',
      '• 获取方式 ②：前往【军备】页面查看已佩带在其他武将身上的兵械并调配。'
    ],
    artifact: [
      `• ${hero.name}的本命神兵为《${exclusiveCfg?.name || '专属神兵'}》，佩带后主动技能形态质变！`,
      '• 获取方式 ①：击败战役第 15 波守关统帅 Boss 必掉宿命主材（一生仅需铸造 1 把）。',
      '• 获取方式 ②：前往【军备 · 蒲元铸剑】使用统帅主材定向锻造，或调配已有神兵。'
    ],
    gem: [
      `• 当前背包暂无可用的【${wxLabel}】系五行宝石。`,
      '• 获取方式 ①：战役通关结算与【无尽北伐 (Wave 16+)】掉落各系五行宝石。',
      '• 获取方式 ②：前往【军备 · 炼石坊】，3 颗同阶宝石可三合一升阶（100%继承主石词条）。'
    ]
  }

  panel.add(
    inkText(scene, Math.round(dialogW / 2), 30, titleMap[category], {
      size: 19,
      color: InkText.strong,
      bold: true,
      originX: 0.5
    })
  )

  const box = scene.add.rectangle(
    Math.round(dialogW / 2),
    148,
    dialogW - 48,
    158,
    InkColor.paperDeep,
    0.75
  )
  box.setStrokeStyle(1, InkColor.inkFaint, 0.6)
  panel.add(box)

  linesMap[category].forEach((line, idx) => {
    panel.add(
      inkText(scene, 40, 88 + idx * 46, line, {
        size: 13,
        color: idx === 0 ? InkText.cinnabar : InkText.ink,
        bold: idx === 0,
        originX: 0,
        originY: 0,
        wrapWidth: dialogW - 80
      })
    )
  })

  const jumpBtnLabel =
    category === 'gem'
      ? '⚗️ 前往炼石坊升阶'
      : category === 'artifact'
        ? '🔥 前往蒲元铸剑锻造本命神兵'
        : '🛠️ 前往军备工坊'
  const jumpBtnW = category === 'artifact' ? 216 : 168

  const goEquipBtn = createInkButton(
    scene,
    Math.round(dialogW / 2 - 76),
    dialogH - 32,
    jumpBtnW,
    30,
    jumpBtnLabel,
    {
      fill: InkColor.cinnabar,
      hoverFill: 0xb2362e,
      textColor: InkText.paper,
      fontSize: 13,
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

  const closeBtn = createInkButton(
    scene,
    Math.round(dialogW / 2 + 104),
    dialogH - 32,
    112,
    30,
    '知道了',
    {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 13,
      onClick: closeAll
    }
  )
  panel.add([goEquipBtn, closeBtn])
}

/**
 * 装备选择弹窗（当选择神兵且本命神兵尚未铸造时，提供【🔥 前往蒲元铸剑锻造本命神兵】无缝跳转）
 */
export function showEquipmentSelection(
  ctx: HeroDialogContext,
  type: 'weapon' | 'artifact',
  heroId: string
): void {
  const { scene, equipmentManager } = ctx
  const unequipped = equipmentManager.getUnequippedEquipment().filter(e => e.type === type)
  const hero = ctx.getHero(heroId)

  const ownedArtifacts = equipmentManager.getEquipmentByType('artifact')
  const isExclusiveForged = Boolean(
    hero &&
      ownedArtifacts.some(inst =>
        equipmentManager.isExclusiveForHero(inst.instanceId, heroId, hero.name)
      )
  )
  const showForgeExclusiveBtn = Boolean(type === 'artifact' && hero && !isExclusiveForged)

  if (unequipped.length === 0 && !showForgeExclusiveBtn) {
    if (type === 'artifact') {
      if (hero) {
        showAcquisitionGuideDialog(ctx, 'artifact', hero)
      } else {
        ctx.showMessage('暂无其他闲置神兵可更换')
      }
    } else if (hero) {
      showAcquisitionGuideDialog(ctx, type, hero)
    } else {
      ctx.showMessage('没有可用的闲置装备')
    }
    return
  }

  const width = scene.cameras.main.width
  const height = scene.cameras.main.height

  const overlay = scene.add.rectangle(
    Math.round(width / 2),
    Math.round(height / 2),
    width,
    height,
    InkColor.ink,
    0.2
  )
  overlay.setInteractive()
  overlay.setDepth(InkDepth.overlay)

  const panelW = 460
  const rowGap = 44
  const extraForgeRow = showForgeExclusiveBtn ? 46 : 0
  const listRowsH = unequipped.length > 0 ? unequipped.length * rowGap : 48
  const panelH = Math.min(96 + listRowsH + extraForgeRow + 56, 460)

  const popup = createPanel(
    scene,
    Math.round(width / 2 - panelW / 2),
    Math.round(height / 2 - panelH / 2),
    panelW,
    panelH,
    {
      fill: InkColor.paperPanel,
      alpha: 0.98,
      stroke: InkColor.ink,
      strokeWidth: 2,
      radius: InkRadius.md
    }
  )
  popup.setDepth(InkDepth.popup)

  const closePopup = () => {
    overlay.destroy()
    popup.destroy()
  }

  popup.add(
    inkText(scene, Math.round(panelW / 2), 30, `选择${type === 'weapon' ? '兵械' : '神兵'}`, {
      size: 18,
      color: InkText.strong,
      bold: true,
      originX: 0.5
    })
  )

  const rowsTop = 56
  if (unequipped.length === 0) {
    popup.add(
      inkText(scene, Math.round(panelW / 2), rowsTop + 22, '当前背包暂无闲置神兵可佩带', {
        size: 13,
        color: InkText.wash,
        bold: true,
        originX: 0.5
      })
    )
  }

  for (let i = 0; i < unequipped.length; i++) {
    const equip = unequipped[i]
    const detail = equipmentManager.getEquipmentDetail(equip.instanceId) as any
    if (!detail) continue

    const isExclusive = equipmentManager.isExclusiveForHero(
      equip.instanceId,
      heroId,
      hero?.name
    )
    const hasExclusiveConfig = Boolean(
      detail.exclusiveHero || (detail.exclusiveHeroes && detail.exclusiveHeroes.length > 0)
    )
    const rowY = rowsTop + i * rowGap + 18
    const rarityStyle = INK_RARITY[equip.rarity as Rarity]

    const btnBg = scene.add.rectangle(
      Math.round(panelW / 2),
      rowY,
      panelW - 44,
      36,
      rarityStyle.tint,
      0.9
    )
    btnBg.setStrokeStyle(1, isExclusive ? InkColor.cinnabar : rarityStyle.border)
    btnBg.setInteractive({ useHandCursor: true })
    popup.add(btnBg)

    popup.add(inkText(scene, 32, rowY, detail.name, { size: 14, color: InkText.ink, bold: true }))
    popup.add(
      inkText(scene, 144, rowY, RarityNames[equip.rarity as Rarity], {
        size: InkFontSize.xs,
        color: rarityStyle.text
      })
    )

    if (type === 'artifact') {
      if (isExclusive) {
        popup.add(
          inkText(scene, 194, rowY, '【本命专属】', {
            size: 12,
            color: InkText.cinnabar,
            bold: true
          })
        )
      } else if (hasExclusiveConfig) {
        popup.add(
          inkText(scene, 194, rowY, `【${detail.exclusiveHero || '他将'}专属】`, {
            size: 12,
            color: InkText.wash
          })
        )
      } else {
        popup.add(
          inkText(scene, 194, rowY, '【通用古宝】', {
            size: 12,
            color: InkText.ink
          })
        )
      }
    }

    const bParts: string[] = []
    if (detail.bonus) {
      if (detail.bonus.attackPercent)
        bParts.push(`攻+${Math.round(detail.bonus.attackPercent * 100)}%`)
      if (detail.bonus.attackSpeedPercent)
        bParts.push(`速+${Math.round(detail.bonus.attackSpeedPercent * 100)}%`)
      if (detail.bonus.attackRangePercent)
        bParts.push(`距+${Math.round(detail.bonus.attackRangePercent * 100)}%`)
      if (detail.bonus.critRateBonus)
        bParts.push(`暴+${Math.round(detail.bonus.critRateBonus * 100)}%`)
      if (detail.bonus.critDamageBonus)
        bParts.push(`伤+${Math.round(detail.bonus.critDamageBonus * 100)}%`)
    } else if (detail.bonuses) {
      if (detail.bonuses.attack) bParts.push(`攻+${detail.bonuses.attack}`)
      if (detail.bonuses.attackSpeed) bParts.push(`速+${detail.bonuses.attackSpeed.toFixed(1)}`)
    }
    popup.add(
      inkText(scene, panelW - 28, rowY, bParts.join(' '), {
        size: 12,
        color: InkText.wash,
        originX: 1
      })
    )

    btnBg.on('pointerover', () => btnBg.setFillStyle(rarityStyle.tint, 1))
    btnBg.on('pointerout', () => btnBg.setFillStyle(rarityStyle.tint, 0.9))
    btnBg.on('pointerdown', () => {
      equipmentManager.equipToHero(equip.instanceId, heroId, hero?.name)
      if (hero) {
        const heroEq = equipmentManager.getHeroEquipment(heroId)
        hero.equipment = {
          weapon: heroEq.weapon?.equipmentId || null,
          artifact: heroEq.artifact?.equipmentId || null
        }
      }
      ctx.autoSave()
      closePopup()
      ctx.onHeroUpdated(heroId)
      if (isExclusive) {
        ctx.showMessage(`器灵认主！佩带本命神兵【${detail.name}】`)
      } else {
        ctx.showMessage(`已佩带【${detail.name}】`)
      }
    })
  }

  if (showForgeExclusiveBtn && hero) {
    const forgeBtnY = panelH - 72
    const forgeBtn = createInkButton(
      scene,
      Math.round(panelW / 2),
      forgeBtnY,
      256,
      30,
      '🔥 前往蒲元铸剑锻造本命神兵',
      {
        fill: InkColor.cinnabar,
        hoverFill: 0xb2362e,
        textColor: InkText.paper,
        fontSize: 13,
        stroke: 0xa0782f,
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
    popup.add(forgeBtn)
  }

  const closeBtn = createInkButton(scene, Math.round(panelW / 2), panelH - 30, 96, 30, '关闭', {
    fill: InkColor.paperDeep,
    hoverFill: 0xc5b795,
    textColor: InkText.ink,
    fontSize: 14,
    onClick: closePopup
  })
  popup.add(closeBtn)
}
