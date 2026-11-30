import Phaser from 'phaser'
import { getSkill } from '@/data/skills'
import { AUGMENT_POOL } from '@/data/augments'
import { SoundFX } from '@/effects/SoundFX'
import {
  Hero,
  WuXing,
  WuXingGeneratedBy,
  GemAffix
} from '@/types'
import { EquipmentManager, EquipmentInstance } from '@/core/equipment/EquipmentManager'
import { GEM_STAT_LABELS } from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { WUXING_PALETTE } from '@/data/mechanics'
import { GemIconRenderer } from '@/rendering/GemIconRenderer'
import {
  getLevelStatBonus,
  getMartialRealmName
} from '@/data/heroes/levelConfig'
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

interface RosterCardRef {
  heroId: string
  drawBg: (selected: boolean, hovered: boolean) => void
  nameTxt: Phaser.GameObjects.Text
}

/**
 * 【聚贤武将】场景（宋明水墨长卷典藏版）
 *
 * UED 核心设计：
 * 1. 全站一致宋画卷首题眉（将 · 聚贤武将 | 五虎将星录 · 武道十境）+ `shutdown` 完整资源回收；
 * 2. 左栏五虎名册卷（340×618）：带边框折角与置顶题条，修复旧版重复渲染文字泄漏，卡片直观展示星级、境界、军费、佩兵嵌石与可升星提示；
 * 3. 右栏一屏三区（792×618）：
 *    - 第一区：名将档案横幅（境界/星级交互钮 + 属性构成）+ 五大基础属性卡；
 *    - 第二区：装备与灵石四槽（对称紧凑排布，杜绝双词条溢出 + 一键跳转神兵灵石坊）；
 *    - 第三区：自适应 4 列武道技能进化脉络图（`当前`骑框徽标零遮挡）+ 点击可展的主动/被动双详卡 + 演武沙盒/本命策直达。
 */
export default class HeroListScene extends Phaser.Scene {
  private static readonly CONTENT_TOTAL_W = 1148
  private static readonly LEFT_W = 340
  private static readonly COL_GAP = 16
  private static readonly DETAIL_W = 792 // 340 + 16 + 792 = 1148
  private static readonly TOP_Y = 82
  private static readonly BODY_H = 618
  private static readonly DETAIL_PAD = 22
  private static readonly DETAIL_CONTENT_W = 748 // 792 - 44

  private heroes!: Map<string, Hero>
  private selectedHeroId: string | null = null
  private initialHeroId: string | null = null
  private sandboxTier: 1 | 2 | 3 | 4 = 1

  private shanshuiBg: ShanshuiShaderHandle | null = null
  private headerContainer: Phaser.GameObjects.Container | null = null
  private rosterShellContainer: Phaser.GameObjects.Container | null = null
  private rosterListContainer: Phaser.GameObjects.Container | null = null
  private rosterCardRefs: RosterCardRef[] = []
  private detailPanel: Phaser.GameObjects.Container | null = null

  private leftX = 66
  private detailX = 422
  private equipmentManager: EquipmentManager
  private claimedBioTrials: Set<string> = new Set()

  constructor() {
    super({ key: 'HeroListScene' })
    this.equipmentManager = EquipmentManager.getInstance()
  }

