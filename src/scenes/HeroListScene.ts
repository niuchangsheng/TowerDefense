import Phaser from 'phaser'
import { getSkill } from '@/data/skills'
import { AUGMENT_POOL } from '@/data/augments'
import { SoundFX } from '@/effects/SoundFX'
import {
  Hero,
  WuXing,
  WuXingGeneratedBy,
  Gem,
  GemAffix
} from '@/types'
import { EquipmentManager, EquipmentInstance } from '@/core/equipment/EquipmentManager'
import { GEM_STAT_LABELS } from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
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
  InkRadius,
  INK_WUXING,
  drawPaperBackground,
  createPanel,
  inkText,
  inkRule,
  sectionHeader,
  createInkButton,
  renderPageHeader,
  createPageBackButton,
  inkToast,
  createWuXingSeal
} from '@/ui/InkTheme'
import {
  EquipmentRouteParams,
  HeroDialogContext,
  SkillDetailFocus,
  showLevelDetailDialog,
  showStarDestinyDetailDialog,
  showStatBreakdownDialog,
  showBiographyTrialDialog,
  renderSkillEvolutionMap,
  showSkillDetailDialog,
  showSkillSandboxDialog,
  renderLoadoutEquipCard,
  renderLoadoutGemCard,
  showHeroGemSocketDialog,
  showAcquisitionGuideDialog,
  showEquipmentSelection
} from '@/ui/hero'

/**
 * 【武将】页面场景（严格对齐 `docs/Wuxing_System_Design.md` 第四、五章）
 *
 * 极简一屏设计（融合原【名将录】四阶技能演武沙盒与本命锦囊跳转）：
 * - 左栏（336px）：五虎上将名册（全员平权 · 显示五行、星级、等级与实际部署军费）
 * - 右栏（848×616 一屏三区）：
 *   1. 名将名片与五大基础属性（攻击 / 攻速 / 射程 / 暴率 / 暴伤，严守局外 ≤ +50% 铁律）
 *   2. 当前装备与宝石（兵械槽 | 神兵槽 | 2★同源灵石槽 | 4★相生灵石槽，支持与【军备】工坊双向无缝路由）
 *   3. 武道技能进化路线图与当前技能状态（主动战法 + 被动 + 5★大招 + 【⚔️四阶技能演武沙盒】 + 【🎴本命锦囊】）
 */
export default class HeroListScene extends Phaser.Scene {
  private static readonly ROSTER_X = 32
  private static readonly ROSTER_WIDTH = 336
  private static readonly CARD_WIDTH = 336
  private static readonly CARD_HEIGHT = 104
  private static readonly CARD_GAP = 12
  private static readonly CARD_FIRST_TOP = 120
  private static readonly PANEL_X = 400
  private static readonly PANEL_Y = 80
  private static readonly PANEL_WIDTH = 848
  private static readonly PANEL_HEIGHT = 616
  private static readonly CONTENT_WIDTH = 800

