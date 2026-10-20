import Phaser from 'phaser'
import { getSkill } from '@/data/skills'
import { SoundFX } from '@/effects/SoundFX'
import { Hero, WuXing, WuXingGeneratedBy } from '@/types'
import { artifacts } from '@/data/equipment'
import { getHeroConfig } from '@/data/heroes'
import {
  InkColor,
  InkText,
  INK_WUXING,
  inkText,
  inkRule,
  createInkButton,
  createInkDialog,
  drawPracticeDummy
} from '@/ui/InkTheme'
import { HeroDialogContext } from './HeroCultivationDialogs'

export type SkillDetailFocus =
  | 'active'
  | 'passive'
  | 'sameResonance'
  | 'trait3'
  | 'genResonance'
  | 'ultimate'

export interface SkillEvolutionState {
  currentStage: 1 | 2 | 3 | 4
  isExclusiveEquipped: boolean
  hasSameResonance: boolean
  hasGenResonance: boolean
  hasGemResonance: boolean
  hasStar3Trait: boolean
  ultUnlocked: boolean
  artShortName: string
  traitShortName: string
  ultShortName: string
  exclusiveArtifactCfg: any
  resCfg: any
  bottomY: number
}

/**
 * 渲染第三区上半部：水墨经脉【技能进化路线图】
 */
