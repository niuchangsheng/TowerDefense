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
import {
  getLevelStatBonus,
  getMartialRealmName,
  getExpRequiredForLevel,
  MAX_HERO_LEVEL
} from '@/data/heroes/levelConfig'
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
  calcHeroExpectedDps,
  simulateHeroStatsWithEquipment,
  formatEquipmentCompactStats,
  showLevelDetailDialog,
  showStarDestinyDetailDialog,
  showStatBreakdownDialog,
  showSkillDetailDialog,
  showSkillSandboxDialog,
  showAcquisitionGuideDialog,
  showEquipmentSelection,
  showHeroGemSocketDialog,
  showGemSlotLockedPreviewDialog
} from '@/ui/hero'

/** 五行相生反应悬停释义（单行极简，悬停即看） */
const REACTION_TOOLTIP_MAP: Record<string, { title: string; desc: string }> = {
  碎冰: {
    title: '金生水 · 寒芒碎冰',
    desc: '顺护甲裂隙灌入寒水，无视防御破冰伤害 + 2.5s 绝对冰封'
  },
  滋养: {
    title: '水生木 · 滋养蔓延',
    desc: '将水湿升级为 2.0s 藤蔓硬控定身，并向周围扩散木毒'
  },
  燎原: {
    title: '木生火 · 燎原焚尽',
    desc: '引爆木毒造成最大生命百分比巨额爆发 + 范围火海挂灼烧'
  },
  熔岩: {
    title: '火生土 · 熔岩焦土',
    desc: '生成 4.0s 熔岩焦土，大幅削减韧性与刚毅，受暴必爆内震'
  },
  淬刃: {
    title: '土生金 · 淬刃锋芒',
    desc: '承接破韧破甲双重红利，迸射 3 道高暴剑气并结算流血真伤'
  }
}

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

/** 五虎一句话塔防克制定位 */
const HERO_ROLE_SLOGAN: Record<string, string> = {
  hero_guanyu: '克高生命 · 木毒腐蚀禁疗',
  hero_zhangfei: '克高韧刚 · 土重破反暴震波',
  hero_zhaoyun: '克高移速 · 高攻速水湿软控',
  hero_huangzhong: '超远狙击 · 火灼暴击爆燃',
  hero_machao: '克高护甲 · 金裂破甲流血'
}

