import Phaser from 'phaser'
import { SoundFX } from '@/effects/SoundFX'
import { Hero, WuXing, GemAffix } from '@/types'
import { EquipmentManager } from '@/core/equipment/EquipmentManager'
import {
  MAX_HERO_LEVEL,
  getExpRequiredForLevel,
  getLevelStatBonus,
  getMartialRealmName
} from '@/data/heroes/levelConfig'
import { getHeroConfig } from '@/data/heroes'
import {
  InkColor,
  InkText,
  inkText,
  createInkButton,
  inkToast,
  createInkDialog,
  drawBaguaWatermark,
  drawInkMeridianBody
} from '@/ui/InkTheme'

export interface EquipmentRouteParams {
  returnScene: 'HeroListScene'
  returnHeroId: string
  tab: 'artifact' | 'weapon' | 'gem'
  targetHeroId?: string
  openForge?: boolean
  openSynthesis?: boolean
  gemWuXing?: WuXing
}

export interface HeroEffectiveStats {
  attack: number
  attackSpeed: number
  attackRange: number
  critRate: number
  critDamage: number
}

export interface HeroDialogContext {
  scene: Phaser.Scene
  equipmentManager: EquipmentManager
  claimedBioTrials: Set<string>
  getHero: (heroId: string) => Hero | undefined
  getEffectiveStats: (hero: Hero) => HeroEffectiveStats
  getSoulStones: (heroId: string) => number
  addSoulStones: (heroId: string, amount: number) => void
  upgradeHeroStar: (heroId: string, cost: number) => void
  formatGemAffixText: (affix: GemAffix) => string
  getSandboxTier: () => 1 | 2 | 3 | 4
  setSandboxTier: (tier: 1 | 2 | 3 | 4) => void
  onHeroUpdated: (heroId: string) => void
  autoSave: () => void
  showMessage: (msg: string) => void
  navigateToEquipment: (params: EquipmentRouteParams) => void
}

interface AcupointNode {
  lv: number
  name: string
  realm: string
  meridian: string
  x: number
  y: number
  labelDx: number
  labelDy: number
  desc: string
  effectText: string
}

const ACUPOINTS: AcupointNode[] = [
  {
    lv: 1,
    name: '气海穴',
    realm: '初阵',
    meridian: '任脉 · 下丹田正中',
    x: 215,
    y: 318,
    labelDx: -56,
    labelDy: 0,
    desc: '先天元气汇聚之海，武者吐纳筑基之始。真气自丹田生发，四肢百骸初具战阵威仪。',
    effectText: '武道初境筑基 · 解锁武将出战与基础面板（攻击加成 +0%）'
  },
  {
    lv: 2,
    name: '关元穴',
    realm: '淬体',
    meridian: '任脉 · 丹田下三寸',
    x: 215,
    y: 358,
    labelDx: 56,
    labelDy: 0,
    desc: '男子藏精、女子蓄血之处。冲开此穴可培元固本，淬炼筋骨皮膜，挥刃力道倍增。',
    effectText: '淬炼筋骨皮膜 · 武将基础攻击力永久提升至 +4%'
  },
  {
    lv: 3,
    name: '涌泉穴',
    realm: '凝气',
    meridian: '足少阴肾经 · 足底正中',
    x: 156,
    y: 416,
    labelDx: -52,
    labelDy: 0,
    desc: '肾出于涌泉，如源泉自地底喷薄而出。贯通此穴可引大地厚重之气入体，下盘稳如泰山。',
    effectText: '引地脉精气凝练内息 · 武将基础攻击力永久提升至 +8%'
  },
  {
    lv: 4,
    name: '命门穴',
    realm: '破锋',
    meridian: '督脉 · 后腰脊柱正中',
    x: 252,
    y: 288,
    labelDx: 52,
    labelDy: 0,
    desc: '生命之门，督脉阳气生发之枢。真气由腹转背直透脊梁，腰马合一，破阵摧锋无坚不摧。',
    effectText: '腰马合一气透脊梁 · 武将基础攻击力永久提升至 +12%'
  },
  {
    lv: 5,
    name: '膻中穴',
    realm: '贯通',
    meridian: '任脉 · 胸堂两乳之间',
    x: 215,
    y: 224,
    labelDx: -56,
    labelDy: 0,
    desc: '中丹田宗气之所聚，心肺气机之枢纽。冲开膻中则胸中豪气干云，周身内息回环贯通。',
    effectText: '中丹田宗气大成 · 武将基础攻击力永久提升至 +16%'
  },
  {
    lv: 6,
    name: '肩井穴',
    realm: '宗师',
    meridian: '足少阳胆经 · 右肩脊枢',
    x: 268,
    y: 180,
    labelDx: 52,
    labelDy: -6,
    desc: '手足三阳经交会之要冲。气冲肩井，肩背劲力直达双臂，开合之间已具一代宗师气象。',
    effectText: '贯通肩臂三阳经脉 · 武将基础攻击力永久提升至 +20%'
  },
  {
    lv: 7,
    name: '曲池穴',
    realm: '止水',
    meridian: '手阳明大肠经 · 右肘弯处',
    x: 310,
    y: 238,
    labelDx: 46,
    labelDy: -8,
    desc: '经气至此如水入池。贯通曲池可令肘腕发劲圆转如意，沙场挽弓挥戈皆心如止水。',
    effectText: '气贯肘腕收放自如 · 武将基础攻击力永久提升至 +24%'
  },
  {
    lv: 8,
    name: '劳宫穴',
    realm: '天人',
    meridian: '手厥阴心包经 · 左掌中心',
    x: 124,
    y: 256,
    labelDx: -46,
    labelDy: 0,
    desc: '心包经之火穴，掌心吐劲之门户。真气透掌而出，与天地五行交感共鸣，臻至天人合一。',
    effectText: '掌心吐劲五行共鸣 · 武将基础攻击力永久提升至 +28%'
  },
  {
    lv: 9,
    name: '玉枕穴',
    realm: '无双',
    meridian: '足太阳膀胱经 · 后脑枕骨',
    x: 182,
    y: 144,
    labelDx: -56,
    labelDy: 0,
    desc: '督脉与太阳经上脑之天关。冲破玉枕铁壁，神识清明敏锐，纵横疆场国士无双。',
    effectText: '冲破脑后天关神识无双 · 武将基础攻击力永久提升至 +32%'
  },
  {
    lv: 10,
    name: '百会穴',
    realm: '化境',
    meridian: '督脉 · 头顶正中天灵',
    x: 215,
    y: 100,
    labelDx: 56,
    labelDy: 0,
    desc: '手足三阳与督脉之巅，百脉朝宗之会。贯通百会则三花聚顶、五气朝元，臻至武道十境大圆满！',
    effectText: '十境大圆满 · 武将基础攻击力达到局外武道上限 +36%！'
  }
]