export function renderSkillEvolutionMap(
  ctx: HeroDialogContext,
  panel: Phaser.GameObjects.Container,
  hero: Hero,
  y: number,
  contentWidth: number,
  onSelectNode: (focus: SkillDetailFocus) => void
): SkillEvolutionState {
  const { scene, equipmentManager } = ctx
  const cfg = getHeroConfig(hero.id)
  const wxTheme = INK_WUXING[hero.wuXing]
  const heroEquip = equipmentManager.getHeroEquipment(hero.id)
  const artifactInst = heroEquip.artifact
  const evo = artifactInst
    ? equipmentManager.getArtifactEvolutionStage(artifactInst.instanceId)
    : null
  const isExclusiveEquipped = Boolean(
    artifactInst &&
      equipmentManager.isExclusiveForHero(artifactInst.instanceId, hero.id, hero.name)
  )
  const hasSameResonance = Boolean(isExclusiveEquipped && hero.star >= 2 && evo?.sameGem)
  const hasGenResonance = Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.generatingGem)
  const hasGemResonance = hasSameResonance || hasGenResonance
  const hasStar3Trait = hero.star >= 3
  const ultUnlocked = Boolean(
    isExclusiveEquipped && hero.star >= 5 && evo?.hasDualLv5Ultimate
  )

  const currentStage: 1 | 2 | 3 | 4 = ultUnlocked
    ? 4
    : hasGemResonance
      ? 3
      : isExclusiveEquipped
        ? 2
        : 1

  const exclusiveArtifactCfg = artifacts.find(
    (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
  ) as any
  const resCfg = exclusiveArtifactCfg?.exclusiveResonance

  const mapX = 24
  const mapY = y + 3
  const mapW = contentWidth
  const mapH = 144

  const mapGfx = scene.add.graphics()
  mapGfx.fillStyle(0xe8dfc8, 0.92)
  mapGfx.fillRoundedRect(mapX, mapY, mapW, mapH, 6)
  mapGfx.lineStyle(1.5, 0xa08b65, 0.85)
  mapGfx.strokeRoundedRect(mapX, mapY, mapW, mapH, 6)
  mapGfx.lineStyle(1, 0xc4b596, 0.55)
  mapGfx.strokeRoundedRect(mapX + 5, mapY + 5, mapW - 10, mapH - 10, 4)

  const n1Box = { left: mapX + 14, right: mapX + 158, cy: mapY + 72, h: 48 }
  const n2Box = { left: mapX + 192, right: mapX + 356, cy: mapY + 72, h: 48 }
  const n3TopBox = { left: mapX + 396, right: mapX + 572, cy: mapY + 26, h: 36 }
  const n3MidBox = { left: mapX + 396, right: mapX + 572, cy: mapY + 72, h: 36 }
  const n3BotBox = { left: mapX + 396, right: mapX + 572, cy: mapY + 118, h: 36 }
  const n4Box = { left: mapX + 612, right: mapX + 786, cy: mapY + 72, h: 54 }

  const drawCorridorLine = (
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    active: boolean
  ) => {
    const midX = Math.round((fromX + toX) / 2)
    if (active) {
      mapGfx.lineStyle(5, 0xd4af37, 0.28)
      mapGfx.beginPath()
      mapGfx.moveTo(fromX, fromY)
      mapGfx.lineTo(midX, fromY)
      mapGfx.lineTo(midX, toY)
      mapGfx.lineTo(toX, toY)
      mapGfx.strokePath()
      mapGfx.lineStyle(2.2, InkColor.cinnabar, 0.95)
    } else {
      mapGfx.lineStyle(1.5, 0x9e927c, 0.55)
    }
    mapGfx.beginPath()
    mapGfx.moveTo(fromX, fromY)
    mapGfx.lineTo(midX, fromY)
    mapGfx.lineTo(midX, toY)
    mapGfx.lineTo(toX, toY)
    mapGfx.strokePath()

    mapGfx.fillStyle(active ? InkColor.cinnabar : 0x9e927c, active ? 0.95 : 0.6)
    mapGfx.fillCircle(toX - 4, toY, 3)
  }

  drawCorridorLine(n1Box.right, n1Box.cy, n2Box.left, n2Box.cy, isExclusiveEquipped)
  drawCorridorLine(n2Box.right, n2Box.cy, n3TopBox.left, n3TopBox.cy, hasSameResonance)
  drawCorridorLine(n2Box.right, n2Box.cy, n3MidBox.left, n3MidBox.cy, hasStar3Trait)
  drawCorridorLine(n2Box.right, n2Box.cy, n3BotBox.left, n3BotBox.cy, hasGenResonance)
  drawCorridorLine(n3TopBox.right, n3TopBox.cy, n4Box.left, n4Box.cy, ultUnlocked)
  drawCorridorLine(n3MidBox.right, n3MidBox.cy, n4Box.left, n4Box.cy, ultUnlocked)
  drawCorridorLine(n3BotBox.right, n3BotBox.cy, n4Box.left, n4Box.cy, ultUnlocked)

  panel.add(mapGfx)

  const renderPlaqueNode = (opts: {
    box: { left: number; right: number; cy: number; h: number }
    sealChar: string
    title: string
    sub: string
    unlocked: boolean
    isCurrentTier?: boolean
    isGrand?: boolean
    accentColor: number
    onClick: () => void
  }) => {
    const { left, right, cy, h } = opts.box
    const w = right - left
    const top = Math.round(cy - h / 2)
    const nodeGfx = scene.add.graphics()

    const fillCol = opts.unlocked
      ? opts.isGrand
        ? 0xf4e4c1
        : 0xf7f1e1
      : 0xdfd5c0
    const strokeCol = opts.isCurrentTier
      ? InkColor.cinnabar
      : opts.unlocked
        ? opts.accentColor
        : 0xa69b86

    if (opts.isCurrentTier) {
      nodeGfx.fillStyle(0xd4af37, 0.22)
      nodeGfx.fillRoundedRect(left - 3, top - 3, w + 6, h + 6, 8)
    }

    nodeGfx.fillStyle(fillCol, 0.98)
    nodeGfx.fillRoundedRect(left, top, w, h, 6)
    nodeGfx.lineStyle(opts.isCurrentTier ? 2 : 1.2, strokeCol, 1)
    nodeGfx.strokeRoundedRect(left, top, w, h, 6)

    const r = h <= 36 ? 13 : opts.isGrand ? 17 : 15
    const sealX = left + r + 7
    nodeGfx.fillStyle(
      opts.unlocked ? (opts.isGrand ? 0x8c231c : 0xefe5ce) : 0xd3c8b2,
      1
    )
    nodeGfx.fillCircle(sealX, cy, r)
    nodeGfx.lineStyle(opts.unlocked ? 1.8 : 1, strokeCol, 1)
    nodeGfx.strokeCircle(sealX, cy, r)
    panel.add(nodeGfx)

    panel.add(
      inkText(scene, sealX, cy, opts.sealChar, {
        size: h <= 36 ? 12 : opts.isGrand ? 15 : 14,
        color: opts.unlocked
          ? opts.isGrand
            ? '#fff6d6'
            : InkText.cinnabar
          : InkText.faint,
        bold: true,
        originX: 0.5
      })
    )

    const textX = sealX + r + 7
    const lineOffset = h <= 36 ? 7 : 9
    panel.add(
      inkText(scene, textX, cy - lineOffset, opts.title, {
        size: h <= 36 ? 12 : 13,
        color: opts.unlocked ? InkText.strong : InkText.wash,
        bold: true
      })
    )
    panel.add(
      inkText(scene, textX, cy + lineOffset, opts.sub, {
        size: 12,
        color: opts.unlocked ? InkText.green : '#a66300',
        bold: opts.unlocked
      })
    )

    if (opts.isCurrentTier) {
      const badgeW = 36
      const badgeH = 16
      const bx = Math.round(right - badgeW / 2 - 4)
      const by = Math.round(top + badgeH / 2 + 3)
      const curTag = scene.add.rectangle(bx, by, badgeW, badgeH, InkColor.cinnabar, 1)
      panel.add(curTag)
      panel.add(
        inkText(scene, bx, by, '当前', {
          size: 12,
          color: '#fff8e7',
          bold: true,
          originX: 0.5
        })
      )
    }

    const hitZone = scene.add.rectangle(Math.round(left + w / 2), cy, w, h, 0x000000, 0.001)
    hitZone.setInteractive({ useHandCursor: true })
    hitZone.on('pointerdown', () => {
      SoundFX.stamp(0.2)
      opts.onClick()
    })
    panel.add(hitZone)
  }

  const artShortName = (exclusiveArtifactCfg?.name || '本命神兵').slice(0, 5)
  const traitShortName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '').slice(0, 5)
  const ultShortName = (resCfg?.ultimateName || '圣兽终极大招').slice(0, 6)

  renderPlaqueNode({
    box: n1Box,
    sealChar: '初',
    title: '原始战法',
    sub: '✓ 1★默认激活',
    unlocked: true,
    isCurrentTier: currentStage === 1,
    accentColor: wxTheme.border,
    onClick: () => onSelectNode('active')
  })

  renderPlaqueNode({
    box: n2Box,
    sealChar: '器',
    title: '神兵技觉醒',
    sub: isExclusiveEquipped ? `✓ 已佩${artShortName}` : `佩【${artShortName}】`,
    unlocked: isExclusiveEquipped,
    isCurrentTier: currentStage === 2,
    accentColor: InkColor.cinnabar,
    onClick: () => onSelectNode('active')
  })

  renderPlaqueNode({
    box: n3TopBox,
    sealChar: '同',
    title: '2★同源共鸣',
    sub: hasSameResonance ? `✓ Lv.${evo?.sameGem?.level}同源宝石` : '需2★+嵌同源石',
    unlocked: hasSameResonance,
    isCurrentTier: currentStage === 3 && hasSameResonance,
    accentColor: InkColor.cinnabar,
    onClick: () => onSelectNode('sameResonance')
  })

  renderPlaqueNode({
    box: n3MidBox,
    sealChar: '魂',
    title: '3★本命特质',
    sub: hasStar3Trait ? `✓ ${traitShortName}` : '需3★',
    unlocked: hasStar3Trait,
    accentColor: 0x8e24aa,
    onClick: () => onSelectNode('trait3')
  })

  renderPlaqueNode({
    box: n3BotBox,
    sealChar: '生',
    title: '4★相生共鸣',
    sub: hasGenResonance ? `✓ Lv.${evo?.generatingGem?.level}相生宝石` : '需4★+嵌相生石',
    unlocked: hasGenResonance,
    isCurrentTier: currentStage === 3 && !hasSameResonance && hasGenResonance,
    accentColor: 0x0277bd,
    onClick: () => onSelectNode('genResonance')
  })

  renderPlaqueNode({
    box: n4Box,
    sealChar: '極',
    title: ultShortName,
    sub: ultUnlocked ? '🐉 圣兽法相已成' : '需5★+双Lv.5石',
    unlocked: ultUnlocked,
    isCurrentTier: currentStage === 4,
    isGrand: true,
    accentColor: 0xd4af37,
    onClick: () => onSelectNode('ultimate')
  })

  return {
    currentStage,
    isExclusiveEquipped,
    hasSameResonance,
    hasGenResonance,
    hasGemResonance,
    hasStar3Trait,
    ultUnlocked,
    artShortName,
    traitShortName,
    ultShortName,
    exclusiveArtifactCfg,
    resCfg,
    bottomY: mapY + mapH
  }
}

