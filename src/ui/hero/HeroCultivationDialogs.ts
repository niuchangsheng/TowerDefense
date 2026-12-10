import Phaser from 'phaser'
import { SoundFX } from '@/effects/SoundFX'
import { Hero, WuXing, GemAffix } from '@/types'
import { EquipmentManager } from '@/core/equipment/EquipmentManager'
import { SaveManager } from '@/core/save/SaveManager'
import { ProgressionManager } from '@/core/progression/ProgressionManager'
import {
  MAX_HERO_LEVEL,
  getExpRequiredForLevel,
  getLevelStatBonus
} from '@/data/heroes/levelConfig'
import { getHeroConfig, getStarAttachmentRate } from '@/data/heroes'
import { artifacts } from '@/data/equipment'
import { WUXING_PALETTE } from '@/data/mechanics'
import {
  InkColor,
  InkText,
  inkText,
  createInkButton,
  createInkDialog,
  drawBaguaWatermark,
  drawInkMeridianBody
} from '@/ui/InkTheme'
import { showSkillDetailDialog, showSkillSandboxDialog } from './HeroSkillDialogs'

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
  selectHero?: (heroId: string) => void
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
}

const ACUPOINTS: AcupointNode[] = [
  {
    lv: 1,
    name: '气海穴',
    realm: '初阵',
    meridian: '任脉 · 下丹田正中',
    x: 224,
    y: 316,
    labelDx: -68,
    labelDy: 0,
    desc: '先天元气汇聚之海，吐纳筑基之始，四肢百骸初具战阵威仪。'
  },
  {
    lv: 2,
    name: '关元穴',
    realm: '淬体',
    meridian: '任脉 · 丹田下三寸',
    x: 224,
    y: 356,
    labelDx: 68,
    labelDy: 0,
    desc: '培元固本、淬炼筋骨皮膜，冲开后挥刃力道更胜从前。'
  },
  {
    lv: 3,
    name: '涌泉穴',
    realm: '凝气',
    meridian: '足少阴肾经 · 足底正中',
    x: 168,
    y: 412,
    labelDx: -60,
    labelDy: 4,
    desc: '引地脉精气凝练内息，下盘稳如泰山，攻守从容不迫。'
  },
  {
    lv: 4,
    name: '命门穴',
    realm: '破锋',
    meridian: '督脉 · 后腰脊柱正中',
    x: 248,
    y: 282,
    labelDx: 64,
    labelDy: 4,
    desc: '督脉阳气生发之枢，真气直透脊梁，腰马合一破阵摧锋。'
  },
  {
    lv: 5,
    name: '膻中穴',
    realm: '贯通',
    meridian: '任脉 · 胸堂正中',
    x: 224,
    y: 224,
    labelDx: -68,
    labelDy: 0,
    desc: '中丹田宗气所聚，心肺气机枢纽，冲开则周身内息回环贯通。'
  },
  {
    lv: 6,
    name: '肩井穴',
    realm: '宗师',
    meridian: '足少阳胆经 · 右肩脊枢',
    x: 274,
    y: 178,
    labelDx: 64,
    labelDy: -6,
    desc: '三阳经交会要冲，肩背劲力直达双臂，开合间已具宗师气象。'
  },
  {
    lv: 7,
    name: '曲池穴',
    realm: '止水',
    meridian: '手阳明大肠经 · 右肘弯处',
    x: 314,
    y: 236,
    labelDx: 56,
    labelDy: -4,
    desc: '气贯肘腕收放自如，沙场挽弓挥戈皆如止水明镜。'
  },
  {
    lv: 8,
    name: '劳宫穴',
    realm: '天人',
    meridian: '手厥阴心包经 · 左掌中心',
    x: 134,
    y: 260,
    labelDx: -52,
    labelDy: 0,
    desc: '掌心吐劲之门户，真气与天地五行交感共鸣，臻至天人合一。'
  },
  {
    lv: 9,
    name: '玉枕穴',
    realm: '无双',
    meridian: '足太阳膀胱经 · 后脑枕骨',
    x: 196,
    y: 134,
    labelDx: -64,
    labelDy: 0,
    desc: '冲破脑后天关铁壁，神识清明敏锐，纵横疆场国士无双。'
  },
  {
    lv: 10,
    name: '百会穴',
    realm: '化境',
    meridian: '督脉 · 头顶正中天灵',
    x: 224,
    y: 94,
    labelDx: 68,
    labelDy: 0,
    desc: '百脉朝宗之巅，贯通则五气朝元，臻至武道十境大圆满。'
  }
]

/**
 * 真实人体任督二脉与手足奇经流向定义（替代旧版 1→10 直线斜穿蜘蛛网）
 */
const ANATOMICAL_MERIDIAN_LINKS: ReadonlyArray<{
  fromLv: number
  toLv: number
  ctrlX: number
  ctrlY: number
}> = [
  // 下丹田任脉主轴：气海(1) ↔ 关元(2)
  { fromLv: 1, toLv: 2, ctrlX: 224, ctrlY: 336 },
  // 足少阴肾经支络：关元(2) 沿左大腿内侧曲流至 涌泉(3)
  { fromLv: 2, toLv: 3, ctrlX: 186, ctrlY: 374 },
  // 任督中轴上行：气海(1) → 命门(4) → 膻中(5)
  { fromLv: 1, toLv: 4, ctrlX: 244, ctrlY: 300 },
  { fromLv: 4, toLv: 5, ctrlX: 242, ctrlY: 252 },
  // 右臂阳明/少阳支络：膻中(5) 沿右锁骨至 肩井(6) → 曲池(7)
  { fromLv: 5, toLv: 6, ctrlX: 252, ctrlY: 192 },
  { fromLv: 6, toLv: 7, ctrlX: 302, ctrlY: 200 },
  // 左臂心包经支络：膻中(5) 沿左肩袖曲流至 劳宫(8)
  { fromLv: 5, toLv: 8, ctrlX: 162, ctrlY: 204 },
  // 督脉直冲天灵：膻中(5) 沿颈项至 玉枕(9) → 百会(10)
  { fromLv: 5, toLv: 9, ctrlX: 208, ctrlY: 174 },
  { fromLv: 9, toLv: 10, ctrlX: 202, ctrlY: 108 }
]

const HERO_BEAST_MEDIA: Record<string, { key: string; beastName: string; skillTitle: string }> = {
  hero_guanyu: { key: 'beast_qinglong', beastName: '东方青龙法相', skillTitle: '《青龙啸天》' },
  hero_huangzhong: { key: 'beast_zhuque', beastName: '南方朱雀法相', skillTitle: '《九日连珠》' },
  hero_zhangfei: { key: 'beast_qilin', beastName: '中土玄岳麒麟', skillTitle: '《万夫莫开》' },
  hero_machao: { key: 'beast_baihu', beastName: '西方白虎法相', skillTitle: '《万骑奔雷》' },
  hero_zhaoyun: { key: 'beast_xuanwu', beastName: '北方玄武法相', skillTitle: '《龙胆惊鸿》' }
}

/**
 * 统一宋明水墨弹窗卷首栏（朱砂/矿物方印 + 书法名号 + 右侧动态胶囊 + ✕ 关闭钮）
 */
function renderDialogHeader(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container,
  dialogW: number,
  opts: {
    sealChar: string
    sealColor: number
    title: string
    pills?: Array<{ text: string; fill: number; border: number; textColor: string }>
    onClose: () => void
  }
): void {
  const headY = 28
  const g = scene.add.graphics()
  g.fillStyle(opts.sealColor, 0.96)
  g.fillRoundedRect(22, headY - 13, 26, 26, 4)
  g.lineStyle(0.9, 0xf8f3e6, 0.65)
  g.strokeRoundedRect(24.5, headY - 10.5, 21, 21, 2.5)
  g.lineStyle(1, InkColor.inkFaint, 0.25)
  g.lineBetween(22, 48, dialogW - 22, 48)
  parent.add(g)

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
      const txt = inkText(scene, 0, headY, p.text, {
        size: 12,
        color: p.textColor,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const pw = Math.round(txt.width + 16)
      txt.setX(Math.round(cursorR - pw / 2))
      pg.fillStyle(p.fill, 0.96)
      pg.fillRoundedRect(cursorR - pw, headY - 11, pw, 22, 4)
      pg.lineStyle(1, p.border, 0.58)
      pg.strokeRoundedRect(cursorR - pw, headY - 11, pw, 22, 4)
      parent.add([pg, txt])
      cursorR -= pw + 8
    }
  }
}

/**
 * 【武道十境 · 经脉推演台】（宋代天圣铜人重塑版）
 * - 左屏：宋代水墨盘膝武者经脉图 + 真实任督手足曲流气脉（去底部冗余珠链与底部多余关闭钮，保留右上✕与ESC关闭）
 * - 右屏：顶栏并列「本将功勋 + 兵法竹简余额」，推演卡 + 选穴详卡 + 完整 5×2 武道十境矩阵 + 口径 100% 一致的单冲/连冲/竹简补足行动条
 */