/** 五虎各自最具代表性的 1~2 项塔防王牌属性（实战属性列淡墨提亮） */
const HERO_SIGNATURE_STATS: Record<string, ReadonlyArray<'attack' | 'attackSpeed' | 'attackRange' | 'critRate' | 'critDamage'>> = {
  hero_zhaoyun: ['attackSpeed'],
  hero_guanyu: ['attack'],
  hero_huangzhong: ['attackRange', 'critRate'],
  hero_zhangfei: ['critDamage'],
  hero_machao: ['attack', 'attackSpeed']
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

/** 战法三绝富信息卡片数据（支持 ①战法 / ②神兵 / ③共鸣 / ④法相 4 阶就地预览 + 五行战术标签） */
interface HeroSkillCardMeta {
  statusTag: string
  reactionTag: string
  passiveTag: string
  traitTag: string
  activeRaw: string
  activeEvo: string
  activeRes: string
  activeUlt: string
  passive: string
  trait3: string
}

const HERO_SKILL_SHORT: Record<string, HeroSkillCardMeta> = {
  hero_guanyu: {
    statusTag: '木·毒 禁疗',
    reactionTag: '爆·滋养',
    passiveTag: '木系横扫',
    traitTag: '毒亡减CD',
    activeRaw: '挥出青龙刀气造成 260% 范围伤并挂【木·毒】禁疗；命中【水·湿】即爆【滋养】定身。',
    activeEvo: '佩带《青龙偃月刀》：240 码半月波提至 280% 伤，毒杀返还 1s 冷却，横扫率升至 25%。',
    activeRes: '同源木石【青龙木毒】加深百分比腐蚀，相生水石【沧海润木】强化藤蔓定身与毒种蔓延。',
    activeUlt: '唤苍天青龙法相横扫 160 码造成 200% 无视护甲真灵斩，挂满湿毒并全图定身 2.5s。',
    passive: '普攻 20% 概率触发 80% 木系横扫；击杀【木·毒】或反应敌军，主动战法冷却 -1s。',
    trait3: '场上每有 1 名【木·毒】敌军阵亡，青龙偃月斩冷却 -0.6s，且毒种传染半径 +35%。'
  },
  hero_zhangfei: {
    statusTag: '土·重 削韧',
    reactionTag: '爆·熔岩',
    passiveTag: '重压易伤',
    traitTag: '无限土重',
    activeRaw: '震天怒吼造成 220% 范围伤、击退并挂【土·重】削韧刚；命中【火·灼】即爆【熔岩】。',
    activeEvo: '佩带《丈八蛇矛》：200 码震地提至 280% 伤并挂双倍土重，暴击迸发 80% 攻地裂波。',
    activeRes: '同源土石【裂地重压】放大负重内震威力，相生火石【熔火裂谷】强化熔岩连环暴击内震。',
    activeUlt: '引爆火山地脉造成 260% 必暴重击，压制全场韧刚至 40% 保底下限 6s，留 5s 熔岩炼狱。',
    passive: '攻击半血以下或带【土·重】敌军增伤 25%；击退目标附加 20% 易伤，助全队集火爆发。',
    trait3: '射程内敌军【土·重】暂停衰减；触发【负重内震】向周围 85px 额外溅射 50% 内震伤。'
  },
  hero_zhaoyun: {
    statusTag: '水·湿 减速',
    reactionTag: '爆·碎冰',
    passiveTag: '攻速+15%',
    traitTag: '4击必暴',
    activeRaw: '穿梭突刺 5 敌各造成 180% 伤害并挂【水·湿】减速；命中【金·裂】即爆【寒芒·碎冰】。',
    activeEvo: '佩带《龙胆亮银枪》：穿梭 5 敌提至 210% 伤害，每第 3 击触发龙胆三连刺刷水湿。',
    activeRes: '同源水石【寒泉折浪】加深寒流减速与突刺伤，相生金石【太白凝霜】拔高碎冰破甲破盾。',
    activeUlt: '唤北方玄武冰龙全屏七进七出，造成 240% 破甲双系真伤并连爆碎冰绝对冰封 2.0s。',
    passive: '常驻攻速 +15%；连击同目标 3 次后，第 4 击三连突刺（各 50% 伤）并刷新【水·湿】。',
    trait3: '对【水·湿】敌军累计命中 4 次必暴击，并使其减速幅度在 2.0s 内翻倍，牢牢锁死高速突进敌军。'
  },
  hero_huangzhong: {
    statusTag: '火·灼 爆燃',
    reactionTag: '爆·燎原',
    passiveTag: '远距增伤',
    traitTag: '火灼加距',
    activeRaw: '倾泻漫天火雨造成 240% 范围伤并挂【火·灼】；命中【木·毒】敌军即引爆【燎原】火海。',
    activeEvo: '佩带《宝雕射日弓》：230 码火雨提至 270% 伤留 3s 火海，射程 +15%，攻灼暴率 +25%。',
    activeRes: '同源火石【朱雀焚天】强化灼烧与余烬爆燃，相生木石【建木助燃】拓宽燎原连环殉爆。',
    activeUlt: '满弓射落九轮大日化九道木火流星轰炸全图前 6 敌，各造成 180% 真实爆破连爆燎原。',
    passive: '目标距自身越远伤害越高（至高 +35%）；攻击处于【火·灼】状态敌军暴击率 +25%。',
    trait3: '攻击【火·灼】敌军本次射程动态 +25%，且无视目标 20%【韧性】，超远程稳定狙杀暴击。'
  },
  hero_machao: {
    statusTag: '金·裂 破甲',
    reactionTag: '爆·淬刃',
    passiveTag: '击杀叠意',
    traitTag: '流血提速',
    activeRaw: '铁骑贯穿造成 280% 穿透伤并挂【金·裂】破甲；命中【土·重】即迸射【淬刃】三飞刃。',
    activeEvo: '佩带《虎头湛金枪》：贯穿宽度 +40%、提至 300% 无视防御破甲伤，敌军流血频率翻倍。',
    activeRes: '同源金石【白虎撕裂】加重破甲流血真伤，相生土石【厚土聚锋】提升淬刃暴击与穿甲。',
    activeUlt: '唤西凉白虎铁骑奔袭全场造成 250% 混合真伤，压防韧至 40% 保底下限 5s 并降剑雨。',
    passive: '常驻攻速 +15%；每击杀 1 名敌军叠 1 层战意（攻 +6%，最高 5 层共 +30% 攻击）。',
    trait3: '场上每存在 1 名【金·裂】流血敌军，马超自身攻速 +6%（最高叠加 6 层至 +36%）。'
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
  private static readonly RIGHT_PANEL_H = 506

  private heroes!: Map<string, Hero>
  private selectedHeroId: string | null = null
  private initialHeroId: string | null = null
  private sandboxTier: 1 | 2 | 3 | 4 = 1
  private previewSkillTier: 1 | 2 | 3 | 4 | null = null

  private shanshuiBg: ShanshuiShaderHandle | null = null
  private headerContainer: Phaser.GameObjects.Container | null = null
  private rosterStripContainer: Phaser.GameObjects.Container | null = null
  private rosterArrowGfx: Phaser.GameObjects.Graphics | null = null
  private rosterWrapContainer: Phaser.GameObjects.Container | null = null
  private rosterCardRefs: RosterCardRef[] = []
  private detailPanel: Phaser.GameObjects.Container | null = null
  private detailTweens: Phaser.Tweens.Tween[] = []
  private hoverTooltipContainer: Phaser.GameObjects.Container | null = null
  private hoverTooltipTimer: Phaser.Time.TimerEvent | null = null
  private undoToastContainer: Phaser.GameObjects.Container | null = null
  private undoToastTimer: Phaser.Time.TimerEvent | null = null
  private lastDisplayedStats: {
    heroId: string
    attack: number
    attackSpeed: number
    attackRange: number
    critRate: number
    critDamage: number
  } | null = null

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
    this.previewSkillTier = null
    this.rosterCardRefs = []
    this.detailPanel = null
    this.rosterStripContainer = null
    this.rosterArrowGfx = null
    this.rosterWrapContainer = null
    this.detailTweens = []
    this.hoverTooltipContainer = null
    this.hoverTooltipTimer = null
    this.undoToastContainer = null
    this.undoToastTimer = null
    this.lastDisplayedStats = null
    void data?.subTab
  }

  private clearDetailTweens(): void {
    while (this.detailTweens.length > 0) {
      this.detailTweens.pop()?.stop()
    }
  }

  private hideHoverTooltip(): void {
    if (this.hoverTooltipTimer) {
      this.hoverTooltipTimer.remove(false)
      this.hoverTooltipTimer = null
    }
    if (this.hoverTooltipContainer) {
      this.hoverTooltipContainer.destroy()
      this.hoverTooltipContainer = null
    }
  }

  private scheduleHoverTooltip(
    anchorX: number,
    anchorY: number,
    title: string,
    lines: string[],
    accent: number = InkColor.cinnabar
  ): void {
    this.hideHoverTooltip()
    this.hoverTooltipTimer = this.time.delayedCall(110, () => {
      this.hoverTooltipTimer = null
      if (!this.scene.isActive() || hasActiveInkModal()) return
      this.renderHoverTooltipCard(anchorX, anchorY, title, lines, accent)
    })
  }

  private renderHoverTooltipCard(
    anchorX: number,
    anchorY: number,
    title: string,
    lines: string[],
    accent: number
  ): void {
    this.hideHoverTooltip()
    const maxW = 336
    const padX = 12
    const padY = 9
    const titleT = inkText(this, padX, padY, title, {
      size: 13,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0
    })
    const bodyT = inkText(this, padX, padY + 21, lines.join('\n'), {
      size: 12,
      color: '#383228',
      bold: true,
      wrapWidth: maxW - padX * 2,
      lineSpacing: 4,
      originX: 0,
      originY: 0
    })
    const boxW = Math.max(Math.round(titleT.width), Math.round(bodyT.width)) + padX * 2
    const boxH = Math.round(padY * 2 + 21 + bodyT.height)

    const camW = this.cameras.main.width
    const camH = this.cameras.main.height
    const bx = Math.max(16, Math.min(camW - boxW - 16, Math.round(anchorX - boxW / 2)))
    const aboveY = Math.round(anchorY - boxH - 12)
    const by = aboveY >= 16 ? aboveY : Math.min(camH - boxH - 16, Math.round(anchorY + 18))

    const tip = this.add.container(bx, by).setDepth(58)
    const g = this.add.graphics()
    g.fillStyle(InkColor.inkStrong, 0.14)
    g.fillRoundedRect(2, 3, boxW, boxH, 6)
    g.fillStyle(0xfdfaf3, 0.98)
    g.fillRoundedRect(0, 0, boxW, boxH, 6)
    g.lineStyle(1.2, accent, 0.78)
    g.strokeRoundedRect(0, 0, boxW, boxH, 6)
    g.fillStyle(accent, 0.92)
    g.fillRoundedRect(0, 0, boxW, 3, { tl: 6, tr: 6, bl: 0, br: 0 })
    tip.add([g, titleT, bodyT])
    this.hoverTooltipContainer = tip
  }

  /**
   * 塔防射程同心圆水墨标尺浮签（对比 160px 相生阵脉半径与五虎最远射程 260px）
   */
  private scheduleRangeScaleTooltip(
    anchorX: number,
    anchorY: number,
    hero: Hero,
    currentRange: number
  ): void {
    this.hideHoverTooltip()
    this.hoverTooltipTimer = this.time.delayedCall(110, () => {
      this.hoverTooltipTimer = null
      if (!this.scene.isActive() || hasActiveInkModal()) return
      const pal = WUXING_PALETTE[hero.wuXing]
      const boxW = 264
      const boxH = 128
      const camW = this.cameras.main.width
      const bx = Math.max(16, Math.min(camW - boxW - 16, Math.round(anchorX - boxW / 2)))
      const by = Math.round(anchorY + 26)

      const tip = this.add.container(bx, by).setDepth(58)
      const g = this.add.graphics()
      g.fillStyle(InkColor.inkStrong, 0.15)
      g.fillRoundedRect(2, 3, boxW, boxH, 6)
      g.fillStyle(0xfdfaf3, 0.98)
      g.fillRoundedRect(0, 0, boxW, boxH, 6)
      g.lineStyle(1.2, pal.border, 0.78)
      g.strokeRoundedRect(0, 0, boxW, boxH, 6)
      g.fillStyle(pal.color, 0.92)
      g.fillRoundedRect(0, 0, boxW, 3, { tl: 6, tr: 6, bl: 0, br: 0 })

      // 左侧微型同心圆标尺（中心 cx=60, cy=72，最大半径 46px 对应 260px）
      const cx = 60
      const cy = 72
      const maxPx = 260
      const scaleR = (px: number) => Math.max(10, Math.round((Math.min(px, maxPx) / maxPx) * 44))
      const maxR = scaleR(260)
      const leyR = scaleR(160)
      const heroR = scaleR(currentRange)

      g.lineStyle(1, InkColor.inkFaint, 0.28)
      g.strokeCircle(cx, cy, maxR)

      g.fillStyle(pal.fill, 0.45)
      g.fillCircle(cx, cy, heroR)
      g.lineStyle(1.8, pal.color, 0.92)
      g.strokeCircle(cx, cy, heroR)

      // 160px 相生阵脉半径虚线环（16 段弧）
      g.lineStyle(1.3, 0xa0782f, 0.9)
      for (let i = 0; i < 16; i += 2) {
        const a1 = (i / 16) * Math.PI * 2
        const a2 = ((i + 1) / 16) * Math.PI * 2
        g.beginPath()
        g.arc(cx, cy, leyR, a1, a2, false)
        g.strokePath()
      }

      g.fillStyle(InkColor.inkStrong, 0.92)
      g.fillCircle(cx, cy, 3)

      const tierDesc =
        currentRange >= 200
          ? '远程狙击 · 覆盖多道兵线'
          : currentRange >= 145
            ? '中程控线 · 易连相生阵脉'
            : '近程强攻 · 宜贴道口落位'
      const cmpLey =
        currentRange >= 160
          ? `大于阵脉半径 (+${currentRange - 160}px)`
          : `略窄于阵脉 (${currentRange - 160}px)`

      tip.add([
        g,
        inkText(this, 14, 14, `${hero.name} · 射程标尺`, {
          size: 13,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0
        }),
        inkText(this, 118, 40, `● 当前射程 ${currentRange}px`, {
          size: 12,
          color: pal.hex,
          bold: true,
          originX: 0,
          originY: 0
        }),
        inkText(this, 118, 60, '◌ 阵脉半径 160px', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0,
          originY: 0
        }),
        inkText(this, 118, 80, cmpLey, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0
        }),
        inkText(this, 118, 100, tierDesc, {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 0,
          originY: 0
        })
      ])
      this.hoverTooltipContainer = tip
    })
  }

  private clearUndoToast(): void {
    if (this.undoToastTimer) {
      this.undoToastTimer.remove(false)
      this.undoToastTimer = null
    }
    if (this.undoToastContainer) {
      this.undoToastContainer.destroy()
      this.undoToastContainer = null
    }
  }

  /**
   * 卸装/卸石后 3.4 秒轻撤销水墨条（防止点击右上角 × 手滑误触）
   */
  private showUndoableToast(message: string, onUndo: () => void): void {
    this.clearUndoToast()
    const camW = this.cameras.main.width
    const camH = this.cameras.main.height
    const msgTxt = inkText(this, 16, 0, message, {
      size: 13,
      color: '#fbf7ee',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const btnW = 62
    const btnH = 24
    const totalW = Math.round(16 + msgTxt.width + 16 + btnW + 12)
    const barH = 38

    const c = this.add.container(Math.round((camW - totalW) / 2), camH - 42).setDepth(64)
    const bg = this.add.graphics()
    bg.fillStyle(0x231d16, 0.94)
    bg.fillRoundedRect(0, -barH / 2, totalW, barH, 6)
    bg.lineStyle(1.1, 0xd4af37, 0.72)
    bg.strokeRoundedRect(0, -barH / 2, totalW, barH, 6)

    const btnX = totalW - 12 - btnW
    const uG = this.add.graphics()
    const drawBtn = (hovered: boolean) => {
      uG.clear()
      uG.fillStyle(hovered ? 0xb53a32 : InkColor.cinnabar, 0.98)
      uG.fillRoundedRect(btnX, -btnH / 2, btnW, btnH, 4)
    }
    drawBtn(false)
    const uTxt = inkText(this, btnX + Math.round(btnW / 2), 0, '撤销', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const uHit = this.add
      .zone(btnX + Math.round(btnW / 2), 0, btnW + 6, barH)
      .setInteractive({ useHandCursor: true })
    uHit.on('pointerover', () => drawBtn(true))
    uHit.on('pointerout', () => drawBtn(false))
    uHit.on('pointerdown', () => {
      SoundFX.stamp(0.24)
      this.clearUndoToast()
      onUndo()
    })

    c.add([bg, msgTxt, uG, uTxt, uHit])
    this.undoToastContainer = c

    this.undoToastTimer = this.time.delayedCall(3400, () => {
      this.clearUndoToast()
    })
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
    const stepHero = (dir: -1 | 1) => {
      if (hasActiveInkModal()) return
      const ordered = this.getOrderedHeroes()
      if (ordered.length === 0) return
      const curIdx = ordered.findIndex((h) => h.id === this.selectedHeroId)
      const nextIdx = (curIdx < 0 ? 0 : curIdx + dir + ordered.length) % ordered.length
      SoundFX.bowSnap(0.18)
      this.selectHero(ordered[nextIdx].id)
    }
    const onLeft = () => stepHero(-1)
    const onRight = () => stepHero(1)
    const digitHandlers: Array<{ evt: string; fn: () => void }> = [
      'keydown-ONE',
      'keydown-TWO',
      'keydown-THREE',
      'keydown-FOUR',
      'keydown-FIVE'
    ].map((evt, idx) => ({
      evt,
      fn: () => {
        if (hasActiveInkModal()) return
        const ordered = this.getOrderedHeroes()
        if (ordered[idx] && ordered[idx].id !== this.selectedHeroId) {
          SoundFX.bowSnap(0.18)
          this.selectHero(ordered[idx].id)
        }
      }
    }))

    this.input?.keyboard?.on('keydown-ESC', onEscBack)
    this.input?.keyboard?.on('keydown-LEFT', onLeft)
    this.input?.keyboard?.on('keydown-RIGHT', onRight)
    digitHandlers.forEach(({ evt, fn }) => this.input?.keyboard?.on(evt, fn))

    this.events.once('shutdown', () => {
      this.input?.keyboard?.off('keydown-ESC', onEscBack)
      this.input?.keyboard?.off('keydown-LEFT', onLeft)
      this.input?.keyboard?.off('keydown-RIGHT', onRight)
      digitHandlers.forEach(({ evt, fn }) => this.input?.keyboard?.off(evt, fn))
      this.clearDetailTweens()
      this.hideHoverTooltip()
      this.clearUndoToast()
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

    // 左上角：活化的兵法竹简徽章（点击直入当前武将武道十境经脉图，与右上角返回钮对称）
    const sharedPool = SaveManager.getInstance().getSharedExpPool()
    const poolW = 166
    const poolX = Math.round(-width / 2 + 32)
    const poolG = this.add.graphics()
    const drawPool = (hovered: boolean) => {
      poolG.clear()
      poolG.fillStyle(
        hovered ? 0xfffdf8 : sharedPool > 0 ? 0xeaf0e3 : 0xf2ede0,
        0.96
      )
      poolG.fillRoundedRect(poolX, -15, poolW, 30, 5)
      poolG.lineStyle(
        hovered ? 1.4 : 1.1,
        hovered ? 0x2c5929 : sharedPool > 0 ? 0x2c5929 : InkColor.inkFaint,
        hovered ? 0.92 : sharedPool > 0 ? 0.72 : 0.52
      )
      poolG.strokeRoundedRect(poolX, -15, poolW, 30, 5)
      if (sharedPool > 0) {
        poolG.fillStyle(0x2c5929, 0.95)
        poolG.fillCircle(poolX + 12, 0, 3.5)
      }
    }
    drawPool(false)

    const poolTxt = inkText(
      this,
      poolX + Math.round(poolW / 2) + (sharedPool > 0 ? 4 : 0),
      0,
      `兵法竹简 · ${sharedPool} ▸`,
      {
        size: 12,
        color: sharedPool > 0 ? '#2c5929' : '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      }
    )
    const poolHit = this.add
      .zone(poolX + Math.round(poolW / 2), 0, poolW, 30)
      .setInteractive({ useHandCursor: true })
    poolHit.on('pointerover', () => {
      drawPool(true)
      poolTxt.setColor('#2c5929')
    })
    poolHit.on('pointerout', () => {
      drawPool(false)
      poolTxt.setColor(sharedPool > 0 ? '#2c5929' : '#484236')
    })
    poolHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      const curHero = this.selectedHeroId ? this.heroes.get(this.selectedHeroId) : null
      if (curHero && curHero.isUnlocked) {
        this.showLevelDetailDialog(curHero)
      } else {
        this.showMessage('出战通关或满境溢功均可积攒兵法竹简，可用于任意武将经脉冲穴')
      }
    })
    this.headerContainer.add([poolG, poolTxt, poolHit])
  }

  /**
   * 统一计算武将红点与可执行养成信号（确保顶部名册与左栏卡片 100% 一致，杜绝幽灵红点）
   */
  private getHeroActionSignals(hero: Hero): {
    soulStones: number
    requiredStarCost: number
    canUpgradeStar: boolean
    claimableBio: number
    canLevelUp: boolean
    hasRosterRedDot: boolean
  } {
    const soulStones = this.getSoulStones(hero.id)
    const requiredStarCost = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgradeStar = hero.isUnlocked && hero.star < 5 && soulStones >= requiredStarCost
    const claimableBio = hero.isUnlocked
      ? ProgressionManager.getHeroClaimableBioTrialCount(hero.id)
      : 0
    const sharedPool = SaveManager.getInstance().getSharedExpPool()
    const nextLvCost = hero.level < MAX_HERO_LEVEL ? getExpRequiredForLevel(hero.level + 1) : Infinity
    const canLevelUp =
      hero.isUnlocked && hero.level < MAX_HERO_LEVEL && hero.experience + sharedPool >= nextLvCost

    return {
      soulStones,
      requiredStarCost,
      canUpgradeStar,
      claimableBio,
      canLevelUp,
      hasRosterRedDot: canUpgradeStar || claimableBio > 0
    }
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
      navigateToEquipment: (params: EquipmentRouteParams) => this.navigateToEquipment(params),
      selectHero: (heroId: string) => this.selectHero(heroId)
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
    this.rosterWrapContainer = this.add.container(0, 0)
    this.rosterStripContainer.add(this.rosterWrapContainer)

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
    this.rosterWrapContainer?.removeAll(true)

    const midY = Math.round(cardH / 2)
    for (let i = 0; i < heroList.length - 1; i++) {
      const leftHero = heroList[i]
      const rightHero = heroList[i + 1]
      const isLit =
        leftHero.id === this.selectedHeroId || rightHero.id === this.selectedHeroId
      const x1 = i * (cardW + gap) + cardW + 4
      const x2 = (i + 1) * (cardW + gap) - 5
      const col = isLit ? InkColor.cinnabar : 0x9c7b38
      const alpha = isLit ? 0.94 : 0.48

      g.lineStyle(isLit ? 1.8 : 1.2, col, alpha)
      g.lineBetween(x1, midY, x2 - 4, midY)
      g.fillStyle(col, alpha)
      g.fillTriangle(x2, midY, x2 - 6, midY - 3.5, x2 - 6, midY + 3.5)
    }

    // 补全【金→水】闭环回环小箭（两端对称点亮，可点击直切首尾相生搭档）
    if (heroList.length >= 2 && this.rosterWrapContainer) {
      const firstHero = heroList[0] // 赵云[水]
      const lastHero = heroList[heroList.length - 1] // 马超[金]
      const wrapLit =
        this.selectedHeroId === firstHero.id || this.selectedHeroId === lastHero.id
      const wrapCol = wrapLit ? InkColor.cinnabar : 0x9c7b38
      const wrapAlpha = wrapLit ? 0.94 : 0.56
      const lastPal = WUXING_PALETTE[lastHero.wuXing]
      const firstPal = WUXING_PALETTE[firstHero.wuXing]
      const stripRight = (heroList.length - 1) * (cardW + gap) + cardW

      // 左端回环：金 ──▶ [赵云]
      g.lineStyle(wrapLit ? 1.7 : 1.1, wrapCol, wrapAlpha)
      g.lineBetween(-26, midY, -9, midY)
      g.fillStyle(wrapCol, wrapAlpha)
      g.fillTriangle(-5, midY, -11, midY - 3.5, -11, midY + 3.5)

      const leftChipG = this.add.graphics()
      leftChipG.fillStyle(wrapLit ? 0xfbf0e8 : lastPal.fill, 0.95)
      leftChipG.fillRoundedRect(-48, midY - 11, 22, 22, 4)
      leftChipG.lineStyle(wrapLit ? 1.4 : 1, wrapLit ? InkColor.cinnabar : lastPal.border, wrapLit ? 0.92 : 0.65)
      leftChipG.strokeRoundedRect(-48, midY - 11, 22, 22, 4)
      const leftChipTxt = inkText(this, -37, midY, lastPal.char, {
        size: 12,
        variant: 'calligraphy',
        color: wrapLit ? InkText.cinnabar : lastPal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const leftWrapHit = this.add.zone(-28, midY, 44, 28).setInteractive({ useHandCursor: true })
      leftWrapHit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        this.selectHero(lastHero.id)
      })
      this.rosterWrapContainer.add([leftChipG, leftChipTxt, leftWrapHit])

      // 右端回环：[马超] ──▶ 水
      g.lineStyle(wrapLit ? 1.7 : 1.1, wrapCol, wrapAlpha)
      g.lineBetween(stripRight + 5, midY, stripRight + 21, midY)
      g.fillStyle(wrapCol, wrapAlpha)
      g.fillTriangle(stripRight + 25, midY, stripRight + 19, midY - 3.5, stripRight + 19, midY + 3.5)

      const rightChipG = this.add.graphics()
      rightChipG.fillStyle(wrapLit ? 0xfbf0e8 : firstPal.fill, 0.95)
      rightChipG.fillRoundedRect(stripRight + 27, midY - 11, 22, 22, 4)
      rightChipG.lineStyle(wrapLit ? 1.4 : 1, wrapLit ? InkColor.cinnabar : firstPal.border, wrapLit ? 0.92 : 0.65)
      rightChipG.strokeRoundedRect(stripRight + 27, midY - 11, 22, 22, 4)
      const rightChipTxt = inkText(this, stripRight + 38, midY, firstPal.char, {
        size: 12,
        variant: 'calligraphy',
        color: wrapLit ? InkText.cinnabar : firstPal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const rightWrapHit = this.add
        .zone(stripRight + 28, midY, 44, 28)
        .setInteractive({ useHandCursor: true })
      rightWrapHit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        this.selectHero(firstHero.id)
      })
      this.rosterWrapContainer.add([rightChipG, rightChipTxt, rightWrapHit])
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

    // 极简朱砂红点提示（统一信号源：可升星 / 列传可领魂）
    const signals = this.getHeroActionSignals(hero)
    if (signals.hasRosterRedDot) {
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
    const isHeroChange = this.selectedHeroId !== heroId
    this.selectedHeroId = heroId
    if (isHeroChange) {
      this.previewSkillTier = null
    }
    this.updateCardSelection()
    this.updateDetailPanel(heroId, isHeroChange)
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

  private updateDetailPanel(heroId: string, animateEntrance: boolean = false): void {
    const hero = this.heroes.get(heroId)
    if (!hero || !this.detailPanel) return
    this.clearDetailTweens()
    this.hideHoverTooltip()
    if (animateEntrance) {
      this.clearUndoToast()
    }

    const panel = this.detailPanel
    panel.removeAll(true)

    const prevStats =
      this.lastDisplayedStats && this.lastDisplayedStats.heroId === hero.id
        ? this.lastDisplayedStats
        : null
    const nextStats = this.getEffectiveStatsWithEquipment(hero)

    // 左半幅：通透无框名将主画幅（直接呼吸于宋明山水之上，底边与右卷齐平于 y=654）
    this.renderOpenHeroStage(panel, hero, animateEntrance)

    // 右半幅：单一温润宣纸卷轴（三层极简墨线分区，底边与左栏齐平于 y=654）
    this.renderMinimalistWorkshopScroll(panel, hero, nextStats, prevStats)

    this.lastDisplayedStats = {
      heroId: hero.id,
      ...nextStats
    }
  }

  /**
   * 3A. 左半幅：通透无框名将展台（竖题书法名号 + 缓转八卦大立像 + 单向相生流 + 双枢卡 + 平衡双钮）
   */
  private renderOpenHeroStage(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    animateEntrance: boolean
  ): void {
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
    const signals = this.getHeroActionSignals(hero)

    // 画幅主体层（切将时轻微上浮淡入，赋予宋画呼吸感）
    const portraitLayer = this.add.container(0, 0)
    panel.add(portraitLayer)

    // 1. 左侧古画竖排书法题款（[五行印] + 竖写大名号 + 完整朱砂名号印）
    const titleX = 126
    const sealG = this.add.graphics()
    sealG.fillStyle(pal.color, 0.94)
    sealG.fillRoundedRect(titleX - 13, 182, 26, 26, 4)
    sealG.lineStyle(1, 0xf8f3e6, 0.72)
    sealG.strokeRoundedRect(titleX - 10.5, 184.5, 21, 21, 2)
    portraitLayer.add(sealG)
    portraitLayer.add(
      inkText(this, titleX, 195, pal.char, {
        size: 14,
        variant: 'calligraphy',
        color: '#fdfaf3',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const verticalName = Array.from(hero.name).join('\n')
    portraitLayer.add(
      inkText(this, titleX, 268, verticalName, {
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
    const tSealTxt = inkText(this, titleX, 344, shortTitle, {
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
    tSealG.fillRoundedRect(Math.round(titleX - tSealW / 2), 334, tSealW, 20, 3)
    tSealG.lineStyle(1.1, InkColor.cinnabar, 0.78)
    tSealG.strokeRoundedRect(Math.round(titleX - tSealW / 2), 334, tSealW, 20, 3)
    portraitLayer.add([tSealG, tSealTxt])

    // 2. 大画幅水墨立像（178×178）+ 完整包容四角、匀速缓转的淡墨八卦光轮（零方压圆裁切）
    const pedCx = 344
    const pedCy = 274
    const pedR = 126

    const auraFill = this.add.graphics()
    auraFill.fillStyle(pal.fill, 0.3)
    auraFill.fillCircle(pedCx, pedCy, pedR)
    portraitLayer.add(auraFill)

    const baguaSpin = this.add.container(pedCx, pedCy)
    const pedG = this.add.graphics()
    pedG.lineStyle(1.2, pal.border, 0.48)
    pedG.strokeCircle(0, 0, pedR)
    pedG.lineStyle(0.9, 0xa0782f, 0.38)
    pedG.strokeCircle(0, 0, pedR - 7)
    for (let i = 0; i < 8; i++) {
      const rad = Phaser.Math.DegToRad(i * 45)
      pedG.lineStyle(1.1, i % 2 === 0 ? pal.border : 0xa0782f, 0.52)
      pedG.lineBetween(
        Math.cos(rad) * (pedR - 7),
        Math.sin(rad) * (pedR - 7),
        Math.cos(rad) * (pedR + 4),
        Math.sin(rad) * (pedR + 4)
      )
      const dotRad = Phaser.Math.DegToRad(i * 45 + 22.5)
      pedG.fillStyle(0xa0782f, 0.5)
      pedG.fillCircle(Math.cos(dotRad) * (pedR - 3.5), Math.sin(dotRad) * (pedR - 3.5), 1.6)
    }
    baguaSpin.add(pedG)
    portraitLayer.add(baguaSpin)

    this.detailTweens.push(
      this.tweens.add({
        targets: baguaSpin,
        angle: 360,
        duration: 48000,
        repeat: -1,
        ease: 'Linear'
      })
    )

    const portraitSize = 178
    const halfP = Math.round(portraitSize / 2)
    const frameG = this.add.graphics()
    frameG.fillStyle(InkColor.inkStrong, 0.14)
    frameG.fillRoundedRect(pedCx - halfP + 4, pedCy - halfP + 6, portraitSize, portraitSize, 10)
    frameG.fillStyle(0x1f1b16, 0.94)
    frameG.fillRoundedRect(pedCx - halfP - 2, pedCy - halfP - 2, portraitSize + 4, portraitSize + 4, 10)
    portraitLayer.add(frameG)

    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      const pImg = this.add
        .image(pedCx, pedCy, imageKey)
        .setDisplaySize(portraitSize, portraitSize)
      if (!hero.isUnlocked) pImg.setAlpha(0.52)
      portraitLayer.add(pImg)
    }

    const borderG = this.add.graphics()
    borderG.lineStyle(2, pal.border, 0.92)
    borderG.strokeRoundedRect(
      pedCx - halfP - 2,
      pedCy - halfP - 2,
      portraitSize + 4,
      portraitSize + 4,
      10
    )
    drawCornerBrackets(
      borderG,
      pedCx - halfP - 6,
      pedCy - halfP - 6,
      portraitSize + 12,
      portraitSize + 12,
      11,
      0xa0782f,
      0.86
    )
    portraitLayer.add(borderG)

    // 若未解锁，在立像底角钤一枚精雅破关解封签
    if (!hero.isUnlocked) {
      const cond = getHeroUnlockCondition(hero.id)
      const lockBadgeW = 158
      const lockG = this.add.graphics()
      lockG.fillStyle(0x2a231c, 0.9)
      lockG.fillRoundedRect(Math.round(pedCx - lockBadgeW / 2), pedCy + halfP - 26, lockBadgeW, 22, 4)
      lockG.lineStyle(1, 0xd4af37, 0.72)
      lockG.strokeRoundedRect(Math.round(pedCx - lockBadgeW / 2), pedCy + halfP - 26, lockBadgeW, 22, 4)
      portraitLayer.add([
        lockG,
        inkText(
          this,
          pedCx,
          pedCy + halfP - 15,
          cond ? `破${cond.scrollTitle.slice(0, 2)}败${cond.bossName}解封` : '破关解封此将',
          { size: 12, color: '#f8f0dc', bold: true, originX: 0.5, originY: 0.5 }
        )
      ])
    }

    if (animateEntrance) {
      portraitLayer.setAlpha(0.35)
      portraitLayer.setY(4)
      this.detailTweens.push(
        this.tweens.add({
          targets: portraitLayer,
          alpha: 1,
          y: 0,
          duration: 160,
          ease: 'Cubic.easeOut'
        })
      )
    }

    // 3. 立像下方：塔防克制定位 + 军费 + 单向五行相生流（[上家] ─反应→ (本将) ─反应→ [下家]）
    const stageCx = 304
    panel.add(
      inkText(
        this,
        stageCx,
        420,
        `${HERO_ROLE_SLOGAN[hero.id] || WUXING_COUNTER_SHORT[hero.wuXing]}  ·  军费 ${actualCost}`,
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
      const flowY = 460
      const pillW = 102
      const pillH = 28
      const leftPillX = 100
      const rightPillX = 406
      const centerR = 14

      // 绘制连续单向相生流箭（上家 ──反应──▶ 本将 ──反应──▶ 下家），悬停反应印浮现单行释义
      const flowG = this.add.graphics()
      const drawFlowArrow = (x1: number, x2: number, reaction: string, accent: number) => {
        flowG.lineStyle(1.3, accent, 0.72)
        flowG.lineBetween(x1, flowY, x2 - 6, flowY)
        flowG.fillStyle(accent, 0.88)
        flowG.fillTriangle(x2, flowY, x2 - 7, flowY - 3.5, x2 - 7, flowY + 3.5)

        const midX = Math.round((x1 + x2 - 4) / 2)
        const tagW = 40
        const pillG = this.add.graphics()
        const drawPill = (hovered: boolean) => {
          pillG.clear()
          pillG.fillStyle(hovered ? 0xfbeee6 : 0xf8f4ea, 0.98)
          pillG.fillRoundedRect(midX - tagW / 2, flowY - 10, tagW, 20, 10)
          pillG.lineStyle(hovered ? 1.3 : 0.9, hovered ? InkColor.cinnabar : accent, hovered ? 0.92 : 0.58)
          pillG.strokeRoundedRect(midX - tagW / 2, flowY - 10, tagW, 20, 10)
        }
        drawPill(false)
        const rTxt = inkText(this, midX, flowY, reaction, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const rHit = this.add
          .zone(midX, flowY, tagW + 8, 26)
          .setInteractive({ useHandCursor: true })
        rHit.on('pointerover', () => {
          drawPill(true)
          rTxt.setColor(InkText.cinnabar)
          const meta = REACTION_TOOLTIP_MAP[reaction]
          if (meta) {
            this.scheduleHoverTooltip(midX, flowY - 12, meta.title, [meta.desc], accent)
          }
        })
        rHit.on('pointerout', () => {
          drawPill(false)
          rTxt.setColor('#484236')
          this.hideHoverTooltip()
        })
        panel.add([pillG, rTxt, rHit])
      }

      panel.add(flowG)
      drawFlowArrow(leftPillX + pillW + 3, stageCx - centerR - 4, syn.fromReaction, WUXING_PALETTE[syn.fromWx].border)
      drawFlowArrow(stageCx + centerR + 4, rightPillX - 3, syn.toReaction, pal.border)

      // 中心本将五行锚印
      const selfSealG = this.add.graphics()
      selfSealG.fillStyle(pal.color, 0.96)
      selfSealG.fillCircle(stageCx, flowY, centerR)
      selfSealG.lineStyle(1.4, 0xfbf7ee, 0.86)
      selfSealG.strokeCircle(stageCx, flowY, centerR - 2.5)
      panel.add([
        selfSealG,
        inkText(this, stageCx, flowY, pal.char, {
          size: 13,
          variant: 'calligraphy',
          color: '#fdfaf3',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      ])

      const drawPartnerPill = (px: number, targetId: string, wx: WuXing, name: string) => {
        const tPal = WUXING_PALETTE[wx]
        const pC = this.add.container(px, flowY - Math.round(pillH / 2))
        const pG = this.add.graphics()
        const draw = (hovered: boolean) => {
          pG.clear()
          pG.fillStyle(hovered ? 0xfffdf8 : 0xf7f2e7, 0.96)
          pG.fillRoundedRect(0, 0, pillW, pillH, 14)
          pG.lineStyle(hovered ? 1.4 : 1.1, hovered ? tPal.border : InkColor.inkFaint, hovered ? 0.94 : 0.42)
          pG.strokeRoundedRect(0, 0, pillW, pillH, 14)
        }
        draw(false)
        pC.add([
          pG,
          inkText(this, Math.round(pillW / 2), Math.round(pillH / 2), `${tPal.char} · ${name}`, {
            size: 12,
            color: tPal.hex,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        ])
        const pHit = this.add
          .zone(Math.round(pillW / 2), Math.round(pillH / 2), pillW, pillH)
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

      drawPartnerPill(leftPillX, syn.fromHeroId, syn.fromWx, syn.fromName)
      drawPartnerPill(rightPillX, syn.toHeroId, syn.toWx, syn.toName)
    }

    // 4. 养成双枢卡（将星命盘 ｜ 武道十境，200×88，红点与顶栏 100% 闭环）
    const dualW = 200
    const dualH = 88
    const dualGap = 14
    const dualLeft = Math.round(stageCx - (dualW * 2 + dualGap) / 2) // 97
    const dualY = 502

    // 左卡：将星命盘（同步响应 可升星 & 列传可领魂，根除幽灵红点）
    const starAlert = signals.canUpgradeStar || signals.claimableBio > 0
    const starStatusLabel = signals.canUpgradeStar
      ? '可升星 ▸'
      : signals.claimableBio > 0
        ? '列传可领 ▸'
        : hero.star < 5
          ? `魂 ${signals.soulStones}/${signals.requiredStarCost} ▸`
          : '圆满 ▸'

    const starCard = this.add.container(dualLeft, dualY)
    const starG = this.add.graphics()
    const drawStar = (hovered: boolean) => {
      starG.clear()
      starG.fillStyle(hovered ? 0xfffdf8 : starAlert ? 0xfbf2e8 : 0xf9f5eb, 0.96)
      starG.fillRoundedRect(0, 0, dualW, dualH, 6)
      starG.lineStyle(
        hovered || starAlert ? 1.5 : 1.1,
        starAlert || hovered ? InkColor.cinnabar : 0x9c7b38,
        starAlert || hovered ? 0.92 : 0.48
      )
      starG.strokeRoundedRect(0, 0, dualW, dualH, 6)
      if (starAlert) {
        starG.fillStyle(InkColor.cinnabar, 0.96)
        starG.fillCircle(dualW - 8, 8, 4)
        starG.lineStyle(1, 0xfbf7ee, 0.92)
        starG.strokeCircle(dualW - 8, 8, 4)
      }
    }
    drawStar(false)
    starCard.add([
      starG,
      inkText(this, 14, 22, '将星命盘', { size: 12, color: '#78520e', bold: true, originX: 0, originY: 0.5 }),
      inkText(this, dualW - 16, 22, starStatusLabel, {
        size: 12,
        color: starAlert ? InkText.cinnabar : '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      }),
      inkText(this, 14, 58, `${hero.star}★`, {
        size: 24,
        variant: 'body',
        color: starAlert ? InkText.cinnabar : '#8a6114',
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      inkText(this, dualW - 14, 60, `附着 ${attachPct}%`, {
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
      // 若当前仅有列传试炼可领，直落列传切页一步领取
      const targetTabIdx = !signals.canUpgradeStar && signals.claimableBio > 0 ? 5 : undefined
      this.showStarDestinyDetailDialog(hero, targetTabIdx)
    })
    starCard.add(starHit)
    panel.add(starCard)

    // 右卡：武道十境（可冲穴时亮松烟绿轻提示）
    const realmCard = this.add.container(dualLeft + dualW + dualGap, dualY)
    const realmG = this.add.graphics()
    const drawRealm = (hovered: boolean) => {
      realmG.clear()
      realmG.fillStyle(hovered ? 0xfffdf8 : signals.canLevelUp ? 0xf1f6ec : 0xf9f5eb, 0.96)
      realmG.fillRoundedRect(0, 0, dualW, dualH, 6)
      realmG.lineStyle(
        hovered || signals.canLevelUp ? 1.4 : 1.1,
        hovered ? 0x295b7a : signals.canLevelUp ? 0x2c5929 : InkColor.inkFaint,
        hovered || signals.canLevelUp ? 0.9 : 0.42
      )
      realmG.strokeRoundedRect(0, 0, dualW, dualH, 6)
      if (signals.canLevelUp) {
        realmG.fillStyle(0x2c5929, 0.95)
        realmG.fillCircle(dualW - 8, 8, 4)
        realmG.lineStyle(1, 0xfbf7ee, 0.92)
        realmG.strokeCircle(dualW - 8, 8, 4)
      }
    }
    drawRealm(false)
    realmCard.add([
      realmG,
      inkText(this, 14, 22, '武道十境', { size: 12, color: '#1d4663', bold: true, originX: 0, originY: 0.5 }),
      inkText(this, dualW - 16, 22, signals.canLevelUp ? '可冲穴 ▸' : '经脉冲穴 ▸', {
        size: 12,
        color: signals.canLevelUp ? '#2c5929' : '#1d4663',
        bold: true,
        originX: 1,
        originY: 0.5
      }),
      inkText(this, 14, 58, `Lv.${hero.level}`, {
        size: 22,
        variant: 'body',
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      inkText(this, dualW - 14, 60, `${realmName} · +${lvBonusPct}%`, {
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

    // 5. 底部并排双钮（y=616..654，与右卷底边 y=654 像素齐平；克制 CTA 层级，不喧宾夺主）
    const actBtnY = 635
    panel.add(
      this.createStyledPillButton(
        dualLeft + Math.round(dualW / 2),
        actBtnY,
        dualW,
        38,
        '◆ 演武沙盒',
        {
          active: false,
          accent: InkColor.inkStrong,
          textHex: '#1f1b16',
          fontSize: 13,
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
          active: !hero.isUnlocked,
          accent: !hero.isUnlocked ? InkColor.cinnabar : 0x8f6b18,
          textHex: !hero.isUnlocked ? '#fbf7ee' : '#78520e',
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
   * 3B. 右半幅：极简宋明宣纸器物卷轴（644×506，底边 y=654 与左栏严格齐平）
   */
  private renderMinimalistWorkshopScroll(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    stats: {
      attack: number
      attackSpeed: number
      attackRange: number
      critRate: number
      critDamage: number
    },
    prevStats: {
      attack: number
      attackSpeed: number
      attackRange: number
      critRate: number
      critDamage: number
    } | null
  ): void {
    const px = HeroListScene.RIGHT_PANEL_X // 572
    const py = HeroListScene.STAGE_TOP_Y // 148
    const pw = HeroListScene.RIGHT_PANEL_W // 644
    const ph = HeroListScene.RIGHT_PANEL_H // 506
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

    // 两条柔和宣纸墨线分隔三层：实战属性 (0..104) | 佩兵·器灵匣 (104..234) | 战法三绝 (234..506)
    bg.lineStyle(1, InkColor.inkFaint, 0.18)
    bg.lineBetween(padX, 104, pw - padX, 104)
    bg.lineBetween(padX, 234, pw - padX, 234)
    scroll.add(bg)

    // ===== Band 1：实战属性（紧致 104px 带：期望秒伤 + 五维全列直点体检 + 射程 160px 标尺） =====
    const expectedDps = calcHeroExpectedDps(stats)
    const band1Title = inkText(this, padX, 20, '实战属性', {
      size: 14,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    scroll.add(band1Title)
    const dpsX = Math.round(padX + band1Title.width + 10)
    const dpsTxt = inkText(this, dpsX, 20, `·  期望秒伤 ${expectedDps}`, {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const dpsHit = this.add
      .rectangle(Math.round(dpsX + dpsTxt.width / 2), 20, Math.round(dpsTxt.width + 12), 24, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
    dpsHit.on('pointerover', () => {
      dpsTxt.setColor('#78520e')
      this.scheduleHoverTooltip(
        px + Math.round(dpsX + dpsTxt.width / 2),
        py + 20,
        `期望秒伤 ${expectedDps}`,
        [
          '公式：攻击 × 攻速 × (1 + 暴率 × 暴伤)',
          '局外攻击/攻速总增益封顶 ≤ +50%，战局核心靠局内相生连携'
        ],
        0xa0782f
      )
    })
    dpsHit.on('pointerout', () => {
      dpsTxt.setColor('#484236')
      this.hideHoverTooltip()
    })
    dpsHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.18)
      this.hideHoverTooltip()
      this.showStatBreakdownDialog(hero)
    })
    scroll.add([dpsTxt, dpsHit])
    scroll.add(
      this.createTextLink(pw - padX, 20, '属性构成 ▸', '#78520e', () => {
        this.hideHoverTooltip()
        this.showStatBreakdownDialog(hero)
      })
    )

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
    const rangeTier = stats.attackRange >= 200 ? '远' : stats.attackRange >= 145 ? '中' : '近'
    const sigStats = HERO_SIGNATURE_STATS[hero.id] || []

    const statItems: Array<{
      key: 'attack' | 'attackSpeed' | 'attackRange' | 'critRate' | 'critDamage'
      topLabel: string
      hasGain: boolean
      val: string
      color: string
      deltaText: string
      deltaPositive: boolean
    }> = [
      {
        key: 'attack',
        topLabel: atkGain > 0 ? `攻击 +${atkGain}%` : '攻击',
        hasGain: atkGain > 0,
        val: `${stats.attack}`,
        color: '#1f1b16',
        deltaText:
          prevStats && stats.attack !== prevStats.attack
            ? `${stats.attack > prevStats.attack ? '+' : ''}${stats.attack - prevStats.attack}`
            : '',
        deltaPositive: Boolean(prevStats && stats.attack > prevStats.attack)
      },
      {
        key: 'attackSpeed',
        topLabel: spdGain > 0 ? `攻速 +${spdGain}%` : '攻速',
        hasGain: spdGain > 0,
        val: `${stats.attackSpeed.toFixed(2)}/s`,
        color: '#1f1b16',
        deltaText:
          prevStats && Math.abs(stats.attackSpeed - prevStats.attackSpeed) >= 0.01
            ? `${stats.attackSpeed > prevStats.attackSpeed ? '+' : ''}${(stats.attackSpeed - prevStats.attackSpeed).toFixed(2)}`
            : '',
        deltaPositive: Boolean(prevStats && stats.attackSpeed > prevStats.attackSpeed)
      },
      {
        key: 'attackRange',
        topLabel: rngGain > 0 ? `射程 +${rngGain}%` : `射程 · ${rangeTier}`,
        hasGain: rngGain > 0,
        val: `${stats.attackRange}`,
        color: '#1f1b16',
        deltaText:
          prevStats && stats.attackRange !== prevStats.attackRange
            ? `${stats.attackRange > prevStats.attackRange ? '+' : ''}${stats.attackRange - prevStats.attackRange}`
            : '',
        deltaPositive: Boolean(prevStats && stats.attackRange > prevStats.attackRange)
      },
      {
        key: 'critRate',
        topLabel: critGain > 0 ? `暴率 +${critGain}%` : '暴率',
        hasGain: critGain > 0,
        val: `${Math.round(stats.critRate * 100)}%`,
        color: InkText.cinnabar,
        deltaText:
          prevStats && Math.round(stats.critRate * 100) !== Math.round(prevStats.critRate * 100)
            ? `${stats.critRate > prevStats.critRate ? '+' : ''}${Math.round(stats.critRate * 100) - Math.round(prevStats.critRate * 100)}%`
            : '',
        deltaPositive: Boolean(prevStats && stats.critRate > prevStats.critRate)
      },
      {
        key: 'critDamage',
        topLabel: cdmgGain > 0 ? `暴伤 +${cdmgGain}%` : '暴伤',
        hasGain: cdmgGain > 0,
        val: `+${Math.round(stats.critDamage * 100)}%`,
        color: '#78520e',
        deltaText:
          prevStats && Math.round(stats.critDamage * 100) !== Math.round(prevStats.critDamage * 100)
            ? `${stats.critDamage > prevStats.critDamage ? '+' : ''}${Math.round(stats.critDamage * 100) - Math.round(prevStats.critDamage * 100)}%`
            : '',
        deltaPositive: Boolean(prevStats && stats.critDamage > prevStats.critDamage)
      }
    ]

    const colW = Math.floor(innerW / 5) // 120px
    const statG = this.add.graphics()
    scroll.add(statG)

    statItems.forEach((sc, idx) => {
      const sx = padX + idx * colW
      const isSig = sigStats.includes(sc.key)
      if (isSig) {
        statG.fillStyle(pal.fill, 0.45)
        statG.fillRoundedRect(sx + 6, 38, colW - 12, 56, 6)
        statG.fillStyle(pal.color, 0.72)
        statG.fillRoundedRect(sx + 30, 92, colW - 60, 2, 1)
      }
      if (idx > 0) {
        statG.lineStyle(1, InkColor.inkFaint, 0.14)
        statG.lineBetween(sx, 44, sx, 88)
      }
      const cxS = Math.round(sx + colW / 2)
      scroll.add(
        inkText(this, cxS, 50, sc.topLabel, {
          size: 12,
          color: sc.hasGain ? '#2c5929' : isSig ? pal.hex : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      scroll.add(
        inkText(this, cxS, 75, sc.val, {
          size: 20,
          variant: 'body',
          color: sc.color,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      // 五维属性卡全列均可悬停高亮并直点进入对应维度的【属性构成】体检；射程列额外保留 160px 阵脉同心圆浮签
      const colHoverG = this.add.graphics()
      scroll.add(colHoverG)
      const colHit = this.add
        .rectangle(cxS, 66, colW - 10, 56, 0x000000, 0.001)
        .setInteractive({ useHandCursor: true })
      colHit.on('pointerover', () => {
        colHoverG.clear()
        colHoverG.lineStyle(1.2, pal.border, 0.72)
        colHoverG.strokeRoundedRect(sx + 6, 38, colW - 12, 56, 6)
        if (sc.key === 'attackRange') {
          this.scheduleRangeScaleTooltip(px + cxS, py + 76, hero, stats.attackRange)
        }
      })
      colHit.on('pointerout', () => {
        colHoverG.clear()
        if (sc.key === 'attackRange') {
          this.hideHoverTooltip()
        }
      })
      colHit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        this.hideHoverTooltip()
        this.showStatBreakdownDialog(hero, idx)
      })
      scroll.add(colHit)

      // 装备/升星/冲穴后属性值变动即时飘字反馈
      if (sc.deltaText) {
        const deltaTxt = inkText(this, cxS, 40, sc.deltaText, {
          size: 12,
          color: sc.deltaPositive ? '#2c5929' : InkText.cinnabar,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        scroll.add(deltaTxt)
        this.detailTweens.push(
          this.tweens.add({
            targets: deltaTxt,
            y: 28,
            alpha: 0,
            duration: 820,
            ease: 'Cubic.easeOut',
            onComplete: () => deltaTxt.destroy()
          })
        )
      }
    })

    // ===== Band 2：佩兵 · 器灵匣（紧凑横排 84px：左「制式兵械」｜ 右「本命神兵 + 内嵌双灵石槽」一体匣） =====
    scroll.add(
      inkText(this, padX, 122, '佩兵 · 神兵灵石', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    const autoPlan = this.previewAutoEquipPlan(hero)
    if (autoPlan.items.length > 0) {
      const autoLinkX = pw - padX - 88
      const autoLink = this.createTextLink(autoLinkX, 122, '一键配优', '#2c5929', () => {
        this.hideHoverTooltip()
        this.autoEquipBestForHero(hero)
      })
      const autoHitZone = autoLink.list[1] as Phaser.GameObjects.Zone | undefined
      if (autoHitZone) {
        autoHitZone.on('pointerover', () => {
          const dpsLine =
            autoPlan.dpsDelta > 0
              ? `预计期望秒伤 +${autoPlan.dpsDelta}（${autoPlan.beforeDps} → ${autoPlan.afterDps}）`
              : `预计期望秒伤 ${autoPlan.afterDps}`
          this.scheduleHoverTooltip(
            px + autoLinkX - 24,
            py + 122,
            `一键配优 · 将佩带 ${autoPlan.items.length} 项`,
            [`器物：${autoPlan.items.join('、')}`, dpsLine],
            0x2c5929
          )
        })
        autoHitZone.on('pointerout', () => this.hideHoverTooltip())
      }
      scroll.add(autoLink)
    }
    scroll.add(
      this.createTextLink(pw - padX, 122, '神兵工坊 ▸', '#78520e', () => {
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
    const isExclusiveEquipped = Boolean(
      artifact && this.equipmentManager.isExclusiveForHero(artifact.instanceId, hero.id, hero.name)
    )
    const hasSameRes = Boolean(isExclusiveEquipped && hero.star >= 2 && evo?.sameGem)
    const hasGenRes = Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.generatingGem)

    const equipRowY = 138
    const equipRowH = 84
    const weaponW = 186
    const reliquaryX = 222
    const reliquaryW = pw - padX - reliquaryX // 402

    // 兵械与本命器灵匣之间的雅致竖线
    const sepG = this.add.graphics()
    sepG.lineStyle(1, InkColor.inkFaint, 0.22)
    sepG.lineBetween(214, equipRowY + 10, 214, equipRowY + equipRowH - 10)
    scroll.add(sepG)

    // 左格：制式兵械紧凑横排卡 (186×84)
    this.renderCompactWeaponSlot(scroll, hero, heroEquip.weapon, padX, equipRowY, weaponW, equipRowH)

    // 右匣：本命神兵 + 内嵌 2★同源 / 4★相生 双灵石槽一体器灵匣 (402×84)
    this.renderUnifiedArtifactReliquary(
      scroll,
      hero,
      artifact,
      artDetail,
      isExclusiveEquipped,
      reqWuXing,
      genWuXing,
      evo?.sameGem || null,
      evo?.generatingGem || null,
      hasSameRes,
      hasGenRes,
      reliquaryX,
      equipRowY,
      reliquaryW,
      equipRowH
    )

    // ===== Band 3：战法三绝（扩容至 272px：4 阶就地预览 + 三枚 192×212 富信息战术展卡） =====
    const activeSkill = getSkill(hero.activeSkillId) as any
    const passiveSkill = getSkill(hero.passiveSkillId) as any
    const cfg = getHeroConfig(hero.id)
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
    const previewTier: 1 | 2 | 3 | 4 = this.previewSkillTier ?? currentStage

    const band3Title = inkText(this, padX, 254, '战法三绝', {
      size: 14,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    scroll.add(band3Title)

    // 当前战法阶位微标（紧跟标题，直观提示当前实战处于第几阶）
    const stageRoman = ['', 'Ⅰ·原始', 'Ⅱ·神兵', 'Ⅲ·共鸣', 'Ⅳ·法相'][currentStage]
    const stageTagTxt = inkText(this, Math.round(padX + band3Title.width + 14), 254, `当前阶${stageRoman}`, {
      size: 12,
      color: currentStage >= 2 ? InkText.cinnabar : '#484236',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const stTagG = this.add.graphics()
    const stTagW = Math.round(stageTagTxt.width + 12)
    stTagG.fillStyle(currentStage >= 2 ? 0xfbeee6 : 0xefe9db, 0.96)
    stTagG.fillRoundedRect(Math.round(padX + band3Title.width + 8), 244, stTagW, 20, 4)
    stTagG.lineStyle(0.9, currentStage >= 2 ? InkColor.cinnabar : InkColor.inkFaint, 0.45)
    stTagG.strokeRoundedRect(Math.round(padX + band3Title.width + 8), 244, stTagW, 20, 4)
    scroll.add([stTagG, stageTagTxt])

    // 可点击 4 阶觉醒就地预览步进条（点任一阶直切左卡预览，实体矩形热区确保首击命中）
    const tiers: Array<{ tier: 1 | 2 | 3 | 4; label: string; unlocked: boolean; focus: SkillDetailFocus }> = [
      { tier: 1, label: '①战法', unlocked: true, focus: 'active' },
      { tier: 2, label: '②神兵', unlocked: isExclusiveEquipped, focus: 'active' },
      { tier: 3, label: '③共鸣', unlocked: hasGemResonance, focus: hasGenRes ? 'genResonance' : 'sameResonance' },
      { tier: 4, label: '④法相', unlocked: ultUnlocked, focus: 'ultimate' }
    ]
    let tierCursorR = pw - padX
    for (let i = tiers.length - 1; i >= 0; i--) {
      const t = tiers[i]
      const isSelectedTier = t.tier === previewTier
      const isActualStage = t.tier === currentStage
      const tTxt = inkText(this, 0, 254, t.label, {
        size: 12,
        color: isSelectedTier ? InkText.cinnabar : t.unlocked ? '#1f1b16' : '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const pillPad = 7
      const tw = Math.round(tTxt.width)
      const pillW = tw + pillPad * 2
      const pillL = tierCursorR - pillW
      tTxt.setX(tierCursorR - pillPad)

      const tBg = this.add.graphics()
      const drawTierPill = (hovered: boolean) => {
        tBg.clear()
        if (isSelectedTier) {
          tBg.fillStyle(0xfbeee6, 0.98)
          tBg.fillRoundedRect(pillL, 243, pillW, 22, 11)
          tBg.lineStyle(1.1, InkColor.cinnabar, 0.82)
          tBg.strokeRoundedRect(pillL, 243, pillW, 22, 11)
        } else if (hovered) {
          tBg.fillStyle(0xf2ece0, 0.96)
          tBg.fillRoundedRect(pillL, 243, pillW, 22, 11)
          tBg.lineStyle(1, InkColor.inkFaint, 0.55)
          tBg.strokeRoundedRect(pillL, 243, pillW, 22, 11)
        } else if (isActualStage) {
          tBg.lineStyle(1.5, 0xa0782f, 0.85)
          tBg.lineBetween(pillL + 6, 265, tierCursorR - 6, 265)
        }
      }
      drawTierPill(false)

      const tHit = this.add
        .rectangle(Math.round(pillL + pillW / 2), 254, pillW + 4, 24, 0x000000, 0.001)
        .setInteractive({ useHandCursor: true })
      tHit.on('pointerover', () => drawTierPill(true))
      tHit.on('pointerout', () => drawTierPill(false))
      tHit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        this.previewSkillTier = t.tier
        this.updateDetailPanel(hero.id, false)
      })
      scroll.add([tBg, tTxt, tHit])
      tierCursorR = pillL - 12
      if (i > 0) {
        scroll.add(
          inkText(this, tierCursorR + 6, 254, '›', {
            size: 12,
            color: '#484236',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }
    }

    // 三枚富信息战法展卡（3 × 192×212：方印名号 + 五行战术标签 + 3~4 行完整机制 + 实时生效/解锁底条）
    const skillGap = 14
    const skillW = Math.floor((innerW - skillGap * 2) / 3) // 192
    const skillH = 212
    const skillY = 278

    const rawCd = Number(activeSkill?.cooldown || 8)
    const cdSec = rawCd >= 100 ? Number((rawCd / 1000).toFixed(1)) : rawCd
    const shortSet = HERO_SKILL_SHORT[hero.id]
    const attachPct = Math.round(getStarAttachmentRate(hero.star) * 100)
    const activeSummary = shortSet
      ? previewTier === 4
        ? shortSet.activeUlt
        : previewTier === 3
          ? shortSet.activeRes
          : previewTier === 2
            ? shortSet.activeEvo
            : shortSet.activeRaw
      : '释放本命五行战法，对敌军施加专属元素印记并触发相生化学反应。'
    const previewTierObj = tiers.find((t) => t.tier === previewTier) || tiers[0]

    let activeFooterText = '✓ 当前生效'
    let activeFooterColor = '#2c5929'
    if (previewTier > currentStage) {
      activeFooterColor = InkText.cinnabar
      if (previewTier === 2) {
        activeFooterText = '缺：本命神兵'
      } else if (previewTier === 3) {
        activeFooterText = !isExclusiveEquipped
          ? '缺：神兵+灵石'
          : hero.star < 2
            ? '缺：2★+同源石'
            : '缺：同源/相生石'
      } else {
        activeFooterText = '缺：5★+双Lv.5'
      }
    } else if (previewTier < currentStage) {
      activeFooterText = `预览 ${previewTierObj.label}`
      activeFooterColor = '#78520e'
    }

    const activeTags: Array<{ label: string; fill: number; stroke: number; color: string }> = [
      {
        label: shortSet?.statusTag || `${pal.char}系印记`,
        fill: pal.fill,
        stroke: pal.border,
        color: pal.hex
      },
      previewTier === 1
        ? {
            label: shortSet?.reactionTag || '相生爆发',
            fill: 0xfbeee6,
            stroke: InkColor.cinnabar,
            color: InkText.cinnabar
          }
        : previewTier === 2
          ? {
              label: '神兵质变',
              fill: 0xf6eed8,
              stroke: 0xa0782f,
              color: '#78520e'
            }
          : previewTier === 3
            ? {
                label: '双石共鸣',
                fill: 0xf6eed8,
                stroke: 0xa0782f,
                color: '#78520e'
              }
            : {
                label: '圣兽法相',
                fill: 0xfbeee6,
                stroke: InkColor.cinnabar,
                color: InkText.cinnabar
              }
    ]

    const passiveSummary = shortSet?.passive || '常驻五行战斗增益，强化普攻与元素附着节奏。'
    const traitSummary = shortSet?.trait3 || '晋升 3★ 命星觉醒专属核心联动特质。'
    const traitName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '')

    this.renderRichSkillCard(scroll, {
      x: padX,
      y: skillY,
      w: skillW,
      h: skillH,
      sealChar: '主',
      accent: InkColor.cinnabar,
      titleColor: InkText.cinnabar,
      name: activeSkill?.name || '主动战法',
      badge: `CD ${cdSec}s`,
      badgeColor: '#484236',
      tags: activeTags,
      summary: activeSummary,
      footerText: activeFooterText,
      footerColor: activeFooterColor,
      dimmed: previewTier > currentStage,
      onClick: () => this.showSkillDetailDialog(hero, previewTierObj.focus)
    })

    this.renderRichSkillCard(scroll, {
      x: padX + skillW + skillGap,
      y: skillY,
      w: skillW,
      h: skillH,
      sealChar: '被',
      accent: pal.color,
      titleColor: pal.hex,
      name: passiveSkill?.name || '基础被动',
      badge: '常驻',
      badgeColor: pal.hex,
      tags: [
        {
          label: shortSet?.passiveTag || '常驻强化',
          fill: pal.fill,
          stroke: pal.border,
          color: pal.hex
        },
        {
          label: `附着 ${attachPct}%`,
          fill: 0xf3ede0,
          stroke: InkColor.inkFaint,
          color: '#383228'
        }
      ],
      summary: passiveSummary,
      footerText: `普攻附着率 ${attachPct}%`,
      footerColor: '#484236',
      onClick: () => this.showSkillDetailDialog(hero, 'passive')
    })

    this.renderRichSkillCard(scroll, {
      x: padX + (skillW + skillGap) * 2,
      y: skillY,
      w: skillW,
      h: skillH,
      sealChar: '特',
      accent: 0x6b4c7a,
      titleColor: '#4f3566',
      name: traitName,
      badge: hasStar3Trait ? '3★已醒' : '3★解锁',
      badgeColor: hasStar3Trait ? '#2c5929' : '#4f3566',
      tags: [
        {
          label: shortSet?.traitTag || '机制联动',
          fill: 0xf1eaf6,
          stroke: 0x6b4c7a,
          color: '#4f3566'
        },
        {
          label: hasStar3Trait ? '✓ 已激活' : '天玑命星',
          fill: hasStar3Trait ? 0xe9f3e7 : 0xf3ede0,
          stroke: hasStar3Trait ? 0x2c5929 : InkColor.inkFaint,
          color: hasStar3Trait ? '#2c5929' : '#484236'
        }
      ],
      summary: traitSummary,
      footerText: hasStar3Trait ? '✓ 3★已觉醒' : '升至 3★ 觉醒',
      footerColor: hasStar3Trait ? '#2c5929' : '#4f3566',
      dimmed: !hasStar3Trait,
      onClick: () => this.showSkillDetailDialog(hero, 'trait3')
    })
  }

  private previewAutoEquipPlan(hero: Hero): {
    items: string[]
    beforeDps: number
    afterDps: number
    dpsDelta: number
  } {
    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const beforeStats = simulateHeroStatsWithEquipment(
      this.equipmentManager,
      hero,
      heroEquip.weapon,
      heroEquip.artifact
    )
    if (!hero.isUnlocked) {
      return { items: [], beforeDps: beforeStats.expectedDps, afterDps: beforeStats.expectedDps, dpsDelta: 0 }
    }

    const rarityRank: Record<string, number> = {
      mythic: 5,
      legendary: 4,
      epic: 3,
      rare: 2,
      common: 1
    }
    const items: string[] = []
    let simWeapon = heroEquip.weapon
    let simArtifact = heroEquip.artifact

    if (!simWeapon) {
      const bestWeapon = this.equipmentManager
        .getUnequippedEquipment()
        .filter((e) => e.type === 'weapon')
        .sort((a, b) => (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0))[0]
      if (bestWeapon) {
        simWeapon = bestWeapon
        const detail = this.equipmentManager.getEquipmentDetail(bestWeapon.instanceId) as any
        items.push(detail?.name || '制式兵械')
      }
    }

    if (!simArtifact) {
      const bestArt = this.equipmentManager
        .getUnequippedEquipment()
        .filter((e) => e.type === 'artifact')
        .sort((a, b) => {
          const exA = this.equipmentManager.isExclusiveForHero(a.instanceId, hero.id, hero.name) ? 1 : 0
          const exB = this.equipmentManager.isExclusiveForHero(b.instanceId, hero.id, hero.name) ? 1 : 0
          if (exB !== exA) return exB - exA
          return (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0)
        })[0]
      if (bestArt) {
        simArtifact = bestArt
        const detail = this.equipmentManager.getEquipmentDetail(bestArt.instanceId) as any
        items.push(detail?.name || '本命神兵')
      }
    }

    if (simArtifact) {
      const evo = this.equipmentManager.getArtifactEvolutionStage(simArtifact.instanceId, hero.star)
      const detail = this.equipmentManager.getEquipmentDetail(simArtifact.instanceId) as any
      const reqWx = (detail?.gemSocket?.requiredWuXing || hero.wuXing) as WuXing
      const genWx = WuXingGeneratedBy[reqWx]
      const ownedGems = this.equipmentManager.getOwnedGems()
      if (hero.star >= 2 && !evo?.sameGem) {
        const bestSame = ownedGems
          .filter((g) => g.wuXing === reqWx)
          .sort((a, b) => b.level - a.level)[0]
        if (bestSame) items.push(`Lv.${bestSame.level}${WUXING_PALETTE[reqWx].char}石`)
      }
      if (hero.star >= 4 && !evo?.generatingGem) {
        const bestGen = ownedGems
          .filter((g) => g.wuXing === genWx)
          .sort((a, b) => b.level - a.level)[0]
        if (bestGen) items.push(`Lv.${bestGen.level}${WUXING_PALETTE[genWx].char}石`)
      }
    }

    const afterStats = simulateHeroStatsWithEquipment(
      this.equipmentManager,
      hero,
      simWeapon,
      simArtifact
    )
    return {
      items,
      beforeDps: beforeStats.expectedDps,
      afterDps: afterStats.expectedDps,
      dpsDelta: afterStats.expectedDps - beforeStats.expectedDps
    }
  }

  private autoEquipBestForHero(hero: Hero): void {
    const rarityRank: Record<string, number> = {
      mythic: 5,
      legendary: 4,
      epic: 3,
      rare: 2,
      common: 1
    }
    let changed = 0
    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)

    if (!heroEquip.weapon) {
      const bestWeapon = this.equipmentManager
        .getUnequippedEquipment()
        .filter((e) => e.type === 'weapon')
        .sort((a, b) => (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0))[0]
      if (bestWeapon && this.equipmentManager.equipToHero(bestWeapon.instanceId, hero.id, hero.name)) {
        changed++
      }
    }

    if (!heroEquip.artifact) {
      const arts = this.equipmentManager
        .getUnequippedEquipment()
        .filter((e) => e.type === 'artifact')
        .sort((a, b) => {
          const exA = this.equipmentManager.isExclusiveForHero(a.instanceId, hero.id, hero.name) ? 1 : 0
          const exB = this.equipmentManager.isExclusiveForHero(b.instanceId, hero.id, hero.name) ? 1 : 0
          if (exB !== exA) return exB - exA
          return (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0)
        })
      const bestArt = arts[0]
      if (bestArt && this.equipmentManager.equipToHero(bestArt.instanceId, hero.id, hero.name)) {
        changed++
      }
    }

    const updatedEquip = this.equipmentManager.getHeroEquipment(hero.id)
    if (updatedEquip.artifact) {
      const evo = this.equipmentManager.getArtifactEvolutionStage(updatedEquip.artifact.instanceId, hero.star)
      const detail = this.equipmentManager.getEquipmentDetail(updatedEquip.artifact.instanceId) as any
      const reqWx = (detail?.gemSocket?.requiredWuXing || hero.wuXing) as WuXing
      const genWx = WuXingGeneratedBy[reqWx]

      if (hero.star >= 2 && !evo?.sameGem) {
        const bestSame = this.equipmentManager
          .getOwnedGems()
          .filter((g) => g.wuXing === reqWx)
          .sort((a, b) => b.level - a.level)[0]
        if (
          bestSame &&
          this.equipmentManager.socketGemToArtifact(
            updatedEquip.artifact.instanceId,
            bestSame.id,
            'same',
            hero.star
          )
        ) {
          changed++
        }
      }

      if (hero.star >= 4 && !evo?.generatingGem) {
        const bestGen = this.equipmentManager
          .getOwnedGems()
          .filter((g) => g.wuXing === genWx)
          .sort((a, b) => b.level - a.level)[0]
        if (
          bestGen &&
          this.equipmentManager.socketGemToArtifact(
            updatedEquip.artifact.instanceId,
            bestGen.id,
            'generating',
            hero.star
          )
        ) {
          changed++
        }
      }
    }

    hero.equipment = {
      weapon: updatedEquip.weapon?.equipmentId || null,
      artifact: updatedEquip.artifact?.equipmentId || null
    }

    if (changed > 0) {
      SoundFX.stamp(0.28)
      this.autoSave()
      this.renderRoster()
      this.updateCardSelection()
      this.updateDetailPanel(hero.id, false)
      this.showMessage(`已为【${hero.name}】一键佩优 ${changed} 项器物`)
    }
  }

  /**
   * 紧凑横排制式兵械卡（186×84）：左 46×46 方框图 + 右侧名号/词条/状态，右上轻巧 × 一键卸下
   */
  private renderCompactWeaponSlot(
    scroll: Phaser.GameObjects.Container,
    hero: Hero,
    weapon: EquipmentInstance | null,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const borderCol = weapon
      ? INK_RARITY[weapon.rarity as Rarity].border
      : InkColor.inkFaint

    const bg = this.add.graphics()
    const draw = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(hovered ? 0xfffdf8 : weapon ? 0xfcf9f2 : 0xf2ede1, 0.98)
      bg.fillRoundedRect(x, y, w, h, 6)
      bg.lineStyle(
        hovered || weapon ? 1.3 : 1,
        hovered ? InkColor.cinnabar : borderCol,
        hovered ? 0.92 : weapon ? 0.72 : 0.36
      )
      bg.strokeRoundedRect(x, y, w, h, 6)
    }
    draw(false)
    scroll.add(bg)

    const cardHit = this.add
      .rectangle(Math.round(x + w / 2), Math.round(y + h / 2), w, h, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
    cardHit.on('pointerover', () => draw(true))
    cardHit.on('pointerout', () => draw(false))
    cardHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.hideHoverTooltip()
      if (!hero.isUnlocked) {
        const cond = getHeroUnlockCondition(hero.id)
        this.showMessage(
          cond ? `【${hero.name}】${cond.unlockDesc}，解封后可佩带兵械` : `【${hero.name}】尚未解封，暂不可佩带`
        )
        return
      }
      showEquipmentSelection(this.getDialogContext(), 'weapon', hero.id)
    })
    scroll.add(cardHit)

    const iconS = 46
    const iconCx = x + 34
    const iconCy = Math.round(y + h / 2)
    const tx = x + 65

    if (weapon) {
      const detail = this.equipmentManager.getEquipmentDetail(weapon.instanceId) as any
      const iG = this.add.graphics()
      iG.fillStyle(0x26211b, 0.92)
      iG.fillRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      iG.lineStyle(1.1, borderCol, 0.82)
      iG.strokeRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      scroll.add(iG)

      if (detail?.image && this.textures.exists(detail.image)) {
        scroll.add(this.add.image(iconCx, iconCy, detail.image).setDisplaySize(iconS - 4, iconS - 4))
      } else {
        scroll.add(
          inkText(this, iconCx, iconCy, detail?.name?.[0] || '兵', {
            size: 18,
            variant: 'calligraphy',
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      const compactStats = formatEquipmentCompactStats(this.equipmentManager, weapon, 2)
      scroll.add([
        inkText(this, tx, y + 22, detail?.name || '制式兵械', {
          size: 13,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        }),
        inkText(this, tx, y + 44, compactStats || '基础兵械', {
          size: 12,
          color: compactStats ? '#2c5929' : '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        }),
        inkText(this, tx, y + 64, '兵械 · 点按更换', {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      ])

      if (hero.isUnlocked) {
        const ux = x + w - 12
        const uy = y + 13
        const uBg = this.add.graphics()
        const drawUBg = (hovered: boolean) => {
          uBg.clear()
          if (hovered) {
            uBg.fillStyle(0xfbeee6, 0.98)
            uBg.fillCircle(ux, uy, 9)
            uBg.lineStyle(1, InkColor.cinnabar, 0.85)
            uBg.strokeCircle(ux, uy, 9)
          }
        }
        const uTxt = inkText(this, ux, uy, '×', {
          size: 14,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const uHit = this.add
          .rectangle(ux, uy, 22, 22, 0x000000, 0.001)
          .setInteractive({ useHandCursor: true })
        uHit.on('pointerover', () => {
          drawUBg(true)
          uTxt.setColor(InkText.cinnabar)
        })
        uHit.on('pointerout', () => {
          drawUBg(false)
          uTxt.setColor('#484236')
        })
        uHit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
          ev?.stopPropagation?.()
          SoundFX.bowSnap(0.18)
          this.unequipEquipment(weapon.instanceId, hero.id)
        })
        scroll.add([uBg, uTxt, uHit])
      }
    } else {
      const idleCount = hero.isUnlocked
        ? this.equipmentManager.getUnequippedEquipment().filter((e) => e.type === 'weapon').length
        : 0
      const iG = this.add.graphics()
      iG.fillStyle(0xe8e1d2, 0.9)
      iG.fillRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      iG.lineStyle(1, InkColor.inkFaint, 0.45)
      iG.strokeRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      scroll.add([
        iG,
        inkText(this, iconCx, iconCy, hero.isUnlocked ? '＋' : '封', {
          size: hero.isUnlocked ? 22 : 17,
          variant: hero.isUnlocked ? 'body' : 'calligraphy',
          color: idleCount > 0 ? InkText.cinnabar : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, tx, y + 23, '制式兵械', {
          size: 13,
          color: '#383228',
          bold: true,
          originX: 0,
          originY: 0.5
        }),
        inkText(
          this,
          tx,
          y + 44,
          !hero.isUnlocked ? '解封后可佩' : idleCount > 0 ? `背包可佩 (${idleCount})` : '未佩带',
          {
            size: 12,
            color: idleCount > 0 ? InkText.cinnabar : '#484236',
            bold: true,
            originX: 0,
            originY: 0.5
          }
        ),
        inkText(this, tx, y + 64, hero.isUnlocked ? '点按选配兵械' : '破卷解封', {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      ])
      if (idleCount > 0) {
        const dotG = this.add.graphics()
        dotG.fillStyle(InkColor.cinnabar, 0.96)
        dotG.fillCircle(x + w - 11, y + 11, 4.5)
        dotG.lineStyle(1, 0xfbf7ee, 0.92)
        dotG.strokeCircle(x + w - 11, y + 11, 4.5)
        scroll.add(dotG)
      }
    }
  }

  /**
   * 【本命神兵 · 双石器灵匣】（402×84 一体化器物匣）：
   * 左侧为本命神兵核心，右侧直接内嵌 2★同源 与 4★相生 两枚圆形灵石镶槽，
   * 中央以鎏金经脉菱核与双导光桥紧连，强化「神兵载双石、三才成一体」的直观视觉关联。
   */
  private renderUnifiedArtifactReliquary(
    scroll: Phaser.GameObjects.Container,
    hero: Hero,
    artifact: EquipmentInstance | null,
    artDetail: any,
    isExclusiveEquipped: boolean,
    reqWuXing: WuXing,
    genWuXing: WuXing,
    sameGem: Gem | null,
    genGem: Gem | null,
    hasSameRes: boolean,
    hasGenRes: boolean,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    const heroPal = WUXING_PALETTE[hero.wuXing]
    const seamX = x + 204
    const bay1X = x + 214
    const bay2X = x + 307
    const bayY = y + 6
    const bayW = 87
    const bayH = h - 12 // 72
    const midY = Math.round(y + h / 2)

    // 1. 一体化器灵匣外框（暖宣鎏金底 + 顶部贯穿全匣的五行/朱砂眉线）
    const caseG = this.add.graphics()
    const artHoverG = this.add.graphics()
    const conduitG = this.add.graphics()

    const drawCase = (artHover: boolean) => {
      caseG.clear()
      caseG.fillStyle(isExclusiveEquipped ? 0xf9f3e5 : 0xf3ede0, 0.98)
      caseG.fillRoundedRect(x, y, w, h, 7)
      caseG.lineStyle(
        isExclusiveEquipped ? 1.4 : 1.1,
        isExclusiveEquipped ? InkColor.cinnabar : 0xa0782f,
        isExclusiveEquipped ? 0.78 : 0.48
      )
      caseG.strokeRoundedRect(x, y, w, h, 7)
      // 贯穿全匣的顶部三才脊线（把左神兵与右双石视觉锁死为同一件器物）
      caseG.fillStyle(isExclusiveEquipped ? InkColor.cinnabar : heroPal.color, isExclusiveEquipped ? 0.92 : 0.65)
      caseG.fillRoundedRect(x, y, w, 3, { tl: 7, tr: 7, bl: 0, br: 0 })
      if (isExclusiveEquipped) {
        caseG.lineStyle(0.8, 0xd4af37, 0.34)
        caseG.strokeRoundedRect(x + 3, y + 4, w - 6, h - 7, 5)
      }

      artHoverG.clear()
      if (artHover) {
        artHoverG.fillStyle(0xfffdf8, 0.78)
        artHoverG.fillRoundedRect(x + 2, y + 3, seamX - x - 4, h - 5, { tl: 5, bl: 5, tr: 0, br: 0 })
      }
    }

    const drawConduit = (highlightSame: boolean, highlightGen: boolean) => {
      conduitG.clear()
      const litSame = hasSameRes || highlightSame
      const litGen = hasGenRes || highlightGen
      const anyLit = litSame || litGen || isExclusiveEquipped

      // 匣内竖向嵌金暗槽
      conduitG.lineStyle(1, anyLit ? 0xa0782f : InkColor.inkFaint, anyLit ? 0.5 : 0.24)
      conduitG.lineBetween(seamX, y + 10, seamX, y + h - 10)

      // 神兵 → 同源槽 导光金脉
      conduitG.lineStyle(litSame ? 2 : 1.2, litSame ? 0xc28a24 : 0x8f7a5a, litSame ? 0.95 : 0.45)
      conduitG.lineBetween(seamX, midY, bay1X, midY)

      // 同源槽 → 相生槽 连脉金桥
      conduitG.lineStyle(litGen ? 2 : 1.2, litGen ? 0xc28a24 : 0x8f7a5a, litGen ? 0.95 : 0.42)
      conduitG.lineBetween(bay1X + bayW, midY, bay2X, midY)

      // 中央三才菱形器灵核
      const r = anyLit ? 4 : 3.2
      conduitG.fillStyle(litSame || litGen ? InkColor.cinnabar : isExclusiveEquipped ? 0xa0782f : 0x8f7a5a, 0.95)
      conduitG.beginPath()
      conduitG.moveTo(seamX, midY - r)
      conduitG.lineTo(seamX + r, midY)
      conduitG.lineTo(seamX, midY + r)
      conduitG.lineTo(seamX - r, midY)
      conduitG.closePath()
      conduitG.fillPath()
    }

    drawCase(false)
    drawConduit(false, false)
    scroll.add([caseG, artHoverG, conduitG])

    // 2. 左侧：本命神兵核心交互区 (204×84)
    const artHit = this.add
      .rectangle(Math.round(x + (seamX - x) / 2), midY, seamX - x - 2, h, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
    artHit.on('pointerover', () => {
      drawCase(true)
      drawConduit(true, true)
    })
    artHit.on('pointerout', () => {
      drawCase(false)
      drawConduit(false, false)
    })
    artHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.hideHoverTooltip()
      if (!hero.isUnlocked) {
        showAcquisitionGuideDialog(this.getDialogContext(), 'artifact', hero)
        return
      }
      showEquipmentSelection(this.getDialogContext(), 'artifact', hero.id)
    })
    scroll.add(artHit)

    const iconS = 48
    const iconCx = x + 36
    const iconCy = midY + 1
    const tx = x + 69
    const socketCount = (sameGem ? 1 : 0) + (genGem ? 1 : 0)

    if (artifact) {
      const borderCol = isExclusiveEquipped
        ? InkColor.cinnabar
        : INK_RARITY[artifact.rarity as Rarity].border
      const iG = this.add.graphics()
      if (isExclusiveEquipped) {
        iG.fillStyle(0xd4af37, 0.2)
        iG.fillRoundedRect(Math.round(iconCx - iconS / 2 - 3), Math.round(iconCy - iconS / 2 - 3), iconS + 6, iconS + 6, 7)
      }
      iG.fillStyle(0x26211b, 0.94)
      iG.fillRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      iG.lineStyle(1.3, borderCol, 0.88)
      iG.strokeRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      scroll.add(iG)

      if (artDetail?.image && this.textures.exists(artDetail.image)) {
        scroll.add(this.add.image(iconCx, iconCy, artDetail.image).setDisplaySize(iconS - 4, iconS - 4))
      } else {
        scroll.add(
          inkText(this, iconCx, iconCy, artDetail?.name?.[0] || '器', {
            size: 18,
            variant: 'calligraphy',
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      const compactStats = formatEquipmentCompactStats(this.equipmentManager, artifact, 2)
      const statusLine = isExclusiveEquipped
        ? sameGem?.level === 5 && genGem?.level === 5 && hero.star >= 5
          ? '双Lv.5 · 法相就绪'
          : socketCount > 0
            ? `已嵌 ${socketCount}/2 灵石共鸣`
            : '本命专属 · 战法质变'
        : compactStats || '已佩神兵'
      const subLine = isExclusiveEquipped
        ? compactStats || '右槽嵌石启三才'
        : '点按更换神兵'

      scroll.add([
        inkText(this, tx, y + 22, artDetail?.name || '本命神兵', {
          size: 13,
          color: isExclusiveEquipped ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        }),
        inkText(this, tx, y + 44, statusLine, {
          size: 12,
          color: isExclusiveEquipped ? '#78520e' : '#2c5929',
          bold: true,
          originX: 0,
          originY: 0.5
        }),
        inkText(this, tx, y + 64, subLine, {
          size: 12,
          color: isExclusiveEquipped && compactStats ? '#2c5929' : '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      ])

      if (hero.isUnlocked) {
        const ux = seamX - 13
        const uy = y + 15
        const uBg = this.add.graphics()
        const drawUBg = (hovered: boolean) => {
          uBg.clear()
          if (hovered) {
            uBg.fillStyle(0xfbeee6, 0.98)
            uBg.fillCircle(ux, uy, 9)
            uBg.lineStyle(1, InkColor.cinnabar, 0.85)
            uBg.strokeCircle(ux, uy, 9)
          }
        }
        const uTxt = inkText(this, ux, uy, '×', {
          size: 14,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const uHit = this.add
          .rectangle(ux, uy, 20, 20, 0x000000, 0.001)
          .setInteractive({ useHandCursor: true })
        uHit.on('pointerover', () => {
          drawUBg(true)
          uTxt.setColor(InkText.cinnabar)
        })
        uHit.on('pointerout', () => {
          drawUBg(false)
          uTxt.setColor('#484236')
        })
        uHit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
          ev?.stopPropagation?.()
          SoundFX.bowSnap(0.18)
          this.unequipEquipment(artifact.instanceId, hero.id)
        })
        scroll.add([uBg, uTxt, uHit])
      }
    } else {
      const idleArtCount = hero.isUnlocked
        ? this.equipmentManager.getUnequippedEquipment().filter((e) => e.type === 'artifact').length
        : 0
      const iG = this.add.graphics()
      iG.fillStyle(0xe8e0cf, 0.92)
      iG.fillRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      iG.lineStyle(1.1, 0xa0782f, 0.55)
      iG.strokeRoundedRect(Math.round(iconCx - iconS / 2), Math.round(iconCy - iconS / 2), iconS, iconS, 5)
      scroll.add([
        iG,
        inkText(this, iconCx, iconCy, hero.isUnlocked ? '＋' : '封', {
          size: hero.isUnlocked ? 22 : 17,
          variant: hero.isUnlocked ? 'body' : 'calligraphy',
          color: idleArtCount > 0 ? InkText.cinnabar : '#78520e',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, tx, y + 22, '本命神兵', {
          size: 13,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        }),
        inkText(this, tx, y + 44, artDetail?.name ? `《${artDetail.name}》` : '专属神兵', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0,
          originY: 0.5
        }),
        inkText(
          this,
          tx,
          y + 64,
          !hero.isUnlocked ? '点看图鉴' : idleArtCount > 0 ? '可佩带 ▸' : '未佩带 · 点选',
          {
            size: 12,
            color: idleArtCount > 0 ? InkText.cinnabar : '#484236',
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )
      ])
      if (idleArtCount > 0) {
        const dotG = this.add.graphics()
        dotG.fillStyle(InkColor.cinnabar, 0.96)
        dotG.fillCircle(seamX - 11, y + 13, 4.5)
        dotG.lineStyle(1, 0xfbf7ee, 0.92)
        dotG.strokeCircle(seamX - 11, y + 13, 4.5)
        scroll.add(dotG)
      }
    }

    // 3. 右侧：直接内嵌于神兵器灵匣中的两枚灵石镶槽（2★同源 + 4★相生）
    this.renderEmbeddedGemBay(
      scroll,
      hero,
      artifact,
      'same',
      2,
      reqWuXing,
      sameGem,
      bay1X,
      bayY,
      bayW,
      bayH,
      (hovered) => drawConduit(hovered, false)
    )
    this.renderEmbeddedGemBay(
      scroll,
      hero,
      artifact,
      'generating',
      4,
      genWuXing,
      genGem,
      bay2X,
      bayY,
      bayW,
      bayH,
      (hovered) => drawConduit(false, hovered)
    )
  }

  /**
   * 内嵌灵石槽座（87×72）：紧嵌于本命神兵器灵匣右侧，未启封弹出专属灵石槽预览，已启封点格直嵌
   */
  private renderEmbeddedGemBay(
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
    h: number,
    onHoverChange?: (hovered: boolean) => void
  ): void {
    const pal = WUXING_PALETTE[slotWuXing]
    const isStarUnlocked = hero.star >= requiredStar
    const cx = Math.round(x + w / 2)
    const roleLabel = slotType === 'same' ? '同源' : '相生'

    const bg = this.add.graphics()
    const draw = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(
        hovered ? 0xfffdf8 : socketedGem ? 0xfdfaf3 : isStarUnlocked ? 0xf6f1e4 : 0xe9e2d2,
        0.98
      )
      bg.fillRoundedRect(x, y, w, h, 5)
      bg.lineStyle(
        hovered || socketedGem ? 1.3 : 1,
        hovered ? pal.border : socketedGem ? pal.border : InkColor.inkFaint,
        hovered ? 0.94 : socketedGem ? 0.8 : 0.36
      )
      bg.strokeRoundedRect(x, y, w, h, 5)
    }
    draw(false)
    scroll.add(bg)

    const bayHit = this.add
      .rectangle(cx, Math.round(y + h / 2), w, h, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true })
    bayHit.on('pointerover', () => {
      draw(true)
      onHoverChange?.(true)
    })
    bayHit.on('pointerout', () => {
      draw(false)
      onHoverChange?.(false)
    })
    bayHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.hideHoverTooltip()
      if (!hero.isUnlocked) {
        const cond = getHeroUnlockCondition(hero.id)
        this.showMessage(
          cond ? `【${hero.name}】${cond.unlockDesc}，解封后可镶嵌灵石` : `【${hero.name}】尚未解封，暂不可镶嵌`
        )
        return
      }
      if (!isStarUnlocked) {
        showGemSlotLockedPreviewDialog(
          this.getDialogContext(),
          hero,
          slotType,
          requiredStar,
          slotWuXing
        )
        return
      }
      if (!artifact) {
        this.showMessage(`请先为【${hero.name}】佩带本命神兵，再镶嵌灵石`)
        showEquipmentSelection(this.getDialogContext(), 'artifact', hero.id)
        return
      }
      showHeroGemSocketDialog(this.getDialogContext(), hero, artifact, slotType, slotWuXing)
    })
    scroll.add(bayHit)

    const sockY = y + 22
    const sockR = 14

    if (!isStarUnlocked) {
      const sG = this.add.graphics()
      sG.fillStyle(pal.fill, 0.72)
      sG.fillCircle(cx, sockY, sockR)
      sG.lineStyle(1.1, pal.border, 0.58)
      sG.strokeCircle(cx, sockY, sockR)
      scroll.add([
        sG,
        inkText(this, cx, sockY, pal.char, {
          size: 13,
          variant: 'calligraphy',
          color: pal.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, cx, y + 46, `${requiredStar}★${roleLabel}`, {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, cx, y + 61, '未启封', {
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
      const ringG = this.add.graphics()
      ringG.fillStyle(pal.fill, 0.5)
      ringG.fillCircle(cx, sockY, sockR + 1)
      ringG.lineStyle(1.2, pal.border, 0.78)
      ringG.strokeCircle(cx, sockY, sockR + 1)
      scroll.add(ringG)

      const iconKey = `gem_icon_${socketedGem.wuXing}_${socketedGem.level}`
      if (this.textures.exists(iconKey)) {
        scroll.add(this.add.image(cx, sockY, iconKey).setScale(0.46))
      } else {
        scroll.add(
          inkText(this, cx, sockY, pal.char, {
            size: 13,
            variant: 'calligraphy',
            color: pal.hex,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      const firstAffix = socketedGem.affixes?.[0]
      const affixStr = firstAffix
        ? `${SHORT_GEM_STAT[firstAffix.stat] || firstAffix.stat}${firstAffix.isPercentage ? `+${(firstAffix.value * 100).toFixed(1)}%` : `+${firstAffix.value}`}`
        : '已共鸣'
      scroll.add([
        inkText(this, cx, y + 46, `Lv.${socketedGem.level}${pal.char}石`, {
          size: 12,
          color: socketedGem.level === 5 ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, cx, y + 61, affixStr, {
          size: 12,
          color: '#2c5929',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      ])

      // 右上角防误触卸石钮（×，3.4 秒轻撤销）
      if (artifact && hero.isUnlocked) {
        const ux = x + w - 10
        const uy = y + 10
        const uBg = this.add.graphics()
        const drawUBg = (hovered: boolean) => {
          uBg.clear()
          if (hovered) {
            uBg.fillStyle(0xfbeee6, 0.98)
            uBg.fillCircle(ux, uy, 8)
            uBg.lineStyle(1, InkColor.cinnabar, 0.85)
            uBg.strokeCircle(ux, uy, 8)
          }
        }
        const uTxt = inkText(this, ux, uy, '×', {
          size: 13,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const uHit = this.add
          .rectangle(ux, uy, 18, 18, 0x000000, 0.001)
          .setInteractive({ useHandCursor: true })
        uHit.on('pointerover', () => {
          drawUBg(true)
          uTxt.setColor(InkText.cinnabar)
        })
        uHit.on('pointerout', () => {
          drawUBg(false)
          uTxt.setColor('#484236')
        })
        uHit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
          ev?.stopPropagation?.()
          SoundFX.bowSnap(0.18)
          const removedGemId = socketedGem.id
          const removedGemLabel = `Lv.${socketedGem.level} ${pal.char}石`
          const ok = this.equipmentManager.unsocketGemSlotFromArtifact(artifact.instanceId, slotType)
          if (ok) {
            this.autoSave()
            this.renderRoster()
            this.updateCardSelection()
            this.updateDetailPanel(hero.id, false)
            this.showUndoableToast(`已卸下【${removedGemLabel}】`, () => {
              const restored = this.equipmentManager.socketGemToArtifact(
                artifact.instanceId,
                removedGemId,
                slotType,
                hero.star
              )
              if (restored) {
                this.autoSave()
                this.renderRoster()
                this.updateCardSelection()
                this.updateDetailPanel(hero.id, false)
                this.showMessage(`已恢复镶嵌【${removedGemLabel}】`)
              }
            })
          }
        })
        scroll.add([uBg, uTxt, uHit])
      }
      return
    }

    // 已解锁但未嵌石
    const availGems = hero.isUnlocked
      ? this.equipmentManager.getOwnedGems().filter((g) => g.wuXing === slotWuXing).length
      : 0
    const emptyG = this.add.graphics()
    emptyG.fillStyle(pal.fill, 0.42)
    emptyG.fillCircle(cx, sockY, sockR)
    emptyG.lineStyle(1.1, pal.border, 0.55)
    emptyG.strokeCircle(cx, sockY, sockR)
    scroll.add([
      emptyG,
      inkText(this, cx, sockY, '＋', {
        size: 16,
        color: availGems > 0 && artifact ? pal.hex : '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      }),
      inkText(this, cx, y + 46, `${roleLabel}·${pal.char}石`, {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      }),
      inkText(this, cx, y + 61, !artifact ? '待佩神兵' : availGems > 0 ? '可嵌石' : '空槽', {
        size: 12,
        color: availGems > 0 && artifact ? InkText.cinnabar : '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    ])
    if (availGems > 0 && artifact) {
      const dotG = this.add.graphics()
      dotG.fillStyle(InkColor.cinnabar, 0.96)
      dotG.fillCircle(x + w - 9, y + 9, 4)
      dotG.lineStyle(1, 0xfbf7ee, 0.92)
      dotG.strokeCircle(x + w - 9, y + 9, 4)
      scroll.add(dotG)
    }
  }

  /**
   * 富信息战法战术展卡（192×212）：
   * 顶部方印 + 名号 + 右侧微标，中层双五行战术胶囊，主文 3~4 行完整机制与相生联动，底部实时生效/解锁条 + 详析
   */
  private renderRichSkillCard(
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
      badge: string
      badgeColor: string
      tags: Array<{ label: string; fill: number; stroke: number; color: string }>
      summary: string
      footerText: string
      footerColor: string
      dimmed?: boolean
      onClick: () => void
    }
  ): void {
    const footerH = 28
    const bg = this.add.graphics()
    const draw = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(hovered ? 0xfffdf8 : opts.dimmed ? 0xf3eee2 : 0xfcf9f2, 0.98)
      bg.fillRoundedRect(opts.x, opts.y, opts.w, opts.h, 6)
      // 底部温润宣纸状态底带
      bg.fillStyle(hovered ? 0xf8f1e4 : opts.dimmed ? 0xebe4d4 : 0xf3ede0, 0.96)
      bg.fillRoundedRect(opts.x + 1, opts.y + opts.h - footerH, opts.w - 2, footerH - 1, {
        tl: 0,
        tr: 0,
        bl: 5,
        br: 5
      })
      bg.lineStyle(
        hovered ? 1.4 : 1,
        hovered ? opts.accent : InkColor.inkFaint,
        hovered ? 0.94 : opts.dimmed ? 0.36 : 0.44
      )
      bg.strokeRoundedRect(opts.x, opts.y, opts.w, opts.h, 6)
      bg.fillStyle(opts.accent, opts.dimmed ? 0.52 : 0.94)
      bg.fillRoundedRect(opts.x, opts.y, opts.w, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      // 战术标签下方淡墨细隔线
      bg.lineStyle(1, InkColor.inkFaint, 0.16)
      bg.lineBetween(opts.x + 11, opts.y + 73, opts.x + opts.w - 11, opts.y + 73)
      bg.lineBetween(opts.x + 1, opts.y + opts.h - footerH, opts.x + opts.w - 1, opts.y + opts.h - footerH)
    }
    draw(false)
    scroll.add(bg)

    // 1. 顶部方印 + 战法名 + 右侧微标
    const sG = this.add.graphics()
    sG.fillStyle(opts.accent, opts.dimmed ? 0.62 : 0.95)
    sG.fillRoundedRect(opts.x + 11, opts.y + 13, 22, 22, 4)

    const badgeTxt = inkText(this, opts.x + opts.w - 15, opts.y + 24, opts.badge, {
      size: 12,
      color: opts.badgeColor,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    const badgeW = Math.round(badgeTxt.width + 10)
    const badgeX = opts.x + opts.w - 10 - badgeW
    sG.fillStyle(0xf1ebdc, 0.96)
    sG.fillRoundedRect(badgeX, opts.y + 14, badgeW, 20, 4)
    sG.lineStyle(0.9, InkColor.inkFaint, 0.32)
    sG.strokeRoundedRect(badgeX, opts.y + 14, badgeW, 20, 4)

    scroll.add([
      sG,
      inkText(this, opts.x + 22, opts.y + 24, opts.sealChar, {
        size: 12,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      }),
      inkText(this, opts.x + 39, opts.y + 24, opts.name, {
        size: 14,
        color: opts.titleColor,
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      badgeTxt
    ])

    // 2. 五行/机制战术标签胶囊行 (y + 45..65)
    let tagX = opts.x + 11
    const tagY = opts.y + 55
    for (const tag of opts.tags) {
      const tTxt = inkText(this, tagX + 6, tagY, tag.label, {
        size: 12,
        color: tag.color,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const pillW = Math.round(tTxt.width + 12)
      if (tagX + pillW > opts.x + opts.w - 10) {
        tTxt.destroy()
        break
      }
      const pG = this.add.graphics()
      pG.fillStyle(tag.fill, 0.95)
      pG.fillRoundedRect(tagX, tagY - 10, pillW, 20, 4)
      pG.lineStyle(0.9, tag.stroke, 0.55)
      pG.strokeRoundedRect(tagX, tagY - 10, pillW, 20, 4)
      scroll.add([pG, tTxt])
      tagX += pillW + 6
    }

    // 3. 完整 3~4 行战术正文（清晰无截断，直显倍率/状态/相生反应）
    scroll.add(
      inkText(this, opts.x + 11, opts.y + 82, opts.summary, {
        size: 12,
        color: '#1f1b16',
        bold: true,
        wrapWidth: opts.w - 22,
        lineSpacing: 5,
        originX: 0,
        originY: 0
      })
    )

    // 4. 底部状态 + 详析入口
    const detailLink = inkText(this, opts.x + opts.w - 11, opts.y + opts.h - Math.round(footerH / 2), '详析 ▸', {
      size: 12,
      color: '#78520e',
      bold: true,
      originX: 1,
      originY: 0.5
    })
    scroll.add([
      inkText(this, opts.x + 11, opts.y + opts.h - Math.round(footerH / 2), opts.footerText, {
        size: 12,
        color: opts.footerColor,
        bold: true,
        originX: 0,
        originY: 0.5
      }),
      detailLink
    ])

    const hit = this.add
      .rectangle(
        Math.round(opts.x + opts.w / 2),
        Math.round(opts.y + opts.h / 2),
        opts.w,
        opts.h,
        0x000000,
        0.001
      )
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      draw(true)
      detailLink.setColor(InkText.cinnabar)
    })
    hit.on('pointerout', () => {
      draw(false)
      detailLink.setColor('#78520e')
    })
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

  private showStatBreakdownDialog(hero: Hero, initialStatIdx: number = 0): void {
    showStatBreakdownDialog(this.getDialogContext(), hero, initialStatIdx)
  }

  private showSkillDetailDialog(hero: Hero, initialFocus: SkillDetailFocus): void {
    showSkillDetailDialog(this.getDialogContext(), hero, initialFocus)
  }

  private showSkillSandboxDialog(hero: Hero): void {
    showSkillSandboxDialog(this.getDialogContext(), hero)
  }

  private unequipEquipment(instanceId: string, heroId: string): void {
    const detail = this.equipmentManager.getEquipmentDetail(instanceId) as any
    const equipName = detail?.name || '装备'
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
    this.updateDetailPanel(heroId, false)
    this.showUndoableToast(`已卸下【${equipName}】`, () => {
      if (!hero) return
      const ok = this.equipmentManager.equipToHero(instanceId, heroId, hero.name)
      if (ok) {
        const heroEq = this.equipmentManager.getHeroEquipment(heroId)
        hero.equipment = {
          weapon: heroEq.weapon?.equipmentId || null,
          artifact: heroEq.artifact?.equipmentId || null
        }
        this.autoSave()
        this.renderRoster()
        this.updateCardSelection()
        this.updateDetailPanel(heroId, false)
        this.showMessage(`已恢复佩带【${equipName}】`)
      }
    })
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