  init(data?: { heroId?: string; returnHeroId?: string }): void {
    const saveManager = SaveManager.getInstance()
    const currentSave = saveManager.getCurrentSave()
    this.claimedBioTrials = new Set(currentSave?.claimedBioTrials || [])
    this.heroes = saveManager.loadHeroes()
    this.initialHeroId = data?.heroId || data?.returnHeroId || null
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

    // 1. 宣纸底纹 + GLSL 水墨山水长卷
    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2025,
      includeAccents: true
    })
    this.createScrollFrame(width, height)

    // 2. 初始化灵石图标纹理
    GemIconRenderer.init(this)

    // 3. 居中卷首题眉
    this.createHeader(width)

    // 4. 左栏五虎名册卷 + 右栏详录容器
    this.buildRosterShell(height)
    this.renderRoster()
    this.detailPanel = this.add.container(this.detailX, HeroListScene.TOP_Y)
    this.detailPanel.setDepth(10)

    // 5. 返回按钮
    createPageBackButton(this, () => {
      SoundFX.stamp(0.4)
      try {
        this.autoSave()
      } catch (e) {
        console.warn('HeroList autoSave failed:', e)
      }
      this.scene.start('TitleScene')
    })

    // 6. 默认选中武将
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
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const subText = inkText(this, 0, 1, '五虎将星录 · 武道十境', {
      size: 13,
      color: InkText.faint,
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
        bg.fillStyle(opts.accent, hovered ? 1.0 : 0.95)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, 0xf8f3e6, 0.55)
        bg.strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 3.5)
      } else {
        bg.fillStyle(hovered ? 0xf8f3e8 : InkColor.paperPanel, hovered ? 0.96 : 0.86)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, hovered ? opts.accent : InkColor.inkFaint, hovered ? 0.9 : 0.44)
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
    bg.fillStyle(0xf3ede1, 0.93)
    bg.fillRoundedRect(0, 0, w, h, 6)
    bg.lineStyle(1.3, InkColor.inkFaint, 0.44)
    bg.strokeRoundedRect(0, 0, w, h, 6)
    drawCornerBrackets(bg, 5, 5, w - 10, h - 10, 10, 0x8f7a5a, 0.44)

    // 置顶题头栏
    bg.fillStyle(InkColor.paperDeep, 0.72)
    bg.fillRoundedRect(1, 1, w - 2, 38, { tl: 6, tr: 6, bl: 0, br: 0 })
    bg.lineStyle(1, InkColor.inkFaint, 0.28)
    bg.lineBetween(1, 39, w - 1, 39)
    this.rosterShellContainer.add(bg)

    this.rosterShellContainer.add(
      inkText(this, 14, 20, `◆ 五虎上将 (${this.heroes.size})`, {
        size: 14,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.rosterShellContainer.add(
      inkText(this, w - 14, 20, '全员平权 · 齐阵出征', {
        size: 12,
        color: InkText.faint,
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

    const cardW = HeroListScene.LEFT_W - 20 // 320px
    const cardH = 104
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
      const fill = selected ? 0xfcf8ef : hovered ? 0xf8f3e8 : 0xf5efe3
      bg.fillStyle(fill, 0.97)
      bg.fillRoundedRect(0, 0, w, h, 5)
      bg.lineStyle(
        selected ? 1.8 : hovered ? 1.3 : 1.0,
        selected ? InkColor.cinnabar : hovered ? pal.border : InkColor.inkFaint,
        selected ? 0.95 : hovered ? 0.8 : 0.34
      )
      bg.strokeRoundedRect(0, 0, w, h, 5)
      bg.fillStyle(selected ? InkColor.cinnabar : pal.color, 0.94)
      bg.fillRoundedRect(0, 0, 4, h, { tl: 5, bl: 5, tr: 0, br: 0 })
    }
    drawBg(isSelected, false)
    card.add(bg)

    // 左侧水墨肖像画框
    const frameX = 12
    const frameY = 16
    const frameS = 72
    const frameG = this.add.graphics()
    frameG.fillStyle(pal.fill, 0.82)
    frameG.fillRoundedRect(frameX, frameY, frameS, frameS, 5)
    frameG.lineStyle(1.2, pal.border, 0.72)
    frameG.strokeRoundedRect(frameX, frameY, frameS, frameS, 5)
    card.add(frameG)

    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      card.add(
        this.add
          .image(frameX + frameS / 2, frameY + frameS / 2, imageKey)
          .setDisplaySize(66, 66)
      )
    }

    const textX = 96

    // Row 1：姓名 + 五行小印 + 右对齐星级
    const nameTxt = inkText(this, textX, 23, hero.name, {
      size: 17,
      color: isSelected ? InkText.cinnabar : InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    card.add(nameTxt)

    const wxTagX = Math.round(textX + nameTxt.width + 6)
    const wxG = this.add.graphics()
    wxG.fillStyle(pal.fill, 0.95)
    wxG.fillRoundedRect(wxTagX, 14, 20, 18, 3)
    wxG.lineStyle(0.9, pal.border, 0.7)
    wxG.strokeRoundedRect(wxTagX, 14, 20, 18, 3)
    const wxT = inkText(this, wxTagX + 10, 23, pal.char, {
      size: 12,
      color: pal.hex,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    card.add([wxG, wxT])

    card.add(
      inkText(this, w - 10, 23, `${'★'.repeat(hero.star)}${'☆'.repeat(5 - hero.star)}`, {
        size: 13,
        color: '#a0782f',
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
      inkText(this, textX, 51, `武道 ${realmName}  ·  军费 ${actualCost}`, {
        size: 12,
        color: InkText.wash,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // Row 3：佩兵嵌石状态胶囊 + 可升星提示
    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const evo = heroEquip.artifact
      ? this.equipmentManager.getArtifactEvolutionStage(heroEquip.artifact.instanceId)
      : null
    const gemCount = (evo?.sameGem ? 1 : 0) + (evo?.generatingGem ? 1 : 0)
    const equipCount = (heroEquip.weapon ? 1 : 0) + (heroEquip.artifact ? 1 : 0)
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required

    const equipNote = equipCount > 0 ? (heroEquip.artifact ? '佩本命神兵' : '佩兵械') : '素身'
    const gemNote = gemCount > 0 ? ` · 嵌${gemCount}石` : ''
    const noteStr = `${equipNote}${gemNote}`

    const noteTxt = inkText(this, textX + 6, 78, noteStr, {
      size: 12,
      color: equipCount + gemCount > 0 ? '#336130' : InkText.faint,
      bold: equipCount + gemCount > 0,
      originX: 0,
      originY: 0.5
    })
    const noteW = Math.round(noteTxt.width + 12)
    const noteG = this.add.graphics()
    noteG.fillStyle(equipCount + gemCount > 0 ? 0xe7efe2 : InkColor.paperDeep, 0.85)
    noteG.fillRoundedRect(textX, 68, noteW, 20, 3)
    card.add([noteG, noteTxt])

    if (canUpgrade) {
      const upTxt = inkText(this, w - 16, 78, '◆ 可升星', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const upW = Math.round(upTxt.width + 12)
      const upG = this.add.graphics()
      upG.fillStyle(InkColor.cinnabar, 0.94)
      upG.fillRoundedRect(w - 10 - upW, 68, upW, 20, 3)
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
      ref.nameTxt.setColor(selected ? InkText.cinnabar : InkText.strong)
    }
  }

  // ==================== 3. 右侧名将详录卷（一屏三区） ====================

  private updateDetailPanel(heroId: string): void {
    const hero = this.heroes.get(heroId)
    if (!hero || !this.detailPanel) return
    const panel = this.detailPanel
    panel.removeAll(true)

    const pal = WUXING_PALETTE[hero.wuXing]
    const w = HeroListScene.DETAIL_W
    const h = Math.min(HeroListScene.BODY_H, this.cameras.main.height - HeroListScene.TOP_Y - 20)

    const bg = this.add.graphics()
    bg.fillStyle(0xf3ede1, 0.95)
    bg.fillRoundedRect(0, 0, w, h, 6)
    bg.lineStyle(1.3, pal.border, 0.56)
    bg.strokeRoundedRect(0, 0, w, h, 6)
    bg.fillStyle(pal.color, 0.94)
    bg.fillRoundedRect(0, 0, w, 4, { tl: 6, tr: 6, bl: 0, br: 0 })
    drawCornerBrackets(bg, 6, 8, w - 12, h - 14, 10, 0x8f7a5a, 0.42)
    panel.add(bg)

    let y = 14
    y = this.renderHeroHeaderAndStats(panel, hero, y)
    y += 12
    y = this.renderEquipmentAndGemSection(panel, hero, y)
    y += 12
    this.renderLiveSkillsSection(panel, hero, y, h)
  }

  /**
   * 第一区：名将档案横幅 + 五大基础属性卡
   */
  private renderHeroHeaderAndStats(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    y: number
  ): number {
    const pad = HeroListScene.DETAIL_PAD
    const contentW = HeroListScene.DETAIL_CONTENT_W
    const cfg = getHeroConfig(hero.id)
    const pal = WUXING_PALETTE[hero.wuXing]
    const imageKey = this.getHeroImageKey(hero.id)

    // 顶部名将档案横幅
    const bannerH = 74
    const bG = this.add.graphics()
    bG.fillStyle(pal.fill, 0.55)
    bG.fillRoundedRect(pad, y, contentW, bannerH, 6)
    bG.lineStyle(1.1, pal.border, 0.48)
    bG.strokeRoundedRect(pad, y, contentW, bannerH, 6)

    // 肖像画框
    const avSize = 58
    const avLeft = pad + 10
    const avTop = y + 8
    bG.fillStyle(0xfbf7ee, 0.96)
    bG.fillRoundedRect(avLeft, avTop, avSize, avSize, 5)
    bG.lineStyle(1.4, pal.border, 0.85)
    bG.strokeRoundedRect(avLeft, avTop, avSize, avSize, 5)
    panel.add(bG)

    if (this.textures.exists(imageKey)) {
      panel.add(
        this.add
          .image(avLeft + avSize / 2, avTop + avSize / 2, imageKey)
          .setDisplaySize(52, 52)
      )
    }

    const infoX = avLeft + avSize + 14
    const row1Y = y + 24

    // 姓名 + 五行印
    const nameText = inkText(this, infoX, row1Y, hero.name, {
      size: 22,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    panel.add(nameText)

    const sealLeft = Math.round(infoX + nameText.width + 8)
    const sealG = this.add.graphics()
    sealG.fillStyle(pal.color, 0.95)
    sealG.fillRoundedRect(sealLeft, row1Y - 10, 34, 20, 3)
    const sealTxt = inkText(this, sealLeft + 17, row1Y, `${pal.char}系`, {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    panel.add([sealG, sealTxt])

    // 境界等级按钮
    const realmName = getMartialRealmName(hero.level)
    const lvBtnW = 142
    const lvBtnCx = Math.round(sealLeft + 34 + 12 + lvBtnW / 2)
    const lvBtn = this.createStyledPillButton(
      lvBtnCx,
      row1Y,
      lvBtnW,
      26,
      `Lv.${hero.level} 武道${realmName} ▾`,
      {
        active: false,
        accent: InkColor.ink,
        textHex: InkText.strong,
        onClick: () => {
          SoundFX.bowSnap(0.2)
          this.showLevelDetailDialog(hero)
        }
      }
    )
    panel.add(lvBtn)

    // 星级命盘按钮
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required
    const starStr = `${'★'.repeat(hero.star)}${'☆'.repeat(5 - hero.star)}`
    const starLabel = canUpgrade ? `${starStr} 可升星!` : `${starStr} ${hero.star}★ ▾`
    const starBtnW = 152
    const starBtnCx = Math.round(lvBtnCx + lvBtnW / 2 + 10 + starBtnW / 2)
    const starBtn = this.createStyledPillButton(starBtnCx, row1Y, starBtnW, 26, starLabel, {
      active: canUpgrade,
      accent: canUpgrade ? InkColor.cinnabar : 0x8f6b18,
      textHex: '#825f12',
      onClick: () => {
        SoundFX.bowSnap(0.2)
        this.showStarDestinyDetailDialog(hero)
      }
    })
    panel.add(starBtn)

    // 右上角：属性构成按钮
    const statDetailBtn = this.createStyledPillButton(
      pad + contentW - 10 - 44,
      row1Y,
      88,
      24,
      '属性构成 ▸',
      {
        active: false,
        accent: InkColor.inkFaint,
        textHex: InkText.wash,
        onClick: () => {
          SoundFX.bowSnap(0.2)
          this.showStatBreakdownDialog(hero)
        }
      }
    )
    panel.add(statDetailBtn)

    // 第二行：军费 / 普攻附着 / 将魂进度
    const baseCost = cfg?.deploymentCost ?? hero.deploymentCost ?? 12
    const actualCost = baseCost - getStarDeploymentCostReduction(hero.star)
    const attachPct = Math.round(getStarAttachmentRate(hero.star) * 100)
    const quickSub =
      hero.star < 5
        ? canUpgrade
          ? `将魂充盈 (${soulStones}/${required}) · 点击星级晋升`
          : `将魂 ${soulStones}/${required} · 点击星级领传记将魂`
        : '五曜将星圆满'

    const row2Y = y + 54
    panel.add(
      inkText(this, infoX, row2Y, `军费 ${actualCost}  ·  普攻附着 ${attachPct}%`, {
        size: 12,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(this, pad + contentW - 12, row2Y, quickSub, {
        size: 12,
        color: canUpgrade ? InkText.cinnabar : InkText.faint,
        bold: canUpgrade,
        originX: 1,
        originY: 0.5
      })
    )

    // 下方：五大基础属性卡（5 × 142 + 4 × 9.5 -> 748px）
    const statRowY = y + bannerH + 8
    const cardGap = 9
    const cardW = Math.floor((contentW - cardGap * 4) / 5) // 142px
    const cardH = 54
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

    const statCards = [
      {
        label: '攻击力',
        val: `${stats.attack}`,
        gain: atkGainPct > 0 ? `+${atkGainPct}%` : '',
        color: InkText.strong,
        bar: 0xa33229
      },
      {
        label: '攻击速度',
        val: `${stats.attackSpeed.toFixed(2)}/s`,
        gain: spdGainPct > 0 ? `+${spdGainPct}%` : '',
        color: InkText.strong,
        bar: 0x295b7a
      },
      {
        label: '攻击范围',
        val: `${stats.attackRange}`,
        gain: rngGainPct > 0 ? `+${rngGainPct}%` : '',
        color: InkText.strong,
        bar: 0x3b6b38
      },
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
        color: '#825f12',
        bar: 0x8f6b18
      }
    ]

    statCards.forEach((sc, idx) => {
      const cx = pad + idx * (cardW + cardGap)
      const sG = this.add.graphics()
      sG.fillStyle(0xfbf7ee, 0.96)
      sG.fillRoundedRect(cx, statRowY, cardW, cardH, 5)
      sG.lineStyle(1, sc.gain ? sc.bar : InkColor.inkFaint, sc.gain ? 0.58 : 0.34)
      sG.strokeRoundedRect(cx, statRowY, cardW, cardH, 5)
      sG.fillStyle(sc.bar, 0.85)
      sG.fillRoundedRect(cx, statRowY, 3.5, cardH, { tl: 5, bl: 5, tr: 0, br: 0 })
      panel.add(sG)

      panel.add(
        inkText(this, cx + 11, statRowY + 15, sc.label, {
          size: 12,
          color: InkText.faint,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      if (sc.gain) {
        panel.add(
          inkText(this, cx + cardW - 8, statRowY + 15, sc.gain, {
            size: 12,
            color: '#336130',
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )
      }
      panel.add(
        inkText(this, cx + 11, statRowY + 37, sc.val, {
          size: 18,
          color: sc.color,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
    })

    return statRowY + cardH
  }

  /**
   * 第二区：当前装备与灵石四槽（兵械 | 神兵 | 2★同源灵石 | 4★相生灵石）
   */
  private renderEquipmentAndGemSection(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    y: number
  ): number {
    const pad = HeroListScene.DETAIL_PAD
    const contentW = HeroListScene.DETAIL_CONTENT_W

    panel.add(
      inkText(this, pad, y + 11, '◆ 当前装备与灵石', {
        size: 14,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(this, pad + 136, y + 11, '点击槽位佩带装备或镶嵌五行灵石', {
        size: 12,
        color: InkText.faint,
        originX: 0,
        originY: 0.5
      })
    )

    const workshopBtn = this.createStyledPillButton(
      pad + contentW - 64,
      y + 11,
      128,
      24,
      '前往神兵灵石坊 ▸',
      {
        active: false,
        accent: 0x8f6b18,
        textHex: '#825f12',
        onClick: () =>
          this.navigateToEquipment({
            returnScene: 'HeroListScene',
            returnHeroId: hero.id,
            tab: 'artifact',
            targetHeroId: hero.id
          })
      }
    )
    panel.add(workshopBtn)

    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const artifact = heroEquip.artifact
    const evo = artifact
      ? this.equipmentManager.getArtifactEvolutionStage(artifact.instanceId)
      : null

    const gap = 9
    const cardW = Math.floor((contentW - gap * 3) / 4) // 180px
    const cardH = 98
    const rowY = y + 27
    const ctx = this.getDialogContext()

    renderLoadoutEquipCard(
      ctx,
      panel,
      hero,
      heroEquip.weapon,
      'weapon',
      '兵械槽',
      pad,
      rowY,
      cardW,
      cardH,
      (instId, hId) => this.unequipEquipment(instId, hId)
    )

    renderLoadoutEquipCard(
      ctx,
      panel,
      hero,
      heroEquip.artifact,
      'artifact',
      '本命神兵',
      pad + (cardW + gap) * 1,
      rowY,
      cardW,
      cardH,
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
      `同源石(${WUXING_PALETTE[reqWuXing].char})`,
      pad + (cardW + gap) * 2,
      rowY,
      cardW,
      cardH,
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
      `相生石(${WUXING_PALETTE[genWuXing].char})`,
      pad + (cardW + gap) * 3,
      rowY,
      cardW,
      cardH,
      () => this.showStarDestinyDetailDialog(hero)
    )

    return rowY + cardH
  }

  /**
   * 第三区：武道技能进化路线图 + 主动/被动双详卡（动态步进零重叠）
   */
  private renderLiveSkillsSection(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    y: number,
    panelH: number
  ): void {
    const pad = HeroListScene.DETAIL_PAD
    const contentW = HeroListScene.DETAIL_CONTENT_W
    const cfg = getHeroConfig(hero.id)
    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const artifactInst = heroEquip.artifact
    const evo = artifactInst
      ? this.equipmentManager.getArtifactEvolutionStage(artifactInst.instanceId)
      : null
    const isExclusiveEquipped = Boolean(
      artifactInst &&
        this.equipmentManager.isExclusiveForHero(artifactInst.instanceId, hero.id, hero.name)
    )
    const hasSameResonance = Boolean(isExclusiveEquipped && hero.star >= 2 && evo?.sameGem)
    const hasGenResonance = Boolean(isExclusiveEquipped && hero.star >= 4 && evo?.generatingGem)
    const hasGemResonance = hasSameResonance || hasGenResonance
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

    const stageNames: Record<1 | 2 | 3 | 4, string> = {
      1: '阶I · 原始战法',
      2: '阶II · 神兵觉醒',
      3: '阶III · 灵石共鸣',
      4: '阶IV · 圣兽法相'
    }

    // 区块题头 + 右侧「本命策」与「演武沙盒」按钮
    const headY = y + 11
    panel.add(
      inkText(this, pad, headY, `◆ 武道技能进化脉络 · 【${stageNames[currentStage]}】`, {
        size: 14,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const sandboxW = 114
    const sandboxCx = pad + contentW - Math.round(sandboxW / 2)
    const sandboxBtn = this.createStyledPillButton(sandboxCx, headY, sandboxW, 24, '◆ 演武沙盒', {
      active: true,
      accent: InkColor.cinnabar,
      textHex: '#fbf7ee',
      onClick: () => {
        SoundFX.stamp(0.28)
        this.sandboxTier = currentStage
        this.showSkillSandboxDialog(hero)
      }
    })
    panel.add(sandboxBtn)

    const heroAug = AUGMENT_POOL.find((a) => a.heroRequirement === hero.id)
    if (heroAug) {
      const augW = 136
      const augCx = sandboxCx - Math.round(sandboxW / 2) - 8 - Math.round(augW / 2)
      const augBtn = this.createStyledPillButton(
        augCx,
        headY,
        augW,
        24,
        `本命策《${heroAug.name}》`,
        {
          active: false,
          accent: 0x8f6b18,
          textHex: '#825f12',
          onClick: () => {
            SoundFX.stamp(0.25)
            this.autoSave()
            this.scene.start('AugmentCompendiumScene', { augmentId: heroAug.id })
          }
        }
      )
      panel.add(augBtn)
    }

    // 上半部：自适应 4 列武道技能进化路线图
    const evoState = renderSkillEvolutionMap(
      this.getDialogContext(),
      panel,
      hero,
      y + 24,
      contentW,
      (focus) => this.showSkillDetailDialog(hero, focus)
    )

    // 下半部：主动战法 + 被动与本命特质（精确填满底部，动态步进杜绝压线溢出）
    const activeSkill = getSkill(hero.activeSkillId) as any
    const passiveSkill = getSkill(hero.passiveSkillId) as any
    const { resCfg, ultShortName, hasStar3Trait } = evoState

    const statusY = evoState.bottomY + 10
    const statusH = Math.max(122, panelH - statusY - 14) // ~142px
    const statusGap = 12
    const statusW = Math.floor((contentW - statusGap) / 2) // 368px

    // ---------- 左卡：【主动战法】 ----------
    const actX = pad
    let currentActiveEffect = (activeSkill?.description || '造成五行战法伤害').replace(/\n/g, ' ')
    if (ultUnlocked && resCfg?.dualLv5UltimateDescription) {
      currentActiveEffect = resCfg.dualLv5UltimateDescription.replace(/\n/g, ' ')
    } else if (isExclusiveEquipped && resCfg?.baseEffectDescription) {
      currentActiveEffect = resCfg.baseEffectDescription.replace(/\n/g, ' ')
    }
    if (currentActiveEffect.length > 78) {
      currentActiveEffect = `${currentActiveEffect.slice(0, 77)}…`
    }

    const actBg = this.add.graphics()
    const drawActBg = (hovered: boolean) => {
      actBg.clear()
      actBg.fillStyle(hovered ? 0xfefbf3 : 0xfbf7ee, 0.97)
      actBg.fillRoundedRect(actX, statusY, statusW, statusH, 5)
      actBg.lineStyle(
        hovered ? 1.5 : 1.1,
        isExclusiveEquipped || hovered ? InkColor.cinnabar : InkColor.inkFaint,
        hovered ? 0.9 : 0.62
      )
      actBg.strokeRoundedRect(actX, statusY, statusW, statusH, 5)
      actBg.fillStyle(isExclusiveEquipped ? InkColor.cinnabar : InkColor.inkWash, 0.92)
      actBg.fillRoundedRect(actX, statusY, statusW, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
    }
    drawActBg(false)
    panel.add(actBg)

    const activeTierBadge = ultUnlocked
      ? '阶IV · 圣兽法相'
      : hasGemResonance
        ? '阶III · 灵石共鸣'
        : isExclusiveEquipped
          ? '阶II · 神兵觉醒'
          : '阶I · 原始战法'

    panel.add(
      inkText(this, actX + 12, statusY + 17, '◆ 主动战法', {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    const rawCd = Number(activeSkill?.cooldown || 8)
    const cdSec = rawCd >= 100 ? Number((rawCd / 1000).toFixed(1)) : rawCd
    panel.add(
      inkText(
        this,
        actX + statusW - 12,
        statusY + 17,
        `${activeTierBadge} · CD ${cdSec}s`,
        {
          size: 12,
          color: isExclusiveEquipped ? InkText.cinnabar : InkText.faint,
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
    )

    const displayActiveName = ultUnlocked
      ? `${activeSkill?.name || '主动技'} · ${ultShortName}`
      : isExclusiveEquipped
        ? `${activeSkill?.name || '主动技'}（神兵觉醒）`
        : `${activeSkill?.name || '主动战法'}`
    panel.add(
      inkText(this, actX + 12, statusY + 40, displayActiveName, {
        size: 14,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    panel.add(
      inkText(this, actX + 12, statusY + 55, currentActiveEffect, {
        size: 12,
        color: InkText.ink,
        wrapWidth: statusW - 24,
        lineSpacing: 2,
        originX: 0,
        originY: 0
      })
    )

    const actHit = this.add
      .zone(Math.round(actX + statusW / 2), Math.round(statusY + statusH / 2), statusW, statusH)
      .setInteractive({ useHandCursor: true })
    actHit.on('pointerover', () => drawActBg(true))
    actHit.on('pointerout', () => drawActBg(false))
    actHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.showSkillDetailDialog(hero, ultUnlocked ? 'ultimate' : 'active')
    })
    panel.add(actHit)

    // ---------- 右卡：【被动与 3★ 本命特质】 ----------
    const pasX = pad + statusW + statusGap
    let pas1Desc = (passiveSkill?.description || '常驻增益').replace(/\n/g, ' ').trim()
    if (pas1Desc.length > 44) pas1Desc = `${pas1Desc.slice(0, 43)}…`
    const traitName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '')
    let traitDesc = (cfg?.star3TraitDesc || '3★觉醒专属机制').replace(/\n/g, ' ').trim()
    if (traitDesc.length > 44) traitDesc = `${traitDesc.slice(0, 43)}…`

    const plumColor = 0x6b4c7a
    const pasBg = this.add.graphics()
    const drawPasBg = (hovered: boolean) => {
      pasBg.clear()
      pasBg.fillStyle(hovered ? 0xfefbf3 : 0xfbf7ee, 0.97)
      pasBg.fillRoundedRect(pasX, statusY, statusW, statusH, 5)
      pasBg.lineStyle(
        hovered ? 1.5 : 1.1,
        hasStar3Trait || hovered ? plumColor : InkColor.inkFaint,
        hovered ? 0.9 : 0.62
      )
      pasBg.strokeRoundedRect(pasX, statusY, statusW, statusH, 5)
      pasBg.fillStyle(hasStar3Trait ? plumColor : InkColor.inkWash, 0.92)
      pasBg.fillRoundedRect(pasX, statusY, statusW, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
    }
    drawPasBg(false)
    panel.add(pasBg)

    panel.add(
      inkText(this, pasX + 12, statusY + 17, '◆ 被动与本命特质', {
        size: 12,
        color: hasStar3Trait ? '#5c3f6b' : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(
        this,
        pasX + statusW - 12,
        statusY + 17,
        hasStar3Trait ? '双特质已觉醒' : '1/2 已激活',
        {
          size: 12,
          color: hasStar3Trait ? '#336130' : InkText.faint,
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
    )

    // 被动 ①（动态测量高度后再绘分隔线，杜绝遮挡）
    panel.add(
      inkText(this, pasX + 12, statusY + 37, `① ${passiveSkill?.name || '基础被动'}`, {
        size: 12,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(this, pasX + statusW - 12, statusY + 37, '常驻', {
        size: 12,
        color: '#336130',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )
    const pas1Txt = inkText(this, pasX + 12, statusY + 47, pas1Desc, {
      size: 12,
      color: InkText.ink,
      wrapWidth: statusW - 24,
      lineSpacing: 1,
      originX: 0,
      originY: 0
    })
    panel.add(pas1Txt)

    const divY = Math.min(statusY + 86, Math.round(statusY + 47 + pas1Txt.height + 5))
    const divG = this.add.graphics()
    divG.lineStyle(1, InkColor.inkFaint, 0.24)
    divG.lineBetween(pasX + 12, divY, pasX + statusW - 12, divY)
    panel.add(divG)

    // 3★ 本命特质 ②
    const t2TitleY = divY + 11
    panel.add(
      inkText(this, pasX + 12, t2TitleY, `② ${traitName}`, {
        size: 12,
        color: hasStar3Trait ? InkText.cinnabar : InkText.wash,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    panel.add(
      inkText(
        this,
        pasX + statusW - 12,
        t2TitleY,
        hasStar3Trait ? '3★觉醒' : '需3★',
        {
          size: 12,
          color: hasStar3Trait ? InkText.cinnabar : '#825f12',
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
    )
    panel.add(
      inkText(this, pasX + 12, t2TitleY + 10, traitDesc, {
        size: 12,
        color: hasStar3Trait ? InkText.ink : InkText.faint,
        wrapWidth: statusW - 24,
        lineSpacing: 1,
        originX: 0,
        originY: 0
      })
    )

    const pasHit = this.add
      .zone(Math.round(pasX + statusW / 2), Math.round(statusY + statusH / 2), statusW, statusH)
      .setInteractive({ useHandCursor: true })
    pasHit.on('pointerover', () => drawPasBg(true))
    pasHit.on('pointerout', () => drawPasBg(false))
    pasHit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.showSkillDetailDialog(hero, hasStar3Trait ? 'trait3' : 'passive')
    })
    panel.add(pasHit)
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