/**
 * 按需弹窗：战法与特质详解（支持一键切换查看 主动战法 / 基础被动 / 2★同源共鸣 / 3★本命特质 / 4★相生共鸣 / 5★圣兽大招）
 */
export function showSkillDetailDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  initialFocus: SkillDetailFocus
): void {
  const { scene, equipmentManager } = ctx
  const dialogW = 680
  const dialogH = 400
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2
  })
  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  let currentFocus = initialFocus
  const contentGroup = scene.add.container(0, 0)
  panel.add(contentGroup)

  const cfg = getHeroConfig(hero.id)
  const heroEquip = equipmentManager.getHeroEquipment(hero.id)
  const artifactInst = heroEquip.artifact
  const evo = artifactInst
    ? equipmentManager.getArtifactEvolutionStage(artifactInst.instanceId)
    : null
  const isExclusiveEquipped = Boolean(
    artifactInst &&
      equipmentManager.isExclusiveForHero(artifactInst.instanceId, hero.id, hero.name)
  )
  const exclusiveArtifactCfg = artifacts.find(
    (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
  ) as any
  const resCfg = exclusiveArtifactCfg?.exclusiveResonance
  const reqWuXing = (exclusiveArtifactCfg?.gemSocket?.requiredWuXing || hero.wuXing) as WuXing
  const genWuXing = WuXingGeneratedBy[reqWuXing]
  const activeSkill = getSkill(hero.activeSkillId) as any
  const passiveSkill = getSkill(hero.passiveSkillId) as any
  const ultUnlocked = Boolean(
    isExclusiveEquipped && hero.star >= 5 && evo?.hasDualLv5Ultimate
  )

  const renderView = () => {
    contentGroup.removeAll(true)

    contentGroup.add(
      inkText(scene, Math.round(dialogW / 2), 26, `【📜 ${hero.name} · 战法与特质详解】`, {
        size: 19,
        color: InkText.strong,
        bold: true,
        originX: 0.5
      })
    )

    const tabs: {
      key: SkillDetailFocus
      label: string
    }[] = [
      { key: 'active', label: '主动战法' },
      { key: 'passive', label: '基础被动' },
      { key: 'sameResonance', label: '2★同源共鸣' },
      { key: 'trait3', label: '3★本命特质' },
      { key: 'genResonance', label: '4★相生共鸣' },
      { key: 'ultimate', label: '5★圣兽大招' }
    ]

    tabs.forEach((t, idx) => {
      const active = currentFocus === t.key
      const btn = createInkButton(scene, 75 + idx * 106, 62, 98, 28, t.label, {
        fill: active ? InkColor.cinnabar : InkColor.paperDeep,
        hoverFill: active ? 0xb2362e : InkColor.paper,
        textColor: active ? InkText.paper : InkText.ink,
        fontSize: 13,
        stroke: active ? InkColor.cinnabar : InkColor.inkFaint,
        onClick: () => {
          currentFocus = t.key
          renderView()
        }
      })
      contentGroup.add(btn)
    })

    const bodyBg = scene.add.rectangle(
      Math.round(dialogW / 2),
      216,
      dialogW - 44,
      240,
      InkColor.paperDeep,
      0.75
    )
    bodyBg.setStrokeStyle(1, InkColor.inkFaint, 0.6)
    contentGroup.add(bodyBg)

    if (currentFocus === 'active') {
      contentGroup.add(
        inkText(
          scene,
          38,
          114,
          `【原始主动战法】${activeSkill?.name || '主动战法'}  （冷却：${activeSkill?.cooldown || 8}s）`,
          {
            size: 14,
            color: InkText.strong,
            bold: true
          }
        )
      )
      contentGroup.add(
        inkText(scene, 38, 134, activeSkill?.description || '', {
          size: 13,
          color: InkText.ink,
          originX: 0,
          originY: 0,
          wrapWidth: dialogW - 76
        })
      )

      inkRule(scene, contentGroup, 38, 198, dialogW - 76, 0.35)

      contentGroup.add(
        inkText(
          scene,
          38,
          218,
          `【本命神兵进化】佩带《${exclusiveArtifactCfg?.name || '本命神兵'}》（${isExclusiveEquipped ? '✓ 当前已生效' : '○ 尚未佩带'}）`,
          {
            size: 14,
            color: isExclusiveEquipped ? InkText.cinnabar : InkText.wash,
            bold: true
          }
        )
      )
      contentGroup.add(
        inkText(scene, 38, 238, resCfg?.evolvedSkillDesc || '佩带本命神兵后主动战法形态质变', {
          size: 13,
          color: isExclusiveEquipped ? InkText.strong : InkText.ink,
          originX: 0,
          originY: 0,
          wrapWidth: dialogW - 76
        })
      )
    } else if (currentFocus === 'passive') {
      contentGroup.add(
        inkText(scene, 38, 120, `【基础被动】${passiveSkill?.name || '名将武魂'}（✓ 常驻生效）`, {
          size: 15,
          color: InkText.strong,
          bold: true
        })
      )
      contentGroup.add(
        inkText(scene, 38, 148, passiveSkill?.description || '', {
          size: 13,
          color: InkText.ink,
          originX: 0,
          originY: 0,
          wrapWidth: dialogW - 76
        })
      )
    } else if (currentFocus === 'sameResonance' || currentFocus === 'genResonance') {
      const isSame = currentFocus === 'sameResonance'
      const reqStar = isSame ? 2 : 4
      const slotWx = isSame ? reqWuXing : genWuXing
      const curGem = isSame ? evo?.sameGem : evo?.generatingGem
      const isUnlocked = isExclusiveEquipped && hero.star >= reqStar && Boolean(curGem)
      const descs: Record<number, string> =
        (isSame ? resCfg?.sameLevelDescs : resCfg?.generatingLevelDescs) || {}

      const statusStr = isUnlocked
        ? `✓ 已激活（当前镶嵌：Lv.${curGem?.level} ${INK_WUXING[slotWx].label}系宝石）`
        : `🔒 需佩带《${exclusiveArtifactCfg?.name || '本命神兵'}》+ 升至 ${reqStar}★ + 镶嵌【${INK_WUXING[slotWx].label}】系宝石`

      contentGroup.add(
        inkText(
          scene,
          38,
          114,
          `【${reqStar}★ ${isSame ? '同源' : '相生'}灵石共鸣】  ${statusStr}`,
          {
            size: 14,
            color: isUnlocked ? InkText.cinnabar : InkText.wash,
            bold: true
          }
        )
      )

      for (let lv = 1; lv <= 5; lv++) {
        const lineTxt = descs[lv] || descs[lv - 1]
        if (!lineTxt) continue
        const ly = 140 + (lv - 1) * 38
        const isCur = isUnlocked && curGem?.level === lv
        contentGroup.add(
          inkText(scene, 38, ly, `${isCur ? '▶ ' : '• '}${lineTxt}`, {
            size: 12,
            color: isCur ? InkText.cinnabar : InkText.ink,
            bold: isCur,
            originX: 0,
            originY: 0,
            wrapWidth: dialogW - 76
          })
        )
      }
    } else if (currentFocus === 'trait3') {
      const unlocked = hero.star >= 3
      contentGroup.add(
        inkText(
          scene,
          38,
          120,
          `【3★ 三国本命特质】${cfg?.star3TraitName || ''}（${unlocked ? '✓ 已觉醒' : '🔒 需 3★ 觉醒'}）`,
          {
            size: 15,
            color: unlocked ? InkText.cinnabar : InkText.wash,
            bold: true
          }
        )
      )
      contentGroup.add(
        inkText(scene, 38, 148, cfg?.star3TraitDesc || '', {
          size: 13,
          color: InkText.ink,
          originX: 0,
          originY: 0,
          wrapWidth: dialogW - 76
        })
      )
    } else {
      contentGroup.add(
        inkText(
          scene,
          38,
          116,
          `【5★ 圣兽终极大招】${resCfg?.ultimateName || '五行法相'}（${ultUnlocked ? '🐉 已觉醒' : '🔒 待觉醒'}）`,
          {
            size: 15,
            color: ultUnlocked ? InkText.cinnabar : InkText.gold,
            bold: true
          }
        )
      )
      contentGroup.add(
        inkText(
          scene,
          38,
          142,
          `觉醒条件：${isExclusiveEquipped ? '✓' : '○'} 佩带《${exclusiveArtifactCfg?.name || '本命神兵'}》   |   ${hero.star >= 5 ? '✓' : '○'} 将星达 5★   |   ${evo?.hasDualLv5Ultimate ? '✓' : '○'} 双槽镶嵌 Lv.5 灵石`,
          {
            size: 12,
            color: InkText.wash,
            bold: true
          }
        )
      )
      contentGroup.add(
        inkText(scene, 38, 170, resCfg?.level5UltimateDesc || resCfg?.ultimateDesc || '', {
          size: 13,
          color: InkText.ink,
          originX: 0,
          originY: 0,
          wrapWidth: dialogW - 76
        })
      )
    }

    const sandboxBtn = createInkButton(
      scene,
      Math.round(dialogW / 2 - 74),
      dialogH - 26,
      136,
      28,
      '⚔️ 四阶技能演武',
      {
        fill: InkColor.cinnabar,
        hoverFill: 0xb2362e,
        textColor: InkText.paper,
        fontSize: 12,
        onClick: () => {
          closeAll()
          showSkillSandboxDialog(ctx, hero)
        }
      }
    )
    const closeBtn = createInkButton(
      scene,
      Math.round(dialogW / 2 + 74),
      dialogH - 26,
      108,
      28,
      '关闭详解',
      {
        fill: InkColor.paperDeep,
        hoverFill: InkColor.paper,
        textColor: InkText.ink,
        fontSize: 12,
        onClick: closeAll
      }
    )
    contentGroup.add([sandboxBtn, closeBtn])
  }

  renderView()
}

