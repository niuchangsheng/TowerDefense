import Phaser from 'phaser'
import { getSkill } from '@/data/skills'
import { AUGMENT_POOL } from '@/data/augments'
import { SoundFX } from '@/effects/SoundFX'
import { Hero, WuXing, WuXingGeneratedBy, GemAffix } from '@/types'
import { EquipmentManager } from '@/core/equipment/EquipmentManager'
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
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  createPageBackButton,
  inkToast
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
  renderLoadoutEquipCard,
  renderLoadoutGemCard
} from '@/ui/hero'

type HeroSubTab = 'loadout' | 'skills'

interface RosterCardRef {
  heroId: string
  drawBg: (selected: boolean, hovered: boolean) => void
  nameTxt: Phaser.GameObjects.Text
}

const WUXING_COUNTER_SHORT: Record<WuXing, string> = {
  metal: '金 · 破甲',
  water: '水 · 减速',
  wood: '木 · 剧毒',
  fire: '火 · 爆燃',
  earth: '土 · 削韧'
}

/** 五虎一句话核心定位（左名册与中展台复用，一扫即懂，绝不截断） */
const HERO_ROLE_SLOGAN: Record<string, string> = {
  hero_guanyu: '木毒腐蚀 · 击杀刷冷却',
  hero_zhangfei: '土重破反暴 · 暴击震波',
  hero_zhaoyun: '高攻速水湿 · 强力软控',
  hero_huangzhong: '超远射程 · 火灼暴击爆燃',
  hero_machao: '唯一破甲 · 移动流血真伤'
}

/** 主动战法一句精华卖点（用于属性页底条，告别半截省略号） */
const HERO_ACTIVE_ONE_LINER: Record<string, string> = {
  hero_guanyu: '260% 范围木伤挂【木·毒】，遇【水·湿】即爆藤蔓定身',
  hero_zhangfei: '220% 范围土伤击退挂【土·重】，遇【火·灼】即爆熔岩',
  hero_zhaoyun: '穿梭 5 敌各 180% 水伤减速，遇【金·裂】即爆碎冰',
  hero_huangzhong: '240% 火雨范围伤挂【火·灼】，遇【木·毒】即爆燎原',
  hero_machao: '280% 贯穿金伤挂【金·裂】破甲，遇【土·重】即爆淬刃'
}

/**
 * 【聚贤武将】场景（资深 UED 宋明名将展台 + 双子养成工作区版）
 *
 * 核心升级：
 * 1. 左栏五虎名册卷（324×618）：明宣纯白底卡、楷体名号与高对比加粗状态胶囊，彻底消除 `bold: false` 发虚；
 * 2. 右栏采用「左名将华盖展台 (280px) + 右双子养成工作区 (470px)」黄金架构，与【神兵灵石】一脉相承：
 *    - 名将展台：136×136 大幅将星肖像配古金折角画框与八卦光轮、名将称号、可点击将星命盘/武道十境双卡、4 阶觉醒里程碑与演武沙盒直达；
 *    - 子页一「属性 · 佩兵与嵌石」：3+2 舒展大字五大基础属性卡 + 2×2 宽裕图文四槽（展示兵械/神兵/灵石实图与完整中文词条）+ 底部战法速览条；
 *    - 子页二「战法 · 进化脉络与特质」：三层交互式技能进化脉络图 + 零截断完整版【主动战法】【基础被动】【3★本命特质】三独立精解卡。
 */
export default class HeroListScene extends Phaser.Scene {
  private static readonly CONTENT_TOTAL_W = 1148
  private static readonly LEFT_W = 324
  private static readonly COL_GAP = 16
  private static readonly DETAIL_W = 808 // 324 + 16 + 808 = 1148
  private static readonly TOP_Y = 82
  private static readonly BODY_H = 618

  private heroes!: Map<string, Hero>
  private selectedHeroId: string | null = null
  private initialHeroId: string | null = null
  private heroSubTab: HeroSubTab = 'loadout'
  private sandboxTier: 1 | 2 | 3 | 4 = 1

  private shanshuiBg: ShanshuiShaderHandle | null = null
  private headerContainer: Phaser.GameObjects.Container | null = null
  private rosterShellContainer: Phaser.GameObjects.Container | null = null
  private rosterListContainer: Phaser.GameObjects.Container | null = null
  private rosterCardRefs: RosterCardRef[] = []
  private detailPanel: Phaser.GameObjects.Container | null = null

