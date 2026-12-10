import Phaser from 'phaser'
import { getSkill } from '@/data/skills'
import { SoundFX } from '@/effects/SoundFX'
import { Hero, WuXing, WuXingGenerate, WuXingGeneratedBy } from '@/types'
import { artifacts } from '@/data/equipment'
import { getHeroConfig } from '@/data/heroes'
import {
  WUXING_PALETTE,
  ELEMENT_GENERAL_MAP,
  ELEMENT_STATUS_LIST,
  REACTION_LIST
} from '@/data/mechanics'
import {
  InkColor,
  InkText,
  inkText,
  createInkButton,
  createInkDialog,
  drawPracticeDummy
} from '@/ui/InkTheme'
import {
  HeroDialogContext,
  showStarDestinyDetailDialog
} from './HeroCultivationDialogs'
import { showHeroGemSocketDialog } from './HeroLoadoutDialogs'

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

const HERO_BEAST_INFO: Record<
  string,
  { key: string; beastName: string; skillTitle: string; poem: string }
> = {
  hero_guanyu: {
    key: 'beast_qinglong',
    beastName: '东方青龙法相',
    skillTitle: '《青龙啸天》',
    poem: '青龙偃月惊沧海，一刀断水定荆襄'
  },
  hero_huangzhong: {
    key: 'beast_zhuque',
    beastName: '南方朱雀法相',
    skillTitle: '《九日连珠》',
    poem: '老骥伏枥百步穿，九日连珠焚定军'
  },
  hero_zhangfei: {
    key: 'beast_qilin',
    beastName: '中土玄岳麒麟',
    skillTitle: '《万夫莫开》',
    poem: '燕人张翼德在此，长坂一声万马惊'
  },
  hero_machao: {
    key: 'beast_baihu',
    beastName: '西方白虎法相',
    skillTitle: '《万骑奔雷》',
    poem: '西凉锦马逐雷霆，湛金虎枪破潼关'
  },
  hero_zhaoyun: {
    key: 'beast_xuanwu',
    beastName: '北方玄武法相',
    skillTitle: '《龙胆惊鸿·七进七出》',
    poem: '常山子龙浑身胆，银枪寒芒七进出'
  }
}

/**
 * 渲染技能进化路线图（保留导出供主场景复用）
 */
