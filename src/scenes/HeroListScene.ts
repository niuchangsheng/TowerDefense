import Phaser from 'phaser'
import { getSkill } from '@/data/skills'
import { AUGMENT_POOL } from '@/data/augments'
import { SoundFX } from '@/effects/SoundFX'
import { Hero, WuXing, WuXingGeneratedBy, GemAffix, Rarity, Gem } from '@/types'
import { EquipmentInstance, EquipmentManager } from '@/core/equipment/EquipmentManager'
import { GEM_STAT_LABELS } from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { WUXING_PALETTE } from '@/data/mechanics'
import { GemIconRenderer } from '@/rendering/GemIconRenderer'
import { getLevelStatBonus, getMartialRealmName } from '@/data/heroes/levelConfig'
import {
  getStarAttachmentRate,
  getStarDeploymentCostReduction,
  getHeroConfig,
  getHeroUnlockCondition,
  STAR_DESTINY_NODES
} from '@/data/heroes'
import { DamageCalculator } from '@/core/battle/DamageCalculator'
import { SaveManager } from '@/core/save/SaveManager'
import { ProgressionManager } from '@/core/progression/ProgressionManager'
import {
  showProgressionGuideIfUnseen,
  showProgressionGuideQueue
} from '@/ui/ProgressionGuideOverlay'
import {
  InkColor,
  InkText,
  INK_RARITY,
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  createPageBackButton,
  inkToast,
  hasActiveInkModal
} from '@/ui/InkTheme'
import {
  EquipmentRouteParams,
  HeroDialogContext,
  SkillDetailFocus,
  showLevelDetailDialog,
  showStarDestinyDetailDialog,
  showStatBreakdownDialog,
  showSkillDetailDialog,
  showSkillSandboxDialog,
  showEquipmentSelection,
  showHeroGemSocketDialog
} from '@/ui/hero'

type HeroSubTab = 'loadout' | 'skills'

interface RosterCardRef {
  heroId: string
  container: Phaser.GameObjects.Container
  baseY: number
  drawBg: (selected: boolean, hovered: boolean) => void
  nameTxt: Phaser.GameObjects.Text
}

/** 五虎按五行相生闭环排列（水→木→火→土→金→水） */
const WUXING_ROSTER_ORDER: readonly string[] = [
  'hero_zhaoyun',
  'hero_guanyu',
  'hero_huangzhong',
  'hero_zhangfei',
  'hero_machao'
]

const WUXING_COUNTER_SHORT: Record<WuXing, string> = {
  metal: '金 · 破甲',
  water: '水 · 减速',
  wood: '木 · 剧毒',
  fire: '火 · 爆燃',
  earth: '土 · 削韧'
}

const SHORT_GEM_STAT: Record<string, string> = {
  attack: '攻',
  attackSpeed: '速',
  attackRange: '距',
  critRate: '暴率',
  critDamage: '暴伤'
}

/** 五虎一句话核心定位 */
const HERO_ROLE_SLOGAN: Record<string, string> = {
  hero_guanyu: '木毒腐蚀 · 击杀刷冷却',
  hero_zhangfei: '土重破反暴 · 暴击震波',
  hero_zhaoyun: '高攻速水湿 · 强力软控',
  hero_huangzhong: '超远射程 · 火灼暴击爆燃',
  hero_machao: '唯一破甲 · 移动流血真伤'
}

/** 五虎相生上下家搭档与触发反应（供将台一键切换相生搭档） */
const HERO_SYNERGY_PARTNERS: Record<
  string,
  {
    fromHeroId: string
    fromName: string
    fromWx: WuXing
    fromReaction: string
    toHeroId: string
    toName: string
    toWx: WuXing
    toReaction: string
  }
> = {
  hero_zhaoyun: {
    fromHeroId: 'hero_machao',
    fromName: '马超',
    fromWx: 'metal',
    fromReaction: '碎冰',
    toHeroId: 'hero_guanyu',
    toName: '关羽',
    toWx: 'wood',
    toReaction: '滋养'
  },
  hero_guanyu: {
    fromHeroId: 'hero_zhaoyun',
    fromName: '赵云',
    fromWx: 'water',
    fromReaction: '滋养',
    toHeroId: 'hero_huangzhong',
    toName: '黄忠',
    toWx: 'fire',
    toReaction: '燎原'
  },
  hero_huangzhong: {
    fromHeroId: 'hero_guanyu',
    fromName: '关羽',
    fromWx: 'wood',
    fromReaction: '燎原',
    toHeroId: 'hero_zhangfei',
    toName: '张飞',
    toWx: 'earth',
    toReaction: '熔岩'
  },
  hero_zhangfei: {
    fromHeroId: 'hero_huangzhong',
    fromName: '黄忠',
    fromWx: 'fire',
    fromReaction: '熔岩',
    toHeroId: 'hero_machao',
    toName: '马超',
    toWx: 'metal',
    toReaction: '淬刃'
  },
  hero_machao: {
    fromHeroId: 'hero_zhangfei',
    fromName: '张飞',
    fromWx: 'earth',
    fromReaction: '淬刃',
    toHeroId: 'hero_zhaoyun',
    toName: '赵云',
    toWx: 'water',
    toReaction: '碎冰'
  }
}

/** 极简战法双行诗意摘要（主屏去长文噪音，点卡看完整详析） */
const HERO_SKILL_SHORT: Record<
  string,
  {
    activeRaw: string
    activeEvo: string
    activeUlt: string
    passive: string
    trait3: string
  }
> = {
  hero_guanyu: {
    activeRaw: '260% 范围木毒\n遇水湿爆藤蔓定身',
    activeEvo: '280% 半月青龙波\n毒杀返还 1s 冷却',
    activeUlt: '青龙法相真灵斩\n全场万木定身 2.5s',
    passive: '20% 木系横扫\n毒杀减战法 1s',
    trait3: '毒敌亡缩冷却 0.6s\n毒种传染半径 +35%'
  },
  hero_zhangfei: {
    activeRaw: '220% 击退挂土重\n遇火灼爆熔岩焦土',
    activeEvo: '280% 震地双倍土重\n暴击迸发地裂震波',
    activeUlt: '麒麟崩山必暴重击\n压韧刚至 40% 留炼狱',
    passive: '半血/土重增伤 25%\n击退附加 20% 易伤',
    trait3: '射程内土重不衰减\n内震溅射 50% 震波'
  },
  hero_zhaoyun: {
    activeRaw: '穿梭 5 敌 180% 水湿\n遇金裂爆寒芒碎冰',
    activeEvo: '穿梭 5 敌 210% 水湿\n3 击触发龙胆三连刺',
    activeUlt: '玄武冰龙全屏七进\n连爆碎冰冰封 2.0s',
    passive: '常驻攻速 +15%\n第 4 击三连刷水湿',
    trait3: '命中水湿 4 次必暴\n减速翻倍持续 2.0s'
  },
  hero_huangzhong: {
    activeRaw: '240% 范围火雨火灼\n遇木毒爆燎原火海',
    activeEvo: '270% 扩圈残焰火海\n火灼目标暴率 +25%',
    activeUlt: '朱雀九日流星齐射\n连环引爆木火燎原',
    passive: '远距增伤至高 +35%\n攻火灼暴率 +25%',
    trait3: '攻火灼射程 +25%\n无视目标 20% 韧性'
  },
  hero_machao: {
    activeRaw: '280% 贯穿金裂破甲\n遇土重迸淬刃三剑',
    activeEvo: '300% 无视防御破甲\n流血频率翻倍',
    activeUlt: '白虎铁骑混合真伤\n压防韧至 40% 剑雨',
    passive: '常驻攻速 +15%\n击杀叠战意至 +30%',
    trait3: '场上每名金裂敌军\n攻速 +6% (至 +36%)'
  }
}

/**
 * 【聚贤武将】场景（宋明画卷 · 极简水墨名将堂版）
 *
 * 资深 UED 设计准则：
 * 1. 留白优先、名将为主角：左半幅撤除厚重外框，让 210×210 大幅立像 + 竖题书法名号自由呼吸于宋画山水之上；
 * 2. 顶部极轻五虎相生玉简（172×54）：只保留肖像/名号/五行印/星级与红点，以鎏金「→」直显水木火土金相生环；
 * 3. 右侧单一宣纸器物卷轴（644×532），仅用细墨横线分三层，彻底砍掉 75% 冗余文字与框中套框：
 *    - 一层「实战属性」：纯数字开放横排（零小盒）；
 *    - 二层「佩兵 · 灵石」：四枚方印器物格（图为主、点格即操作，右上轻巧 × 卸下，未启槽只显 2★同源/4★相生）；
 *    - 三层「战法三绝」：右上极简 4 阶小步进 + 三枚双行诗意战法印卡（点卡弹出完整机制详析）。
 */
export default class HeroListScene extends Phaser.Scene {
  private static readonly STRIP_Y = 74
  private static readonly STRIP_H = 54
  private static readonly STAGE_TOP_Y = 148
  private static readonly RIGHT_PANEL_X = 572
  private static readonly RIGHT_PANEL_W = 644
  private static readonly RIGHT_PANEL_H = 532

  private heroes!: Map<string, Hero>
  private selectedHeroId: string | null = null
  private initialHeroId: string | null = null
  private sandboxTier: 1 | 2 | 3 | 4 = 1

  private shanshuiBg: ShanshuiShaderHandle | null = null
  private headerContainer: Phaser.GameObjects.Container | null = null
  private rosterStripContainer: Phaser.GameObjects.Container | null = null
  private rosterArrowGfx: Phaser.GameObjects.Graphics | null = null
  private rosterCardRefs: RosterCardRef[] = []
  private detailPanel: Phaser.GameObjects.Container | null = null