/**
 * 武道十境 · 人体经脉穴位图弹窗
 */
export function showLevelDetailDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  initialSelectedLv?: number
): void {
  const { scene } = ctx
  const dialogW = 840
  const dialogH = 548
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2
  })
  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  const defaultLv =
    initialSelectedLv ?? (hero.level < MAX_HERO_LEVEL ? hero.level + 1 : MAX_HERO_LEVEL)
  let selectedLv = Math.max(1, Math.min(MAX_HERO_LEVEL, defaultLv))

  const learnAcupoint = (targetLv: number) => {
    if (hero.level >= MAX_HERO_LEVEL) {
      ctx.showMessage(`${hero.name} 已贯通全部十大要穴，臻至武道十境大圆满！`)
      return
    }
    const nextLv = hero.level + 1
    const cost = getExpRequiredForLevel(nextLv)
    if (hero.experience < cost) {
      ctx.showMessage(
        `功勋不足（当前拥有 ${hero.experience}/${cost} 功勋），可通过派遣武将出战通关获取功勋！`
      )
      return
    }
    const pt = ACUPOINTS.find(a => a.lv === nextLv)!
    hero.experience -= cost
    hero.level = nextLv
    selectedLv = nextLv < MAX_HERO_LEVEL ? nextLv + 1 : MAX_HERO_LEVEL

    SoundFX.thud(0.45)
    ctx.autoSave()
    ctx.onHeroUpdated(hero.id)

    const bonusPct = Math.round(getLevelStatBonus(hero.level) * 100)
    ctx.showMessage(
      `冲穴成功！${hero.name} 消耗 ${cost} 功勋贯通第 ${nextLv} 穴【${pt.name}】，晋升武道 Lv.${nextLv}（攻击 +${bonusPct}%）`
    )
    closeAll()
    showLevelDetailDialog(ctx, hero, targetLv > nextLv ? targetLv : selectedLv)
  }

  const lvBonusPct = Math.round(getLevelStatBonus(hero.level) * 100)

  panel.add(
    inkText(
      scene,
      Math.round(dialogW / 2),
      26,
      `【⚡ ${hero.name} · 武道十境人体经脉图（已贯通 ${hero.level}/${MAX_HERO_LEVEL} 穴 · 基础攻击 +${lvBonusPct}%）】`,
      {
        size: 18,
        color: InkText.strong,
        bold: true,
        originX: 0.5
      }
    )
  )
  panel.add(
    inkText(
      scene,
      Math.round(dialogW / 2),
      46,
      `当前拥有功勋：🎖️ ${hero.experience}   ·   点击穴位或右侧【冲穴学习】按钮消耗功勋依次贯通要穴`,
      {
        size: 13,
        color: InkText.wash,
        originX: 0.5
      }
    )
  )

  // 左侧：水墨人体经脉穴位图
  const chartX = 22
  const chartY = 64
  const chartW = 386
  const chartH = 424
  const cx = 215

  const chartBg = scene.add.graphics()
  chartBg.fillStyle(InkColor.paperDeep, 0.85)
  chartBg.fillRoundedRect(chartX, chartY, chartW, chartH, 6)
  chartBg.lineStyle(1.5, InkColor.ink, 0.65)
  chartBg.strokeRoundedRect(chartX, chartY, chartW, chartH, 6)
  chartBg.lineStyle(1, InkColor.inkFaint, 0.28)
  chartBg.strokeRoundedRect(chartX + 6, chartY + 6, chartW - 12, chartH - 12, 4)
  drawBaguaWatermark(chartBg, cx, 268, 102, 138)
  drawInkMeridianBody(chartBg, cx)
  panel.add(chartBg)

  for (const pt of ACUPOINTS) {
    const isUnlocked = hero.level >= pt.lv
    const isNext = hero.level + 1 === pt.lv
    const isSelected = selectedLv === pt.lv

    const nodeG = scene.add.graphics()
    if (isSelected) {
      nodeG.fillStyle(InkColor.cinnabar, 0.18)
      nodeG.fillCircle(pt.x, pt.y, 17)
      nodeG.lineStyle(1.8, InkColor.cinnabar, 0.95)
      nodeG.strokeCircle(pt.x, pt.y, 17)
    }

    if (isUnlocked) {
      nodeG.fillStyle(0xa0782f, 0.3)
      nodeG.fillCircle(pt.x, pt.y, 12)
      nodeG.fillStyle(InkColor.cinnabar, 1)
      nodeG.fillCircle(pt.x, pt.y, 8)
      nodeG.lineStyle(1.5, 0xf6e7c1, 0.95)
      nodeG.strokeCircle(pt.x, pt.y, 8)
    } else if (isNext) {
      nodeG.fillStyle(0xa0782f, 0.25)
      nodeG.fillCircle(pt.x, pt.y, 13)
      nodeG.fillStyle(InkColor.paperPanel, 1)
      nodeG.fillCircle(pt.x, pt.y, 8)
      nodeG.lineStyle(2, 0xa0782f, 1)
      nodeG.strokeCircle(pt.x, pt.y, 8)
      nodeG.fillStyle(InkColor.cinnabar, 0.9)
      nodeG.fillCircle(pt.x, pt.y, 4)
    } else {
      nodeG.fillStyle(InkColor.paperPanel, 0.9)
      nodeG.fillCircle(pt.x, pt.y, 8)
      nodeG.lineStyle(1.2, InkColor.inkFaint, 0.8)
      nodeG.strokeCircle(pt.x, pt.y, 8)
    }
    panel.add(nodeG)

    const lx = pt.x + pt.labelDx
    const ly = pt.y + pt.labelDy
    const leaderG = scene.add.graphics()
    leaderG.lineStyle(
      1,
      isUnlocked ? InkColor.cinnabar : isNext ? 0xa0782f : InkColor.inkFaint,
      0.65
    )
    leaderG.lineBetween(pt.x, pt.y, lx, ly)
    panel.add(leaderG)

    const tagW = 72
    const tagH = 20
    const tagBg = scene.add.rectangle(
      lx,
      ly,
      tagW,
      tagH,
      isSelected ? InkColor.paper : InkColor.paperPanel,
      0.95
    )
    tagBg.setStrokeStyle(
      isSelected ? 1.5 : 1,
      isUnlocked ? InkColor.cinnabar : isNext ? 0xa0782f : InkColor.inkFaint
    )
    tagBg.setInteractive({ useHandCursor: true })
    panel.add(tagBg)

    const dotHit = scene.add.circle(pt.x, pt.y, 15, 0x000000, 0.001)
    dotHit.setInteractive({ useHandCursor: true })
    panel.add(dotHit)

    panel.add(
      inkText(scene, lx, ly, `${pt.lv}·${pt.name.replace('穴', '')}`, {
        size: 12,
        color: isUnlocked ? InkText.cinnabar : isNext ? InkText.gold : InkText.wash,
        bold: isUnlocked || isNext || isSelected,
        originX: 0.5,
        originY: 0.5
      })
    )

    const onSelectOrLearn = () => {
      if (pt.lv === hero.level + 1 && selectedLv === pt.lv) {
        learnAcupoint(pt.lv)
        return
      }
      closeAll()
      showLevelDetailDialog(ctx, hero, pt.lv)
    }
    tagBg.on('pointerdown', onSelectOrLearn)
    dotHit.on('pointerdown', onSelectOrLearn)
  }

  panel.add(
    inkText(
      scene,
      Math.round(chartX + chartW / 2),
      chartY + chartH - 16,
      '● 朱砂已贯通    ◎ 金环可冲穴（再次点击直接冲穴）    ○ 未贯通',
      {
        size: 12,
        color: InkText.wash,
        originX: 0.5
      }
    )
  )

  // 右侧：选中穴位详解 + 消耗功勋冲穴 + 十大穴位总览
  const rightX = 424
  const rightW = 394
  const curPt = ACUPOINTS.find(a => a.lv === selectedLv) || ACUPOINTS[0]
  const isCurUnlocked = hero.level >= curPt.lv
  const isCurNext = hero.level + 1 === curPt.lv
  const curCost = getExpRequiredForLevel(curPt.lv)
  const canAffordCur = hero.experience >= curCost

  const detailCardH = 226
  const detailBg = scene.add.rectangle(
    Math.round(rightX + rightW / 2),
    Math.round(chartY + detailCardH / 2),
    rightW,
    detailCardH,
    InkColor.paperDeep,
    0.85
  )
  detailBg.setStrokeStyle(1.5, isCurUnlocked ? InkColor.cinnabar : 0xa0782f)
  panel.add(detailBg)

  const statusBadge = isCurUnlocked
    ? '✓ 已贯通'
    : isCurNext
      ? canAffordCur
        ? '✨ 当前可冲穴修习'
        : `⚠️ 功勋不足（需 ${curCost}）`
      : '🔒 需先贯通前序穴位'

  const curRealmName = curPt.realm.endsWith('境') ? curPt.realm : `${curPt.realm}境`
  panel.add(
    inkText(
      scene,
      rightX + 16,
      chartY + 14,
      `第 ${curPt.lv} 穴 · 【${curPt.name}】（武道${curRealmName} · Lv.${curPt.lv}）`,
      {
        size: 16,
        color: InkText.strong,
        bold: true
      }
    )
  )
  panel.add(
    inkText(scene, rightX + rightW - 16, chartY + 16, statusBadge, {
      size: 13,
      color: isCurUnlocked
        ? InkText.green
        : isCurNext && canAffordCur
          ? InkText.cinnabar
          : InkText.wash,
      bold: true,
      originX: 1
    })
  )

  panel.add(
    inkText(
      scene,
      rightX + 16,
      chartY + 42,
      `经脉部位：${curPt.meridian}   ｜   消耗功勋：🎖️ ${curCost}`,
      {
        size: 12,
        color: InkText.gold,
        bold: true
      }
    )
  )

  panel.add(
    inkText(scene, rightX + 16, chartY + 68, curPt.desc, {
      size: 12,
      color: InkText.ink,
      wrapWidth: rightW - 32
    })
  )

  const effectBox = scene.add.rectangle(
    Math.round(rightX + rightW / 2),
    chartY + 138,
    rightW - 32,
    34,
    InkColor.paperPanel,
    0.92
  )
  effectBox.setStrokeStyle(1, InkColor.inkFaint, 0.5)
  panel.add(effectBox)
  panel.add(
    inkText(scene, rightX + 26, chartY + 138, `⚡ 冲穴效果：${curPt.effectText}`, {
      size: 13,
      color: InkText.cinnabar,
      bold: true,
      originY: 0.5
    })
  )

  if (hero.level >= MAX_HERO_LEVEL) {
    panel.add(
      inkText(
        scene,
        Math.round(rightX + rightW / 2),
        chartY + 190,
        '★ 奇经八脉十大要穴已全部贯通（武道十境大圆满）',
        {
          size: 13,
          color: InkText.cinnabar,
          bold: true,
          originX: 0.5,
          originY: 0.5
        }
      )
    )
  } else {
    const nextPt = ACUPOINTS.find(a => a.lv === hero.level + 1)!
    const cost = getExpRequiredForLevel(nextPt.lv)
    const canAfford = hero.experience >= cost

    const btnLabel = canAfford
      ? `⚡ 消耗 ${cost} 功勋 · 冲开【${nextPt.name}】(晋升 Lv.${nextPt.lv})`
      : `⚡ 功勋不足（需 ${cost} 功勋 · 当前拥有 ${hero.experience}）`

    const learnBtn = createInkButton(
      scene,
      Math.round(rightX + rightW / 2),
      chartY + 190,
      rightW - 32,
      36,
      btnLabel,
      {
        fill: canAfford ? InkColor.cinnabar : InkColor.paperPanel,
        hoverFill: canAfford ? 0xb2362e : InkColor.paperDeep,
        textColor: canAfford ? InkText.paper : InkText.faint,
        fontSize: 13,
        stroke: canAfford ? 0xa0782f : InkColor.inkFaint,
        onClick: () => {
          if (!canAfford) {
            ctx.showMessage(
              `功勋不足（当前拥有 ${hero.experience}/${cost} 功勋），可通过派遣武将出战通关获取功勋！`
            )
            return
          }
          learnAcupoint(nextPt.lv)
        }
      }
    )
    panel.add(learnBtn)
  }

  // 十大要穴快捷总览矩阵（5列 × 2行）
  const gridTop = chartY + detailCardH + 14
  const gridH = 184
  const gridBg = scene.add.rectangle(
    Math.round(rightX + rightW / 2),
    Math.round(gridTop + gridH / 2),
    rightW,
    gridH,
    InkColor.paperDeep,
    0.72
  )
  gridBg.setStrokeStyle(1, InkColor.inkFaint, 0.55)
  panel.add(gridBg)

  panel.add(
    inkText(
      scene,
      rightX + 14,
      gridTop + 10,
      '【奇经八脉 · 十大要穴修习进度（点击可切换查看或消耗功勋学习）】',
      {
        size: 12,
        color: InkText.strong,
        bold: true
      }
    )
  )

  const cellW = 70
  const cellH = 62
  const cellGapX = 6
  const cellGapY = 8
  const startCellX = rightX + 13
  const startCellY = gridTop + 36

  ACUPOINTS.forEach((pt, idx) => {
    const col = idx % 5
    const row = Math.floor(idx / 5)
    const cxCell = Math.round(startCellX + col * (cellW + cellGapX) + cellW / 2)
    const cyCell = Math.round(startCellY + row * (cellH + cellGapY) + cellH / 2)
    const unlocked = hero.level >= pt.lv
    const isNext = hero.level + 1 === pt.lv
    const isSel = selectedLv === pt.lv
    const cost = getExpRequiredForLevel(pt.lv)

    const cBg = scene.add.rectangle(
      cxCell,
      cyCell,
      cellW,
      cellH,
      isSel ? InkColor.paper : unlocked ? InkColor.paperDeep : InkColor.paperPanel,
      0.95
    )
    cBg.setStrokeStyle(
      isSel ? 2 : 1,
      unlocked ? InkColor.cinnabar : isNext ? 0xa0782f : InkColor.inkFaint
    )
    cBg.setInteractive({ useHandCursor: true })
    panel.add(cBg)

    panel.add(
      inkText(scene, cxCell, cyCell - 17, `Lv.${pt.lv} ${pt.realm}`, {
        size: 12,
        color: unlocked ? InkText.cinnabar : isNext ? InkText.gold : InkText.faint,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    panel.add(
      inkText(scene, cxCell, cyCell + 1, pt.name, {
        size: 12,
        color: unlocked ? InkText.strong : InkText.wash,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const subLabel = unlocked
      ? `✓ +${(pt.lv - 1) * 4}%`
      : isNext
        ? hero.experience >= cost
          ? `可学·${cost}`
          : `需${cost}`
        : `+${(pt.lv - 1) * 4}%`

    panel.add(
      inkText(scene, cxCell, cyCell + 18, subLabel, {
        size: 12,
        color: unlocked
          ? InkText.green
          : isNext && hero.experience >= cost
            ? InkText.cinnabar
            : InkText.faint,
        bold: unlocked || isNext,
        originX: 0.5,
        originY: 0.5
      })
    )

    cBg.on('pointerdown', () => {
      if (isNext && isSel) {
        if (hero.experience < cost) {
          ctx.showMessage(
            `功勋不足（当前拥有 ${hero.experience}/${cost} 功勋），可通过派遣武将出战通关获取功勋！`
          )
          return
        }
        learnAcupoint(pt.lv)
      } else {
        closeAll()
        showLevelDetailDialog(ctx, hero, pt.lv)
      }
    })
  })

  const closeBtn = createInkButton(
    scene,
    Math.round(dialogW / 2),
    dialogH - 28,
    140,
    30,
    '关闭经脉图',
    {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 13,
      onClick: closeAll
    }
  )
  panel.add(closeBtn)
}

/**
 * 北斗将星命盘弹窗（支持点亮命星与传记领将魂）
 */
export function showStarDestinyDetailDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  inspectedStarIdx?: number
): void {
  const { scene } = ctx
  const dialogW = 880
  const dialogH = 556
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2
  })
  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  const cfg = getHeroConfig(hero.id)
  const soulStones = ctx.getSoulStones(hero.id)
  const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
  const canUpgrade = hero.star < 5 && soulStones >= required
  const activeIdx = inspectedStarIdx ?? Math.min(4, Math.max(0, hero.star - 1))

  panel.add(
    inkText(
      scene,
      Math.round(dialogW / 2),
      25,
      `【⭐ ${hero.name} · 北斗七星命盘（当前 ${hero.star}★ · 专属将魂 ${soulStones}/${hero.star < 5 ? required : '已满'}）】`,
      {
        size: 19,
        color: InkText.strong,
        bold: true,
        originX: 0.5
      }
    )
  )
  panel.add(
    inkText(
      scene,
      Math.round(dialogW / 2),
      45,
      '斗魁四星掌神兵与特质，斗柄三星定天命与列传 —— 点击任意星辰可查看详解或点亮命星',
      {
        size: 13,
        color: InkText.wash,
        originX: 0.5
      }
    )
  )

  const skyX = 20
  const skyY = 62
  const skyW = 840
  const skyH = 368
  const skyG = scene.add.graphics()
  skyG.fillStyle(InkColor.paperDeep, 0.9)
  skyG.fillRoundedRect(skyX, skyY, skyW, skyH, 6)
  skyG.lineStyle(1.5, 0xa0782f, 0.65)
  skyG.strokeRoundedRect(skyX, skyY, skyW, skyH, 6)

  skyG.lineStyle(1, InkColor.inkFaint, 0.2)
  skyG.strokeCircle(Math.round(dialogW / 2), skyY + 120, 180)
  skyG.strokeCircle(Math.round(dialogW / 2), skyY + 120, 290)
  const bgStars = [
    [60, 88],
    [150, 102],
    [270, 92],
    [380, 86],
    [500, 94],
    [620, 84],
    [740, 96],
    [820, 110],
    [118, 220],
    [488, 218],
    [615, 206]
  ]
  for (const [bx, by] of bgStars) {
    skyG.fillStyle(0xa0782f, 0.25)
    skyG.fillCircle(bx, by, 2)
  }

  const BEIDOU_STARS = [
    {
      index: 0,
      starName: '天枢 · 1★',
      ancientTitle: '贪狼星 · 斗魁首星',
      starReq: 1,
      title: '初露锋芒',
      x: 84,
      y: 118,
      unlocked: hero.star >= 1,
      isCurrent: hero.star === 1,
      shortLines: ['普攻附着 25%', '解锁原始战法', '可佩本命神兵'],
      fullDetail:
        '【天枢 · 1★ 初露锋芒】普攻五行附着率 25%；解锁武将原始主动战法与基础被动，可佩戴凡品兵器与本命神兵。'
    },
    {
      index: 1,
      starName: '天璇 · 2★',
      ancientTitle: '巨门星 · 斗魁二星',
      starReq: 2,
      title: '威名远播',
      x: 202,
      y: 182,
      unlocked: hero.star >= 2,
      isCurrent: hero.star === 2,
      shortLines: ['普攻附着 40%', '解锁2★同源槽', '部署军费 -2'],
      fullDetail:
        '【天璇 · 2★ 威名远播】普攻五行附着率提升至 40%；打通神兵【2★同源灵石槽】激活同源共鸣；局内部署军费永久 -2。'
    },
    {
      index: 2,
      starName: '天玑 · 3★',
      ancientTitle: '禄存星 · 斗魁三星',
      starReq: 3,
      title: '独当一面',
      x: 320,
      y: 196,
      unlocked: hero.star >= 3,
      isCurrent: hero.star === 3,
      shortLines: [
        '普攻附着 50%',
        '觉醒3★本命特质',
        (cfg?.star3TraitName || '专属特质').replace(/[【】]/g, '')
      ],
      fullDetail: `【天玑 · 3★ 独当一面】普攻五行附着率提升至 50%；觉醒本命特质${cfg?.star3TraitName || ''}：${cfg?.star3TraitDesc || '专属元素联动机制'}。`
    },
    {
      index: 3,
      starName: '天权 · 4★',
      ancientTitle: '文曲星 · 斗魁四星',
      starReq: 4,
      title: '威震华夏',
      x: 438,
      y: 136,
      unlocked: hero.star >= 4,
      isCurrent: hero.star === 4,
      shortLines: ['普攻附着 65%', '解锁4★相生槽', '破Boss铁壁×1.5'],
      fullDetail:
        '【天权 · 4★ 威震华夏】普攻五行附着率提升至 65%；打通神兵【4★相生灵石槽】实现双槽共鸣；相生反应破除 Boss 五行铁壁效率提升至 1.5 倍。'
    },
    {
      index: 4,
      starName: '玉衡 · 5★',
      ancientTitle: '廉贞星 · 斗柄首星',
      starReq: 5,
      title: '五虎天命',
      x: 556,
      y: 158,
      unlocked: hero.star >= 5,
      isCurrent: hero.star === 5,
      shortLines: ['普攻附着 80%', '解锁5★圣兽大招', '战法充能+8%'],
      fullDetail:
        '【玉衡 · 5★ 五虎天命】普攻五行附着率登顶 80%；解锁双 Lv.5 灵石【五行圣兽终极大招】资格；每次释放战法立即为军令台充能 +8%。'
    },
    {
      index: 5,
      starName: '开阳 · 辅星',
      ancientTitle: '武曲星 · 斗柄二星',
      starReq: 1,
      title: '名将列传',
      x: 674,
      y: 126,
      unlocked: true,
      isCurrent: false,
      shortLines: ['名将传记试炼', '免费领专属将魂', '助阵命星晋升'],
      fullDetail:
        '【开阳 · 武曲列传】掌管五虎名将生平传记试炼。点击此星或下方【名将传记】按钮可免费领取专属将魂，用于点亮天璇至玉衡命星。'
    },
    {
      index: 6,
      starName: '瑶光 · 极星',
      ancientTitle: '破军星 · 斗柄尾星',
      starReq: 5,
      title: '圣兽法相',
      x: 792,
      y: 174,
      unlocked: hero.star >= 5,
      isCurrent: false,
      shortLines: ['伴随5★玉衡点亮', '圣兽法相降世', '诗号卷轴切入'],
      fullDetail:
        '【瑶光 · 破军极意】北斗斗柄所指，破军克敌。当 5★ 玉衡点亮且双槽镶嵌 Lv.5 灵石时，战法释放触发战场聚焦、名将诗号切入与圣兽法相降临！'
    }
  ]

  skyG.lineStyle(1.2, 0xa0782f, 0.35)
  skyG.lineBetween(BEIDOU_STARS[3].x, BEIDOU_STARS[3].y, BEIDOU_STARS[0].x, BEIDOU_STARS[0].y)

  for (let i = 0; i < BEIDOU_STARS.length - 1; i++) {
    const s1 = BEIDOU_STARS[i]
    const s2 = BEIDOU_STARS[i + 1]
    const lit = s1.unlocked && s2.unlocked
    if (lit) {
      skyG.lineStyle(5, 0xa0782f, 0.22)
      skyG.lineBetween(s1.x, s1.y, s2.x, s2.y)
      skyG.lineStyle(2.4, InkColor.cinnabar, 0.92)
      skyG.lineBetween(s1.x, s1.y, s2.x, s2.y)
    } else {
      skyG.lineStyle(1.6, InkColor.inkFaint, 0.55)
      skyG.lineBetween(s1.x, s1.y, s2.x, s2.y)
    }
  }
  panel.add(skyG)

  for (const st of BEIDOU_STARS) {
    const isSelected = activeIdx === st.index
    const isNextToLight = st.index < 5 && st.starReq === hero.star + 1

    const starG = scene.add.graphics()
    const descCardTop = st.y + 28
    const descCardH = 114
    const descCardW = 108
    const descCardCenterY = Math.round(descCardTop + descCardH / 2)

    starG.lineStyle(
      1.2,
      st.unlocked ? InkColor.cinnabar : isNextToLight ? 0xa0782f : InkColor.inkFaint,
      0.65
    )
    starG.lineBetween(st.x, st.y + 12, st.x, descCardTop)

    if (isSelected) {
      starG.fillStyle(InkColor.cinnabar, 0.18)
      starG.fillCircle(st.x, st.y, 20)
      starG.lineStyle(1.6, InkColor.cinnabar, 0.95)
      starG.strokeCircle(st.x, st.y, 20)
    }

    if (st.unlocked) {
      starG.fillStyle(0xa0782f, 0.32)
      starG.fillCircle(st.x, st.y, 14)
      starG.fillStyle(InkColor.cinnabar, 1)
      starG.fillCircle(st.x, st.y, 9)
      starG.fillStyle(0xfff3d1, 1)
      starG.fillCircle(st.x, st.y, 4)
      starG.lineStyle(1.6, 0xfff3d1, 0.9)
      starG.lineBetween(st.x - 13, st.y, st.x + 13, st.y)
      starG.lineBetween(st.x, st.y - 13, st.x, st.y + 13)
    } else if (isNextToLight) {
      starG.fillStyle(0xa0782f, 0.25)
      starG.fillCircle(st.x, st.y, 13)
      starG.fillStyle(InkColor.paperPanel, 1)
      starG.fillCircle(st.x, st.y, 8)
      starG.lineStyle(2, 0xa0782f, 1)
      starG.strokeCircle(st.x, st.y, 8)
    } else {
      starG.fillStyle(InkColor.paperPanel, 0.9)
      starG.fillCircle(st.x, st.y, 8)
      starG.lineStyle(1.2, InkColor.inkFaint, 0.75)
      starG.strokeCircle(st.x, st.y, 8)
    }
    panel.add(starG)

    panel.add(
      inkText(scene, st.x, st.y - 22, st.starName, {
        size: 12,
        color: st.unlocked ? InkText.cinnabar : isNextToLight ? InkText.gold : InkText.wash,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const cardBg = scene.add.rectangle(
      st.x,
      descCardCenterY,
      descCardW,
      descCardH,
      isSelected ? InkColor.paper : st.unlocked ? InkColor.paperPanel : InkColor.paperDeep,
      st.unlocked || isSelected ? 0.96 : 0.75
    )
    cardBg.setStrokeStyle(
      isSelected ? 2 : 1,
      isSelected
        ? InkColor.cinnabar
        : st.unlocked
          ? 0xa0782f
          : isNextToLight
            ? InkColor.cinnabar
            : InkColor.inkFaint
    )
    cardBg.setInteractive({ useHandCursor: true })
    panel.add(cardBg)

    const starHit = scene.add.circle(st.x, st.y, 18, 0x000000, 0.001)
    starHit.setInteractive({ useHandCursor: true })
    panel.add(starHit)

    const stateIcon = st.unlocked ? '★' : isNextToLight ? '✨' : '🔒'
    panel.add(
      inkText(scene, st.x, descCardTop + 14, `${stateIcon}【${st.title}】`, {
        size: 13,
        color: st.unlocked ? InkText.strong : isNextToLight ? InkText.cinnabar : InkText.wash,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const sepG = scene.add.graphics()
    sepG.lineStyle(1, InkColor.inkFaint, 0.35)
    sepG.lineBetween(st.x - 44, descCardTop + 26, st.x + 44, descCardTop + 26)
    panel.add(sepG)

    st.shortLines.forEach((line, lIdx) => {
      panel.add(
        inkText(scene, st.x, descCardTop + 42 + lIdx * 22, line, {
          size: 12,
          color:
            lIdx === 0 && st.unlocked
              ? InkText.cinnabar
              : st.unlocked
                ? InkText.ink
                : InkText.wash,
          bold: lIdx === 0,
          originX: 0.5,
          originY: 0.5
        })
      )
    })

    const footText =
      st.index === 5
        ? '点击领将魂 ▸'
        : st.isCurrent
          ? '● 当前星级'
          : st.unlocked
            ? '✓ 已点亮'
            : isNextToLight
              ? canUpgrade
                ? '⚡ 点击点亮!'
                : `需 ${required} 将魂`
              : `需 ${st.starReq}★`

    panel.add(
      inkText(scene, st.x, descCardTop + descCardH - 11, footText, {
        size: 12,
        color:
          st.index === 5 || (isNextToLight && canUpgrade)
            ? InkText.cinnabar
            : st.unlocked
              ? InkText.green
              : InkText.wash,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const onClickStar = () => {
      if (st.index === 5) {
        closeAll()
        showBiographyTrialDialog(ctx, hero)
        return
      }
      if (isNextToLight && canUpgrade && isSelected) {
        closeAll()
        ctx.upgradeHeroStar(hero.id, required)
        showStarDestinyDetailDialog(ctx, hero, st.index)
        return
      }
      closeAll()
      showStarDestinyDetailDialog(ctx, hero, st.index)
    }
    cardBg.on('pointerdown', onClickStar)
    starHit.on('pointerdown', onClickStar)
  }

  const curStar = BEIDOU_STARS[activeIdx] || BEIDOU_STARS[0]
  const bannerY = 442
  const bannerBg = scene.add.rectangle(
    Math.round(dialogW / 2),
    bannerY + 24,
    840,
    48,
    InkColor.paperDeep,
    0.85
  )
  bannerBg.setStrokeStyle(1, InkColor.cinnabar, 0.55)
  panel.add(bannerBg)

  panel.add(
    inkText(scene, 36, bannerY + 24, `${curStar.ancientTitle}  ｜  ${curStar.fullDetail}`, {
      size: 13,
      color: InkText.ink,
      bold: true,
      originY: 0.5,
      wrapWidth: 808
    })
  )

  const btnY = dialogH - 28
  const bioBtn = createInkButton(
    scene,
    Math.round(dialogW / 2 - 160),
    btnY,
    156,
    30,
    '📜 名将传记 (领将魂)',
    {
      fill: InkColor.paperDeep,
      hoverFill: 0xc5b795,
      textColor: InkText.cinnabar,
      fontSize: 13,
      stroke: InkColor.cinnabar,
      onClick: () => {
        closeAll()
        showBiographyTrialDialog(ctx, hero)
      }
    }
  )
  panel.add(bioBtn)

  if (hero.star < 5) {
    const upBtn = createInkButton(
      scene,
      Math.round(dialogW / 2 + 8),
      btnY,
      148,
      30,
      `✨ 点亮 ${hero.star + 1}★ 命星`,
      {
        fill: canUpgrade ? InkColor.cinnabar : InkColor.paperPanel,
        hoverFill: canUpgrade ? 0xb2362e : InkColor.paperDeep,
        textColor: canUpgrade ? InkText.paper : InkText.faint,
        fontSize: 13,
        stroke: canUpgrade ? InkColor.cinnabar : InkColor.inkFaint,
        onClick: () => {
          if (!canUpgrade) {
            ctx.showMessage(
              `专属将魂不足（${soulStones}/${required}），可先点击【名将传记】免费领取`
            )
            return
          }
          closeAll()
          ctx.upgradeHeroStar(hero.id, required)
          showStarDestinyDetailDialog(ctx, hero, hero.star - 1)
        }
      }
    )
    panel.add(upBtn)
  }

  const closeBtn = createInkButton(
    scene,
    Math.round(dialogW / 2 + 168),
    btnY,
    112,
    30,
    '关闭命盘',
    {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 13,
      onClick: closeAll
    }
  )
  panel.add(closeBtn)
}

/**
 * 五大基础属性来源拆解与“局外 ≤ +50% 保下限”铁律说明弹窗
 */
export function showStatBreakdownDialog(ctx: HeroDialogContext, hero: Hero): void {
  const { scene } = ctx
  const dialogW = 600
  const dialogH = 400
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2
  })
  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  const stats = ctx.getEffectiveStats(hero)
  const lvBonusPct = Math.round(getLevelStatBonus(hero.level) * 100)
  const gemBonuses = ctx.equipmentManager.getHeroGemStatBonuses(hero.id)
  const atkOutPct =
    hero.baseStats.attack > 0
      ? Math.round(((stats.attack - hero.baseStats.attack) / hero.baseStats.attack) * 100)
      : 0
  const spdOutPct =
    hero.baseStats.attackSpeed > 0
      ? Math.round(
          ((stats.attackSpeed - hero.baseStats.attackSpeed) / hero.baseStats.attackSpeed) * 100
        )
      : 0
  const rngOutPct =
    hero.baseStats.attackRange > 0
      ? Math.round(
          ((stats.attackRange - hero.baseStats.attackRange) / hero.baseStats.attackRange) * 100
        )
      : 0

  panel.add(
    inkText(scene, Math.round(dialogW / 2), 28, `【📊 ${hero.name} · 五维属性来源拆解】`, {
      size: 19,
      color: InkText.strong,
      bold: true,
      originX: 0.5
    })
  )
  panel.add(
    inkText(
      scene,
      Math.round(dialogW / 2),
      52,
      '第一性原理铁律：局外养成总增益上限 ≤ +50%（局外保下限，局内相生与锦囊定上限）',
      {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 0.5
      }
    )
  )

  const rows = [
    {
      name: '攻击力 (Attack)',
      finalVal: `${stats.attack}`,
      baseVal: `${hero.baseStats.attack}`,
      detail: `武道Lv.${hero.level}${getMartialRealmName(hero.level)} (+${lvBonusPct}%) + 灵石 (+${Math.round(gemBonuses.attackPercent * 100)}%) + 军备  →  局外合计 +${atkOutPct}% (上限+50%)`
    },
    {
      name: '攻击速度 (Attack Speed)',
      finalVal: `${stats.attackSpeed.toFixed(2)}/s`,
      baseVal: `${hero.baseStats.attackSpeed.toFixed(2)}/s`,
      detail: `灵石 (+${Math.round(gemBonuses.attackSpeedPercent * 100)}%) + 军备加成  →  局外合计 +${spdOutPct}% (上限+50%)`
    },
    {
      name: '攻击范围 (Range)',
      finalVal: `${stats.attackRange}px`,
      baseVal: `${hero.baseStats.attackRange}px`,
      detail: `灵石 (+${gemBonuses.attackRangeFlat}px) + 军备加成  →  局外合计 +${rngOutPct}% (上限+50%)`
    },
    {
      name: '暴击几率 (Crit Rate)',
      finalVal: `${Math.round(stats.critRate * 100)}%`,
      baseVal: `${Math.round((hero.baseStats.critRate ?? 0.1) * 100)}%`,
      detail: `灵石 (+${(gemBonuses.critRateBonus * 100).toFixed(1)}%) + 军备加成（实战对抗敌军【韧性】）`
    },
    {
      name: '暴击伤害 (Crit Damage)',
      finalVal: `+${Math.round(stats.critDamage * 100)}%`,
      baseVal: `+${Math.round((hero.baseStats.critDamage ?? 0.5) * 100)}%`,
      detail: `灵石 (+${(gemBonuses.critDamageBonus * 100).toFixed(1)}%) + 军备加成（实战对抗敌军【刚毅】）`
    }
  ]

  let ry = 80
  rows.forEach(r => {
    const box = scene.add.rectangle(
      Math.round(dialogW / 2),
      ry + 22,
      dialogW - 44,
      44,
      InkColor.paperDeep,
      0.7
    )
    box.setStrokeStyle(1, InkColor.inkFaint, 0.5)
    panel.add(box)

    panel.add(
      inkText(scene, 36, ry + 13, `${r.name}：${r.finalVal}`, {
        size: 14,
        color: InkText.strong,
        bold: true
      })
    )
    panel.add(
      inkText(scene, dialogW - 36, ry + 13, `初始基准：${r.baseVal}`, {
        size: 13,
        color: InkText.wash,
        originX: 1
      })
    )
    panel.add(
      inkText(scene, 36, ry + 32, r.detail, {
        size: 13,
        color: InkText.ink
      })
    )
    ry += 50
  })

  panel.add(
    createInkButton(scene, Math.round(dialogW / 2), dialogH - 28, 108, 30, '关闭拆解', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 13,
      onClick: closeAll
    })
  )
}

const BIO_TRIALS_MAP: Record<string, { id: string; title: string; desc: string; reward: number }[]> =
  {
    hero_guanyu: [
      {
        id: 'guanyu_1',
        title: '传记一 · 温酒斩华雄',
        desc: '派遣关羽出战并累计触发 10 次【木·毒】侵蚀',
        reward: 1
      },
      {
        id: 'guanyu_2',
        title: '传记二 · 水淹七军',
        desc: '单局内以关羽触发 5 次水生木【滋养·蔓延】藤蔓定身',
        reward: 1
      },
      {
        id: 'guanyu_3',
        title: '传记三 · 威震华夏',
        desc: '单局内触发 8 次木生火【燎原·焚尽】并击败镇守统帅',
        reward: 2
      }
    ],
    hero_huangzhong: [
      {
        id: 'hz_1',
        title: '传记一 · 百步穿杨',
        desc: '派遣黄忠出战并在最远射程命中敌军 15 次',
        reward: 1
      },
      {
        id: 'hz_2',
        title: '传记二 · 烈弓焚营',
        desc: '单局内以黄忠引爆 6 次木生火【燎原·焚尽】火海',
        reward: 1
      },
      {
        id: 'hz_3',
        title: '传记三 · 定军斩渊',
        desc: '单局内以黄忠触发 6 次火生土【熔岩·焦土】并破除统帅铁壁',
        reward: 2
      }
    ],
    hero_zhangfei: [
      {
        id: 'zf_1',
        title: '传记一 · 当阳怒吼',
        desc: '派遣张飞出战并累计使 15 名敌军陷入【土·重】削韧',
        reward: 1
      },
      {
        id: 'zf_2',
        title: '传记二 · 焦土震岳',
        desc: '单局内触发 5 次火生土【熔岩·焦土】并打出负重内震',
        reward: 1
      },
      {
        id: 'zf_3',
        title: '传记三 · 据水断桥',
        desc: '单局内触发 6 次土生金【淬刃·锋芒】并守护帅营不失',
        reward: 2
      }
    ],
    hero_machao: [
      {
        id: 'mc_1',
        title: '传记一 · 西凉锦马超',
        desc: '派遣马超出战并累计触发 15 次【金·裂】破甲流血',
        reward: 1
      },
      {
        id: 'mc_2',
        title: '传记二 · 潼关割袍',
        desc: '单局内以马超触发 6 次土生金【淬刃·锋芒】剑气迸射',
        reward: 1
      },
      {
        id: 'mc_3',
        title: '传记三 · 渭水筑冰城',
        desc: '单局内触发 6 次金生水【寒芒·碎冰】冻结敌军主力',
        reward: 2
      }
    ],
    hero_zhaoyun: [
      {
        id: 'zy_1',
        title: '传记一 · 白马银枪',
        desc: '派遣赵云出战并累计触发 15 次【水·湿】迟滞减速',
        reward: 1
      },
      {
        id: 'zy_2',
        title: '传记二 · 汉水拒曹',
        desc: '单局内以赵云触发 6 次金生水【寒芒·碎冰】绝对冰封',
        reward: 1
      },
      {
        id: 'zy_3',
        title: '传记三 · 长坂七进七出',
        desc: '单局内触发 6 次水生木【滋养·蔓延】并满血通关战役',
        reward: 2
      }
    ]
  }

/**
 * 名将传记试炼弹窗
 */
export function showBiographyTrialDialog(ctx: HeroDialogContext, hero: Hero): void {
  const { scene } = ctx
  const dialogW = 580
  const dialogH = 360
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2
  })
  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  panel.add(
    inkText(scene, Math.round(dialogW / 2), 26, `【📜 ${hero.name} · 名将传记试炼】`, {
      size: 20,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5
    })
  )
  panel.add(
    inkText(
      scene,
      Math.round(dialogW / 2),
      50,
      '达成名将实战传记壮举即可领取专属将魂（共 4 块，保底点亮 2★【同源槽】与 3★【本命特质】）',
      {
        size: 12,
        color: InkText.wash,
        originX: 0.5
      }
    )
  )

  const trials = BIO_TRIALS_MAP[hero.id] || BIO_TRIALS_MAP.hero_guanyu
  let rowY = 98
  for (const t of trials) {
    const claimed = ctx.claimedBioTrials.has(t.id)
    const currentRowY = rowY
    const rowBg = scene.add.rectangle(
      Math.round(dialogW / 2),
      currentRowY,
      dialogW - 44,
      58,
      InkColor.paperDeep,
      0.75
    )
    rowBg.setStrokeStyle(1, claimed ? 0x5f7a4a : InkColor.cinnabar)
    panel.add(rowBg)

    panel.add(
      inkText(scene, 36, currentRowY - 11, `${t.title}  （奖励: 💎 ${hero.name}将魂 ×${t.reward}）`, {
        size: 14,
        color: InkText.strong,
        bold: true
      })
    )
    panel.add(
      inkText(scene, 36, currentRowY + 11, t.desc, {
        size: 12,
        color: InkText.wash
      })
    )

    if (claimed) {
      panel.add(
        inkText(scene, dialogW - 88, currentRowY, '✓ 已领取', {
          size: 13,
          color: InkText.green,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    } else {
      const claimBtn = createInkButton(scene, dialogW - 88, currentRowY, 100, 30, '领取将魂', {
        fill: InkColor.cinnabar,
        hoverFill: 0xb53a32,
        textColor: '#ffffff',
        fontSize: 12,
        onClick: () => {
          ctx.claimedBioTrials.add(t.id)
          ctx.addSoulStones(hero.id, t.reward)
          ctx.autoSave()
          inkToast(scene, `完成【${t.title}】，获得 ${hero.name}将魂 ×${t.reward}！`)
          claimBtn.destroy()
          rowBg.setStrokeStyle(1, 0x5f7a4a)
          panel.add(
            inkText(scene, dialogW - 88, currentRowY, '✓ 已领取', {
              size: 13,
              color: InkText.green,
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
          )
          ctx.onHeroUpdated(hero.id)
        }
      })
      panel.add(claimBtn)
    }

    rowY += 68
  }

  const closeBtn = createInkButton(scene, Math.round(dialogW / 2), dialogH - 26, 100, 30, '关闭卷轴', {
    fill: InkColor.paperDeep,
    hoverFill: InkColor.paper,
    textColor: InkText.ink,
    fontSize: 13,
    onClick: closeAll
  })
  panel.add(closeBtn)
}