export function renderSkillEvolutionMap(
  ctx: HeroDialogContext,
  panel: Phaser.GameObjects.Container,
  hero: Hero,
  y: number,
  contentWidth: number,
  onSelectNode: (focus: SkillDetailFocus) => void,
  startX = 22
): SkillEvolutionState {
  const { scene, equipmentManager } = ctx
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

  const mapX = startX
  const mapY = y + 2
  const mapW = contentWidth
  const isStacked = contentWidth < 580
  const mapH = isStacked ? 174 : 136

  const mapGfx = scene.add.graphics()
  mapGfx.fillStyle(0xf1ece0, 0.94)
  mapGfx.fillRoundedRect(mapX, mapY, mapW, mapH, 6)
  mapGfx.lineStyle(1.2, 0x9c8a6b, 0.65)
  mapGfx.strokeRoundedRect(mapX, mapY, mapW, mapH, 6)

  const heroPal = WUXING_PALETTE[hero.wuXing]
  const artShortName = (exclusiveArtifactCfg?.name || '本命神兵').slice(0, 5)
  const traitShortName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '').slice(0, 5)
  const ultShortName = (resCfg?.ultimateName || '圣兽终极大招').slice(0, 6)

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
        ? 0xf8f0dc
        : 0xfcf9f2
      : 0xf6f2e8
    const strokeCol = opts.isCurrentTier
      ? InkColor.cinnabar
      : opts.unlocked
        ? opts.accentColor
        : 0xa69b86

    if (opts.isCurrentTier) {
      nodeGfx.fillStyle(0xc9a342, 0.24)
      nodeGfx.fillRoundedRect(left - 2.5, top - 2.5, w + 5, h + 5, 7)
    }

    nodeGfx.fillStyle(fillCol, 0.98)
    nodeGfx.fillRoundedRect(left, top, w, h, 5)
    nodeGfx.lineStyle(opts.isCurrentTier ? 1.8 : 1.1, strokeCol, 0.95)
    nodeGfx.strokeRoundedRect(left, top, w, h, 5)

    const r = h <= 36 ? 11.5 : opts.isGrand ? 14 : 13
    const sealX = Math.round(left + r + 7)
    nodeGfx.fillStyle(
      opts.unlocked ? (opts.isGrand ? InkColor.cinnabar : opts.accentColor) : 0x7c7466,
      opts.unlocked ? 0.95 : 0.82
    )
    nodeGfx.fillCircle(sealX, cy, r)
    panel.add(nodeGfx)

    panel.add(
      inkText(scene, sealX, cy, opts.sealChar, {
        size: h <= 36 ? 12 : opts.isGrand ? 14 : 13,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5
      })
    )

    const textX = Math.round(sealX + r + 7)
    const lineOffset = h <= 38 ? 8 : 9
    panel.add(
      inkText(scene, textX, cy - lineOffset, opts.title, {
        size: h <= 36 ? 12 : 13,
        color: opts.unlocked ? '#1f1b16' : '#383228',
        bold: true
      })
    )
    panel.add(
      inkText(scene, textX, cy + lineOffset, opts.sub, {
        size: 12,
        color: opts.unlocked ? '#2c5929' : '#78520e',
        bold: true
      })
    )

    if (opts.isCurrentTier) {
      const badgeW = 36
      const badgeH = 16
      const bx = Math.round(right - badgeW / 2 - 4)
      const by = Math.round(top - 1)
      const curG = scene.add.graphics()
      curG.fillStyle(InkColor.cinnabar, 0.98)
      curG.fillRoundedRect(bx - badgeW / 2, by - badgeH / 2, badgeW, badgeH, 3)
      panel.add(curG)
      panel.add(
        inkText(scene, bx, by, '当前', {
          size: 12,
          color: '#fbf7ee',
          bold: true,
          originX: 0.5
        })
      )
    }

    const hitZone = scene.add
      .zone(Math.round(left + w / 2), cy, w, h)
      .setInteractive({ useHandCursor: true })
    hitZone.on('pointerdown', () => {
      SoundFX.stamp(0.2)
      opts.onClick()
    })
    panel.add(hitZone)
  }

  let n1Box: { left: number; right: number; cy: number; h: number }
  let n2Box: { left: number; right: number; cy: number; h: number }
  let n3TopBox: { left: number; right: number; cy: number; h: number }
  let n3MidBox: { left: number; right: number; cy: number; h: number }
  let n3BotBox: { left: number; right: number; cy: number; h: number }
  let n4Box: { left: number; right: number; cy: number; h: number }

  if (isStacked) {
    const padX = 10
    const usableW = mapW - padX * 2
    const row1Gap = 22
    const row1W = Math.floor((usableW - row1Gap) / 2)
    const row1Cy = mapY + 31

    n1Box = { left: mapX + padX, right: mapX + padX + row1W, cy: row1Cy, h: 42 }
    n2Box = {
      left: mapX + padX + row1W + row1Gap,
      right: mapX + padX + usableW,
      cy: row1Cy,
      h: 42
    }

    const row2Gap = 8
    const row2W = Math.floor((usableW - row2Gap * 2) / 3)
    const row2Cy = mapY + 89
    n3TopBox = { left: mapX + padX, right: mapX + padX + row2W, cy: row2Cy, h: 44 }
    n3MidBox = {
      left: mapX + padX + row2W + row2Gap,
      right: mapX + padX + row2W * 2 + row2Gap,
      cy: row2Cy,
      h: 44
    }
    n3BotBox = {
      left: mapX + padX + (row2W + row2Gap) * 2,
      right: mapX + padX + usableW,
      cy: row2Cy,
      h: 44
    }

    const row3Cy = mapY + 144
    n4Box = { left: mapX + padX, right: mapX + padX + usableW, cy: row3Cy, h: 42 }

    mapGfx.lineStyle(isExclusiveEquipped ? 2.2 : 1.4, isExclusiveEquipped ? InkColor.cinnabar : 0x8f8572, 0.9)
    mapGfx.lineBetween(n1Box.right + 2, row1Cy, n2Box.left - 3, row1Cy)
    mapGfx.fillStyle(isExclusiveEquipped ? InkColor.cinnabar : 0x8f8572, 0.95)
    mapGfx.fillTriangle(n2Box.left - 1, row1Cy, n2Box.left - 7, row1Cy - 4, n2Box.left - 7, row1Cy + 4)

    const branchTopY = row1Cy + 21
    const branchMidY = row1Cy + 28
    const branchBotY = row2Cy - 22
    const n2MidX = Math.round((n2Box.left + n2Box.right) / 2)
    const r2Centers = [
      { cx: Math.round((n3TopBox.left + n3TopBox.right) / 2), active: hasSameResonance },
      { cx: Math.round((n3MidBox.left + n3MidBox.right) / 2), active: hasStar3Trait },
      { cx: Math.round((n3BotBox.left + n3BotBox.right) / 2), active: hasGenResonance }
    ]
    r2Centers.forEach((c) => {
      mapGfx.lineStyle(c.active ? 1.9 : 1.1, c.active ? InkColor.cinnabar : 0x9e927c, c.active ? 0.9 : 0.52)
      mapGfx.beginPath()
      mapGfx.moveTo(n2MidX, branchTopY)
      mapGfx.lineTo(n2MidX, branchMidY)
      mapGfx.lineTo(c.cx, branchMidY)
      mapGfx.lineTo(c.cx, branchBotY)
      mapGfx.strokePath()
    })

    const r3TopY = row3Cy - 21
    const r2BotY = row2Cy + 22
    r2Centers.forEach((c) => {
      mapGfx.lineStyle(ultUnlocked ? 1.9 : 1.1, ultUnlocked ? InkColor.cinnabar : 0x9e927c, ultUnlocked ? 0.9 : 0.48)
      mapGfx.lineBetween(c.cx, r2BotY, c.cx, r3TopY)
    })

    panel.add(mapGfx)
  } else {
    const innerPad = 12
    const usableW = mapW - innerPad * 2
    const gap1 = 22
    const gap2 = 24
    const gap3 = 24
    const c1W = Math.round(usableW * 0.19)
    const c2W = Math.round(usableW * 0.215)
    const c3W = Math.round(usableW * 0.255)
    const c4W = usableW - c1W - c2W - c3W - gap1 - gap2 - gap3

    const c1L = mapX + innerPad
    const c2L = c1L + c1W + gap1
    const c3L = c2L + c2W + gap2
    const c4L = c3L + c3W + gap3

    const midCy = mapY + Math.round(mapH / 2)
    n1Box = { left: c1L, right: c1L + c1W, cy: midCy, h: 48 }
    n2Box = { left: c2L, right: c2L + c2W, cy: midCy, h: 48 }
    n3TopBox = { left: c3L, right: c3L + c3W, cy: mapY + 25, h: 34 }
    n3MidBox = { left: c3L, right: c3L + c3W, cy: midCy, h: 34 }
    n3BotBox = { left: c3L, right: c3L + c3W, cy: mapY + mapH - 25, h: 34 }
    n4Box = { left: c4L, right: c4L + c4W, cy: midCy, h: 56 }

    const drawCorridorLine = (
      fromX: number,
      fromY: number,
      toX: number,
      toY: number,
      active: boolean
    ) => {
      const midX = Math.round((fromX + toX) / 2)
      if (active) {
        mapGfx.lineStyle(4.5, 0xc9a342, 0.26)
        mapGfx.beginPath()
        mapGfx.moveTo(fromX, fromY)
        mapGfx.lineTo(midX, fromY)
        mapGfx.lineTo(midX, toY)
        mapGfx.lineTo(toX, toY)
        mapGfx.strokePath()
        mapGfx.lineStyle(2.0, InkColor.cinnabar, 0.94)
      } else {
        mapGfx.lineStyle(1.3, 0x9e927c, 0.5)
      }
      mapGfx.beginPath()
      mapGfx.moveTo(fromX, fromY)
      mapGfx.lineTo(midX, fromY)
      mapGfx.lineTo(midX, toY)
      mapGfx.lineTo(toX, toY)
      mapGfx.strokePath()

      mapGfx.fillStyle(active ? InkColor.cinnabar : 0x9e927c, active ? 0.95 : 0.55)
      mapGfx.fillCircle(toX - 3, toY, 2.8)
    }

    drawCorridorLine(n1Box.right, n1Box.cy, n2Box.left, n2Box.cy, isExclusiveEquipped)
    drawCorridorLine(n2Box.right, n2Box.cy, n3TopBox.left, n3TopBox.cy, hasSameResonance)
    drawCorridorLine(n2Box.right, n2Box.cy, n3MidBox.left, n3MidBox.cy, hasStar3Trait)
    drawCorridorLine(n2Box.right, n2Box.cy, n3BotBox.left, n3BotBox.cy, hasGenResonance)
    drawCorridorLine(n3TopBox.right, n3TopBox.cy, n4Box.left, n4Box.cy, ultUnlocked)
    drawCorridorLine(n3MidBox.right, n3MidBox.cy, n4Box.left, n4Box.cy, ultUnlocked)
    drawCorridorLine(n3BotBox.right, n3BotBox.cy, n4Box.left, n4Box.cy, ultUnlocked)

    panel.add(mapGfx)
  }

  renderPlaqueNode({
    box: n1Box,
    sealChar: '初',
    title: '阶I · 原始战法',
    sub: '1★ 默认激活',
    unlocked: true,
    isCurrentTier: currentStage === 1,
    accentColor: heroPal.color,
    onClick: () => onSelectNode('active')
  })

  renderPlaqueNode({
    box: n2Box,
    sealChar: '器',
    title: '阶II · 神兵觉醒',
    sub: isExclusiveEquipped ? `已佩《${artShortName}》` : `需佩《${artShortName}》`,
    unlocked: isExclusiveEquipped,
    isCurrentTier: currentStage === 2,
    accentColor: InkColor.cinnabar,
    onClick: () => onSelectNode('active')
  })

  renderPlaqueNode({
    box: n3TopBox,
    sealChar: '同',
    title: '2★ 同源共鸣',
    sub: hasSameResonance ? `Lv.${evo?.sameGem?.level} 已激活` : '需2★+同源石',
    unlocked: hasSameResonance,
    isCurrentTier: currentStage === 3 && hasSameResonance,
    accentColor: heroPal.color,
    onClick: () => onSelectNode('sameResonance')
  })

  renderPlaqueNode({
    box: n3MidBox,
    sealChar: '魂',
    title: '3★ 本命特质',
    sub: hasStar3Trait ? traitShortName : '升至 3★ 解锁',
    unlocked: hasStar3Trait,
    accentColor: 0x6b4c7a,
    onClick: () => onSelectNode('trait3')
  })

  renderPlaqueNode({
    box: n3BotBox,
    sealChar: '生',
    title: '4★ 相生共鸣',
    sub: hasGenResonance ? `Lv.${evo?.generatingGem?.level} 已激活` : '需4★+相生石',
    unlocked: hasGenResonance,
    isCurrentTier: currentStage === 3 && !hasSameResonance && hasGenResonance,
    accentColor: 0x295b7a,
    onClick: () => onSelectNode('genResonance')
  })

  renderPlaqueNode({
    box: n4Box,
    sealChar: '极',
    title: isStacked ? `阶IV · 5★ 圣兽终极大招《${ultShortName}》` : ultShortName,
    sub: ultUnlocked
      ? '◆ 圣兽法相已大圆满 · 点击查看完整机制 ▸'
      : isStacked
        ? '需 5★ + 本命神兵双槽 Lv.5 灵石觉醒 · 点击预览 ▸'
        : '需5★+双Lv.5',
    unlocked: ultUnlocked,
    isCurrentTier: currentStage === 4,
    isGrand: true,
    accentColor: 0xa88228,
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
 * 从战法/特质文案提炼 2~3 枚含语义标签的关键数值芯片（杜绝裸数字）
 */
function extractDetailMetricChips(raw: string): string[] {
  const clean = raw.replace(/\s+/g, '')
  const matches = clean.match(
    /【[金水木火土]·[裂湿毒灼重]】|【[金水木火土]生[金水木火土]·[^】]+】|(?:伤害提升至|额外造成|半径扩大|立即缩短|击杀返还|每秒附加|暴击[率伤]?|范围|攻速|冷却|定身|冰封|破甲|易伤|增伤|造成)[+-]?\d+(?:\.\d+)?[%s秒层倍码]?|\d+(?:\.\d+)?%[\u4e00-\u9fa5]{2,5}/g
  )
  if (!matches) return []
  const uniq: string[] = []
  for (const m of matches) {
    const s = m.trim()
    if (s.length >= 3 && s.length <= 12 && /[\u4e00-\u9fa5]/.test(s) && !uniq.includes(s)) {
      uniq.push(s)
      if (uniq.length >= 3) break
    }
  }
  return uniq
}

function renderSkillHeader(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container,
  dialogW: number,
  sealChar: string,
  sealColor: number,
  title: string,
  pills: Array<{ text: string; fill: number; border: number; hex: string }>,
  onClose: () => void
): void {
  const headY = 28
  const g = scene.add.graphics()
  g.fillStyle(sealColor, 0.96)
  g.fillRoundedRect(22, headY - 13, 26, 26, 4)
  g.lineStyle(0.9, 0xf8f3e6, 0.65)
  g.strokeRoundedRect(24.5, headY - 10.5, 21, 21, 2.5)
  g.lineStyle(1, InkColor.inkFaint, 0.25)
  g.lineBetween(22, 48, dialogW - 22, 48)
  parent.add(g)

  parent.add(
    inkText(scene, 35, headY, sealChar, {
      size: 14,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )
  parent.add(
    inkText(scene, 56, headY, title, {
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
      onClick: onClose
    })
  )

  let cursorR = dialogW - 56
  for (let i = pills.length - 1; i >= 0; i--) {
    const p = pills[i]
    const pg = scene.add.graphics()
    const pillTxt = inkText(scene, 0, headY, p.text, {
      size: 12,
      color: p.hex,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const pw = Math.round(pillTxt.width + 16)
    pillTxt.setX(Math.round(cursorR - pw / 2))
    pg.fillStyle(p.fill, 0.96)
    pg.fillRoundedRect(cursorR - pw, headY - 11, pw, 22, 4)
    pg.lineStyle(1, p.border, 0.58)
    pg.strokeRoundedRect(cursorR - pw, headY - 11, pw, 22, 4)
    parent.add([pg, pillTxt])
    cursorR -= pw + 8
  }
}

function renderInlineChips(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container,
  x: number,
  y: number,
  maxRight: number,
  chips: string[],
  accent: number,
  hex: string,
  fill: number
): number {
  if (chips.length === 0) return y
  let cx = x
  for (const label of chips) {
    const g = scene.add.graphics()
    const t = inkText(scene, 0, y + 10, label, {
      size: 12,
      color: hex,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const wChip = Math.round(t.width + 14)
    if (cx + wChip > maxRight) {
      t.destroy()
      g.destroy()
      break
    }
    t.setX(Math.round(cx + wChip / 2))
    g.fillStyle(fill, 0.96)
    g.fillRoundedRect(cx, y, wChip, 20, 4)
    g.lineStyle(0.9, accent, 0.52)
    g.strokeRoundedRect(cx, y, wChip, 20, 4)
    parent.add([g, t])
    cx += wChip + 6
  }
  return y + 26
}

/**
 * 查找某五行的两条相生反应（生我 / 我生）及推荐搭档
 */
const WUXING_HERO_ID_MAP: Record<WuXing, string> = {
  water: 'hero_zhaoyun',
  wood: 'hero_guanyu',
  fire: 'hero_huangzhong',
  earth: 'hero_zhangfei',
  metal: 'hero_machao'
}

function getHeroGeneratingSynergies(heroWuXing: WuXing) {
  const genByWx = WuXingGeneratedBy[heroWuXing]
  const genToWx = WuXingGenerate[heroWuXing]
  const incomingRx = REACTION_LIST.find(
    (r) => r.elements[0] === genByWx && r.elements[1] === heroWuXing
  )
  const outgoingRx = REACTION_LIST.find(
    (r) => r.elements[0] === heroWuXing && r.elements[1] === genToWx
  )
  return [
    {
      role: '生我搭档',
      partnerWx: genByWx,
      partnerHeroId: WUXING_HERO_ID_MAP[genByWx],
      partnerName: ELEMENT_GENERAL_MAP[genByWx].name,
      rxName: incomingRx?.name || `${WUXING_PALETTE[genByWx].char}生${WUXING_PALETTE[heroWuXing].char}`,
      rxSummary: incomingRx?.summary || '触发双向相生化学连锁'
    },
    {
      role: '我生搭档',
      partnerWx: genToWx,
      partnerHeroId: WUXING_HERO_ID_MAP[genToWx],
      partnerName: ELEMENT_GENERAL_MAP[genToWx].name,
      rxName: outgoingRx?.name || `${WUXING_PALETTE[heroWuXing].char}生${WUXING_PALETTE[genToWx].char}`,
      rxSummary: outgoingRx?.summary || '触发双向相生化学连锁'
    }
  ]
}

/**
 * 【战法与特质全解 · 纵轴进化工作台】（V3 结构与交互级重塑）
 * - 左栏：纵向六阶武学进化脉络脊柱（取代扁平 6 页签，一眼贯通全套技能树与当前激活度）
 * - 右栏：
 *   1. 主动战法 → 左右并列「阶Ⅰ 原始 ➔ 阶Ⅱ 神兵质变」对照卡 + 底部相生搭档连携推荐
 *   2. 基础被动 / 3★ 本命特质 → 技能详卡 + 底部五行基础状态与双向相生链路卡（消除大块空白）
 *   3. 2★ 同源 / 4★ 相生 → 顶部可拖动式 Lv.1~5 阶位游标 + 真实灵石图标 + 底部全阶速览表
 *   4. 5★ 圣兽大招 → 暗墨圣兽原画高光展幅 + 三重可点击觉醒核验门 + 直达演武试演
 */
export function showSkillDetailDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  initialFocus: SkillDetailFocus
): void {
  const { scene, equipmentManager } = ctx
  const dialogW = 880
  const dialogH = 524
  let closeHandler = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2,
    closeOnBackdrop: true,
    onClose: () => closeHandler()
  })
  let closed = false
  let onKeyUp: (() => void) | null = null
  let onKeyDown: (() => void) | null = null
  const closeAll = () => {
    if (closed) return
    closed = true
    if (onKeyUp) scene.input?.keyboard?.off('keydown-UP', onKeyUp)
    if (onKeyDown) scene.input?.keyboard?.off('keydown-DOWN', onKeyDown)
    overlay.destroy()
    panel.destroy()
  }
  closeHandler = closeAll

  let currentFocus: SkillDetailFocus = initialFocus
  const FOCUS_ORDER: readonly SkillDetailFocus[] = [
    'active',
    'passive',
    'sameResonance',
    'trait3',
    'genResonance',
    'ultimate'
  ]
  const contentGroup = scene.add.container(0, 0)
  panel.add(contentGroup)

  const cfg = getHeroConfig(hero.id)
  const pal = WUXING_PALETTE[hero.wuXing]
  const heroEquip = equipmentManager.getHeroEquipment(hero.id)
  const artifactInst = heroEquip.artifact
  const evo = artifactInst
    ? equipmentManager.getArtifactEvolutionStage(artifactInst.instanceId, hero.star)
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
  const rawCd = Number(activeSkill?.cooldown || 8)
  const cdSec = rawCd >= 100 ? Number((rawCd / 1000).toFixed(1)) : rawCd
  const beastInfo = HERO_BEAST_INFO[hero.id]

  let previewSameLv = evo?.sameGem?.level || 5
  let previewGenLv = evo?.generatingGem?.level || 5

  const renderView = () => {
    contentGroup.removeAll(true)

    const currentStage: 1 | 2 | 3 | 4 = ultUnlocked
      ? 4
      : Boolean(isExclusiveEquipped && ((hero.star >= 2 && evo?.sameGem) || (hero.star >= 4 && evo?.generatingGem)))
        ? 3
        : isExclusiveEquipped
          ? 2
          : 1

    renderSkillHeader(
      scene,
      contentGroup,
      dialogW,
      '法',
      InkColor.cinnabar,
      `${hero.name} · 战法与特质全解`,
      [
        { text: `${pal.char}系 · 当前 ${hero.star}★`, fill: pal.fill, border: pal.border, hex: pal.hex },
        { text: `战法阶位：阶${['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'][currentStage]}`, fill: 0xf6ece8, border: InkColor.cinnabar, hex: InkText.cinnabar }
      ],
      closeAll
    )

    // ===== 左侧：纵向六阶武学进化脊柱（246×420） =====
    const spineX = 22
    const spineY = 58
    const spineW = 246
    const spineH = 420

    const spineShell = scene.add.graphics()
    spineShell.fillStyle(0xf6f2e8, 0.96)
    spineShell.fillRoundedRect(spineX, spineY, spineW, spineH, 6)
    spineShell.lineStyle(1.1, InkColor.inkFaint, 0.45)
    spineShell.strokeRoundedRect(spineX, spineY, spineW, spineH, 6)
    // 脊柱纵线
    spineShell.lineStyle(2, InkColor.inkFaint, 0.3)
    spineShell.lineBetween(spineX + 30, spineY + 34, spineX + 30, spineY + spineH - 34)
    contentGroup.add(spineShell)

    const hasSame = Boolean(isExclusiveEquipped && hero.star >= 2 && evo?.sameGem)
    const hasGen = Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.generatingGem)
    const hasTrait = hero.star >= 3

    const spineNodes: Array<{
      key: SkillDetailFocus
      seal: string
      title: string
      sub: string
      unlocked: boolean
      accent: number
    }> = [
      {
        key: 'active',
        seal: '初',
        title: '主动战法',
        sub: isExclusiveEquipped ? `已进化 · 冷却 ${cdSec}s` : `原始形态 · 冷却 ${cdSec}s`,
        unlocked: true,
        accent: pal.color
      },
      {
        key: 'passive',
        seal: '魂',
        title: '基础被动',
        sub: `✓ ${passiveSkill?.name || '常驻生效'}`,
        unlocked: true,
        accent: pal.color
      },
      {
        key: 'sameResonance',
        seal: '同',
        title: '2★ 同源共鸣',
        sub: hasSame ? `✓ Lv.${evo?.sameGem?.level} 已激活` : `需 2★ + 嵌${WUXING_PALETTE[reqWuXing].char}石`,
        unlocked: hasSame,
        accent: WUXING_PALETTE[reqWuXing].color
      },
      {
        key: 'trait3',
        seal: '特',
        title: '3★ 本命特质',
        sub: hasTrait
          ? `✓ ${(cfg?.star3TraitName || '').replace(/[【】]/g, '')}`
          : '升至 3★ 觉醒',
        unlocked: hasTrait,
        accent: 0x6b4c7a
      },
      {
        key: 'genResonance',
        seal: '生',
        title: '4★ 相生共鸣',
        sub: hasGen ? `✓ Lv.${evo?.generatingGem?.level} 已激活` : `需 4★ + 嵌${WUXING_PALETTE[genWuXing].char}石`,
        unlocked: hasGen,
        accent: WUXING_PALETTE[genWuXing].color
      },
      {
        key: 'ultimate',
        seal: '极',
        title: '5★ 圣兽大招',
        sub: ultUnlocked ? `✓ ${beastInfo?.skillTitle || '法相大成'}` : '需 5★ + 双 Lv.5',
        unlocked: ultUnlocked,
        accent: InkColor.cinnabar
      }
    ]

    const nH = 60
    const nGap = 8
    const nStartY = spineY + 10
    spineNodes.forEach((nd, idx) => {
      const ny = nStartY + idx * (nH + nGap)
      const active = currentFocus === nd.key
      const nG = scene.add.graphics()
      const drawSpineNode = (hovered: boolean) => {
        nG.clear()
        nG.fillStyle(active || hovered ? 0xfffaf2 : 0xfcf9f2, 0.98)
        nG.fillRoundedRect(spineX + 8, ny, spineW - 16, nH, 5)
        nG.lineStyle(
          active ? 1.7 : hovered ? 1.4 : 1,
          active || hovered ? InkColor.cinnabar : nd.unlocked ? nd.accent : InkColor.inkFaint,
          active || hovered ? 0.95 : 0.45
        )
        nG.strokeRoundedRect(spineX + 8, ny, spineW - 16, nH, 5)
        if (active) {
          nG.fillStyle(InkColor.cinnabar, 0.96)
          nG.fillRoundedRect(spineX + 8, ny, 4, nH, { tl: 5, bl: 5, tr: 0, br: 0 })
        }
        // 脊柱圆印
        nG.fillStyle(active ? InkColor.cinnabar : nd.unlocked ? nd.accent : 0x7c7466, 0.95)
        nG.fillCircle(spineX + 30, ny + Math.round(nH / 2), 14)
      }
      drawSpineNode(false)
      contentGroup.add(nG)

      contentGroup.add(
        inkText(scene, spineX + 30, ny + Math.round(nH / 2), nd.seal, {
          size: 13,
          variant: 'calligraphy',
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      contentGroup.add(
        inkText(scene, spineX + 52, ny + 20, nd.title, {
          size: 13,
          color: active ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      contentGroup.add(
        inkText(scene, spineX + 52, ny + 40, nd.sub, {
          size: 12,
          color: nd.unlocked ? '#2c5929' : '#484236',
          bold: nd.unlocked,
          originX: 0,
          originY: 0.5
        })
      )
      if (active) {
        contentGroup.add(
          inkText(scene, spineX + spineW - 16, ny + Math.round(nH / 2), '▸', {
            size: 13,
            color: InkText.cinnabar,
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )
      }

      const hit = scene.add
        .zone(spineX + Math.round(spineW / 2), ny + Math.round(nH / 2), spineW - 16, nH)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => drawSpineNode(true))
      hit.on('pointerout', () => drawSpineNode(false))
      hit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        currentFocus = nd.key
        renderView()
      })
      contentGroup.add(hit)
    })

    // ===== 右侧：场景化深度工作台（578×420） =====
    const rx = 280
    const ry = 58
    const rw = 578
    const rh = 420
    const synergies = getHeroGeneratingSynergies(hero.wuXing)

    if (currentFocus === 'active') {
      // 左右并列对照：阶Ⅰ 原始战法 ➔ 阶Ⅱ 本命神兵进化
      const compH = 294
      const cardW = 270
      const rightCardX = rx + rw - cardW

      // 左卡：阶Ⅰ 原始
      const lG = scene.add.graphics()
      lG.fillStyle(0xfcf9f2, 0.98)
      lG.fillRoundedRect(rx, ry, cardW, compH, 6)
      lG.lineStyle(1.2, pal.border, 0.58)
      lG.strokeRoundedRect(rx, ry, cardW, compH, 6)
      lG.fillStyle(pal.color, 0.94)
      lG.fillRoundedRect(rx, ry, cardW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      lG.lineStyle(1, InkColor.inkFaint, 0.2)
      lG.lineBetween(rx + 14, ry + 56, rx + cardW - 14, ry + 56)
      contentGroup.add(lG)

      contentGroup.add(
        inkText(scene, rx + 14, ry + 20, '阶Ⅰ · 原始主动战法', {
          size: 12,
          color: pal.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      contentGroup.add(
        inkText(scene, rx + cardW - 14, ry + 20, `冷却 ${cdSec}s`, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
      contentGroup.add(
        inkText(scene, rx + 14, ry + 41, `《${activeSkill?.name || '主动战法'}》`, {
          size: 15,
          variant: 'calligraphy',
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      const rawDesc = (activeSkill?.description || '').replace(/\n/g, ' ').trim()
      const d1Y = renderInlineChips(
        scene,
        contentGroup,
        rx + 14,
        ry + 66,
        rx + cardW - 14,
        extractDetailMetricChips(rawDesc),
        pal.color,
        pal.hex,
        pal.fill
      )
      contentGroup.add(
        inkText(scene, rx + 14, d1Y + 6, rawDesc, {
          size: 13,
          color: '#1f1b16',
          wrapWidth: cardW - 28,
          lineSpacing: 4,
          originX: 0,
          originY: 0
        })
      )
      contentGroup.add(
        inkText(scene, rx + 14, ry + compH - 18, '✓ 1★ 开局即启 · 全阵无门槛', {
          size: 12,
          color: '#2c5929',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      // 中央朱砂质变箭头
      const midX = Math.round(rx + rw / 2)
      const midY = ry + 138
      const arrG = scene.add.graphics()
      arrG.fillStyle(InkColor.cinnabar, 0.96)
      arrG.fillCircle(midX, midY, 15)
      arrG.lineStyle(1.4, 0xf8f3e6, 0.8)
      arrG.strokeCircle(midX, midY, 15)
      contentGroup.add(arrG)
      contentGroup.add(
        inkText(scene, midX, midY, '➔', {
          size: 14,
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      // 右卡：阶Ⅱ 本命神兵进化
      const rG = scene.add.graphics()
      rG.fillStyle(0xfffaf2, 0.99)
      rG.fillRoundedRect(rightCardX, ry, cardW, compH, 6)
      rG.lineStyle(1.5, InkColor.cinnabar, 0.8)
      rG.strokeRoundedRect(rightCardX, ry, cardW, compH, 6)
      rG.fillStyle(InkColor.cinnabar, 0.96)
      rG.fillRoundedRect(rightCardX, ry, cardW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      rG.fillStyle(0x26211b, 0.92)
      rG.fillRoundedRect(rightCardX + 12, ry + 12, 38, 38, 4)
      rG.lineStyle(1, InkColor.cinnabar, 0.72)
      rG.strokeRoundedRect(rightCardX + 12, ry + 12, 38, 38, 4)
      rG.lineStyle(1, InkColor.inkFaint, 0.2)
      rG.lineBetween(rightCardX + 14, ry + 56, rightCardX + cardW - 14, ry + 56)
      contentGroup.add(rG)

      if (exclusiveArtifactCfg?.image && scene.textures.exists(exclusiveArtifactCfg.image)) {
        contentGroup.add(
          scene.add.image(rightCardX + 31, ry + 31, exclusiveArtifactCfg.image).setDisplaySize(34, 34)
        )
      }
      contentGroup.add(
        inkText(scene, rightCardX + 58, ry + 20, '阶Ⅱ · 神兵质变进化', {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      contentGroup.add(
        inkText(scene, rightCardX + 58, ry + 41, `《${exclusiveArtifactCfg?.name || '本命神兵'}》`, {
          size: 14,
          variant: 'calligraphy',
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      const evoDesc = (resCfg?.evolvedSkillDesc || '佩带本命神兵后主动战法形态质变')
        .replace(/\n/g, ' ')
        .trim()
      const d2Y = renderInlineChips(
        scene,
        contentGroup,
        rightCardX + 14,
        ry + 66,
        rightCardX + cardW - 14,
        extractDetailMetricChips(evoDesc),
        InkColor.cinnabar,
        InkText.cinnabar,
        0xf6ece8
      )
      contentGroup.add(
        inkText(scene, rightCardX + 14, d2Y + 6, evoDesc, {
          size: 13,
          color: '#1f1b16',
          wrapWidth: cardW - 28,
          lineSpacing: 4,
          originX: 0,
          originY: 0
        })
      )
      if (isExclusiveEquipped) {
        contentGroup.add(
          inkText(scene, rightCardX + 14, ry + compH - 18, '✓ 本命神兵已佩带 · 形态进化生效', {
            size: 12,
            color: '#2c5929',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
      } else {
        contentGroup.add(
          createInkButton(
            scene,
            Math.round(rightCardX + cardW / 2),
            ry + compH - 22,
            cardW - 28,
            28,
            '前往工坊铸造 / 佩带神兵 ▸',
            {
              fill: InkColor.cinnabar,
              hoverFill: 0xb2362e,
              textColor: '#fbf7ee',
              fontSize: 12,
              stroke: InkColor.cinnabar,
              onClick: () => {
                closeAll()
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

      // 下栏：实战相生连携搭档推荐（114px）
      const synY = ry + compH + 12
      const synH = rh - compH - 12
      const sG = scene.add.graphics()
      sG.fillStyle(0xfcf9f2, 0.98)
      sG.fillRoundedRect(rx, synY, rw, synH, 6)
      sG.lineStyle(1.1, InkColor.inkFaint, 0.45)
      sG.strokeRoundedRect(rx, synY, rw, synH, 6)
      contentGroup.add(sG)

      contentGroup.add(
        inkText(scene, rx + 14, synY + 18, '◆ 实战相生阵脉搭档推荐（紧邻 ≤ 160px 反应威力 +35%）', {
          size: 12,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const pW = Math.floor((rw - 38) / 2)
      synergies.forEach((syn, idx) => {
        const px = rx + 14 + idx * (pW + 10)
        const py = synY + 34
        const ph = synH - 44
        const pPal = WUXING_PALETTE[syn.partnerWx]
        const pg = scene.add.graphics()
        const drawPartner = (hovered: boolean) => {
          pg.clear()
          pg.fillStyle(hovered ? 0xfffdf8 : 0xf6f2e8, 0.98)
          pg.fillRoundedRect(px, py, pW, ph, 5)
          pg.lineStyle(hovered ? 1.5 : 1, hovered ? InkColor.cinnabar : pPal.border, hovered ? 0.92 : 0.55)
          pg.strokeRoundedRect(px, py, pW, ph, 5)
          pg.fillStyle(hovered ? InkColor.cinnabar : pPal.color, 0.94)
          pg.fillRoundedRect(px, py, 4, ph, { tl: 5, bl: 5, tr: 0, br: 0 })
        }
        drawPartner(false)
        contentGroup.add(pg)

        contentGroup.add(
          inkText(scene, px + 14, py + 17, `${syn.role} · ${syn.partnerName}（${pPal.char}）`, {
            size: 12,
            color: pPal.hex,
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        const rxLbl = inkText(scene, px + pW - 10, py + 17, `${syn.rxName.split('【')[0]} ▸`, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        contentGroup.add(rxLbl)
        contentGroup.add(
          inkText(scene, px + 14, py + 34, syn.rxSummary, {
            size: 12,
            color: '#383228',
            wrapWidth: pW - 24,
            lineSpacing: 2,
            originX: 0,
            originY: 0
          })
        )

        const partnerHero = ctx.getHero(syn.partnerHeroId)
        if (partnerHero) {
          const pHit = scene.add
            .zone(Math.round(px + pW / 2), Math.round(py + ph / 2), pW, ph)
            .setInteractive({ useHandCursor: true })
          pHit.on('pointerover', () => {
            drawPartner(true)
            rxLbl.setText('切至该将 ▸')
          })
          pHit.on('pointerout', () => {
            drawPartner(false)
            rxLbl.setText(`${syn.rxName.split('【')[0]} ▸`)
          })
          pHit.on('pointerdown', () => {
            SoundFX.bowSnap(0.2)
            closeAll()
            ctx.selectHero?.(partnerHero.id)
            showSkillDetailDialog(ctx, partnerHero, 'active')
          })
          contentGroup.add(pHit)
        }
      })
    } else if (currentFocus === 'passive' || currentFocus === 'trait3') {
      const isTrait = currentFocus === 'trait3'
      const accent = isTrait ? 0x6b4c7a : pal.color
      const hex = isTrait ? '#4f3566' : pal.hex
      const fill = isTrait ? 0xede7f0 : pal.fill
      const unlocked = isTrait ? hero.star >= 3 : true
      const rawBody = (isTrait ? cfg?.star3TraitDesc : passiveSkill?.description) || ''
      const cleanBody = rawBody.replace(/\n/g, ' ').trim()

      // 上卡：被动 / 本命特质主卡
      const topH = 204
      const tG = scene.add.graphics()
      tG.fillStyle(0xfcf9f2, 0.98)
      tG.fillRoundedRect(rx, ry, rw, topH, 6)
      tG.lineStyle(1.2, accent, 0.58)
      tG.strokeRoundedRect(rx, ry, rw, topH, 6)
      tG.fillStyle(accent, 0.94)
      tG.fillRoundedRect(rx, ry, 4, topH, { tl: 6, bl: 6, tr: 0, br: 0 })
      contentGroup.add(tG)

      const headStr = isTrait
        ? `◆ 3★ 本命特质 · 《${(cfg?.star3TraitName || '专属特质').replace(/[【】]/g, '')}》`
        : `◆ 基础被动 · 《${passiveSkill?.name || '名将武魂'}》`
      contentGroup.add(
        inkText(scene, rx + 18, ry + 24, headStr, {
          size: 15,
          color: hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      contentGroup.add(
        inkText(
          scene,
          rx + rw - 16,
          ry + 24,
          unlocked ? (isTrait ? '✓ 3★ 已觉醒' : '✓ 常驻生效') : '需升至 3★ 觉醒',
          {
            size: 12,
            color: unlocked ? '#2c5929' : '#78520e',
            bold: true,
            originX: 1,
            originY: 0.5
          }
        )
      )
      const descY = renderInlineChips(
        scene,
        contentGroup,
        rx + 18,
        ry + 46,
        rx + rw - 18,
        extractDetailMetricChips(cleanBody),
        accent,
        hex,
        fill
      )
      contentGroup.add(
        inkText(scene, rx + 18, descY + 6, cleanBody, {
          size: 14,
          color: '#1f1b16',
          wrapWidth: rw - 36,
          lineSpacing: 5,
          originX: 0,
          originY: 0
        })
      )

      if (isTrait && !unlocked) {
        contentGroup.add(
          createInkButton(scene, rx + rw - 102, ry + topH - 24, 174, 28, '前往北斗命盘升至 3★ ▸', {
            fill: InkColor.cinnabar,
            hoverFill: 0xb2362e,
            textColor: '#fbf7ee',
            fontSize: 12,
            stroke: InkColor.cinnabar,
            onClick: () => {
              closeAll()
              showStarDestinyDetailDialog(ctx, hero, 2)
            }
          })
        )
      }

      // 下卡：本命五行状态与相生触发闭环（填补旧版大面积留白，给出真正战术价值）
      const botY = ry + topH + 12
      const botH = rh - topH - 12
      const bG = scene.add.graphics()
      bG.fillStyle(0xfcf9f2, 0.98)
      bG.fillRoundedRect(rx, botY, rw, botH, 6)
      bG.lineStyle(1.1, pal.border, 0.5)
      bG.strokeRoundedRect(rx, botY, rw, botH, 6)
      bG.fillStyle(pal.color, 0.92)
      bG.fillRoundedRect(rx, botY, 4, botH, { tl: 6, bl: 6, tr: 0, br: 0 })
      contentGroup.add(bG)

      const elemInfo = ELEMENT_STATUS_LIST.find((e) => e.element === hero.wuXing)
      contentGroup.add(
        inkText(
          scene,
          rx + 18,
          botY + 22,
          `◆ 本命基础状态 · ${elemInfo?.name || `${pal.char}系`}（专克：${elemInfo?.targetStat || '敌军核心'}）`,
          { size: 13, color: pal.hex, bold: true, originX: 0, originY: 0.5 }
        )
      )
      contentGroup.add(
        inkText(scene, rx + 18, botY + 42, elemInfo?.summary || '附着时长 2.5s，触发相生绝不抹除底层状态。', {
          size: 12,
          color: '#383228',
          wrapWidth: rw - 36,
          originX: 0,
          originY: 0
        })
      )

      synergies.forEach((syn, idx) => {
        const sy = botY + 76 + idx * 60
        const sPal = WUXING_PALETTE[syn.partnerWx]
        const sg = scene.add.graphics()
        const drawSynCard = (hovered: boolean) => {
          sg.clear()
          sg.fillStyle(hovered ? 0xfffdf8 : 0xf6f2e8, 0.98)
          sg.fillRoundedRect(rx + 16, sy, rw - 32, 52, 5)
          sg.lineStyle(hovered ? 1.4 : 1, hovered ? InkColor.cinnabar : sPal.border, hovered ? 0.9 : 0.45)
          sg.strokeRoundedRect(rx + 16, sy, rw - 32, 52, 5)
        }
        drawSynCard(false)
        contentGroup.add(sg)

        contentGroup.add(
          inkText(scene, rx + 28, sy + 16, `${syn.role} ${syn.partnerName}（${sPal.char}）  →  ${syn.rxName}`, {
            size: 12,
            color: sPal.hex,
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        const jumpHint = inkText(scene, rx + rw - 28, sy + 16, '看此将 ▸', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 1,
          originY: 0.5
        })
        contentGroup.add(jumpHint)
        contentGroup.add(
          inkText(scene, rx + 28, sy + 35, syn.rxSummary, {
            size: 12,
            color: '#26211b',
            wrapWidth: rw - 56,
            originX: 0,
            originY: 0.5
          })
        )
        const partnerHero = ctx.getHero(syn.partnerHeroId)
        if (partnerHero) {
          const sHit = scene.add
            .zone(Math.round(rx + rw / 2), sy + 26, rw - 32, 52)
            .setInteractive({ useHandCursor: true })
          sHit.on('pointerover', () => {
            drawSynCard(true)
            jumpHint.setColor(InkText.cinnabar)
          })
          sHit.on('pointerout', () => {
            drawSynCard(false)
            jumpHint.setColor('#78520e')
          })
          sHit.on('pointerdown', () => {
            SoundFX.bowSnap(0.2)
            closeAll()
            ctx.selectHero?.(partnerHero.id)
            showSkillDetailDialog(ctx, partnerHero, 'active')
          })
          contentGroup.add(sHit)
        }
      })
    } else if (currentFocus === 'sameResonance' || currentFocus === 'genResonance') {
      const isSame = currentFocus === 'sameResonance'
      const reqStar = isSame ? 2 : 4
      const slotWx = isSame ? reqWuXing : genWuXing
      const slotPal = WUXING_PALETTE[slotWx]
      const curGem = isSame ? evo?.sameGem : evo?.generatingGem
      const isUnlocked = isExclusiveEquipped && hero.star >= reqStar && Boolean(curGem)
      const descs: Record<number, string> =
        (isSame ? resCfg?.sameLevelDescs : resCfg?.generatingLevelDescs) || {}
      const activePreviewLv = isSame ? previewSameLv : previewGenLv

      // 上卡：交互式 Lv.1~5 阶位游标展台（配真实灵石图标 + 快捷跳转）
      const topH = 152
      const tG = scene.add.graphics()
      tG.fillStyle(0xfcf9f2, 0.98)
      tG.fillRoundedRect(rx, ry, rw, topH, 6)
      tG.lineStyle(1.3, slotPal.border, 0.68)
      tG.strokeRoundedRect(rx, ry, rw, topH, 6)
      tG.fillStyle(slotPal.color, 0.95)
      tG.fillRoundedRect(rx, ry, rw, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      // 左侧灵石框
      tG.fillStyle(slotPal.fill, 0.92)
      tG.fillRoundedRect(rx + 14, ry + 18, 56, 56, 6)
      tG.lineStyle(1.2, slotPal.border, 0.72)
      tG.strokeRoundedRect(rx + 14, ry + 18, 56, 56, 6)
      contentGroup.add(tG)

      const gemKey = `gem_icon_${slotWx}_${activePreviewLv}`
      if (scene.textures.exists(gemKey)) {
        contentGroup.add(scene.add.image(rx + 42, ry + 46, gemKey).setScale(0.76))
      } else {
        contentGroup.add(
          inkText(scene, rx + 42, ry + 46, slotPal.char, {
            size: 18,
            variant: 'calligraphy',
            color: slotPal.hex,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      contentGroup.add(
        inkText(
          scene,
          rx + 82,
          ry + 24,
          `${reqStar}★ ${isSame ? '同源灵石共鸣' : '相生灵石共鸣'}（嵌【${slotPal.char}系】灵石）`,
          { size: 14, color: slotPal.hex, bold: true, originX: 0, originY: 0.5 }
        )
      )
      contentGroup.add(
        inkText(
          scene,
          rx + rw - 14,
          ry + 24,
          isUnlocked ? `✓ 当前镶嵌 Lv.${curGem?.level}` : `未激活 · 需 ${reqStar}★ + 嵌石`,
          {
            size: 12,
            color: isUnlocked ? '#2c5929' : '#78520e',
            bold: true,
            originX: 1,
            originY: 0.5
          }
        )
      )

      // Lv.1 ~ Lv.5 交互游标按钮
      for (let lv = 1; lv <= 5; lv++) {
        const bx = rx + 82 + (lv - 1) * 62 + 27
        const isSel = activePreviewLv === lv
        const isEq = isUnlocked && curGem?.level === lv
        contentGroup.add(
          createInkButton(scene, bx, ry + 56, 54, 24, isEq ? `Lv.${lv}●` : `Lv.${lv}`, {
            fill: isSel ? InkColor.cinnabar : isEq ? slotPal.fill : 0xf1ece0,
            hoverFill: isSel ? 0xb2362e : 0xfcf9f2,
            textColor: isSel ? '#fbf7ee' : isEq ? slotPal.hex : '#383228',
            fontSize: 12,
            stroke: isSel ? InkColor.cinnabar : isEq ? slotPal.border : InkColor.inkFaint,
            onClick: () => {
              SoundFX.bowSnap(0.18)
              if (isSame) previewSameLv = lv
              else previewGenLv = lv
              renderView()
            }
          })
        )
      }

      const bagMatchingGems = equipmentManager
        .getOwnedGems()
        .filter((g) => g.wuXing === slotWx).length
      const canSocketNow = Boolean(isExclusiveEquipped && artifactInst && hero.star >= reqStar && bagMatchingGems > 0)
      contentGroup.add(
        createInkButton(
          scene,
          rx + rw - 82,
          ry + 56,
          134,
          24,
          canSocketNow ? `就地镶嵌${slotPal.char}石 ▸` : '工坊嵌石 / 升阶 ▸',
          {
            fill: canSocketNow ? InkColor.cinnabar : 0xf4ecd8,
            hoverFill: canSocketNow ? 0xb2362e : 0xfcf9f2,
            textColor: canSocketNow ? '#fbf7ee' : InkText.cinnabar,
            fontSize: 12,
            stroke: InkColor.cinnabar,
            onClick: () => {
              closeAll()
              if (canSocketNow && artifactInst) {
                showHeroGemSocketDialog(ctx, hero, artifactInst, isSame ? 'same' : 'generating', slotWx)
              } else {
                ctx.navigateToEquipment({
                  returnScene: 'HeroListScene',
                  returnHeroId: hero.id,
                  tab: 'gem',
                  targetHeroId: hero.id,
                  gemWuXing: slotWx
                })
              }
            }
          }
        )
      )

      const focusRaw = (descs[activePreviewLv] || descs[activePreviewLv - 1] || '')
        .replace(/^Lv\.\d+\s*[^:：]+[:：]\s*/, '')
        .trim()
      const focusBodyY = renderInlineChips(
        scene,
        contentGroup,
        rx + 16,
        ry + 84,
        rx + rw - 16,
        extractDetailMetricChips(focusRaw),
        slotPal.color,
        slotPal.hex,
        slotPal.fill
      )
      contentGroup.add(
        inkText(scene, rx + 16, focusBodyY + 2, focusRaw, {
          size: 13,
          color: '#1f1b16',
          wrapWidth: rw - 32,
          lineSpacing: 3,
          originX: 0,
          originY: 0
        })
      )

      // 下卡：Lv.1 ~ Lv.5 全阶成长对照梯（支持悬停高亮，点击任意行联动上方游标）
      const listTop = ry + topH + 10
      const rowH = 46
      const rowGap = 6
      for (let lv = 1; lv <= 5; lv++) {
        const rawLine = descs[lv] || descs[lv - 1]
        if (!rawLine) continue
        const cleanLine = rawLine.replace(/^Lv\.\d+\s*[^:：]+[:：]\s*/, '').trim()
        const ly = listTop + (lv - 1) * (rowH + rowGap)
        const isSel = activePreviewLv === lv
        const isCur = isUnlocked && curGem?.level === lv

        const rG = scene.add.graphics()
        const drawLadderRow = (hovered: boolean) => {
          rG.clear()
          rG.fillStyle(isSel || hovered ? 0xfffaf2 : 0xfcf9f2, 0.98)
          rG.fillRoundedRect(rx, ly, rw, rowH, 5)
          rG.lineStyle(
            isSel ? 1.5 : hovered ? 1.3 : 1,
            isSel || hovered ? InkColor.cinnabar : isCur ? slotPal.border : InkColor.inkFaint,
            isSel || hovered ? 0.94 : 0.36
          )
          rG.strokeRoundedRect(rx, ly, rw, rowH, 5)
          rG.fillStyle(isSel || isCur || hovered ? InkColor.cinnabar : slotPal.color, isSel || isCur ? 0.96 : 0.84)
          rG.fillRoundedRect(rx + 8, ly + 12, 44, 22, 4)
        }
        drawLadderRow(false)
        contentGroup.add(rG)

        contentGroup.add(
          inkText(scene, rx + 30, ly + 23, `Lv.${lv}`, {
            size: 12,
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
        contentGroup.add(
          inkText(scene, rx + 62, ly + 23, cleanLine, {
            size: 12,
            color: isSel ? InkText.cinnabar : '#1f1b16',
            bold: isSel || isCur,
            wrapWidth: rw - (isCur ? 140 : 84),
            lineSpacing: 2,
            originX: 0,
            originY: 0.5
          })
        )
        if (isCur) {
          contentGroup.add(
            inkText(scene, rx + rw - 14, ly + 23, '当前生效', {
              size: 12,
              color: '#2c5929',
              bold: true,
              originX: 1,
              originY: 0.5
            })
          )
        }

        const hit = scene.add
          .zone(Math.round(rx + rw / 2), ly + Math.round(rowH / 2), rw, rowH)
          .setInteractive({ useHandCursor: true })
        hit.on('pointerover', () => drawLadderRow(true))
        hit.on('pointerout', () => drawLadderRow(false))
        hit.on('pointerdown', () => {
          SoundFX.bowSnap(0.18)
          if (isSame) previewSameLv = lv
          else previewGenLv = lv
          renderView()
        })
        contentGroup.add(hit)
      }
    } else {
      // 5★ 圣兽终极大招：高艺术暗墨圣兽原画展幅 + 三重可点击觉醒门
      const heroBannerH = 186
      const bG = scene.add.graphics()
      bG.fillStyle(0x16120e, 0.98)
      bG.fillRoundedRect(rx, ry, rw, heroBannerH, 6)
      bG.lineStyle(1.6, 0xd4af37, 0.82)
      bG.strokeRoundedRect(rx, ry, rw, heroBannerH, 6)
      bG.fillStyle(InkColor.cinnabar, 0.96)
      bG.fillRoundedRect(rx, ry, rw, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      contentGroup.add(bG)

      if (beastInfo && scene.textures.exists(beastInfo.key)) {
        contentGroup.add(
          scene.add
            .image(rx + 96, ry + 96, beastInfo.key)
            .setDisplaySize(166, 166)
            .setBlendMode(Phaser.BlendModes.SCREEN)
        )
      }

      const ultName = (resCfg?.ultimateName || beastInfo?.skillTitle || '五行法相').replace(/[《》]/g, '')
      const txtLeft = rx + 190
      contentGroup.add(
        inkText(scene, txtLeft, ry + 28, `5★ 法相 · 《${ultName}》`, {
          size: 16,
          variant: 'calligraphy',
          color: '#f5dfa2',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      const stPillG = scene.add.graphics()
      const stPillT = inkText(scene, rx + rw - 20, ry + 28, ultUnlocked ? '✓ 已觉醒' : '待觉醒', {
        size: 12,
        color: ultUnlocked ? '#a8e6a3' : '#f5a67a',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const stPillW = Math.round(stPillT.width + 14)
      stPillG.fillStyle(ultUnlocked ? 0x1e2e1d : 0x35221b, 0.96)
      stPillG.fillRoundedRect(rx + rw - 13 - stPillW, ry + 18, stPillW, 20, 4)
      stPillG.lineStyle(1, ultUnlocked ? 0x5c9c58 : 0xc2654c, 0.72)
      stPillG.strokeRoundedRect(rx + rw - 13 - stPillW, ry + 18, stPillW, 20, 4)
      contentGroup.add([stPillG, stPillT])
      contentGroup.add(
        inkText(
          scene,
          txtLeft,
          ry + 54,
          beastInfo ? `「${beastInfo.poem}」` : '战场微暗聚焦 0.35s · 名将诗号卷轴切入',
          { size: 12, color: '#d6cab4', bold: true, originX: 0, originY: 0.5 }
        )
      )

      // 三重可点击觉醒门（支持悬停提亮）
      const gates = [
        {
          ok: isExclusiveEquipped,
          label: `① 佩带《${exclusiveArtifactCfg?.name || '本命神兵'}》`,
          onJump: () => {
            closeAll()
            ctx.navigateToEquipment({
              returnScene: 'HeroListScene',
              returnHeroId: hero.id,
              tab: 'artifact',
              targetHeroId: hero.id,
              openForge: true
            })
          }
        },
        {
          ok: hero.star >= 5,
          label: `② 北斗将星点亮至 5★（当前 ${hero.star}★）`,
          onJump: () => {
            closeAll()
            showStarDestinyDetailDialog(ctx, hero, 4)
          }
        },
        {
          ok: Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.hasDualLv5Ultimate),
          label:
            hero.star < 4
              ? '③ 同源 + 相生双槽 Lv.5 灵石（需 4★ 开双槽）'
              : '③ 同源 + 相生双槽嵌满 Lv.5 灵石',
          onJump: () => {
            closeAll()
            if (hero.star < 4) {
              showStarDestinyDetailDialog(ctx, hero, 3)
            } else {
              ctx.navigateToEquipment({
                returnScene: 'HeroListScene',
                returnHeroId: hero.id,
                tab: 'gem',
                targetHeroId: hero.id,
                openSynthesis: true
              })
            }
          }
        }
      ]

      gates.forEach((gt, idx) => {
        const gy = ry + 78 + idx * 33
        const gw = rw - 206
        const gg = scene.add.graphics()
        const drawGate = (hovered: boolean) => {
          gg.clear()
          gg.fillStyle(gt.ok ? 0x1e2e1d : hovered ? 0x3b2c20 : 0x2b221b, 0.96)
          gg.fillRoundedRect(txtLeft, gy, gw, 26, 4)
          gg.lineStyle(hovered ? 1.4 : 1, gt.ok ? 0x5c9c58 : hovered ? 0xf5dfa2 : 0xa0782f, hovered ? 0.96 : 0.72)
          gg.strokeRoundedRect(txtLeft, gy, gw, 26, 4)
        }
        drawGate(false)
        contentGroup.add(gg)

        contentGroup.add(
          inkText(scene, txtLeft + 10, gy + 13, `${gt.ok ? '✓' : '○'} ${gt.label}`, {
            size: 12,
            color: gt.ok ? '#a8e6a3' : '#f5dfa2',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        if (!gt.ok) {
          const goT = inkText(scene, txtLeft + gw - 10, gy + 13, '去达成 ▸', {
            size: 12,
            color: '#f5a67a',
            bold: true,
            originX: 1,
            originY: 0.5
          })
          contentGroup.add(goT)
          const hit = scene.add
            .zone(txtLeft + Math.round(gw / 2), gy + 13, gw, 26)
            .setInteractive({ useHandCursor: true })
          hit.on('pointerover', () => {
            drawGate(true)
            goT.setColor('#fff3c4')
          })
          hit.on('pointerout', () => {
            drawGate(false)
            goT.setColor('#f5a67a')
          })
          hit.on('pointerdown', () => {
            SoundFX.bowSnap(0.2)
            gt.onJump()
          })
          contentGroup.add(hit)
        }
      })

      // 下卡：大招机制详情（无堆叠重复演武按钮，由底部统一行动条承载）
      const descY = ry + heroBannerH + 12
      const descH = rh - heroBannerH - 12
      const uG = scene.add.graphics()
      uG.fillStyle(0xfcf9f2, 0.98)
      uG.fillRoundedRect(rx, descY, rw, descH, 6)
      uG.lineStyle(1.2, 0xa0782f, 0.62)
      uG.strokeRoundedRect(rx, descY, rw, descH, 6)
      uG.fillStyle(0xa0782f, 0.94)
      uG.fillRoundedRect(rx, descY, 4, descH, { tl: 6, bl: 6, tr: 0, br: 0 })
      contentGroup.add(uG)

      const ultDesc = (resCfg?.level5UltimateDesc || resCfg?.ultimateDesc || '')
        .replace(/^🐉?\s*【[^】]+】\s*/, '')
        .replace(/\n/g, ' ')
        .trim()
      const uChipEnd = renderInlineChips(
        scene,
        contentGroup,
        rx + 18,
        descY + 18,
        rx + rw - 18,
        extractDetailMetricChips(ultDesc),
        InkColor.cinnabar,
        InkText.cinnabar,
        0xf6ece8
      )
      contentGroup.add(
        inkText(scene, rx + 18, uChipEnd + 10, ultDesc, {
          size: 14,
          color: '#1f1b16',
          wrapWidth: rw - 36,
          lineSpacing: 6,
          originX: 0,
          originY: 0
        })
      )
      contentGroup.add(
        inkText(
          scene,
          rx + 18,
          descY + descH - 18,
          '◆ 触发瞬间自动进入 0.35s 暗场聚焦并展开名将诗号卷轴，不遮挡战局走位',
          { size: 12, color: '#484236', bold: true, originX: 0, originY: 0.5 }
        )
      )
    }

    // 底部单一主行动条（撤除多余关闭按钮，随当前检视焦距自动对齐沙盒预演阶位）
    const targetSandboxTier: 1 | 2 | 3 | 4 =
      currentFocus === 'ultimate'
        ? 4
        : currentFocus === 'sameResonance' || currentFocus === 'genResonance'
          ? 3
          : isExclusiveEquipped
            ? 2
            : 1
    const footerLabel =
      currentFocus === 'ultimate'
        ? '◆ 立即在演武沙盒试演 5★ 圣兽法相 ▸'
        : '◆ 进入四阶实景演武场试演 ▸'
    const btnY = dialogH - 22
    contentGroup.add(
      createInkButton(scene, Math.round(dialogW / 2), btnY, 268, 32, footerLabel, {
        fill: InkColor.cinnabar,
        hoverFill: 0xb2362e,
        textColor: '#fbf7ee',
        fontSize: 13,
        stroke: InkColor.cinnabar,
        onClick: () => {
          ctx.setSandboxTier(targetSandboxTier)
          closeAll()
          showSkillSandboxDialog(ctx, hero)
        }
      })
    )
  }

  onKeyUp = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    const idx = FOCUS_ORDER.indexOf(currentFocus)
    currentFocus = FOCUS_ORDER[(idx + FOCUS_ORDER.length - 1) % FOCUS_ORDER.length]
    renderView()
  }
  onKeyDown = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    const idx = FOCUS_ORDER.indexOf(currentFocus)
    currentFocus = FOCUS_ORDER[(idx + 1) % FOCUS_ORDER.length]
    renderView()
  }
  scene.input?.keyboard?.on('keydown-UP', onKeyUp)
  scene.input?.keyboard?.on('keydown-DOWN', onKeyDown)

  renderView()
}

/**
 * 【四阶实时实景演武沙盒】（V3 结构与交互级重塑）
 * - 真·可玩演武场：真实名将肖像 + 器灵八卦环 + 双色环绕灵魄 + 阶Ⅳ真·圣兽法相原画(SCREEN发光叠透)+诗号卷轴
 * - 支持切换【单人演武】vs【相生连携靶】（预挂生我五行状态，命中当场触发双印合璧相生反应与飘字）
 * - 一键【再次发动战法】实时重播多节拍招式动画、木人受击震颤、篆刻状态印与基于真实面板的伤害飘字
 * - 底部显式对比「当前实战阶位 vs 预览阶位」缺口，一键直达解锁目标
 */
export function showSkillSandboxDialog(ctx: HeroDialogContext, hero: Hero): void {
  const { scene, equipmentManager } = ctx
  const dialogW = 840
  const dialogH = 528
  let closeHandler = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: 0xa0782f,
    strokeWidth: 2,
    closeOnBackdrop: true,
    onClose: () => closeHandler()
  })

  const activeTweens: Phaser.Tweens.Tween[] = []
  const activeTimers: Phaser.Time.TimerEvent[] = []
  const clearAnimations = () => {
    while (activeTweens.length > 0) activeTweens.pop()?.stop()
    while (activeTimers.length > 0) activeTimers.pop()?.remove(false)
  }
  let closed = false
  let replayCastRef: (() => void) | null = null
  const kbBindings: Array<{ evt: string; fn: () => void }> = []
  const closeAll = () => {
    if (closed) return
    closed = true
    kbBindings.forEach(({ evt, fn }) => scene.input?.keyboard?.off(evt, fn))
    clearAnimations()
    overlay.destroy()
    panel.destroy()
  }
  closeHandler = closeAll

  const pal = WUXING_PALETTE[hero.wuXing]
  const genWx = WuXingGeneratedBy[hero.wuXing]
  const genPal = WUXING_PALETTE[genWx]
  const heroStatus = ELEMENT_STATUS_LIST.find((e) => e.element === hero.wuXing)
  const genStatus = ELEMENT_STATUS_LIST.find((e) => e.element === genWx)
  const synergyRx = REACTION_LIST.find(
    (r) => r.elements[0] === genWx && r.elements[1] === hero.wuXing
  )
  const heroSkillName = getSkill(hero.activeSkillId)?.name || '本命战法'
  const beastInfo = HERO_BEAST_INFO[hero.id]
  const effStats = ctx.getEffectiveStats(hero)

  const heroEquip = equipmentManager.getHeroEquipment(hero.id)
  const artifactInst = heroEquip.artifact
  const evo = artifactInst
    ? equipmentManager.getArtifactEvolutionStage(artifactInst.instanceId, hero.star)
    : null
  const isExclusiveEquipped = Boolean(
    artifactInst &&
      equipmentManager.isExclusiveForHero(artifactInst.instanceId, hero.id, hero.name)
  )
  const exclusiveArtCfg = artifacts.find(
    (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
  ) as any
  const hasSame = Boolean(isExclusiveEquipped && hero.star >= 2 && evo?.sameGem)
  const hasGen = Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.generatingGem)
  const ultUnlocked = Boolean(
    isExclusiveEquipped && hero.star >= 5 && evo?.hasDualLv5Ultimate
  )
  const realStage: 1 | 2 | 3 | 4 = ultUnlocked
    ? 4
    : hasSame || hasGen
      ? 3
      : isExclusiveEquipped
        ? 2
        : 1

  let synergyMode = false

  const tierMeta: Record<
    1 | 2 | 3 | 4,
    {
      short: string
      tag: string
      mult: number
      chips: string[]
      summary: string
      beamColor: number
    }
  > = {
    1: {
      short: '① 原始战法',
      tag: '阶Ⅰ · 原始战法',
      mult: 1.5,
      chips: ['水墨气劲基础形态', '1★ 基准倍率', `附着【${pal.char}·${heroStatus?.char || '印'}】`],
      summary: `释放原始《${heroSkillName}》，打出基础水墨招式与对应五行状态附着。`,
      beamColor: 0xc2ccd4
    },
    2: {
      short: '② 本命神兵',
      tag: '阶Ⅱ · 本命神兵觉醒',
      mult: 2.1,
      chips: ['器灵金环常驻', '八卦起手阵', '神兵技能形态质变'],
      summary: `佩带《${exclusiveArtCfg?.name || '本命神兵'}》后战法全面进化，射程与爆发同步跃升。`,
      beamColor: pal.glow
    },
    3: {
      short: '③ 双槽共鸣',
      tag: '阶Ⅲ · 同源 + 相生共鸣',
      mult: 2.7,
      chips: ['双色环绕灵魄', '三才流光气劲', '相生反应威力大增'],
      summary: '点亮 2★ 同源槽与 4★ 相生槽，周身双灵魄流转并大幅强化五行化学连锁。',
      beamColor: 0xe6b84c
    },
    4: {
      short: '④ 双Lv.5圣兽',
      tag: '阶Ⅳ · 5★ 圣兽法相大招',
      mult: 3.8,
      chips: ['0.35s 暗场聚焦', '名将诗号卷轴', beastInfo?.beastName || '圣兽法相降临'],
      summary: `双槽 Lv.5 满阶觉醒，召唤 ${beastInfo?.beastName || '圣兽法相'} ${beastInfo?.skillTitle || ''} 震慑全场！`,
      beamColor: 0xe05246
    }
  }

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const renderSandbox = () => {
    clearAnimations()
    dynamicGroup.removeAll(true)

    const tier = ctx.getSandboxTier()
    const meta = tierMeta[tier]
    const stageRoman = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'][realStage]

    renderSkillHeader(
      scene,
      dynamicGroup,
      dialogW,
      '演',
      0x8f6b18,
      `${hero.name} · 四阶实景演武场`,
      [
        { text: `当前实战：阶 ${stageRoman}`, fill: 0xeaf0e3, border: 0x3b6b38, hex: '#2c5929' },
        { text: `${pal.char}系 · 《${heroSkillName}》`, fill: pal.fill, border: pal.border, hex: pal.hex }
      ],
      closeAll
    )

    // 顶部 4 阶切换进度步进条
    const btnW = 190
    const btnGap = 12
    const startBtnX = Math.round((dialogW - (btnW * 4 + btnGap * 3)) / 2)
    ;([1, 2, 3, 4] as const).forEach((t, idx) => {
      const active = tier === t
      const reached = realStage >= t
      const bx = Math.round(startBtnX + idx * (btnW + btnGap) + btnW / 2)
      const suffix = realStage === t ? ' · 当前' : reached ? ' · 已达' : ' · 预览'
      dynamicGroup.add(
        createInkButton(scene, bx, 74, btnW, 28, `${tierMeta[t].short}${suffix}`, {
          fill: active ? InkColor.cinnabar : reached ? 0xf6f2e8 : 0xf1ece0,
          hoverFill: active ? 0xb53a32 : 0xfcf9f2,
          textColor: active ? '#fbf7ee' : reached ? '#1f1b16' : '#484236',
          fontSize: 12,
          stroke: active ? InkColor.cinnabar : reached ? pal.border : InkColor.inkFaint,
          onClick: () => {
            SoundFX.stamp(0.22)
            ctx.setSandboxTier(t)
            renderSandbox()
          }
        })
      )
    })

    // ===== 中央宽屏实景演武台（796×276） =====
    const sbW = dialogW - 44
    const sbH = 276
    const sbX = Math.round(dialogW / 2)
    const sbY = 238

    const sbBg = scene.add.graphics()
    sbBg.fillStyle(0x181410, 0.98)
    sbBg.fillRoundedRect(sbX - sbW / 2, sbY - sbH / 2, sbW, sbH, 7)
    sbBg.lineStyle(1.8, tier === 4 ? 0xd4af37 : 0x9c7b38, 0.92)
    sbBg.strokeRoundedRect(sbX - sbW / 2, sbY - sbH / 2, sbW, sbH, 7)
    sbBg.lineStyle(0.9, 0xd4af37, 0.2)
    sbBg.strokeRoundedRect(sbX - sbW / 2 + 6, sbY - sbH / 2 + 6, sbW - 12, sbH - 12, 4)
    dynamicGroup.add(sbBg)

    const sbInner = scene.add.container(sbX, sbY)
    dynamicGroup.add(sbInner)

    // 地面水墨演武阵纹
    const floorG = scene.add.graphics()
    floorG.lineStyle(1, 0xd4af37, 0.16)
    floorG.strokeEllipse(-215, 22, 118, 44)
    floorG.strokeEllipse(215, 22, 108, 40)
    floorG.lineStyle(1, 0xd4af37, 0.12)
    floorG.lineBetween(-350, 22, 350, 22)
    floorG.lineStyle(0.8, 0xf5dfa2, 0.12)
    floorG.strokeCircle(0, 0, 88)
    sbInner.add(floorG)

    // 阶Ⅳ 圣兽法相原画底层（SCREEN 发光叠透，记录基准缩放避免重放累乘缩小）
    let beastImg: Phaser.GameObjects.Image | null = null
    let beastBaseScaleX = 1
    let beastBaseScaleY = 1
    if (tier === 4 && beastInfo && scene.textures.exists(beastInfo.key)) {
      beastImg = scene.add
        .image(0, -4, beastInfo.key)
        .setDisplaySize(230, 230)
        .setBlendMode(Phaser.BlendModes.SCREEN)
        .setAlpha(0.18)
      beastBaseScaleX = beastImg.scaleX
      beastBaseScaleY = beastImg.scaleY
      sbInner.add(beastImg)
    }

    // 顶部演武台标题与「单人 / 相生靶」实时切换
    sbInner.add(
      inkText(scene, -sbW / 2 + 18, -sbH / 2 + 22, `${meta.tag}  ·  ${hero.name}`, {
        size: 13,
        color: '#f5dfa2',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const toggleLabel = synergyMode
      ? `✓ 相生连携靶（已挂【${genPal.char}·${genStatus?.char || '印'}】）`
      : `切换相生靶 · 试演【${synergyRx?.title || '相生'}】`
    sbInner.add(
      createInkButton(scene, sbW / 2 - 126, -sbH / 2 + 22, 222, 24, toggleLabel, {
        fill: synergyMode ? InkColor.cinnabar : 0x2c241c,
        hoverFill: synergyMode ? 0xb53a32 : 0x3a3025,
        textColor: '#fbf7ee',
        fontSize: 12,
        stroke: synergyMode ? 0xf5dfa2 : 0xa0782f,
        onClick: () => {
          SoundFX.bowSnap(0.22)
          synergyMode = !synergyMode
          renderSandbox()
        }
      })
    )

    // 左侧：名将肖像阵位（-215, 2）
    const heroX = -215
    const heroY = 2
    const heroContainer = scene.add.container(heroX, heroY)
    sbInner.add(heroContainer)

    if (tier >= 2) {
      const auraG = scene.add.graphics()
      auraG.lineStyle(2.2, 0xe8c468, 0.92)
      auraG.strokeCircle(0, 0, 44)
      auraG.lineStyle(1.1, pal.glow, 0.78)
      auraG.strokeCircle(0, 0, 52)
      heroContainer.add(auraG)
      activeTweens.push(
        scene.tweens.add({
          targets: auraG,
          angle: 360,
          duration: 8500,
          repeat: -1
        })
      )
    }

    const frameG = scene.add.graphics()
    frameG.fillStyle(0x26211b, 0.98)
    frameG.fillRoundedRect(-32, -32, 64, 64, 8)
    frameG.lineStyle(2.2, tier >= 2 ? 0xe8c468 : pal.glow, 0.95)
    frameG.strokeRoundedRect(-32, -32, 64, 64, 8)
    heroContainer.add(frameG)

    if (scene.textures.exists(hero.id)) {
      heroContainer.add(scene.add.image(0, 0, hero.id).setDisplaySize(58, 58))
    } else {
      heroContainer.add(
        inkText(scene, 0, 0, hero.name[0], {
          size: 22,
          variant: 'calligraphy',
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    }

    // 阶Ⅱ+ 专属神兵小徽章
    if (tier >= 2 && exclusiveArtCfg?.image && scene.textures.exists(exclusiveArtCfg.image)) {
      const wpBg = scene.add.graphics()
      wpBg.fillStyle(0x1b1713, 0.96)
      wpBg.fillCircle(28, 28, 16)
      wpBg.lineStyle(1.4, 0xe8c468, 0.95)
      wpBg.strokeCircle(28, 28, 16)
      heroContainer.add(wpBg)
      heroContainer.add(scene.add.image(28, 28, exclusiveArtCfg.image).setDisplaySize(24, 24))
    }

    // 阶Ⅲ+ 持续公转的双色护体灵魄
    if (tier >= 3) {
      const orbitPivot = scene.add.container(0, 0)
      const o1 = scene.add.circle(-48, -20, 7, pal.glow, 1)
      o1.setStrokeStyle(1.4, 0xfbf7ee, 0.95)
      const o2 = scene.add.circle(48, 20, 7, genPal.glow, 1)
      o2.setStrokeStyle(1.4, 0xfbf7ee, 0.95)
      orbitPivot.add([o1, o2])
      heroContainer.add(orbitPivot)
      activeTweens.push(
        scene.tweens.add({
          targets: orbitPivot,
          angle: 360,
          duration: 3200,
          repeat: -1
        })
      )
    }

    // 右侧：演武木人靶位（+215, 10）
    const targetX = 215
    const targetY = 10
    const dummyContainer = scene.add.container(targetX, targetY)
    drawPracticeDummy(scene, dummyContainer, 0, 0)
    sbInner.add(dummyContainer)

    // 相生模式：预先在木人头顶左侧挂上生我搭档的基础状态篆刻印
    if (synergyMode) {
      const preG = scene.add.graphics()
      preG.fillStyle(genPal.color, 0.96)
      preG.fillRoundedRect(-30, -56, 26, 22, 4)
      preG.lineStyle(1, 0xf8f3e6, 0.8)
      preG.strokeRoundedRect(-30, -56, 26, 22, 4)
      const preT = inkText(scene, -17, -45, genStatus?.char || genPal.char, {
        size: 12,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      dummyContainer.add([preG, preT])
    }

    // 动态招式特效图层
    const fxLayer = scene.add.container(0, 0)
    sbInner.add(fxLayer)

    // 阶Ⅳ 诗号卷轴底带
    let poemBanner: Phaser.GameObjects.Container | null = null
    if (tier === 4 && beastInfo) {
      poemBanner = scene.add.container(0, 74)
      const bW = sbW - 56
      const pG = scene.add.graphics()
      pG.fillStyle(0x7d1a14, 0.94)
      pG.fillRoundedRect(-bW / 2, -16, bW, 32, 4)
      pG.lineStyle(1.2, 0xe8c468, 0.9)
      pG.strokeRoundedRect(-bW / 2, -16, bW, 32, 4)
      const pT = inkText(
        scene,
        0,
        0,
        `${beastInfo.beastName} ${beastInfo.skillTitle}  ｜  「${beastInfo.poem}」`,
        { size: 12, color: '#fff8e1', bold: true, originX: 0.5, originY: 0.5 }
      )
      poemBanner.add([pG, pT])
      sbInner.add(poemBanner)
    }

    // 核心：多节拍实时发动战法动画
    const triggerSkillCast = (playSound: boolean) => {
      fxLayer.removeAll(true)
      const baseDmg = Math.round(effStats.attack * meta.mult)
      const critDmg = Math.round(baseDmg * (1 + effStats.critDamage))
      const rxDmg = Math.round(baseDmg * (tier >= 3 ? 1.55 : 1.25))

      if (playSound) {
        if (tier === 4) SoundFX.gong(0.32)
        else if (tier >= 2) SoundFX.stamp(0.28)
        else SoundFX.bowSnap(0.28)
      }

      // Beat 1: 起手蓄势环 + 武将前冲
      const chargeRing = scene.add.circle(heroX, heroY, 24, meta.beamColor, 0.25)
      chargeRing.setStrokeStyle(2.4, meta.beamColor, 0.95)
      fxLayer.add(chargeRing)
      activeTweens.push(
        scene.tweens.add({
          targets: chargeRing,
          scale: { from: 0.7, to: 2.2 },
          alpha: { from: 0.92, to: 0 },
          duration: 320,
          ease: 'Cubic.easeOut'
        })
      )
      activeTweens.push(
        scene.tweens.add({
          targets: heroContainer,
          x: heroX + 18,
          duration: 120,
          yoyo: true,
          ease: 'Quad.easeOut'
        })
      )

      // 阶Ⅳ 圣兽法相亮起与卷轴切入（始终从基准缩放 0.92× 弹升至 1.0×，重放百次不缩小）
      if (tier === 4 && beastImg) {
        scene.tweens.killTweensOf(beastImg)
        beastImg.setAlpha(0.18).setScale(beastBaseScaleX * 0.92, beastBaseScaleY * 0.92)
        activeTweens.push(
          scene.tweens.add({
            targets: beastImg,
            alpha: { from: 0.18, to: 0.88 },
            scaleX: beastBaseScaleX,
            scaleY: beastBaseScaleY,
            duration: 320,
            yoyo: false,
            ease: 'Cubic.easeOut'
          })
        )
      }
      if (poemBanner) {
        poemBanner.setAlpha(0).setY(86)
        activeTweens.push(
          scene.tweens.add({
            targets: poemBanner,
            alpha: 1,
            y: 74,
            duration: 260,
            ease: 'Cubic.easeOut'
          })
        )
      }

      // Beat 2: 武将专属水墨招式轨迹飞行（左 → 右）
      const projectile = scene.add.container(heroX + 36, heroY)
      const pG = scene.add.graphics()
      const thick = 3 + tier * 1.5
      if (hero.id === 'hero_guanyu') {
        // 青龙偃月刀弧
        pG.lineStyle(thick + 4, meta.beamColor, 0.26)
        pG.beginPath()
        pG.arc(-10, 0, 34, -0.95, 0.95, false)
        pG.strokePath()
        pG.lineStyle(thick, meta.beamColor, 0.98)
        pG.beginPath()
        pG.arc(-10, 0, 34, -0.95, 0.95, false)
        pG.strokePath()
      } else if (hero.id === 'hero_huangzhong') {
        // 三连火矢
        ;[-16, 0, 16].forEach((dy) => {
          pG.lineStyle(thick, meta.beamColor, 0.96)
          pG.lineBetween(-24, dy, 20, dy)
          pG.fillStyle(0xfff3c4, 0.98)
          pG.fillTriangle(26, dy, 14, dy - 5, 14, dy + 5)
        })
      } else if (hero.id === 'hero_zhangfei') {
        // 震岳环形矛波
        pG.lineStyle(thick + 3, meta.beamColor, 0.3)
        pG.strokeCircle(0, 0, 26)
        pG.lineStyle(thick, meta.beamColor, 0.96)
        pG.strokeCircle(0, 0, 18)
      } else {
        // 枪影突刺（赵云/马超）
        ;[-12, 0, 12].forEach((dy, i) => {
          pG.lineStyle(thick - (i === 1 ? 0 : 1.2), meta.beamColor, 0.95)
          pG.lineBetween(-28, dy, 26, dy * 0.4)
        })
      }
      projectile.add(pG)
      fxLayer.add(projectile)

      // 残影光轨
      const trailG = scene.add.graphics()
      trailG.lineStyle(thick + 4, meta.beamColor, 0.16)
      trailG.lineBetween(heroX + 38, heroY, targetX - 18, targetY)
      if (tier >= 3) {
        trailG.lineStyle(2.2, genPal.glow, 0.72)
        trailG.lineBetween(heroX + 38, heroY - 7, targetX - 18, targetY - 4)
      }
      trailG.setAlpha(0)
      fxLayer.add(trailG)
      activeTweens.push(
        scene.tweens.add({
          targets: trailG,
          alpha: { from: 0.9, to: 0.18 },
          duration: 540,
          ease: 'Sine.easeOut'
        })
      )

      activeTweens.push(
        scene.tweens.add({
          targets: projectile,
          x: targetX - 10,
          duration: 240,
          ease: 'Cubic.easeIn',
          onComplete: () => {
            projectile.setAlpha(0)
          }
        })
      )

      // Beat 3: 命中受击震颤 + 篆刻印章 + 真实计算伤害飘字 + 相生反应爆环
      activeTimers.push(
        scene.time.delayedCall(240, () => {
          if (!dummyContainer.scene) return

          // 木人受击震颤
          activeTweens.push(
            scene.tweens.add({
              targets: dummyContainer,
              x: targetX + 8,
              duration: 55,
              yoyo: true,
              repeat: 2
            })
          )

          // 命中爆环
          const hitRing = scene.add.circle(targetX, targetY, 16, meta.beamColor, 0.34)
          hitRing.setStrokeStyle(2.4, meta.beamColor, 0.95)
          fxLayer.add(hitRing)
          activeTweens.push(
            scene.tweens.add({
              targets: hitRing,
              scale: { from: 0.8, to: 2.3 + tier * 0.45 },
              alpha: { from: 0.95, to: 0 },
              duration: 420,
              ease: 'Cubic.easeOut'
            })
          )

          // 头顶本命状态篆刻印（与前置相生印并排齐平，绝不压字）
          const stBox = scene.add.container(targetX + (synergyMode ? 17 : 0), targetY - 45)
          const stG = scene.add.graphics()
          stG.fillStyle(pal.color, 0.98)
          stG.fillRoundedRect(-13, -11, 26, 22, 4)
          stG.lineStyle(1, 0xf8f3e6, 0.85)
          stG.strokeRoundedRect(-13, -11, 26, 22, 4)
          stBox.add([
            stG,
            inkText(scene, 0, 0, heroStatus?.char || pal.char, {
              size: 12,
              variant: 'calligraphy',
              color: '#fbf7ee',
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
          ])
          fxLayer.add(stBox)

          // 飘出基于实时面板推算的伤害数字（置于木人右侧独立展示带，高亮定格不发虚、不碰状态印）
          const showCrit = tier >= 3
          const dmgPopup = inkText(
            scene,
            targetX + 54,
            targetY - 12,
            showCrit ? `暴击 ${critDmg}` : `${baseDmg}`,
            {
              size: showCrit ? 19 : 16,
              color: showCrit ? '#f5dfa2' : '#fbf7ee',
              bold: true,
              originX: 0,
              originY: 0.5
            }
          )
          dmgPopup.setScale(0.75)
          fxLayer.add(dmgPopup)
          activeTweens.push(
            scene.tweens.add({
              targets: dmgPopup,
              y: targetY - 30,
              scale: 1,
              duration: 320,
              ease: 'Back.easeOut'
            })
          )

          // 相生靶触发双印合璧反应横幅（稳居演武台开阔中上带 y=-78，与右上角切换钮及木人头顶印章均留足净空）
          if (synergyMode && synergyRx) {
            const rxBanner = scene.add.container(145, -72)
            const rG = scene.add.graphics()
            const rT = inkText(scene, 0, 0, `${synergyRx.name}  +${rxDmg}`, {
              size: 13,
              color: '#fff8e1',
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
            const rwB = Math.round(rT.width + 22)
            rG.fillStyle(InkColor.cinnabar, 0.96)
            rG.fillRoundedRect(-Math.round(rwB / 2), -13, rwB, 26, 4)
            rG.lineStyle(1.2, 0xf5dfa2, 0.92)
            rG.strokeRoundedRect(-Math.round(rwB / 2), -13, rwB, 26, 4)
            rxBanner.add([rG, rT])
            rxBanner.setScale(0.85)
            fxLayer.add(rxBanner)
            activeTweens.push(
              scene.tweens.add({
                targets: rxBanner,
                y: -80,
                scale: 1,
                duration: 320,
                ease: 'Back.easeOut'
              })
            )
          }
          // 定格木人受击战报胶囊（招式动画结束后持续驻留，清晰读数）
          const readoutStr =
            synergyMode && synergyRx
              ? `受击 ${showCrit ? `暴击 ${critDmg}` : baseDmg}  ·  【${pal.char}·${heroStatus?.char || '印'}】+ ${synergyRx.name.split('【')[0]} +${rxDmg}`
              : `受击 ${showCrit ? `暴击 ${critDmg}` : baseDmg}  ·  已挂【${pal.char}·${heroStatus?.char || '印'}】`
          const roY = tier === 4 ? 46 : 58
          const roBox = scene.add.container(targetX - 18, roY)
          const roT = inkText(scene, 0, 0, readoutStr, {
            size: 12,
            color: '#fff3c4',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
          const roW = Math.min(340, Math.round(roT.width + 20))
          const roG = scene.add.graphics()
          roG.fillStyle(0x261d16, 0.94)
          roG.fillRoundedRect(-Math.round(roW / 2), -12, roW, 24, 4)
          roG.lineStyle(1, showCrit ? 0xe8c468 : pal.glow, 0.85)
          roG.strokeRoundedRect(-Math.round(roW / 2), -12, roW, 24, 4)
          roBox.add([roG, roT])
          fxLayer.add(roBox)
        })
      )
    }

    replayCastRef = () => triggerSkillCast(true)

    // 演武台底部中央重播钮
    sbInner.add(
      createInkButton(scene, 0, Math.round(sbH / 2 - 22), 166, 28, '◆ 再次发动战法（空格）', {
        fill: InkColor.cinnabar,
        hoverFill: 0xb53a32,
        textColor: '#fbf7ee',
        fontSize: 12,
        stroke: 0xf5dfa2,
        onClick: () => triggerSkillCast(true)
      })
    )

    // 首次渲染自动试演一次
    triggerSkillCast(false)

    // ===== 底部双栏决断区（左：当前阶特性 + 面板伤害预估 ｜ 右：解锁进度与一键跳转） =====
    const botY = 386
    const botH = 98
    const leftW = 508
    const rightW = sbW - leftW - 12
    const rightX = 22 + leftW + 12

    const lG = scene.add.graphics()
    lG.fillStyle(0xfcf9f2, 0.98)
    lG.fillRoundedRect(22, botY, leftW, botH, 6)
    lG.lineStyle(1.1, tier === 4 ? InkColor.cinnabar : pal.border, 0.55)
    lG.strokeRoundedRect(22, botY, leftW, botH, 6)
    lG.fillStyle(tier === 4 ? InkColor.cinnabar : pal.color, 0.94)
    lG.fillRoundedRect(22, botY, 4, botH, { tl: 6, bl: 6, tr: 0, br: 0 })
    dynamicGroup.add(lG)

    renderInlineChips(
      scene,
      dynamicGroup,
      36,
      botY + 12,
      22 + leftW - 14,
      meta.chips,
      tier === 4 ? InkColor.cinnabar : pal.color,
      tier === 4 ? InkText.cinnabar : pal.hex,
      tier === 4 ? 0xf6ece8 : pal.fill
    )
    dynamicGroup.add(
      inkText(scene, 36, botY + 46, meta.summary, {
        size: 12,
        color: '#1f1b16',
        bold: true,
        wrapWidth: leftW - 28,
        originX: 0,
        originY: 0
      })
    )
    const estNormal = Math.round(effStats.attack * meta.mult)
    const estCrit = Math.round(estNormal * (1 + effStats.critDamage))
    dynamicGroup.add(
      inkText(
        scene,
        36,
        botY + botH - 16,
        `基于当前攻击（${effStats.attack}）推算：普伤 ~${estNormal}  ｜  暴击 ~${estCrit}`,
        { size: 12, color: '#484236', bold: true, originX: 0, originY: 0.5 }
      )
    )

    // 右侧：解锁差距与直达入口
    const reachedTier = realStage >= tier
    const rG = scene.add.graphics()
    rG.fillStyle(reachedTier ? 0xeaf0e3 : 0xfffaf2, 0.98)
    rG.fillRoundedRect(rightX, botY, rightW, botH, 6)
    rG.lineStyle(1.1, reachedTier ? 0x3b6b38 : InkColor.cinnabar, 0.62)
    rG.strokeRoundedRect(rightX, botY, rightW, botH, 6)
    dynamicGroup.add(rG)

    if (reachedTier) {
      dynamicGroup.add(
        inkText(scene, Math.round(rightX + rightW / 2), botY + 34, `✓ 已达成 ${meta.tag}`, {
          size: 13,
          color: '#2c5929',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, Math.round(rightX + rightW / 2), botY + 62, '实战出阵即可施展此阶视效与威力', {
          size: 12,
          color: '#383228',
          originX: 0.5,
          originY: 0.5
        })
      )
    } else {
      const gapText =
        tier === 2
          ? `需佩带本命神兵《${exclusiveArtCfg?.name || '专属神兵'}》`
          : tier === 3
            ? '需 2★/4★ 并在神兵槽位镶嵌五行灵石'
            : '需 5★ 且双槽嵌满 Lv.5 神品灵石'
      const jumpLabel =
        tier === 4 && hero.star < 5 ? '前往北斗命盘升星 ▸' : '前往神兵灵石工坊 ▸'
      dynamicGroup.add(
        inkText(scene, rightX + 14, botY + 20, `◆ 解锁阶 ${['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'][tier]} 条件`, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 14, botY + 42, gapText, {
          size: 12,
          color: '#1f1b16',
          wrapWidth: rightW - 28,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        createInkButton(scene, Math.round(rightX + rightW / 2), botY + botH - 22, rightW - 28, 28, jumpLabel, {
          fill: InkColor.cinnabar,
          hoverFill: 0xb2362e,
          textColor: '#fbf7ee',
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            closeAll()
            if (tier === 4 && hero.star < 5) {
              showStarDestinyDetailDialog(ctx, hero, 4)
            } else {
              ctx.navigateToEquipment({
                returnScene: 'HeroListScene',
                returnHeroId: hero.id,
                tab: tier === 2 ? 'artifact' : 'gem',
                targetHeroId: hero.id,
                openForge: tier === 2
              })
            }
          }
        })
      )
    }

    const btnY = dialogH - 22
    dynamicGroup.add(
      inkText(scene, 24, btnY, '快捷键：1~4 切换四阶 · 空格 / R 立即重播', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      createInkButton(scene, dialogW - 104, btnY, 164, 30, '查看战法与特质全解 ▸', {
        fill: 0xfcf9f2,
        hoverFill: 0xf6ece8,
        textColor: InkText.cinnabar,
        fontSize: 12,
        stroke: InkColor.cinnabar,
        onClick: () => {
          closeAll()
          showSkillDetailDialog(ctx, hero, tier === 4 ? 'ultimate' : 'active')
        }
      })
    )
  }

  // 键盘快捷键：1~4 切换四阶、空格 / R 重播演武
  ;(['keydown-ONE', 'keydown-TWO', 'keydown-THREE', 'keydown-FOUR'] as const).forEach((evt, idx) => {
    const fn = () => {
      if (closed) return
      const nextTier = (idx + 1) as 1 | 2 | 3 | 4
      if (ctx.getSandboxTier() !== nextTier) {
        SoundFX.stamp(0.22)
        ctx.setSandboxTier(nextTier)
        renderSandbox()
      }
    }
    kbBindings.push({ evt, fn })
    scene.input?.keyboard?.on(evt, fn)
  })
  ;(['keydown-SPACE', 'keydown-R'] as const).forEach((evt) => {
    const fn = () => {
      if (closed) return
      replayCastRef?.()
    }
    kbBindings.push({ evt, fn })
    scene.input?.keyboard?.on(evt, fn)
  })

  renderSandbox()
}