  private returnScene: string = 'TitleScene'
  private equipmentManager: EquipmentManager
  private claimedBioTrials: Set<string> = new Set()

  constructor() {
    super({ key: 'HeroListScene' })
    this.equipmentManager = EquipmentManager.getInstance()
  }

  init(data?: { heroId?: string; returnHeroId?: string; subTab?: HeroSubTab; returnScene?: string }): void {
    const saveManager = SaveManager.getInstance()
    const currentSave = saveManager.getCurrentSave()
    this.claimedBioTrials = new Set(currentSave?.claimedBioTrials || [])
    this.heroes = saveManager.loadHeroes()
    this.initialHeroId = data?.heroId || data?.returnHeroId || null
    this.returnScene = data?.returnScene || 'TitleScene'
    this.selectedHeroId = null
    this.rosterCardRefs = []
    this.detailPanel = null
    this.rosterStripContainer = null
    this.rosterArrowGfx = null
    void data?.subTab
  }

  create(): void {
    SoundFX.unlock()

    const exitScene = () => {
      SoundFX.stamp(0.4)
      try {
        this.autoSave()
      } catch (e) {
        console.warn('HeroList autoSave failed:', e)
      }
      this.scene.start(this.returnScene || 'TitleScene')
    }

    const onEscBack = () => {
      if (!hasActiveInkModal()) {
        exitScene()
      }
    }
    this.input?.keyboard?.on('keydown-ESC', onEscBack)

    this.events.once('shutdown', () => {
      this.input?.keyboard?.off('keydown-ESC', onEscBack)
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
    })

    const width = this.cameras.main.width
    const height = this.cameras.main.height

    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2025,
      includeAccents: true
    })
    this.createScrollFrame(width, height)

    GemIconRenderer.init(this)
    this.createHeader(width)

    const stripW = 5 * 172 + 4 * 28 // 972
    this.rosterStripContainer = this.add.container(
      Math.round((width - stripW) / 2),
      HeroListScene.STRIP_Y
    )
    this.rosterStripContainer.setDepth(11)

    this.detailPanel = this.add.container(0, 0)
    this.detailPanel.setDepth(10)

    createPageBackButton(this, exitScene)

    const orderedHeroes = this.getOrderedHeroes()
    const targetHero =
      (this.initialHeroId && this.heroes.get(this.initialHeroId)) ||
      orderedHeroes.find((h) => h.isUnlocked) ||
      orderedHeroes[0]

    this.renderRoster()
    if (targetHero) {
      this.selectHero(targetHero.id)
    }

    // 首次进入聚贤录时检查是否触发【兵法竹简】或【名将列传可领】水墨引导
    const saveMgr = SaveManager.getInstance()
    const guidesToCheck: string[] = []
    const unlockedCount = orderedHeroes.filter((h) => h.isUnlocked).length
    if (saveMgr.getSharedExpPool() > 0 && unlockedCount >= 3) {
      guidesToCheck.push('guide_shared_exp_pool')
    }
    if (
      orderedHeroes.some(
        (h) => h.isUnlocked && ProgressionManager.getHeroClaimableBioTrialCount(h.id, saveMgr) > 0
      )
    ) {
      guidesToCheck.push('guide_bio_trial_ready')
    }
    if (guidesToCheck.length > 0) {
      this.time.delayedCall(220, () => {
        if (this.scene.isActive()) {
          showProgressionGuideQueue(this, guidesToCheck)
        }
      })
    }
  }

  private getOrderedHeroes(): Hero[] {
    const ordered: Hero[] = []
    for (const id of WUXING_ROSTER_ORDER) {
      const h = this.heroes.get(id)
      if (h) ordered.push(h)
    }
    for (const h of this.heroes.values()) {
      if (!ordered.some((o) => o.id === h.id)) {
        ordered.push(h)
      }
    }
    return ordered
  }

  // ==================== 1. 宋画底框与卷首题眉 ====================

  private createScrollFrame(width: number, height: number): void {
    const g = this.add.graphics()
    g.setDepth(2)

    const topBands = [
      { h: 32, a: 0.035 },
      { h: 16, a: 0.025 }
    ]
    topBands.forEach((b) => {
      g.fillStyle(0x463a28, b.a)
      g.fillRect(0, 0, width, b.h)
      g.fillRect(0, height - b.h, width, b.h)
    })

    const marginX = 32
    g.lineStyle(1, InkColor.ink, 0.06)
    g.lineBetween(marginX, 18, marginX, height - 18)
    g.lineBetween(width - marginX, 18, width - marginX, height - 18)
  }

  private createHeader(width: number): void {
    if (this.headerContainer) this.headerContainer.destroy()
    const centerX = Math.round(width / 2)
    this.headerContainer = this.add.container(centerX, 38)
    this.headerContainer.setDepth(10)

    const sealSize = 30
    const titleText = inkText(this, 0, -1, '聚 贤 武 将', {
      size: 26,
      variant: 'calligraphy',
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const totalW = sealSize + 12 + titleText.width
    const startX = Math.round(-totalW / 2)

    const sealG = this.add.graphics()
    sealG.fillStyle(InkColor.cinnabar, 0.95)
    sealG.fillRoundedRect(startX, -15, sealSize, sealSize, 4)
    sealG.lineStyle(1.2, 0xf8f3e6, 0.78)
    sealG.strokeRoundedRect(startX + 3, -12, sealSize - 6, sealSize - 6, 2)

    const sealText = inkText(this, Math.round(startX + sealSize / 2), 0, '将', {
      size: 16,
      variant: 'calligraphy',
      color: '#fdfaf3',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    titleText.setX(Math.round(startX + sealSize + 12))

    const decoG = this.add.graphics()
    decoG.lineStyle(1, InkColor.ink, 0.18)
    decoG.lineBetween(-576, 24, -14, 24)
    decoG.lineBetween(14, 24, 576, 24)
    decoG.fillStyle(0xa0782f, 0.75)
    decoG.fillPoints(
      [
        { x: 0, y: 20 },
        { x: 4.5, y: 24 },
        { x: 0, y: 28 },
        { x: -4.5, y: 24 }
      ],
      true
    )
    this.headerContainer.add([sealG, sealText, titleText, decoG])

    // 左上角：极简兵法竹简徽章（与右上角返回钮对称）
    const sharedPool = SaveManager.getInstance().getSharedExpPool()
    const poolW = 160
    const poolX = Math.round(-width / 2 + 32)
    const poolG = this.add.graphics()
    poolG.fillStyle(sharedPool > 0 ? 0xeaf0e3 : 0xf2ede0, 0.94)
    poolG.fillRoundedRect(poolX, -15, poolW, 30, 5)
    poolG.lineStyle(1.1, sharedPool > 0 ? 0x2c5929 : InkColor.inkFaint, 0.6)
    poolG.strokeRoundedRect(poolX, -15, poolW, 30, 5)
    const poolTxt = inkText(this, poolX + Math.round(poolW / 2), 0, `兵法竹简 · ${sharedPool}`, {
      size: 12,
      color: sharedPool > 0 ? '#2c5929' : '#484236',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.headerContainer.add([poolG, poolTxt])
  }

  private getDialogContext(): HeroDialogContext {
    return {
      scene: this,
      equipmentManager: this.equipmentManager,
      claimedBioTrials: this.claimedBioTrials,
      getHero: (heroId: string) => this.heroes.get(heroId),
      getEffectiveStats: (hero: Hero) => this.getEffectiveStatsWithEquipment(hero),
      getSoulStones: (heroId: string) => this.getSoulStones(heroId),
      addSoulStones: (heroId: string, amount: number) => this.addSoulStones(heroId, amount),
      upgradeHeroStar: (heroId: string, cost: number) => this.upgradeHeroStar(heroId, cost),
      formatGemAffixText: (affix: GemAffix) => this.formatGemAffixText(affix),
      getSandboxTier: () => this.sandboxTier,
      setSandboxTier: (tier: 1 | 2 | 3 | 4) => {
        this.sandboxTier = tier
      },
      onHeroUpdated: (heroId: string) => {
        this.createHeader(this.cameras.main.width)
        this.renderRoster()
        this.updateCardSelection()
        this.updateDetailPanel(heroId)
      },
      autoSave: () => this.autoSave(),
      showMessage: (msg: string) => this.showMessage(msg),
      navigateToEquipment: (params: EquipmentRouteParams) => this.navigateToEquipment(params)
    }
  }

  public navigateToEquipment(params: EquipmentRouteParams): void {
    SoundFX.stamp(0.25)
    this.autoSave()
    this.scene.start('EquipmentScene', params)
  }

  private createStyledPillButton(
    cx: number,
    cy: number,
    w: number,
    h: number,
    label: string,
    opts: {
      active?: boolean
      accent: number
      textHex: string
      fontSize?: number
      onClick: () => void
    }
  ): Phaser.GameObjects.Container {
    const container = this.add.container(Math.round(cx), Math.round(cy))
    const bg = this.add.graphics()

    const draw = (hovered: boolean) => {
      bg.clear()
      if (opts.active) {
        bg.fillStyle(hovered ? 0xb53a32 : opts.accent, 0.96)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, 0xf8f3e6, 0.52)
        bg.strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 3.5)
      } else {
        bg.fillStyle(hovered ? 0xfffdf8 : 0xf8f4ea, 0.95)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, hovered ? opts.accent : InkColor.inkFaint, hovered ? 0.92 : 0.45)
        bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)
      }
    }
    draw(false)

    const txt = inkText(this, 0, 0, label, {
      size: opts.fontSize ?? 13,
      color: opts.active ? '#fbf7ee' : opts.textHex,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const hit = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => draw(true))
    hit.on('pointerout', () => draw(false))
    hit.on('pointerdown', opts.onClick)

    container.add([bg, txt, hit])
    return container
  }

  private createTextLink(
    x: number,
    y: number,
    label: string,
    color: string,
    onClick: () => void
  ): Phaser.GameObjects.Container {
    const c = this.add.container(Math.round(x), Math.round(y))
    const txt = inkText(this, 0, 0, label, {
      size: 12,
      color,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    const hitW = Math.round(txt.width + 14)
    const hit = this.add
      .zone(-Math.round(hitW / 2) + 4, 0, hitW, 24)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => txt.setColor(InkText.cinnabar))
    hit.on('pointerout', () => txt.setColor(color))
    hit.on('pointerdown', () => {
      SoundFX.bowSnap(0.18)
      onClick()
    })
    c.add([txt, hit])
    return c
  }

  // ==================== 2. 顶部极轻五虎相生横卷（172×54） ====================

  private renderRoster(): void {
    if (!this.rosterStripContainer) return
    this.rosterStripContainer.removeAll(true)
    this.rosterCardRefs = []

    const heroList = this.getOrderedHeroes()
    const cardW = 172
    const cardH = HeroListScene.STRIP_H // 54
    const gap = 28

    this.rosterArrowGfx = this.add.graphics()
    this.rosterStripContainer.add(this.rosterArrowGfx)

    heroList.forEach((hero, idx) => {
      const cx = idx * (cardW + gap)
      const { container, ref } = this.createRosterPlaque(hero, cx, 0, cardW, cardH)
      this.rosterStripContainer!.add(container)
      this.rosterCardRefs.push(ref)
    })

    this.drawGenerationConnectors(heroList, cardW, cardH, gap)
  }

  private drawGenerationConnectors(
    heroList: Hero[],
    cardW: number,
    cardH: number,
    gap: number
  ): void {
    if (!this.rosterArrowGfx) return
    const g = this.rosterArrowGfx
    g.clear()

    const midY = Math.round(cardH / 2)
    for (let i = 0; i < heroList.length - 1; i++) {
      const leftHero = heroList[i]
      const rightHero = heroList[i + 1]
      const isLit =
        leftHero.id === this.selectedHeroId || rightHero.id === this.selectedHeroId
      const x1 = i * (cardW + gap) + cardW + 4
      const x2 = (i + 1) * (cardW + gap) - 5
      const col = isLit ? InkColor.cinnabar : 0x9c7b38
      const alpha = isLit ? 0.92 : 0.45

      g.lineStyle(isLit ? 1.8 : 1.2, col, alpha)
      g.lineBetween(x1, midY, x2 - 4, midY)
      g.fillStyle(col, alpha)
      g.fillTriangle(x2, midY, x2 - 6, midY - 3.5, x2 - 6, midY + 3.5)
    }
  }

  private createRosterPlaque(
    hero: Hero,
    x: number,
    y: number,
    w: number,
    h: number
  ): { container: Phaser.GameObjects.Container; ref: RosterCardRef } {
    const card = this.add.container(Math.round(x), Math.round(y))
    const pal = WUXING_PALETTE[hero.wuXing]
    const isSelected = hero.id === this.selectedHeroId

    const bg = this.add.graphics()
    const drawBg = (selected: boolean, hovered: boolean) => {
      bg.clear()
      if (selected) {
        bg.fillStyle(InkColor.inkStrong, 0.1)
        bg.fillRoundedRect(2, 3, w, h, 6)
      }
      const fill = !hero.isUnlocked
        ? selected
          ? 0xf3eee2
          : 0xebe4d6
        : selected
          ? 0xfffdf8
          : hovered
            ? 0xfcf9f2
            : 0xf6f1e6
      bg.fillStyle(fill, 0.96)
      bg.fillRoundedRect(0, 0, w, h, 6)
      bg.lineStyle(
        selected ? 1.8 : hovered ? 1.3 : 1,
        selected ? InkColor.cinnabar : hovered ? pal.border : InkColor.inkFaint,
        selected ? 0.96 : hovered ? 0.8 : 0.34
      )
      bg.strokeRoundedRect(0, 0, w, h, 6)
      bg.fillStyle(selected ? InkColor.cinnabar : hero.isUnlocked ? pal.color : 0x7c7466, 0.92)
      bg.fillRoundedRect(0, 0, 3.5, h, { tl: 6, bl: 6, tr: 0, br: 0 })
    }
    drawBg(isSelected, false)
    card.add(bg)

    // 精巧肖像 (38×38)
    const frameX = 10
    const frameY = 8
    const frameS = 38
    const frameG = this.add.graphics()
    frameG.fillStyle(0x26211b, 0.9)
    frameG.fillRoundedRect(frameX, frameY, frameS, frameS, 4)
    frameG.lineStyle(1, hero.isUnlocked ? pal.border : 0x7c7466, 0.78)
    frameG.strokeRoundedRect(frameX, frameY, frameS, frameS, 4)
    card.add(frameG)

    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      const img = this.add
        .image(frameX + frameS / 2, frameY + frameS / 2, imageKey)
        .setDisplaySize(34, 34)
      if (!hero.isUnlocked) img.setAlpha(0.5)
      card.add(img)
    }

    const tx = 56
    const nameTxt = inkText(this, tx, 18, hero.name, {
      size: 16,
      variant: 'calligraphy',
      color: isSelected ? InkText.cinnabar : '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    card.add(nameTxt)

    // 五行单字小印
    const wxX = Math.round(tx + nameTxt.width + 6)
    const wxG = this.add.graphics()
    wxG.fillStyle(pal.fill, 0.96)
    wxG.fillRoundedRect(wxX, 9, 18, 18, 3)
    wxG.lineStyle(0.9, pal.border, 0.7)
    wxG.strokeRoundedRect(wxX, 9, 18, 18, 3)
    card.add([
      wxG,
      inkText(this, wxX + 9, 18, pal.char, {
        size: 12,
        variant: 'calligraphy',
        color: pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    ])

    // 次行极简：仅星级 + 等级（未解封显示破卷提示）
    if (!hero.isUnlocked) {
      const cond = getHeroUnlockCondition(hero.id)
      card.add(
        inkText(this, tx, 38, cond ? `封 · 破${cond.scrollTitle.slice(0, 2)}` : '封 · 未启', {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
    } else {
      card.add(
        inkText(this, tx, 38, `${'★'.repeat(hero.star)}${'☆'.repeat(5 - hero.star)}`, {
          size: 12,
          color: '#8a6114',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      card.add(
        inkText(this, w - 10, 38, `Lv.${hero.level}`, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    }

    // 极简朱砂红点提示（可升星 / 传记可领魂）
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.isUnlocked && hero.star < 5 && soulStones >= required
    const claimableBio = hero.isUnlocked
      ? ProgressionManager.getHeroClaimableBioTrialCount(hero.id)
      : 0
    if (canUpgrade || claimableBio > 0) {
      const dot = this.add.graphics()
      dot.fillStyle(InkColor.cinnabar, 0.96)
      dot.fillCircle(w - 10, 11, 4.5)
      dot.lineStyle(1, 0xfbf7ee, 0.9)
      dot.strokeCircle(w - 10, 11, 4.5)
      card.add(dot)
    }

    const hit = this.add
      .zone(Math.round(w / 2), Math.round(h / 2), w, h)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      if (hero.id !== this.selectedHeroId) drawBg(false, true)
    })
    hit.on('pointerout', () => {
      if (hero.id !== this.selectedHeroId) drawBg(false, false)
    })
    hit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.selectHero(hero.id)
    })
    card.add(hit)

    return {
      container: card,
      ref: { heroId: hero.id, container: card, baseY: Math.round(y), drawBg, nameTxt }
    }
  }

  private selectHero(heroId: string): void {
    this.selectedHeroId = heroId
    this.updateCardSelection()
    this.updateDetailPanel(heroId)
  }

  private updateCardSelection(): void {
    for (const ref of this.rosterCardRefs) {
      const selected = ref.heroId === this.selectedHeroId
      ref.drawBg(selected, false)
      ref.nameTxt.setColor(selected ? InkText.cinnabar : '#1f1b16')
      ref.container.setY(selected ? ref.baseY - 3 : ref.baseY)
    }
    this.drawGenerationConnectors(this.getOrderedHeroes(), 172, HeroListScene.STRIP_H, 28)
  }

  // ==================== 3. 宋画非对称布局：左通透名将画卷 + 右极简器物卷轴 ====================

  private updateDetailPanel(heroId: string): void {
    const hero = this.heroes.get(heroId)
    if (!hero || !this.detailPanel) return
    const panel = this.detailPanel
    panel.removeAll(true)

    // 左半幅：通透无框名将主画幅（直接呼吸于宋明山水之上，留白感极佳）
    this.renderOpenHeroStage(panel, hero)

    // 右半幅：单一温润宣纸卷轴（三层极简墨线分区，零框套框）
    this.renderMinimalistWorkshopScroll(panel, hero)
  }

  /**
   * 3A. 左半幅：通透无框名将展台（竖题书法名号 + 210×210 大立像 + 相生双印 + 养成双枢 + 演武沙盒）
   */
  private renderOpenHeroStage(panel: Phaser.GameObjects.Container, hero: Hero): void {
    const cfg = getHeroConfig(hero.id)
    const pal = WUXING_PALETTE[hero.wuXing]
    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const artifactInst = heroEquip.artifact
    const evo = artifactInst
      ? this.equipmentManager.getArtifactEvolutionStage(artifactInst.instanceId, hero.star)
      : null
    const isExclusiveEquipped = Boolean(
      artifactInst &&
        this.equipmentManager.isExclusiveForHero(artifactInst.instanceId, hero.id, hero.name)
    )
    const hasSameRes = Boolean(isExclusiveEquipped && hero.star >= 2 && evo?.sameGem)
    const hasGenRes = Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.generatingGem)
    const ultUnlocked = Boolean(isExclusiveEquipped && hero.star >= 5 && evo?.hasDualLv5Ultimate)
    const currentStage: 1 | 2 | 3 | 4 = ultUnlocked
      ? 4
      : hasSameRes || hasGenRes
        ? 3
        : isExclusiveEquipped
          ? 2
          : 1

    const baseCost = cfg?.deploymentCost ?? hero.deploymentCost ?? 12
    const actualCost = baseCost - getStarDeploymentCostReduction(hero.star)
    const attachPct = Math.round(getStarAttachmentRate(hero.star) * 100)
    const realmName = getMartialRealmName(hero.level)
    const lvBonusPct = Math.round(getLevelStatBonus(hero.level) * 100)

    // 1. 左侧古画竖排书法题款（[五行印] + 竖写大名号 + 朱砂名号印）
    const titleX = 128
    const sealG = this.add.graphics()
    sealG.fillStyle(pal.color, 0.94)
    sealG.fillRoundedRect(titleX - 13, 170, 26, 26, 4)
    sealG.lineStyle(1, 0xf8f3e6, 0.72)
    sealG.strokeRoundedRect(titleX - 10.5, 172.5, 21, 21, 2)
    panel.add(sealG)
    panel.add(
      inkText(this, titleX, 183, pal.char, {
        size: 14,
        variant: 'calligraphy',
        color: '#fdfaf3',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const verticalName = Array.from(hero.name).join('\n')
    panel.add(
      inkText(this, titleX, 254, verticalName, {
        size: 38,
        variant: 'calligraphy',
        color: '#1f1b16',
        bold: true,
        lineSpacing: 8,
        originX: 0.5,
        originY: 0.5
      })
    )

    // 称号小朱印（如 武圣 / 常山赵子龙）
    const shortTitle = cfg?.title || '五虎上将'
    const tSealTxt = inkText(this, titleX, 330, shortTitle, {
      size: 12,
      variant: 'calligraphy',
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const tSealW = Math.round(tSealTxt.width + 12)
    const tSealG = this.add.graphics()
    tSealG.fillStyle(0xf9f3e7, 0.92)
    tSealG.fillRoundedRect(Math.round(titleX - tSealW / 2), 320, tSealW, 20, 3)
    tSealG.lineStyle(1.1, InkColor.cinnabar, 0.78)
    tSealG.strokeRoundedRect(Math.round(titleX - tSealW / 2), 320, tSealW, 20, 3)
    panel.add([tSealG, tSealTxt])

    // 2. 大画幅水墨立像（208×208）+ 淡墨八卦光轮（无重框挤压）
    const pedCx = 342
    const pedCy = 264
    const pedR = 122
    const pedG = this.add.graphics()
    pedG.fillStyle(pal.fill, 0.28)
    pedG.fillCircle(pedCx, pedCy, pedR)
    pedG.lineStyle(1.2, pal.border, 0.45)
    pedG.strokeCircle(pedCx, pedCy, pedR)
    pedG.lineStyle(0.9, 0xa0782f, 0.34)
    pedG.strokeCircle(pedCx, pedCy, pedR - 8)
    for (let i = 0; i < 8; i++) {
      const rad = Phaser.Math.DegToRad(i * 45)
      pedG.lineBetween(
        pedCx + Math.cos(rad) * (pedR - 8),
        pedCy + Math.sin(rad) * (pedR - 8),
        pedCx + Math.cos(rad) * (pedR + 4),
        pedCy + Math.sin(rad) * (pedR + 4)
      )
    }
    panel.add(pedG)

    const portraitSize = 208
    const halfP = Math.round(portraitSize / 2)
    const frameG = this.add.graphics()
    frameG.fillStyle(InkColor.inkStrong, 0.14)
    frameG.fillRoundedRect(pedCx - halfP + 4, pedCy - halfP + 6, portraitSize, portraitSize, 8)
    frameG.fillStyle(0x1f1b16, 0.94)
    frameG.fillRoundedRect(pedCx - halfP - 2, pedCy - halfP - 2, portraitSize + 4, portraitSize + 4, 8)
    panel.add(frameG)

    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      const pImg = this.add
        .image(pedCx, pedCy, imageKey)
        .setDisplaySize(portraitSize, portraitSize)
      if (!hero.isUnlocked) pImg.setAlpha(0.52)
      panel.add(pImg)
    }

    const borderG = this.add.graphics()
    borderG.lineStyle(2, pal.border, 0.9)
    borderG.strokeRoundedRect(
      pedCx - halfP - 2,
      pedCy - halfP - 2,
      portraitSize + 4,
      portraitSize + 4,
      8
    )
    drawCornerBrackets(
      borderG,
      pedCx - halfP - 6,
      pedCy - halfP - 6,
      portraitSize + 12,
      portraitSize + 12,
      12,
      0xa0782f,
      0.85
    )
    panel.add(borderG)

    // 若未解锁，在立像底角钤一枚精雅破关解封签
    if (!hero.isUnlocked) {
      const cond = getHeroUnlockCondition(hero.id)
      const lockBadgeW = 164
      const lockG = this.add.graphics()
      lockG.fillStyle(0x2a231c, 0.88)
      lockG.fillRoundedRect(Math.round(pedCx - lockBadgeW / 2), pedCy + halfP - 28, lockBadgeW, 24, 4)
      lockG.lineStyle(1, 0xd4af37, 0.72)
      lockG.strokeRoundedRect(Math.round(pedCx - lockBadgeW / 2), pedCy + halfP - 28, lockBadgeW, 24, 4)
      panel.add([
        lockG,
        inkText(
          this,
          pedCx,
          pedCy + halfP - 16,
          cond ? `破${cond.scrollTitle.slice(0, 2)}败${cond.bossName}解封` : '破关解封此将',
          { size: 12, color: '#f8f0dc', bold: true, originX: 0.5, originY: 0.5 }
        )
      ])
    }

    // 3. 立像下方：核心定位 + 相生搭档双印（居中对齐左半幅 stageCx = 304）
    const stageCx = 304
    panel.add(
      inkText(
        this,
        stageCx,
        400,
        `${HERO_ROLE_SLOGAN[hero.id] || WUXING_COUNTER_SHORT[hero.wuXing]}   ·   军费 ${actualCost}`,
        {
          size: 13,
          color: '#2b251d',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }
      )
    )

    const syn = HERO_SYNERGY_PARTNERS[hero.id]
    if (syn) {
      const synY = 422
      const synH = 28
      const synW = 152
      const synGap = 12
      const synStartX = Math.round(stageCx - (synW * 2 + synGap) / 2)

      const drawPartner = (px: number, targetId: string, wx: WuXing, label: string) => {
        const tPal = WUXING_PALETTE[wx]
        const pC = this.add.container(px, synY)
        const pG = this.add.graphics()
        const draw = (hovered: boolean) => {
          pG.clear()
          pG.fillStyle(hovered ? 0xfffdf8 : 0xf7f2e7, 0.94)
          pG.fillRoundedRect(0, 0, synW, synH, 14)
          pG.lineStyle(1, hovered ? tPal.border : InkColor.inkFaint, hovered ? 0.9 : 0.36)
          pG.strokeRoundedRect(0, 0, synW, synH, 14)
        }
        draw(false)
        pC.add([
          pG,
          inkText(this, Math.round(synW / 2), Math.round(synH / 2), label, {
            size: 12,
            color: tPal.hex,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        ])
        const pHit = this.add
          .zone(Math.round(synW / 2), Math.round(synH / 2), synW, synH)
          .setInteractive({ useHandCursor: true })
        pHit.on('pointerover', () => draw(true))
        pHit.on('pointerout', () => draw(false))
        pHit.on('pointerdown', () => {
          SoundFX.bowSnap(0.2)
          this.selectHero(targetId)
        })
        pC.add(pHit)
        panel.add(pC)
      }

      drawPartner(
        synStartX,
        syn.fromHeroId,
        syn.fromWx,
        `${WUXING_PALETTE[syn.fromWx].char}·${syn.fromName} ▸ ${syn.fromReaction}`
      )
      drawPartner(
        synStartX + synW + synGap,
        syn.toHeroId,
        syn.toWx,
        `${syn.toReaction} ▸ ${WUXING_PALETTE[syn.toWx].char}·${syn.toName}`
      )
    }

    // 4. 养成双枢卡（将星命盘 ｜ 武道十境，紧凑高雅 200×84）
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.isUnlocked && hero.star < 5 && soulStones >= required

    const dualW = 200
    const dualH = 84
    const dualGap = 14
    const dualLeft = Math.round(stageCx - (dualW * 2 + dualGap) / 2) // 97
    const dualY = 472

    // 左卡：将星命盘
    const starCard = this.add.container(dualLeft, dualY)
    const starG = this.add.graphics()
    const drawStar = (hovered: boolean) => {
      starG.clear()
      starG.fillStyle(hovered ? 0xfffdf8 : canUpgrade ? 0xfbf2e8 : 0xf9f5eb, 0.96)
      starG.fillRoundedRect(0, 0, dualW, dualH, 6)
      starG.lineStyle(
        hovered || canUpgrade ? 1.5 : 1.1,
        canUpgrade || hovered ? InkColor.cinnabar : 0x9c7b38,
        canUpgrade || hovered ? 0.92 : 0.48
      )
      starG.strokeRoundedRect(0, 0, dualW, dualH, 6)
    }
    drawStar(false)
    starCard.add([
      starG,
      inkText(this, 14, 20, '将星命盘', { size: 12, color: '#78520e', bold: true, originX: 0, originY: 0.5 }),
      inkText(
        this,
        dualW - 14,
        20,
        canUpgrade ? '可升星 ▸' : hero.star < 5 ? `魂 ${soulStones}/${required} ▸` : '圆满 ▸',
        { size: 12, color: canUpgrade ? InkText.cinnabar : '#484236', bold: true, originX: 1, originY: 0.5 }
      ),
      inkText(this, 14, 54, `${hero.star}★`, {
        size: 24,
        variant: 'body',
        color: canUpgrade ? InkText.cinnabar : '#8a6114',
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      inkText(this, dualW - 14, 56, `附着 ${attachPct}%`, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    ])
    const starHit = this.add
      .zone(Math.round(dualW / 2), Math.round(dualH / 2), dualW, dualH)
      .setInteractive({ useHandCursor: true })
    starHit.on('pointerover', () => drawStar(true))
    starHit.on('pointerout', () => drawStar(false))
    starHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.22)
      if (!hero.isUnlocked) {
        const cond = getHeroUnlockCondition(hero.id)
        this.showMessage(cond ? `【${hero.name}】${cond.unlockDesc}` : `【${hero.name}】尚未拜入帐下`)
        return
      }
      this.showStarDestinyDetailDialog(hero)
    })
    starCard.add(starHit)
    panel.add(starCard)

    // 右卡：武道十境
    const realmCard = this.add.container(dualLeft + dualW + dualGap, dualY)
    const realmG = this.add.graphics()
    const drawRealm = (hovered: boolean) => {
      realmG.clear()
      realmG.fillStyle(hovered ? 0xfffdf8 : 0xf9f5eb, 0.96)
      realmG.fillRoundedRect(0, 0, dualW, dualH, 6)
      realmG.lineStyle(1.1, hovered ? 0x295b7a : InkColor.inkFaint, hovered ? 0.9 : 0.42)
      realmG.strokeRoundedRect(0, 0, dualW, dualH, 6)
    }
    drawRealm(false)
    realmCard.add([
      realmG,
      inkText(this, 14, 20, '武道十境', { size: 12, color: '#1d4663', bold: true, originX: 0, originY: 0.5 }),
      inkText(this, dualW - 14, 20, '经脉冲穴 ▸', { size: 12, color: '#1d4663', bold: true, originX: 1, originY: 0.5 }),
      inkText(this, 14, 54, `Lv.${hero.level}`, {
        size: 22,
        variant: 'body',
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      inkText(this, dualW - 14, 56, `${realmName} · +${lvBonusPct}%`, {
        size: 12,
        color: '#2c5929',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    ])
    const realmHit = this.add
      .zone(Math.round(dualW / 2), Math.round(dualH / 2), dualW, dualH)
      .setInteractive({ useHandCursor: true })
    realmHit.on('pointerover', () => drawRealm(true))
    realmHit.on('pointerout', () => drawRealm(false))
    realmHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.22)
      if (!hero.isUnlocked) {
        const cond = getHeroUnlockCondition(hero.id)
        this.showMessage(cond ? `【${hero.name}】${cond.unlockDesc}` : `【${hero.name}】尚未拜入帐下`)
        return
      }
      this.showLevelDetailDialog(hero)
    })
    realmCard.add(realmHit)
    panel.add(realmCard)

    // 5. 底部并排双钮（演武沙盒 ｜ 本命锦囊 / 去征战）
    const actBtnY = 600
    panel.add(
      this.createStyledPillButton(
        dualLeft + Math.round(dualW / 2),
        actBtnY,
        dualW,
        38,
        '◆ 演武沙盒',
        {
          active: true,
          accent: InkColor.cinnabar,
          textHex: '#fbf7ee',
          fontSize: 14,
          onClick: () => {
            SoundFX.stamp(0.28)
            this.sandboxTier = currentStage
            this.showSkillSandboxDialog(hero)
          }
        }
      )
    )

    const heroAug = AUGMENT_POOL.find((a) => a.heroRequirement === hero.id)
    const rightBtnLabel = !hero.isUnlocked
      ? '前往出师征战 ▸'
      : heroAug
        ? `本命策《${heroAug.name}》▸`
        : '神兵灵石坊 ▸'
    panel.add(
      this.createStyledPillButton(
        dualLeft + dualW + dualGap + Math.round(dualW / 2),
        actBtnY,
        dualW,
        38,
        rightBtnLabel,
        {
          active: false,
          accent: 0x8f6b18,
          textHex: '#78520e',
          fontSize: 13,
          onClick: () => {
            SoundFX.stamp(0.25)
            this.autoSave()
            if (!hero.isUnlocked) {
              this.scene.start('LevelSelectScene')
            } else if (heroAug) {
              this.scene.start('AugmentCompendiumScene', {
                augmentId: heroAug.id,
                returnScene: 'HeroListScene',
                returnHeroId: hero.id
              })
            } else {
              this.navigateToEquipment({
                returnScene: 'HeroListScene',
                returnHeroId: hero.id,
                tab: 'artifact',
                targetHeroId: hero.id
              })
            }
          }
        }
      )
    )
  }

  /**
   * 3B. 右半幅：极简宋明宣纸器物卷轴（单外框 + 双墨线分三层，零长文噪音、零框套框）
   */
  private renderMinimalistWorkshopScroll(panel: Phaser.GameObjects.Container, hero: Hero): void {
    const px = HeroListScene.RIGHT_PANEL_X // 572
    const py = HeroListScene.STAGE_TOP_Y // 148
    const pw = HeroListScene.RIGHT_PANEL_W // 644
    const ph = HeroListScene.RIGHT_PANEL_H // 532
    const padX = 20
    const innerW = pw - padX * 2 // 604
    const pal = WUXING_PALETTE[hero.wuXing]

    const scroll = this.add.container(px, py)
    panel.add(scroll)

    // 单一温润宣纸底卷 + 顶部五行色眉线 + 两条极细水平墨线分隔三层
    const bg = this.add.graphics()
    bg.fillStyle(0xf8f4ea, 0.94)
    bg.fillRoundedRect(0, 0, pw, ph, 8)
    bg.lineStyle(1.2, pal.border, 0.5)
    bg.strokeRoundedRect(0, 0, pw, ph, 8)
    bg.fillStyle(pal.color, 0.9)
    bg.fillRoundedRect(0, 0, pw, 3.5, { tl: 8, tr: 8, bl: 0, br: 0 })
    drawCornerBrackets(bg, 6, 8, pw - 12, ph - 14, 10, 0x8f7a5a, 0.36)

    // 两条柔和宣纸墨线分隔三层
    bg.lineStyle(1, InkColor.inkFaint, 0.18)
    bg.lineBetween(padX, 114, pw - padX, 114)
    bg.lineBetween(padX, 294, pw - padX, 294)
    scroll.add(bg)

    // ===== Band 1：实战属性（无框开放五列数字排版） =====
    scroll.add(
      inkText(this, padX, 26, '实战属性', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    scroll.add(
      this.createTextLink(pw - padX, 26, '属性构成 ▸', '#78520e', () => {
        this.showStatBreakdownDialog(hero)
      })
    )

    const stats = this.getEffectiveStatsWithEquipment(hero)
    const atkGain =
      hero.baseStats.attack > 0
        ? Math.round(((stats.attack - hero.baseStats.attack) / hero.baseStats.attack) * 100)
        : 0
    const spdGain =
      hero.baseStats.attackSpeed > 0
        ? Math.round(
            ((stats.attackSpeed - hero.baseStats.attackSpeed) / hero.baseStats.attackSpeed) * 100
          )
        : 0
    const rngGain =
      hero.baseStats.attackRange > 0
        ? Math.round(
            ((stats.attackRange - hero.baseStats.attackRange) / hero.baseStats.attackRange) * 100
          )
        : 0
    const critGain = Math.round(stats.critRate * 100) - Math.round((hero.baseStats.critRate ?? 0.1) * 100)
    const cdmgGain =
      Math.round(stats.critDamage * 100) - Math.round((hero.baseStats.critDamage ?? 0.5) * 100)

    const statItems = [
      { label: '攻击', val: `${stats.attack}`, gain: atkGain > 0 ? `+${atkGain}%` : '', color: '#1f1b16' },
      { label: '攻速', val: `${stats.attackSpeed.toFixed(2)}/s`, gain: spdGain > 0 ? `+${spdGain}%` : '', color: '#1f1b16' },
      { label: '射程', val: `${stats.attackRange}`, gain: rngGain > 0 ? `+${rngGain}%` : '', color: '#1f1b16' },
      { label: '暴率', val: `${Math.round(stats.critRate * 100)}%`, gain: critGain > 0 ? `+${critGain}%` : '', color: InkText.cinnabar },
      { label: '暴伤', val: `+${Math.round(stats.critDamage * 100)}%`, gain: cdmgGain > 0 ? `+${cdmgGain}%` : '', color: '#78520e' }
    ]

    const colW = Math.floor(innerW / 5) // 120px
    const statG = this.add.graphics()
    statItems.forEach((sc, idx) => {
      const sx = padX + idx * colW
      if (idx > 0) {
        statG.lineStyle(1, InkColor.inkFaint, 0.14)
        statG.lineBetween(sx, 54, sx, 98)
      }
      const cxS = Math.round(sx + colW / 2)
      scroll.add(
        inkText(this, cxS, 58, sc.gain ? `${sc.label} ${sc.gain}` : sc.label, {
          size: 12,
          color: sc.gain ? '#2c5929' : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      scroll.add(
        inkText(this, cxS, 86, sc.val, {
          size: 20,
          variant: 'body',
          color: sc.color,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    })
    scroll.add(statG)

    // ===== Band 2：佩兵 · 灵石（四枚方印器物格，图为主、点格即操作、字数极简） =====
    scroll.add(
      inkText(this, padX, 138, '佩兵 · 灵石', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    scroll.add(
      this.createTextLink(pw - padX, 138, '神兵工坊 ▸', '#78520e', () => {
        this.navigateToEquipment({
          returnScene: 'HeroListScene',
          returnHeroId: hero.id,
          tab: 'artifact',
          targetHeroId: hero.id
        })
      })
    )

    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const artifact = heroEquip.artifact
    const evo = artifact
      ? this.equipmentManager.getArtifactEvolutionStage(artifact.instanceId, hero.star)
      : null
    const artDetail = artifact
      ? (this.equipmentManager.getEquipmentDetail(artifact.instanceId) as any)
      : (artifacts.find(
          (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
        ) as any)
    const reqWuXing = (artDetail?.gemSocket?.requiredWuXing || hero.wuXing) as WuXing
    const genWuXing = WuXingGeneratedBy[reqWuXing]

    const relicGap = 12
    const relicW = Math.floor((innerW - relicGap * 3) / 4) // 142
    const relicH = 114
    const relicY = 160

    this.renderMinimalEquipSlot(scroll, hero, heroEquip.weapon, 'weapon', padX, relicY, relicW, relicH)
    this.renderMinimalEquipSlot(
      scroll,
      hero,
      heroEquip.artifact,
      'artifact',
      padX + (relicW + relicGap) * 1,
      relicY,
      relicW,
      relicH
    )
    this.renderMinimalGemSlot(
      scroll,
      hero,
      artifact,
      'same',
      2,
      reqWuXing,
      evo?.sameGem || null,
      padX + (relicW + relicGap) * 2,
      relicY,
      relicW,
      relicH
    )
    this.renderMinimalGemSlot(
      scroll,
      hero,
      artifact,
      'generating',
      4,
      genWuXing,
      evo?.generatingGem || null,
      padX + (relicW + relicGap) * 3,
      relicY,
      relicW,
      relicH
    )

    // ===== Band 3：战法三绝（极简 4 阶步进文字链 + 三枚双行诗意印卡，点卡看全机制） =====
    const activeSkill = getSkill(hero.activeSkillId) as any
    const passiveSkill = getSkill(hero.passiveSkillId) as any
    const cfg = getHeroConfig(hero.id)
    const isExclusiveEquipped = Boolean(
      artifact && this.equipmentManager.isExclusiveForHero(artifact.instanceId, hero.id, hero.name)
    )
    const hasSameRes = Boolean(isExclusiveEquipped && hero.star >= 2 && evo?.sameGem)
    const hasGenRes = Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.generatingGem)
    const hasGemResonance = hasSameRes || hasGenRes
    const hasStar3Trait = hero.star >= 3
    const ultUnlocked = Boolean(isExclusiveEquipped && hero.star >= 5 && evo?.hasDualLv5Ultimate)
    const currentStage: 1 | 2 | 3 | 4 = ultUnlocked
      ? 4
      : hasGemResonance
        ? 3
        : isExclusiveEquipped
          ? 2
          : 1

    scroll.add(
      inkText(this, padX, 318, '战法三绝', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 极简 4 阶觉醒单行步进（右对齐，无大盒子，点击任一阶直开详析）
    const tiers: Array<{ tier: 1 | 2 | 3 | 4; label: string; unlocked: boolean; focus: SkillDetailFocus }> = [
      { tier: 1, label: '①战法', unlocked: true, focus: 'active' },
      { tier: 2, label: '②神兵', unlocked: isExclusiveEquipped, focus: 'active' },
      { tier: 3, label: '③共鸣', unlocked: hasGemResonance, focus: hasGenRes ? 'genResonance' : 'sameResonance' },
      { tier: 4, label: '④法相', unlocked: ultUnlocked, focus: 'ultimate' }
    ]
    let tierCursorR = pw - padX
    for (let i = tiers.length - 1; i >= 0; i--) {
      const t = tiers[i]
      const isCur = t.tier === currentStage
      const tTxt = inkText(this, 0, 318, t.label, {
        size: 12,
        color: isCur ? InkText.cinnabar : t.unlocked ? '#1f1b16' : '#7c7466',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      tTxt.setX(tierCursorR)
      const tw = Math.round(tTxt.width)
      if (isCur) {
        const uG = this.add.graphics()
        uG.lineStyle(2, InkColor.cinnabar, 0.92)
        uG.lineBetween(tierCursorR - tw, 329, tierCursorR, 329)
        scroll.add(uG)
      }
      const tHit = this.add
        .zone(Math.round(tierCursorR - tw / 2), 318, tw + 6, 22)
        .setInteractive({ useHandCursor: true })
      tHit.on('pointerdown', () => {
        SoundFX.stamp(0.2)
        this.showSkillDetailDialog(hero, t.focus)
      })
      scroll.add([tTxt, tHit])
      tierCursorR -= tw + 14
      if (i > 0) {
        scroll.add(
          inkText(this, tierCursorR + 7, 318, '›', {
            size: 12,
            color: '#7c7466',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }
    }

    // 三枚高雅战法印卡（3 × 192×164，双行诗意精要，点击查看完整详析）
    const skillGap = 14
    const skillW = Math.floor((innerW - skillGap * 2) / 3) // 192
    const skillH = 164
    const skillY = 344

    const rawCd = Number(activeSkill?.cooldown || 8)
    const cdSec = rawCd >= 100 ? Number((rawCd / 1000).toFixed(1)) : rawCd
    const shortSet = HERO_SKILL_SHORT[hero.id]
    const activeSummary = shortSet
      ? ultUnlocked
        ? shortSet.activeUlt
        : isExclusiveEquipped
          ? shortSet.activeEvo
          : shortSet.activeRaw
      : '释放本命五行战法'
    const passiveSummary = shortSet?.passive || '常驻五行战斗增益'
    const traitSummary = shortSet?.trait3 || '3★觉醒专属联动特质'
    const traitName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '')

    this.renderMinimalSkillCard(scroll, {
      x: padX,
      y: skillY,
      w: skillW,
      h: skillH,
      sealChar: '主',
      accent: InkColor.cinnabar,
      titleColor: InkText.cinnabar,
      name: activeSkill?.name || '主动战法',
      meta: `CD ${cdSec}s`,
      summary: activeSummary,
      onClick: () => this.showSkillDetailDialog(hero, ultUnlocked ? 'ultimate' : 'active')
    })

    this.renderMinimalSkillCard(scroll, {
      x: padX + skillW + skillGap,
      y: skillY,
      w: skillW,
      h: skillH,
      sealChar: '被',
      accent: pal.color,
      titleColor: pal.hex,
      name: passiveSkill?.name || '基础被动',
      meta: '常驻',
      summary: passiveSummary,
      onClick: () => this.showSkillDetailDialog(hero, 'passive')
    })

    this.renderMinimalSkillCard(scroll, {
      x: padX + (skillW + skillGap) * 2,
      y: skillY,
      w: skillW,
      h: skillH,
      sealChar: '特',
      accent: 0x6b4c7a,
      titleColor: '#4f3566',
      name: traitName,
      meta: hasStar3Trait ? '3★已醒' : '3★解锁',
      summary: traitSummary,
      dimmed: !hasStar3Trait,
      onClick: () => this.showSkillDetailDialog(hero, 'trait3')
    })
  }

  /**
   * 极简器物格（兵械 / 本命神兵）：图为主，点卡即选装，右上轻巧 × 一键卸下
   */
  private renderMinimalEquipSlot(
    scroll: Phaser.GameObjects.Container,
    hero: Hero,
    equipment: EquipmentInstance | null,
    type: 'weapon' | 'artifact',
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const isExclusive = Boolean(
      equipment &&
        type === 'artifact' &&
        this.equipmentManager.isExclusiveForHero(equipment.instanceId, hero.id, hero.name)
    )
    const borderCol = equipment
      ? isExclusive
        ? InkColor.cinnabar
        : INK_RARITY[equipment.rarity as Rarity].border
      : InkColor.inkFaint
    const cx = Math.round(x + w / 2)

    const bg = this.add.graphics()
    const draw = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(hovered ? 0xfffdf8 : equipment ? 0xfcf9f2 : 0xf2ede1, 0.98)
      bg.fillRoundedRect(x, y, w, h, 6)
      bg.lineStyle(
        hovered || equipment ? 1.3 : 1,
        hovered ? InkColor.cinnabar : borderCol,
        hovered ? 0.92 : equipment ? 0.72 : 0.34
      )
      bg.strokeRoundedRect(x, y, w, h, 6)
    }
    draw(false)
    scroll.add(bg)

    const cardHit = this.add
      .zone(cx, Math.round(y + h / 2), w, h)
      .setInteractive({ useHandCursor: true })
    cardHit.on('pointerover', () => draw(true))
    cardHit.on('pointerout', () => draw(false))
    cardHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      showEquipmentSelection(this.getDialogContext(), type, hero.id)
    })
    scroll.add(cardHit)

    if (equipment) {
      const detail = this.equipmentManager.getEquipmentDetail(equipment.instanceId) as any
      // 顶部小签（专属 / 兵械）
      scroll.add(
        inkText(this, x + 8, y + 13, isExclusive ? '专属' : type === 'weapon' ? '兵械' : '神兵', {
          size: 12,
          color: isExclusive ? InkText.cinnabar : '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      // 居中器物方框图标 (46×46)
      const iconS = 46
      const iconY = y + 48
      const iG = this.add.graphics()
      iG.fillStyle(0x26211b, 0.92)
      iG.fillRoundedRect(Math.round(cx - iconS / 2), Math.round(iconY - iconS / 2), iconS, iconS, 5)
      iG.lineStyle(1.1, borderCol, 0.8)
      iG.strokeRoundedRect(Math.round(cx - iconS / 2), Math.round(iconY - iconS / 2), iconS, iconS, 5)
      scroll.add(iG)

      if (detail?.image && this.textures.exists(detail.image)) {
        scroll.add(this.add.image(cx, iconY, detail.image).setDisplaySize(iconS - 4, iconS - 4))
      } else {
        scroll.add(
          inkText(this, cx, iconY, detail?.name?.[0] || '兵', {
            size: 18,
            variant: 'calligraphy',
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      // 器物名
      scroll.add(
        inkText(this, cx, y + 84, detail?.name || '已佩', {
          size: 13,
          color: isExclusive ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      // 极简一行副信息
      let shortSub = isExclusive ? '器灵已醒' : '点按更换'
      if (type === 'weapon' && detail?.bonus) {
        if (detail.bonus.attackPercent) shortSub = `攻+${Math.round(detail.bonus.attackPercent * 100)}%`
        else if (detail.bonus.attackSpeedPercent) shortSub = `速+${Math.round(detail.bonus.attackSpeedPercent * 100)}%`
        else if (detail.bonus.critRateBonus) shortSub = `暴率+${Math.round(detail.bonus.critRateBonus * 100)}%`
      }
      scroll.add(
        inkText(this, cx, y + 101, shortSub, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      // 右上角极简卸下钮（×）
      const ux = x + w - 12
      const uy = y + 13
      const uTxt = inkText(this, ux, uy, '×', {
        size: 14,
        color: '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const uHit = this.add.zone(ux, uy, 22, 22).setInteractive({ useHandCursor: true })
      uHit.on('pointerover', () => uTxt.setColor(InkText.cinnabar))
      uHit.on('pointerout', () => uTxt.setColor('#484236'))
      uHit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
        ev?.stopPropagation?.()
        SoundFX.bowSnap(0.18)
        this.unequipEquipment(equipment.instanceId, hero.id)
      })
      scroll.add([uTxt, uHit])
    } else {
      const idleCount = this.equipmentManager
        .getUnequippedEquipment()
        .filter((e) => e.type === type).length

      scroll.add(
        inkText(this, cx, y + 44, '＋', {
          size: 24,
          color: idleCount > 0 ? InkText.cinnabar : '#7c7466',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      scroll.add(
        inkText(this, cx, y + 76, type === 'weapon' ? '制式兵械' : '本命神兵', {
          size: 13,
          color: '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      scroll.add(
        inkText(this, cx, y + 96, idleCount > 0 ? `${idleCount} 件可佩` : '未佩带', {
          size: 12,
          color: idleCount > 0 ? InkText.cinnabar : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      if (idleCount > 0) {
        const badgeG = this.add.graphics()
        badgeG.fillStyle(InkColor.cinnabar, 0.96)
        badgeG.fillCircle(x + w - 13, y + 13, 8.5)
        scroll.add([
          badgeG,
          inkText(this, x + w - 13, y + 13, `${idleCount}`, {
            size: 12,
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        ])
      }
    }
  }

  /**
   * 极简灵石格（2★同源 / 4★相生）：未启仅显星印，已启点格即嵌石，彻底告别大段废话
   */
  private renderMinimalGemSlot(
    scroll: Phaser.GameObjects.Container,
    hero: Hero,
    artifact: EquipmentInstance | null,
    slotType: 'same' | 'generating',
    requiredStar: number,
    slotWuXing: WuXing,
    socketedGem: Gem | null,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const pal = WUXING_PALETTE[slotWuXing]
    const isStarUnlocked = hero.star >= requiredStar
    const cx = Math.round(x + w / 2)

    const bg = this.add.graphics()
    const draw = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(
        hovered ? 0xfffdf8 : socketedGem ? 0xfcf9f2 : isStarUnlocked ? 0xf5f1e6 : 0xeee9dc,
        0.98
      )
      bg.fillRoundedRect(x, y, w, h, 6)
      bg.lineStyle(
        hovered || socketedGem ? 1.3 : 1,
        hovered ? pal.border : socketedGem ? pal.border : InkColor.inkFaint,
        hovered ? 0.92 : socketedGem ? 0.78 : 0.34
      )
      bg.strokeRoundedRect(x, y, w, h, 6)
    }
    draw(false)
    scroll.add(bg)

    const cardHit = this.add
      .zone(cx, Math.round(y + h / 2), w, h)
      .setInteractive({ useHandCursor: true })
    cardHit.on('pointerover', () => draw(true))
    cardHit.on('pointerout', () => draw(false))
    cardHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      if (!isStarUnlocked) {
        this.showStarDestinyDetailDialog(hero)
        return
      }
      if (!artifact) {
        showEquipmentSelection(this.getDialogContext(), 'artifact', hero.id)
        return
      }
      showHeroGemSocketDialog(this.getDialogContext(), hero, artifact, slotType, slotWuXing)
    })
    scroll.add(cardHit)

    const roleLabel = slotType === 'same' ? '同源' : '相生'

    if (!isStarUnlocked) {
      // 极简未启态：雅致五行暗印 + `2★ 同源`
      const sealG = this.add.graphics()
      sealG.fillStyle(pal.fill, 0.65)
      sealG.fillCircle(cx, y + 44, 19)
      sealG.lineStyle(1.1, pal.border, 0.5)
      sealG.strokeCircle(cx, y + 44, 19)
      scroll.add([
        sealG,
        inkText(this, cx, y + 44, pal.char, {
          size: 16,
          variant: 'calligraphy',
          color: pal.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, cx, y + 78, `${requiredStar}★ ${roleLabel}`, {
          size: 13,
          color: '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, cx, y + 97, '未启封', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      ])
      return
    }

    if (socketedGem) {
      scroll.add(
        inkText(this, x + 8, y + 13, `${roleLabel}·${pal.char}`, {
          size: 12,
          color: pal.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      const iconKey = `gem_icon_${socketedGem.wuXing}_${socketedGem.level}`
      if (this.textures.exists(iconKey)) {
        scroll.add(this.add.image(cx, y + 47, iconKey).setScale(0.6))
      }
      scroll.add(
        inkText(this, cx, y + 81, `Lv.${socketedGem.level} ${pal.char}石`, {
          size: 13,
          color: socketedGem.level === 5 ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      const firstAffix = socketedGem.affixes?.[0]
      const affixStr = firstAffix
        ? `${SHORT_GEM_STAT[firstAffix.stat] || firstAffix.stat}${firstAffix.isPercentage ? `+${(firstAffix.value * 100).toFixed(1)}%` : `+${firstAffix.value}`}`
        : '已共鸣'
      scroll.add(
        inkText(this, cx, y + 99, affixStr, {
          size: 12,
          color: '#2c5929',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      // 右上角轻巧卸石钮（×）
      if (artifact) {
        const ux = x + w - 12
        const uy = y + 13
        const uTxt = inkText(this, ux, uy, '×', {
          size: 14,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const uHit = this.add.zone(ux, uy, 22, 22).setInteractive({ useHandCursor: true })
        uHit.on('pointerover', () => uTxt.setColor(InkText.cinnabar))
        uHit.on('pointerout', () => uTxt.setColor('#484236'))
        uHit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
          ev?.stopPropagation?.()
          SoundFX.bowSnap(0.18)
          const ok = this.equipmentManager.unsocketGemSlotFromArtifact(artifact.instanceId, slotType)
          if (ok) {
            this.autoSave()
            this.renderRoster()
            this.updateCardSelection()
            this.updateDetailPanel(hero.id)
            this.showMessage('已卸下灵石')
          }
        })
        scroll.add([uTxt, uHit])
      }
      return
    }

    // 已解锁但未嵌石
    const availGems = this.equipmentManager
      .getOwnedGems()
      .filter((g) => g.wuXing === slotWuXing).length
    scroll.add(
      inkText(this, cx, y + 42, '＋', {
        size: 24,
        color: availGems > 0 && artifact ? pal.hex : '#7c7466',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    scroll.add(
      inkText(this, cx, y + 76, `${roleLabel} · ${pal.char}石`, {
        size: 13,
        color: pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    scroll.add(
      inkText(this, cx, y + 96, !artifact ? '需先佩神兵' : availGems > 0 ? `${availGems} 颗可嵌` : '空槽', {
        size: 12,
        color: availGems > 0 && artifact ? InkText.cinnabar : '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
  }

  /**
   * 极简战法印卡（192×164）：方印 + 名号 + 双行诗意精要 + 详析，点卡弹出完整机制
   */
  private renderMinimalSkillCard(
    scroll: Phaser.GameObjects.Container,
    opts: {
      x: number
      y: number
      w: number
      h: number
      sealChar: string
      accent: number
      titleColor: string
      name: string
      meta: string
      summary: string
      dimmed?: boolean
      onClick: () => void
    }
  ): void {
    const bg = this.add.graphics()
    const draw = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(hovered ? 0xfffdf8 : opts.dimmed ? 0xf2ede1 : 0xfcf9f2, 0.98)
      bg.fillRoundedRect(opts.x, opts.y, opts.w, opts.h, 6)
      bg.lineStyle(
        hovered ? 1.4 : 1,
        hovered ? opts.accent : InkColor.inkFaint,
        hovered ? 0.92 : opts.dimmed ? 0.34 : 0.44
      )
      bg.strokeRoundedRect(opts.x, opts.y, opts.w, opts.h, 6)
      bg.fillStyle(opts.accent, opts.dimmed ? 0.48 : 0.92)
      bg.fillRoundedRect(opts.x, opts.y, opts.w, 3, { tl: 6, tr: 6, bl: 0, br: 0 })
    }
    draw(false)
    scroll.add(bg)

    // 顶部方印 + 技能名 + 右上小标
    const sG = this.add.graphics()
    sG.fillStyle(opts.accent, opts.dimmed ? 0.6 : 0.94)
    sG.fillRoundedRect(opts.x + 12, opts.y + 16, 22, 22, 4)
    scroll.add([
      sG,
      inkText(this, opts.x + 23, opts.y + 27, opts.sealChar, {
        size: 12,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      }),
      inkText(this, opts.x + 41, opts.y + 27, opts.name, {
        size: 14,
        color: opts.titleColor,
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      inkText(this, opts.x + 12, opts.y + 52, opts.meta, {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      inkText(this, opts.x + 12, opts.y + 74, opts.summary, {
        size: 13,
        color: '#1f1b16',
        bold: true,
        lineSpacing: 6,
        originX: 0,
        originY: 0
      }),
      inkText(this, opts.x + opts.w - 12, opts.y + opts.h - 15, '详析 ▸', {
        size: 12,
        color: '#78520e',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    ])

    const hit = this.add
      .zone(
        Math.round(opts.x + opts.w / 2),
        Math.round(opts.y + opts.h / 2),
        opts.w,
        opts.h
      )
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => draw(true))
    hit.on('pointerout', () => draw(false))
    hit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      opts.onClick()
    })
    scroll.add(hit)
  }

  // ==================== 4. 弹窗委托 ====================

  private showLevelDetailDialog(hero: Hero, initialSelectedLv?: number): void {
    showLevelDetailDialog(this.getDialogContext(), hero, initialSelectedLv)
  }

  private showStarDestinyDetailDialog(hero: Hero, inspectedStarIdx?: number): void {
    showStarDestinyDetailDialog(this.getDialogContext(), hero, inspectedStarIdx)
  }

  private showStatBreakdownDialog(hero: Hero): void {
    showStatBreakdownDialog(this.getDialogContext(), hero)
  }

  private showSkillDetailDialog(hero: Hero, initialFocus: SkillDetailFocus): void {
    showSkillDetailDialog(this.getDialogContext(), hero, initialFocus)
  }

  private showSkillSandboxDialog(hero: Hero): void {
    showSkillSandboxDialog(this.getDialogContext(), hero)
  }

  private unequipEquipment(instanceId: string, heroId: string): void {
    this.equipmentManager.unequipFromHero(instanceId)
    const hero = this.heroes.get(heroId)
    if (hero) {
      const heroEq = this.equipmentManager.getHeroEquipment(heroId)
      hero.equipment = {
        weapon: heroEq.weapon?.equipmentId || null,
        artifact: heroEq.artifact?.equipmentId || null
      }
    }
    this.autoSave()
    this.renderRoster()
    this.updateCardSelection()
    this.updateDetailPanel(heroId)
    this.showMessage('已卸下装备')
  }

  // ==================== 5. 数值计算与存档辅助 ====================

  private formatGemAffixText(affix: GemAffix): string {
    const label = GEM_STAT_LABELS[affix.stat]
    const val = affix.isPercentage ? `+${(affix.value * 100).toFixed(1)}%` : `+${affix.value}`
    return `${label} ${val}`
  }

  private getEffectiveStatsWithEquipment(hero: Hero): {
    attack: number
    attackSpeed: number
    attackRange: number
    critRate: number
    critDamage: number
  } {
    const levelBonus = getLevelStatBonus(hero.level)
    const eqBonuses = this.equipmentManager.getHeroEquipmentStatBonuses(hero.id, hero.star)

    const weaponFlatRatio =
      hero.baseStats.attack > 0 ? eqBonuses.attackFlat / hero.baseStats.attack : 0
    const totalOutAtkBonus = DamageCalculator.clampOutOfBattleBonus(
      levelBonus + eqBonuses.attackPercent + weaponFlatRatio
    )
    const attack = Math.floor(hero.baseStats.attack * (1 + totalOutAtkBonus))

    const totalOutSpdBonus = DamageCalculator.clampOutOfBattleBonus(eqBonuses.attackSpeedPercent)
    const attackSpeed = Number((hero.baseStats.attackSpeed * (1 + totalOutSpdBonus)).toFixed(2))

    const attackRange = Math.round(
      hero.baseStats.attackRange + Math.min(48, eqBonuses.attackRangeFlat)
    )
    const critRate = Math.min(1.0, (hero.baseStats.critRate ?? 0.15) + eqBonuses.critRateBonus)
    const critDamage = (hero.baseStats.critDamage ?? 0.5) + eqBonuses.critDamageBonus

    return { attack, attackSpeed, attackRange, critRate, critDamage }
  }

  private addSoulStones(heroId: string, amount: number): void {
    const saveManager = SaveManager.getInstance()
    const saveData = saveManager.getCurrentSave()
    if (!saveData) return
    const existing = saveData.inventory.soulStones.find((s) => s.heroId === heroId)
    if (existing) {
      existing.amount += amount
    } else {
      saveData.inventory.soulStones.push({ heroId, amount })
    }
    saveManager.saveCurrent()
  }

  private getSoulStones(heroId: string): number {
    const saveManager = SaveManager.getInstance()
    const saveData = saveManager.getCurrentSave()
    if (!saveData?.inventory?.soulStones || !Array.isArray(saveData.inventory.soulStones)) return 0
    const stoneData = saveData.inventory.soulStones.find((s) => s && s.heroId === heroId)
    return stoneData?.amount || 0
  }

  private upgradeHeroStar(heroId: string, cost: number): void {
    const saveManager = SaveManager.getInstance()
    const saveData = saveManager.getCurrentSave()
    if (!saveData || !saveData.inventory || !Array.isArray(saveData.inventory.soulStones)) return

    const stoneData = saveData.inventory.soulStones.find((s) => s && s.heroId === heroId)
    if (stoneData) {
      stoneData.amount -= cost
      if (stoneData.amount <= 0) {
        saveData.inventory.soulStones = saveData.inventory.soulStones.filter(
          (s) => s && s.heroId !== heroId
        )
      }
    }

    if (Array.isArray(saveData.heroes)) {
      const heroData = saveData.heroes.find((h) => h && h.id === heroId)
      if (heroData && heroData.star < 5) {
        heroData.star += 1
      }
    }

    const hero = this.heroes.get(heroId)
    if (hero && hero.star < 5) {
      hero.star += 1
    }

    this.autoSave()
    this.renderRoster()
    this.updateCardSelection()
    this.updateDetailPanel(heroId)

    const node = STAR_DESTINY_NODES.find((n) => n.star === hero?.star)
    this.showMessage(`点亮 ${hero?.star}★【${node?.title || '命星'}】！`)

    const starGuideMap: Record<number, string> = {
      2: 'guide_star2_same_socket',
      3: 'guide_star3_trait',
      4: 'guide_star4_gen_socket',
      5: 'guide_star5_ultimate'
    }
    const starGuideId = hero ? starGuideMap[hero.star] : undefined
    if (starGuideId) {
      this.time.delayedCall(260, () => {
        if (this.scene.isActive()) {
          showProgressionGuideIfUnseen(this, starGuideId)
        }
      })
    }
  }

  private showMessage(msg: string): void {
    inkToast(this, msg)
  }

  private autoSave(): void {
    const saveManager = SaveManager.getInstance()
    const saveData = saveManager.getCurrentSave()
    if (!saveData || !saveData.inventory || !Array.isArray(saveData.heroes)) return

    for (const [heroId, hero] of this.heroes) {
      const heroData = saveData.heroes.find((h) => h.id === heroId)
      if (heroData) {
        heroData.level = hero.level
        heroData.star = hero.star
        heroData.experience = hero.experience
        heroData.isUnlocked = hero.isUnlocked
        heroData.equipment = hero.equipment
      }
    }

    saveData.claimedBioTrials = Array.from(this.claimedBioTrials)
    saveManager.saveCurrent()
  }

  private getHeroImageKey(heroId: string): string {
    const imageKeyMap: Record<string, string> = {
      hero_guanyu: 'hero_guanyu',
      hero_zhangfei: 'hero_zhangfei',
      hero_zhaoyun: 'hero_zhaoyun',
      hero_huangzhong: 'hero_huangzhong',
      hero_machao: 'hero_machao'
    }
    return imageKeyMap[heroId] || 'hero_placeholder'
  }
}