export function showLevelDetailDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  initialSelectedLv?: number
): void {
  const { scene } = ctx
  const dialogW = 880
  const dialogH = 548

  let closeHandler = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2,
    closeOnBackdrop: true,
    onClose: () => closeHandler()
  })

  const activeTweens: Phaser.Tweens.Tween[] = []
  const clearTweens = () => {
    while (activeTweens.length > 0) {
      activeTweens.pop()?.stop()
    }
  }
  const defaultLv =
    initialSelectedLv ?? (hero.level < MAX_HERO_LEVEL ? hero.level + 1 : MAX_HERO_LEVEL)
  let selectedLv = Math.max(1, Math.min(MAX_HERO_LEVEL, defaultLv))

  let closed = false
  let onKeyLeft: (() => void) | null = null
  let onKeyRight: (() => void) | null = null
  const closeAll = () => {
    if (closed) return
    closed = true
    if (onKeyLeft) scene.input?.keyboard?.off('keydown-LEFT', onKeyLeft)
    if (onKeyRight) scene.input?.keyboard?.off('keydown-RIGHT', onKeyRight)
    clearTweens()
    overlay.destroy()
    panel.destroy()
  }
  closeHandler = closeAll

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const getCumulativeCost = (fromLv: number, toLv: number): number => {
    let total = 0
    for (let lv = fromLv + 1; lv <= toLv; lv++) {
      total += getExpRequiredForLevel(lv)
    }
    return total
  }

  const getMaxAffordableLevel = (): number => {
    let lv = hero.level
    let exp = hero.experience
    while (lv < MAX_HERO_LEVEL) {
      const c = getExpRequiredForLevel(lv + 1)
      if (exp >= c) {
        exp -= c
        lv++
      } else {
        break
      }
    }
    return lv
  }

  const spawnBurstRipple = (x: number, y: number) => {
    const ring = scene.add.circle(x, y, 10, InkColor.cinnabar, 0.28)
    ring.setStrokeStyle(2.4, 0xd4af37, 0.96)
    panel.add(ring)
    const tw = scene.tweens.add({
      targets: ring,
      scale: { from: 0.8, to: 3.4 },
      alpha: { from: 0.95, to: 0 },
      duration: 460,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy()
    })
    activeTweens.push(tw)
  }

  const drawQuadraticQiCurve = (
    g: Phaser.GameObjects.Graphics,
    ax: number,
    ay: number,
    cxP: number,
    cyP: number,
    bx: number,
    by: number,
    steps: number = 14
  ) => {
    g.beginPath()
    g.moveTo(ax, ay)
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const inv = 1 - t
      const x = inv * inv * ax + 2 * inv * t * cxP + t * t * bx
      const y = inv * inv * ay + 2 * inv * t * cyP + t * t * by
      g.lineTo(x, y)
    }
    g.strokePath()
  }

  const breakthroughToLevel = (targetLv: number) => {
    if (hero.level >= MAX_HERO_LEVEL) {
      ctx.showMessage(`${hero.name} 已贯通全部十大要穴，臻至武道十境大圆满！`)
      return
    }
    const clampedTarget = Math.min(MAX_HERO_LEVEL, Math.max(hero.level + 1, targetLv))
    const totalCost = getCumulativeCost(hero.level, clampedTarget)
    if (hero.experience < totalCost) {
      ctx.showMessage(`功勋不足（当前 ${hero.experience}/${totalCost}），出战通关或使用兵法竹简可获取`)
      return
    }

    const oldLv = hero.level
    hero.experience -= totalCost
    hero.level = clampedTarget
    selectedLv = clampedTarget < MAX_HERO_LEVEL ? clampedTarget + 1 : MAX_HERO_LEVEL

    SoundFX.thud(0.45)
    ctx.autoSave()
    ctx.onHeroUpdated(hero.id)

    const bonusPct = Math.round(getLevelStatBonus(hero.level) * 100)
    const endPt = ACUPOINTS.find((a) => a.lv === clampedTarget)!
    if (clampedTarget - oldLv > 1) {
      ctx.showMessage(
        `连冲 ${clampedTarget - oldLv} 境成功！直达【${endPt.realm}·${endPt.name}】Lv.${clampedTarget}（武道攻 +${bonusPct}%）`
      )
    } else {
      ctx.showMessage(`破境成功！贯通【${endPt.realm}·${endPt.name}】Lv.${clampedTarget}（武道攻 +${bonusPct}%）`)
    }

    renderView()
    spawnBurstRipple(endPt.x, endPt.y)
  }

  const investSharedAndMaybeBreakthrough = (targetLv: number) => {
    if (hero.level >= MAX_HERO_LEVEL) return
    const clampedTarget = Math.min(MAX_HERO_LEVEL, Math.max(hero.level + 1, targetLv))
    const totalCost = getCumulativeCost(hero.level, clampedTarget)
    const deficit = Math.max(0, totalCost - hero.experience)
    const sharedPool = SaveManager.getInstance().getSharedExpPool()
    const investAmt = Math.min(sharedPool, deficit)
    if (investAmt <= 0) {
      ctx.showMessage('通用兵法竹简经验不足，可通过出战通关获取')
      return
    }
    const res = SaveManager.getInstance().investSharedExpToHero(hero.id, investAmt)
    if (!res.success) {
      ctx.showMessage(res.message)
      return
    }
    SoundFX.stamp(0.32)
    hero.experience += res.spent
    if (hero.experience >= totalCost) {
      breakthroughToLevel(clampedTarget)
    } else {
      ctx.autoSave()
      ctx.onHeroUpdated(hero.id)
      ctx.showMessage(`研习兵法竹简 +${res.spent} 经验（本将功勋 ${hero.experience}/${totalCost}）`)
      renderView()
    }
  }

  const renderView = () => {
    clearTweens()
    dynamicGroup.removeAll(true)

    const pal = WUXING_PALETTE[hero.wuXing]
    const lvBonusPct = Math.round(getLevelStatBonus(hero.level) * 100)
    const curStats = ctx.getEffectiveStats(hero)
    const sharedPool = SaveManager.getInstance().getSharedExpPool()

    renderDialogHeader(scene, dynamicGroup, dialogW, {
      sealChar: '境',
      sealColor: pal.color,
      title: `${hero.name} · 武道十境经脉图`,
      pills: [
        {
          text: `已通 ${hero.level}/${MAX_HERO_LEVEL} 境 · 攻+${lvBonusPct}%`,
          fill: 0xf6ece8,
          border: InkColor.cinnabar,
          textColor: InkText.cinnabar
        },
        {
          text: `本将功勋 ${hero.experience}`,
          fill: 0xf4ecd8,
          border: 0xa0782f,
          textColor: '#78520e'
        },
        {
          text: `兵法竹简 ${sharedPool}`,
          fill: sharedPool > 0 ? 0xeaf0e3 : 0xf2ede0,
          border: sharedPool > 0 ? 0x2c5929 : InkColor.inkFaint,
          textColor: sharedPool > 0 ? '#2c5929' : '#484236'
        }
      ],
      onClose: closeAll
    })

    // ===== 左侧：宋代水墨铜人腧穴画卷（无冗余珠链，留白舒展） =====
    const chartX = 22
    const chartY = 58
    const chartW = 404
    const chartH = 468
    const cx = 224

    const chartBg = scene.add.graphics()
    chartBg.fillStyle(0xfcf9f2, 0.98)
    chartBg.fillRoundedRect(chartX, chartY, chartW, chartH, 6)
    chartBg.lineStyle(1.3, InkColor.inkFaint, 0.55)
    chartBg.strokeRoundedRect(chartX, chartY, chartW, chartH, 6)
    chartBg.lineStyle(0.9, InkColor.inkFaint, 0.22)
    chartBg.strokeRoundedRect(chartX + 6, chartY + 6, chartW - 12, chartH - 12, 4)
    drawBaguaWatermark(chartBg, cx, 260, 102, 138)
    drawInkMeridianBody(chartBg, cx)

    // 左上角古籍竖排题签「脉 · 奇经八脉」
    chartBg.fillStyle(InkColor.cinnabar, 0.9)
    chartBg.fillRoundedRect(chartX + 16, chartY + 14, 18, 18, 2)
    dynamicGroup.add(chartBg)
    dynamicGroup.add(
      inkText(scene, chartX + 25, chartY + 23, '脉', {
        size: 12,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      inkText(scene, chartX + 25, chartY + 42, '奇\n经\n八\n脉', {
        size: 12,
        variant: 'calligraphy',
        color: '#484236',
        bold: true,
        lineSpacing: 3,
        originX: 0.5,
        originY: 0
      })
    )

    // 真实任督手足曲流气脉（按人体自然走向弯折，彻底告别跨胸直线蜘蛛网）
    const meridianG = scene.add.graphics()
    for (const link of ANATOMICAL_MERIDIAN_LINKS) {
      const a = ACUPOINTS.find((p) => p.lv === link.fromLv)
      const b = ACUPOINTS.find((p) => p.lv === link.toLv)
      if (!a || !b) continue
      const highLv = Math.max(link.fromLv, link.toLv)
      const bothLit = hero.level >= highLv
      const isLeading = hero.level + 1 === highLv
      if (bothLit) {
        meridianG.lineStyle(5, 0xc9a342, 0.24)
        drawQuadraticQiCurve(meridianG, a.x, a.y, link.ctrlX, link.ctrlY, b.x, b.y)
        meridianG.lineStyle(2, InkColor.cinnabar, 0.88)
        drawQuadraticQiCurve(meridianG, a.x, a.y, link.ctrlX, link.ctrlY, b.x, b.y)
      } else if (isLeading) {
        meridianG.lineStyle(2, 0xa0782f, 0.82)
        drawQuadraticQiCurve(meridianG, a.x, a.y, link.ctrlX, link.ctrlY, b.x, b.y)
      } else {
        meridianG.lineStyle(1.1, InkColor.inkFaint, 0.26)
        drawQuadraticQiCurve(meridianG, a.x, a.y, link.ctrlX, link.ctrlY, b.x, b.y)
      }
    }
    dynamicGroup.add(meridianG)

    // 悬停联动光环层（左图穴位 ⇄ 右侧 5×2 十境矩阵双向高亮）
    const hoverHaloG = scene.add.graphics()
    const drawMeridianHoverHalo = (lv: number | null) => {
      hoverHaloG.clear()
      if (lv === null) return
      const targetPt = ACUPOINTS.find((a) => a.lv === lv)
      if (!targetPt) return
      hoverHaloG.fillStyle(0xd4af37, 0.2)
      hoverHaloG.fillCircle(targetPt.x, targetPt.y, 19)
      hoverHaloG.lineStyle(2, 0xd4af37, 0.96)
      hoverHaloG.strokeCircle(targetPt.x, targetPt.y, 19)
    }
    dynamicGroup.add(hoverHaloG)

    for (const pt of ACUPOINTS) {
      const isUnlocked = hero.level >= pt.lv
      const isNext = hero.level + 1 === pt.lv
      const isSelected = selectedLv === pt.lv

      if (isNext) {
        const pulse = scene.add.circle(pt.x, pt.y, 14, 0xc9a342, 0.14)
        pulse.setStrokeStyle(1.8, 0xa0782f, 0.9)
        dynamicGroup.add(pulse)
        const tw = scene.tweens.add({
          targets: pulse,
          scale: { from: 0.9, to: 1.38 },
          alpha: { from: 0.85, to: 0.14 },
          duration: 950,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        })
        activeTweens.push(tw)
      }

      const nodeG = scene.add.graphics()
      const lx = pt.x + pt.labelDx
      const ly = pt.y + pt.labelDy
      const tagW = 70
      const tagH = 22
      const drawAcupointNode = (hovered: boolean) => {
        nodeG.clear()
        if (isSelected) {
          nodeG.fillStyle(InkColor.cinnabar, 0.16)
          nodeG.fillCircle(pt.x, pt.y, 16)
          nodeG.lineStyle(1.8, InkColor.cinnabar, 0.96)
          nodeG.strokeCircle(pt.x, pt.y, 16)
        }

        if (isUnlocked) {
          nodeG.fillStyle(0xa0782f, 0.26)
          nodeG.fillCircle(pt.x, pt.y, 11.5)
          nodeG.fillStyle(InkColor.cinnabar, 1)
          nodeG.fillCircle(pt.x, pt.y, 7.5)
          nodeG.lineStyle(1.4, 0xf6e7c1, 0.95)
          nodeG.strokeCircle(pt.x, pt.y, 7.5)
        } else if (isNext) {
          nodeG.fillStyle(0xfcf9f2, 1)
          nodeG.fillCircle(pt.x, pt.y, 8)
          nodeG.lineStyle(2, 0xa0782f, 1)
          nodeG.strokeCircle(pt.x, pt.y, 8)
          nodeG.fillStyle(InkColor.cinnabar, 0.92)
          nodeG.fillCircle(pt.x, pt.y, 3.8)
        } else {
          nodeG.fillStyle(0xf4efe4, 0.96)
          nodeG.fillCircle(pt.x, pt.y, 7.5)
          nodeG.lineStyle(1.2, hovered ? 0xa0782f : InkColor.inkFaint, hovered ? 0.92 : 0.72)
          nodeG.strokeCircle(pt.x, pt.y, 7.5)
        }

        nodeG.lineStyle(
          hovered ? 1.4 : 1,
          hovered ? InkColor.cinnabar : isUnlocked ? InkColor.cinnabar : isNext ? 0xa0782f : InkColor.inkFaint,
          hovered ? 0.9 : 0.55
        )
        nodeG.lineBetween(pt.x, pt.y, lx, ly)

        nodeG.fillStyle(hovered || isSelected ? 0xfffdf8 : 0xf7f2e7, 0.98)
        nodeG.fillRoundedRect(lx - tagW / 2, ly - tagH / 2, tagW, tagH, 4)
        nodeG.lineStyle(
          hovered || isSelected ? 1.6 : 1,
          hovered ? InkColor.cinnabar : isUnlocked ? InkColor.cinnabar : isNext ? 0xa0782f : InkColor.inkFaint,
          hovered || isSelected ? 0.98 : 0.65
        )
        nodeG.strokeRoundedRect(lx - tagW / 2, ly - tagH / 2, tagW, tagH, 4)
      }
      drawAcupointNode(false)
      dynamicGroup.add(nodeG)

      dynamicGroup.add(
        inkText(scene, lx, ly, `${pt.lv}·${pt.name.replace('穴', '')}`, {
          size: 12,
          color: isUnlocked ? InkText.cinnabar : isNext ? '#78520e' : '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      const onSelectOrLearn = () => {
        SoundFX.bowSnap(0.18)
        if (isNext && isSelected) {
          breakthroughToLevel(pt.lv)
          return
        }
        selectedLv = pt.lv
        renderView()
      }
      const onHoverIn = () => {
        drawAcupointNode(true)
        drawMeridianHoverHalo(pt.lv)
      }
      const onHoverOut = () => {
        drawAcupointNode(false)
        drawMeridianHoverHalo(null)
      }
      const tagHit = scene.add.zone(lx, ly, tagW, tagH).setInteractive({ useHandCursor: true })
      const dotHit = scene.add
        .circle(pt.x, pt.y, 16, 0x000000, 0.001)
        .setInteractive({ useHandCursor: true })
      tagHit.on('pointerover', onHoverIn)
      tagHit.on('pointerout', onHoverOut)
      dotHit.on('pointerover', onHoverIn)
      dotHit.on('pointerout', onHoverOut)
      tagHit.on('pointerdown', onSelectOrLearn)
      dotHit.on('pointerdown', onSelectOrLearn)
      dynamicGroup.add([tagHit, dotHit])
    }

    // 左侧底部：极简图例带（替代旧版重复 1-10 珠链）
    const legY = chartY + chartH - 22
    const legG = scene.add.graphics()
    legG.lineStyle(1, InkColor.inkFaint, 0.22)
    legG.lineBetween(chartX + 18, legY - 18, chartX + chartW - 18, legY - 18)
    legG.fillStyle(InkColor.cinnabar, 1)
    legG.fillCircle(chartX + 44, legY, 4.5)
    legG.fillStyle(0xfcf9f2, 1)
    legG.fillCircle(chartX + 128, legY, 5)
    legG.lineStyle(1.6, 0xa0782f, 1)
    legG.strokeCircle(chartX + 128, legY, 5)
    legG.fillStyle(InkColor.cinnabar, 0.9)
    legG.fillCircle(chartX + 128, legY, 2.2)
    legG.fillStyle(0xf4efe4, 1)
    legG.fillCircle(chartX + 216, legY, 4.5)
    legG.lineStyle(1.1, InkColor.inkFaint, 0.72)
    legG.strokeCircle(chartX + 216, legY, 4.5)
    dynamicGroup.add(legG)

    dynamicGroup.add(
      inkText(scene, chartX + 54, legY, '已贯通', { size: 12, color: InkText.cinnabar, bold: true, originX: 0, originY: 0.5 })
    )
    dynamicGroup.add(
      inkText(scene, chartX + 138, legY, '下一突破', { size: 12, color: '#78520e', bold: true, originX: 0, originY: 0.5 })
    )
    dynamicGroup.add(
      inkText(scene, chartX + 226, legY, '未冲穴 · 点击任意穴位推演', { size: 12, color: '#484236', bold: true, originX: 0, originY: 0.5 })
    )

    // ===== 右侧：三层决断推演工作台 =====
    const rightX = 440
    const rightW = 418
    const curPt = ACUPOINTS.find((a) => a.lv === selectedLv) || ACUPOINTS[0]
    const isCurUnlocked = hero.level >= curPt.lv
    const isCurNext = hero.level + 1 === curPt.lv
    const curCost = getExpRequiredForLevel(curPt.lv)
    const curRealmName = curPt.realm.endsWith('境') ? curPt.realm : `${curPt.realm}境`
    const curAtkPct = (curPt.lv - 1) * 4

    // --- 卡片 1：实时冲境面板推演（Before → After + 局外 +50% 上限进度感知） ---
    const simY = chartY
    const simH = 114
    const targetSimLv =
      selectedLv > hero.level ? selectedLv : Math.min(MAX_HERO_LEVEL, hero.level + 1)
    const simSteps = Math.max(0, targetSimLv - hero.level)
    const simTotalCost = simSteps > 0 ? getCumulativeCost(hero.level, targetSimLv) : 0
    const simBonusDelta = getLevelStatBonus(targetSimLv) - getLevelStatBonus(hero.level)
    const maxAllowedAtk = Math.round(hero.baseStats.attack * 1.5)
    const rawProjectedAtk = curStats.attack + Math.round(hero.baseStats.attack * simBonusDelta)
    const projectedAtk = Math.min(maxAllowedAtk, rawProjectedAtk)
    const deltaAtk = Math.max(0, projectedAtk - curStats.attack)
    const canAffordSim = simSteps > 0 && hero.experience >= simTotalCost
    const simShortfall = Math.max(0, simTotalCost - hero.experience)

    const simG = scene.add.graphics()
    simG.fillStyle(0xfcf9f2, 0.98)
    simG.fillRoundedRect(rightX, simY, rightW, simH, 6)
    simG.lineStyle(1.3, InkColor.cinnabar, 0.65)
    simG.strokeRoundedRect(rightX, simY, rightW, simH, 6)
    simG.fillStyle(InkColor.cinnabar, 0.94)
    simG.fillRoundedRect(rightX, simY, rightW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
    simG.lineStyle(1, InkColor.inkFaint, 0.22)
    simG.lineBetween(rightX + 16, simY + 80, rightX + rightW - 16, simY + 80)
    dynamicGroup.add(simG)

    if (hero.level >= MAX_HERO_LEVEL) {
      dynamicGroup.add(
        inkText(scene, rightX + 18, simY + 26, '武道十境已大圆满', {
          size: 15,
          variant: 'calligraphy',
          color: '#2c5929',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 18, simY + 54, `当前实战攻击 ${curStats.attack}（武道提供满额 +36% 增益）`, {
          size: 13,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 18, simY + 97, '◆ 剩余 +14% 局外上限（封顶 +50%）可由神兵与双槽灵石补满', {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
    } else {
      const curDps = Math.round(
        curStats.attack * curStats.attackSpeed * (1 + curStats.critRate * curStats.critDamage)
      )
      const projDps = Math.round(
        projectedAtk * curStats.attackSpeed * (1 + curStats.critRate * curStats.critDamage)
      )
      const dpsDelta = Math.max(0, projDps - curDps)

      // 左：当前攻击 + 当前期望秒伤
      dynamicGroup.add(
        inkText(scene, rightX + 18, simY + 20, `当前实战攻击 (Lv.${hero.level})`, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 18, simY + 48, `${curStats.attack}`, {
          size: 22,
          variant: 'body',
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 74, simY + 50, `秒伤 ${curDps}`, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      // 中：跃迁箭头
      const arrowX = rightX + 190
      const arrG = scene.add.graphics()
      arrG.fillStyle(0xf6ece8, 0.96)
      arrG.fillRoundedRect(arrowX - 30, simY + 32, 60, 24, 4)
      arrG.lineStyle(1, InkColor.cinnabar, 0.52)
      arrG.strokeRoundedRect(arrowX - 30, simY + 32, 60, 24, 4)
      dynamicGroup.add(arrG)
      dynamicGroup.add(
        inkText(scene, arrowX, simY + 44, simSteps > 1 ? `连冲${simSteps}境` : '破境 ▸', {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      // 右：目标推演攻击 + 秒伤增幅
      const targetX = rightX + 236
      dynamicGroup.add(
        inkText(scene, targetX, simY + 20, `推演目标 (Lv.${targetSimLv})`, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, targetX, simY + 48, `${projectedAtk}`, {
          size: 22,
          variant: 'body',
          color: InkText.cinnabar,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      const deltaStr =
        deltaAtk > 0 ? `+${deltaAtk} · 秒伤+${dpsDelta}` : '已达局外封顶'
      dynamicGroup.add(
        inkText(scene, targetX + 58, simY + 50, deltaStr, {
          size: 12,
          color: deltaAtk > 0 ? '#2c5929' : '#78520e',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      // 底部：统一口径的累计耗功勋与竹简补足提示
      const costSummary =
        simSteps > 1
          ? `Lv.${hero.level}→Lv.${targetSimLv} 累计需 ${simTotalCost} 功勋`
          : `突破 Lv.${targetSimLv} 需 ${simTotalCost} 功勋`
      dynamicGroup.add(
        inkText(scene, rightX + 18, simY + 97, costSummary, {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const statusRightStr = canAffordSim
        ? '✓ 本将功勋充足'
        : sharedPool >= simShortfall
          ? `竹简可补足 (差${simShortfall})`
          : `尚差 ${simShortfall} 功勋`
      dynamicGroup.add(
        inkText(scene, rightX + rightW - 16, simY + 97, statusRightStr, {
          size: 12,
          color: canAffordSim || sharedPool >= simShortfall ? '#2c5929' : InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    }

    // --- 卡片 2：选中要穴详析 ---
    const detY = simY + simH + 8 // 180
    const detH = 128
    const detG = scene.add.graphics()
    detG.fillStyle(0xfcf9f2, 0.98)
    detG.fillRoundedRect(rightX, detY, rightW, detH, 6)
    detG.lineStyle(1.2, isCurUnlocked ? InkColor.cinnabar : 0xa0782f, 0.58)
    detG.strokeRoundedRect(rightX, detY, rightW, detH, 6)
    detG.fillStyle(isCurUnlocked ? InkColor.cinnabar : 0xa0782f, 0.94)
    detG.fillRoundedRect(rightX, detY, 4, detH, { tl: 6, bl: 6, tr: 0, br: 0 })
    detG.lineStyle(1, InkColor.inkFaint, 0.22)
    detG.lineBetween(rightX + 16, detY + 82, rightX + rightW - 16, detY + 82)
    dynamicGroup.add(detG)

    const ptTitle = inkText(scene, rightX + 16, detY + 20, `第 ${curPt.lv} 境 · ${curPt.name}`, {
      size: 16,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    dynamicGroup.add(ptTitle)

    const rBadgeG = scene.add.graphics()
    const rBadgeT = inkText(
      scene,
      Math.round(rightX + 16 + ptTitle.width + 14),
      detY + 20,
      `${curRealmName} · Lv.${curPt.lv}`,
      { size: 12, color: '#78520e', bold: true, originX: 0, originY: 0.5 }
    )
    const rbw = Math.round(rBadgeT.width + 14)
    rBadgeG.fillStyle(0xf4ecd8, 0.96)
    rBadgeG.fillRoundedRect(Math.round(rightX + 16 + ptTitle.width + 7), detY + 10, rbw, 20, 4)
    dynamicGroup.add([rBadgeG, rBadgeT])

    const stLabel = isCurUnlocked
      ? '✓ 已贯通'
      : isCurNext
        ? hero.experience >= curCost
          ? '◆ 可突破'
          : `差 ${curCost - hero.experience} 功勋`
        : `前需 Lv.${curPt.lv - 1}`
    dynamicGroup.add(
      inkText(scene, rightX + rightW - 16, detY + 20, stLabel, {
        size: 12,
        color: isCurUnlocked ? '#2c5929' : isCurNext && hero.experience >= curCost ? InkText.cinnabar : '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    // 3 枚精炼数值芯片（明确标注「单境耗」，杜绝与上方累计功勋混淆）
    const chips = [
      {
        label: curPt.lv === 1 ? '武道筑基' : '本境攻 +4%',
        fill: 0xf6ece8,
        border: InkColor.cinnabar,
        hex: InkText.cinnabar
      },
      {
        label: `累计攻 +${curAtkPct}%`,
        fill: 0xeaf0e3,
        border: 0x3b6b38,
        hex: '#2c5929'
      },
      {
        label: curPt.lv === 1 ? '初始自带' : `单境耗 ${curCost} 功勋`,
        fill: 0xf4ecd8,
        border: 0xa0782f,
        hex: '#78520e'
      }
    ]
    let cX = rightX + 16
    chips.forEach((ch) => {
      const cg = scene.add.graphics()
      const ct = inkText(scene, cX + 8, detY + 46, ch.label, {
        size: 12,
        color: ch.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const cw = Math.round(ct.width + 16)
      cg.fillStyle(ch.fill, 0.96)
      cg.fillRoundedRect(cX, detY + 35, cw, 22, 4)
      cg.lineStyle(0.9, ch.border, 0.5)
      cg.strokeRoundedRect(cX, detY + 35, cw, 22, 4)
      dynamicGroup.add([cg, ct])
      cX += cw + 7
    })

    dynamicGroup.add(
      inkText(scene, rightX + 16, detY + 69, `归经定位：${curPt.meridian}`, {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      inkText(scene, rightX + 16, detY + 89, curPt.desc, {
        size: 12,
        color: '#1f1b16',
        bold: true,
        wrapWidth: rightW - 32,
        lineSpacing: 3,
        originX: 0,
        originY: 0
      })
    )

    // --- 卡片 3：武道十境全览矩阵（完整呈现十境：初阵~化境，5列 × 2行） ---
    const tierY = detY + detH + 8 // 316
    const tierH = 160
    const tierG = scene.add.graphics()
    tierG.fillStyle(0xfcf9f2, 0.98)
    tierG.fillRoundedRect(rightX, tierY, rightW, tierH, 6)
    tierG.lineStyle(1.1, InkColor.inkFaint, 0.48)
    tierG.strokeRoundedRect(rightX, tierY, rightW, tierH, 6)
    dynamicGroup.add(tierG)

    dynamicGroup.add(
      inkText(scene, rightX + 14, tierY + 17, '◆ 武道十境', {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      inkText(scene, rightX + rightW - 14, tierY + 17, '2~10 境每境 +4% · 满境 +36%', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const cols = 5
    const cellW = 74
    const cellH = 56
    const colGap = 6
    const rowGap = 7
    const rStartX = rightX + 12
    const rStartY = tierY + 32

    ACUPOINTS.forEach((pt, idx) => {
      const col = idx % cols
      const row = Math.floor(idx / cols)
      const rx = rStartX + col * (cellW + colGap)
      const ry = rStartY + row * (cellH + rowGap)
      const done = hero.level >= pt.lv
      const isNext = hero.level + 1 === pt.lv
      const isSel = selectedLv === pt.lv
      const bonusVal = (pt.lv - 1) * 4
      const bonusLabel = pt.lv === 1 ? '筑基' : `+${bonusVal}%`

      const g = scene.add.graphics()
      const drawCell = (hovered: boolean) => {
        g.clear()
        const fillColor = hovered
          ? 0xfffdf8
          : isSel
            ? done
              ? 0xfaf0ec
              : 0xfffdf7
            : done
              ? 0xf6ece8
              : isNext
                ? 0xf6ecd8
                : 0xf2ede1
        const borderColor = hovered || isSel
          ? InkColor.cinnabar
          : done
            ? InkColor.cinnabar
            : isNext
              ? 0xa0782f
              : InkColor.inkFaint
        const borderWidth = isSel ? 1.8 : hovered ? 1.5 : isNext ? 1.4 : done ? 1.2 : 1
        const borderAlpha = isSel || hovered ? 0.98 : isNext ? 0.88 : done ? 0.68 : 0.38

        g.fillStyle(fillColor, 0.98)
        g.fillRoundedRect(rx, ry, cellW, cellH, 5)
        if (isSel) {
          g.fillStyle(InkColor.cinnabar, 0.92)
          g.fillRoundedRect(rx, ry, cellW, 3, { tl: 5, tr: 5, bl: 0, br: 0 })
        }
        g.lineStyle(borderWidth, borderColor, borderAlpha)
        g.strokeRoundedRect(rx, ry, cellW, cellH, 5)
      }
      drawCell(false)
      dynamicGroup.add(g)

      const cxR = Math.round(rx + cellW / 2)
      dynamicGroup.add(
        inkText(scene, cxR, ry + 15, pt.realm, {
          size: 13,
          color: done || isSel ? InkText.cinnabar : isNext ? '#78520e' : '#1f1b16',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, cxR, ry + 31, `Lv.${pt.lv}`, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(
          scene,
          cxR,
          ry + 46,
          done ? `✓ ${bonusLabel}` : isNext ? `◆ ${bonusLabel}` : bonusLabel,
          {
            size: 12,
            color: done ? '#2c5929' : isNext ? '#78520e' : '#484236',
            bold: true,
            originX: 0.5,
            originY: 0.5
          }
        )
      )

      const hit = scene.add
        .zone(cxR, ry + Math.round(cellH / 2), cellW, cellH)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => {
        drawCell(true)
        drawMeridianHoverHalo(pt.lv)
      })
      hit.on('pointerout', () => {
        drawCell(false)
        drawMeridianHoverHalo(null)
      })
      hit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        selectedLv = pt.lv
        renderView()
      })
      dynamicGroup.add(hit)
    })

    // --- 底部冲境行动条（与推演卡口径 100% 统一，支持单冲 / 连冲选中境 / 竹简一键补足） ---
    const ctaY = chartY + chartH - 19 // 507 (bottom = 526, 与左侧画卷底齐平)
    if (hero.level >= MAX_HERO_LEVEL) {
      const doneG = scene.add.graphics()
      doneG.fillStyle(0xeaf0e3, 0.96)
      doneG.fillRoundedRect(rightX, ctaY - 19, rightW, 38, 6)
      doneG.lineStyle(1.2, 0x3b6b38, 0.72)
      doneG.strokeRoundedRect(rightX, ctaY - 19, rightW, 38, 6)
      dynamicGroup.add(doneG)
      dynamicGroup.add(
        inkText(scene, Math.round(rightX + rightW / 2), ctaY, '★ 十穴贯通 · 武道十境已至大圆满', {
          size: 13,
          color: '#2c5929',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    } else {
      const nextPt = ACUPOINTS.find((a) => a.lv === hero.level + 1)!
      const nextCost = getExpRequiredForLevel(nextPt.lv)
      const nextDeficit = Math.max(0, nextCost - hero.experience)
      const canSingle = hero.experience >= nextCost
      const maxAffLv = getMaxAffordableLevel()
      const isDistantSelected = selectedLv > hero.level + 1
      const halfW = 204

      if (isDistantSelected) {
        // 选中远期目标：左钮「冲下一境」，右钮「连冲至选中境」（与卡片1累计耗功勋完全一致！）
        const selTotalCost = getCumulativeCost(hero.level, selectedLv)
        const selDeficit = Math.max(0, selTotalCost - hero.experience)
        const canMultiDirect = hero.experience >= selTotalCost
        const canMultiWithPool = !canMultiDirect && sharedPool >= selDeficit && selDeficit > 0
        const canSingleWithPool = !canSingle && sharedPool > 0 && nextDeficit > 0

        const leftLabel = canSingle
          ? `冲下一境·${nextPt.realm}(耗${nextCost})`
          : canSingleWithPool
            ? `竹简冲${nextPt.realm}(+${Math.min(sharedPool, nextDeficit)})`
            : `下一境·${nextPt.realm}(需${nextCost})`
        dynamicGroup.add(
          createInkButton(
            scene,
            rightX + Math.round(halfW / 2),
            ctaY,
            halfW,
            38,
            leftLabel,
            {
              fill: canSingle ? InkColor.inkStrong : canSingleWithPool ? 0x2c5929 : 0xf1ece0,
              hoverFill: canSingle ? InkColor.ink : canSingleWithPool ? 0x3b6b38 : 0xe8e0ce,
              textColor: canSingle || canSingleWithPool ? '#fbf7ee' : '#484236',
              fontSize: 12,
              stroke: canSingle ? InkColor.inkStrong : canSingleWithPool ? 0x2c5929 : InkColor.inkFaint,
              onClick: () =>
                canSingle
                  ? breakthroughToLevel(nextPt.lv)
                  : canSingleWithPool
                    ? investSharedAndMaybeBreakthrough(nextPt.lv)
                    : breakthroughToLevel(nextPt.lv)
            }
          )
        )

        const rightLabel = canMultiDirect
          ? `◆ 连冲至${curPt.realm}(耗${selTotalCost})`
          : canMultiWithPool
            ? `◆ 竹简连冲至${curPt.realm}`
            : `连冲至${curPt.realm}(差${selDeficit})`
        dynamicGroup.add(
          createInkButton(
            scene,
            rightX + rightW - Math.round(halfW / 2),
            ctaY,
            halfW,
            38,
            rightLabel,
            {
              fill: canMultiDirect ? InkColor.cinnabar : canMultiWithPool ? 0x2c5929 : 0xf1ece0,
              hoverFill: canMultiDirect ? 0xb2362e : canMultiWithPool ? 0x3b6b38 : 0xe8e0ce,
              textColor: canMultiDirect || canMultiWithPool ? '#fbf7ee' : '#484236',
              fontSize: 12,
              stroke: canMultiDirect ? InkColor.cinnabar : canMultiWithPool ? 0x2c5929 : InkColor.inkFaint,
              onClick: () =>
                canMultiDirect
                  ? breakthroughToLevel(selectedLv)
                  : canMultiWithPool
                    ? investSharedAndMaybeBreakthrough(selectedLv)
                    : breakthroughToLevel(selectedLv)
            }
          )
        )
      } else if (maxAffLv >= hero.level + 2) {
        // 本将功勋充足连冲多境
        const multiCost = getCumulativeCost(hero.level, maxAffLv)
        const multiPt = ACUPOINTS.find((a) => a.lv === maxAffLv)!
        dynamicGroup.add(
          createInkButton(
            scene,
            rightX + Math.round(halfW / 2),
            ctaY,
            halfW,
            38,
            `冲【${nextPt.realm}·${nextPt.name}】(耗${nextCost})`,
            {
              fill: InkColor.inkStrong,
              hoverFill: InkColor.ink,
              textColor: '#fbf7ee',
              fontSize: 12,
              stroke: InkColor.inkStrong,
              onClick: () => breakthroughToLevel(nextPt.lv)
            }
          )
        )
        dynamicGroup.add(
          createInkButton(
            scene,
            rightX + rightW - Math.round(halfW / 2),
            ctaY,
            halfW,
            38,
            `◆ 连冲至${multiPt.realm}(耗${multiCost})`,
            {
              fill: InkColor.cinnabar,
              hoverFill: 0xb2362e,
              textColor: '#fbf7ee',
              fontSize: 12,
              stroke: InkColor.cinnabar,
              onClick: () => breakthroughToLevel(maxAffLv)
            }
          )
        )
      } else if (!canSingle && sharedPool > 0 && nextDeficit > 0) {
        // 功勋不足但兵法竹简可用：一键传功补足
        const investAmt = Math.min(sharedPool, nextDeficit)
        const canBreakNow = sharedPool >= nextDeficit
        dynamicGroup.add(
          createInkButton(
            scene,
            Math.round(rightX + rightW / 2),
            ctaY,
            rightW,
            38,
            canBreakNow
              ? `◆ 研习兵法竹简 +${investAmt} · 立即突破【${nextPt.realm}】 ◆`
              : `◆ 研习兵法竹简 +${investAmt} 经验（尚差 ${nextDeficit - investAmt}） ◆`,
            {
              fill: 0x2c5929,
              hoverFill: 0x3b6b38,
              textColor: '#fbf7ee',
              fontSize: 13,
              stroke: 0x2c5929,
              onClick: () => investSharedAndMaybeBreakthrough(nextPt.lv)
            }
          )
        )
      } else {
        const label = canSingle
          ? `◆ 消耗 ${nextCost} 功勋 · 突破【${nextPt.realm}·${nextPt.name}】(Lv.${nextPt.lv}) ◆`
          : `突破【${nextPt.realm}】需 ${nextCost} 功勋 · 尚差 ${nextDeficit}（出战通关获取）`
        dynamicGroup.add(
          createInkButton(
            scene,
            Math.round(rightX + rightW / 2),
            ctaY,
            rightW,
            38,
            label,
            {
              fill: canSingle ? InkColor.cinnabar : 0xf1ece0,
              hoverFill: canSingle ? 0xb2362e : 0xe8e0ce,
              textColor: canSingle ? '#fbf7ee' : '#484236',
              fontSize: 13,
              stroke: canSingle ? InkColor.cinnabar : InkColor.inkFaint,
              onClick: () => breakthroughToLevel(nextPt.lv)
            }
          )
        )
      }
    }
  }

  onKeyLeft = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    selectedLv = selectedLv > 1 ? selectedLv - 1 : MAX_HERO_LEVEL
    renderView()
  }
  onKeyRight = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    selectedLv = selectedLv < MAX_HERO_LEVEL ? selectedLv + 1 : 1
    renderView()
  }
  scene.input?.keyboard?.on('keydown-LEFT', onKeyLeft)
  scene.input?.keyboard?.on('keydown-RIGHT', onKeyRight)

  renderView()
}

/**
 * 【北斗七星命盘 · 星象决断台】（AAA 交互精修版）
 * - 左屏：深宣星穹真·北斗七星天象盘（斗魁四星+斗柄三星真实星阵 + 悬停星晕 + 键盘 ←/→ 切星 + 底部五阶附着率跃升轴）
 * - 右屏：原位双模式切换【命星详解 | 开阳列传】（动态累计将魂推演 + 跨窗深链直达特质与法相演武）
 */
export function showStarDestinyDetailDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  inspectedStarIdx?: number
): void {
  const { scene } = ctx
  const dialogW = 920
  const dialogH = 536
  let closeHandler = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.cinnabar,
    strokeWidth: 2,
    closeOnBackdrop: true,
    onClose: () => closeHandler()
  })

  const activeTweens: Phaser.Tweens.Tween[] = []
  const clearTweens = () => {
    while (activeTweens.length > 0) {
      activeTweens.pop()?.stop()
    }
  }
  let closed = false
  let onKeyLeft: (() => void) | null = null
  let onKeyRight: (() => void) | null = null
  const closeAll = () => {
    if (closed) return
    closed = true
    if (onKeyLeft) scene.input?.keyboard?.off('keydown-LEFT', onKeyLeft)
    if (onKeyRight) scene.input?.keyboard?.off('keydown-RIGHT', onKeyRight)
    clearTweens()
    overlay.destroy()
    panel.destroy()
  }
  closeHandler = closeAll

  let activeIdx =
    inspectedStarIdx !== undefined
      ? Math.max(0, Math.min(6, inspectedStarIdx))
      : Math.min(4, hero.star < 5 ? hero.star : 4)
  let rightMode: 'star' | 'bio' = activeIdx === 5 ? 'bio' : 'star'

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const spawnStarBurst = (x: number, y: number) => {
    const ring = scene.add.circle(x, y, 12, 0xe8c468, 0.35)
    ring.setStrokeStyle(2.5, InkColor.cinnabar, 0.96)
    panel.add(ring)
    const tw = scene.tweens.add({
      targets: ring,
      scale: { from: 0.7, to: 3.6 },
      alpha: { from: 0.98, to: 0 },
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy()
    })
    activeTweens.push(tw)
  }

  const renderView = () => {
    clearTweens()
    dynamicGroup.removeAll(true)

    const cfg = getHeroConfig(hero.id)
    const pal = WUXING_PALETTE[hero.wuXing]
    const soulStones = ctx.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required
    const curAttachPct = Math.round(getStarAttachmentRate(hero.star) * 100)
    const baseCost = cfg?.deploymentCost ?? 12

    const trials = ProgressionManager.getHeroBioTrials(hero.id)
    const claimedCount = trials.filter(
      (t) => ctx.claimedBioTrials.has(t.id) || ProgressionManager.getBioTrialStatus(t).isClaimed
    ).length
    const claimableSouls = trials
      .filter((t) => !ctx.claimedBioTrials.has(t.id) && ProgressionManager.getBioTrialStatus(t).canClaim)
      .reduce((sum, t) => sum + t.reward, 0)

    const exclusiveArt = artifacts.find(
      (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
    ) as any
    const traitCleanName = (cfg?.star3TraitName || '专属特质').replace(/[【】]/g, '')
    const beastMeta = HERO_BEAST_MEDIA[hero.id]

    renderDialogHeader(scene, dynamicGroup, dialogW, {
      sealChar: '星',
      sealColor: InkColor.cinnabar,
      title: `${hero.name} · 北斗七星命盘`,
      pills: [
        {
          text: `当前 ${hero.star}★ · 附着 ${curAttachPct}%`,
          fill: pal.fill,
          border: pal.border,
          textColor: pal.hex
        },
        {
          text: `专属将魂 ${soulStones}/${hero.star < 5 ? required : '已满'}`,
          fill: canUpgrade ? 0xf6ece8 : 0xf4ecd8,
          border: canUpgrade ? InkColor.cinnabar : 0xa0782f,
          textColor: canUpgrade ? InkText.cinnabar : '#78520e'
        }
      ],
      onClose: closeAll
    })

    // 真实北斗七星天象坐标（斗魁四星成勺 + 斗柄三星微弧）
    const BEIDOU_STARS = [
      {
        index: 0,
        code: '1★',
        starName: '天枢',
        shortTag: '附着25%',
        ancientTitle: '贪狼星 · 斗魁首星',
        starReq: 1,
        title: '初露锋芒',
        x: 100,
        y: 148,
        labelPos: 'top' as const,
        unlocked: hero.star >= 1,
        attachPct: 25,
        milestones: [
          { tag: '普攻附着', val: '25% 五行基础附着' },
          { tag: '战法开启', val: '原始主动战法 + 基础被动' },
          { tag: '神兵权限', val: `可佩带本命《${exclusiveArt?.name || '专属神兵'}》` }
        ],
        summary: '五虎上将开局全员无门槛参战，佩带本命神兵即可令主动战法形态质变。'
      },
      {
        index: 1,
        code: '2★',
        starName: '天璇',
        shortTag: '开同源槽',
        ancientTitle: '巨门星 · 斗魁二星',
        starReq: 2,
        title: '威名远播',
        x: 118,
        y: 268,
        labelPos: 'bottom' as const,
        unlocked: hero.star >= 2,
        attachPct: 40,
        milestones: [
          { tag: '附着跃升', val: '25% → 40% (+15%)' },
          { tag: '开窍器眼', val: `打通【2★同源槽】嵌${pal.char}系灵石` },
          { tag: '轻装急行', val: `部署军费 ${baseCost} → ${Math.max(4, baseCost - 2)} (-2)` }
        ],
        summary: '前期最核心质变节点：既可抢先登场布局阵脉，又能镶嵌同源灵石激发首重器灵特效。'
      },
      {
        index: 2,
        code: '3★',
        starName: '天玑',
        shortTag: '本命特质',
        ancientTitle: '禄存星 · 斗魁三星',
        starReq: 3,
        title: '独当一面',
        x: 232,
        y: 292,
        labelPos: 'bottom' as const,
        unlocked: hero.star >= 3,
        attachPct: 50,
        milestones: [
          { tag: '附着跃升', val: '40% → 50% (+10%)' },
          { tag: '本命觉醒', val: `解锁《${traitCleanName}》` }
        ],
        summary: cfg?.star3TraitDesc || '觉醒武将独有的元素联动核心被动特质，大幅强化战局统治力。'
      },
      {
        index: 3,
        code: '4★',
        starName: '天权',
        shortTag: '开相生槽',
        ancientTitle: '文曲星 · 斗魁四星',
        starReq: 4,
        title: '威震华夏',
        x: 248,
        y: 184,
        labelPos: 'top' as const,
        unlocked: hero.star >= 4,
        attachPct: 65,
        milestones: [
          { tag: '附着跃升', val: '50% → 65% (+15%)' },
          { tag: '双槽共鸣', val: '打通【4★相生槽】双灵石共振' },
          { tag: '破壁先锋', val: '相生破除 Boss 铁壁效率 ×1.5' }
        ],
        summary: '双槽三才共鸣成型，对守关统帅的【五行铁壁】破盾效率跃升 50%，决胜高难无尽。'
      },
      {
        index: 4,
        code: '5★',
        starName: '玉衡',
        shortTag: '圣兽资格',
        ancientTitle: '廉贞星 · 斗柄首星',
        starReq: 5,
        title: '五虎天命',
        x: 344,
        y: 162,
        labelPos: 'top' as const,
        unlocked: hero.star >= 5,
        attachPct: 80,
        milestones: [
          { tag: '附着登顶', val: '65% → 80% (+15%)' },
          { tag: '圣兽大招', val: `解锁 ${beastMeta?.beastName || '圣兽法相'} 觉醒权限` },
          { tag: '统帅军威', val: '释放战法立即充能 +8% 军令台' }
        ],
        summary: '普攻附着达八成，配双槽 Lv.5 灵石即唤圣兽法相横扫疆场。'
      },
      {
        index: 5,
        code: '传',
        starName: '开阳',
        shortTag:
          claimableSouls > 0
            ? `领+${claimableSouls}魂`
            : claimedCount >= trials.length
              ? '列传已满'
              : `传记 ${claimedCount}/${trials.length}`,
        ancientTitle: '武曲星 · 名将列传',
        starReq: 1,
        title: '名将列传',
        x: 424,
        y: 206,
        labelPos: 'top' as const,
        unlocked: true,
        attachPct: curAttachPct,
        milestones: [
          { tag: '免费将魂', val: '三幕试炼共赠 4 块专属将魂' },
          { tag: '保底升星', val: '零氪保底点亮 2★ 同源与 3★ 特质' }
        ],
        summary: '点击直接切换右侧【名将列传】领取专属将魂，无须离开命盘。'
      },
      {
        index: 6,
        code: '极',
        starName: '瑶光',
        shortTag: '法相降世',
        ancientTitle: '破军星 · 圣兽极意',
        starReq: 5,
        title: '圣兽法相',
        x: 484,
        y: 292,
        labelPos: 'bottom' as const,
        unlocked: hero.star >= 5,
        attachPct: 80,
        milestones: [
          { tag: '视效巅峰', val: '0.35s 暗场聚焦 + 名将诗号卷轴' },
          { tag: '圣兽法相', val: `${beastMeta?.beastName || '五行圣兽'} ${beastMeta?.skillTitle || ''}` }
        ],
        summary: '随 5★ 玉衡点亮且双槽镶嵌 Lv.5 灵石激发终极圣兽法相，打出毁天灭地的终结一击。'
      }
    ]

    // ===== 左侧：深墨星穹北斗天象盘（524×458） =====
    const skyX = 22
    const skyY = 58
    const skyW = 524
    const skyH = 458
    const skyCx = Math.round(skyX + skyW / 2)
    const skyCy = skyY + 186

    const skyG = scene.add.graphics()
    skyG.fillStyle(0x1b1713, 0.98)
    skyG.fillRoundedRect(skyX, skyY, skyW, skyH, 6)
    skyG.lineStyle(1.5, 0xa0782f, 0.72)
    skyG.strokeRoundedRect(skyX, skyY, skyW, skyH, 6)
    skyG.lineStyle(0.9, 0xd4af37, 0.22)
    skyG.strokeRoundedRect(skyX + 6, skyY + 6, skyW - 12, skyH - 12, 4)

    // 星穹罗盘同心环与星尘
    skyG.lineStyle(1, 0xd4af37, 0.14)
    skyG.strokeCircle(skyCx, skyCy, 86)
    skyG.strokeCircle(skyCx, skyCy, 152)
    skyG.strokeCircle(skyCx, skyCy, 214)
    skyG.lineStyle(0.8, 0xd4af37, 0.1)
    skyG.lineBetween(skyX + 18, skyCy, skyX + skyW - 18, skyCy)
    skyG.lineBetween(skyCx, skyY + 18, skyCx, skyY + 362)

    const dustPts = [
      [56, 98], [164, 92], [298, 96], [430, 102], [506, 134],
      [62, 218], [184, 212], [322, 250], [396, 314], [156, 356], [492, 206], [78, 342]
    ]
    for (const [dx, dy] of dustPts) {
      skyG.fillStyle(0xf5dfa2, 0.28)
      skyG.fillCircle(dx, dy, 1.8)
    }

    // 斗魁闭环虚线（天权 → 天枢）
    skyG.lineStyle(1.1, 0xd4af37, 0.28)
    skyG.lineBetween(BEIDOU_STARS[3].x, BEIDOU_STARS[3].y, BEIDOU_STARS[0].x, BEIDOU_STARS[0].y)

    // 北斗七星连脉
    for (let i = 0; i < BEIDOU_STARS.length - 1; i++) {
      const s1 = BEIDOU_STARS[i]
      const s2 = BEIDOU_STARS[i + 1]
      const bothLit = s1.unlocked && s2.unlocked && !(i === 4 && hero.star < 5)
      if (bothLit) {
        skyG.lineStyle(6, 0xd4af37, 0.22)
        skyG.lineBetween(s1.x, s1.y, s2.x, s2.y)
        skyG.lineStyle(2.2, InkColor.cinnabar, 0.94)
        skyG.lineBetween(s1.x, s1.y, s2.x, s2.y)
      } else {
        skyG.lineStyle(1.4, 0xa89b84, 0.42)
        skyG.lineBetween(s1.x, s1.y, s2.x, s2.y)
      }
    }
    dynamicGroup.add(skyG)

    // 星穹左上角提示标
    dynamicGroup.add(
      inkText(scene, skyX + 16, skyY + 20, '◆ 北斗七星天象盘（点击星辰查详 / 再点可亮）', {
        size: 12,
        color: '#e8d5a8',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 星穹悬停星晕层（悬停任意星宿或底部附着节点即时点亮柔和金环）
    const starHoverG = scene.add.graphics()
    const drawStarHoverHalo = (sx: number | null, sy: number | null) => {
      starHoverG.clear()
      if (sx === null || sy === null) return
      starHoverG.fillStyle(0xf5dfa2, 0.14)
      starHoverG.fillCircle(sx, sy, 26)
      starHoverG.lineStyle(1.8, 0xf5dfa2, 0.88)
      starHoverG.strokeCircle(sx, sy, 26)
    }
    dynamicGroup.add(starHoverG)

    for (const st of BEIDOU_STARS) {
      const isSelected = activeIdx === st.index
      const isNextToLight = st.index < 5 && st.starReq === hero.star + 1

      if (isNextToLight || (st.index === 5 && claimableSouls > 0)) {
        const pulse = scene.add.circle(st.x, st.y, 19, 0xd4af37, 0.14)
        pulse.setStrokeStyle(1.8, isNextToLight ? 0xe8c468 : 0xd96b5c, 0.88)
        dynamicGroup.add(pulse)
        const tw = scene.tweens.add({
          targets: pulse,
          scale: { from: 0.9, to: 1.42 },
          alpha: { from: 0.88, to: 0.1 },
          duration: 1050,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        })
        activeTweens.push(tw)
      }

      const nG = scene.add.graphics()
      if (isSelected) {
        nG.fillStyle(InkColor.cinnabar, 0.24)
        nG.fillCircle(st.x, st.y, 24)
        nG.lineStyle(2, 0xf5dfa2, 0.98)
        nG.strokeCircle(st.x, st.y, 24)
      }

      if (st.unlocked && st.index !== 5) {
        nG.fillStyle(0xd4af37, 0.3)
        nG.fillCircle(st.x, st.y, 18)
        nG.fillStyle(InkColor.cinnabar, 1)
        nG.fillCircle(st.x, st.y, 13.5)
        nG.lineStyle(1.4, 0xf5dfa2, 0.95)
        nG.strokeCircle(st.x, st.y, 13.5)
      } else if (st.index === 5) {
        const bioFill =
          claimableSouls > 0 ? 0x8f6b18 : claimedCount >= trials.length ? 0x2c5929 : 0x3b352c
        const bioBorder =
          claimableSouls > 0 ? 0xf5dfa2 : claimedCount >= trials.length ? 0x8bd987 : 0x8a7d68
        nG.fillStyle(bioFill, 0.96)
        nG.fillCircle(st.x, st.y, 14)
        nG.lineStyle(1.6, bioBorder, 0.92)
        nG.strokeCircle(st.x, st.y, 14)
      } else if (isNextToLight) {
        nG.fillStyle(0x3a2e1d, 0.98)
        nG.fillCircle(st.x, st.y, 14)
        nG.lineStyle(2, 0xe8c468, 1)
        nG.strokeCircle(st.x, st.y, 14)
      } else {
        nG.fillStyle(0x2a241e, 0.96)
        nG.fillCircle(st.x, st.y, 12.5)
        nG.lineStyle(1.2, 0x8a7d68, 0.72)
        nG.strokeCircle(st.x, st.y, 12.5)
      }
      dynamicGroup.add(nG)

      dynamicGroup.add(
        inkText(scene, st.x, st.y, st.code, {
          size: 12,
          color: st.unlocked || isNextToLight || st.index === 5 ? '#fbf7ee' : '#b8ad98',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      const dy = st.labelPos === 'top' ? -30 : 30
      const pillY = st.y + dy
      const pG = scene.add.graphics()
      const nameT = inkText(scene, st.x, pillY - 7, st.starName, {
        size: 12,
        color: isSelected ? '#fff3c4' : st.unlocked ? '#fbf7ee' : '#d6cab4',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const tagT = inkText(scene, st.x, pillY + 9, st.shortTag, {
        size: 12,
        color:
          st.index === 5 && claimableSouls > 0
            ? '#f5a67a'
            : isNextToLight && canUpgrade
              ? '#f5dfa2'
              : '#c9bca4',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const pw = Math.max(66, Math.round(Math.max(nameT.width, tagT.width) + 14))
      const drawPill = (hovered: boolean) => {
        pG.clear()
        pG.fillStyle(hovered ? 0x452b22 : isSelected ? 0x3b231d : 0x26201a, 0.94)
        pG.fillRoundedRect(st.x - Math.round(pw / 2), pillY - 17, pw, 34, 4)
        pG.lineStyle(
          hovered || isSelected ? 1.4 : 0.9,
          hovered || isSelected ? 0xf5dfa2 : st.unlocked ? 0xa0782f : 0x6b604f,
          hovered || isSelected ? 0.95 : 0.78
        )
        pG.strokeRoundedRect(st.x - Math.round(pw / 2), pillY - 17, pw, 34, 4)
      }
      drawPill(false)
      dynamicGroup.add([pG, nameT, tagT])

      const onStarClick = () => {
        SoundFX.bowSnap(0.18)
        if (st.index === 5) {
          activeIdx = 5
          rightMode = 'bio'
          renderView()
          return
        }
        if (isNextToLight && canUpgrade && isSelected && rightMode === 'star') {
          ctx.upgradeHeroStar(hero.id, required)
          activeIdx = Math.min(4, hero.star - 1)
          renderView()
          spawnStarBurst(st.x, st.y)
          return
        }
        activeIdx = st.index
        rightMode = 'star'
        renderView()
      }

      const starHit = scene.add
        .circle(st.x, st.y, 26, 0x000000, 0.001)
        .setInteractive({ useHandCursor: true })
      const pillHit = scene.add
        .rectangle(st.x, pillY, pw + 4, 36, 0x000000, 0.001)
        .setInteractive({ useHandCursor: true })
      const onStarHover = () => {
        drawPill(true)
        drawStarHoverHalo(st.x, st.y)
      }
      const onStarOut = () => {
        drawPill(false)
        drawStarHoverHalo(null, null)
      }
      starHit.on('pointerover', onStarHover)
      starHit.on('pointerout', onStarOut)
      pillHit.on('pointerover', onStarHover)
      pillHit.on('pointerout', onStarOut)
      starHit.on('pointerdown', onStarClick)
      pillHit.on('pointerdown', onStarClick)
      dynamicGroup.add([starHit, pillHit])
    }

    // 左侧底部：附着率五阶跃升进度轴
    const axisX = skyX + 14
    const axisY = skyY + skyH - 84
    const axisW = skyW - 28
    const axisH = 70
    const axG = scene.add.graphics()
    axG.fillStyle(0x25201a, 0.95)
    axG.fillRoundedRect(axisX, axisY, axisW, axisH, 5)
    axG.lineStyle(1, 0xa0782f, 0.45)
    axG.strokeRoundedRect(axisX, axisY, axisW, axisH, 5)

    const stepStartX = axisX + 52
    const stepSpan = Math.round((axisW - 104) / 4)
    const railY = axisY + 42
    axG.lineStyle(2, 0x5c5244, 0.8)
    axG.lineBetween(stepStartX, railY, stepStartX + stepSpan * 4, railY)
    if (hero.star > 1) {
      axG.lineStyle(3, InkColor.cinnabar, 0.96)
      axG.lineBetween(stepStartX, railY, stepStartX + stepSpan * (hero.star - 1), railY)
    }
    dynamicGroup.add(axG)

    dynamicGroup.add(
      inkText(scene, axisX + 12, axisY + 14, '普攻五行附着率五阶跃升', {
        size: 12,
        color: '#e8d5a8',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      inkText(scene, axisX + axisW - 12, axisY + 14, `当前 ${hero.star}★ · ${curAttachPct}%`, {
        size: 12,
        color: '#f5dfa2',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const rates = [25, 40, 50, 65, 80]
    rates.forEach((pct, i) => {
      const sx = stepStartX + i * stepSpan
      const reached = hero.star >= i + 1
      const isInsp = rightMode === 'star' && activeIdx === i
      const dotG = scene.add.graphics()
      dotG.fillStyle(reached ? InkColor.cinnabar : 0x3b332a, 1)
      dotG.fillCircle(sx, railY, isInsp ? 8 : 6)
      dotG.lineStyle(isInsp ? 2 : 1.2, isInsp ? 0xf5dfa2 : reached ? 0xe8c468 : 0x8a7d68, 1)
      dotG.strokeCircle(sx, railY, isInsp ? 8 : 6)
      dynamicGroup.add(dotG)

      dynamicGroup.add(
        inkText(scene, sx, railY + 16, `${i + 1}★ ${pct}%`, {
          size: 12,
          color: isInsp ? '#fff3c4' : reached ? '#fbf7ee' : '#a89c88',
          bold: isInsp || reached,
          originX: 0.5,
          originY: 0.5
        })
      )
      const hit = scene.add.zone(sx, railY + 6, 70, 34).setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        activeIdx = i
        rightMode = 'star'
        renderView()
      })
      dynamicGroup.add(hit)
    })

    // ===== 右侧：双模式星宿决断台（340×458） =====
    const rightX = 558
    const rightY = 58
    const rightW = 340
    const rightH = 458

    // 顶部双切页（命星详解 | 名将列传）
    const tabW = 166
    const tabGap = 8
    const tabs: Array<{ key: 'star' | 'bio'; label: string }> = [
      { key: 'star', label: '◆ 命星详解' },
      {
        key: 'bio',
        label: claimableSouls > 0 ? `◆ 列传试炼 (+${claimableSouls}魂)` : '◆ 名将列传'
      }
    ]
    tabs.forEach((t, idx) => {
      const act = rightMode === t.key
      const bx = rightX + idx * (tabW + tabGap) + Math.round(tabW / 2)
      dynamicGroup.add(
        createInkButton(scene, bx, rightY + 16, tabW, 30, t.label, {
          fill: act ? InkColor.cinnabar : 0xf1ece0,
          hoverFill: act ? 0xb2362e : 0xfcf9f2,
          textColor: act ? '#fbf7ee' : '#1f1b16',
          fontSize: 12,
          stroke: act ? InkColor.cinnabar : InkColor.inkFaint,
          onClick: () => {
            SoundFX.bowSnap(0.18)
            rightMode = t.key
            if (t.key === 'bio') activeIdx = 5
            else if (activeIdx === 5) activeIdx = Math.min(4, hero.star < 5 ? hero.star : 4)
            renderView()
          }
        })
      )
    })

    const bodyTop = rightY + 38
    const bodyH = rightH - 38

    if (rightMode === 'bio') {
      // ===== 右侧视图 B：内嵌名将列传试炼（零套娃弹窗） =====
      const bioShell = scene.add.graphics()
      bioShell.fillStyle(0xfcf9f2, 0.98)
      bioShell.fillRoundedRect(rightX, bodyTop, rightW, bodyH, 6)
      bioShell.lineStyle(1.2, 0xa0782f, 0.58)
      bioShell.strokeRoundedRect(rightX, bodyTop, rightW, bodyH, 6)
      bioShell.fillStyle(0xa0782f, 0.94)
      bioShell.fillRoundedRect(rightX, bodyTop, rightW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      dynamicGroup.add(bioShell)

      dynamicGroup.add(
        inkText(scene, rightX + 14, bodyTop + 22, '完成三幕列传免费领 4 魂 · 保底升至 3★', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const cardH = 100
      const cardGap = 9
      trials.forEach((t, idx) => {
        const ty = bodyTop + 40 + idx * (cardH + cardGap)
        const status = ProgressionManager.getBioTrialStatus(t)
        const claimed = ctx.claimedBioTrials.has(t.id) || status.isClaimed
        const canClaim = !claimed && status.isCompleted
        const cx = rightX + 12
        const cw = rightW - 24

        const cG = scene.add.graphics()
        cG.fillStyle(claimed ? 0xf3efe4 : canClaim ? 0xfffaf2 : 0xf7f3e8, 0.98)
        cG.fillRoundedRect(cx, ty, cw, cardH, 5)
        cG.lineStyle(
          1.1,
          claimed ? InkColor.inkFaint : canClaim ? InkColor.cinnabar : 0x9c9281,
          claimed ? 0.42 : canClaim ? 0.72 : 0.48
        )
        cG.strokeRoundedRect(cx, ty, cw, cardH, 5)
        cG.fillStyle(claimed ? 0x3b6b38 : canClaim ? InkColor.cinnabar : 0x7c7466, 0.92)
        cG.fillRoundedRect(cx, ty, 4, cardH, { tl: 5, bl: 5, tr: 0, br: 0 })
        dynamicGroup.add(cG)

        dynamicGroup.add(
          inkText(scene, cx + 14, ty + 18, t.title, {
            size: 13,
            color: '#1f1b16',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        const rewG = scene.add.graphics()
        const rewT = inkText(scene, cx + cw - 12, ty + 18, `+${t.reward} 将魂`, {
          size: 12,
          color: claimed ? '#2c5929' : InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        const rpw = Math.round(rewT.width + 12)
        rewG.fillStyle(claimed ? 0xeaf0e3 : 0xf6ece8, 0.96)
        rewG.fillRoundedRect(cx + cw - 6 - rpw, ty + 9, rpw, 18, 3)
        dynamicGroup.add([rewG, rewT])

        dynamicGroup.add(
          inkText(scene, cx + 14, ty + 34, t.desc, {
            size: 12,
            color: '#383228',
            wrapWidth: cw - 16,
            lineSpacing: 2,
            originX: 0,
            originY: 0
          })
        )

        // 真实战绩进度条（左下角）
        const progBarW = 148
        const progRatio = Math.min(1, status.target > 0 ? status.progress / status.target : 0)
        const pBarG = scene.add.graphics()
        pBarG.fillStyle(0xe5dfd0, 0.95)
        pBarG.fillRoundedRect(cx + 14, ty + cardH - 21, progBarW, 7, 3)
        if (progRatio > 0) {
          pBarG.fillStyle(claimed || status.isCompleted ? 0x3b6b38 : InkColor.cinnabar, 0.92)
          pBarG.fillRoundedRect(cx + 14, ty + cardH - 21, Math.max(6, Math.round(progBarW * progRatio)), 7, 3)
        }
        dynamicGroup.add(pBarG)
        dynamicGroup.add(
          inkText(
            scene,
            cx + 14 + progBarW + 8,
            ty + cardH - 18,
            `${status.progress}/${status.target}`,
            {
              size: 12,
              color: claimed || status.isCompleted ? '#2c5929' : '#484236',
              bold: true,
              originX: 0,
              originY: 0.5
            }
          )
        )

        if (claimed) {
          dynamicGroup.add(
            inkText(scene, cx + cw - 12, ty + cardH - 17, '✓ 将魂已入库', {
              size: 12,
              color: '#2c5929',
              bold: true,
              originX: 1,
              originY: 0.5
            })
          )
        } else if (canClaim) {
          dynamicGroup.add(
            createInkButton(scene, cx + cw - 54, ty + cardH - 18, 86, 24, `领取 +${t.reward} 魂`, {
              fill: InkColor.cinnabar,
              hoverFill: 0xb2362e,
              textColor: '#fbf7ee',
              fontSize: 12,
              stroke: InkColor.cinnabar,
              onClick: () => {
                SoundFX.stamp(0.35)
                ctx.claimedBioTrials.add(t.id)
                ctx.addSoulStones(hero.id, t.reward)
                ctx.autoSave()
                ctx.onHeroUpdated(hero.id)
                ctx.showMessage(`传记达成！获赠【${hero.name}专属将魂 ×${t.reward}】`)
                renderView()
              }
            })
          )
        } else {
          dynamicGroup.add(
            inkText(scene, cx + cw - 12, ty + cardH - 17, '需实战达成', {
              size: 12,
              color: '#484236',
              bold: true,
              originX: 1,
              originY: 0.5
            })
          )
        }
      })

      // 底部：将魂已齐可一键回跳点亮下一星
      const footY = bodyTop + bodyH - 26
      if (canUpgrade) {
        dynamicGroup.add(
          createInkButton(
            scene,
            Math.round(rightX + rightW / 2),
            footY,
            rightW - 24,
            34,
            `◆ 将魂已齐 · 立即点亮 ${hero.star + 1}★ 命星 ◆`,
            {
              fill: InkColor.cinnabar,
              hoverFill: 0xb2362e,
              textColor: '#fbf7ee',
              fontSize: 13,
              stroke: InkColor.cinnabar,
              onClick: () => {
                const targetStar = BEIDOU_STARS[hero.star]
                ctx.upgradeHeroStar(hero.id, required)
                activeIdx = Math.min(4, hero.star - 1)
                rightMode = 'star'
                renderView()
                if (targetStar) spawnStarBurst(targetStar.x, targetStar.y)
              }
            }
          )
        )
      } else {
        dynamicGroup.add(
          createInkButton(
            scene,
            Math.round(rightX + rightW / 2),
            footY,
            rightW - 24,
            32,
            '前往出师征战积累列传战绩 ▸',
            {
              fill: 0xf4ecd8,
              hoverFill: 0xfcf9f2,
              textColor: '#78520e',
              fontSize: 12,
              stroke: 0xa0782f,
              onClick: () => {
                SoundFX.stamp(0.24)
                closeAll()
                ctx.autoSave()
                scene.scene.start('LevelSelectScene')
              }
            }
          )
        )
      }
    } else {
      // ===== 右侧视图 A：选中星辰决断详情 =====
      const curStar = BEIDOU_STARS[activeIdx] || BEIDOU_STARS[0]
      const isNextStar = curStar.index < 5 && curStar.starReq === hero.star + 1

      const shell = scene.add.graphics()
      shell.fillStyle(0xfcf9f2, 0.98)
      shell.fillRoundedRect(rightX, bodyTop, rightW, bodyH, 6)
      shell.lineStyle(1.3, curStar.unlocked ? InkColor.cinnabar : 0xa0782f, 0.65)
      shell.strokeRoundedRect(rightX, bodyTop, rightW, bodyH, 6)
      shell.fillStyle(curStar.unlocked ? InkColor.cinnabar : 0xa0782f, 0.94)
      shell.fillRoundedRect(rightX, bodyTop, rightW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      dynamicGroup.add(shell)

      // 头部星印 + 星号 + 状态
      const sG = scene.add.graphics()
      sG.fillStyle(curStar.unlocked ? InkColor.cinnabar : 0x6b604f, 0.96)
      sG.fillRoundedRect(rightX + 14, bodyTop + 16, 36, 36, 5)
      sG.lineStyle(1, 0xf8f3e6, 0.6)
      sG.strokeRoundedRect(rightX + 17, bodyTop + 19, 30, 30, 3)
      sG.lineStyle(1, InkColor.inkFaint, 0.22)
      sG.lineBetween(rightX + 14, bodyTop + 62, rightX + rightW - 14, bodyTop + 62)
      dynamicGroup.add(sG)

      dynamicGroup.add(
        inkText(scene, rightX + 32, bodyTop + 34, curStar.code, {
          size: 14,
          variant: 'calligraphy',
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 60, bodyTop + 25, `${curStar.starName} · ${curStar.title}`, {
          size: 16,
          variant: 'calligraphy',
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 60, bodyTop + 45, curStar.ancientTitle, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(
          scene,
          rightX + rightW - 14,
          bodyTop + 25,
          curStar.unlocked ? '✓ 已点亮' : isNextStar ? '◆ 下一命星' : `需 ${curStar.starReq}★`,
          {
            size: 12,
            color: curStar.unlocked ? '#2c5929' : isNextStar ? InkText.cinnabar : '#484236',
            bold: true,
            originX: 1,
            originY: 0.5
          }
        )
      )

      // 核心收益里程碑条
      let cy = bodyTop + 72
      curStar.milestones.forEach((m) => {
        const mG = scene.add.graphics()
        mG.fillStyle(0xf5f0e4, 0.96)
        mG.fillRoundedRect(rightX + 14, cy, rightW - 28, 30, 4)
        mG.fillStyle(curStar.unlocked ? InkColor.cinnabar : 0xa0782f, 0.92)
        mG.fillRoundedRect(rightX + 14, cy, 3.5, 30, { tl: 4, bl: 4, tr: 0, br: 0 })
        dynamicGroup.add(mG)

        const tg = scene.add.graphics()
        const tt = inkText(scene, rightX + 28, cy + 15, m.tag, {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const tw = Math.round(tt.width + 10)
        tg.fillStyle(0xf4ecd8, 0.96)
        tg.fillRoundedRect(rightX + 23, cy + 6, tw, 18, 3)
        dynamicGroup.add([tg, tt])

        dynamicGroup.add(
          inkText(scene, rightX + 23 + tw + 8, cy + 15, m.val, {
            size: 12,
            color: '#1f1b16',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        cy += 36
      })

      // 5★ 玉衡 / 瑶光嵌入圣兽实景原画卡；其余展示精炼战法说明
      if ((curStar.index === 4 || curStar.index === 6) && beastMeta) {
        const artY = cy + 2
        const artH = 112
        const aG = scene.add.graphics()
        aG.fillStyle(0x16120e, 0.98)
        aG.fillRoundedRect(rightX + 14, artY, rightW - 28, artH, 5)
        aG.lineStyle(1.2, 0xd4af37, 0.78)
        aG.strokeRoundedRect(rightX + 14, artY, rightW - 28, artH, 5)
        dynamicGroup.add(aG)

        if (scene.textures.exists(beastMeta.key)) {
          const img = scene.add
            .image(rightX + 66, artY + 56, beastMeta.key)
            .setDisplaySize(90, 90)
            .setBlendMode(Phaser.BlendModes.SCREEN)
          dynamicGroup.add(img)
        }
        dynamicGroup.add(
          inkText(scene, rightX + 116, artY + 22, `${beastMeta.beastName} ${beastMeta.skillTitle}`, {
            size: 13,
            color: '#f5dfa2',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        dynamicGroup.add(
          inkText(scene, rightX + 116, artY + 38, curStar.summary, {
            size: 12,
            color: '#e6dcc8',
            wrapWidth: rightW - 142,
            lineSpacing: 3,
            originX: 0,
            originY: 0
          })
        )
        const sbLink = inkText(scene, rightX + rightW - 22, artY + artH - 13, '演武试演圣兽法相 ▸', {
          size: 12,
          color: '#f5dfa2',
          bold: true,
          originX: 1,
          originY: 0.5
        })
        const sbHit = scene.add
          .rectangle(
            Math.round(rightX + rightW - 22 - sbLink.width / 2),
            artY + artH - 13,
            Math.round(sbLink.width + 16),
            26,
            0x000000,
            0.001
          )
          .setInteractive({ useHandCursor: true })
        sbHit.on('pointerover', () => sbLink.setColor('#ffffff'))
        sbHit.on('pointerout', () => sbLink.setColor('#f5dfa2'))
        sbHit.on('pointerdown', () => {
          SoundFX.stamp(0.24)
          ctx.setSandboxTier(4)
          closeAll()
          showSkillSandboxDialog(ctx, hero)
        })
        dynamicGroup.add([sbLink, sbHit])
      } else {
        const descY = cy + 6
        const descH = curStar.index === 2 ? 96 : 78
        const dG = scene.add.graphics()
        dG.fillStyle(0xf7f2e7, 0.96)
        dG.fillRoundedRect(rightX + 14, descY, rightW - 28, descH, 5)
        dG.lineStyle(0.9, InkColor.inkFaint, 0.32)
        dG.strokeRoundedRect(rightX + 14, descY, rightW - 28, descH, 5)
        dynamicGroup.add(dG)
        dynamicGroup.add(
          inkText(scene, rightX + 24, descY + 12, curStar.summary, {
            size: 12,
            color: '#26211b',
            wrapWidth: rightW - 48,
            lineSpacing: 4,
            originX: 0,
            originY: 0
          })
        )
        // 3★ 天玑提供一键深链直达【战法与特质全解】查看完整联动
        if (curStar.index === 2) {
          const trLink = inkText(scene, rightX + rightW - 24, descY + descH - 15, `查看《${traitCleanName}》全解 ▸`, {
            size: 12,
            color: '#4f3566',
            bold: true,
            originX: 1,
            originY: 0.5
          })
          const trHit = scene.add
            .rectangle(
              Math.round(rightX + rightW - 24 - trLink.width / 2),
              descY + descH - 15,
              Math.round(trLink.width + 16),
              26,
              0x000000,
              0.001
            )
            .setInteractive({ useHandCursor: true })
          trHit.on('pointerover', () => trLink.setColor(InkText.cinnabar))
          trHit.on('pointerout', () => trLink.setColor('#4f3566'))
          trHit.on('pointerdown', () => {
            SoundFX.bowSnap(0.2)
            closeAll()
            showSkillDetailDialog(ctx, hero, 'trait3')
          })
          dynamicGroup.add([trLink, trHit])
        }
      }

      // 底部：动态响应当前选中命星的将魂进度条 + 升星主行动钮
      const footTop = bodyTop + bodyH - 86
      const fG = scene.add.graphics()
      fG.lineStyle(1, InkColor.inkFaint, 0.22)
      fG.lineBetween(rightX + 14, footTop, rightX + rightW - 14, footTop)
      dynamicGroup.add(fG)

      if (hero.star >= 5) {
        const fullG = scene.add.graphics()
        fullG.fillStyle(0xeaf0e3, 0.96)
        fullG.fillRoundedRect(rightX + 14, footTop + 20, rightW - 28, 44, 6)
        fullG.lineStyle(1.2, 0x3b6b38, 0.7)
        fullG.strokeRoundedRect(rightX + 14, footTop + 20, rightW - 28, 44, 6)
        dynamicGroup.add(fullG)
        dynamicGroup.add(
          inkText(
            scene,
            Math.round(rightX + rightW / 2),
            footTop + 42,
            '★ 五虎天命全亮 · 普攻附着登顶 80%',
            { size: 13, color: '#2c5929', bold: true, originX: 0.5, originY: 0.5 }
          )
        )
      } else {
        const isDistantStar = curStar.index < 5 && curStar.starReq > hero.star + 1
        let targetReqSouls = required
        if (isDistantStar) {
          targetReqSouls = 0
          for (let s = hero.star; s < curStar.starReq; s++) {
            targetReqSouls += hero.starUpgradeRequirements[s - 1] || 1
          }
        }
        const ratio = Math.min(1, soulStones / Math.max(1, targetReqSouls))
        const progressHeading = isDistantStar
          ? `升至 ${curStar.starReq}★ 累计需魂（前需 ${hero.star + 1}★）`
          : `升至 ${hero.star + 1}★ 所需专属将魂`

        dynamicGroup.add(
          inkText(scene, rightX + 16, footTop + 16, progressHeading, {
            size: 12,
            color: '#484236',
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )
        dynamicGroup.add(
          inkText(scene, rightX + rightW - 16, footTop + 16, `${soulStones} / ${targetReqSouls}`, {
            size: 12,
            color: soulStones >= targetReqSouls ? '#2c5929' : InkText.cinnabar,
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )

        const barW = rightW - 32
        const bG = scene.add.graphics()
        bG.fillStyle(0xe6dfd0, 0.95)
        bG.fillRoundedRect(rightX + 16, footTop + 28, barW, 7, 3.5)
        if (ratio > 0) {
          bG.fillStyle(canUpgrade ? InkColor.cinnabar : 0xa0782f, 0.96)
          bG.fillRoundedRect(rightX + 16, footTop + 28, Math.max(8, Math.round(barW * ratio)), 7, 3.5)
        }
        dynamicGroup.add(bG)

        if (canUpgrade) {
          dynamicGroup.add(
            createInkButton(
              scene,
              Math.round(rightX + rightW / 2),
              footTop + 60,
              rightW - 28,
              36,
              `◆ 消耗 ${required} 将魂 · 点亮 ${hero.star + 1}★ 命星 ◆`,
              {
                fill: InkColor.cinnabar,
                hoverFill: 0xb2362e,
                textColor: '#fbf7ee',
                fontSize: 13,
                stroke: InkColor.cinnabar,
                onClick: () => {
                  const targetStar = BEIDOU_STARS[hero.star]
                  ctx.upgradeHeroStar(hero.id, required)
                  activeIdx = Math.min(4, hero.star - 1)
                  renderView()
                  if (targetStar) spawnStarBurst(targetStar.x, targetStar.y)
                }
              }
            )
          )
        } else if (isDistantStar) {
          dynamicGroup.add(
            createInkButton(
              scene,
              Math.round(rightX + rightW / 2),
              footTop + 60,
              rightW - 28,
              36,
              claimableSouls > 0
                ? `去开阳列传领魂 (+${claimableSouls}) · 推进 ${hero.star + 1}★ ▸`
                : `切至下一可亮命星（${hero.star + 1}★）▸`,
              {
                fill: 0xf4ecd8,
                hoverFill: 0xfcf9f2,
                textColor: claimableSouls > 0 ? InkText.cinnabar : '#78520e',
                fontSize: 12,
                stroke: claimableSouls > 0 ? InkColor.cinnabar : 0xa0782f,
                onClick: () => {
                  SoundFX.bowSnap(0.18)
                  if (claimableSouls > 0) {
                    activeIdx = 5
                    rightMode = 'bio'
                  } else {
                    activeIdx = hero.star
                    rightMode = 'star'
                  }
                  renderView()
                }
              }
            )
          )
        } else {
          dynamicGroup.add(
            createInkButton(
              scene,
              Math.round(rightX + rightW / 2),
              footTop + 60,
              rightW - 28,
              36,
              claimableSouls > 0
                ? `差 ${required - soulStones} 魂 · 去开阳列传免费领 (+${claimableSouls}) ▸`
                : `差 ${required - soulStones} 魂 · 查看名将列传获取将魂 ▸`,
              {
                fill: 0xf4ecd8,
                hoverFill: 0xfcf9f2,
                textColor: claimableSouls > 0 ? InkText.cinnabar : '#78520e',
                fontSize: 12,
                stroke: claimableSouls > 0 ? InkColor.cinnabar : 0xa0782f,
                onClick: () => {
                  SoundFX.bowSnap(0.18)
                  activeIdx = 5
                  rightMode = 'bio'
                  renderView()
                }
              }
            )
          )
        }
      }
    }
  }

  onKeyLeft = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    activeIdx = (activeIdx + 6) % 7
    rightMode = activeIdx === 5 ? 'bio' : 'star'
    renderView()
  }
  onKeyRight = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    activeIdx = (activeIdx + 1) % 7
    rightMode = activeIdx === 5 ? 'bio' : 'star'
    renderView()
  }
  scene.input?.keyboard?.on('keydown-LEFT', onKeyLeft)
  scene.input?.keyboard?.on('keydown-RIGHT', onKeyRight)

  renderView()
}

/**
 * 【五维属性构成 · 罗盘体检台】（V3 结构与交互级重塑）
 * - 左屏：宋明五维武学雷达（初始白板 vs 当前实战双层多边形）+ 期望秒伤与成长诊断卡
 * - 右屏：五维四源堆叠占比条（武道金 / 军备青 / 灵石五行色 + 50% 红线标尺），点击单维联动雷达与快捷培养跳转
 */
export function showStatBreakdownDialog(
  ctx: HeroDialogContext,
  hero: Hero,
  initialStatIdx: number = 0
): void {
  const { scene, equipmentManager } = ctx
  const dialogW = 860
  const dialogH = 502
  let closeHandler = () => {}
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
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

  let selectedIdx = Math.max(0, Math.min(4, Math.round(initialStatIdx)))
  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const stats = ctx.getEffectiveStats(hero)
  const pal = WUXING_PALETTE[hero.wuXing]
  const lvBonusPct = Math.round(getLevelStatBonus(hero.level) * 100)
  const gemBonuses = equipmentManager.getHeroGemStatBonuses(hero.id, hero.star)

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
  const rngFlatGain = Math.max(0, stats.attackRange - hero.baseStats.attackRange)
  const gemRngFlat = Math.max(0, Math.round(gemBonuses.attackRangeFlat))
  const equipRngFlat = Math.max(0, rngFlatGain - gemRngFlat)

  const gemAtkPct = Math.round(gemBonuses.attackPercent * 100)
  const gemSpdPct = Math.round(gemBonuses.attackSpeedPercent * 100)
  const equipAtkPct = Math.max(0, atkOutPct - lvBonusPct - gemAtkPct)
  const equipSpdPct = Math.max(0, spdOutPct - gemSpdPct)

  const baseCritRate = Math.round((hero.baseStats.critRate ?? 0.1) * 100)
  const finalCritRate = Math.round(stats.critRate * 100)
  const gemCritRate = Math.round(gemBonuses.critRateBonus * 100)
  const equipCritRate = Math.max(0, finalCritRate - baseCritRate - gemCritRate)

  const baseCritDmg = Math.round((hero.baseStats.critDamage ?? 0.5) * 100)
  const finalCritDmg = Math.round(stats.critDamage * 100)
  const gemCritDmg = Math.round(gemBonuses.critDamageBonus * 100)
  const equipCritDmg = Math.max(0, finalCritDmg - baseCritDmg - gemCritDmg)

  const baseDps =
    hero.baseStats.attack *
    hero.baseStats.attackSpeed *
    (1 + (hero.baseStats.critRate ?? 0.1) * (hero.baseStats.critDamage ?? 0.5))
  const effDps = stats.attack * stats.attackSpeed * (1 + stats.critRate * stats.critDamage)
  const dpsLiftPct = baseDps > 0 ? Math.round(((effDps - baseDps) / baseDps) * 100) : 0

  const statRows: Array<{
    name: string
    shortName: string
    accent: number
    hex: string
    finalVal: string
    baseVal: string
    baseNorm: number
    effNorm: number
    wudaoVal: number
    equipVal: number
    gemVal: number
    capMax?: number
    capLabel?: string
    isCapped?: boolean
    counterTag?: string
    sources: string[]
    advice: string
    actionLabel: string
    onAction: () => void
  }> = [
    {
      name: '攻击力',
      shortName: '攻击',
      accent: 0xa33229,
      hex: '#992b22',
      finalVal: `${stats.attack}`,
      baseVal: `初始 ${hero.baseStats.attack}`,
      baseNorm: Math.min(1, hero.baseStats.attack / 220),
      effNorm: Math.min(1, stats.attack / 220),
      wudaoVal: lvBonusPct,
      equipVal: equipAtkPct,
      gemVal: gemAtkPct,
      capMax: 50,
      capLabel: atkOutPct >= 50 ? `已封顶 +${atkOutPct}% / +50%` : `局外 +${atkOutPct}% / +50%`,
      isCapped: atkOutPct >= 50,
      sources: [`武道+${lvBonusPct}%`, `器物+${equipAtkPct}%`, `灵石+${gemAtkPct}%`],
      advice:
        atkOutPct >= 50
          ? '攻击局外增益已触达 +50% 上限，局内可借锦囊与相生阵脉继续放大。'
          : `攻击距 +50% 局外封顶尚余 +${50 - atkOutPct}%，优先冲开经脉要穴或洗练神兵。`,
      actionLabel: hero.level < MAX_HERO_LEVEL ? '前往经脉冲穴提攻 ▸' : '前往工坊洗练神兵 ▸',
      onAction: () => {
        closeAll()
        if (hero.level < MAX_HERO_LEVEL) {
          showLevelDetailDialog(ctx, hero)
        } else {
          ctx.navigateToEquipment({
            returnScene: 'HeroListScene',
            returnHeroId: hero.id,
            tab: 'artifact',
            targetHeroId: hero.id
          })
        }
      }
    },
    {
      name: '攻击速度',
      shortName: '攻速',
      accent: 0x295b7a,
      hex: '#1d4663',
      finalVal: `${stats.attackSpeed.toFixed(2)}/s`,
      baseVal: `初始 ${hero.baseStats.attackSpeed.toFixed(2)}/s`,
      baseNorm: Math.min(1, hero.baseStats.attackSpeed / 1.8),
      effNorm: Math.min(1, stats.attackSpeed / 1.8),
      wudaoVal: 0,
      equipVal: equipSpdPct,
      gemVal: gemSpdPct,
      capMax: 50,
      capLabel: spdOutPct >= 50 ? `已封顶 +${spdOutPct}% / +50%` : `局外 +${spdOutPct}% / +50%`,
      isCapped: spdOutPct >= 50,
      sources: [`器物+${equipSpdPct}%`, `灵石+${gemSpdPct}%`],
      advice: `攻速直接加快五行附着频率，当前局外提速 +${spdOutPct}% / +50%，可洗练神兵或镶嵌攻速灵石。`,
      actionLabel: '前往工坊配攻速灵石 ▸',
      onAction: () => {
        closeAll()
        ctx.navigateToEquipment({
          returnScene: 'HeroListScene',
          returnHeroId: hero.id,
          tab: 'gem',
          targetHeroId: hero.id
        })
      }
    },
    {
      name: '攻击范围',
      shortName: '射程',
      accent: 0x3b6b38,
      hex: '#2c5929',
      finalVal: `${stats.attackRange}px`,
      baseVal: `初始 ${hero.baseStats.attackRange}px`,
      baseNorm: Math.min(1, hero.baseStats.attackRange / 340),
      effNorm: Math.min(1, stats.attackRange / 340),
      wudaoVal: 0,
      equipVal: equipRngFlat,
      gemVal: gemRngFlat,
      capMax: 48,
      capLabel: rngFlatGain >= 48 ? `已封顶 +${rngFlatGain}px / +48px` : `局外 +${rngFlatGain}px / +48px`,
      isCapped: rngFlatGain >= 48,
      sources: [`器物+${equipRngFlat}px`, `灵石+${gemRngFlat}px`],
      advice: '射程越大越易与相生搭档形成交叠火力网，触发 160px 阵脉 +35% 相生增幅。',
      actionLabel: '前往神兵工坊洗射程 ▸',
      onAction: () => {
        closeAll()
        ctx.navigateToEquipment({
          returnScene: 'HeroListScene',
          returnHeroId: hero.id,
          tab: 'artifact',
          targetHeroId: hero.id
        })
      }
    },
    {
      name: '暴击几率',
      shortName: '暴率',
      accent: 0x8f6b18,
      hex: '#78520e',
      finalVal: `${finalCritRate}%`,
      baseVal: `初始 ${baseCritRate}%`,
      baseNorm: Math.min(1, baseCritRate / 45),
      effNorm: Math.min(1, finalCritRate / 45),
      wudaoVal: 0,
      equipVal: equipCritRate,
      gemVal: gemCritRate,
      counterTag: '对抗敌军【韧性】',
      sources: [`器物+${equipCritRate}%`, `灵石+${gemCritRate}%`],
      advice: '实战暴击率 = 我方暴击几率 − 敌军韧性；配【土·重】削韧可令暴击稳定命中。',
      actionLabel: '前往工坊配暴击灵石 ▸',
      onAction: () => {
        closeAll()
        ctx.navigateToEquipment({
          returnScene: 'HeroListScene',
          returnHeroId: hero.id,
          tab: 'gem',
          targetHeroId: hero.id
        })
      }
    },
    {
      name: '暴击伤害',
      shortName: '暴伤',
      accent: 0x6b4c7a,
      hex: '#4f3566',
      finalVal: `+${finalCritDmg}%`,
      baseVal: `初始 +${baseCritDmg}%`,
      baseNorm: Math.min(1, baseCritDmg / 125),
      effNorm: Math.min(1, finalCritDmg / 125),
      wudaoVal: 0,
      equipVal: equipCritDmg,
      gemVal: gemCritDmg,
      counterTag: '对抗敌军【刚毅】',
      sources: [`器物+${equipCritDmg}%`, `灵石+${gemCritDmg}%`],
      advice: '暴击伤害处于独立第四乘区，对抗敌军【刚毅】；高暴率配高暴伤收益呈乘算放大。',
      actionLabel: '前往工坊洗练暴伤 ▸',
      onAction: () => {
        closeAll()
        ctx.navigateToEquipment({
          returnScene: 'HeroListScene',
          returnHeroId: hero.id,
          tab: 'artifact',
          targetHeroId: hero.id
        })
      }
    }
  ]

  const renderView = () => {
    dynamicGroup.removeAll(true)

    renderDialogHeader(scene, dynamicGroup, dialogW, {
      sealChar: '维',
      sealColor: InkColor.inkStrong,
      title: `${hero.name} · 五维属性构成与战力体检`,
      pills: [
        {
          text: `${pal.char}系 · Lv.${hero.level} ${hero.star}★`,
          fill: pal.fill,
          border: pal.border,
          textColor: pal.hex
        },
        {
          text: '局外增益硬封顶 ≤ +50%',
          fill: 0xf6ece8,
          border: InkColor.cinnabar,
          textColor: InkText.cinnabar
        }
      ],
      onClose: closeAll
    })

    // ===== 左侧：五维武学雷达 + 期望秒伤诊断卡 =====
    const leftX = 22
    const leftY = 58
    const leftW = 316
    const leftH = 412

    const leftShell = scene.add.graphics()
    leftShell.fillStyle(0xfcf9f2, 0.98)
    leftShell.fillRoundedRect(leftX, leftY, leftW, leftH, 6)
    leftShell.lineStyle(1.2, InkColor.inkFaint, 0.5)
    leftShell.strokeRoundedRect(leftX, leftY, leftW, leftH, 6)
    leftShell.fillStyle(pal.color, 0.94)
    leftShell.fillRoundedRect(leftX, leftY, leftW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
    dynamicGroup.add(leftShell)

    // 五维雷达绘图区
    const rCx = leftX + Math.round(leftW / 2)
    const rCy = leftY + 124
    const rMax = 76
    const radarG = scene.add.graphics()

    const getPentagonPt = (idx: number, ratio: number) => {
      const ang = -Math.PI / 2 + (idx * Math.PI * 2) / 5
      return {
        x: Math.round(rCx + Math.cos(ang) * rMax * ratio),
        y: Math.round(rCy + Math.sin(ang) * rMax * ratio)
      }
    }

    // 三层同心五边形网格
    ;[0.33, 0.66, 1].forEach((ring) => {
      radarG.lineStyle(ring === 1 ? 1.2 : 0.8, InkColor.inkFaint, ring === 1 ? 0.42 : 0.22)
      radarG.beginPath()
      for (let i = 0; i < 5; i++) {
        const p = getPentagonPt(i, ring)
        if (i === 0) radarG.moveTo(p.x, p.y)
        else radarG.lineTo(p.x, p.y)
      }
      radarG.closePath()
      radarG.strokePath()
    })

    // 5 条坐标轴线
    for (let i = 0; i < 5; i++) {
      const p = getPentagonPt(i, 1)
      const isSel = i === selectedIdx
      radarG.lineStyle(isSel ? 1.8 : 0.8, isSel ? InkColor.cinnabar : InkColor.inkFaint, isSel ? 0.88 : 0.28)
      radarG.lineBetween(rCx, rCy, p.x, p.y)
    }

    // 初始白板多边形
    const basePts = statRows.map((r, i) => getPentagonPt(i, Math.max(0.18, r.baseNorm)))
    radarG.fillStyle(0x7c7466, 0.2)
    radarG.fillPoints(basePts.map((p) => new Phaser.Geom.Point(p.x, p.y)), true)
    radarG.lineStyle(1.1, 0x7c7466, 0.55)
    radarG.strokePoints(basePts.map((p) => new Phaser.Geom.Point(p.x, p.y)), true)

    // 当前实战多边形
    const effPts = statRows.map((r, i) => getPentagonPt(i, Math.max(0.22, r.effNorm)))
    radarG.fillStyle(pal.color, 0.24)
    radarG.fillPoints(effPts.map((p) => new Phaser.Geom.Point(p.x, p.y)), true)
    radarG.lineStyle(2, pal.color, 0.94)
    radarG.strokePoints(effPts.map((p) => new Phaser.Geom.Point(p.x, p.y)), true)

    // 选中轴发光顶点
    const selPt = effPts[selectedIdx]
    radarG.fillStyle(InkColor.cinnabar, 0.25)
    radarG.fillCircle(selPt.x, selPt.y, 10)
    radarG.fillStyle(InkColor.cinnabar, 1)
    radarG.fillCircle(selPt.x, selPt.y, 5)
    dynamicGroup.add(radarG)

    // 5 轴可点击标签（含悬停态）
    statRows.forEach((r, i) => {
      const lp = getPentagonPt(i, 1.27)
      const isSel = i === selectedIdx
      const lbl = inkText(scene, lp.x, lp.y, r.shortName, {
        size: 12,
        color: isSel ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      dynamicGroup.add(lbl)
      const hit = scene.add.zone(lp.x, lp.y, 48, 26).setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => {
        if (!isSel) lbl.setColor(InkText.cinnabar)
      })
      hit.on('pointerout', () => {
        if (!isSel) lbl.setColor('#1f1b16')
      })
      hit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        selectedIdx = i
        renderView()
      })
      dynamicGroup.add(hit)
    })

    // 雷达图例
    const legY = leftY + 232
    const legG = scene.add.graphics()
    legG.fillStyle(0x7c7466, 0.6)
    legG.fillRoundedRect(leftX + 68, legY - 4, 9, 9, 2)
    legG.fillStyle(pal.color, 0.92)
    legG.fillRoundedRect(leftX + 166, legY - 4, 9, 9, 2)
    dynamicGroup.add(legG)
    dynamicGroup.add(
      inkText(scene, leftX + 82, legY, '初始面板', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      inkText(scene, leftX + 180, legY, '当前实战', {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 期望秒伤与培养诊断卡
    const diagY = leftY + 250
    const diagH = 148
    const activeRow = statRows[selectedIdx]
    const dG = scene.add.graphics()
    dG.fillStyle(0xf6f2e8, 0.98)
    dG.fillRoundedRect(leftX + 12, diagY, leftW - 24, diagH, 5)
    dG.lineStyle(1.1, activeRow.accent, 0.5)
    dG.strokeRoundedRect(leftX + 12, diagY, leftW - 24, diagH, 5)
    dG.lineStyle(1, InkColor.inkFaint, 0.22)
    dG.lineBetween(leftX + 24, diagY + 46, leftX + leftW - 24, diagY + 46)
    dynamicGroup.add(dG)

    dynamicGroup.add(
      inkText(scene, leftX + 24, diagY + 23, '预期平A秒伤', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    const dpsVal = inkText(scene, leftX + 110, diagY + 23, `${Math.round(effDps)}`, {
      size: 20,
      variant: 'body',
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    dynamicGroup.add(dpsVal)

    const liftG = scene.add.graphics()
    const liftT = inkText(
      scene,
      leftX + leftW - 24,
      diagY + 23,
      dpsLiftPct > 0 ? `+${dpsLiftPct}%` : '白板基准',
      {
        size: 12,
        color: dpsLiftPct > 0 ? '#2c5929' : '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      }
    )
    const lw = Math.round(liftT.width + 12)
    liftG.fillStyle(dpsLiftPct > 0 ? 0xeaf0e3 : 0xeee8da, 0.96)
    liftG.fillRoundedRect(leftX + leftW - 18 - lw, diagY + 13, lw, 20, 4)
    dynamicGroup.add([liftG, liftT])

    dynamicGroup.add(
      inkText(scene, leftX + 24, diagY + 56, activeRow.advice, {
        size: 12,
        color: '#26211b',
        wrapWidth: leftW - 48,
        lineSpacing: 3,
        originX: 0,
        originY: 0
      })
    )

    dynamicGroup.add(
      createInkButton(
        scene,
        Math.round(leftX + leftW / 2),
        diagY + diagH - 22,
        leftW - 44,
        30,
        activeRow.actionLabel,
        {
          fill: InkColor.cinnabar,
          hoverFill: 0xb2362e,
          textColor: '#fbf7ee',
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: activeRow.onAction
        }
      )
    )

    // ===== 右侧：五维四源堆叠拆解账本 =====
    const rightX = 350
    const rightW = 488

    // 顶部三源高辨识度色标图例带（泥金·武道 / 松烟青·器物 / 紫檀·灵石，跨五系绝不撞色）
    const SRC_COLOR_WUDAO = 0xa0782f
    const SRC_COLOR_EQUIP = 0x2d6a4f
    const SRC_COLOR_GEM = 0x6b4c7a

    const legendBarG = scene.add.graphics()
    legendBarG.fillStyle(0xf6f2e8, 0.96)
    legendBarG.fillRoundedRect(rightX, leftY, rightW, 28, 5)
    legendBarG.lineStyle(1, InkColor.inkFaint, 0.35)
    legendBarG.strokeRoundedRect(rightX, leftY, rightW, 28, 5)
    legendBarG.fillStyle(SRC_COLOR_WUDAO, 0.95)
    legendBarG.fillRoundedRect(rightX + 12, leftY + 9, 10, 10, 2)
    legendBarG.fillStyle(SRC_COLOR_EQUIP, 0.95)
    legendBarG.fillRoundedRect(rightX + 86, leftY + 9, 10, 10, 2)
    legendBarG.fillStyle(SRC_COLOR_GEM, 0.95)
    legendBarG.fillRoundedRect(rightX + 160, leftY + 9, 10, 10, 2)
    dynamicGroup.add(legendBarG)

    dynamicGroup.add(
      inkText(scene, rightX + 26, leftY + 14, '武道十境', { size: 12, color: '#78520e', bold: true, originX: 0, originY: 0.5 })
    )
    dynamicGroup.add(
      inkText(scene, rightX + 100, leftY + 14, '器物神兵', { size: 12, color: '#23533d', bold: true, originX: 0, originY: 0.5 })
    )
    dynamicGroup.add(
      inkText(scene, rightX + 174, leftY + 14, '五行灵石', { size: 12, color: '#4f3566', bold: true, originX: 0, originY: 0.5 })
    )
    dynamicGroup.add(
      inkText(scene, rightX + rightW - 12, leftY + 14, '点击单维联动诊断', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const startY = leftY + 36
    const rowH = 68
    const rowGap = 8

    statRows.forEach((r, idx) => {
      const ry = startY + idx * (rowH + rowGap)
      const isSel = idx === selectedIdx

      const rG = scene.add.graphics()
      const drawRowCard = (hovered: boolean) => {
        rG.clear()
        rG.fillStyle(hovered || isSel ? 0xfffaf2 : 0xfcf9f2, 0.98)
        rG.fillRoundedRect(rightX, ry, rightW, rowH, 6)
        rG.lineStyle(
          isSel ? 1.6 : hovered ? 1.4 : 1,
          isSel || hovered ? InkColor.cinnabar : r.accent,
          isSel || hovered ? 0.92 : 0.44
        )
        rG.strokeRoundedRect(rightX, ry, rightW, rowH, 6)
        rG.fillStyle(isSel || hovered ? InkColor.cinnabar : r.accent, 0.94)
        rG.fillRoundedRect(rightX, ry, 4, rowH, { tl: 6, bl: 6, tr: 0, br: 0 })
      }
      drawRowCard(false)
      dynamicGroup.add(rG)

      // Row 1: 维度名 + 大字终值 + 初始基准 ｜ 右侧上限或对抗标签
      dynamicGroup.add(
        inkText(scene, rightX + 16, ry + 21, r.name, {
          size: 14,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 92, ry + 21, r.finalVal, {
          size: 17,
          variant: 'body',
          color: r.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      dynamicGroup.add(
        inkText(scene, rightX + 174, ry + 21, r.baseVal, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      if (r.capLabel) {
        dynamicGroup.add(
          inkText(scene, rightX + rightW - 14, ry + 21, r.capLabel, {
            size: 12,
            color: r.isCapped ? InkText.cinnabar : r.hex,
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )
      } else if (r.counterTag) {
        const tg = scene.add.graphics()
        const tt = inkText(scene, rightX + rightW - 20, ry + 21, r.counterTag, {
          size: 12,
          color: r.hex,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        const tw = Math.round(tt.width + 14)
        tg.fillStyle(0xf4eee4, 0.96)
        tg.fillRoundedRect(rightX + rightW - 13 - tw, ry + 11, tw, 20, 4)
        dynamicGroup.add([tg, tt])
      }

      // Row 2: 左侧三源堆叠贡献条 + 右侧精炼来源胶囊
      const barX = rightX + 16
      const barY = ry + 45
      const barW = 194
      const barH = 9
      const barG = scene.add.graphics()
      barG.fillStyle(0xe6dfd0, 0.95)
      barG.fillRoundedRect(barX, barY, barW, barH, 4)

      const scaleDenom = r.capMax ?? Math.max(30, r.equipVal + r.gemVal + 10)
      let segCur = barX
      const segments = [
        { val: r.wudaoVal, color: SRC_COLOR_WUDAO },
        { val: r.equipVal, color: SRC_COLOR_EQUIP },
        { val: r.gemVal, color: SRC_COLOR_GEM }
      ]
      segments.forEach((seg) => {
        if (seg.val <= 0) return
        const remain = barX + barW - segCur
        if (remain <= 0) return
        const sw = Math.min(remain, Math.max(5, Math.round((seg.val / scaleDenom) * barW)))
        barG.fillStyle(seg.color, 0.95)
        barG.fillRoundedRect(segCur, barY, sw, barH, segCur === barX ? 4 : 2)
        segCur += sw
      })

      if (r.capMax !== undefined) {
        // 仅在存在局外上限的维度（攻击/攻速 +50%，射程 +48px）绘制封顶红线刻标
        barG.lineStyle(1.6, InkColor.cinnabar, 0.85)
        barG.lineBetween(barX + barW - 1, barY - 2, barX + barW - 1, barY + barH + 2)
      }
      dynamicGroup.add(barG)

      // 右侧来源胶囊（口径与图例 100% 统一：武道 / 器物 / 灵石）
      let chipX = barX + barW + 14
      r.sources.forEach((src) => {
        const isZero = src.endsWith('+0%') || src.endsWith('+0px')
        const cg = scene.add.graphics()
        const ct = inkText(scene, chipX + 6, barY + 4, src, {
          size: 12,
          color: isZero ? '#484236' : '#1f1b16',
          bold: !isZero,
          originX: 0,
          originY: 0.5
        })
        const cw = Math.round(ct.width + 12)
        if (chipX + cw > rightX + rightW - 8) {
          ct.destroy()
          cg.destroy()
          return
        }
        cg.fillStyle(isZero ? 0xf2ede2 : 0xf4ecd8, 0.96)
        cg.fillRoundedRect(chipX, barY - 5, cw, 18, 3)
        dynamicGroup.add([cg, ct])
        chipX += cw + 5
      })

      const hit = scene.add
        .zone(Math.round(rightX + rightW / 2), Math.round(ry + rowH / 2), rightW, rowH)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => drawRowCard(true))
      hit.on('pointerout', () => drawRowCard(false))
      hit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        selectedIdx = idx
        renderView()
      })
      dynamicGroup.add(hit)
    })

    // 底部居中四乘区铁律（撤除多余关闭按钮，由右上 ✕ / ESC / 点击蒙层收束）
    dynamicGroup.add(
      inkText(
        scene,
        Math.round(dialogW / 2),
        dialogH - 18,
        '◆ 四独立乘区铁律：最终伤害 = 基础 × (1 + 攻击区) × (1 + 增伤区) × (1 + 易伤区) × (1 + 暴伤区)',
        { size: 12, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
      )
    )
  }

  onKeyUp = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    selectedIdx = (selectedIdx + statRows.length - 1) % statRows.length
    renderView()
  }
  onKeyDown = () => {
    if (closed) return
    SoundFX.bowSnap(0.16)
    selectedIdx = (selectedIdx + 1) % statRows.length
    renderView()
  }
  scene.input?.keyboard?.on('keydown-UP', onKeyUp)
  scene.input?.keyboard?.on('keydown-DOWN', onKeyDown)

  renderView()
}

/**
 * 名将传记试炼独立入口（向后兼容：直接打开北斗命盘并切至开阳列传视图）
 */
export function showBiographyTrialDialog(ctx: HeroDialogContext, hero: Hero): void {
  showStarDestinyDetailDialog(ctx, hero, 5)
}
