import Phaser from 'phaser'
import {
  Hero,
  RarityNames,
  Rarity,
  WuXing,
  Gem
} from '@/types'
import { EquipmentInstance, EquipmentManager } from '@/core/equipment/EquipmentManager'
import { getGemName } from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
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
    onClose: () => closeAll()
  })

  closeAll = () => {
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
    Math.round(dialogW / 2 - 74),
    dialogH - 26,
    158,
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

  const closeBtn = createInkButton(scene, Math.round(dialogW / 2 + 84), dialogH - 26, 96, 30, '关闭', {
    fill: 0xf1ece0,
    hoverFill: 0xfcf9f2,
    textColor: '#1f1b16',
    fontSize: 12,
    stroke: InkColor.inkFaint,
    onClick: closeAll
  })
  panel.add([synthBtn, closeBtn])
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
    Math.round(dialogW / 2 - 68),
    dialogH - 30,
    jumpBtnW,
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

  const closeBtn = createInkButton(
    scene,
    Math.round(dialogW / 2 + 104),
    dialogH - 30,
    102,
    32,
    '知道了',
    {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closeAll
    }
  )
  panel.add([goEquipBtn, closeBtn])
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
  const unequipped = equipmentManager.getUnequippedEquipment().filter((e) => e.type === type)
  const hero = ctx.getHero(heroId)

  const ownedArtifacts = equipmentManager.getEquipmentByType('artifact')
  const isExclusiveForged = Boolean(
    hero &&
      ownedArtifacts.some((inst) =>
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

  const panelW = 500
  const rowGap = 46
  const pageSize = 6
  const totalPages = Math.max(1, Math.ceil(unequipped.length / pageSize))
  let curPage = 0
  const visibleCount = Math.min(unequipped.length, pageSize)
  const pagerH = totalPages > 1 ? 32 : 0
  const extraForgeRow = showForgeExclusiveBtn ? 44 : 0
  const listRowsH = visibleCount > 0 ? visibleCount * rowGap : 52
  const panelH = Math.min(110 + listRowsH + pagerH + extraForgeRow + 44, 520)

  let closePopup = () => {}
  const { overlay, panel: popup } = createInkDialog(scene, panelW, panelH, {
    fill: InkColor.paper,
    stroke: InkColor.ink,
    strokeWidth: 2,
    radius: InkRadius.md,
    overlayAlpha: 0.52,
    onClose: () => closePopup()
  })

  closePopup = () => {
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
  popup.add(
    inkText(
      scene,
      52,
      26,
      `选择${type === 'weapon' ? '制式兵械' : '本命神兵'}${unequipped.length > 0 ? ` (${unequipped.length})` : ''}`,
      {
        size: 17,
        variant: 'calligraphy',
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      }
    )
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

  const rowsGroup = scene.add.container(0, 0)
  popup.add(rowsGroup)

  const rowsTop = 58
  const renderRowsPage = () => {
    rowsGroup.removeAll(true)
    if (unequipped.length === 0) {
      rowsGroup.add(
        inkText(scene, Math.round(panelW / 2), rowsTop + 24, '当前背包暂无闲置神兵可佩带', {
          size: 13,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      return
    }

    const slice = unequipped.slice(curPage * pageSize, (curPage + 1) * pageSize)
    for (let i = 0; i < slice.length; i++) {
      const equip = slice[i]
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
      const ry = rowsTop + i * rowGap
      const rarityStyle = INK_RARITY[equip.rarity as Rarity]
      const stripeCol = isExclusive ? InkColor.cinnabar : rarityStyle.border

      const rG = scene.add.graphics()
      const drawRow = (hover: boolean) => {
        rG.clear()
        rG.fillStyle(hover ? 0xfffdf8 : 0xfcf9f2, 0.98)
        rG.fillRoundedRect(20, ry, panelW - 40, 40, 5)
        rG.lineStyle(hover ? 1.5 : 1.1, stripeCol, hover ? 0.96 : 0.62)
        rG.strokeRoundedRect(20, ry, panelW - 40, 40, 5)
        rG.fillStyle(stripeCol, 0.94)
        rG.fillRoundedRect(20, ry, 4, 40, { tl: 5, bl: 5, tr: 0, br: 0 })
      }
      drawRow(false)
      rowsGroup.add(rG)

      const midY = ry + 20
      const nameT = inkText(scene, 34, midY, detail.name, {
        size: 14,
        color: isExclusive ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      rowsGroup.add(nameT)
      rowsGroup.add(
        inkText(scene, Math.round(34 + nameT.width + 10), midY, RarityNames[equip.rarity as Rarity], {
          size: 12,
          color: rarityStyle.text,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      if (type === 'artifact') {
        const ownerTag = isExclusive
          ? '本命专属'
          : hasExclusiveConfig
            ? `${detail.exclusiveHero || '他将'}专属`
            : '通用古宝'
        rowsGroup.add(
          inkText(scene, 232, midY, ownerTag, {
            size: 12,
            color: isExclusive ? InkText.cinnabar : '#484236',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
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
        if (detail.bonuses.attackRange) bParts.push(`距+${detail.bonuses.attackRange}`)
      }
      rowsGroup.add(
        inkText(scene, panelW - 30, midY, bParts.join(' · '), {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )

      const hit = scene.add
        .zone(Math.round(panelW / 2), midY, panelW - 40, 40)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => drawRow(true))
      hit.on('pointerout', () => drawRow(false))
      hit.on('pointerdown', () => {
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
      rowsGroup.add(hit)
    }

    if (totalPages > 1) {
      const py = panelH - (showForgeExclusiveBtn ? 106 : 64)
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

  if (showForgeExclusiveBtn && hero) {
    const forgeBtnY = panelH - 70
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
    createInkButton(scene, Math.round(panelW / 2), panelH - 28, 100, 30, '关闭', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: closePopup
    })
  )
}
