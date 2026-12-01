import Phaser from 'phaser'
import { getSkill } from '@/data/skills'
import { AUGMENT_POOL } from '@/data/augments'
import { SoundFX } from '@/effects/SoundFX'
import { Hero, WuXing, WuXingGeneratedBy, GemAffix } from '@/types'
import { EquipmentManager, EquipmentInstance } from '@/core/equipment/EquipmentManager'
import { GEM_STAT_LABELS } from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { WUXING_PALETTE } from '@/data/mechanics'
import { GemIconRenderer } from '@/rendering/GemIconRenderer'
import { getLevelStatBonus, getMartialRealmName } from '@/data/heroes/levelConfig'
import {
  getStarAttachmentRate,
  getStarDeploymentCostReduction,
  getHeroConfig,
  STAR_DESTINY_NODES
} from '@/data/heroes'
import { DamageCalculator } from '@/core/battle/DamageCalculator'
import { SaveManager } from '@/core/save/SaveManager'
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
  renderSkillEvolutionMap,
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
  private equipmentManager: EquipmentManager
  private claimedBioTrials: Set<string> = new Set()

  constructor() {
    super({ key: 'HeroListScene' })
    this.equipmentManager = EquipmentManager.getInstance()
  }

  init(data?: { heroId?: string; returnHeroId?: string; subTab?: HeroSubTab }): void {
    const saveManager = SaveManager.getInstance()
    const currentSave = saveManager.getCurrentSave()
    this.claimedBioTrials = new Set(currentSave?.claimedBioTrials || [])
    this.heroes = saveManager.loadHeroes()
    this.initialHeroId = data?.heroId || data?.returnHeroId || null
    this.heroSubTab = data?.subTab === 'skills' ? 'skills' : 'loadout'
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
      this.scene.start('TitleScene')
    })

    const targetHero =
      (this.initialHeroId && this.heroes.get(this.initialHeroId)) ||
      Array.from(this.heroes.values())[0]
    if (targetHero) {
      this.selectHero(targetHero.id)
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

    // Row 2：武道境界 · 部署军费
    const baseCost = cfg?.deploymentCost ?? hero.deploymentCost ?? 12
    const actualCost = baseCost - getStarDeploymentCostReduction(hero.star)
    const realmName = getMartialRealmName(hero.level)
    card.add(
      inkText(this, textX, 52, `武道${realmName}  ·  军费 ${actualCost}`, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // Row 3：佩兵嵌石高对比状态胶囊 + 可升星提示
    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const evo = heroEquip.artifact
      ? this.equipmentManager.getArtifactEvolutionStage(heroEquip.artifact.instanceId)
      : null
    const gemCount = (evo?.sameGem ? 1 : 0) + (evo?.generatingGem ? 1 : 0)
    const equipCount = (heroEquip.weapon ? 1 : 0) + (heroEquip.artifact ? 1 : 0)
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required

    const equipNote = equipCount > 0 ? (heroEquip.artifact ? '佩本命神兵' : '佩兵械') : '素身待装'
    const gemNote = gemCount > 0 ? ` · 嵌${gemCount}石` : ''
    const noteStr = `${equipNote}${gemNote}`

    const noteTxt = inkText(this, textX + 6, 80, noteStr, {
      size: 12,
      color: equipCount + gemCount > 0 ? '#2c5929' : '#383228',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const noteW = Math.round(noteTxt.width + 12)
    const noteG = this.add.graphics()
    noteG.fillStyle(equipCount + gemCount > 0 ? 0xe7efe2 : 0xf0ebe0, 0.96)
    noteG.fillRoundedRect(textX, 70, noteW, 20, 3)
    card.add([noteG, noteTxt])

    if (canUpgrade) {
      const upTxt = inkText(this, w - 16, 80, '◆ 可升星', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const upW = Math.round(upTxt.width + 12)
      const upG = this.add.graphics()
      upG.fillStyle(InkColor.cinnabar, 0.96)
      upG.fillRoundedRect(w - 10 - upW, 70, upW, 20, 3)
      card.add([upG, upTxt])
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
      ? this.equipmentManager.getArtifactEvolutionStage(artifactInst.instanceId)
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

    // 2. 水墨八卦华盖立像展框（136×136）
    const pedCy = 156
    const pedR = 76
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

    const portraitSize = 130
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

    // 3. 可点击【将星命盘】互动卡（y = 244 .. 314）
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required
    const baseCost = cfg?.deploymentCost ?? hero.deploymentCost ?? 12
    const actualCost = baseCost - getStarDeploymentCostReduction(hero.star)
    const attachPct = Math.round(getStarAttachmentRate(hero.star) * 100)

    const starY = 244
    const starH = 70
    const starCard = this.add.container(stageLeft, starY)
    const starG = this.add.graphics()
    const drawStarCard = (hovered: boolean) => {
      starG.clear()
      starG.fillStyle(hovered ? 0xfffdf8 : canUpgrade ? 0xfbf2e8 : 0xfcf9f2, 0.98)
      starG.fillRoundedRect(0, 0, stageW, starH, 6)
      starG.lineStyle(
        hovered || canUpgrade ? 1.5 : 1.1,
        canUpgrade || hovered ? InkColor.cinnabar : 0x9c7b38,
        canUpgrade || hovered ? 0.92 : 0.52
      )
      starG.strokeRoundedRect(0, 0, stageW, starH, 6)
    }
    drawStarCard(false)
    starCard.add(starG)

    starCard.add(
      inkText(this, 12, 17, '将星命盘', {
        size: 12,
        color: '#78520e',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    starCard.add(
      inkText(this, stageW - 12, 17, `${'★'.repeat(hero.star)}${'☆'.repeat(5 - hero.star)}`, {
        size: 14,
        color: '#8a6114',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )
    starCard.add(
      inkText(this, 12, 37, `普攻附着 ${attachPct}%  ·  军费 ${actualCost}`, {
        size: 12,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    const soulRightStr = hero.star < 5 ? `将魂 ${soulStones}/${required}` : '五曜圆满'
    starCard.add(
      inkText(this, stageW - 12, 37, soulRightStr, {
        size: 12,
        color: canUpgrade ? InkText.cinnabar : '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const cueG = this.add.graphics()
    cueG.fillStyle(canUpgrade ? InkColor.cinnabar : 0xf1ece0, 0.96)
    cueG.fillRoundedRect(8, starH - 22, stageW - 16, 17, 3)
    const cueStr =
      hero.star < 5
        ? canUpgrade
          ? '◆ 将魂充盈 · 点击立即点亮命星 ▸'
          : '点击览阅命盘 · 领取传记将魂 ▸'
        : '点击览阅 1★~5★ 将星命盘 ▸'
    starCard.add([
      cueG,
      inkText(this, Math.round(stageW / 2), starH - 13, cueStr, {
        size: 12,
        color: canUpgrade ? '#fbf7ee' : '#383228',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    ])

    const starHit = this.add
      .zone(Math.round(stageW / 2), Math.round(starH / 2), stageW, starH)
      .setInteractive({ useHandCursor: true })
    starHit.on('pointerover', () => drawStarCard(true))
    starHit.on('pointerout', () => drawStarCard(false))
    starHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.22)
      this.showStarDestinyDetailDialog(hero)
    })
    starCard.add(starHit)
    panel.add(starCard)

    // 4. 可点击【武道十境】冲穴卡（y = 324 .. 376）
    const realmY = 324
    const realmH = 52
    const realmName = getMartialRealmName(hero.level)
    const lvBonusPct = Math.round(getLevelStatBonus(hero.level) * 100)
    const realmCard = this.add.container(stageLeft, realmY)
    const realmG = this.add.graphics()
    const drawRealmCard = (hovered: boolean) => {
      realmG.clear()
      realmG.fillStyle(hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
      realmG.fillRoundedRect(0, 0, stageW, realmH, 6)
      realmG.lineStyle(1.1, hovered ? 0x295b7a : InkColor.inkFaint, hovered ? 0.9 : 0.42)
      realmG.strokeRoundedRect(0, 0, stageW, realmH, 6)
    }
    drawRealmCard(false)
    realmCard.add(realmG)

    realmCard.add(
      inkText(this, 12, 18, `Lv.${hero.level}  ·  武道${realmName}`, {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    realmCard.add(
      inkText(this, 12, 37, `武道攻击加成 +${lvBonusPct}%`, {
        size: 12,
        color: '#2c5929',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    const acupBg = this.add.graphics()
    acupBg.fillStyle(0xe4edf1, 0.96)
    acupBg.fillRoundedRect(stageW - 92, 14, 80, 24, 4)
    acupBg.lineStyle(1, 0x295b7a, 0.58)
    acupBg.strokeRoundedRect(stageW - 92, 14, 80, 24, 4)
    realmCard.add([
      acupBg,
      inkText(this, stageW - 52, 26, '经脉冲穴 ▸', {
        size: 12,
        color: '#1d4663',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    ])

    const realmHit = this.add
      .zone(Math.round(stageW / 2), Math.round(realmH / 2), stageW, realmH)
      .setInteractive({ useHandCursor: true })
    realmHit.on('pointerover', () => drawRealmCard(true))
    realmHit.on('pointerout', () => drawRealmCard(false))
    realmHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.22)
      this.showLevelDetailDialog(hero)
    })
    realmCard.add(realmHit)
    panel.add(realmCard)

    // 5. 四阶觉醒里程碑卡（y = 386 .. 468）
    const mileY = 386
    const mileH = 82
    const mCardG = this.add.graphics()
    mCardG.fillStyle(0xfcf9f2, 0.96)
    mCardG.fillRoundedRect(stageLeft, mileY, stageW, mileH, 6)
    mCardG.lineStyle(1, InkColor.inkFaint, 0.36)
    mCardG.strokeRoundedRect(stageLeft, mileY, stageW, mileH, 6)
    panel.add(mCardG)

    panel.add(
      inkText(this, stageCx, mileY + 19, `武道觉醒 · ${stageLabels[currentStage]}`, {
        size: 13,
        color: currentStage >= 3 ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const milestones = [
      { label: '原始', active: true },
      { label: '神兵', active: isExclusiveEquipped },
      { label: '共鸣', active: hasSameRes || hasGenRes },
      { label: '法相', active: ultUnlocked }
    ]
    const dotY = mileY + 46
    const dotSpan = 204
    const dotStartX = Math.round(stageCx - dotSpan / 2)
    const dotStep = Math.round(dotSpan / 3)
    const mG = this.add.graphics()
    mG.lineStyle(2, 0xd4cab5, 0.9)
    mG.lineBetween(dotStartX, dotY, dotStartX + dotSpan, dotY)
    milestones.forEach((m, i) => {
      const mx = dotStartX + i * dotStep
      if (i > 0 && m.active && milestones[i - 1].active) {
        mG.lineStyle(2.2, InkColor.cinnabar, 0.92)
        mG.lineBetween(dotStartX + (i - 1) * dotStep, dotY, mx, dotY)
      }
      mG.fillStyle(m.active ? InkColor.cinnabar : 0xf4efe4, 1)
      mG.fillCircle(mx, dotY, 5.5)
      mG.lineStyle(1.4, m.active ? InkColor.cinnabar : 0x8f8572, 1)
      mG.strokeCircle(mx, dotY, 5.5)

      panel.add(
        inkText(this, mx, dotY + 19, m.label, {
          size: 12,
          color: m.active ? InkText.cinnabar : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    })
    panel.add(mG)

    // 6. 底部双直达操作钮（演武沙盒 + 本命锦囊）
    const sandboxBtnY = panelH - 80
    panel.add(
      this.createStyledPillButton(
        stageCx,
        sandboxBtnY,
        stageW,
        36,
        '◆ 演武沙盒 · 预览 4 阶战法',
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
      this.createStyledPillButton(stageCx, panelH - 34, stageW, 34, bottomBtnLabel, {
        active: false,
        accent: 0x8f6b18,
        textHex: '#78520e',
        fontSize: 13,
        onClick: () => {
          SoundFX.stamp(0.25)
          this.autoSave()
          if (heroAug) {
            this.scene.start('AugmentCompendiumScene', { augmentId: heroAug.id })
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
    // ===== 1. 五大基础属性（3 + 2 宽裕布局） =====
    const statHeadY = 74
    panel.add(
      inkText(this, rightLeft, statHeadY, '◆ 五大基础属性 · 局外增益 ≤ +50%', {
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
      ? this.equipmentManager.getArtifactEvolutionStage(artifact.instanceId)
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

    // ===== 3. 底部当前战法速览条（点击切换至战法脉络页签） =====
    const stripY = row2Y + slotH + 12 // 520
    const stripH = Math.max(66, panelH - stripY - 18)
    const activeSkill = getSkill(hero.activeSkillId) as any
    const rawCd = Number(activeSkill?.cooldown || 8)
    const cdSec = rawCd >= 100 ? Number((rawCd / 1000).toFixed(1)) : rawCd
    const isExclusive = Boolean(
      artifact && this.equipmentManager.isExclusiveForHero(artifact.instanceId, hero.id, hero.name)
    )
    const resCfg = detail?.exclusiveResonance
    const rawPreview = (
      (isExclusive && resCfg?.baseEffectDescription) ||
      activeSkill?.description ||
      '释放五行专属主动战法'
    )
      .replace(/\n/g, ' ')
      .trim()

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
        `◆ 当前战法 · 《${activeSkill?.name || '主动战法'}》  ·  CD ${cdSec}s`,
        { size: 13, color: InkText.cinnabar, bold: true, originX: 0, originY: 0.5 }
      )
    )
    const maxPreviewW = rightW - 14 - 120
    const previewTxt = inkText(this, rightLeft + 14, stripY + 46, rawPreview, {
      size: 12,
      color: '#383228',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    if (previewTxt.width > maxPreviewW) {
      let cut = rawPreview.length - 1
      while (cut > 8 && previewTxt.width > maxPreviewW) {
        cut--
        previewTxt.setText(`${rawPreview.slice(0, cut)}…`)
      }
    }
    panel.add(previewTxt)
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

  /**
   * 3C. 右子页二：战法 · 进化脉络与特质（三层脉络图 + 零截断完整三详卡）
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

    panel.add(
      inkText(this, rightLeft, 72, '◆ 武道技能进化脉络（点击任一节点查全阶详析）', {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 1. 自适应三层交互式脉络图（470 × 174）
    const evoState = renderSkillEvolutionMap(
      this.getDialogContext(),
      panel,
      hero,
      84,
      rightW,
      (focus) => this.showSkillDetailDialog(hero, focus),
      rightLeft
    )

    const { isExclusiveEquipped, hasGemResonance, ultUnlocked, hasStar3Trait, resCfg, ultShortName } =
      evoState

    // 2. 完整版【主动战法】详卡（零截断 13px 高清正文）
    const actY = evoState.bottomY + 10 // ~270
    const remainH = panelH - actY - 18
    const actH = Math.round(remainH * 0.4)
    const pasH = Math.round((remainH - actH - 18) / 2)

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
    if (ultUnlocked && resCfg?.dualLv5UltimateDescription) {
      activeDesc = resCfg.dualLv5UltimateDescription.replace(/\n/g, ' ').trim()
    } else if (isExclusiveEquipped && resCfg?.baseEffectDescription) {
      activeDesc = resCfg.baseEffectDescription.replace(/\n/g, ' ').trim()
    }

    const activeDisplayName = ultUnlocked
      ? `《${activeSkill?.name || '主动战法'}》 · ${ultShortName}`
      : isExclusiveEquipped
        ? `《${activeSkill?.name || '主动战法'}》（神兵觉醒）`
        : `《${activeSkill?.name || '主动战法'}》`

    this.renderSkillDetailCard(panel, {
      x: rightLeft,
      y: actY,
      w: rightW,
      h: actH,
      accentColor: InkColor.cinnabar,
      titleHex: InkText.cinnabar,
      title: `◆ 主动战法 · ${activeDisplayName}`,
      rightTag: `${activeTierBadge} · CD ${cdSec}s`,
      rightTagHex: isExclusiveEquipped ? InkText.cinnabar : '#484236',
      desc: activeDesc,
      onClick: () => this.showSkillDetailDialog(hero, ultUnlocked ? 'ultimate' : 'active')
    })

    // 3. 完整版【基础被动】独立卡
    const pasY = actY + actH + 9
    const passiveDesc = (passiveSkill?.description || '常驻战斗增益').replace(/\n/g, ' ').trim()
    this.renderSkillDetailCard(panel, {
      x: rightLeft,
      y: pasY,
      w: rightW,
      h: pasH,
      accentColor: pal.color,
      titleHex: pal.hex,
      title: `◆ 基础被动 · 《${passiveSkill?.name || '基础被动'}》`,
      rightTag: '常驻生效',
      rightTagHex: '#2c5929',
      desc: passiveDesc,
      onClick: () => this.showSkillDetailDialog(hero, 'passive')
    })

    // 4. 完整版【3★ 本命特质】独立卡
    const traitY = pasY + pasH + 9
    const traitName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '')
    const traitDesc = (cfg?.star3TraitDesc || '3★觉醒武将专属联动特质').replace(/\n/g, ' ').trim()
    this.renderSkillDetailCard(panel, {
      x: rightLeft,
      y: traitY,
      w: rightW,
      h: Math.max(82, panelH - traitY - 18),
      accentColor: 0x6b4c7a,
      titleHex: '#4f3566',
      title: `◆ 3★ 本命特质 · 《${traitName}》`,
      rightTag: hasStar3Trait ? '3★ 已觉醒' : '需 3★ 解锁',
      rightTagHex: hasStar3Trait ? '#2c5929' : '#78520e',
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
      title: string
      rightTag: string
      rightTagHex: string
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
      inkText(this, opts.x + 14, opts.y + 18, opts.title, {
        size: 13,
        color: opts.titleHex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(this, opts.x + opts.w - 12, opts.y + 18, opts.rightTag, {
        size: 12,
        color: opts.rightTagHex,
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )
    panel.add(
      inkText(this, opts.x + 14, opts.y + 33, opts.desc, {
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
    const gemBonuses = this.equipmentManager.getHeroGemStatBonuses(hero.id)
    const heroEquipment = this.equipmentManager.getHeroEquipment(hero.id)

    let flatEquipAtk = 0
    let flatEquipSpd = 0
    let flatEquipRng = 0
    let pctEquipAtk = 0
    let pctEquipSpd = 0
    let pctEquipRng = 0
    let equipCritRate = 0
    let equipCritDmg = 0

    const accumulateEquip = (inst: EquipmentInstance | null) => {
      if (!inst) return
      if (inst.type === 'artifact') {
        const affixes = this.equipmentManager.ensureArtifactStatAffixes(inst)
        for (const af of affixes) {
          if (af.stat === 'attack') pctEquipAtk += af.value
          else if (af.stat === 'attackSpeed') pctEquipSpd += af.value
          else if (af.stat === 'attackRange') pctEquipRng += af.value
          else if (af.stat === 'critRate') equipCritRate += af.value
          else if (af.stat === 'critDamage') equipCritDmg += af.value
        }
        return
      }
      const d = this.equipmentManager.getEquipmentDetail(inst.instanceId) as any
      if (!d) return
      if (d.bonuses) {
        flatEquipAtk += d.bonuses.attack || 0
        flatEquipSpd += d.bonuses.attackSpeed || 0
        flatEquipRng += d.bonuses.attackRange || 0
      }
      if (d.bonus) {
        pctEquipAtk += d.bonus.attackPercent || 0
        pctEquipSpd += d.bonus.attackSpeedPercent || 0
        pctEquipRng += d.bonus.attackRangePercent || 0
        equipCritRate += d.bonus.critRateBonus || 0
        equipCritDmg += d.bonus.critDamageBonus || 0
      }
    }

    accumulateEquip(heroEquipment.weapon)
    accumulateEquip(heroEquipment.artifact)

    const equipAtkPct =
      pctEquipAtk + (hero.baseStats.attack > 0 ? flatEquipAtk / hero.baseStats.attack : 0)
    const totalOutAtkBonus = DamageCalculator.clampOutOfBattleBonus(
      levelBonus + gemBonuses.attackPercent + equipAtkPct
    )
    const attack = Math.floor(hero.baseStats.attack * (1 + totalOutAtkBonus))

    const equipSpdPct =
      pctEquipSpd + (hero.baseStats.attackSpeed > 0 ? flatEquipSpd / hero.baseStats.attackSpeed : 0)
    const totalOutSpdBonus = DamageCalculator.clampOutOfBattleBonus(
      gemBonuses.attackSpeedPercent + equipSpdPct
    )
    const attackSpeed = Number((hero.baseStats.attackSpeed * (1 + totalOutSpdBonus)).toFixed(2))

    const equipRngPct =
      pctEquipRng +
      (hero.baseStats.attackRange > 0
        ? (flatEquipRng + gemBonuses.attackRangeFlat) / hero.baseStats.attackRange
        : 0)
    const totalOutRngBonus = DamageCalculator.clampOutOfBattleBonus(equipRngPct)
    const attackRange = Math.floor(hero.baseStats.attackRange * (1 + totalOutRngBonus))

    const critRate = Math.min(
      0.85,
      (hero.baseStats.critRate ?? 0.1) + gemBonuses.critRateBonus + equipCritRate
    )
    const critDamage =
      (hero.baseStats.critDamage ?? 0.5) + gemBonuses.critDamageBonus + equipCritDmg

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