  private heroes!: Map<string, Hero>
  private selectedHeroId: string | null = null
  private initialHeroId: string | null = null
  private inspectedStar: number | null = null
  private sandboxTier: 1 | 2 | 3 | 4 = 1
  private activeSkillExpanded = false
  private passiveSkillExpanded = false
  private heroCards: Phaser.GameObjects.Container[] = []
  private detailPanel: Phaser.GameObjects.Container | null = null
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
    this.inspectedStar = null
    this.activeSkillExpanded = false
    this.passiveSkillExpanded = false
    this.heroCards = []
    this.detailPanel = null
  }

  create(): void {
    drawPaperBackground(this)
    GemIconRenderer.init(this)

    renderPageHeader(this, '武将', '· 五虎将星录')
    this.renderRoster()
    this.createDetailPanelShell()
    this.createBackButton()

    const targetHero =
      (this.initialHeroId && this.heroes.get(this.initialHeroId)) ||
      Array.from(this.heroes.values())[0]
    if (targetHero) {
      this.selectHero(targetHero.id)
    }
  }

  private createBackButton(): void {
    createPageBackButton(this, () => {
      try {
        this.autoSave()
      } catch (e) {
        console.warn('HeroList autoSave failed:', e)
      }
      this.scene.start('TitleScene')
    })
  }

  /**
   * 构造弹窗模块上下文接口，保持场景与弹窗组件解耦
   */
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

  /**
   * 武将页 ⇄ 工坊双向无缝路由跳转
   */
  public navigateToEquipment(params: EquipmentRouteParams): void {
    SoundFX.stamp(0.25)
    this.autoSave()
    this.scene.start('EquipmentScene', params)
  }

  // ==================== 左侧五虎名册 ====================

  private renderRoster(): void {
    const L = HeroListScene.ROSTER_X
    this.heroCards.forEach(c => c.destroy())
    this.heroCards = []

    inkText(this, L, 96, `五虎上将（${this.heroes.size}）`, {
      size: 18,
      color: InkText.strong,
      bold: true
    })
    inkRule(this, null, L, 110, HeroListScene.ROSTER_WIDTH, 0.35)

    const heroList = Array.from(this.heroes.values())
    for (let i = 0; i < heroList.length; i++) {
      const hero = heroList[i]
      const top =
        HeroListScene.CARD_FIRST_TOP + i * (HeroListScene.CARD_HEIGHT + HeroListScene.CARD_GAP)
      const card = this.createRosterCard(hero, L, top)
      this.heroCards.push(card)
    }
  }

  private createRosterCard(hero: Hero, x: number, y: number): Phaser.GameObjects.Container {
    const W = HeroListScene.CARD_WIDTH
    const H = HeroListScene.CARD_HEIGHT
    const card = this.add.container(x, y)
    const cfg = getHeroConfig(hero.id)

    const bg = this.add.rectangle(Math.round(W / 2), Math.round(H / 2), W, H, InkColor.paperPanel)
    bg.setStrokeStyle(1, InkColor.ink, 0.5)
    card.add(bg)

    const stripe = this.add.rectangle(2, Math.round(H / 2), 4, H - 2, InkColor.cinnabar)
    stripe.setVisible(false)
    card.add(stripe)

    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      const avatar = this.add.image(52, 52, imageKey)
      avatar.setDisplaySize(76, 76)
      card.add(avatar)
    }

    card.add(
      inkText(this, 104, 22, hero.name, {
        size: 18,
        color: InkText.strong,
        bold: true
      })
    )
    this.createWuXingBadge(card, 154, 11, hero.wuXing, 22)

    card.add(
      inkText(this, 320, 22, `${'★'.repeat(hero.star)}${'☆'.repeat(5 - hero.star)}`, {
        size: 14,
        color: InkText.gold,
        originX: 1
      })
    )

    const baseCost = cfg?.deploymentCost ?? hero.deploymentCost ?? 12
    const actualCost = baseCost - getStarDeploymentCostReduction(hero.star)
    const realmName = getMartialRealmName(hero.level)
    card.add(
      inkText(this, 104, 54, `Lv.${hero.level} ${realmName}   ·   军费 ${actualCost}`, {
        size: 13,
        color: InkText.wash,
        bold: true
      })
    )

    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const evo = heroEquip.artifact
      ? this.equipmentManager.getArtifactEvolutionStage(heroEquip.artifact.instanceId)
      : null
    const gemCount = (evo?.sameGem ? 1 : 0) + (evo?.generatingGem ? 1 : 0)
    const equipCount = (heroEquip.weapon ? 1 : 0) + (heroEquip.artifact ? 1 : 0)
    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required

    card.add(
      inkText(this, 104, 80, `装备 ${equipCount}/2  ·  宝石 ${gemCount}/2`, {
        size: 12,
        color: equipCount + gemCount > 0 ? InkText.green : InkText.faint
      })
    )

    if (canUpgrade) {
      card.add(
        inkText(this, 320, 80, '● 可升星', {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 1
        })
      )
    }

    bg.setInteractive({ useHandCursor: true })
    bg.on('pointerover', () => {
      if (hero.id !== this.selectedHeroId) bg.setFillStyle(InkColor.paperDeep)
    })
    bg.on('pointerout', () => {
      if (hero.id !== this.selectedHeroId) bg.setFillStyle(InkColor.paperPanel)
    })
    bg.on('pointerdown', () => this.selectHero(hero.id))

    card.setData('heroId', hero.id)
    card.setData('stripe', stripe)
    return card
  }

  private createWuXingBadge(
    parent: Phaser.GameObjects.Container,
    x: number,
    y: number,
    wuXing: WuXing,
    h: number
  ): void {
    const w = 44
    parent.add(
      createWuXingSeal(this, Math.round(x + w / 2), Math.round(y + h / 2), wuXing, {
        width: w,
        height: h
      })
    )
  }

  private selectHero(heroId: string): void {
    if (this.selectedHeroId !== heroId) {
      this.inspectedStar = null
      this.activeSkillExpanded = false
      this.passiveSkillExpanded = false
    }
    this.selectedHeroId = heroId
    this.updateCardSelection()
    this.updateDetailPanel(heroId)
  }

  private updateCardSelection(): void {
    for (const card of this.heroCards) {
      const cardHeroId = card.getData('heroId') as string
      const bg = card.getAt(0) as Phaser.GameObjects.Rectangle
      const stripe = card.getData('stripe') as Phaser.GameObjects.Rectangle
      const selected = cardHeroId === this.selectedHeroId

      if (selected) {
        bg.setFillStyle(0xe2d7bc, 1)
        bg.setStrokeStyle(2, InkColor.cinnabar)
      } else {
        bg.setFillStyle(InkColor.paperPanel, 1)
        bg.setStrokeStyle(1, InkColor.ink, 0.5)
      }
      stripe.setVisible(selected)
    }
  }

  // ==================== 右侧极简面板（等级/星级 · 属性 · 装备/宝石 · 技能阶段） ====================

  private createDetailPanelShell(): void {
    this.detailPanel = createPanel(
      this,
      HeroListScene.PANEL_X,
      HeroListScene.PANEL_Y,
      HeroListScene.PANEL_WIDTH,
      HeroListScene.PANEL_HEIGHT,
      {
        fill: InkColor.paperPanel,
        alpha: 0.65,
        stroke: InkColor.ink,
        strokeWidth: 1,
        radius: InkRadius.md
      }
    )
  }

  private updateDetailPanel(heroId: string): void {
    const hero = this.heroes.get(heroId)
    if (!hero || !this.detailPanel) return
    const panel = this.detailPanel

    while (panel.length > 1) {
      panel.removeAt(1, true)
    }

    let y = 16
    y = this.renderHeroHeaderAndStats(panel, hero, y)
    y += 10
    y = this.renderEquipmentAndGemSection(panel, hero, y)
    y += 10
    this.renderLiveSkillsSection(panel, hero, y)
  }

  /**
   * 第一区：一眼看清【等级】【星级】与【五大属性】
   */
  private renderHeroHeaderAndStats(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    y: number
  ): number {
    const cfg = getHeroConfig(hero.id)
    const wxTheme = INK_WUXING[hero.wuXing]
    const imageKey = this.getHeroImageKey(hero.id)

    const avatarFrame = this.add.rectangle(56, y + 32, 66, 66, InkColor.paperDeep, 0.85)
    avatarFrame.setStrokeStyle(1.5, wxTheme.border)
    panel.add(avatarFrame)

    if (this.textures.exists(imageKey)) {
      const avatar = this.add.image(56, y + 32, imageKey)
      avatar.setDisplaySize(62, 62)
      panel.add(avatar)
    }

    const nameText = inkText(this, 104, y + 18, hero.name, {
      size: 22,
      color: InkText.strong,
      bold: true
    })
    panel.add(nameText)
    this.createWuXingBadge(panel, Math.round(104 + nameText.width + 10), y + 7, hero.wuXing, 21)

    const realmName = getMartialRealmName(hero.level)
    const lvPillX = 226
    const lvPillY = y + 18
    const lvBtn = createInkButton(
      this,
      lvPillX + 71,
      lvPillY,
      142,
      28,
      `Lv.${hero.level} 武道${realmName}  ▾`,
      {
        fill: InkColor.paperDeep,
        hoverFill: 0xc5b795,
        textColor: InkText.strong,
        fontSize: 13,
        stroke: InkColor.ink,
        onClick: () => this.showLevelDetailDialog(hero)
      }
    )
    panel.add(lvBtn)

    const soulStones = this.getSoulStones(hero.id)
    const required = hero.star < 5 ? hero.starUpgradeRequirements[hero.star - 1] || 1 : 0
    const canUpgrade = hero.star < 5 && soulStones >= required
    const starStr = `${'★'.repeat(hero.star)}${'☆'.repeat(5 - hero.star)}`
    const starLabel = canUpgrade ? `${starStr} 可升星!` : `${starStr} ${hero.star}★  ▾`

    const starBtn = createInkButton(this, 462, lvPillY, 156, 28, starLabel, {
      fill: canUpgrade ? InkColor.cinnabar : InkColor.paperDeep,
      hoverFill: canUpgrade ? 0xb2362e : 0xc5b795,
      textColor: canUpgrade ? InkText.paper : InkText.gold,
      fontSize: 14,
      stroke: canUpgrade ? InkColor.cinnabar : 0xa0782f,
      onClick: () => this.showStarDestinyDetailDialog(hero)
    })
    panel.add(starBtn)

    const baseCost = cfg?.deploymentCost ?? hero.deploymentCost ?? 12
    const actualCost = baseCost - getStarDeploymentCostReduction(hero.star)
    const attachPct = Math.round(getStarAttachmentRate(hero.star) * 100)
    panel.add(
      inkText(this, 824, lvPillY, `军费 ${actualCost}   ·   普攻附着 ${attachPct}%`, {
        size: 14,
        color: InkText.wash,
        bold: true,
        originX: 1
      })
    )

    const diffStones = Math.max(0, required - soulStones)
    const quickSub =
      hero.star < 5
        ? canUpgrade
          ? `✨ 将魂已满 (${soulStones}/${required})，点击【${hero.star}★】按钮立即升至 ${hero.star + 1}★`
          : `将魂 ${soulStones}/${required}（升 ${hero.star + 1}★ 还差 ${diffStones} 碎片 · 点击星级免费领传记碎片）`
        : `★ 已满 5★  ·  点击【Lv.${hero.level} 武道${realmName}】或【？ 属性明细】可查看数值构成`
    panel.add(
      inkText(this, 104, y + 48, quickSub, {
        size: 13,
        color: canUpgrade ? InkText.cinnabar : InkText.wash
      })
    )

    const statDetailBtn = createInkButton(this, 783, y + 48, 82, 22, '？ 属性明细', {
      fill: InkColor.paperDeep,
      hoverFill: 0xc5b795,
      textColor: InkText.wash,
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => this.showStatBreakdownDialog(hero)
    })
    panel.add(statDetailBtn)

    const statRowY = y + 72
    const cardW = 152
    const cardH = 54
    const cardGap = 10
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
        color: InkText.strong
      },
      {
        label: '攻击速度',
        val: `${stats.attackSpeed.toFixed(2)}/s`,
        gain: spdGainPct > 0 ? `+${spdGainPct}%` : '',
        color: InkText.strong
      },
      {
        label: '攻击范围',
        val: `${stats.attackRange}`,
        gain: rngGainPct > 0 ? `+${rngGainPct}%` : '',
        color: InkText.strong
      },
      {
        label: '暴击几率',
        val: `${curCritRatePct}%`,
        gain: curCritRatePct > baseCritRatePct ? `+${curCritRatePct - baseCritRatePct}%` : '',
        color: InkText.cinnabar
      },
      {
        label: '暴击伤害',
        val: `+${curCritDmgPct}%`,
        gain: curCritDmgPct > baseCritDmgPct ? `+${curCritDmgPct - baseCritDmgPct}%` : '',
        color: InkText.gold
      }
    ]

    statCards.forEach((sc, idx) => {
      const cx = 24 + idx * (cardW + cardGap)
      const bg = this.add.rectangle(
        Math.round(cx + cardW / 2),
        Math.round(statRowY + cardH / 2),
        cardW,
        cardH,
        InkColor.paperDeep,
        0.65
      )
      bg.setStrokeStyle(1, sc.gain ? InkColor.cinnabar : InkColor.inkFaint, 0.6)
      panel.add(bg)

      panel.add(
        inkText(this, cx + 10, statRowY + 15, sc.label, {
          size: 13,
          color: InkText.wash
        })
      )
      if (sc.gain) {
        panel.add(
          inkText(this, cx + cardW - 10, statRowY + 15, sc.gain, {
            size: 12,
            color: InkText.green,
            bold: true,
            originX: 1
          })
        )
      }
      panel.add(
        inkText(this, cx + 10, statRowY + 37, sc.val, {
          size: 19,
          color: sc.color,
          bold: true
        })
      )
    })

    return statRowY + cardH
  }

  /**
   * 第二区：一眼看清【当前装备与宝石】（兵械 | 神兵 | 2★同源宝石 | 4★相生宝石）
   */
  private renderEquipmentAndGemSection(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    y: number
  ): number {
    y += sectionHeader(this, panel, 24, y, '当前装备与宝石', HeroListScene.CONTENT_WIDTH)

    const workshopJumpBtn = createInkButton(
      this,
      754,
      y - 12,
      136,
      22,
      '🛠️ 前往军备工坊 ▸',
      {
        fill: InkColor.paperDeep,
        hoverFill: 0xc5b795,
        textColor: InkText.strong,
        fontSize: 12,
        stroke: 0xa0782f,
        onClick: () =>
          this.navigateToEquipment({
            returnScene: 'HeroListScene',
            returnHeroId: hero.id,
            tab: 'artifact',
            targetHeroId: hero.id
          })
      }
    )
    panel.add(workshopJumpBtn)

    const heroEquip = this.equipmentManager.getHeroEquipment(hero.id)
    const artifact = heroEquip.artifact
    const evo = artifact
      ? this.equipmentManager.getArtifactEvolutionStage(artifact.instanceId)
      : null

    const cardW = 191
    const cardH = 98
    const gap = 12
    const rowY = y + 3
    const ctx = this.getDialogContext()

    renderLoadoutEquipCard(
      ctx,
      panel,
      hero,
      heroEquip.weapon,
      'weapon',
      '兵械',
      24,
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
      '神兵',
      24 + (cardW + gap) * 1,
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
      `同源宝石 (${INK_WUXING[reqWuXing].label})`,
      24 + (cardW + gap) * 2,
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
      `相生宝石 (${INK_WUXING[genWuXing].label})`,
      24 + (cardW + gap) * 3,
      rowY,
      cardW,
      cardH,
      () => this.showStarDestinyDetailDialog(hero)
    )

    return rowY + cardH
  }

  /**
   * 第三区：【武道技能进化路线图】+【当前技能状态：主动技能 + 被动技能】
   */
  private renderLiveSkillsSection(
    panel: Phaser.GameObjects.Container,
    hero: Hero,
    y: number
  ): void {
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

    y += sectionHeader(
      this,
      panel,
      24,
      y,
      `技能进化路线图 · 【${stageNames[currentStage]}】`,
      460
    )

    const heroAug = AUGMENT_POOL.find(a => a.heroRequirement === hero.id)
    if (heroAug) {
      const augBtn = createInkButton(
        this,
        596,
        y - 12,
        152,
        22,
        `🎴 锦囊《${heroAug.name}》`,
        {
          fill: InkColor.paperDeep,
          hoverFill: 0xc5b795,
          textColor: InkText.strong,
          fontSize: 12,
          stroke: 0xa0782f,
          onClick: () => {
            SoundFX.stamp(0.25)
            this.autoSave()
            this.scene.start('AugmentCompendiumScene', { augmentId: heroAug.id })
          }
        }
      )
      panel.add(augBtn)
    }

    const sandboxBtn = createInkButton(this, 754, y - 12, 136, 22, '⚔️ 技能演武预览', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb2362e,
      textColor: InkText.paper,
      fontSize: 12,
      stroke: 0xd4af37,
      onClick: () => {
        SoundFX.stamp(0.25)
        this.sandboxTier = currentStage
        this.showSkillSandboxDialog(hero)
      }
    })
    panel.add(sandboxBtn)

    const evoState = renderSkillEvolutionMap(
      this.getDialogContext(),
      panel,
      hero,
      y,
      HeroListScene.CONTENT_WIDTH,
      focus => this.showSkillDetailDialog(hero, focus)
    )

    // 下半部：当前技能状态（左：主动技能 | 右：被动技能）
    const activeSkill = getSkill(hero.activeSkillId) as any
    const passiveSkill = getSkill(hero.passiveSkillId) as any
    const { resCfg, artShortName, ultShortName, hasStar3Trait } = evoState

    const statusY = evoState.bottomY + 10
    const statusW = 394
    const statusH = 132
    const statusGap = 12

    // ---------- 左卡：【⚔️ 主动技能】 ----------
    const actX = 24
    let currentActiveEffect = (activeSkill?.description || '造成五行战法伤害').replace(/\n/g, ' ')
    if (ultUnlocked && resCfg?.dualLv5UltimateDescription) {
      currentActiveEffect = resCfg.dualLv5UltimateDescription.replace(/\n/g, ' ')
    } else if (isExclusiveEquipped && resCfg?.baseEffectDescription) {
      currentActiveEffect = resCfg.baseEffectDescription.replace(/\n/g, ' ')
    }
    const isActiveLong = currentActiveEffect.length > 44
    const actExpandDelta = this.activeSkillExpanded && isActiveLong ? 62 : 0
    const actTopY = statusY - actExpandDelta
    const actCardH = statusH + actExpandDelta

    const actBg = this.add.rectangle(
      Math.round(actX + statusW / 2),
      Math.round(actTopY + actCardH / 2),
      statusW,
      actCardH,
      this.activeSkillExpanded ? InkColor.paper : InkColor.paperDeep,
      this.activeSkillExpanded ? 0.98 : 0.88
    )
    actBg.setStrokeStyle(
      this.activeSkillExpanded ? 2 : 1.5,
      isExclusiveEquipped || this.activeSkillExpanded ? InkColor.cinnabar : InkColor.ink
    )
    panel.add(actBg)

    panel.add(
      inkText(this, actX + 12, actTopY + 15, '⚔️ 主动技能', {
        size: 13,
        color: InkText.cinnabar,
        bold: true
      })
    )

    const activeTierBadge = ultUnlocked
      ? '🐉 阶IV·圣兽大招'
      : hasGemResonance
        ? '✨ 阶III·灵石共鸣'
        : isExclusiveEquipped
          ? '🔥 阶II·神兵觉醒'
          : '阶I·原始战法'
    panel.add(
      inkText(
        this,
        actX + statusW - 12,
        actTopY + 15,
        `${activeTierBadge} · CD ${activeSkill?.cooldown || 8}s`,
        {
          size: 12,
          color: isExclusiveEquipped ? InkText.cinnabar : InkText.wash,
          bold: true,
          originX: 1
        }
      )
    )

    const displayActiveName = ultUnlocked
      ? `${activeSkill?.name || '主动技'} · 【${ultShortName}】`
      : isExclusiveEquipped
        ? `${activeSkill?.name || '主动技'}（神兵觉醒）`
        : `${activeSkill?.name || '主动战法'}（原始战法）`
    panel.add(
      inkText(this, actX + 12, actTopY + 37, displayActiveName, {
        size: 15,
        color: InkText.strong,
        bold: true
      })
    )

    if (isActiveLong) {
      const expandActBtn = createInkButton(
        this,
        actX + statusW - 38,
        actTopY + 37,
        54,
        20,
        this.activeSkillExpanded ? '收起 ▴' : '展开 ▾',
        {
          fill: InkColor.paperPanel,
          hoverFill: 0xc5b795,
          textColor: InkText.cinnabar,
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            this.activeSkillExpanded = !this.activeSkillExpanded
            this.updateDetailPanel(hero.id)
          }
        }
      )
      panel.add(expandActBtn)
    }

    const shownActiveDesc =
      this.activeSkillExpanded || !isActiveLong
        ? currentActiveEffect
        : `${currentActiveEffect.slice(0, 43)}…`

    panel.add(
      inkText(this, actX + 12, actTopY + 52, shownActiveDesc, {
        size: 13,
        color: InkText.ink,
        originX: 0,
        originY: 0,
        wrapWidth: statusW - 24,
        lineSpacing: 3
      })
    )

    const nextHintBg = this.add.rectangle(
      Math.round(actX + statusW / 2),
      actTopY + actCardH - 16,
      statusW - 16,
      22,
      InkColor.paperPanel,
      0.75
    )
    panel.add(nextHintBg)

    const nextActiveStepText = !isExclusiveEquipped
      ? `▶ 下一阶：佩带【${artShortName}】觉醒神兵战法`
      : !hasGemResonance
        ? '▶ 下一阶：神兵槽镶嵌 2★同源 / 4★相生宝石'
        : !ultUnlocked
          ? '▶ 下一阶：升至 5★ 并嵌双 Lv.5 宝石解锁大招'
          : '★ 已达最高境界 · 四阶圣兽大招已激活'
    panel.add(
      inkText(this, actX + 14, actTopY + actCardH - 16, nextActiveStepText, {
        size: 12,
        color: ultUnlocked ? InkText.green : '#a66300',
        bold: true
      })
    )

    // ---------- 右卡：【🛡️ 被动技能（基础被动 + 3★本命特质）】 ----------
    const pasX = 24 + statusW + statusGap
    const pas1Desc = (passiveSkill?.description || '常驻增益').replace(/\n/g, ' ')
    const traitName = (cfg?.star3TraitName || '本命特质').replace(/[【】]/g, '')
    const traitDesc = (cfg?.star3TraitDesc || '3★觉醒专属机制').replace(/\n/g, ' ')
    const isPassiveLong = pas1Desc.length > 27 || traitDesc.length > 27
    const pasExpandDelta = this.passiveSkillExpanded && isPassiveLong ? 68 : 0
    const pasTopY = statusY - pasExpandDelta
    const pasCardH = statusH + pasExpandDelta

    const pasBg = this.add.rectangle(
      Math.round(pasX + statusW / 2),
      Math.round(pasTopY + pasCardH / 2),
      statusW,
      pasCardH,
      this.passiveSkillExpanded ? InkColor.paper : InkColor.paperDeep,
      this.passiveSkillExpanded ? 0.98 : 0.88
    )
    pasBg.setStrokeStyle(
      this.passiveSkillExpanded ? 2 : 1.5,
      hasStar3Trait || this.passiveSkillExpanded ? 0x8e24aa : InkColor.ink
    )
    panel.add(pasBg)

    panel.add(
      inkText(this, pasX + 12, pasTopY + 15, '🛡️ 被动技能', {
        size: 13,
        color: '#6a1b9a',
        bold: true
      })
    )

    if (isPassiveLong) {
      const expandPasBtn = createInkButton(
        this,
        pasX + 124,
        pasTopY + 15,
        54,
        20,
        this.passiveSkillExpanded ? '收起 ▴' : '展开 ▾',
        {
          fill: InkColor.paperPanel,
          hoverFill: 0xc5b795,
          textColor: '#6a1b9a',
          fontSize: 12,
          stroke: 0x8e24aa,
          onClick: () => {
            this.passiveSkillExpanded = !this.passiveSkillExpanded
            this.updateDetailPanel(hero.id)
          }
        }
      )
      panel.add(expandPasBtn)
    }

    panel.add(
      inkText(
        this,
        pasX + statusW - 12,
        pasTopY + 15,
        hasStar3Trait ? '双被动全部激活' : '1/2 已激活',
        {
          size: 12,
          color: hasStar3Trait ? InkText.green : InkText.wash,
          bold: true,
          originX: 1
        }
      )
    )

    const shownPas1 =
      this.passiveSkillExpanded || pas1Desc.length <= 27
        ? pas1Desc
        : `${pas1Desc.slice(0, 26)}…`
    panel.add(
      inkText(this, pasX + 12, pasTopY + 38, `① 【${passiveSkill?.name || '基础被动'}】`, {
        size: 13,
        color: InkText.strong,
        bold: true
      })
    )
    panel.add(
      inkText(this, pasX + statusW - 12, pasTopY + 38, '✓ 常驻生效', {
        size: 12,
        color: InkText.green,
        bold: true,
        originX: 1
      })
    )
    const pas1TextObj = inkText(this, pasX + 14, pasTopY + 49, shownPas1, {
      size: 12,
      color: InkText.ink,
      originX: 0,
      originY: 0,
      wrapWidth: statusW - 28,
      lineSpacing: 2
    })
    panel.add(pas1TextObj)

    const divOffsetY = this.passiveSkillExpanded
      ? Math.round(Math.max(82, 54 + pas1TextObj.height + 6))
      : 75
    const divLine = this.add.rectangle(
      Math.round(pasX + statusW / 2),
      pasTopY + divOffsetY,
      statusW - 24,
      1,
      InkColor.inkFaint,
      0.4
    )
    panel.add(divLine)

    const shownTrait =
      this.passiveSkillExpanded || traitDesc.length <= 27
        ? traitDesc
        : `${traitDesc.slice(0, 26)}…`

    const traitTitleY = divOffsetY + 16
    panel.add(
      inkText(this, pasX + 12, pasTopY + traitTitleY, `② 【${traitName}】`, {
        size: 13,
        color: hasStar3Trait ? InkText.cinnabar : InkText.wash,
        bold: true
      })
    )
    panel.add(
      inkText(
        this,
        pasX + statusW - 12,
        pasTopY + traitTitleY,
        hasStar3Trait ? '✓ 3★已觉醒' : '🔒 需3★',
        {
          size: 12,
          color: hasStar3Trait ? InkText.cinnabar : '#a66300',
          bold: true,
          originX: 1
        }
      )
    )
    panel.add(
      inkText(this, pasX + 14, pasTopY + traitTitleY + 11, shownTrait, {
        size: 12,
        color: hasStar3Trait ? InkText.ink : InkText.wash,
        originX: 0,
        originY: 0,
        wrapWidth: statusW - 28,
        lineSpacing: 2
      })
    )
  }

  // ==================== 弹窗委托（由 src/ui/hero 模块承载） ====================

  private showLevelDetailDialog(hero: Hero, initialSelectedLv?: number): void {
    showLevelDetailDialog(this.getDialogContext(), hero, initialSelectedLv)
  }

  private showStarDestinyDetailDialog(hero: Hero, inspectedStarIdx?: number): void {
    showStarDestinyDetailDialog(this.getDialogContext(), hero, inspectedStarIdx)
  }

  private showStatBreakdownDialog(hero: Hero): void {
    showStatBreakdownDialog(this.getDialogContext(), hero)
  }

  private showBiographyTrialDialog(hero: Hero): void {
    showBiographyTrialDialog(this.getDialogContext(), hero)
  }

  private showSkillDetailDialog(hero: Hero, initialFocus: SkillDetailFocus): void {
    showSkillDetailDialog(this.getDialogContext(), hero, initialFocus)
  }

  private showSkillSandboxDialog(hero: Hero): void {
    showSkillSandboxDialog(this.getDialogContext(), hero)
  }

  private showHeroGemSocketDialog(
    hero: Hero,
    artifact: EquipmentInstance,
    slotType: 'same' | 'generating',
    slotWuXing: WuXing
  ): void {
    showHeroGemSocketDialog(this.getDialogContext(), hero, artifact, slotType, slotWuXing)
  }

  private showAcquisitionGuideDialog(
    category: 'weapon' | 'artifact' | 'gem',
    hero: Hero,
    targetWuXing?: WuXing
  ): void {
    showAcquisitionGuideDialog(this.getDialogContext(), category, hero, targetWuXing)
  }

  private showEquipmentSelection(type: 'weapon' | 'artifact', heroId: string): void {
    showEquipmentSelection(this.getDialogContext(), type, heroId)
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

  // ==================== 数值计算与存档辅助 ====================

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
    const existing = saveData.inventory.soulStones.find(s => s.heroId === heroId)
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
    const stoneData = saveData.inventory.soulStones.find(s => s && s.heroId === heroId)
    return stoneData?.amount || 0
  }

  private upgradeHeroStar(heroId: string, cost: number): void {
    const saveManager = SaveManager.getInstance()
    const saveData = saveManager.getCurrentSave()
    if (!saveData || !saveData.inventory || !Array.isArray(saveData.inventory.soulStones)) return

    const stoneData = saveData.inventory.soulStones.find(s => s && s.heroId === heroId)
    if (stoneData) {
      stoneData.amount -= cost
      if (stoneData.amount <= 0) {
        saveData.inventory.soulStones = saveData.inventory.soulStones.filter(
          s => s && s.heroId !== heroId
        )
      }
    }

    if (Array.isArray(saveData.heroes)) {
      const heroData = saveData.heroes.find(h => h && h.id === heroId)
      if (heroData && heroData.star < 5) {
        heroData.star += 1
      }
    }

    const hero = this.heroes.get(heroId)
    if (hero && hero.star < 5) {
      hero.star += 1
      this.inspectedStar = hero.star
    }

    this.autoSave()
    this.renderRoster()
    this.updateCardSelection()
    this.updateDetailPanel(heroId)

    const node = STAR_DESTINY_NODES.find(n => n.star === hero?.star)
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
      const heroData = saveData.heroes.find(h => h.id === heroId)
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