/**
 * 弹窗：四阶技能实时演武沙盒（原【水墨博物志·名将录】核心亮点融入【武将】页）
 */
export function showSkillSandboxDialog(ctx: HeroDialogContext, hero: Hero): void {
  const { scene } = ctx
  const dialogW = 620
  const dialogH = 420
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: 0xa0782f,
    strokeWidth: 2
  })
  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  const wx = INK_WUXING[hero.wuXing]
  const heroSkillName = getSkill(hero.activeSkillId)?.name || '本命战法'
  const beastTitles: Record<string, string> = {
    hero_guanyu: '🐉 东方青龙法相 · 青龙啸天',
    hero_huangzhong: '🦅 南方朱雀法相 · 九日连珠',
    hero_zhangfei: '⛰️ 中土玄岳法相 · 万夫莫开',
    hero_machao: '🐅 西方白虎法相 · 万骑奔雷',
    hero_zhaoyun: '🐢 北方玄武法相 · 龙胆惊鸿'
  }

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const renderSandbox = () => {
    dynamicGroup.removeAll(true)
    const sandboxTier = ctx.getSandboxTier()

    dynamicGroup.add(
      inkText(scene, Math.round(dialogW / 2), 26, `【⚔️ ${hero.name} · 四阶技能进化演武场】`, {
        size: 20,
        color: InkText.strong,
        bold: true,
        originX: 0.5
      })
    )

    const tierBtns: { tier: 1 | 2 | 3 | 4; label: string }[] = [
      { tier: 1, label: '① 原始技能' },
      { tier: 2, label: '② +本命神兵' },
      { tier: 3, label: '③ +双槽灵石' },
      { tier: 4, label: '④ 🐉 双Lv.5大招' }
    ]

    tierBtns.forEach((tb, idx) => {
      const active = sandboxTier === tb.tier
      const bx = 92 + idx * 145
      const btn = createInkButton(scene, bx, 64, 134, 30, tb.label, {
        fill: active ? InkColor.cinnabar : InkColor.paperDeep,
        hoverFill: active ? 0xb53a32 : InkColor.paperPanel,
        textColor: active ? '#ffffff' : InkText.ink,
        fontSize: 12,
        stroke: active ? 0xd4af37 : InkColor.inkFaint,
        onClick: () => {
          SoundFX.stamp(0.2)
          ctx.setSandboxTier(tb.tier)
          renderSandbox()
        }
      })
      dynamicGroup.add(btn)
    })

    const sbW = 556
    const sbH = 210
    const sbX = Math.round(dialogW / 2)
    const sbY = 200

    const sbBg = scene.add.rectangle(sbX, sbY, sbW, sbH, 0x1e1b16, 0.94)
    sbBg.setStrokeStyle(2, 0xc89b3c, 0.95)
    dynamicGroup.add(sbBg)

    const sbInner = scene.add.container(sbX, sbY)
    dynamicGroup.add(sbInner)

    const gridG = scene.add.graphics()
    gridG.lineStyle(1, 0xd4af37, 0.18)
    gridG.strokeCircle(-130, 8, 44)
    gridG.lineBetween(-220, 8, 220, 8)
    sbInner.add(gridG)

    const heroDummyX = -130
    const heroDummyY = 8
    if (sandboxTier >= 2) {
      const goldRing = scene.add.graphics()
      goldRing.lineStyle(2.2, 0xffd700, 0.92)
      goldRing.strokeCircle(heroDummyX, heroDummyY, 30)
      goldRing.lineStyle(1.2, wx.border, 0.75)
      goldRing.strokeCircle(heroDummyX, heroDummyY, 36)
      sbInner.add(goldRing)
    }

    const heroToken = scene.add.circle(heroDummyX, heroDummyY, 22, wx.fill, 1)
    heroToken.setStrokeStyle(2, 0xffffff, 0.9)
    const heroTokTxt = inkText(scene, heroDummyX, heroDummyY, hero.name[0], {
      size: 16,
      color: '#ffffff',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    sbInner.add([heroToken, heroTokTxt])

    if (sandboxTier >= 3) {
      const orb1 = scene.add.circle(heroDummyX - 28, heroDummyY - 16, 6, wx.border, 1)
      const orb2 = scene.add.circle(heroDummyX + 28, heroDummyY + 16, 6, 0xffd700, 1)
      sbInner.add([orb1, orb2])
    }

    const targetX = 130
    const targetY = 8
    drawPracticeDummy(scene, sbInner, targetX, targetY)

    const fxG = scene.add.graphics()
    sbInner.add(fxG)
    const tierColor =
      sandboxTier === 1
        ? 0xb0bec5
        : sandboxTier === 2
          ? wx.border
          : sandboxTier === 3
            ? 0xffb300
            : 0xff5252
    fxG.lineStyle(sandboxTier * 1.5 + 2, tierColor, 0.92)
    fxG.beginPath()
    fxG.moveTo(heroDummyX + 22, heroDummyY)
    fxG.lineTo(targetX - 18, targetY)
    fxG.strokePath()
    fxG.fillStyle(tierColor, 0.35)
    fxG.fillCircle(targetX, targetY, 20 + sandboxTier * 8)

    const tierLabels: Record<1 | 2 | 3 | 4, string> = {
      1: `① 原始技能：【${heroSkillName}】基础水墨气劲`,
      2: `② +本命神兵：脚底常驻器灵金环 + 八卦阵技能质变`,
      3: `③ +同源&相生灵石：双色护体灵魄环绕 + 三才共鸣流光`,
      4: `④ 终极大招：0.35s 暗场聚焦 + 名将诗号卷轴 + ${beastTitles[hero.id] || '圣兽法相'}`
    }
    sbInner.add(
      inkText(scene, 0, Math.round(-sbH / 2 + 20), tierLabels[sandboxTier], {
        size: 13,
        color: '#ffe082',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    if (sandboxTier === 4) {
      const scrollBanner = scene.add.rectangle(0, 72, sbW - 40, 30, 0x8e1e16, 0.95)
      scrollBanner.setStrokeStyle(1.2, 0xffd700)
      const scrollTxt = inkText(
        scene,
        0,
        72,
        `📜 诗号切入 · ${beastTitles[hero.id] || '五行圣兽法相降临'}`,
        {
          size: 13,
          color: '#fff8e1',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }
      )
      sbInner.add([scrollBanner, scrollTxt])
    }

    const closeBtn = createInkButton(scene, Math.round(dialogW / 2), dialogH - 32, 128, 34, '关闭演武', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 13,
      onClick: closeAll
    })
    dynamicGroup.add(closeBtn)
  }

  renderSandbox()
}