  private leftX = 66
  private detailX = 406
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
    this.heroSubTab = data?.subTab === 'skills' ? 'skills' : 'loadout'
    this.returnScene = data?.returnScene || 'TitleScene'
    this.selectedHeroId = null
    this.rosterCardRefs = []
    this.detailPanel = null
  }

  create(): void {
    SoundFX.unlock()

    this.events.once('shutdown', () => {
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
    })

    const width = this.cameras.main.width
    const height = this.cameras.main.height
    this.leftX = Math.round((width - HeroListScene.CONTENT_TOTAL_W) / 2)
    this.detailX = this.leftX + HeroListScene.LEFT_W + HeroListScene.COL_GAP

    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2025,
      includeAccents: true
    })
    this.createScrollFrame(width, height)

    GemIconRenderer.init(this)
    this.createHeader(width)

    this.buildRosterShell(height)
    this.renderRoster()

    this.detailPanel = this.add.container(this.detailX, HeroListScene.TOP_Y)
    this.detailPanel.setDepth(10)

    createPageBackButton(this, () => {
      SoundFX.stamp(0.4)
      try {
        this.autoSave()
      } catch (e) {
        console.warn('HeroList autoSave failed:', e)
      }
      this.scene.start(this.returnScene || 'TitleScene')
    })

    const allHeroes = Array.from(this.heroes.values())
    const targetHero =
      (this.initialHeroId && this.heroes.get(this.initialHeroId)) ||
      allHeroes.find((h) => h.isUnlocked) ||
      allHeroes[0]
    if (targetHero) {
      this.selectHero(targetHero.id)
    }

    // 首次进入聚贤录时检查是否触发【兵法竹简】或【名将列传可领】水墨引导
    const saveMgr = SaveManager.getInstance()
    const guidesToCheck: string[] = []
    const unlockedCount = allHeroes.filter((h) => h.isUnlocked).length
    if (saveMgr.getSharedExpPool() > 0 && unlockedCount >= 3) {
      guidesToCheck.push('guide_shared_exp_pool')
    }
    if (allHeroes.some((h) => h.isUnlocked && ProgressionManager.getHeroClaimableBioTrialCount(h.id, saveMgr) > 0)) {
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

  // ==================== 1. 宋画底框与卷首题眉 ====================

  private createScrollFrame(width: number, height: number): void {
    const g = this.add.graphics()
    g.setDepth(2)

    const topBands = [
      { h: 36, a: 0.04 },
      { h: 20, a: 0.03 },
      { h: 8, a: 0.03 }
    ]
    topBands.forEach((b) => {
      g.fillStyle(0x463a28, b.a)
      g.fillRect(0, 0, width, b.h)
      g.fillRect(0, height - b.h, width, b.h)
    })

    const marginX = Math.round((width - 1188) / 2)
    g.lineStyle(1, InkColor.ink, 0.07)
    g.lineBetween(marginX, 18, marginX, height - 18)
    g.lineBetween(width - marginX, 18, width - marginX, height - 18)
  }

  private createHeader(width: number): void {
    if (this.headerContainer) this.headerContainer.destroy()
    const centerX = Math.round(width / 2)
    this.headerContainer = this.add.container(centerX, 38)
    this.headerContainer.setDepth(10)

    const sealSize = 32
    const titleText = inkText(this, 0, -1, '聚 贤 武 将', {
      size: 26,
      variant: 'calligraphy',
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const subText = inkText(this, 0, 1, '五虎将星录 · 武道十境', {
      size: 13,
      color: '#484236',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const gapSeal = 12
    const gapSep = 16
    const totalW = sealSize + gapSeal + titleText.width + gapSep * 2 + 1 + subText.width
    const startX = Math.round(-totalW / 2)

    const sealG = this.add.graphics()
    sealG.fillStyle(InkColor.cinnabar, 0.95)
    sealG.fillRoundedRect(startX, -16, sealSize, sealSize, 4)
    sealG.lineStyle(1.2, 0xf8f3e6, 0.78)
    sealG.strokeRoundedRect(startX + 3, -13, sealSize - 6, sealSize - 6, 2)

    const sealText = inkText(this, Math.round(startX + sealSize / 2), 0, '将', {
      size: 17,
      variant: 'calligraphy',
      color: '#fdfaf3',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    titleText.setX(Math.round(startX + sealSize + gapSeal))
    const sepX = Math.round(titleText.x + titleText.width + gapSep)
    subText.setX(sepX + gapSep)

    const decoG = this.add.graphics()
    decoG.lineStyle(1.2, InkColor.inkFaint, 0.4)
    decoG.lineBetween(sepX, -9, sepX, 9)

    decoG.lineStyle(1, InkColor.ink, 0.2)
    decoG.lineBetween(-574, 26, -12, 26)
    decoG.lineBetween(12, 26, 574, 26)
    decoG.lineStyle(0.8, 0xa0782f, 0.34)
    decoG.lineBetween(-420, 29, -16, 29)
    decoG.lineBetween(16, 29, 420, 29)

    decoG.fillStyle(0xa0782f, 0.75)
    decoG.fillPoints(
      [
        { x: 0, y: 22 },
        { x: 5, y: 26 },
        { x: 0, y: 30 },
        { x: -5, y: 26 }
      ],
      true
    )

    this.headerContainer.add([sealG, sealText, titleText, subText, decoG])

    // 右上角：通用兵法竹简经验池徽章
    const sharedPool = SaveManager.getInstance().getSharedExpPool()
    const poolW = 192
    const poolX = Math.round(width / 2 - poolW - 26)
    const poolG = this.add.graphics()
    poolG.fillStyle(sharedPool > 0 ? 0xeaf0e3 : 0xf2ede0, 0.96)
    poolG.fillRoundedRect(poolX, -15, poolW, 30, 5)
    poolG.lineStyle(1.2, sharedPool > 0 ? 0x2c5929 : InkColor.inkFaint, 0.72)
    poolG.strokeRoundedRect(poolX, -15, poolW, 30, 5)
    const poolTxt = inkText(
      this,
      poolX + Math.round(poolW / 2),
      0,
      `兵法竹简 · ${sharedPool} 经验`,
      {
        size: 12,
        color: sharedPool > 0 ? '#2c5929' : '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      }
    )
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
        bg.fillStyle(opts.accent, hovered ? 1.0 : 0.96)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, 0xf8f3e6, 0.58)
        bg.strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 3.5)
      } else {
        bg.fillStyle(hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, hovered ? opts.accent : InkColor.inkFaint, hovered ? 0.92 : 0.45)
        bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)
      }
    }
    draw(false)

    const txt = inkText(this, 0, 0, label, {
      size: opts.fontSize ?? 12,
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

  // ==================== 2. 左侧五虎名册卷 ====================

  private buildRosterShell(height: number): void {
    const w = HeroListScene.LEFT_W
    const h = Math.min(HeroListScene.BODY_H, height - HeroListScene.TOP_Y - 20)

    this.rosterShellContainer = this.add.container(this.leftX, HeroListScene.TOP_Y)
    this.rosterShellContainer.setDepth(10)

    const bg = this.add.graphics()
    bg.fillStyle(0xf5f0e5, 0.96)
    bg.fillRoundedRect(0, 0, w, h, 6)
    bg.lineStyle(1.3, InkColor.inkFaint, 0.44)
    bg.strokeRoundedRect(0, 0, w, h, 6)
    drawCornerBrackets(bg, 5, 5, w - 10, h - 10, 10, 0x8f7a5a, 0.44)

    bg.fillStyle(0xefe9db, 0.92)
    bg.fillRoundedRect(1, 1, w - 2, 38, { tl: 6, tr: 6, bl: 0, br: 0 })
    bg.lineStyle(1, InkColor.inkFaint, 0.28)
    bg.lineBetween(1, 39, w - 1, 39)
    this.rosterShellContainer.add(bg)

    this.rosterShellContainer.add(
      inkText(this, 14, 20, `◆ 五虎上将 (${this.heroes.size})`, {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.rosterShellContainer.add(
      inkText(this, w - 14, 20, '全员平权 · 齐阵出征', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    this.rosterListContainer = this.add.container(0, 46)
    this.rosterShellContainer.add(this.rosterListContainer)
  }

  private renderRoster(): void {
    if (!this.rosterListContainer) return
    this.rosterListContainer.removeAll(true)
    this.rosterCardRefs = []

    const cardW = HeroListScene.LEFT_W - 20 // 304px
    const cardH = 105
    const gap = 9
    const heroList = Array.from(this.heroes.values())

    heroList.forEach((hero, i) => {
      const cy = i * (cardH + gap)
      const { container, ref } = this.createRosterCard(hero, 10, cy, cardW, cardH)
      this.rosterListContainer!.add(container)
      this.rosterCardRefs.push(ref)
    })
  }

  private createRosterCard(
    hero: Hero,
    x: number,
    y: number,
    w: number,
    h: number
  ): { container: Phaser.GameObjects.Container; ref: RosterCardRef } {
    const card = this.add.container(Math.round(x), Math.round(y))
    const cfg = getHeroConfig(hero.id)
    const pal = WUXING_PALETTE[hero.wuXing]
    const isSelected = hero.id === this.selectedHeroId

    const bg = this.add.graphics()
    const drawBg = (selected: boolean, hovered: boolean) => {
      bg.clear()
      const fill = selected ? 0xfffdf8 : hovered ? 0xfcf9f2 : 0xf9f6ee
      bg.fillStyle(fill, 0.98)
      bg.fillRoundedRect(0, 0, w, h, 5)
      bg.lineStyle(
        selected ? 1.8 : hovered ? 1.3 : 1.0,
        selected ? InkColor.cinnabar : hovered ? pal.border : InkColor.inkFaint,
        selected ? 0.96 : hovered ? 0.8 : 0.34
      )
      bg.strokeRoundedRect(0, 0, w, h, 5)
      bg.fillStyle(selected ? InkColor.cinnabar : pal.color, 0.94)
      bg.fillRoundedRect(0, 0, 4, h, { tl: 5, bl: 5, tr: 0, br: 0 })
    }
    drawBg(isSelected, false)
    card.add(bg)

    // 左侧水墨肖像画框
    const frameX = 12
    const frameY = 17
    const frameS = 70
    const frameG = this.add.graphics()
    frameG.fillStyle(0x26211b, 0.9)
    frameG.fillRoundedRect(frameX, frameY, frameS, frameS, 5)
    frameG.lineStyle(1.3, pal.border, 0.8)
    frameG.strokeRoundedRect(frameX, frameY, frameS, frameS, 5)
    card.add(frameG)

    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      card.add(
        this.add
          .image(frameX + frameS / 2, frameY + frameS / 2, imageKey)
          .setDisplaySize(64, 64)
      )
    }

    const textX = 94

    // Row 1：楷体名号 + 五行小印 + 右对齐星级
    const nameTxt = inkText(this, textX, 23, hero.name, {
      size: 18,
      variant: 'calligraphy',
      color: isSelected ? InkText.cinnabar : '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    card.add(nameTxt)

    const wxTagX = Math.round(textX + nameTxt.width + 6)
    const wxG = this.add.graphics()
    wxG.fillStyle(pal.fill, 0.95)
    wxG.fillRoundedRect(wxTagX, 14, 20, 18, 3)
    wxG.lineStyle(0.9, pal.border, 0.72)
    wxG.strokeRoundedRect(wxTagX, 14, 20, 18, 3)
    const wxT = inkText(this, wxTagX + 10, 23, pal.char, {
      size: 12,
      variant: 'calligraphy',
      color: pal.hex,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    card.add([wxG, wxT])

    card.add(
      inkText(this, w - 10, 23, `${'★'.repeat(hero.star)}${'☆'.repeat(5 - hero.star)}`, {
        size: 13,
        color: '#8a6114',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    // Row 2：一句话武将核心定位（砍掉与中展台重复的境界/军费文字）
    card.add(
      inkText(this, textX, 52, HERO_ROLE_SLOGAN[hero.id] || WUXING_COUNTER_SHORT[hero.wuXing], {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // Row 3：未解锁提示破关条件；已解锁提示可操作决策（可升星 / 传记可领魂 / 空槽 / 已武装）
    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.isUnlocked && hero.star < 5 && soulStones >= required
    const claimableBio = hero.isUnlocked
      ? ProgressionManager.getHeroClaimableBioTrialCount(hero.id)
      : 0
    const hasEmptyEquip = !heroEquip.weapon || !heroEquip.artifact

    if (!hero.isUnlocked) {
      const unlockCond = getHeroUnlockCondition(hero.id)
      const shortLock = unlockCond
        ? `封 · 破${unlockCond.scrollTitle.slice(0, 2)}拜入帐下`
        : '封 · 尚未拜入帐下'
      const lockTxt = inkText(this, textX + 7, 80, shortLock, {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const lockW = Math.round(lockTxt.width + 14)
      const lockG = this.add.graphics()
      lockG.fillStyle(0xe5dfd0, 0.96)
      lockG.fillRoundedRect(textX, 70, lockW, 20, 3)
      card.add([lockG, lockTxt])
    } else if (canUpgrade) {
      const upTxt = inkText(this, textX + 8, 80, '◆ 可点亮命星', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const upW = Math.round(upTxt.width + 16)
      const upG = this.add.graphics()
      upG.fillStyle(InkColor.cinnabar, 0.96)
      upG.fillRoundedRect(textX, 70, upW, 20, 3)
      card.add([upG, upTxt])
    } else if (claimableBio > 0) {
      const bioTxt = inkText(this, textX + 8, 80, `◆ 传记可领魂 (${claimableBio})`, {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const bioW = Math.round(bioTxt.width + 16)
      const bioG = this.add.graphics()
      bioG.fillStyle(0x8f6b18, 0.96)
      bioG.fillRoundedRect(textX, 70, bioW, 20, 3)
      card.add([bioG, bioTxt])
    } else if (hasEmptyEquip) {
      const tipStr = !heroEquip.artifact ? '未佩本命神兵' : '制式兵械槽空'
      const tipTxt = inkText(this, textX + 7, 80, tipStr, {
        size: 12,
        color: '#78520e',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const tipW = Math.round(tipTxt.width + 14)
      const tipG = this.add.graphics()
      tipG.fillStyle(0xf5ecd6, 0.96)
      tipG.fillRoundedRect(textX, 70, tipW, 20, 3)
      card.add([tipG, tipTxt])
    } else {
      const okTxt = inkText(this, textX + 7, 80, '神兵已佩齐', {
        size: 12,
        color: '#2c5929',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const okW = Math.round(okTxt.width + 14)
      const okG = this.add.graphics()
      okG.fillStyle(0xe7efe2, 0.96)
      okG.fillRoundedRect(textX, 70, okW, 20, 3)
      card.add([okG, okTxt])
    }
    void cfg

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

    return { container: card, ref: { heroId: hero.id, drawBg, nameTxt } }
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
    }
  }

  // ==================== 3. 右侧名将华盖展台 + 双子养成工作区 ====================

  private updateDetailPanel(heroId: string): void {
    const hero = this.heroes.get(heroId)
    if (!hero || !this.detailPanel) return
    const panel = this.detailPanel
    panel.removeAll(true)

    const pal = WUXING_PALETTE[hero.wuXing]
    const w = HeroListScene.DETAIL_W
    const h = Math.min(HeroListScene.BODY_H, this.cameras.main.height - HeroListScene.TOP_Y - 20)

    // 画卷主壳
    const bg = this.add.graphics()
    bg.fillStyle(0xf5f0e5, 0.96)
    bg.fillRoundedRect(0, 0, w, h, 6)
    bg.lineStyle(1.3, pal.border, 0.56)
    bg.strokeRoundedRect(0, 0, w, h, 6)
    bg.fillStyle(pal.color, 0.94)
    bg.fillRoundedRect(0, 0, w, 4, { tl: 6, tr: 6, bl: 0, br: 0 })
    drawCornerBrackets(bg, 6, 8, w - 12, h - 14, 10, 0x8f7a5a, 0.42)
    // 中央竖向细分隔线（左展台 280px ｜ 右工作区 470px）
    bg.lineStyle(1, InkColor.inkFaint, 0.24)
    bg.lineBetween(308, 18, 308, h - 18)
    panel.add(bg)

    // 左侧：名将华盖展台
    this.renderHeroShowcaseStage(panel, hero, 18, 280, h)

    // 右侧：双子养成工作区切换器
    const rightLeft = 320
    const rightW = 470
    const subTabY = 34
    const subTabW = Math.floor((rightW - 10) / 2) // 230px
    const subTabs: Array<{ key: HeroSubTab; label: string }> = [
      { key: 'loadout', label: '属性 · 佩兵与嵌石' },
      { key: 'skills', label: '战法 · 进化脉络与特质' }
    ]

    subTabs.forEach((st, idx) => {
      const cx = Math.round(rightLeft + idx * (subTabW + 10) + subTabW / 2)
      const active = this.heroSubTab === st.key
      panel.add(
        this.createStyledPillButton(cx, subTabY, subTabW, 32, st.label, {
          active,
          accent: InkColor.cinnabar,
          textHex: '#1f1b16',
          fontSize: 13,
          onClick: () => {
            if (this.heroSubTab === st.key) return
            this.heroSubTab = st.key
            SoundFX.bowSnap(0.2)
            this.updateDetailPanel(hero.id)
          }
        })
      )
    })

    if (this.heroSubTab === 'loadout') {
      this.renderLoadoutSubTab(panel, hero, rightLeft, rightW, h)
    } else {
      this.renderSkillsSubTab(panel, hero, rightLeft, rightW, h)
    }
  }

  /**
   * 3A. 左侧：名将华盖展台（大幅立像 + 星盘命星 + 武道冲穴 + 觉醒里程碑 + 演武沙盒）
   */
  private renderHeroShowcaseStage(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    stageLeft: number,
    stageW: number,
    panelH: number
  ): void {
    const stageCx = Math.round(stageLeft + stageW / 2)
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

    const stageLabels: Record<1 | 2 | 3 | 4, string> = {
      1: '阶I · 原始战法',
      2: '阶II · 神兵觉醒',
      3: '阶III · 灵石共鸣',
      4: '阶IV · 圣兽法相'
    }

    // 1. 楷体大名号 + 双矿物微标（五行职责 + 名将称号）
    panel.add(
      inkText(this, stageCx, 30, hero.name, {
        size: 26,
        variant: 'calligraphy',
        color: '#1f1b16',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const wxChipTxt = inkText(this, 0, 58, WUXING_COUNTER_SHORT[hero.wuXing], {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const titleChipTxt = inkText(this, 0, 58, cfg?.title || '五虎上将', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const wxChipW = Math.round(wxChipTxt.width + 14)
    const titleChipW = Math.round(titleChipTxt.width + 16)
    const totalChipW = wxChipW + 8 + titleChipW
    const chipStartX = Math.round(stageCx - totalChipW / 2)
    wxChipTxt.setX(Math.round(chipStartX + wxChipW / 2))
    titleChipTxt.setX(Math.round(chipStartX + wxChipW + 8 + titleChipW / 2))

    const chipG = this.add.graphics()
    chipG.fillStyle(pal.color, 0.95)
    chipG.fillRoundedRect(chipStartX, 48, wxChipW, 20, 4)
    chipG.fillStyle(InkColor.cinnabar, 0.94)
    chipG.fillRoundedRect(chipStartX + wxChipW + 8, 48, titleChipW, 20, 4)
    panel.add([chipG, wxChipTxt, titleChipTxt])

    // 2. 水墨八卦华盖立像展框（大幅 148×148，突出三国名将气场）
    const pedCy = 166
    const pedR = 84
    const pedG = this.add.graphics()
    pedG.fillStyle(pal.fill, 0.48)
    pedG.fillCircle(stageCx, pedCy, pedR)
    pedG.fillStyle(0xfcf9f2, 0.72)
    pedG.fillCircle(stageCx, pedCy, pedR - 14)
    pedG.lineStyle(1.4, pal.border, 0.72)
    pedG.strokeCircle(stageCx, pedCy, pedR)
    pedG.lineStyle(0.9, 0xa0782f, 0.42)
    pedG.strokeCircle(stageCx, pedCy, pedR - 7)

    pedG.lineStyle(1.1, pal.border, 0.45)
    for (let i = 0; i < 8; i++) {
      const rad = Phaser.Math.DegToRad(i * 45)
      pedG.lineBetween(
        stageCx + Math.cos(rad) * (pedR - 6),
        pedCy + Math.sin(rad) * (pedR - 6),
        stageCx + Math.cos(rad) * (pedR + 3),
        pedCy + Math.sin(rad) * (pedR + 3)
      )
    }
    panel.add(pedG)

    const portraitSize = 148
    const halfP = Math.round(portraitSize / 2)
    const frameG = this.add.graphics()
    frameG.fillStyle(0x1f1b16, 0.92)
    frameG.fillRoundedRect(stageCx - halfP - 2, pedCy - halfP - 2, portraitSize + 4, portraitSize + 4, 6)
    panel.add(frameG)

    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      panel.add(
        this.add.image(stageCx, pedCy, imageKey).setDisplaySize(portraitSize, portraitSize)
      )
    }

    const borderG = this.add.graphics()
    borderG.lineStyle(1.8, pal.border, 0.92)
    borderG.strokeRoundedRect(
      stageCx - halfP - 2,
      pedCy - halfP - 2,
      portraitSize + 4,
      portraitSize + 4,
      6
    )
    drawCornerBrackets(
      borderG,
      stageCx - halfP - 5,
      pedCy - halfP - 5,
      portraitSize + 10,
      portraitSize + 10,
      10,
      0xa0782f,
      0.8
    )
    panel.add(borderG)

    // 一句极简战阵定位签（y = 262）
    panel.add(
      inkText(this, stageCx, 264, HERO_ROLE_SLOGAN[hero.id] || WUXING_COUNTER_SHORT[hero.wuXing], {
        size: 13,
        color: '#383228',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    // 3. 双联精炼成长卡（将星命盘 ｜ 武道十境，砍掉冗余 4 节点里程碑重绘）
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required
    const baseCost = cfg?.deploymentCost ?? hero.deploymentCost ?? 12
    const actualCost = baseCost - getStarDeploymentCostReduction(hero.star)
    const attachPct = Math.round(getStarAttachmentRate(hero.star) * 100)
    const realmName = getMartialRealmName(hero.level)
    const lvBonusPct = Math.round(getLevelStatBonus(hero.level) * 100)

    const dualY = 286
    const dualH = 110
    const dualGap = 10
    const dualW = Math.floor((stageW - dualGap) / 2) // 135px

    // 左：将星命盘卡
    const starCard = this.add.container(stageLeft, dualY)
    const starG = this.add.graphics()
    const drawStarCard = (hovered: boolean) => {
      starG.clear()
      starG.fillStyle(hovered ? 0xfffdf8 : canUpgrade ? 0xfbf2e8 : 0xfcf9f2, 0.98)
      starG.fillRoundedRect(0, 0, dualW, dualH, 6)
      starG.lineStyle(
        hovered || canUpgrade ? 1.6 : 1.1,
        canUpgrade || hovered ? InkColor.cinnabar : 0x9c7b38,
        canUpgrade || hovered ? 0.94 : 0.52
      )
      starG.strokeRoundedRect(0, 0, dualW, dualH, 6)
    }
    drawStarCard(false)
    starCard.add(starG)
    starCard.add(
      inkText(this, Math.round(dualW / 2), 18, '将星命盘', {
        size: 12,
        color: '#78520e',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    starCard.add(
      inkText(this, Math.round(dualW / 2), 43, `${hero.star}★`, {
        size: 20,
        variant: 'body',
        color: canUpgrade ? InkText.cinnabar : '#8a6114',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    starCard.add(
      inkText(this, Math.round(dualW / 2), 67, `附着${attachPct}% · 费${actualCost}`, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    const starCueG = this.add.graphics()
    starCueG.fillStyle(canUpgrade ? InkColor.cinnabar : 0xf1ece0, 0.96)
    starCueG.fillRoundedRect(8, dualH - 26, dualW - 16, 19, 3)
    starCard.add([
      starCueG,
      inkText(
        this,
        Math.round(dualW / 2),
        dualH - 16,
        canUpgrade ? '立即升星 ▸' : hero.star < 5 ? `将魂 ${soulStones}/${required} ▸` : '五曜圆满 ▸',
        {
          size: 12,
          color: canUpgrade ? '#fbf7ee' : '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }
      )
    ])
    const starHit = this.add
      .zone(Math.round(dualW / 2), Math.round(dualH / 2), dualW, dualH)
      .setInteractive({ useHandCursor: true })
    starHit.on('pointerover', () => drawStarCard(true))
    starHit.on('pointerout', () => drawStarCard(false))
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

    // 右：武道十境卡
    const realmCard = this.add.container(stageLeft + dualW + dualGap, dualY)
    const realmG = this.add.graphics()
    const drawRealmCard = (hovered: boolean) => {
      realmG.clear()
      realmG.fillStyle(hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
      realmG.fillRoundedRect(0, 0, dualW, dualH, 6)
      realmG.lineStyle(1.1, hovered ? 0x295b7a : InkColor.inkFaint, hovered ? 0.92 : 0.44)
      realmG.strokeRoundedRect(0, 0, dualW, dualH, 6)
    }
    drawRealmCard(false)
    realmCard.add(realmG)
    realmCard.add(
      inkText(this, Math.round(dualW / 2), 18, `武道 · ${realmName}`, {
        size: 12,
        color: '#1d4663',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    realmCard.add(
      inkText(this, Math.round(dualW / 2), 43, `Lv.${hero.level}`, {
        size: 20,
        variant: 'body',
        color: '#1f1b16',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    realmCard.add(
      inkText(this, Math.round(dualW / 2), 67, `武道攻击 +${lvBonusPct}%`, {
        size: 12,
        color: '#2c5929',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    const acupCueG = this.add.graphics()
    acupCueG.fillStyle(0xe4edf1, 0.96)
    acupCueG.fillRoundedRect(8, dualH - 26, dualW - 16, 19, 3)
    realmCard.add([
      acupCueG,
      inkText(this, Math.round(dualW / 2), dualH - 16, '经脉冲穴 ▸', {
        size: 12,
        color: '#1d4663',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    ])
    const realmHit = this.add
      .zone(Math.round(dualW / 2), Math.round(dualH / 2), dualW, dualH)
      .setInteractive({ useHandCursor: true })
    realmHit.on('pointerover', () => drawRealmCard(true))
    realmHit.on('pointerout', () => drawRealmCard(false))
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

    // 4. 单行当前觉醒阶位速查条（清爽克制，点按直切战法页）
    const stageStripY = 412
    const stageStripH = 42
    const stG = this.add.graphics()
    stG.fillStyle(0xfcf9f2, 0.96)
    stG.fillRoundedRect(stageLeft, stageStripY, stageW, stageStripH, 6)
    stG.lineStyle(1, InkColor.inkFaint, 0.36)
    stG.strokeRoundedRect(stageLeft, stageStripY, stageW, stageStripH, 6)
    panel.add(stG)

    panel.add(
      inkText(this, stageLeft + 12, stageStripY + 21, `当前：${stageLabels[currentStage]}`, {
        size: 13,
        color: currentStage >= 3 ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(this, stageLeft + stageW - 12, stageStripY + 21, '查看脉络 ▸', {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )
    const stHit = this.add
      .zone(stageCx, stageStripY + 21, stageW, stageStripH)
      .setInteractive({ useHandCursor: true })
    stHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.heroSubTab = 'skills'
      this.updateDetailPanel(hero.id)
    })
    panel.add(stHit)

    // 5. 底部双直达操作钮（演武沙盒 + 本命锦囊）
    const sandboxBtnY = panelH - 86
    panel.add(
      this.createStyledPillButton(
        stageCx,
        sandboxBtnY,
        stageW,
        38,
        '◆ 演武沙盒 · 实演 4 阶战法',
        {
          active: true,
          accent: InkColor.cinnabar,
          textHex: '#fbf7ee',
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
    const bottomBtnLabel = heroAug
      ? `本命策《${heroAug.name}》 · 览锦囊 ▸`
      : '前往神兵灵石坊 ▸'
    panel.add(
      this.createStyledPillButton(stageCx, panelH - 36, stageW, 34, bottomBtnLabel, {
        active: false,
        accent: 0x8f6b18,
        textHex: '#78520e',
        fontSize: 13,
        onClick: () => {
          SoundFX.stamp(0.25)
          this.autoSave()
          if (heroAug) {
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
      })
    )
  }

  /**
   * 3B. 右子页一：属性 · 佩兵与嵌石（3+2 大字面板 + 2×2 舒展图文四槽 + 底部战法速览条）
   */
  private renderLoadoutSubTab(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    rightLeft: number,
    rightW: number,
    panelH: number
  ): void {
    // ===== 1. 五大基础属性（3 + 2 宽裕布局，去除策划说明噪音） =====
    const statHeadY = 74
    panel.add(
      inkText(this, rightLeft, statHeadY, '◆ 基础属性面板', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      this.createStyledPillButton(
        rightLeft + rightW - 46,
        statHeadY,
        92,
        24,
        '属性构成 ▸',
        {
          active: false,
          accent: InkColor.inkFaint,
          textHex: '#383228',
          fontSize: 12,
          onClick: () => {
            SoundFX.bowSnap(0.2)
            this.showStatBreakdownDialog(hero)
          }
        }
      )
    )

    const stats = this.getEffectiveStatsWithEquipment(hero)
    const atkGainPct =
      hero.baseStats.attack > 0
        ? Math.round(((stats.attack - hero.baseStats.attack) / hero.baseStats.attack) * 100)
        : 0
    const spdGainPct =
      hero.baseStats.attackSpeed > 0
        ? Math.round(
            ((stats.attackSpeed - hero.baseStats.attackSpeed) / hero.baseStats.attackSpeed) * 100
          )
        : 0
    const rngGainPct =
      hero.baseStats.attackRange > 0
        ? Math.round(
            ((stats.attackRange - hero.baseStats.attackRange) / hero.baseStats.attackRange) * 100
          )
        : 0
    const baseCritRatePct = Math.round((hero.baseStats.critRate ?? 0.1) * 100)
    const baseCritDmgPct = Math.round((hero.baseStats.critDamage ?? 0.5) * 100)
    const curCritRatePct = Math.round(stats.critRate * 100)
    const curCritDmgPct = Math.round(stats.critDamage * 100)

    const row1Stats = [
      {
        label: '攻击力',
        val: `${stats.attack}`,
        gain: atkGainPct > 0 ? `+${atkGainPct}%` : '',
        color: '#1f1b16',
        bar: 0xa33229
      },
      {
        label: '攻击速度',
        val: `${stats.attackSpeed.toFixed(2)}/s`,
        gain: spdGainPct > 0 ? `+${spdGainPct}%` : '',
        color: '#1f1b16',
        bar: 0x295b7a
      },
      {
        label: '攻击范围',
        val: `${stats.attackRange}`,
        gain: rngGainPct > 0 ? `+${rngGainPct}%` : '',
        color: '#1f1b16',
        bar: 0x3b6b38
      }
    ]
    const row2Stats = [
      {
        label: '暴击几率',
        val: `${curCritRatePct}%`,
        gain: curCritRatePct > baseCritRatePct ? `+${curCritRatePct - baseCritRatePct}%` : '',
        color: InkText.cinnabar,
        bar: InkColor.cinnabar
      },
      {
        label: '暴击伤害',
        val: `+${curCritDmgPct}%`,
        gain: curCritDmgPct > baseCritDmgPct ? `+${curCritDmgPct - baseCritDmgPct}%` : '',
        color: '#78520e',
        bar: 0x8f6b18
      }
    ]

    const drawStatCard = (
      cx: number,
      cy: number,
      cw: number,
      ch: number,
      sc: { label: string; val: string; gain: string; color: string; bar: number }
    ) => {
      const sG = this.add.graphics()
      sG.fillStyle(0xfcf9f2, 0.98)
      sG.fillRoundedRect(cx, cy, cw, ch, 5)
      sG.lineStyle(1.1, sc.gain ? sc.bar : InkColor.inkFaint, sc.gain ? 0.62 : 0.36)
      sG.strokeRoundedRect(cx, cy, cw, ch, 5)
      sG.fillStyle(sc.bar, 0.92)
      sG.fillRoundedRect(cx, cy, 4, ch, { tl: 5, bl: 5, tr: 0, br: 0 })
      panel.add(sG)

      panel.add(
        inkText(this, cx + 12, cy + 16, sc.label, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      if (sc.gain) {
        panel.add(
          inkText(this, cx + cw - 10, cy + 16, sc.gain, {
            size: 12,
            color: '#2c5929',
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )
      }
      panel.add(
        inkText(this, cx + 12, cy + 38, sc.val, {
          size: 18,
          variant: 'body',
          color: sc.color,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
    }

    const r1Gap = 10
    const r1W = Math.floor((rightW - r1Gap * 2) / 3) // 150px
    row1Stats.forEach((sc, idx) => {
      drawStatCard(rightLeft + idx * (r1W + r1Gap), 92, r1W, 55, sc)
    })

    const r2Gap = 10
    const r2W = Math.floor((rightW - r2Gap) / 2) // 230px
    row2Stats.forEach((sc, idx) => {
      drawStatCard(rightLeft + idx * (r2W + r2Gap), 155, r2W, 55, sc)
    })

    // ===== 2. 佩兵与灵石共鸣四槽（2×2 舒展大卡 230×124） =====
    const eqHeadY = 232
    panel.add(
      inkText(this, rightLeft, eqHeadY, '◆ 佩兵与双槽灵石', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      this.createStyledPillButton(
        rightLeft + rightW - 60,
        eqHeadY,
        120,
        24,
        '神兵灵石坊 ▸',
        {
          active: false,
          accent: 0x8f6b18,
          textHex: '#78520e',
          fontSize: 12,
          onClick: () =>
            this.navigateToEquipment({
              returnScene: 'HeroListScene',
              returnHeroId: hero.id,
              tab: 'artifact',
              targetHeroId: hero.id
            })
        }
      )
    )

    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const artifact = heroEquip.artifact
    const evo = artifact
      ? this.equipmentManager.getArtifactEvolutionStage(artifact.instanceId, hero.star)
      : null
    const ctx = this.getDialogContext()

    const slotGap = 10
    const slotW = Math.floor((rightW - slotGap) / 2) // 230px
    const slotH = 124
    const row1Y = 250
    const row2Y = row1Y + slotH + 10 // 384

    renderLoadoutEquipCard(
      ctx,
      panel,
      hero,
      heroEquip.weapon,
      'weapon',
      '制式兵械槽',
      rightLeft,
      row1Y,
      slotW,
      slotH,
      (instId, hId) => this.unequipEquipment(instId, hId)
    )

    renderLoadoutEquipCard(
      ctx,
      panel,
      hero,
      heroEquip.artifact,
      'artifact',
      '本命神兵槽',
      rightLeft + slotW + slotGap,
      row1Y,
      slotW,
      slotH,
      (instId, hId) => this.unequipEquipment(instId, hId)
    )

    const detail = artifact
      ? (this.equipmentManager.getEquipmentDetail(artifact.instanceId) as any)
      : (artifacts.find(
          (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
        ) as any)
    const reqWuXing = (detail?.gemSocket?.requiredWuXing || hero.wuXing) as WuXing
    const genWuXing = WuXingGeneratedBy[reqWuXing]

    renderLoadoutGemCard(
      ctx,
      panel,
      hero,
      artifact,
      'same',
      2,
      reqWuXing,
      evo?.sameGem || null,
      `2★ 同源石 (${WUXING_PALETTE[reqWuXing].char})`,
      rightLeft,
      row2Y,
      slotW,
      slotH,
      () => this.showStarDestinyDetailDialog(hero)
    )

    renderLoadoutGemCard(
      ctx,
      panel,
      hero,
      artifact,
      'generating',
      4,
      genWuXing,
      evo?.generatingGem || null,
      `4★ 相生石 (${WUXING_PALETTE[genWuXing].char})`,
      rightLeft + slotW + slotGap,
      row2Y,
      slotW,
      slotH,
      () => this.showStarDestinyDetailDialog(hero)
    )

    // ===== 3. 底部当前战法速览条（完整一句卖点，告别半截省略号） =====
    const stripY = row2Y + slotH + 12 // 520
    const stripH = Math.max(66, panelH - stripY - 18)
    const activeSkill = getSkill(hero.activeSkillId) as any
    const rawCd = Number(activeSkill?.cooldown || 8)
    const cdSec = rawCd >= 100 ? Number((rawCd / 1000).toFixed(1)) : rawCd
    const oneLiner = HERO_ACTIVE_ONE_LINER[hero.id] || '释放五行专属主动战法'

    const sBg = this.add.graphics()
    sBg.fillStyle(0xfcf9f2, 0.98)
    sBg.fillRoundedRect(rightLeft, stripY, rightW, stripH, 6)
    sBg.lineStyle(1.1, InkColor.cinnabar, 0.48)
    sBg.strokeRoundedRect(rightLeft, stripY, rightW, stripH, 6)
    sBg.fillStyle(InkColor.cinnabar, 0.94)
    sBg.fillRoundedRect(rightLeft, stripY, 4, stripH, { tl: 6, bl: 6, tr: 0, br: 0 })
    panel.add(sBg)

    panel.add(
      inkText(
        this,
        rightLeft + 14,
        stripY + 21,
        `◆ 《${activeSkill?.name || '主动战法'}》  ·  CD ${cdSec}s`,
        { size: 13, color: InkText.cinnabar, bold: true, originX: 0, originY: 0.5 }
      )
    )
    panel.add(
      inkText(this, rightLeft + 14, stripY + 46, oneLiner, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      this.createStyledPillButton(
        rightLeft + rightW - 58,
        stripY + Math.round(stripH / 2),
        96,
        30,
        '战法脉络 ▸',
        {
          active: false,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          fontSize: 12,
          onClick: () => {
            SoundFX.bowSnap(0.22)
            this.heroSubTab = 'skills'
            this.updateDetailPanel(hero.id)
          }
        }
      )
    )
  }

  private extractSkillChips(raw: string): string[] {
    const clean = raw.replace(/\s+/g, '')
    const matches = clean.match(
      /【[金水木火土]·[裂湿毒灼重]】|【[金水木火土]生[金水木火土]·[^】]+】|[\u4e00-\u9fa5]{2,4}[+-]?\d+(?:\.\d+)?[%s秒]|\d+(?:\.\d+)?%[\u4e00-\u9fa5]{2,5}|冷却-?\d+(?:\.\d+)?s/g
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

  /**
   * 3C. 右子页二：战法 · 进化脉络与特质（极简单行 4 阶步进条 + 数值芯片前置三详卡）
   */
  private renderSkillsSubTab(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    rightLeft: number,
    rightW: number,
    panelH: number
  ): void {
    const cfg = getHeroConfig(hero.id)
    const activeSkill = getSkill(hero.activeSkillId) as any
    const passiveSkill = getSkill(hero.passiveSkillId) as any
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

    const exclusiveArtifactCfg = artifacts.find(
      (a: any) => a.exclusiveHero === hero.name || a.exclusiveHeroes?.includes(hero.id)
    ) as any
    const resCfg = exclusiveArtifactCfg?.exclusiveResonance
    const ultShortName = (resCfg?.ultimateName || '圣兽法相').replace(/[《》]/g, '')

    // 1. 顶部极简单行 4 阶进化步进条（74px 高，点击任一阶直开详情，告别臃肿 6 节点树）
    const stepY = 66
    const stepH = 74
    const stepGap = 10
    const stepW = Math.floor((rightW - stepGap * 3) / 4) // 110px
    const stepItems: Array<{
      tier: 1 | 2 | 3 | 4
      title: string
      sub: string
      unlocked: boolean
      focus: SkillDetailFocus
      color: number
    }> = [
      { tier: 1, title: '① 原始战法', sub: '1★ 激活', unlocked: true, focus: 'active', color: pal.color },
      {
        tier: 2,
        title: '② 神兵觉醒',
        sub: isExclusiveEquipped ? '已佩专属' : '佩本命兵',
        unlocked: isExclusiveEquipped,
        focus: 'active',
        color: InkColor.cinnabar
      },
      {
        tier: 3,
        title: '③ 灵石共鸣',
        sub: hasGemResonance ? '双槽联动' : '2★/4★嵌石',
        unlocked: hasGemResonance,
        focus: hasGenRes ? 'genResonance' : 'sameResonance',
        color: 0x295b7a
      },
      {
        tier: 4,
        title: '④ 圣兽法相',
        sub: ultUnlocked ? '双Lv.5大成' : '5★+双Lv.5',
        unlocked: ultUnlocked,
        focus: 'ultimate',
        color: 0x8f6b18
      }
    ]

    stepItems.forEach((st, idx) => {
      const sx = rightLeft + idx * (stepW + stepGap)
      const isCur = st.tier === currentStage
      const sg = this.add.graphics()
      const drawStep = (hovered: boolean) => {
        sg.clear()
        sg.fillStyle(
          hovered ? 0xfffdf8 : isCur ? 0xfcf4e8 : st.unlocked ? 0xfcf9f2 : 0xf2ede1,
          0.98
        )
        sg.fillRoundedRect(sx, stepY, stepW, stepH, 6)
        sg.lineStyle(
          isCur ? 1.8 : 1.1,
          isCur ? InkColor.cinnabar : hovered ? st.color : InkColor.inkFaint,
          isCur || hovered ? 0.95 : 0.42
        )
        sg.strokeRoundedRect(sx, stepY, stepW, stepH, 6)
        sg.fillStyle(isCur ? InkColor.cinnabar : st.unlocked ? st.color : 0xa69b86, 0.92)
        sg.fillRoundedRect(sx, stepY, stepW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      }
      drawStep(false)
      panel.add(sg)

      panel.add(
        inkText(this, Math.round(sx + stepW / 2), stepY + 26, st.title, {
          size: 13,
          color: isCur ? InkText.cinnabar : st.unlocked ? '#1f1b16' : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      panel.add(
        inkText(this, Math.round(sx + stepW / 2), stepY + 50, st.sub, {
          size: 12,
          color: st.unlocked ? '#2c5929' : '#78520e',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      if (isCur) {
        const bgCur = this.add.graphics()
        bgCur.fillStyle(InkColor.cinnabar, 0.96)
        bgCur.fillRoundedRect(sx + stepW - 36, stepY - 6, 34, 15, 3)
        panel.add([
          bgCur,
          inkText(this, sx + stepW - 19, stepY + 1, '当前', {
            size: 12,
            color: '#fbf7ee',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        ])
      }

      const hit = this.add
        .zone(Math.round(sx + stepW / 2), Math.round(stepY + stepH / 2), stepW, stepH)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => drawStep(true))
      hit.on('pointerout', () => drawStep(false))
      hit.on('pointerdown', () => {
        SoundFX.stamp(0.22)
        this.showSkillDetailDialog(hero, st.focus)
      })
      panel.add(hit)
    })

    // 2. 三张高显数值芯片前置的清爽技能卡（零截断，权威统一术语）
    const actY = stepY + stepH + 14 // 154
    const remainH = panelH - actY - 18
    const actH = Math.round(remainH * 0.37)
    const pasH = Math.round((remainH - actH - 20) / 2)

    const rawCd = Number(activeSkill?.cooldown || 8)
    const cdSec = rawCd >= 100 ? Number((rawCd / 1000).toFixed(1)) : rawCd
    const activeTierBadge = ultUnlocked
      ? '阶IV · 圣兽法相'
      : hasGemResonance
        ? '阶III · 灵石共鸣'
        : isExclusiveEquipped
          ? '阶II · 神兵觉醒'
          : '阶I · 原始战法'

    let activeDesc = (activeSkill?.description || '造成五行战法伤害').replace(/\n/g, ' ').trim()
    if (ultUnlocked && resCfg?.ultimateDesc) {
      activeDesc = resCfg.ultimateDesc.replace(/\n/g, ' ').trim()
    } else if (isExclusiveEquipped && resCfg?.evolvedSkillDesc) {
      activeDesc = resCfg.evolvedSkillDesc.replace(/\n/g, ' ').trim()
    }

    const activeDisplayName = ultUnlocked
      ? `《${activeSkill?.name || '主动战法'}》· ${ultShortName}`
      : `《${activeSkill?.name || '主动战法'}》`

    this.renderSkillDetailCard(panel, {
      x: rightLeft,
      y: actY,
      w: rightW,
      h: actH,
      accentColor: InkColor.cinnabar,
      titleHex: InkText.cinnabar,
      chipFill: 0xf7ebe7,
      title: `◆ 主动战法 · ${activeDisplayName}`,
      rightTag: `${activeTierBadge} · CD ${cdSec}s`,
      rightTagHex: isExclusiveEquipped ? InkText.cinnabar : '#484236',
      chips: this.extractSkillChips(activeDesc),
      desc: activeDesc,
      onClick: () => this.showSkillDetailDialog(hero, ultUnlocked ? 'ultimate' : 'active')
    })

    const pasY = actY + actH + 10
    const passiveDesc = (passiveSkill?.description || '常驻战斗增益').replace(/\n/g, ' ').trim()
    this.renderSkillDetailCard(panel, {
      x: rightLeft,
      y: pasY,
      w: rightW,
      h: pasH,
      accentColor: pal.color,
      titleHex: pal.hex,
      chipFill: pal.fill,
      title: `◆ 基础被动 · 《${passiveSkill?.name || '基础被动'}》`,
      rightTag: '常驻生效',
      rightTagHex: '#2c5929',
      chips: this.extractSkillChips(passiveDesc),
      desc: passiveDesc,
      onClick: () => this.showSkillDetailDialog(hero, 'passive')
    })

    const traitY = pasY + pasH + 10
    const traitName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '')
    const traitDesc = (cfg?.star3TraitDesc || '3★觉醒武将专属联动特质').replace(/\n/g, ' ').trim()
    this.renderSkillDetailCard(panel, {
      x: rightLeft,
      y: traitY,
      w: rightW,
      h: Math.max(108, panelH - traitY - 18),
      accentColor: 0x6b4c7a,
      titleHex: '#4f3566',
      chipFill: 0xede7f0,
      title: `◆ 3★ 本命特质 · 《${traitName}》`,
      rightTag: hasStar3Trait ? '3★ 已觉醒' : '需 3★ 解锁',
      rightTagHex: hasStar3Trait ? '#2c5929' : '#78520e',
      chips: this.extractSkillChips(traitDesc),
      desc: traitDesc,
      onClick: () => this.showSkillDetailDialog(hero, 'trait3')
    })
  }

  private renderSkillDetailCard(
    panel: Phaser.GameObjects.Container,
    opts: {
      x: number
      y: number
      w: number
      h: number
      accentColor: number
      titleHex: string
      chipFill: number
      title: string
      rightTag: string
      rightTagHex: string
      chips: string[]
      desc: string
      onClick: () => void
    }
  ): void {
    const bg = this.add.graphics()
    const drawBg = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
      bg.fillRoundedRect(opts.x, opts.y, opts.w, opts.h, 6)
      bg.lineStyle(hovered ? 1.5 : 1.1, opts.accentColor, hovered ? 0.92 : 0.56)
      bg.strokeRoundedRect(opts.x, opts.y, opts.w, opts.h, 6)
      bg.fillStyle(opts.accentColor, 0.94)
      bg.fillRoundedRect(opts.x, opts.y, 4, opts.h, { tl: 6, bl: 6, tr: 0, br: 0 })
    }
    drawBg(false)
    panel.add(bg)

    panel.add(
      inkText(this, opts.x + 14, opts.y + 19, opts.title, {
        size: 13,
        color: opts.titleHex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(this, opts.x + opts.w - 12, opts.y + 19, opts.rightTag, {
        size: 12,
        color: opts.rightTagHex,
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    let descY = opts.y + 36
    if (opts.chips.length > 0) {
      let cx = opts.x + 14
      for (const label of opts.chips) {
        const ct = inkText(this, 0, opts.y + 44, label, {
          size: 12,
          color: opts.titleHex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const cw = Math.round(ct.width + 14)
        if (cx + cw > opts.x + opts.w - 12) {
          ct.destroy()
          break
        }
        ct.setX(Math.round(cx + cw / 2))
        const cg = this.add.graphics()
        cg.fillStyle(opts.chipFill, 0.96)
        cg.fillRoundedRect(cx, opts.y + 34, cw, 20, 4)
        cg.lineStyle(0.9, opts.accentColor, 0.52)
        cg.strokeRoundedRect(cx, opts.y + 34, cw, 20, 4)
        panel.add([cg, ct])
        cx += cw + 6
      }
      descY = opts.y + 62
    }

    panel.add(
      inkText(this, opts.x + 14, descY, opts.desc, {
        size: 13,
        color: '#1f1b16',
        bold: false,
        wrapWidth: opts.w - 26,
        lineSpacing: 3,
        originX: 0,
        originY: 0
      })
    )

    const hit = this.add
      .zone(
        Math.round(opts.x + opts.w / 2),
        Math.round(opts.y + opts.h / 2),
        opts.w,
        opts.h
      )
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => drawBg(true))
    hit.on('pointerout', () => drawBg(false))
    hit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      opts.onClick()
    })
    panel.add(hit)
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

    // 首次突破 2★/3★/4★/5★ 星阶时，立即弹出对应首次功能解锁水墨引导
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
