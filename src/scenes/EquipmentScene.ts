import Phaser from 'phaser'
import { EquipmentManager, EquipmentInstance } from '@/core/equipment/EquipmentManager'
import {
  getGemName,
  getAffixPercentile,
  getGemQualityRating,
  GEM_STAT_LABELS
} from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { WUXING_PALETTE } from '@/data/mechanics'
import {
  Gem,
  GemAffix,
  WuXing,
  WuXingGenerate,
  getAllowedGemWuXing
} from '@/types'
import { SaveManager } from '@/core/save/SaveManager'
import { GemIconRenderer, GEM_RARITY_LABELS } from '@/rendering/GemIconRenderer'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  createInkButton,
  createInkDialog,
  createPageBackButton,
  inkToast,
  getGemAffixQualityTag,
  drawAffixPercentileBar,
  hasActiveInkModal,
  resetInkModalCount
} from '@/ui/InkTheme'
import {
  EquipmentWorkshopHost,
  getGemAveragePercentile,
  showGemSynthesizeAffixSelectDialog,
  showGemSynthesisPanel,
  showPuyuanForgeDialog,
  showWorkshopGemSocketDialog,
  showGemCompendiumMatrixDialog,
  showQuartermasterDialog
} from '@/ui/equipment'
import { showProgressionGuideQueue } from '@/ui/ProgressionGuideOverlay'

export interface EquipmentSceneInitData {
  returnScene?: string
  returnHeroId?: string
  tab?: 'artifact' | 'weapon' | 'gem'
  targetHeroId?: string
  openForge?: boolean
  openSynthesis?: boolean
  gemWuXing?: WuXing
}

type MainTab = 'artifact' | 'gem'
type ArtifactSubTab = 'stats' | 'resonance'
type GemSortMode = 'level' | 'quality'
type ReforgeMode = 'single' | 'until_up'

interface ArtifactStatRowRef {
  statIndex: number
  rowY: number
  rowH: number
  rowBgGfx: Phaser.GameObjects.Graphics
  accentBarGfx: Phaser.GameObjects.Graphics
  flashRect: Phaser.GameObjects.Rectangle
  statNameTxt: Phaser.GameObjects.Text
  statValTxt: Phaser.GameObjects.Text
  badgeGfx: Phaser.GameObjects.Graphics
  badgeTxt: Phaser.GameObjects.Text
  barTrackX: number
  barY: number
  barW: number
  barH: number
  barFillRect: Phaser.GameObjects.Rectangle
  barKnob: Phaser.GameObjects.Arc
  rangeTxt: Phaser.GameObjects.Text
  inlineFeedbackTxt: Phaser.GameObjects.Text
  inlineFeedbackTimer?: Phaser.Time.TimerEvent
  actionBtn: Phaser.GameObjects.Container
  actionBtnRedraw: (isWeakest: boolean, isMax: boolean, canAfford: boolean) => void
  currentPct: number
}

interface PendingGemQuenchState {
  gemId: string
  affixIndex: number
  oldAffix: GemAffix
  newAffix: GemAffix
}

const WUXING_CYCLE_FILTERS: Array<{ key: WuXing | 'all'; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'metal', label: '金' },
  { key: 'water', label: '水' },
  { key: 'wood', label: '木' },
  { key: 'fire', label: '火' },
  { key: 'earth', label: '土' }
]

const TIGER_ARTIFACT_IDS = new Set([
  'artifact_qinglong',
  'artifact_shemao',
  'artifact_longdan',
  'artifact_sherigong',
  'artifact_zhanjin'
])

/**
 * 【神兵灵石】工坊场景（宋明水墨器灵展台典藏版）
 *
 * 资深 UED 重塑要点：
 * 1. 双字族高清排版：展示大字/印章保留楷体书卷气，<=14px 正文与属性数值统一采用高清无衬线正文栈与高对比墨色，零发虚；
 * 2. 双主翼极简架构：顶栏收束为【本命神兵】与【五行灵石】，闲置过渡兵械纳入【蒲元熔炉】形成「熔旧兵 → 得玄铁 → 铸神兵」闭环；
 * 3. 器灵展台 + 右侧双子切页：神兵大图居中悬浮于水墨星盘，直连可点击的【2★同源槽】与【4★相生槽】（工坊内直接嵌/换/卸石），
 *    右侧轻切「基础属性洗练 / 战法·共鸣与大招」，去繁减框、字大行舒；
 * 4. 灵石决策工作台：洁净宣纸底卡片、品相角标（极/上）、可合提示、按阶位/品相排序，右侧完整呈现适配神兵共鸣与快捷升阶。
 */
export default class EquipmentScene extends Phaser.Scene {
  private static readonly CONTENT_TOTAL_W = 1148
  private static readonly LEFT_W = 360
  private static readonly COL_GAP = 16
  private static readonly DETAIL_W = 772 // 360 + 16 + 772 = 1148
  private static readonly TOP_Y = 122
  private static readonly BODY_H = 576

  private static readonly ARTIFACT_CARD_W = 334
  private static readonly ARTIFACT_CARD_H = 84
  private static readonly GEM_COLS = 3
  private static readonly GEM_W = 106
  private static readonly GEM_H = 86
  private static readonly GEM_GAP = 7

  private equipmentManager: EquipmentManager
  private shanshuiBg: ShanshuiShaderHandle | null = null

  private headerContainer: Phaser.GameObjects.Container | null = null
  private toolbarContainer: Phaser.GameObjects.Container | null = null
  private leftShellContainer: Phaser.GameObjects.Container | null = null
  private leftSubBarContainer: Phaser.GameObjects.Container | null = null
  private listContainer: Phaser.GameObjects.Container | null = null
  private listMaskGfx: Phaser.GameObjects.Graphics | null = null
  private scrollbarTrackGfx: Phaser.GameObjects.Graphics | null = null
  private scrollbarThumbGfx: Phaser.GameObjects.Graphics | null = null
  private detailContainer: Phaser.GameObjects.Container | null = null

  private wheelHandler?: (
    pointer: Phaser.Input.Pointer,
    gameObjects: Phaser.GameObjects.GameObject[],
    dx: number,
    dy: number
  ) => void

  private leftX = 66
  private detailX = 442
  private listScrollY = 0
  private maxScrollY = 0
  private currentSubBarH = 42
  private listViewport = { x: 66, y: 168, w: 360, h: 522 }

  private returnScene: string = 'TitleScene'
  private returnHeroId?: string
  private targetHeroId?: string
  private pendingOpenForge: boolean = false
  private pendingOpenSynthesis: boolean = false

  private currentTab: MainTab = 'artifact'
  private artifactSubTab: ArtifactSubTab = 'stats'
  private artifactReforgeMode: ReforgeMode = 'single'
  private showBaseSkillCompare: boolean = false
  private focusedStatIndex: number = 0
  private gemWuXingFilter: WuXing | 'all' = 'all'
  private gemSortMode: GemSortMode = 'level'
  private previewGemLevel: 1 | 2 | 3 | 4 | 5 = 5

  private selectedEquipInstanceId: string | null = null
  private selectedGemId: string | null = null
  private pendingGemQuench: PendingGemQuenchState | null = null

  private stageTweens: Phaser.Tweens.Tween[] = []
  private statRowRefs: ArtifactStatRowRef[] = []
  private artifactListQualityTexts = new Map<string, Phaser.GameObjects.Text>()
  private statHeaderOverallTxt: Phaser.GameObjects.Text | null = null
  private statHeaderIronTxt: Phaser.GameObjects.Text | null = null
  private toolbarIronTxt: Phaser.GameObjects.Text | null = null
  private toolbarDustTxt: Phaser.GameObjects.Text | null = null
  private toolbarTooltipContainer: Phaser.GameObjects.Container | null = null
  private keydownHandler?: (event: KeyboardEvent) => void
  private escPreCheckHandler?: (event: KeyboardEvent) => void
  private lastModalActiveAt = 0
  private modalConsumedEscEvent: KeyboardEvent | null = null

  constructor() {
    super({ key: 'EquipmentScene' })
    this.equipmentManager = EquipmentManager.getInstance()
  }

  init(data?: EquipmentSceneInitData): void {
    this.returnScene = data?.returnScene || 'TitleScene'
    this.returnHeroId = data?.returnHeroId
    this.targetHeroId = data?.targetHeroId
    this.pendingOpenForge = Boolean(data?.openForge || data?.tab === 'weapon')
    this.pendingOpenSynthesis = Boolean(data?.openSynthesis)
    this.currentTab = data?.tab === 'gem' ? 'gem' : 'artifact'
    this.artifactSubTab = 'stats'
    this.artifactReforgeMode = 'single'
    this.showBaseSkillCompare = false
    this.focusedStatIndex = 0
    this.gemWuXingFilter = data?.gemWuXing || 'all'
    this.gemSortMode = 'level'
    this.previewGemLevel = 5
    this.pendingGemQuench = null
    this.listScrollY = 0
    this.maxScrollY = 0
    this.stageTweens = []
    this.statRowRefs = []
    this.artifactListQualityTexts.clear()
    this.lastModalActiveAt = 0
    this.modalConsumedEscEvent = null
  }

  update(): void {
    if (hasActiveInkModal()) {
      this.lastModalActiveAt = Date.now()
    }
  }

  private clearStageTweens(): void {
    while (this.stageTweens.length > 0) {
      this.stageTweens.pop()?.stop()
    }
    for (const ref of this.statRowRefs) {
      ref.inlineFeedbackTimer?.remove(false)
    }
    this.statRowRefs = []
  }

  private navigateBack(): void {
    SoundFX.stamp(0.4)
    try {
      this.autoSave()
    } catch (e) {
      console.warn('Equipment autoSave failed:', e)
    }
    if (this.returnScene === 'HeroListScene') {
      this.scene.start('HeroListScene', { heroId: this.returnHeroId })
    } else {
      this.scene.start(this.returnScene || 'TitleScene')
    }
  }

  create(): void {
    SoundFX.unlock()
    SaveManager.getInstance().ensureSaveInitialized()

    this.events.once('shutdown', () => {
      this.clearStageTweens()
      if (this.wheelHandler) {
        this.input.off('wheel', this.wheelHandler)
        this.wheelHandler = undefined
      }
      if (this.keydownHandler && this.input.keyboard) {
        this.input.keyboard.off('keydown', this.keydownHandler)
        this.keydownHandler = undefined
      }
      if (this.escPreCheckHandler && this.input.keyboard) {
        this.input.keyboard.off('keydown-ESC', this.escPreCheckHandler)
        this.escPreCheckHandler = undefined
      }
      this.artifactListQualityTexts.clear()
      if (this.listMaskGfx) {
        this.listMaskGfx.destroy()
        this.listMaskGfx = null
      }
      this.hideToolbarTooltip()
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
      resetInkModalCount()
    })

    const width = this.cameras.main.width
    const height = this.cameras.main.height
    this.leftX = Math.round((width - EquipmentScene.CONTENT_TOTAL_W) / 2)
    this.detailX = this.leftX + EquipmentScene.LEFT_W + EquipmentScene.COL_GAP

    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2027,
      includeAccents: true
    })
    this.createScrollFrame(width, height)

    GemIconRenderer.init(this)

    this.createHeader(width)
    this.renderToolbar()
    this.buildLeftShell(height)

    this.detailContainer = this.add.container(this.detailX, EquipmentScene.TOP_Y)
    this.detailContainer.setDepth(10)

    createPageBackButton(this, () => this.navigateBack())

    this.bindKeyboardShortcuts()

    this.selectDefaultForCurrentTab()

    if (this.pendingOpenForge) {
      this.pendingOpenForge = false
      this.showPuyuanForgeDialog()
    } else if (this.pendingOpenSynthesis) {
      this.pendingOpenSynthesis = false
      this.showGemSynthesisPanel()
    } else {
      // 检查是否首次具备铸剑/三合一炼石/军需坊条件，弹出对应水墨首次引导
      const guides: string[] = []
      if (this.equipmentManager.getTotalDivineMaterialsCount() > 0) {
        guides.push('guide_forge_artifact')
      }
      const canAnySynth = (['metal', 'wood', 'water', 'fire', 'earth'] as WuXing[]).some((wx) =>
        [1, 2, 3, 4].some((lv) => this.equipmentManager.canSynthesize(wx, lv))
      )
      if (canAnySynth) {
        guides.push('guide_gem_synthesis')
      }
      if (SaveManager.getInstance().getGold() >= 450) {
        guides.push('guide_quartermaster')
      }
      if (guides.length > 0) {
        this.time.delayedCall(220, () => {
          if (this.scene.isActive()) {
            showProgressionGuideQueue(this, guides)
          }
        })
      }
    }
  }

  private selectDefaultForCurrentTab(): void {
    if (this.currentTab === 'gem') {
      const gems = this.getFilteredGems()
      const firstGem = gems[0] || this.equipmentManager.getOwnedGems()[0]
      if (firstGem) {
        this.selectGem(firstGem, false)
      } else {
        this.refreshListContent(false)
        this.renderEmptyDetail('暂无库藏灵石，战役胜利或无尽北伐后可获赠五行灵石')
      }
    } else {
      const allArtifacts = this.equipmentManager
        .getOwnedEquipment()
        .filter((e) => e.type === 'artifact')
      const targetArtifact = this.targetHeroId
        ? allArtifacts.find((e) =>
            this.equipmentManager.isExclusiveForHero(e.instanceId, this.targetHeroId!)
          )
        : undefined
      const preferred =
        targetArtifact ||
        allArtifacts.find((e) => e.equipmentId === 'artifact_qinglong') ||
        allArtifacts[0]
      if (preferred) {
        this.selectEquipment(preferred, false)
      } else {
        this.refreshListContent(false)
        this.renderEmptyDetail('尚未铸得本命神兵，可点击顶部【蒲元熔炉】熔炼玄铁并定向铸造')
      }
    }
  }

  private syncAfterWorkshopMutation(): void {
    this.renderToolbar()
    this.refreshListContent(true)
    if (this.currentTab === 'gem') {
      const stillExists =
        this.selectedGemId &&
        this.equipmentManager.getOwnedGems().some((g) => g.id === this.selectedGemId)
      if (stillExists) {
        const cur = this.equipmentManager.getOwnedGems().find((g) => g.id === this.selectedGemId)!
        this.showGemDetail(cur)
      } else {
        const nextGem = this.getFilteredGems()[0] || this.equipmentManager.getOwnedGems()[0]
        if (nextGem) this.selectGem(nextGem, true)
        else {
          this.selectedGemId = null
          this.renderEmptyDetail('暂无库藏灵石，战役胜利或无尽北伐后可获赠五行灵石')
        }
      }
    } else {
      const stillExists =
        this.selectedEquipInstanceId &&
        this.equipmentManager
          .getOwnedEquipment()
          .some((e) => e.instanceId === this.selectedEquipInstanceId)
      if (stillExists) {
        const cur = this.equipmentManager
          .getOwnedEquipment()
          .find((e) => e.instanceId === this.selectedEquipInstanceId)!
        this.updateDetailPanel(cur)
      } else {
        this.selectDefaultForCurrentTab()
      }
    }
  }

  private getWorkshopHost(): EquipmentWorkshopHost {
    return {
      equipmentManager: this.equipmentManager,
      showMessage: (msg) => this.showMessage(msg),
      renderHeaderResources: () => this.syncAfterWorkshopMutation(),
      updateDetailPanel: (equip) => this.updateDetailPanel(equip),
      selectEquipment: (equip) => this.selectEquipment(equip, true),
      selectGem: (gem) => this.selectGem(gem, false),
      setCurrentTab: (tab) => {
        this.currentTab = tab === 'gem' ? 'gem' : 'artifact'
      },
      navigateToHero: (heroId) => {
        this.autoSave()
        this.scene.start('HeroListScene', { heroId, returnScene: 'EquipmentScene' })
      }
    }
  }

  // ==================== 1. 宋画底框、卷首题眉与双主翼工坊顶栏 ====================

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
    const titleText = inkText(this, 0, -1, '神 兵 灵 石', {
      size: 26,
      variant: 'calligraphy',
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const subText = inkText(this, 0, 1, '铸剑炼石坊 · 双槽三才共鸣', {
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

    const sealText = inkText(this, Math.round(startX + sealSize / 2), 0, '兵', {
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

  private countForgeableArtifacts(): number {
    const gold = SaveManager.getInstance().getGold()
    const iron = this.equipmentManager.getRefinedIron()
    return EquipmentManager.DIVINE_FORGE_RECIPES.filter((r) => {
      if (this.equipmentManager.hasOwnedEquipmentId(r.artifactId)) return false
      const mat = this.equipmentManager.getDivineMaterialCount(r.materialId)
      return mat >= (r.materialCost || 3) && iron >= r.ironCost && gold >= r.goldCost
    }).length
  }

  private showToolbarTooltip(anchorX: number, anchorY: number, title: string, detail: string): void {
    this.hideToolbarTooltip()
    const c = this.add.container(Math.round(anchorX), Math.round(anchorY + 28))
    c.setDepth(58)

    const t1 = inkText(this, 0, -9, title, {
      size: 12,
      color: '#f5dfa2',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const t2 = inkText(this, 0, 9, detail, {
      size: 12,
      color: '#f4efe4',
      bold: false,
      originX: 0.5,
      originY: 0.5
    })
    const w = Math.round(Math.max(t1.width, t2.width) + 24)
    const h = 44

    const camW = this.cameras.main.width
    const clampedX = Phaser.Math.Clamp(Math.round(anchorX), Math.round(w / 2 + 12), Math.round(camW - w / 2 - 12))
    c.setX(clampedX)

    const g = this.add.graphics()
    g.fillStyle(0x1e1a15, 0.96)
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
    g.lineStyle(1, 0xa0782f, 0.72)
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)
    c.add([g, t1, t2])
    this.toolbarTooltipContainer = c
  }

  private hideToolbarTooltip(): void {
    if (this.toolbarTooltipContainer) {
      this.toolbarTooltipContainer.destroy()
      this.toolbarTooltipContainer = null
    }
  }

  private updateToolbarResourceText(): void {
    if (this.toolbarIronTxt && this.toolbarIronTxt.active) {
      const iron = this.equipmentManager.getRefinedIron()
      this.toolbarIronTxt.setText(`铁 ${iron}`)
      this.toolbarIronTxt.setColor(iron < 10 ? InkText.cinnabar : '#1f1b16')
    }
    if (this.toolbarDustTxt && this.toolbarDustTxt.active) {
      const dust = this.equipmentManager.getSpiritDust()
      this.toolbarDustTxt.setText(`砂 ${dust}`)
    }
    if (this.statHeaderIronTxt && this.statHeaderIronTxt.active) {
      const iron = this.equipmentManager.getRefinedIron()
      this.statHeaderIronTxt.setText(iron >= 10 ? `存铁 ${iron} · 10铁/次` : `存铁 ${iron}（不足10）`)
      this.statHeaderIronTxt.setColor(iron >= 10 ? '#78520e' : InkText.cinnabar)
    }
  }

  private bindKeyboardShortcuts(): void {
    if (!this.input.keyboard) return
    if (this.keydownHandler) {
      this.input.keyboard.off('keydown', this.keydownHandler)
    }
    if (this.escPreCheckHandler) {
      this.input.keyboard.off('keydown-ESC', this.escPreCheckHandler)
    }

    // 抢先在任何弹窗注册 keydown-ESC 之前挂载：弹窗开启时若按 Esc，
    // 先记录本次 KeyboardEvent 与时间戳，避免弹窗销毁后同一事件穿透触发 navigateBack()
    this.escPreCheckHandler = (event: KeyboardEvent) => {
      if (hasActiveInkModal()) {
        this.lastModalActiveAt = Date.now()
        this.modalConsumedEscEvent = event
      }
    }
    this.input.keyboard.on('keydown-ESC', this.escPreCheckHandler)

    this.keydownHandler = (event: KeyboardEvent) => {
      if (hasActiveInkModal()) {
        this.lastModalActiveAt = Date.now()
        return
      }
      const key = event.key

      if (key === 'Escape') {
        if (
          event === this.modalConsumedEscEvent ||
          Date.now() - this.lastModalActiveAt < 220
        ) {
          this.modalConsumedEscEvent = null
          return
        }
        if (this.pendingGemQuench) {
          SoundFX.tick(0.2)
          this.pendingGemQuench = null
          const curGem = this.selectedGemId ? this.equipmentManager.getGem(this.selectedGemId) : undefined
          if (curGem) this.showGemDetail(curGem)
          return
        }
        this.navigateBack()
        return
      }

      if (this.currentTab === 'artifact') {
        const list = this.getSortedArtifacts()
        if ((key === 'ArrowUp' || key === 'w' || key === 'W') && list.length > 1) {
          event.preventDefault()
          const idx = Math.max(0, list.findIndex((e) => e.instanceId === this.selectedEquipInstanceId))
          const prev = list[(idx - 1 + list.length) % list.length]
          SoundFX.tick(0.2)
          this.selectEquipment(prev, true)
          return
        }
        if ((key === 'ArrowDown' || key === 's' || key === 'S') && list.length > 1) {
          event.preventDefault()
          const idx = Math.max(0, list.findIndex((e) => e.instanceId === this.selectedEquipInstanceId))
          const next = list[(idx + 1) % list.length]
          SoundFX.tick(0.2)
          this.selectEquipment(next, true)
          return
        }
        if (key === 'q' || key === 'Q' || key === 'e' || key === 'E') {
          const nextSub: ArtifactSubTab = this.artifactSubTab === 'stats' ? 'resonance' : 'stats'
          this.artifactSubTab = nextSub
          SoundFX.tick(0.2)
          const cur = list.find((e) => e.instanceId === this.selectedEquipInstanceId)
          if (cur) this.updateDetailPanel(cur)
          return
        }

        const curEquip = list.find((e) => e.instanceId === this.selectedEquipInstanceId)
        if (!curEquip) return

        if (this.artifactSubTab === 'resonance') {
          if (key === 'ArrowLeft') {
            event.preventDefault()
            if (this.previewGemLevel > 1) {
              this.previewGemLevel = (this.previewGemLevel - 1) as 1 | 2 | 3 | 4 | 5
              SoundFX.tick(0.2)
              this.updateDetailPanel(curEquip)
            }
            return
          }
          if (key === 'ArrowRight') {
            event.preventDefault()
            if (this.previewGemLevel < 5) {
              this.previewGemLevel = (this.previewGemLevel + 1) as 1 | 2 | 3 | 4 | 5
              SoundFX.tick(0.2)
              this.updateDetailPanel(curEquip)
            }
            return
          }
          if (key >= '1' && key <= '5') {
            const tier = parseInt(key, 10) as 1 | 2 | 3 | 4 | 5
            if (this.previewGemLevel !== tier) {
              this.previewGemLevel = tier
              SoundFX.tick(0.2)
              this.updateDetailPanel(curEquip)
            }
            return
          }
        } else {
          if (key >= '1' && key <= '5') {
            const statIdx = parseInt(key, 10) - 1
            this.focusedStatIndex = statIdx
            this.handleInPlaceArtifactReforge(curEquip, statIdx)
            return
          }
          if (key === ' ' || key === 'r' || key === 'R') {
            event.preventDefault()
            this.handleInPlaceArtifactReforge(curEquip, this.focusedStatIndex)
            return
          }
        }
      } else {
        const curGem = this.selectedGemId ? this.equipmentManager.getGem(this.selectedGemId) : undefined
        if (this.pendingGemQuench && curGem && this.pendingGemQuench.gemId === curGem.id) {
          if (key === 'Enter') {
            event.preventDefault()
            this.acceptPendingGemQuench(curGem)
            return
          }
          if (key === ' ' || key === 'r' || key === 'R') {
            event.preventDefault()
            this.triggerInlineGemQuench(curGem, this.pendingGemQuench.affixIndex)
            return
          }
        }
        const gems = this.getFilteredGems()
        if ((key === 'ArrowUp' || key === 'ArrowLeft') && gems.length > 1) {
          event.preventDefault()
          const idx = Math.max(0, gems.findIndex((g) => g.id === this.selectedGemId))
          SoundFX.tick(0.18)
          this.selectGem(gems[(idx - 1 + gems.length) % gems.length], true)
          return
        }
        if ((key === 'ArrowDown' || key === 'ArrowRight') && gems.length > 1) {
          event.preventDefault()
          const idx = Math.max(0, gems.findIndex((g) => g.id === this.selectedGemId))
          SoundFX.tick(0.18)
          this.selectGem(gems[(idx + 1) % gems.length], true)
          return
        }
      }
    }

    this.input.keyboard.on('keydown', this.keydownHandler)
  }

  private getSortedArtifacts(): EquipmentInstance[] {
    const filtered = this.equipmentManager
      .getOwnedEquipment()
      .filter((e) => e.type === 'artifact')
    filtered.sort((a, b) => {
      const da = this.equipmentManager.getEquipmentDetail(a.instanceId) as any
      const db = this.equipmentManager.getEquipmentDetail(b.instanceId) as any
      const exA = this.getExclusiveHeroName(da) ? 1 : 0
      const exB = this.getExclusiveHeroName(db) ? 1 : 0
      if (exA !== exB) return exB - exA
      return Number(b.isEquipped) - Number(a.isEquipped)
    })
    return filtered
  }

  /**
   * 统一工坊顶栏（y = 92）：左双主翼（本命神兵 / 五行灵石）+ 中交互式资材清册 + 右四大工坊入口
   */
  private renderToolbar(): void {
    this.hideToolbarTooltip()
    if (this.toolbarContainer) this.toolbarContainer.destroy()
    this.toolbarContainer = this.add.container(0, 0)
    this.toolbarContainer.setDepth(12)
    this.toolbarIronTxt = null
    this.toolbarDustTxt = null

    const barY = 92
    const rightEdge = this.leftX + EquipmentScene.CONTENT_TOTAL_W

    // ===== 左侧：双主翼（总宽精准对齐左栏 360px） =====
    const allEquip = this.equipmentManager.getOwnedEquipment()
    const artifactCount = allEquip.filter((e) => e.type === 'artifact').length
    const idleWeaponCount = allEquip.filter((e) => e.type === 'weapon' && !e.isEquipped).length
    const gemCount = this.equipmentManager.getOwnedGems().length
    const synthGroups = this.countSynthesizableGroups()
    const forgeableCount = this.countForgeableArtifacts()

    const tabs: Array<{ key: MainTab; label: string }> = [
      { key: 'artifact', label: `本命神兵 (${artifactCount})` },
      { key: 'gem', label: `五行灵石 (${gemCount})` }
    ]

    const tabW = 175
    const tabGap = 10
    tabs.forEach((t, idx) => {
      const cx = Math.round(this.leftX + idx * (tabW + tabGap) + tabW / 2)
      const active = this.currentTab === t.key
      const btn = this.createStyledPillButton(cx, barY, tabW, 32, t.label, {
        active,
        accent: InkColor.cinnabar,
        textHex: InkText.strong,
        fontSize: 13,
        onClick: () => {
          if (this.currentTab === t.key) return
          this.pendingGemQuench = null
          this.currentTab = t.key
          this.listScrollY = 0
          SoundFX.tick(0.24)
          this.selectDefaultForCurrentTab()
        }
      })
      this.toolbarContainer!.add(btn)
    })

    // ===== 右侧：三大工坊功能钮（蒲元熔炉[铸/熔] · 军需坊 · 三才炼石坊[升阶/灵石鉴]，结构对称清爽） =====
    const forgeLabel =
      forgeableCount > 0
        ? `蒲元熔炉·可铸${forgeableCount}`
        : idleWeaponCount > 0
          ? `蒲元熔炉·熔${idleWeaponCount}`
          : '蒲元熔炉'
    const forgeW = forgeableCount > 0 ? 124 : idleWeaponCount > 0 ? 116 : 94
    const synthLabel = synthGroups > 0 ? `三才炼石坊·${synthGroups}` : '三才炼石坊'
    const synthW = synthGroups > 0 ? 116 : 100

    const actions: Array<{
      label: string
      w: number
      primary?: boolean
      accent: number
      textHex: string
      badgeDot?: boolean
      onClick: () => void
    }> = [
      {
        label: forgeLabel,
        w: forgeW,
        primary: true,
        accent: forgeableCount > 0 ? InkColor.cinnabar : 0x8f6b18,
        textHex: '#fbf7ee',
        onClick: () => this.showPuyuanForgeDialog('forge')
      },
      {
        label: '军需坊',
        w: 78,
        accent: 0x2c5929,
        textHex: '#2c5929',
        onClick: () => this.showQuartermasterDialog()
      },
      {
        label: synthLabel,
        w: synthW,
        primary: false,
        accent: InkColor.cinnabar,
        textHex: InkText.cinnabar,
        badgeDot: synthGroups > 0,
        onClick: () => this.showGemSynthesisPanel()
      }
    ]

    let rightCursor = rightEdge
    actions.forEach((act) => {
      const cx = Math.round(rightCursor - act.w / 2)
      const btn = this.createStyledPillButton(cx, barY, act.w, 32, act.label, {
        active: Boolean(act.primary),
        accent: act.accent,
        textHex: act.textHex,
        fontSize: 12,
        badgeDot: act.badgeDot,
        onClick: () => {
          SoundFX.stamp(0.28)
          act.onClick()
        }
      })
      this.toolbarContainer!.add(btn)
      rightCursor -= act.w + 7
    })

    // ===== 中间：可点击工坊资材清册（点击直达对应工坊，悬停浮现用途指引） =====
    const gold = SaveManager.getInstance().getGold()
    const iron = this.equipmentManager.getRefinedIron()
    const matCount = this.equipmentManager.getTotalDivineMaterialsCount()
    const dust = this.equipmentManager.getSpiritDust()

    const resLeft = this.detailX
    const resRight = rightCursor - 8
    const resW = Math.max(250, resRight - resLeft)
    const resG = this.add.graphics()
    resG.fillStyle(0xfaf6ec, 0.96)
    resG.fillRoundedRect(resLeft, barY - 16, resW, 32, 5)
    resG.lineStyle(1, InkColor.inkFaint, 0.36)
    resG.strokeRoundedRect(resLeft, barY - 16, resW, 32, 5)
    this.toolbarContainer.add(resG)

    const items: Array<{
      key: 'gold' | 'iron' | 'mat' | 'dust'
      dot: number
      label: string
      color: string
      tipTitle: string
      tipDetail: string
      onClick: () => void
    }> = [
      {
        key: 'gold',
        dot: 0xa0782f,
        label: `金 ${gold}`,
        color: '#78520e',
        tipTitle: '军饷金币 · 点击前往军需坊',
        tipDetail: '用于军需坊周限购灵石/玄铁/灵砂，及神兵铸造工费 (800金)',
        onClick: () => {
          SoundFX.tick(0.22)
          this.showQuartermasterDialog()
        }
      },
      {
        key: 'iron',
        dot: 0x454d54,
        label: `铁 ${iron}`,
        color: iron < 10 ? InkText.cinnabar : '#1f1b16',
        tipTitle: '百炼玄铁 · 点击前往蒲元熔炉',
        tipDetail: '神兵基础属性洗练 (10铁/次) 与铸造本命神兵 (60铁)，熔旧兵可得',
        onClick: () => {
          SoundFX.tick(0.22)
          this.showPuyuanForgeDialog(idleWeaponCount > 0 ? 'smelt' : 'forge')
        }
      },
      {
        key: 'mat',
        dot: 0x9e2a22,
        label: `材 ${matCount}`,
        color: matCount > 0 ? InkText.cinnabar : '#484236',
        tipTitle: '宿命主材 · 点击查看神兵锻谱',
        tipDetail: '击败第 15 波守关统帅必掉，集齐 3 枚即可 100% 定向铸造本命神兵',
        onClick: () => {
          SoundFX.tick(0.22)
          this.showPuyuanForgeDialog('forge')
        }
      },
      {
        key: 'dust',
        dot: 0x295b7a,
        label: `砂 ${dust}`,
        color: '#1d4663',
        tipTitle: '五行灵砂 · 点击前往灵石淬炼',
        tipDetail: '原位淬炼灵石词条 (20砂/次，保底不降级)，分解闲置低阶灵石可得',
        onClick: () => {
          SoundFX.tick(0.22)
          if (this.currentTab !== 'gem') {
            this.currentTab = 'gem'
            this.listScrollY = 0
            this.selectDefaultForCurrentTab()
          } else {
            this.showQuartermasterDialog()
          }
        }
      }
    ]

    const cellW = Math.floor(resW / items.length)
    items.forEach((it, idx) => {
      const cellLeft = resLeft + idx * cellW
      const cellActualW = idx === items.length - 1 ? resLeft + resW - cellLeft : cellW
      const cellCx = Math.round(cellLeft + cellActualW / 2)
      if (idx > 0) {
        resG.lineStyle(1, InkColor.inkFaint, 0.2)
        resG.lineBetween(cellLeft, barY - 8, cellLeft, barY + 8)
      }

      const hoverBg = this.add.graphics()
      const txt = inkText(this, cellCx + 5, barY, it.label, {
        size: 13,
        color: it.color,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      if (it.key === 'iron') this.toolbarIronTxt = txt
      if (it.key === 'dust') this.toolbarDustTxt = txt

      resG.fillStyle(it.dot, 0.94)
      resG.fillCircle(Math.round(cellCx - txt.width / 2 - 4), barY, 3.2)

      const hit = this.add
        .zone(cellCx, barY, cellActualW - 2, 30)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => {
        hoverBg.clear()
        hoverBg.fillStyle(0xe8dfc9, 0.72)
        hoverBg.fillRoundedRect(cellLeft + 2, barY - 14, cellActualW - 4, 28, 4)
        this.showToolbarTooltip(cellCx, barY, it.tipTitle, it.tipDetail)
      })
      hit.on('pointerout', () => {
        hoverBg.clear()
        this.hideToolbarTooltip()
      })
      hit.on('pointerup', () => {
        this.hideToolbarTooltip()
        it.onClick()
      })

      this.toolbarContainer!.add([hoverBg, txt, hit])
    })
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
      disabled?: boolean
      badgeDot?: boolean
      debounceMs?: number
      onClick: () => void
    }
  ): Phaser.GameObjects.Container {
    const container = this.add.container(Math.round(cx), Math.round(cy))
    const bg = this.add.graphics()

    const draw = (hovered: boolean, pressed = false) => {
      bg.clear()
      if (opts.disabled) {
        bg.fillStyle(0xebe5d7, 0.92)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1, InkColor.inkFaint, 0.3)
        bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)
      } else if (opts.active) {
        bg.fillStyle(opts.accent, pressed ? 0.88 : hovered ? 1.0 : 0.96)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, 0xf8f3e6, hovered ? 0.78 : 0.55)
        bg.strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 3.5)
      } else {
        bg.fillStyle(pressed ? 0xefe7d6 : hovered ? 0xfffdf8 : 0xfaf6ec, 0.98)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(hovered ? 1.4 : 1.1, hovered ? opts.accent : InkColor.inkFaint, hovered ? 0.92 : 0.44)
        bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)
      }
      if (opts.badgeDot && !opts.disabled) {
        bg.fillStyle(InkColor.cinnabar, 1)
        bg.fillCircle(w / 2 - 5, -h / 2 + 5, 3.6)
        bg.lineStyle(1, 0xfbf7ee, 0.95)
        bg.strokeCircle(w / 2 - 5, -h / 2 + 5, 3.6)
      }
    }
    draw(false, false)

    const txt = inkText(this, 0, 0, label, {
      size: opts.fontSize ?? 13,
      color: opts.disabled ? '#6b6355' : opts.active ? '#fbf7ee' : opts.textHex,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const hit = this.add.zone(0, 0, w, h)
    if (!opts.disabled) {
      hit.setInteractive({ useHandCursor: true })
      let isDown = false
      let lastClick = 0
      const debounce = opts.debounceMs ?? 160

      hit.on('pointerover', () => draw(true, false))
      hit.on('pointerout', () => {
        isDown = false
        container.setScale(1)
        draw(false, false)
      })
      hit.on('pointerdown', () => {
        isDown = true
        container.setScale(0.97)
        draw(true, true)
      })
      hit.on('pointerup', () => {
        const wasDown = isDown
        isDown = false
        container.setScale(1)
        draw(true, false)
        if (!wasDown) return
        const now = Date.now()
        if (now - lastClick < debounce) return
        lastClick = now
        opts.onClick()
      })
    }

    container.add([bg, txt, hit])
    return container
  }

  // ==================== 2. 左侧名录卷（动态置顶子栏 + 水墨滑块 + 高清决策卡片） ====================

  private isPointerInListViewport(pointer: Phaser.Input.Pointer): boolean {
    if (hasActiveInkModal()) return false
    const v = this.listViewport
    return pointer.x >= v.x && pointer.x <= v.x + v.w && pointer.y >= v.y && pointer.y <= v.y + v.h
  }

  private buildLeftShell(height: number): void {
    const bodyH = Math.min(EquipmentScene.BODY_H, height - EquipmentScene.TOP_Y - 22)
    const w = EquipmentScene.LEFT_W

    this.leftShellContainer = this.add.container(this.leftX, EquipmentScene.TOP_Y)
    this.leftShellContainer.setDepth(9)

    const bg = this.add.graphics()
    bg.fillStyle(0xf4efe4, 0.95)
    bg.fillRoundedRect(0, 0, w, bodyH, 6)
    bg.lineStyle(1.2, InkColor.inkFaint, 0.42)
    bg.strokeRoundedRect(0, 0, w, bodyH, 6)
    drawCornerBrackets(bg, 5, 5, w - 10, bodyH - 10, 10, 0x8f7a5a, 0.44)
    this.leftShellContainer.add(bg)

    // 筛选子栏置于 depth 12，高于可滚动列表 (depth 10)，杜绝滚出视口的卡片劫持筛选点击
    this.leftSubBarContainer = this.add.container(this.leftX, EquipmentScene.TOP_Y)
    this.leftSubBarContainer.setDepth(12)

    this.listContainer = this.add.container(this.leftX, EquipmentScene.TOP_Y + 46)
    this.listContainer.setDepth(10)

    this.scrollbarTrackGfx = this.add.graphics()
    this.scrollbarThumbGfx = this.add.graphics()
    this.leftShellContainer.add([this.scrollbarTrackGfx, this.scrollbarThumbGfx])

    if (this.wheelHandler) {
      this.input.off('wheel', this.wheelHandler)
    }
    this.wheelHandler = (
      pointer: Phaser.Input.Pointer,
      _go: Phaser.GameObjects.GameObject[],
      _dx: number,
      dy: number
    ) => {
      if (hasActiveInkModal() || this.maxScrollY <= 0 || !this.listContainer) return
      if (!this.isPointerInListViewport(pointer)) return
      this.scrollListTo(this.listScrollY - dy * 0.65, true)
    }
    this.input.on('wheel', this.wheelHandler)

    // 支持触屏/指针拖拽列表滚动
    let dragStartY: number | null = null
    let dragStartScroll = 0
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.maxScrollY <= 0 || !this.isPointerInListViewport(pointer)) return
      dragStartY = pointer.y
      dragStartScroll = this.listScrollY
    })
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (dragStartY === null || !pointer.isDown || hasActiveInkModal()) return
      const dy = pointer.y - dragStartY
      if (Math.abs(dy) >= 6) {
        this.scrollListTo(dragStartScroll + dy, false)
      }
    })
    const stopDrag = () => {
      dragStartY = null
    }
    this.input.on('pointerup', stopDrag)
    this.input.on('pointerupoutside', stopDrag)
  }

  private updateListViewportMask(subBarH: number): void {
    const bodyH = Math.min(
      EquipmentScene.BODY_H,
      this.cameras.main.height - EquipmentScene.TOP_Y - 22
    )
    const w = EquipmentScene.LEFT_W
    const viewTopY = EquipmentScene.TOP_Y + subBarH + 4
    const viewH = bodyH - subBarH - 10

    this.currentSubBarH = subBarH
    this.listViewport = { x: this.leftX, y: viewTopY, w, h: viewH }

    if (this.listMaskGfx) this.listMaskGfx.destroy()
    this.listMaskGfx = this.make.graphics({ x: 0, y: 0 })
    this.listMaskGfx.fillStyle(0xffffff, 1)
    this.listMaskGfx.fillRect(this.leftX + 2, viewTopY, w - 12, viewH)
    this.listContainer?.setMask(this.listMaskGfx.createGeometryMask())
  }

  private renderLeftSubBar(count: number): void {
    if (!this.leftSubBarContainer) return
    this.leftSubBarContainer.removeAll(true)
    const w = EquipmentScene.LEFT_W

    if (this.currentTab === 'gem') {
      const subH = 74
      this.updateListViewportMask(subH)

      const barBg = this.add.graphics()
      barBg.fillStyle(0xebe4d3, 0.85)
      barBg.fillRoundedRect(1, 1, w - 2, subH, { tl: 6, tr: 6, bl: 0, br: 0 })
      barBg.lineStyle(1, InkColor.inkFaint, 0.25)
      barBg.lineBetween(1, subH + 1, w - 1, subH + 1)
      this.leftSubBarContainer.add(barBg)

      // Row 1：五行顺时针速筛 + 颗数
      let fx = 10
      const row1Y = 21
      for (const wf of WUXING_CYCLE_FILTERS) {
        const active = this.gemWuXingFilter === wf.key
        const pal = wf.key !== 'all' ? WUXING_PALETTE[wf.key] : null
        const pw = wf.key === 'all' ? 44 : 34
        const ph = 24
        const cx = Math.round(fx + pw / 2)

        const btn = this.add.container(cx, row1Y)
        const bg = this.add.graphics()
        const drawPill = (hovered: boolean) => {
          bg.clear()
          if (active) {
            bg.fillStyle(pal ? pal.color : InkColor.cinnabar, 0.96)
            bg.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, 4)
          } else {
            bg.fillStyle(hovered ? 0xfffdf8 : 0xfaf6ec, 0.96)
            bg.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, 4)
            bg.lineStyle(1, pal ? pal.border : InkColor.inkFaint, hovered ? 0.9 : 0.45)
            bg.strokeRoundedRect(-pw / 2, -ph / 2, pw, ph, 4)
          }
        }
        drawPill(false)

        const txt = inkText(this, 0, 0, wf.label, {
          size: 12,
          color: active ? '#fbf7ee' : pal ? pal.hex : InkText.strong,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const hit = this.add.zone(0, 0, pw, ph).setInteractive({ useHandCursor: true })
        hit.on('pointerover', () => {
          if (!active) drawPill(true)
        })
        hit.on('pointerout', () => {
          if (!active) drawPill(false)
        })
        hit.on('pointerdown', () => {
          if (this.gemWuXingFilter === wf.key) return
          SoundFX.thud(0.15)
          this.gemWuXingFilter = wf.key
          this.listScrollY = 0
          this.refreshListContent(false)
          const filtered = this.getFilteredGems()
          if (filtered.length > 0 && !filtered.some((g) => g.id === this.selectedGemId)) {
            this.selectGem(filtered[0], false)
          } else if (filtered.length === 0) {
            this.selectedGemId = null
            this.renderEmptyDetail('当前五行筛选暂无灵石，点选左侧「全部」查看全部库藏')
          }
        })

        btn.add([bg, txt, hit])
        this.leftSubBarContainer.add(btn)
        fx += pw + 5
      }

      this.leftSubBarContainer.add(
        inkText(this, w - 10, row1Y, `${count} 颗`, {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )

      // Row 2：排序切换（阶位 / 品相）+ 实时可升阶组数快捷提示
      const row2Y = 54
      this.leftSubBarContainer.add(
        inkText(this, 12, row2Y, '排序：', {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const sortOpts: Array<{ key: GemSortMode; label: string }> = [
        { key: 'level', label: '按阶位' },
        { key: 'quality', label: '按品相' }
      ]
      sortOpts.forEach((opt, idx) => {
        const isAct = this.gemSortMode === opt.key
        const bx = 80 + idx * 66
        const sBtn = this.createStyledPillButton(bx, row2Y, 60, 22, opt.label, {
          active: isAct,
          accent: InkColor.inkWash,
          textHex: '#2a251d',
          fontSize: 12,
          onClick: () => {
            if (this.gemSortMode === opt.key) return
            SoundFX.thud(0.15)
            this.gemSortMode = opt.key
            this.listScrollY = 0
            this.refreshListContent(false)
          }
        })
        this.leftSubBarContainer!.add(sBtn)
      })

      // 统计当前可三合一升阶的组数
      const synthGroups = this.countSynthesizableGroups()
      if (synthGroups > 0) {
        const synthPill = this.createStyledPillButton(
          w - 58,
          row2Y,
          96,
          22,
          `可合 ${synthGroups} 组 ▸`,
          {
            active: true,
            accent: InkColor.cinnabar,
            textHex: '#fbf7ee',
            fontSize: 12,
            onClick: () => {
              SoundFX.stamp(0.28)
              this.showGemSynthesisPanel()
            }
          }
        )
        this.leftSubBarContainer.add(synthPill)
      } else {
        this.leftSubBarContainer.add(
          inkText(this, w - 12, row2Y, '满3同阶可合', {
            size: 12,
            color: InkText.faint,
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )
      }
    } else {
      const subH = 42
      this.updateListViewportMask(subH)

      const barBg = this.add.graphics()
      barBg.fillStyle(0xebe4d3, 0.85)
      barBg.fillRoundedRect(1, 1, w - 2, subH, { tl: 6, tr: 6, bl: 0, br: 0 })
      barBg.lineStyle(1, InkColor.inkFaint, 0.25)
      barBg.lineBetween(1, subH + 1, w - 1, subH + 1)
      this.leftSubBarContainer.add(barBg)

      const cy = Math.round(subH / 2)
      this.leftSubBarContainer.add(
        inkText(this, 14, cy, `◆ 五虎本命神兵 (${count}/5)`, {
          size: 13,
          color: InkText.strong,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      this.leftSubBarContainer.add(
        inkText(this, w - 14, cy, '一生仅铸 1 把', {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    }
  }

  private countSynthesizableGroups(): number {
    const wxList: WuXing[] = ['metal', 'water', 'wood', 'fire', 'earth']
    let groups = 0
    for (const wx of wxList) {
      for (let lv = 1; lv <= 4; lv++) {
        if (this.equipmentManager.canSynthesize(wx, lv)) groups++
      }
    }
    return groups
  }

  private scrollListTo(targetY: number, animate: boolean): void {
    if (!this.listContainer) return
    this.listScrollY = Phaser.Math.Clamp(Math.round(targetY), -this.maxScrollY, 0)
    const destY = Math.round(this.listViewport.y + this.listScrollY)
    this.tweens.killTweensOf(this.listContainer)
    if (animate) {
      this.tweens.add({
        targets: this.listContainer,
        y: destY,
        duration: 110,
        ease: 'Cubic.easeOut'
      })
    } else {
      this.listContainer.setY(destY)
    }
    this.updateScrollbar()
  }

  private updateScrollbar(): void {
    if (!this.scrollbarTrackGfx || !this.scrollbarThumbGfx) return
    this.scrollbarTrackGfx.clear()
    this.scrollbarThumbGfx.clear()
    if (this.maxScrollY <= 0) return

    const trackX = EquipmentScene.LEFT_W - 9
    const trackTop = this.currentSubBarH + 10
    const trackH = this.listViewport.h - 12
    const totalH = this.listViewport.h + this.maxScrollY
    const thumbH = Math.max(36, Math.round((this.listViewport.h / totalH) * trackH))
    const progress = Math.abs(this.listScrollY) / this.maxScrollY
    const thumbY = Math.round(trackTop + progress * (trackH - thumbH))

    this.scrollbarTrackGfx.fillStyle(InkColor.inkFaint, 0.14)
    this.scrollbarTrackGfx.fillRoundedRect(trackX, trackTop, 4, trackH, 2)
    this.scrollbarThumbGfx.fillStyle(0x8f7a5a, 0.7)
    this.scrollbarThumbGfx.fillRoundedRect(trackX, thumbY, 4, thumbH, 2)
  }

  private getFilteredGems(): Gem[] {
    let gems = this.equipmentManager.getOwnedGems()
    if (this.gemWuXingFilter !== 'all') {
      gems = gems.filter((g) => g.wuXing === this.gemWuXingFilter)
    }
    if (this.gemSortMode === 'quality') {
      return gems.sort(
        (a, b) =>
          getGemAveragePercentile(b) - getGemAveragePercentile(a) || b.level - a.level
      )
    }
    return gems.sort(
      (a, b) =>
        b.level - a.level ||
        getGemAveragePercentile(b) - getGemAveragePercentile(a) ||
        a.wuXing.localeCompare(b.wuXing)
    )
  }

  private refreshListContent(preserveScroll = false): void {
    this.renderToolbar()
    if (!this.listContainer) return

    const prevScroll = preserveScroll ? this.listScrollY : 0
    this.listContainer.removeAll(true)
    this.artifactListQualityTexts.clear()

    const padX = 10
    let cursorY = 8

    if (this.currentTab === 'artifact') {
      const filtered = this.getSortedArtifacts()

      this.renderLeftSubBar(filtered.length)

      if (filtered.length === 0) {
        this.listContainer.add(
          inkText(this, Math.round((EquipmentScene.LEFT_W - 10) / 2), 140, '尚未铸得本命神兵', {
            size: 14,
            color: InkText.faint,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      } else {
        filtered.forEach((equip) => {
          this.listContainer!.add(
            this.createArtifactListCard(
              equip,
              padX,
              cursorY,
              EquipmentScene.ARTIFACT_CARD_W,
              EquipmentScene.ARTIFACT_CARD_H
            )
          )
          cursorY += EquipmentScene.ARTIFACT_CARD_H + 8
        })
      }

      // 仅在尚未集齐 5 把本命神兵时展示一句精炼铸造提示，集齐后彻底留白零噪音
      if (filtered.length < 5) {
        cursorY += 4
        const footNote = inkText(
          this,
          Math.round((EquipmentScene.LEFT_W - 10) / 2),
          cursorY + 12,
          `尚缺 ${5 - filtered.length} 把本命神兵 · 于顶部【蒲元熔炉】铸造`,
          {
            size: 12,
            color: '#78520e',
            bold: true,
            originX: 0.5,
            originY: 0.5
          }
        )
        this.listContainer.add(footNote)
        cursorY += 28
      }
    } else {
      const gems = this.getFilteredGems()
      this.renderLeftSubBar(gems.length)

      if (gems.length === 0) {
        this.listContainer.add(
          inkText(this, Math.round((EquipmentScene.LEFT_W - 10) / 2), 140, '当前筛选暂无五行灵石', {
            size: 14,
            color: InkText.faint,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      } else {
        gems.forEach((gem, idx) => {
          const col = idx % EquipmentScene.GEM_COLS
          const row = Math.floor(idx / EquipmentScene.GEM_COLS)
          const gx = padX + col * (EquipmentScene.GEM_W + EquipmentScene.GEM_GAP)
          const gy = cursorY + row * (EquipmentScene.GEM_H + EquipmentScene.GEM_GAP)
          this.listContainer!.add(this.createGemListCard(gem, gx, gy))
        })
        const rows = Math.ceil(gems.length / EquipmentScene.GEM_COLS)
        cursorY += rows * (EquipmentScene.GEM_H + EquipmentScene.GEM_GAP) + 8
      }
    }

    this.maxScrollY = Math.max(0, cursorY - this.listViewport.h)
    this.scrollListTo(prevScroll, false)
  }

  private getExclusiveHeroName(detail: any): string {
    if (!detail) return ''
    if (detail.exclusiveResonance?.heroName) return detail.exclusiveResonance.heroName
    if (Array.isArray(detail.exclusiveHeroes)) {
      const names = detail.exclusiveHeroes.filter((h: string) => !h.startsWith('hero_'))
      if (names.length > 0) return names.join('、')
    }
    return detail.exclusiveHero || ''
  }

  /**
   * 左侧本命神兵卡片（纯白宣纸底 + 高对比加粗嵌石状态标签，绝不发虚）
   */
  private createArtifactListCard(
    equip: EquipmentInstance,
    x: number,
    y: number,
    w: number,
    h: number
  ): Phaser.GameObjects.Container {
    const container = this.add.container(Math.round(x), Math.round(y))
    const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
    if (!detail) return container

    const isSelected = this.selectedEquipInstanceId === equip.instanceId
    const exclusiveName = this.getExclusiveHeroName(detail)
    const reqWx = detail.gemSocket?.requiredWuXing as WuXing | undefined
    const wxPal = reqWx ? WUXING_PALETTE[reqWx] : null
    const accentColor = wxPal ? wxPal.color : InkColor.inkWash

    const bg = this.add.graphics()
    const drawBg = (hovered: boolean) => {
      bg.clear()
      const fill = isSelected ? 0xfffdf8 : hovered ? 0xfcf9f2 : 0xf9f5eb
      bg.fillStyle(fill, 0.98)
      bg.fillRoundedRect(0, 0, w, h, 5)
      bg.lineStyle(
        isSelected ? 1.8 : hovered ? 1.3 : 1.0,
        isSelected ? InkColor.cinnabar : hovered ? accentColor : InkColor.inkFaint,
        isSelected ? 0.96 : hovered ? 0.8 : 0.34
      )
      bg.strokeRoundedRect(0, 0, w, h, 5)
      bg.fillStyle(isSelected ? InkColor.cinnabar : accentColor, 0.94)
      bg.fillRoundedRect(0, 0, 4, h, { tl: 5, bl: 5, tr: 0, br: 0 })
    }
    drawBg(false)
    container.add(bg)

    // 缩略器物框
    const thumbCy = Math.round(h / 2)
    const thumbG = this.add.graphics()
    thumbG.fillStyle(wxPal ? wxPal.fill : InkColor.paperDeep, 0.78)
    thumbG.fillRoundedRect(12, thumbCy - 26, 52, 52, 5)
    thumbG.lineStyle(1.1, accentColor, 0.72)
    thumbG.strokeRoundedRect(12, thumbCy - 26, 52, 52, 5)
    container.add(thumbG)

    const hasImage = Boolean(detail.image && this.textures.exists(detail.image))
    if (hasImage) {
      container.add(this.add.image(38, thumbCy, detail.image).setDisplaySize(46, 46))
    } else {
      container.add(
        inkText(this, 38, thumbCy, detail.name?.[0] || '兵', {
          size: 20,
          variant: 'calligraphy',
          color: wxPal ? wxPal.hex : InkText.strong,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    }

    const textX = 76
    const nameTxt = inkText(this, textX, 24, detail.name, {
      size: 16,
      variant: 'calligraphy',
      color: isSelected ? InkText.cinnabar : InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    container.add(nameTxt)

    if (wxPal) {
      const tagX = Math.round(textX + nameTxt.width + 6)
      const wxG = this.add.graphics()
      wxG.fillStyle(wxPal.fill, 0.95)
      wxG.fillRoundedRect(tagX, 15, 20, 18, 3)
      wxG.lineStyle(0.9, wxPal.border, 0.7)
      wxG.strokeRoundedRect(tagX, 15, 20, 18, 3)
      const wxT = inkText(this, tagX + 10, 24, wxPal.char, {
        size: 12,
        variant: 'calligraphy',
        color: wxPal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      container.add([wxG, wxT])
    }

    if (equip.isEquipped && equip.equippedHeroId) {
      const heroName = this.equipmentManager.getEquippedHeroName(equip.equippedHeroId)
      container.add(
        inkText(this, w - 10, 24, `${heroName}佩带`, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    } else if (exclusiveName) {
      container.add(
        inkText(this, w - 10, 24, `${exclusiveName}专属`, {
          size: 12,
          color: '#3d362c',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    }

    // 第二行：高对比清晰双槽嵌石状态（始终 bold: true，浅宣纸胶囊底）
    const { sameGem, generatingGem } = this.equipmentManager.getArtifactSocketedGems(
      equip.instanceId
    )
    const sameStr = sameGem ? `同源 Lv.${sameGem.level}` : '同源 待嵌'
    const synStr = generatingGem ? `相生 Lv.${generatingGem.level}` : '相生 待嵌'

    const s1Txt = inkText(this, textX + 8, 56, sameStr, {
      size: 12,
      color: sameGem ? (wxPal ? wxPal.hex : InkText.strong) : '#3d362c',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const s1W = Math.round(s1Txt.width + 16)
    const s2Left = textX + s1W + 6
    const s2Txt = inkText(this, s2Left + 8, 56, synStr, {
      size: 12,
      color: generatingGem ? InkText.cinnabar : '#3d362c',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const s2W = Math.round(s2Txt.width + 16)

    const slotG = this.add.graphics()
    slotG.fillStyle(sameGem && wxPal ? wxPal.fill : 0xf1ece0, 0.96)
    slotG.fillRoundedRect(textX, 46, s1W, 20, 3)
    slotG.lineStyle(0.8, sameGem && wxPal ? wxPal.border : 0xb5aa96, 0.55)
    slotG.strokeRoundedRect(textX, 46, s1W, 20, 3)

    slotG.fillStyle(generatingGem ? 0xf5e8e4 : 0xf1ece0, 0.96)
    slotG.fillRoundedRect(s2Left, 46, s2W, 20, 3)
    slotG.lineStyle(0.8, generatingGem ? InkColor.cinnabar : 0xb5aa96, 0.55)
    slotG.strokeRoundedRect(s2Left, 46, s2W, 20, 3)

    container.add([slotG, s1Txt, s2Txt])

    // 右下角展示该神兵五维洗练综合品相（保留引用，原地洗练时实时同步更新）
    const overallPct = Math.round(this.equipmentManager.getArtifactOverallPercentile(equip.instanceId) * 100)
    const overallColor = overallPct >= 85 ? InkText.cinnabar : overallPct >= 65 ? '#78520e' : '#484236'
    const qualityTxt = inkText(this, w - 10, 56, `品${overallPct}%`, {
      size: 12,
      color: overallColor,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    container.add(qualityTxt)
    this.artifactListQualityTexts.set(equip.instanceId, qualityTxt)

    const hit = this.add
      .zone(Math.round(w / 2), Math.round(h / 2), w, h)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', (pointer: Phaser.Input.Pointer) => {
      if (!this.isPointerInListViewport(pointer)) return
      if (!isSelected) drawBg(true)
    })
    hit.on('pointerout', () => {
      if (!isSelected) drawBg(false)
    })
    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.isPointerInListViewport(pointer)) return
      SoundFX.tick(0.22)
      this.selectEquipment(equip, true)
    })
    container.add(hit)

    return container
  }

  /**
   * 左侧灵石决策卡片（洁净宣纸底 + 顶部 3.5px 矿物色条 + 品相角标 + 可合标记 + 锐利加粗文字）
   */
  private createGemListCard(gem: Gem, x: number, y: number): Phaser.GameObjects.Container {
    const W = EquipmentScene.GEM_W
    const H = EquipmentScene.GEM_H
    const container = this.add.container(Math.round(x), Math.round(y))
    const pal = WUXING_PALETTE[gem.wuXing]
    const isSelected = this.selectedGemId === gem.id
    const socketLoc = this.equipmentManager.getGemSocketLocation(gem.id)
    const avgPct = getGemAveragePercentile(gem)
    const canSynth = this.equipmentManager.canSynthesize(gem.wuXing, gem.level)

    const bg = this.add.graphics()
    const drawBg = (hovered: boolean) => {
      bg.clear()
      const fill = isSelected ? 0xfffdf8 : hovered ? 0xfcf9f2 : 0xf9f6ee
      bg.fillStyle(fill, 0.98)
      bg.fillRoundedRect(0, 0, W, H, 5)
      bg.lineStyle(
        isSelected ? 1.8 : hovered ? 1.3 : 1.0,
        isSelected ? InkColor.cinnabar : hovered ? pal.border : InkColor.inkFaint,
        isSelected ? 0.98 : hovered ? 0.8 : 0.34
      )
      bg.strokeRoundedRect(0, 0, W, H, 5)
      // 顶部 3.5px 五行矿物冠条
      bg.fillStyle(pal.color, 0.94)
      bg.fillRoundedRect(0, 0, W, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
    }
    drawBg(false)
    container.add(bg)

    const iconKey = `gem_icon_${gem.wuXing}_${gem.level}`
    if (this.textures.exists(iconKey)) {
      container.add(this.add.image(22, 31, iconKey).setScale(0.56))
    }

    // 阶位文字（13px 高清正文加粗）
    container.add(
      inkText(this, 40, 21, `Lv.${gem.level}`, {
        size: 13,
        color: gem.level === 5 ? InkText.cinnabar : pal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 右上角品相微印（极 / 上）
    if (avgPct >= 0.65) {
      const isTop = avgPct >= 0.8
      const qG = this.add.graphics()
      qG.fillStyle(isTop ? 0x9c721c : 0x6b4c7a, 0.94)
      qG.fillRoundedRect(W - 22, 9, 16, 16, 3)
      const qT = inkText(this, W - 14, 17, isTop ? '极' : '上', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      container.add([qG, qT])
    }

    const gemName = getGemName(gem)
    container.add(
      inkText(this, 40, 40, gemName.length > 4 ? gemName.slice(0, 4) : gemName, {
        size: 12,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 底部高对比状态条（始终加粗 + 浅底深字，绝不发虚）
    const statusBg = this.add.graphics()
    let statusFill = 0xf0ebe0
    let statusStr = '闲置'
    let statusCol = '#383228'
    if (socketLoc) {
      statusFill = 0xf7e9e4
      const shortMap: Record<string, string> = {
        青龙偃月刀: '青龙刀',
        丈八蛇矛: '丈八矛',
        龙胆亮银枪: '龙胆枪',
        宝雕射日弓: '射日弓',
        虎头湛金枪: '湛金枪'
      }
      const shortName = shortMap[socketLoc.artifactName] || socketLoc.artifactName.slice(0, 3)
      statusStr = `嵌·${shortName}`
      statusCol = InkText.cinnabar
    } else if (canSynth) {
      statusFill = 0xf5ecd6
      statusStr = '闲置 · 可合'
      statusCol = '#78520e'
    }

    statusBg.fillStyle(statusFill, 0.98)
    statusBg.fillRoundedRect(5, H - 25, W - 10, 19, 3)
    const statusTxt = inkText(this, Math.round(W / 2), H - 15, statusStr, {
      size: 12,
      color: statusCol,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add([statusBg, statusTxt])

    const hit = this.add
      .zone(Math.round(W / 2), Math.round(H / 2), W, H)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', (pointer: Phaser.Input.Pointer) => {
      if (!this.isPointerInListViewport(pointer)) return
      if (!isSelected) drawBg(true)
    })
    hit.on('pointerout', () => {
      if (!isSelected) drawBg(false)
    })
    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.isPointerInListViewport(pointer)) return
      SoundFX.bowSnap(0.2)
      this.selectGem(gem, true)
    })
    container.add(hit)

    return container
  }

  // ==================== 3. 选中分发与右栏画卷壳 ====================

  private selectEquipment(equip: EquipmentInstance, preserveScroll = true): void {
    const isSwitching = this.selectedEquipInstanceId !== equip.instanceId
    this.selectedEquipInstanceId = equip.instanceId
    this.selectedGemId = null
    this.pendingGemQuench = null
    if (isSwitching && equip.type === 'artifact') {
      this.showBaseSkillCompare = false
      const { sameGem, generatingGem } = this.equipmentManager.getArtifactSocketedGems(
        equip.instanceId
      )
      const defaultLv = sameGem?.level || generatingGem?.level || 5
      this.previewGemLevel = Math.max(1, Math.min(5, defaultLv)) as 1 | 2 | 3 | 4 | 5
    }
    this.refreshListContent(preserveScroll)
    this.updateDetailPanel(equip)
  }

  private selectGem(gem: Gem, preserveScroll = true): void {
    if (this.pendingGemQuench && this.pendingGemQuench.gemId !== gem.id) {
      this.pendingGemQuench = null
    }
    this.selectedGemId = gem.id
    this.selectedEquipInstanceId = null
    this.refreshListContent(preserveScroll)
    this.showGemDetail(gem)
  }

  private resetDetailPanelFrame(crownColor: number): {
    w: number
    h: number
    pad: number
    contentW: number
  } {
    this.clearStageTweens()
    this.statHeaderOverallTxt = null
    this.statHeaderIronTxt = null
    const w = EquipmentScene.DETAIL_W
    const h = Math.min(
      EquipmentScene.BODY_H,
      this.cameras.main.height - EquipmentScene.TOP_Y - 22
    )
    const pad = 22
    const contentW = w - pad * 2 // 728px

    if (this.detailContainer) {
      this.detailContainer.removeAll(true)
      const bg = this.add.graphics()
      bg.fillStyle(0xf4efe4, 0.96)
      bg.fillRoundedRect(0, 0, w, h, 6)
      bg.lineStyle(1.2, crownColor, 0.52)
      bg.strokeRoundedRect(0, 0, w, h, 6)
      bg.fillStyle(crownColor, 0.94)
      bg.fillRoundedRect(0, 0, w, 4, { tl: 6, tr: 6, bl: 0, br: 0 })
      drawCornerBrackets(bg, 6, 8, w - 12, h - 14, 10, 0x8f7a5a, 0.4)
      this.detailContainer.add(bg)
    }

    return { w, h, pad, contentW }
  }

  private renderEmptyDetail(message: string): void {
    const { w, h } = this.resetDetailPanelFrame(InkColor.inkFaint)
    this.detailContainer?.add(
      inkText(this, Math.round(w / 2), Math.round(h / 2), message, {
        size: 15,
        color: InkText.faint,
        bold: true,
        wrapWidth: w - 80,
        originX: 0.5,
        originY: 0.5
      })
    )
  }

  // ==================== 4. 右栏模式 A：本命神兵【器灵展台 + 右侧双子切页】 ====================

  private updateDetailPanel(equip: EquipmentInstance): void {
    if (!this.detailContainer) return
    const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
    if (!detail) return
    this.renderArtifactShowcaseAndTabs(equip, detail)
  }

  private getOwnerHeroStar(heroId?: string): number | undefined {
    if (!heroId) return undefined
    const heroesMap = SaveManager.getInstance().loadHeroes()
    return heroesMap.get(heroId)?.star
  }

  private highlightPreviewTierInDesc(raw: string, level: 1 | 2 | 3 | 4 | 5): string {
    const cleaned = raw
      .replace(/^🐉?\s*【[^】]+】\s*/, '')
      .replace(/\s+/g, ' ')
      .trim()

    return cleaned.replace(
      /(\d+(?:\.\d+)?%?)(?:\/(\d+(?:\.\d+)?%?)){4}([a-zA-Z%秒道]*)/g,
      (match) => {
        const trailingUnitMatch = match.match(/([a-zA-Z秒道]+)$/)
        const trailingUnit = trailingUnitMatch ? trailingUnitMatch[1] : ''
        const core = trailingUnit ? match.slice(0, -trailingUnit.length) : match
        const parts = core.split('/')
        if (parts.length !== 5) return match
        return `【${parts[level - 1]}${trailingUnit}】`
      }
    )
  }

  private renderArtifactShowcaseAndTabs(equip: EquipmentInstance, detail: any): void {
    const reqWx: WuXing = detail.gemSocket?.requiredWuXing || 'wood'
    const allowedWx = getAllowedGemWuXing(reqWx)
    const samePal = WUXING_PALETTE[allowedWx.same]
    const synPal = WUXING_PALETTE[allowedWx.generating]
    const exclusiveName = this.getExclusiveHeroName(detail) || '通用'
    const resCfg = detail.exclusiveResonance
    const heroId = resCfg?.heroId || detail.exclusiveHeroes?.[1]
    const ownerStar = this.getOwnerHeroStar(heroId)
    const evo = this.equipmentManager.getArtifactEvolutionStage(equip.instanceId, ownerStar)
    const { sameGem, generatingGem } = evo

    const { h, pad } = this.resetDetailPanelFrame(samePal.color)
    if (!this.detailContainer) return

    // 宋画留白竖隔线（分界左展台 292px 与右双子工作区 416px）
    const stageLeft = 20
    const stageW = 292
    const stageCx = Math.round(stageLeft + stageW / 2) // 166
    const dividerX = 324
    const rightLeft = 338
    const rightW = 412

    const divG = this.add.graphics()
    divG.lineStyle(1, InkColor.inkFaint, 0.22)
    divG.lineBetween(dividerX, 22, dividerX, h - 22)
    this.detailContainer.add(divG)

    // ==================== 4A. 左侧：神兵器灵展台（视觉绝对中心） ====================

    // 1. 神兵楷体大名 + 五行印 + 认主徽标
    this.detailContainer.add(
      inkText(this, stageCx, 34, detail.name, {
        size: 24,
        variant: 'calligraphy',
        color: InkText.strong,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const wxLabel = `${samePal.char}系`
    const ownLabel = exclusiveName !== '通用' ? `${exclusiveName} · 本命专属` : '通用五行古宝'
    const wxChipTxt = inkText(this, 0, 62, wxLabel, {
      size: 12,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const ownChipTxt = inkText(this, 0, 62, ownLabel, {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const wxChipW = Math.round(wxChipTxt.width + 14)
    const ownChipW = Math.round(ownChipTxt.width + 16)
    const chipTotalW = wxChipW + 8 + ownChipW
    const chipStartX = Math.round(stageCx - chipTotalW / 2)

    wxChipTxt.setX(Math.round(chipStartX + wxChipW / 2))
    ownChipTxt.setX(Math.round(chipStartX + wxChipW + 8 + ownChipW / 2))

    const chipG = this.add.graphics()
    chipG.fillStyle(samePal.color, 0.95)
    chipG.fillRoundedRect(chipStartX, 52, wxChipW, 20, 4)
    chipG.fillStyle(exclusiveName !== '通用' ? InkColor.cinnabar : 0x5c5548, 0.94)
    chipG.fillRoundedRect(chipStartX + wxChipW + 8, 52, ownChipW, 20, 4)
    this.detailContainer.add([chipG, wxChipTxt, ownChipTxt])

    // 2. 水墨星盘器灵展台（132×132 大尺寸神兵居中悬浮 + 缓转八卦外环）
    const pedCy = 170
    const pedR = 78
    const pedG = this.add.graphics()
    pedG.fillStyle(samePal.fill, 0.45)
    pedG.fillCircle(stageCx, pedCy, pedR)
    pedG.fillStyle(0xfcf9f2, 0.72)
    pedG.fillCircle(stageCx, pedCy, pedR - 14)
    pedG.lineStyle(1.4, samePal.border, 0.72)
    pedG.strokeCircle(stageCx, pedCy, pedR)
    pedG.lineStyle(0.9, 0xa0782f, 0.42)
    pedG.strokeCircle(stageCx, pedCy, pedR - 7)

    // 三才连线：器灵底座 → 左2★同源槽 / 右4★相生槽（区分激活态 / 预嵌待星态 / 空槽）
    const slotW = 140
    const slotH = 128
    const slotGap = 12
    const slotY = 274
    const leftSlotX = stageLeft
    const rightSlotX = stageLeft + slotW + slotGap
    const leftSlotCx = Math.round(leftSlotX + slotW / 2)
    const rightSlotCx = Math.round(rightSlotX + slotW / 2)

    pedG.lineStyle(
      evo.hasSameEffect ? 2.0 : sameGem ? 1.4 : 1.1,
      evo.hasSameEffect ? samePal.color : sameGem ? 0xa0782f : InkColor.inkFaint,
      evo.hasSameEffect ? 0.88 : sameGem ? 0.65 : 0.35
    )
    pedG.lineBetween(stageCx - 24, pedCy + pedR - 6, leftSlotCx, slotY)
    pedG.lineStyle(
      evo.hasGeneratingEffect ? 2.0 : generatingGem ? 1.4 : 1.1,
      evo.hasGeneratingEffect ? synPal.color : generatingGem ? 0xa0782f : InkColor.inkFaint,
      evo.hasGeneratingEffect ? 0.88 : generatingGem ? 0.65 : 0.35
    )
    pedG.lineBetween(stageCx + 24, pedCy + pedR - 6, rightSlotCx, slotY)
    this.detailContainer.add(pedG)

    // 缓慢旋转的八卦方位星环（与名将录统一器灵生机感）
    const baguaRing = this.add.container(stageCx, pedCy)
    const ringG = this.add.graphics()
    ringG.lineStyle(1.1, samePal.border, 0.5)
    for (let i = 0; i < 8; i++) {
      const rad = Phaser.Math.DegToRad(i * 45)
      ringG.lineBetween(
        Math.cos(rad) * (pedR - 5),
        Math.sin(rad) * (pedR - 5),
        Math.cos(rad) * (pedR + 4),
        Math.sin(rad) * (pedR + 4)
      )
      ringG.fillStyle(0xa0782f, i % 2 === 0 ? 0.72 : 0.42)
      ringG.fillCircle(Math.cos(rad) * (pedR + 6), Math.sin(rad) * (pedR + 6), i % 2 === 0 ? 2.2 : 1.5)
    }
    baguaRing.add(ringG)
    this.detailContainer.add(baguaRing)
    this.stageTweens.push(
      this.tweens.add({
        targets: baguaRing,
        angle: 360,
        duration: 46000,
        repeat: -1,
        ease: 'Linear'
      })
    )

    const hasImage = Boolean(detail.image && this.textures.exists(detail.image))
    if (hasImage && detail.image) {
      const iconFrameSize = 132
      const halfFrame = Math.round(iconFrameSize / 2)
      const frameG = this.add.graphics()
      frameG.fillStyle(0x1f1b16, 0.92)
      frameG.fillRoundedRect(
        stageCx - halfFrame - 2,
        pedCy - halfFrame - 2,
        iconFrameSize + 4,
        iconFrameSize + 4,
        6
      )
      this.detailContainer.add(frameG)
      const artImg = this.add
        .image(stageCx, pedCy, detail.image)
        .setDisplaySize(iconFrameSize, iconFrameSize)
      this.detailContainer.add(artImg)

      // 呼吸微光边框
      const borderG = this.add.graphics()
      borderG.lineStyle(1.8, samePal.border, 0.92)
      borderG.strokeRoundedRect(
        stageCx - halfFrame - 2,
        pedCy - halfFrame - 2,
        iconFrameSize + 4,
        iconFrameSize + 4,
        6
      )
      drawCornerBrackets(
        borderG,
        stageCx - halfFrame - 5,
        pedCy - halfFrame - 5,
        iconFrameSize + 10,
        iconFrameSize + 10,
        10,
        0xa0782f,
        0.78
      )
      this.detailContainer.add(borderG)
      this.stageTweens.push(
        this.tweens.add({
          targets: borderG,
          alpha: { from: 0.78, to: 1 },
          duration: 1800,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        })
      )
    } else {
      this.detailContainer.add(
        inkText(this, stageCx, pedCy, detail.name?.[0] || '兵', {
          size: 46,
          variant: 'calligraphy',
          color: samePal.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    }

    // 3. 双交互宝石嵌槽（支持直接在工坊点击镶嵌 / 更换 / 卸下，诚实标注星级门禁）
    const socketDefs: Array<{
      x: number
      slotType: 'same' | 'generating'
      reqStar: number
      pal: typeof samePal
      wx: WuXing
      title: string
      gem: Gem | null
      isActiveEffect: boolean
    }> = [
      {
        x: leftSlotX,
        slotType: 'same',
        reqStar: 2,
        pal: samePal,
        wx: allowedWx.same,
        title: `同源(${samePal.char})`,
        gem: sameGem,
        isActiveEffect: evo.hasSameEffect
      },
      {
        x: rightSlotX,
        slotType: 'generating',
        reqStar: 4,
        pal: synPal,
        wx: allowedWx.generating,
        title: `相生(${synPal.char})`,
        gem: generatingGem,
        isActiveEffect: evo.hasGeneratingEffect
      }
    ]

    socketDefs.forEach((sd) => {
      const sc = this.add.container(sd.x, slotY)
      const isStarReady = ownerStar === undefined || ownerStar >= sd.reqStar
      const isPreSocketedDormant = Boolean(sd.gem && !isStarReady)
      const sG = this.add.graphics()
      const drawSocket = (hovered: boolean) => {
        sG.clear()
        sG.fillStyle(hovered ? 0xfffdf8 : isPreSocketedDormant ? 0xf8f3e6 : 0xfcf9f2, 0.98)
        sG.fillRoundedRect(0, 0, slotW, slotH, 6)
        sG.lineStyle(
          hovered ? 1.8 : sd.gem ? 1.4 : 1.1,
          hovered
            ? InkColor.cinnabar
            : isPreSocketedDormant
              ? 0xa0782f
              : sd.gem
                ? sd.pal.border
                : InkColor.inkFaint,
          hovered ? 0.95 : sd.gem ? 0.85 : 0.42
        )
        sG.strokeRoundedRect(0, 0, slotW, slotH, 6)
        sG.fillStyle(
          isPreSocketedDormant ? 0xa0782f : sd.pal.color,
          sd.gem ? 0.92 : isStarReady ? 0.58 : 0.35
        )
        sG.fillRoundedRect(0, 0, slotW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      }
      drawSocket(false)
      sc.add(sG)

      sc.add(
        inkText(this, 8, 17, sd.title, {
          size: 12,
          color: sd.pal.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      const topRightStr = sd.gem
        ? isStarReady
          ? `${sd.reqStar}★ Lv.${sd.gem.level}`
          : `Lv.${sd.gem.level}·待${sd.reqStar}★`
        : isStarReady
          ? `${sd.reqStar}★可嵌`
          : `需${sd.reqStar}★`
      const topRightColor = sd.gem
        ? isStarReady
          ? InkText.cinnabar
          : '#78520e'
        : isStarReady
          ? '#2c5929'
          : '#78520e'
      sc.add(
        inkText(this, slotW - 8, 17, topRightStr, {
          size: 12,
          color: topRightColor,
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )

      const cx = Math.round(slotW / 2)
      if (sd.gem) {
        const iconKey = `gem_icon_${sd.gem.wuXing}_${sd.gem.level}`
        if (this.textures.exists(iconKey)) {
          sc.add(
            this.add
              .image(cx, 56, iconKey)
              .setScale(0.76)
              .setAlpha(isPreSocketedDormant ? 0.72 : 1)
          )
        }
        sc.add(
          inkText(this, cx, 88, getGemName(sd.gem), {
            size: 13,
            color: isPreSocketedDormant ? '#484236' : '#1f1b16',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      } else {
        const ringG = this.add.graphics()
        ringG.lineStyle(1.4, isStarReady ? sd.pal.border : InkColor.inkFaint, isStarReady ? 0.65 : 0.45)
        ringG.strokeCircle(cx, 58, 18)
        ringG.lineStyle(1.8, isStarReady ? sd.pal.color : InkColor.inkFaint, isStarReady ? 0.85 : 0.5)
        ringG.lineBetween(cx - 6, 58, cx + 6, 58)
        ringG.lineBetween(cx, 52, cx, 64)
        sc.add(ringG)
        sc.add(
          inkText(this, cx, 88, isStarReady ? `嵌${sd.pal.char}系灵石` : `${sd.reqStar}★打通灵窍`, {
            size: 12,
            color: isStarReady ? sd.pal.hex : '#484236',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      // 底部状态行：有石且生效时展示首条词条，星级未满时诚实展示待激活提示
      const defaultCueStr = sd.gem
        ? isPreSocketedDormant
          ? `待${sd.reqStar}★激活共鸣`
          : sd.gem.affixes?.[0]
            ? `${GEM_STAT_LABELS[sd.gem.affixes[0].stat]} +${(sd.gem.affixes[0].value * 100).toFixed(1)}%`
            : '已激活共鸣'
        : isStarReady
          ? '＋ 镶嵌灵石'
          : `升至 ${sd.reqStar}★ 解锁`
      const defaultCueColor = isPreSocketedDormant
        ? '#78520e'
        : sd.gem
          ? '#2c5929'
          : isStarReady
            ? sd.pal.hex
            : '#484236'
      const cueBg = this.add.graphics()
      const drawCue = (hovered: boolean) => {
        cueBg.clear()
        cueBg.fillStyle(
          hovered ? InkColor.cinnabar : isPreSocketedDormant ? 0xf2e7ce : 0xf1ece0,
          hovered ? 0.94 : 0.96
        )
        cueBg.fillRoundedRect(6, slotH - 25, slotW - 12, 19, 3)
      }
      drawCue(false)
      const cueTxt = inkText(this, cx, slotH - 15, defaultCueStr, {
        size: 12,
        color: defaultCueColor,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      sc.add([cueBg, cueTxt])

      const hit = this.add
        .zone(cx, Math.round(slotH / 2), slotW, slotH)
        .setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => {
        drawSocket(true)
        drawCue(true)
        cueTxt.setText(
          sd.gem
            ? isStarReady
              ? '换石 / 卸下'
              : '查看 / 升星'
            : isStarReady
              ? '选择灵石'
              : `查看${sd.pal.char}系石`
        )
        cueTxt.setColor('#fbf7ee')
      })
      hit.on('pointerout', () => {
        drawSocket(false)
        drawCue(false)
        cueTxt.setText(defaultCueStr)
        cueTxt.setColor(defaultCueColor)
      })
      hit.on('pointerup', () => {
        SoundFX.stamp(0.28)
        showWorkshopGemSocketDialog(this, this.getWorkshopHost(), equip, sd.slotType, sd.wx, {
          heroId,
          heroName: exclusiveName !== '通用' ? exclusiveName : undefined,
          star: ownerStar
        })
      })
      sc.add(hit)
      this.detailContainer!.add(sc)
    })

    // 4. 觉醒里程碑条（诚实对齐真实星级门禁：区分已激活实心朱砂 vs 预嵌待星琥珀环 vs 未达灰圈）
    const stageCardY = 414
    const stageCardH = 88
    const stG = this.add.graphics()
    stG.fillStyle(0xfcf9f2, 0.96)
    stG.fillRoundedRect(stageLeft, stageCardY, stageW, stageCardH, 6)
    stG.lineStyle(1, InkColor.inkFaint, 0.34)
    stG.strokeRoundedRect(stageLeft, stageCardY, stageW, stageCardH, 6)
    this.detailContainer.add(stG)

    this.detailContainer.add(
      inkText(this, stageCx, stageCardY + 20, evo.stageBadge, {
        size: 13,
        color: evo.stageIndex >= 5 ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    const milestones = [
      {
        label: '器灵',
        active: evo.isExclusiveOwnerEquipped,
        dormant: false
      },
      {
        label: sameGem && !evo.hasSameEffect ? '待2★' : '同源',
        active: evo.hasSameEffect,
        dormant: Boolean(sameGem && !evo.hasSameEffect)
      },
      {
        label: generatingGem && !evo.hasGeneratingEffect ? '待4★' : '相生',
        active: evo.hasGeneratingEffect,
        dormant: Boolean(generatingGem && !evo.hasGeneratingEffect)
      },
      {
        label: sameGem?.level === 5 && generatingGem?.level === 5 && !evo.hasDualLv5Ultimate ? '待5★' : '法相',
        active: evo.hasDualLv5Ultimate,
        dormant: Boolean(sameGem?.level === 5 && generatingGem?.level === 5 && !evo.hasDualLv5Ultimate)
      }
    ]
    const dotY = stageCardY + 49
    const dotSpan = 210
    const dotStartX = Math.round(stageCx - dotSpan / 2)
    const dotStep = Math.round(dotSpan / 3)
    const mG = this.add.graphics()
    mG.lineStyle(2, 0xd4cab5, 0.9)
    mG.lineBetween(dotStartX, dotY, dotStartX + dotSpan, dotY)
    milestones.forEach((m, i) => {
      const mx = dotStartX + i * dotStep
      if (i > 0 && m.active && milestones[i - 1].active) {
        mG.lineStyle(2.2, InkColor.cinnabar, 0.9)
        mG.lineBetween(dotStartX + (i - 1) * dotStep, dotY, mx, dotY)
      } else if (i > 0 && (m.dormant || m.active) && (milestones[i - 1].active || milestones[i - 1].dormant)) {
        mG.lineStyle(1.6, 0xa0782f, 0.58)
        mG.lineBetween(dotStartX + (i - 1) * dotStep, dotY, mx, dotY)
      }

      if (m.active) {
        mG.fillStyle(InkColor.cinnabar, 1)
        mG.fillCircle(mx, dotY, 6)
        mG.lineStyle(1.4, InkColor.cinnabar, 1)
        mG.strokeCircle(mx, dotY, 6)
      } else if (m.dormant) {
        mG.fillStyle(0xf6ecd2, 1)
        mG.fillCircle(mx, dotY, 6)
        mG.lineStyle(1.8, 0xa0782f, 0.95)
        mG.strokeCircle(mx, dotY, 6)
        mG.fillStyle(0xa0782f, 0.95)
        mG.fillCircle(mx, dotY, 2.2)
      } else {
        mG.fillStyle(0xf4efe4, 1)
        mG.fillCircle(mx, dotY, 6)
        mG.lineStyle(1.4, 0x8f8572, 1)
        mG.strokeCircle(mx, dotY, 6)
      }

      this.detailContainer!.add(
        inkText(this, mx, dotY + 19, m.label, {
          size: 12,
          color: m.active ? InkText.cinnabar : m.dormant ? '#78520e' : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    })
    this.detailContainer.add(mG)

    // 5. 底部直达武将页按钮
    if (heroId) {
      const hasDormantSlot =
        Boolean(sameGem && !evo.hasSameEffect) || Boolean(generatingGem && !evo.hasGeneratingEffect)
      const goHeroLabel =
        ownerStar !== undefined
          ? hasDormantSlot
            ? `前往${exclusiveName}升星（${ownerStar}★）激活灵石 ▸`
            : `前往${exclusiveName}页（${ownerStar}★）佩带 / 升星 ▸`
          : `前往${exclusiveName}页佩带 ▸`
      this.detailContainer.add(
        this.createStyledPillButton(stageCx, h - 34, stageW, 34, goHeroLabel, {
          active: hasDormantSlot,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          fontSize: 13,
          onClick: () => {
            SoundFX.stamp(0.28)
            this.autoSave()
            this.scene.start('HeroListScene', { heroId })
          }
        })
      )
    }

    // ==================== 4B. 右侧：双子工作区（基础属性洗练 ｜ 战法 · 共鸣与大招） ====================

    const subTabY = 34
    const subTabW = Math.floor((rightW - 10) / 2) // 201px
    const subTabs: Array<{ key: ArtifactSubTab; label: string }> = [
      { key: 'stats', label: '基础属性洗练 (5)' },
      { key: 'resonance', label: '战法 · 共鸣与大招' }
    ]

    subTabs.forEach((st, idx) => {
      const cx = Math.round(rightLeft + idx * (subTabW + 10) + subTabW / 2)
      const active = this.artifactSubTab === st.key
      const btn = this.createStyledPillButton(cx, subTabY, subTabW, 32, st.label, {
        active,
        accent: InkColor.cinnabar,
        textHex: InkText.strong,
        fontSize: 13,
        onClick: () => {
          if (this.artifactSubTab === st.key) return
          this.artifactSubTab = st.key
          SoundFX.tick(0.22)
          this.renderArtifactShowcaseAndTabs(equip, detail)
        }
      })
      this.detailContainer!.add(btn)
    })

    if (this.artifactSubTab === 'stats') {
      this.renderArtifactStatsSubTab(equip, rightLeft, rightW, 64)
    } else {
      this.renderArtifactResonanceSubTab(
        equip,
        detail,
        samePal,
        synPal,
        sameGem,
        generatingGem,
        ownerStar,
        heroId,
        exclusiveName,
        rightLeft,
        rightW,
        64,
        h - 16
      )
    }
    void pad
  }

  /**
   * 从战法/共鸣文案中自动提炼 2~3 枚高显关键数值芯片（必须含语义标签，杜绝裸数字），助玩家 0.5 秒扫描核心收益
   */
  private extractKeyMetricChips(raw: string): string[] {
    const clean = raw.replace(/\s+/g, '')
    const matches = clean.match(
      /(?:伤害(?:提升至)?|额外造成|暴击[率伤]?|暴伤|爆炸[伤半][害径]|传染半径|半径|范围|攻速|冷却|定身|冰封|破甲|易伤|增伤|减速|流血|真伤|持续|每秒附加|最大生命|削减)[^，。；、!！（）()]{0,3}[+-]?\d+(?:\.\d+)?[%s秒层倍码]?|[\u4e00-\u9fa5]{2,4}[+-]\d+(?:\.\d+)?[%s秒层]/g
    )
    if (!matches) return []
    const uniq: string[] = []
    for (const m of matches) {
      const trimmed = m.trim()
      if (
        trimmed.length >= 3 &&
        trimmed.length <= 12 &&
        /[\u4e00-\u9fa5]/.test(trimmed) &&
        !uniq.includes(trimmed)
      ) {
        uniq.push(trimmed)
        if (uniq.length >= 3) break
      }
    }
    return uniq
  }

  /**
   * 右子页一：五大基础属性【原地零移动保底洗练台】
   * - 彻底消除弹窗往返：原地点击即洗，更高数值自动采纳、更低数值自动保原（100% 不降级）
   * - 支持【单次·10铁】与【洗至提升(≤5次)】双模式切换、满值臻境防误耗锁、丝滑游标动效与 1~5/Space 快捷键
   */
  private renderArtifactStatsSubTab(
    equip: EquipmentInstance,
    leftX: number,
    width: number,
    startY: number
  ): void {
    if (!this.detailContainer) return
    this.statRowRefs = []

    const statAffixes = this.equipmentManager.ensureArtifactStatAffixes(equip)
    const overallPct = Math.round(
      this.equipmentManager.getArtifactOverallPercentile(equip.instanceId) * 100
    )

    // ===== 1. 顶部洗练控制栏：左标题+综合品相 ｜ 右「单次 / 洗至提升」模式切页 =====
    const headY = startY + 13
    this.detailContainer.add(
      inkText(this, leftX + 2, headY, '◆ 五维洗练', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const overallBg = this.add.graphics()
    overallBg.fillStyle(overallPct >= 85 ? 0xf6ece8 : 0xf4ecd8, 0.96)
    overallBg.fillRoundedRect(leftX + 86, headY - 10, 74, 20, 4)
    overallBg.lineStyle(0.9, overallPct >= 85 ? InkColor.cinnabar : 0xa0782f, 0.58)
    overallBg.strokeRoundedRect(leftX + 86, headY - 10, 74, 20, 4)
    this.detailContainer.add(overallBg)

    this.statHeaderOverallTxt = inkText(this, leftX + 123, headY, `综合 ${overallPct}%`, {
      size: 12,
      color: overallPct >= 85 ? InkText.cinnabar : '#78520e',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.detailContainer.add(this.statHeaderOverallTxt)

    const modeDefs: Array<{ key: ReforgeMode; label: string; w: number }> = [
      { key: 'single', label: '单次·10铁', w: 72 },
      { key: 'until_up', label: '洗至提升', w: 70 }
    ]
    let modeCursorR = leftX + width
    for (let i = modeDefs.length - 1; i >= 0; i--) {
      const m = modeDefs[i]
      const cx = Math.round(modeCursorR - m.w / 2)
      const isAct = this.artifactReforgeMode === m.key
      const btn = this.createStyledPillButton(cx, headY, m.w, 24, m.label, {
        active: isAct,
        accent: m.key === 'until_up' ? 0x8f6b18 : InkColor.cinnabar,
        textHex: '#383228',
        fontSize: 12,
        onClick: () => {
          if (this.artifactReforgeMode === m.key) return
          this.artifactReforgeMode = m.key
          SoundFX.tick(0.22)
          const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
          if (detail) this.renderArtifactShowcaseAndTabs(equip, detail)
        }
      })
      this.detailContainer.add(btn)
      modeCursorR -= m.w + 5
    }

    // ===== 2. 五行疏朗洗练账册（每行保留活体引用，洗练原地刷新零闪烁） =====
    const ledgerTop = startY + 32
    const rowH = 84
    const ledgerH = rowH * statAffixes.length // 420px
    const ledgerG = this.add.graphics()
    ledgerG.fillStyle(0xfcf9f2, 0.98)
    ledgerG.fillRoundedRect(leftX, ledgerTop, width, ledgerH, 6)
    ledgerG.lineStyle(1.1, InkColor.inkFaint, 0.42)
    ledgerG.strokeRoundedRect(leftX, ledgerTop, width, ledgerH, 6)
    this.detailContainer.add(ledgerG)

    const findWeakestIdx = (): number => {
      let wIdx = -1
      let wPct = 0.85
      statAffixes.forEach((af, i) => {
        const p = getAffixPercentile(af)
        if (p < wPct) {
          wPct = p
          wIdx = i
        }
      })
      return wIdx
    }
    const weakestIdx = findWeakestIdx()
    const canAffordNow = this.equipmentManager.getRefinedIron() >= 10

    statAffixes.forEach((affix, idx) => {
      const ry = ledgerTop + idx * rowH
      const pct = getAffixPercentile(affix)
      const isMax = affix.value >= affix.max - 0.0005
      const isWeakest = idx === weakestIdx
      const qualityTag = getGemAffixQualityTag(pct)

      if (idx > 0) {
        ledgerG.lineStyle(1, InkColor.inkFaint, 0.2)
        ledgerG.lineBetween(leftX + 14, ry, leftX + width - 14, ry)
      }

      const rowBgGfx = this.add.graphics()
      const accentBarGfx = this.add.graphics()
      const flashRect = this.add.rectangle(
        Math.round(leftX + width / 2),
        Math.round(ry + rowH / 2),
        width - 4,
        rowH - 4,
        0x4ca848,
        0
      )
      this.detailContainer!.add([rowBgGfx, accentBarGfx, flashRect])

      // 行级悬停感应垫（记录键盘 Space/R 焦点行，并柔和提亮底色）
      const rowHoverZone = this.add
        .zone(Math.round(leftX + (width - 94) / 2), Math.round(ry + rowH / 2), width - 98, rowH - 4)
        .setInteractive()
      rowHoverZone.on('pointerover', () => {
        this.focusedStatIndex = idx
      })
      this.detailContainer!.add(rowHoverZone)

      const statNameTxt = inkText(this, leftX + 16, ry + 26, GEM_STAT_LABELS[affix.stat], {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const statValTxt = inkText(
        this,
        leftX + 86,
        ry + 26,
        `+${(affix.value * 100).toFixed(1)}%`,
        {
          size: 18,
          variant: 'body',
          color: pct >= 0.85 ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )

      const badgeGfx = this.add.graphics()
      const badgeTxt = inkText(this, leftX + 183, ry + 26, '', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      // 原地洗练实时结果反馈标签（右对齐于操作钮左侧，绝不与数值/徽章重叠）
      const inlineFeedbackTxt = inkText(this, leftX + width - 96, ry + 26, '', {
        size: 12,
        color: '#2c5929',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      inlineFeedbackTxt.setAlpha(0)

      // 游标进度条（活体图形对象，升级时平滑补间滑动）
      const barTrackX = leftX + 16
      const barY = ry + 57
      const barW = 192
      const barH = 8
      const barTrack = this.add.rectangle(
        Math.round(barTrackX + barW / 2),
        barY,
        barW,
        barH,
        InkColor.paperDeep,
        1
      )
      barTrack.setStrokeStyle(1, InkColor.inkFaint, 0.58)
      const initFillW = Math.max(4, Math.round(barW * pct))
      const barFillRect = this.add
        .rectangle(barTrackX, barY, initFillW, Math.max(2, barH - 2), qualityTag.fill, 0.94)
        .setOrigin(0, 0.5)
      const barKnob = this.add.circle(
        barTrackX + initFillW,
        barY,
        Math.round(barH * 0.7),
        qualityTag.fill,
        1
      )
      barKnob.setStrokeStyle(1.5, 0xfcf9f2)

      const rangeStr = `${(affix.min * 100).toFixed(0)}%~${(affix.max * 100).toFixed(0)}% · ${Math.round(pct * 100)}%`
      const rangeTxt = inkText(this, barTrackX + barW + 10, barY, rangeStr, {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })

      // 右侧原地洗练钮（永不销毁重建，鼠标无需移动 1px 即可连续快点！）
      const btnCx = leftX + width - 48
      const btnCy = ry + Math.round(rowH / 2)
      const btnW = 78
      const btnH = 34
      const btnContainer = this.add.container(btnCx, btnCy)
      const btnBg = this.add.graphics()
      const btnLabel = inkText(this, 0, 0, '', {
        size: 13,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const btnHit = this.add.zone(0, 0, btnW, btnH).setInteractive({ useHandCursor: true })
      btnContainer.add([btnBg, btnLabel, btnHit])

      let btnHovered = false
      let btnDown = false
      let btnIsWeakest = isWeakest
      let btnIsMax = isMax
      let btnCanAfford = canAffordNow
      let lastRollClick = 0

      const paintBtn = () => {
        btnBg.clear()
        const isPrimary = btnIsWeakest && !btnIsMax && btnCanAfford
        if (btnIsMax) {
          btnBg.fillStyle(0xf4ecd8, 0.98)
          btnBg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)
          btnBg.lineStyle(1.2, 0xa88228, 0.85)
          btnBg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)
          btnLabel.setText('已满值')
          btnLabel.setColor('#78520e')
        } else if (!btnCanAfford) {
          btnBg.fillStyle(btnHovered ? 0xf5ece8 : 0xebe5d7, 0.96)
          btnBg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)
          btnBg.lineStyle(1, btnHovered ? InkColor.cinnabar : InkColor.inkFaint, 0.48)
          btnBg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)
          btnLabel.setText(this.artifactReforgeMode === 'until_up' ? '连洗' : '洗练')
          btnLabel.setColor('#6b6355')
        } else if (isPrimary) {
          const acc = this.artifactReforgeMode === 'until_up' ? 0x8f6b18 : InkColor.cinnabar
          btnBg.fillStyle(acc, btnDown ? 0.86 : btnHovered ? 1.0 : 0.96)
          btnBg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)
          btnBg.lineStyle(1.1, 0xf8f3e6, btnHovered ? 0.78 : 0.55)
          btnBg.strokeRoundedRect(-btnW / 2 + 2, -btnH / 2 + 2, btnW - 4, btnH - 4, 3.5)
          btnLabel.setText(this.artifactReforgeMode === 'until_up' ? '洗至提升' : '洗练')
          btnLabel.setColor('#fbf7ee')
        } else {
          const acc = this.artifactReforgeMode === 'until_up' ? 0x8f6b18 : InkColor.cinnabar
          btnBg.fillStyle(btnDown ? 0xefe7d6 : btnHovered ? 0xfffdf8 : 0xfaf6ec, 0.98)
          btnBg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)
          btnBg.lineStyle(btnHovered ? 1.4 : 1.1, btnHovered ? acc : InkColor.inkFaint, btnHovered ? 0.92 : 0.45)
          btnBg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)
          btnLabel.setText(this.artifactReforgeMode === 'until_up' ? '洗至提升' : '洗练')
          btnLabel.setColor(this.artifactReforgeMode === 'until_up' ? '#78520e' : InkText.cinnabar)
        }
      }

      const actionBtnRedraw = (weak: boolean, max: boolean, afford: boolean) => {
        btnIsWeakest = weak
        btnIsMax = max
        btnCanAfford = afford
        paintBtn()
      }

      btnHit.on('pointerover', () => {
        this.focusedStatIndex = idx
        btnHovered = true
        paintBtn()
      })
      btnHit.on('pointerout', () => {
        btnHovered = false
        btnDown = false
        btnContainer.setScale(1)
        paintBtn()
      })
      btnHit.on('pointerdown', () => {
        if (btnIsMax) return
        btnDown = true
        btnContainer.setScale(0.96)
        paintBtn()
      })
      btnHit.on('pointerup', () => {
        const wasDown = btnDown
        btnDown = false
        btnContainer.setScale(1)
        paintBtn()
        if (!wasDown) return
        const now = Date.now()
        if (now - lastRollClick < 60) return
        lastRollClick = now
        this.focusedStatIndex = idx
        this.handleInPlaceArtifactReforge(equip, idx)
      })

      this.detailContainer!.add([
        statNameTxt,
        statValTxt,
        badgeGfx,
        badgeTxt,
        inlineFeedbackTxt,
        barTrack,
        barFillRect,
        barKnob,
        rangeTxt,
        btnContainer
      ])

      const rowRef: ArtifactStatRowRef = {
        statIndex: idx,
        rowY: ry,
        rowH,
        rowBgGfx,
        accentBarGfx,
        flashRect,
        statNameTxt,
        statValTxt,
        badgeGfx,
        badgeTxt,
        barTrackX,
        barY,
        barW,
        barH,
        barFillRect,
        barKnob,
        rangeTxt,
        inlineFeedbackTxt,
        actionBtn: btnContainer,
        actionBtnRedraw,
        currentPct: pct
      }
      this.statRowRefs.push(rowRef)
      this.paintStatRowStatic(rowRef, affix, isWeakest, leftX, width, canAffordNow, false)
    })

    // ===== 3. 底部保底提示与实时玄铁余额 / 缺铁快捷入口 =====
    const footY = ledgerTop + ledgerH + 22
    this.detailContainer.add(
      inkText(this, leftX + 2, footY, '自动保底不降级 · 键 1~5 / Space 原地连洗', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const ironNow = this.equipmentManager.getRefinedIron()
    if (ironNow < 10) {
      const idleWeaponsCount = this.equipmentManager
        .getOwnedEquipment()
        .filter((e) => e.type === 'weapon' && !e.isEquipped).length
      const goIronBtn = this.createStyledPillButton(
        leftX + width - 58,
        footY,
        116,
        24,
        idleWeaponsCount > 0 ? '缺铁·去熔兵 ▸' : '缺铁·军需坊 ▸',
        {
          active: true,
          accent: InkColor.cinnabar,
          textHex: '#fbf7ee',
          fontSize: 12,
          onClick: () => {
            SoundFX.stamp(0.25)
            if (idleWeaponsCount > 0) this.showPuyuanForgeDialog('smelt')
            else this.showQuartermasterDialog()
          }
        }
      )
      this.detailContainer.add(goIronBtn)
    } else {
      this.statHeaderIronTxt = inkText(this, leftX + width - 2, footY, `存铁 ${ironNow} · 10铁/次`, {
        size: 12,
        color: '#78520e',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      this.detailContainer.add(this.statHeaderIronTxt)
    }
  }

  private paintStatRowStatic(
    ref: ArtifactStatRowRef,
    affix: GemAffix,
    isWeakest: boolean,
    leftX: number,
    width: number,
    canAfford: boolean,
    animateBar: boolean
  ): void {
    const pct = getAffixPercentile(affix)
    const isMax = affix.value >= affix.max - 0.0005
    const isHigh = pct >= 0.85
    const qualityTag = getGemAffixQualityTag(pct)

    ref.rowBgGfx.clear()
    if (isWeakest && !isMax) {
      ref.rowBgGfx.fillStyle(0xfcf3ea, 0.88)
      ref.rowBgGfx.fillRect(leftX + 1, ref.rowY + 1, width - 2, ref.rowH - 2)
    }

    ref.accentBarGfx.clear()
    ref.accentBarGfx.fillStyle(isMax ? 0xa88228 : qualityTag.fill, 0.94)
    ref.accentBarGfx.fillRoundedRect(leftX + 1, ref.rowY + 12, 3.5, ref.rowH - 24, 2)

    ref.statValTxt.setText(`+${(affix.value * 100).toFixed(1)}%`)
    ref.statValTxt.setColor(isMax ? '#78520e' : isHigh ? InkText.cinnabar : '#1f1b16')

    const rangeStr = `${(affix.min * 100).toFixed(0)}%~${(affix.max * 100).toFixed(0)}% · ${Math.round(pct * 100)}%`
    ref.rangeTxt.setText(rangeStr)

    // 动态决策徽章（满值 / 建议洗 / 极品）
    ref.badgeGfx.clear()
    const badgeX = leftX + 158
    if (isMax) {
      ref.badgeGfx.fillStyle(0xf4ecd8, 0.98)
      ref.badgeGfx.fillRoundedRect(badgeX, ref.rowY + 16, 48, 20, 4)
      ref.badgeGfx.lineStyle(1, 0xa88228, 0.9)
      ref.badgeGfx.strokeRoundedRect(badgeX, ref.rowY + 16, 48, 20, 4)
      ref.badgeTxt.setPosition(badgeX + 24, ref.rowY + 26)
      ref.badgeTxt.setText('满臻')
      ref.badgeTxt.setColor('#78520e')
      ref.badgeTxt.setVisible(true)
    } else if (isWeakest) {
      ref.badgeGfx.fillStyle(InkColor.cinnabar, 0.94)
      ref.badgeGfx.fillRoundedRect(badgeX, ref.rowY + 16, 52, 20, 4)
      ref.badgeTxt.setPosition(badgeX + 26, ref.rowY + 26)
      ref.badgeTxt.setText('建议洗')
      ref.badgeTxt.setColor('#fbf7ee')
      ref.badgeTxt.setVisible(true)
    } else if (isHigh) {
      ref.badgeGfx.fillStyle(0xf2ebd8, 0.98)
      ref.badgeGfx.fillRoundedRect(badgeX, ref.rowY + 16, 44, 20, 4)
      ref.badgeGfx.lineStyle(1, 0xa88228, 0.85)
      ref.badgeGfx.strokeRoundedRect(badgeX, ref.rowY + 16, 44, 20, 4)
      ref.badgeTxt.setPosition(badgeX + 22, ref.rowY + 26)
      ref.badgeTxt.setText('极品')
      ref.badgeTxt.setColor('#78520e')
      ref.badgeTxt.setVisible(true)
    } else {
      ref.badgeTxt.setVisible(false)
    }

    // 游标填充条平滑滑动
    const targetFillW = Math.max(4, Math.round(ref.barW * pct))
    const barColor = isMax ? 0xa88228 : qualityTag.fill
    ref.barFillRect.setFillStyle(barColor, 0.94)
    ref.barKnob.setFillStyle(barColor, 1)

    this.tweens.killTweensOf(ref.barFillRect)
    this.tweens.killTweensOf(ref.barKnob)
    if (animateBar && Math.abs(pct - ref.currentPct) > 0.002) {
      this.stageTweens.push(
        this.tweens.add({
          targets: ref.barFillRect,
          displayWidth: targetFillW,
          duration: 220,
          ease: 'Cubic.easeOut'
        })
      )
      this.stageTweens.push(
        this.tweens.add({
          targets: ref.barKnob,
          x: ref.barTrackX + targetFillW,
          duration: 220,
          ease: 'Cubic.easeOut'
        })
      )
    } else {
      ref.barFillRect.setDisplaySize(targetFillW, Math.max(2, ref.barH - 2))
      ref.barKnob.setX(ref.barTrackX + targetFillW)
    }

    ref.currentPct = pct
    ref.actionBtnRedraw(isWeakest, isMax, canAfford)
  }

  private handleInPlaceArtifactReforge(equip: EquipmentInstance, statIndex: number): void {
    const ref = this.statRowRefs[statIndex]
    if (!ref) return

    const isUntilUp = this.artifactReforgeMode === 'until_up'
    const res = isUntilUp
      ? this.equipmentManager.reforgeArtifactStatUntilUpgrade(equip.instanceId, statIndex, 5)
      : this.equipmentManager.reforgeArtifactStatKeepBest(equip.instanceId, statIndex)

    if (!res.success) {
      SoundFX.thud(0.22)
      this.showMessage(res.message)
      if (!res.alreadyMax && this.equipmentManager.getRefinedIron() < 10) {
        const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
        if (detail) this.renderArtifactShowcaseAndTabs(equip, detail)
      }
      return
    }

    // 实时同步顶栏玄铁数字与综合品相（绝不重建整个场景导致按钮闪烁或丢失悬停）
    this.updateToolbarResourceText()

    const statAffixes = this.equipmentManager.ensureArtifactStatAffixes(equip)
    let newWeakestIdx = -1
    let newWeakestPct = 0.85
    statAffixes.forEach((af, i) => {
      const p = getAffixPercentile(af)
      if (p < newWeakestPct) {
        newWeakestPct = p
        newWeakestIdx = i
      }
    })
    const canAffordNext = this.equipmentManager.getRefinedIron() >= 10

    const rightLeft = 338
    const rightW = 412
    this.statRowRefs.forEach((r, i) => {
      const af = statAffixes[i]
      if (af) {
        this.paintStatRowStatic(r, af, i === newWeakestIdx, rightLeft, rightW, canAffordNext, i === statIndex)
      }
    })

    const nextOverall = Math.round(
      this.equipmentManager.getArtifactOverallPercentile(equip.instanceId) * 100
    )
    if (this.statHeaderOverallTxt && this.statHeaderOverallTxt.active) {
      this.statHeaderOverallTxt.setText(`综合 ${nextOverall}%`)
      this.statHeaderOverallTxt.setColor(nextOverall >= 85 ? InkText.cinnabar : '#78520e')
    }
    const listQualTxt = this.artifactListQualityTexts.get(equip.instanceId)
    if (listQualTxt && listQualTxt.active) {
      listQualTxt.setText(`品${nextOverall}%`)
      listQualTxt.setColor(
        nextOverall >= 85 ? InkText.cinnabar : nextOverall >= 65 ? '#78520e' : '#484236'
      )
    }

    // 行内丝滑视觉与听觉即时反馈
    ref.inlineFeedbackTimer?.remove(false)
    this.tweens.killTweensOf(ref.flashRect)
    this.tweens.killTweensOf(ref.inlineFeedbackTxt)
    this.tweens.killTweensOf(ref.statValTxt)

    if (res.improved) {
      const rollsCount = 'rolls' in res ? res.rolls : 1
      const deltaPctStr = `+${(res.delta * 100).toFixed(1)}%`
      const feedbackLabel =
        rollsCount > 1
          ? `连${rollsCount}次 ▲${deltaPctStr}`
          : res.reachedPeak
            ? `★ 极品 ${deltaPctStr}`
            : `▲ ${deltaPctStr}`

      SoundFX.chime(res.reachedPeak ? 0.42 : 0.34, res.reachedPeak ? 1.15 : 1.0)

      ref.flashRect.setFillStyle(res.reachedPeak ? 0xd4af37 : 0x4ca848, 0.24)
      this.stageTweens.push(
        this.tweens.add({
          targets: ref.flashRect,
          alpha: 0,
          duration: 440,
          ease: 'Cubic.easeOut'
        })
      )

      ref.statValTxt.setScale(1.16)
      this.stageTweens.push(
        this.tweens.add({
          targets: ref.statValTxt,
          scale: 1,
          duration: 240,
          ease: 'Back.easeOut'
        })
      )

      ref.inlineFeedbackTxt.setText(feedbackLabel)
      ref.inlineFeedbackTxt.setColor(res.reachedPeak ? InkText.cinnabar : '#2c5929')
      ref.inlineFeedbackTxt.setAlpha(1)
      ref.inlineFeedbackTxt.setScale(1.1)
      this.stageTweens.push(
        this.tweens.add({
          targets: ref.inlineFeedbackTxt,
          scale: 1,
          duration: 180,
          ease: 'Back.easeOut'
        })
      )
      ref.inlineFeedbackTimer = this.time.delayedCall(2200, () => {
        if (!ref.inlineFeedbackTxt.active) return
        this.tweens.add({
          targets: ref.inlineFeedbackTxt,
          alpha: 0,
          duration: 320
        })
      })
    } else {
      SoundFX.thud(0.2)
      ref.flashRect.setFillStyle(0x9a8f7a, 0.14)
      this.stageTweens.push(
        this.tweens.add({
          targets: ref.flashRect,
          alpha: 0,
          duration: 240,
          ease: 'Cubic.easeOut'
        })
      )

      const rollsCount = 'rolls' in res ? res.rolls : 1
      const candVal =
        'candidateAffix' in res && res.candidateAffix
          ? res.candidateAffix.value
          : 'bestCandidate' in res && res.bestCandidate
            ? res.bestCandidate.value
            : res.oldAffix?.value ?? 0
      const label =
        rollsCount > 1
          ? `连${rollsCount}次·保原值`
          : `洗+${(candVal * 100).toFixed(1)}%·保原`

      ref.inlineFeedbackTxt.setText(label)
      ref.inlineFeedbackTxt.setColor('#484236')
      ref.inlineFeedbackTxt.setAlpha(0.95)
      ref.inlineFeedbackTxt.setScale(1)
      ref.inlineFeedbackTimer = this.time.delayedCall(1800, () => {
        if (!ref.inlineFeedbackTxt.active) return
        this.tweens.add({
          targets: ref.inlineFeedbackTxt,
          alpha: 0,
          duration: 280
        })
      })
    }

    // 若本次洗完后玄铁刚好跌破 10，温和切出底部「缺铁·去获取」快捷钮
    if (!canAffordNext && this.statHeaderIronTxt) {
      const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
      if (detail) {
        this.time.delayedCall(380, () => {
          if (this.scene.isActive() && this.artifactSubTab === 'stats' && this.selectedEquipInstanceId === equip.instanceId) {
            this.renderArtifactShowcaseAndTabs(equip, detail)
          }
        })
      }
    }
  }

  /**
   * 去除末尾冗余感叹号与空白，防止中文引号/括号后孤立标点单独换入新行
   */
  private cleanPanelCopy(raw: string): string {
    return raw
      .replace(/\s+/g, ' ')
      .replace(/^Lv\.\d+\s*[^：:]+[：:]\s*/, '')
      .replace(/】[！!。]+$/, '】')
      .replace(/[！!]+$/, '。')
      .trim()
  }

  /**
   * 右子页二：进化战法（支持对比原技） + Lv.1~5 双槽共鸣（实嵌高亮与直嵌入口） + 5★ 圣兽大招金朱宝匣
   */
  private renderArtifactResonanceSubTab(
    equip: EquipmentInstance,
    detail: any,
    samePal: (typeof WUXING_PALETTE)[WuXing],
    synPal: (typeof WUXING_PALETTE)[WuXing],
    sameGem: Gem | null,
    generatingGem: Gem | null,
    ownerStar: number | undefined,
    heroId: string | undefined,
    exclusiveName: string,
    leftX: number,
    width: number,
    startY: number,
    bottomY: number
  ): void {
    if (!this.detailContainer) return
    const resCfg = detail.exclusiveResonance
    const lv = this.previewGemLevel
    const reqWx: WuXing = detail.gemSocket?.requiredWuXing || 'wood'
    const allowedWx = getAllowedGemWuXing(reqWx)

    const renderChipsRow = (
      x: number,
      y: number,
      maxRight: number,
      chips: string[],
      accentColor: number,
      textHex: string,
      fillHex: number
    ): number => {
      if (chips.length === 0) return y
      let cx = x
      for (const label of chips) {
        const t = inkText(this, 0, y + 9, label, {
          size: 12,
          color: textHex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const wChip = Math.round(t.width + 12)
        if (cx + wChip > maxRight) {
          t.destroy()
          break
        }
        t.setX(Math.round(cx + wChip / 2))
        const g = this.add.graphics()
        g.fillStyle(fillHex, 0.96)
        g.fillRoundedRect(cx, y, wChip, 19, 4)
        g.lineStyle(0.9, accentColor, 0.55)
        g.strokeRoundedRect(cx, y, wChip, 19, 4)
        this.detailContainer!.add([g, t])
        cx += wChip + 5
      }
      return y + 23
    }

    const fitTextInHeight = (txt: Phaser.GameObjects.Text, maxH: number): void => {
      if (txt.height > maxH && maxH > 16) {
        const ratio = Math.max(0.86, maxH / txt.height)
        txt.setScale(ratio)
      }
    }

    // ===== 1. 神兵进化战法卡（支持一键切换「对比原技 / 进化战法」） =====
    const skillH = 108
    const hasBaseCompare = Boolean(resCfg?.baseSkillDesc)
    const showingBase = this.showBaseSkillCompare && hasBaseCompare
    const skillBorder = showingBase ? InkColor.inkFaint : InkColor.cinnabar

    const sG = this.add.graphics()
    sG.fillStyle(showingBase ? 0xf5f0e5 : 0xfcf9f2, 0.98)
    sG.fillRoundedRect(leftX, startY, width, skillH, 6)
    sG.lineStyle(1.1, skillBorder, 0.55)
    sG.strokeRoundedRect(leftX, startY, width, skillH, 6)
    sG.fillStyle(showingBase ? InkColor.inkWash : InkColor.cinnabar, 0.94)
    sG.fillRoundedRect(leftX, startY, 4, skillH, { tl: 6, bl: 6, tr: 0, br: 0 })
    this.detailContainer.add(sG)

    const skillTitle = showingBase
      ? `◆ 原始战法 · ${resCfg?.baseSkillName || '基础战法'}`
      : `◆ 进化战法 · ${resCfg?.hiddenSkillName || '《本命神兵技》'}`
    const skillDesc = this.cleanPanelCopy(
      showingBase
        ? resCfg?.baseSkillDesc || ''
        : resCfg?.evolvedSkillDesc || detail.description || '佩带后强化本命主动战法形态与威力'
    )
    this.detailContainer.add(
      inkText(this, leftX + 14, startY + 15, skillTitle, {
        size: 13,
        color: showingBase ? '#383228' : InkText.cinnabar,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    if (hasBaseCompare) {
      const cmpBtn = this.createStyledPillButton(
        leftX + width - 46,
        startY + 15,
        74,
        21,
        showingBase ? '看进化技 ▸' : '对比原技',
        {
          active: showingBase,
          accent: InkColor.inkWash,
          textHex: '#383228',
          fontSize: 12,
          onClick: () => {
            this.showBaseSkillCompare = !this.showBaseSkillCompare
            SoundFX.tick(0.22)
            this.renderArtifactShowcaseAndTabs(equip, detail)
          }
        }
      )
      this.detailContainer.add(cmpBtn)
    }

    const skillChips = this.extractKeyMetricChips(skillDesc)
    const skillDescY = renderChipsRow(
      leftX + 14,
      startY + 27,
      leftX + width - 12,
      skillChips,
      skillBorder,
      showingBase ? '#383228' : InkText.cinnabar,
      showingBase ? 0xebe5d7 : 0xf7ebe7
    )
    const skillDescTxt = inkText(this, leftX + 14, skillDescY, skillDesc, {
      size: 12,
      color: '#221e18',
      bold: true,
      wrapWidth: width - 26,
      lineSpacing: 1,
      originX: 0,
      originY: 0
    })
    fitTextInHeight(skillDescTxt, startY + skillH - skillDescY - 6)
    this.detailContainer.add(skillDescTxt)

    // ===== 2. Lv.1 ~ Lv.5 共鸣阶位游标栏（标出实嵌阶位绿点 + 支持 ←/→ 快捷键） =====
    const barY = startY + skillH + 16
    this.detailContainer.add(
      inkText(this, leftX + 2, barY, '◆ 共鸣阶位', {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(this, leftX + 86, barY, '←/→切换', {
        size: 12,
        color: '#484236',
        bold: false,
        originX: 0,
        originY: 0.5
      })
    )

    const lvBtnW = 46
    const lvGap = 5
    const lvStartX = leftX + width - (5 * lvBtnW + 4 * lvGap)
    const dotMarkerG = this.add.graphics()
    for (let tier = 1; tier <= 5; tier++) {
      const isCur = tier === lv
      const bx = Math.round(lvStartX + (tier - 1) * (lvBtnW + lvGap) + lvBtnW / 2)
      const isSocketedTier = sameGem?.level === tier || generatingGem?.level === tier
      const lvBtn = this.createStyledPillButton(bx, barY, lvBtnW, 25, `Lv.${tier}`, {
        active: isCur,
        accent: InkColor.cinnabar,
        textHex: isSocketedTier ? '#2c5929' : '#1f1b16',
        fontSize: 12,
        onClick: () => {
          if (this.previewGemLevel !== tier) {
            this.previewGemLevel = tier as 1 | 2 | 3 | 4 | 5
            SoundFX.tick(0.22)
            this.renderArtifactShowcaseAndTabs(equip, detail)
          }
        }
      })
      this.detailContainer.add(lvBtn)

      if (isSocketedTier) {
        dotMarkerG.fillStyle(isCur ? 0xd4af37 : 0x2c5929, 0.95)
        dotMarkerG.fillCircle(bx, barY + 16, 2.4)
      }
    }
    this.detailContainer.add(dotMarkerG)

    // ===== 3. 双槽共鸣单阶直读卡片（诚实区分实嵌生效/预嵌待星/预览态 + 直嵌入口） =====
    const sameDesc = this.cleanPanelCopy(
      resCfg?.sameLevelDescs?.[lv] ||
        this.highlightPreviewTierInDesc(
          resCfg?.sameEffectDesc || '强化本系基础元素状态持续与威力',
          lv
        )
    )
    const synDesc = this.cleanPanelCopy(
      resCfg?.generatingLevelDescs?.[lv] ||
        this.highlightPreviewTierInDesc(
          resCfg?.generatingEffectDesc || '强化跨属性五行相生反应机制',
          lv
        )
    )

    const sameStarOk = ownerStar === undefined || ownerStar >= 2
    const genStarOk = ownerStar === undefined || ownerStar >= 4

    const formatSlotStatus = (
      gem: Gem | null,
      starOk: boolean,
      reqStar: number
    ): { text: string; color: string } => {
      if (gem) {
        if (!starOk) {
          return {
            text: gem.level === lv ? `预嵌Lv.${gem.level}·待${reqStar}★` : `预览Lv.${lv}(预嵌Lv.${gem.level})`,
            color: '#78520e'
          }
        }
        if (gem.level === lv) {
          return { text: `✓ 生效中 Lv.${lv}`, color: '#2c5929' }
        }
        return { text: `预览Lv.${lv}(实嵌Lv.${gem.level})`, color: '#484236' }
      }
      return { text: starOk ? `预览Lv.${lv}·未嵌` : `预览Lv.${lv}·需${reqStar}★`, color: '#484236' }
    }

    const sameStatus = formatSlotStatus(sameGem, sameStarOk, 2)
    const synStatus = formatSlotStatus(generatingGem, genStarOk, 4)

    const slots: Array<{
      slotType: 'same' | 'generating'
      slotWx: WuXing
      pal: (typeof WUXING_PALETTE)[WuXing]
      title: string
      status: { text: string; color: string }
      isCurrentEffective: boolean
      gem: Gem | null
      desc: string
    }> = [
      {
        slotType: 'same',
        slotWx: allowedWx.same,
        pal: samePal,
        title: `2★ 同源 · ${(resCfg?.sameEffectTitle || '同源强化').replace(/^【|】$/g, '')}`,
        status: sameStatus,
        isCurrentEffective: Boolean(sameGem && sameStarOk && sameGem.level === lv),
        gem: sameGem,
        desc: sameDesc
      },
      {
        slotType: 'generating',
        slotWx: allowedWx.generating,
        pal: synPal,
        title: `4★ 相生 · ${(resCfg?.generatingEffectTitle || '相生质变').replace(/^【|】$/g, '')}`,
        status: synStatus,
        isCurrentEffective: Boolean(generatingGem && genStarOk && generatingGem.level === lv),
        gem: generatingGem,
        desc: synDesc
      }
    ]

    const slotStartY = barY + 24
    const slotH = 95
    const slotGap = 8
    slots.forEach((sl, idx) => {
      const sy = slotStartY + idx * (slotH + slotGap)
      const cG = this.add.graphics()
      cG.fillStyle(sl.isCurrentEffective ? 0xfafcf5 : 0xfcf9f2, 0.98)
      cG.fillRoundedRect(leftX, sy, width, slotH, 6)
      cG.lineStyle(
        sl.isCurrentEffective ? 1.4 : 1.1,
        sl.isCurrentEffective ? 0x3b6b38 : sl.pal.border,
        sl.isCurrentEffective ? 0.8 : 0.62
      )
      cG.strokeRoundedRect(leftX, sy, width, slotH, 6)
      cG.fillStyle(sl.pal.color, 0.94)
      cG.fillRoundedRect(leftX, sy, 4, slotH, { tl: 6, bl: 6, tr: 0, br: 0 })
      this.detailContainer!.add(cG)

      this.detailContainer!.add(
        inkText(this, leftX + 14, sy + 16, sl.title, {
          size: 13,
          color: sl.pal.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      // 快捷嵌石/换石微按钮 + 诚实状态标识
      const actionW = 46
      const quickSocketBtn = this.createStyledPillButton(
        leftX + width - 31,
        sy + 16,
        actionW,
        20,
        sl.gem ? '换石' : '嵌石',
        {
          active: false,
          accent: sl.pal.color,
          textHex: sl.pal.hex,
          fontSize: 12,
          onClick: () => {
            SoundFX.stamp(0.26)
            showWorkshopGemSocketDialog(this, this.getWorkshopHost(), equip, sl.slotType, sl.slotWx, {
              heroId,
              heroName: exclusiveName !== '通用' ? exclusiveName : undefined,
              star: ownerStar
            })
          }
        }
      )
      this.detailContainer!.add(quickSocketBtn)

      this.detailContainer!.add(
        inkText(this, leftX + width - 60, sy + 16, sl.status.text, {
          size: 12,
          color: sl.status.color,
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )

      const chips = this.extractKeyMetricChips(sl.desc)
      const descY = renderChipsRow(
        leftX + 14,
        sy + 28,
        leftX + width - 12,
        chips,
        sl.pal.border,
        sl.pal.hex,
        sl.pal.fill
      )
      const slotDescTxt = inkText(this, leftX + 14, descY, sl.desc, {
        size: 12,
        color: '#221e18',
        bold: true,
        wrapWidth: width - 26,
        lineSpacing: 1,
        originX: 0,
        originY: 0
      })
      fitTextInHeight(slotDescTxt, sy + slotH - descY - 6)
      this.detailContainer!.add(slotDescTxt)
    })

    // ===== 4. 底部：5★ 圣兽终极大招金朱宝匣（加高 140px + 诗号芯片 + 诚实觉醒清单，彻底杜绝孤字换行） =====
    const ultY = slotStartY + 2 * (slotH + slotGap)
    const ultH = Math.max(128, bottomY - ultY)
    const isLv5Preview = lv === 5
    const hasSameLv5 = sameGem?.level === 5
    const hasGenLv5 = generatingGem?.level === 5
    const isStar5 = ownerStar === undefined || ownerStar >= 5
    const isUltAwakened = hasSameLv5 && hasGenLv5 && isStar5

    const uG = this.add.graphics()
    uG.fillStyle(isLv5Preview || isUltAwakened ? 0xf8f0dc : 0xf4efe4, 0.98)
    uG.fillRoundedRect(leftX, ultY, width, ultH, 6)
    uG.lineStyle(
      isLv5Preview || isUltAwakened ? 1.8 : 1.1,
      isUltAwakened ? InkColor.cinnabar : isLv5Preview ? 0xa88228 : InkColor.inkFaint,
      isLv5Preview || isUltAwakened ? 0.95 : 0.48
    )
    uG.strokeRoundedRect(leftX, ultY, width, ultH, 6)
    uG.fillStyle(isLv5Preview || isUltAwakened ? InkColor.cinnabar : 0xe5ddca, 0.96)
    uG.fillRoundedRect(leftX + 1, ultY + 1, width - 2, 28, { tl: 5, tr: 5, bl: 0, br: 0 })
    drawCornerBrackets(uG, leftX + 5, ultY + 33, width - 10, ultH - 38, 8, 0xa88228, 0.42)
    this.detailContainer.add(uG)

    const ultName = resCfg?.ultimateName || resCfg?.hiddenSkillName || '《圣兽法相》'
    this.detailContainer.add(
      inkText(this, leftX + 12, ultY + 15, `◆ 5★ 终极大招 · ${ultName}`, {
        size: 13,
        color: isLv5Preview || isUltAwakened ? '#fbf7ee' : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const ultStatusStr = isUltAwakened
      ? '✓ 圣兽法相已觉醒'
      : `同Lv5${hasSameLv5 ? '✓' : '✗'} · 生Lv5${hasGenLv5 ? '✓' : '✗'} · 5★${isStar5 ? '✓' : '✗'}`
    this.detailContainer.add(
      inkText(this, leftX + width - 12, ultY + 15, ultStatusStr, {
        size: 12,
        color: isUltAwakened
          ? '#c4f2b8'
          : isLv5Preview
            ? '#f7dfa0'
            : InkText.cinnabar,
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const ultDescClean = this.cleanPanelCopy(
      (resCfg?.ultimateDesc || '召唤五行圣兽法相降临战场').replace(/^🐉?\s*【[^】]+】\s*/, '')
    )

    let ultBodyY = ultY + 34
    const ultChips: string[] = []
    if (resCfg?.poemQuote) ultChips.push(`「${resCfg.poemQuote}」`)
    for (const c of this.extractKeyMetricChips(ultDescClean)) {
      if (ultChips.length < 3) ultChips.push(c)
    }
    if (ultChips.length > 0) {
      ultBodyY = renderChipsRow(
        leftX + 12,
        ultY + 34,
        leftX + width - 12,
        ultChips,
        0xa88228,
        '#78520e',
        0xf2e6c8
      )
    }

    const ultDescTxt = inkText(this, leftX + 12, ultBodyY, ultDescClean, {
      size: 12,
      color: '#1f1b16',
      bold: true,
      wrapWidth: width - 24,
      lineSpacing: 2,
      originX: 0,
      originY: 0
    })
    fitTextInHeight(ultDescTxt, ultY + ultH - ultBodyY - 6)
    this.detailContainer.add(ultDescTxt)
  }

  // ==================== 5. 右栏模式 B：五行灵石详页（原位零移动淬炼 + 一键直嵌神兵） ====================

  private triggerInlineGemQuench(gem: Gem, affixIndex: number): void {
    const res = this.equipmentManager.previewReforgeGemAffix(gem.id, affixIndex)
    if (!res.success || !res.oldAffix || !res.newAffix) {
      SoundFX.thud(0.22)
      this.showMessage(res.message)
      return
    }
    const isUpgrade =
      res.oldAffix.stat === res.newAffix.stat && res.newAffix.value > res.oldAffix.value + 0.0001
    if (isUpgrade) {
      SoundFX.chime(0.32, 1.05)
    } else {
      SoundFX.thud(0.26)
    }
    this.pendingGemQuench = {
      gemId: gem.id,
      affixIndex,
      oldAffix: res.oldAffix,
      newAffix: res.newAffix
    }
    this.updateToolbarResourceText()
    this.showGemDetail(gem)
  }

  private acceptPendingGemQuench(gem: Gem): void {
    if (!this.pendingGemQuench || this.pendingGemQuench.gemId !== gem.id) return
    const { affixIndex, newAffix } = this.pendingGemQuench
    this.equipmentManager.applyReforgedGemAffix(gem.id, affixIndex, newAffix)
    this.pendingGemQuench = null
    SoundFX.chime(0.38, 1.12)
    this.showMessage(
      `已替换为：${GEM_STAT_LABELS[newAffix.stat]} +${(newAffix.value * 100).toFixed(1)}%`
    )
    this.refreshListContent(true)
    this.showGemDetail(gem)
  }

  private cancelPendingGemQuench(gem: Gem): void {
    if (!this.pendingGemQuench) return
    this.pendingGemQuench = null
    SoundFX.tick(0.2)
    this.showGemDetail(gem)
  }

  private showGemDetail(gem: Gem): void {
    const pal = WUXING_PALETTE[gem.wuXing]
    const quality = getGemQualityRating(gem)
    const socketLoc = this.equipmentManager.getGemSocketLocation(gem.id)
    const { h, pad, contentW } = this.resetDetailPanelFrame(pal.color)
    if (!this.detailContainer) return

    // ===== Band 1：灵石名号横幅 =====
    const headY = 16
    const headH = 80
    const hG = this.add.graphics()
    hG.fillStyle(0xfcf9f2, 0.98)
    hG.fillRoundedRect(pad, headY, contentW, headH, 6)
    hG.lineStyle(1.1, pal.border, 0.52)
    hG.strokeRoundedRect(pad, headY, contentW, headH, 6)

    hG.fillStyle(pal.fill, 0.6)
    hG.fillRoundedRect(pad + 14, headY + 13, 54, 54, 6)
    hG.lineStyle(1.3, pal.border, 0.85)
    hG.strokeRoundedRect(pad + 14, headY + 13, 54, 54, 6)
    this.detailContainer.add(hG)

    const iconKey = `gem_icon_${gem.wuXing}_${gem.level}`
    if (this.textures.exists(iconKey)) {
      this.detailContainer.add(this.add.image(pad + 41, headY + 40, iconKey).setScale(1.0))
    }

    const rarityLabel = GEM_RARITY_LABELS[gem.level] || `Lv.${gem.level}`
    this.detailContainer.add(
      inkText(this, pad + 82, headY + 27, `${getGemName(gem)}  ·  Lv.${gem.level}`, {
        size: 21,
        variant: 'calligraphy',
        color: gem.level === 5 ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(
        this,
        pad + 82,
        headY + 54,
        `${pal.char}系 · ${rarityLabel}   |   ${quality.label}（${Math.round(quality.avgPercentile * 100)}%）`,
        {
          size: 13,
          color: quality.color,
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )
    )

    const statusStr = socketLoc
      ? `已嵌 ·《${socketLoc.artifactName}》`
      : '闲置 · 可嵌'
    const rightEdge = pad + contentW - 14
    if (gem.level < 5) {
      const dustGain = gem.level * 15
      const salvageBtn = createInkButton(
        this,
        rightEdge - 64,
        headY + 40,
        128,
        28,
        socketLoc ? '已嵌不可分解' : `分解 (+${dustGain}灵砂)`,
        {
          fill: socketLoc ? 0xe5dfd1 : 0xfcf9f2,
          hoverFill: socketLoc ? 0xe5dfd1 : 0xf7e9e4,
          textColor: socketLoc ? InkText.faint : InkText.cinnabar,
          fontSize: 12,
          stroke: socketLoc ? InkColor.inkFaint : InkColor.cinnabar,
          disabled: Boolean(socketLoc),
          onClick: () => {
            this.openSalvageGemConfirmDialog(gem, dustGain)
          }
        }
      )
      this.detailContainer.add(salvageBtn)
      this.detailContainer.add(
        inkText(this, rightEdge - 138, headY + 40, statusStr, {
          size: 12,
          color: socketLoc ? InkText.cinnabar : '#3d362c',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    } else {
      this.detailContainer.add(
        inkText(this, rightEdge, headY + 40, statusStr, {
          size: 12,
          color: socketLoc ? InkText.cinnabar : '#2c5929',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    }

    const affixes = gem.affixes || []
    const curDust = this.equipmentManager.getSpiritDust()

    // ===== Band 2：原位零移动词条淬炼区（点淬炼原位展开对比，「再淬」锁在原位零鼠标移动！） =====
    const secY = 110
    this.detailContainer.add(
      inkText(this, pad, secY + 12, '◆ 灵石双词条 · 原位灵砂淬炼', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(
        this,
        pad + 206,
        secY + 12,
        curDust >= 20 ? `存砂 ${curDust} · 原位连淬保底不降级` : `存砂 ${curDust}（不足20，可分解低阶石或于军需坊购入）`,
        {
          size: 12,
          color: curDust >= 20 ? '#484236' : InkText.cinnabar,
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )
    )
    this.detailContainer.add(
      this.createStyledPillButton(
        pad + contentW - 72,
        secY + 12,
        144,
        25,
        '5×5 灵石鉴·区间 ▸',
        {
          active: false,
          accent: 0x295b7a,
          textHex: '#1d4663',
          fontSize: 12,
          onClick: () => {
            SoundFX.tick(0.22)
            this.showGemCompendiumMatrixDialog()
          }
        }
      )
    )

    const rowStartY = secY + 32
    const rowH = 68
    const rowGap = 8
    const quenchBtnCx = pad + contentW - 60
    const quenchBtnW = 104

    for (let idx = 0; idx < 2; idx++) {
      const ry = rowStartY + idx * (rowH + rowGap)
      const affix = affixes[idx]
      if (!affix) continue

      const isPendingHere = Boolean(
        this.pendingGemQuench &&
          this.pendingGemQuench.gemId === gem.id &&
          this.pendingGemQuench.affixIndex === idx
      )

      if (isPendingHere && this.pendingGemQuench) {
        const { oldAffix, newAffix } = this.pendingGemQuench
        const sameStat = oldAffix.stat === newAffix.stat
        const diff = newAffix.value - oldAffix.value
        const isUpgrade = sameStat && diff > 0.0001
        const isDowngrade = sameStat && diff < -0.0001
        const oldPct = getAffixPercentile(oldAffix)
        const newPct = getAffixPercentile(newAffix)
        const accentCol = isUpgrade ? 0x3b6b38 : InkColor.cinnabar

        const rG = this.add.graphics()
        rG.fillStyle(0xfffaf0, 0.99)
        rG.fillRoundedRect(pad, ry, contentW, rowH, 5)
        rG.lineStyle(1.6, accentCol, 0.9)
        rG.strokeRoundedRect(pad, ry, contentW, rowH, 5)
        rG.fillStyle(accentCol, 0.96)
        rG.fillRoundedRect(pad, ry, 4, rowH, { tl: 5, bl: 5, tr: 0, br: 0 })
        this.detailContainer.add(rG)

        const oldStr = `原 ${GEM_STAT_LABELS[oldAffix.stat]} +${(oldAffix.value * 100).toFixed(1)}%`
        const newStr = `新 ${GEM_STAT_LABELS[newAffix.stat]} +${(newAffix.value * 100).toFixed(1)}%`
        const oldTxt = inkText(this, pad + 16, ry + 21, oldStr, {
          size: 13,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const arrowTxt = inkText(this, Math.round(pad + 16 + oldTxt.width + 8), ry + 21, '→', {
          size: 14,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const newTxt = inkText(
          this,
          Math.round(arrowTxt.x + arrowTxt.width + 8),
          ry + 21,
          newStr,
          {
            size: 14,
            variant: 'body',
            color: isUpgrade ? '#2c5929' : isDowngrade ? '#78520e' : InkText.cinnabar,
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )

        const deltaLabel = sameStat
          ? isUpgrade
            ? `▲ +${(diff * 100).toFixed(1)}%`
            : isDowngrade
              ? `▼ ${(diff * 100).toFixed(1)}%`
              : '持平'
          : `换属性·${Math.round(newPct * 100)}%`
        const deltaColor = isUpgrade ? '#2c5929' : isDowngrade ? '#78520e' : InkText.cinnabar
        const deltaFill = isUpgrade ? 0xe7efe2 : isDowngrade ? 0xf4ecd8 : 0xf6ece8

        const dX = Math.round(newTxt.x + newTxt.width + 8)
        const dTxt = inkText(this, dX + 6, ry + 21, deltaLabel, {
          size: 12,
          color: deltaColor,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const dW = Math.round(dTxt.width + 12)
        const dG = this.add.graphics()
        dG.fillStyle(deltaFill, 0.96)
        dG.fillRoundedRect(dX, ry + 11, dW, 20, 4)
        this.detailContainer.add([oldTxt, arrowTxt, newTxt, dG, dTxt])

        // 底部双点对比进度条（灰圈=原值分位，彩珠=新值分位） + 快捷键指引
        const barX = pad + 16
        const barY = ry + 48
        const barW = 180
        const barG = this.add.graphics()
        barG.fillStyle(InkColor.paperDeep, 1)
        barG.fillRoundedRect(barX, barY - 3.5, barW, 7, 3.5)
        barG.fillStyle(accentCol, 0.85)
        barG.fillRoundedRect(barX, barY - 3.5, Math.max(6, Math.round(barW * newPct)), 7, 3.5)
        // 原值分位标记圈
        const oldDotX = barX + Math.round(barW * oldPct)
        barG.fillStyle(0xfcf9f2, 1)
        barG.fillCircle(oldDotX, barY, 4.5)
        barG.lineStyle(1.4, 0x6b6355, 0.9)
        barG.strokeCircle(oldDotX, barY, 4.5)
        // 新值分位圆珠
        const newDotX = barX + Math.round(barW * newPct)
        barG.fillStyle(accentCol, 1)
        barG.fillCircle(newDotX, barY, 5)
        barG.lineStyle(1.4, 0xfcf9f2, 0.95)
        barG.strokeCircle(newDotX, barY, 5)
        this.detailContainer.add(barG)

        this.detailContainer.add(
          inkText(this, barX + barW + 12, barY, 'Space再淬 · Enter采用 · Esc保留', {
            size: 12,
            color: '#484236',
            bold: false,
            originX: 0,
            originY: 0.5
          })
        )

        // 右侧三键：「保留」「采用」「再淬(20砂)」—— 再淬死锁原位，零鼠标移动连续淬炼！
        const keepBtn = this.createStyledPillButton(
          pad + contentW - 216,
          ry + Math.round(rowH / 2),
          54,
          30,
          '保留',
          {
            active: false,
            accent: InkColor.inkFaint,
            textHex: '#383228',
            fontSize: 12,
            onClick: () => this.cancelPendingGemQuench(gem)
          }
        )
        const applyBtn = this.createStyledPillButton(
          pad + contentW - 150,
          ry + Math.round(rowH / 2),
          64,
          30,
          '采用',
          {
            active: isUpgrade || !sameStat,
            accent: isUpgrade ? 0x2c5929 : InkColor.cinnabar,
            textHex: isUpgrade ? '#2c5929' : InkText.cinnabar,
            fontSize: 12,
            onClick: () => this.acceptPendingGemQuench(gem)
          }
        )
        const rerollBtn = this.createStyledPillButton(
          quenchBtnCx,
          ry + Math.round(rowH / 2),
          quenchBtnW,
          32,
          '再淬 (20砂)',
          {
            active: isDowngrade,
            accent: InkColor.cinnabar,
            textHex: InkText.cinnabar,
            fontSize: 12,
            debounceMs: 110,
            onClick: () => this.triggerInlineGemQuench(gem, idx)
          }
        )
        this.detailContainer.add([keepBtn, applyBtn, rerollBtn])
      } else {
        const pct = getAffixPercentile(affix)
        const isHigh = pct >= 0.8
        const qTag = getGemAffixQualityTag(pct)

        const rG = this.add.graphics()
        rG.fillStyle(0xfcf9f2, 0.98)
        rG.fillRoundedRect(pad, ry, contentW, rowH, 5)
        rG.lineStyle(1.1, isHigh ? InkColor.cinnabar : InkColor.inkFaint, isHigh ? 0.72 : 0.36)
        rG.strokeRoundedRect(pad, ry, contentW, rowH, 5)
        rG.fillStyle(isHigh ? InkColor.cinnabar : pal.color, 0.94)
        rG.fillRoundedRect(pad, ry, 4, rowH, { tl: 5, bl: 5, tr: 0, br: 0 })
        this.detailContainer.add(rG)

        const valStr = `+${(affix.value * 100).toFixed(1)}%`
        const rangeStr = `区间 ${(affix.min * 100).toFixed(1)}% ~ ${(affix.max * 100).toFixed(1)}%`

        const sTxt = inkText(this, pad + 18, ry + 22, `${GEM_STAT_LABELS[affix.stat]}  ${valStr}`, {
          size: 16,
          variant: 'body',
          color: isHigh ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const rTxt = inkText(
          this,
          pad + 18,
          ry + 46,
          `${qTag.text}（${Math.round(pct * 100)}%） · ${rangeStr}`,
          {
            size: 12,
            color: qTag.color,
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )

        drawAffixPercentileBar(
          this,
          this.detailContainer,
          pad + 286,
          ry + 34,
          268,
          8,
          pct,
          qTag.fill
        )

        const reforgeBtn = this.createStyledPillButton(
          quenchBtnCx,
          ry + Math.round(rowH / 2),
          quenchBtnW,
          32,
          '淬炼 (20灵砂)',
          {
            active: false,
            accent: InkColor.cinnabar,
            textHex: InkText.cinnabar,
            fontSize: 12,
            debounceMs: 110,
            onClick: () => this.triggerInlineGemQuench(gem, idx)
          }
        )

        this.detailContainer.add([sTxt, rTxt, reforgeBtn])
      }
    }

    // ===== Band 3：适配本命神兵共鸣速览（内置一键直嵌神兵 + 杜绝孤立标点换行） =====
    const adaptSecY = 302
    this.detailContainer.add(
      inkText(
        this,
        pad,
        adaptSecY + 10,
        `◆ 适配本命神兵 · Lv.${gem.level} 共鸣效果`,
        { size: 14, color: '#1f1b16', bold: true, originX: 0, originY: 0.5 }
      )
    )

    const findTigerByWx = (wx: WuXing) =>
      artifacts.find((a) => TIGER_ARTIFACT_IDS.has(a.id) && a.gemSocket?.requiredWuXing === wx)

    const sameArt = findTigerByWx(gem.wuXing)
    const genTargetWx = WuXingGenerate[gem.wuXing]
    const genPal = WUXING_PALETTE[genTargetWx]
    const genArt = findTigerByWx(genTargetWx)

    const adaptY = adaptSecY + 26
    const adaptH = 166
    const cardGap = 14
    const cardW = Math.floor((contentW - cardGap) / 2) // 357px

    const adaptItems: Array<{
      x: number
      pal: (typeof WUXING_PALETTE)[WuXing]
      slotType: 'same' | 'generating'
      reqStar: number
      slotLabel: string
      artifact: (typeof artifacts)[number] | undefined
      desc: string
    }> = [
      {
        x: pad,
        pal,
        slotType: 'same',
        reqStar: 2,
        slotLabel: `2★ 同源槽 · ${pal.char}系本命`,
        artifact: sameArt,
        desc:
          sameArt?.exclusiveResonance?.sameLevelDescs?.[gem.level] ||
          sameArt?.exclusiveResonance?.sameEffectDesc ||
          '镶嵌于同源槽激活本系神兵专属强化效果。'
      },
      {
        x: pad + cardW + cardGap,
        pal: genPal,
        slotType: 'generating',
        reqStar: 4,
        slotLabel: `4★ 相生槽 · ${pal.char}生${genPal.char}`,
        artifact: genArt,
        desc:
          genArt?.exclusiveResonance?.generatingLevelDescs?.[gem.level] ||
          genArt?.exclusiveResonance?.generatingEffectDesc ||
          '镶嵌于相生槽激活五行相生化学反应质变效果。'
      }
    ]

    adaptItems.forEach((ac) => {
      const cG = this.add.graphics()
      cG.fillStyle(0xfcf9f2, 0.98)
      cG.fillRoundedRect(ac.x, adaptY, cardW, adaptH, 5)
      cG.lineStyle(1.1, ac.pal.border, 0.6)
      cG.strokeRoundedRect(ac.x, adaptY, cardW, adaptH, 5)
      cG.fillStyle(ac.pal.color, 0.94)
      cG.fillRoundedRect(ac.x, adaptY, cardW, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
      this.detailContainer!.add(cG)

      const artName = ac.artifact?.name || '本命神兵'
      const heroName = ac.artifact?.exclusiveResonance?.heroName || '五虎将'
      const ownerHeroId = ac.artifact?.exclusiveResonance?.heroId
      const ownedInst = ac.artifact
        ? this.equipmentManager.getOwnedEquipment().find((e) => e.equipmentId === ac.artifact!.id)
        : undefined
      const isSocketedHere = Boolean(
        ownedInst &&
          socketLoc &&
          socketLoc.artifactInstanceId === ownedInst.instanceId &&
          socketLoc.slotType === ac.slotType
      )

      this.detailContainer!.add(
        inkText(this, ac.x + 12, adaptY + 18, ac.slotLabel, {
          size: 12,
          color: ac.pal.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      this.detailContainer!.add(
        inkText(this, ac.x + 12, adaptY + 39, `《${artName}》 · ${heroName}`, {
          size: 14,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const cleanDesc = this.cleanPanelCopy(ac.desc)
      const chips = this.extractKeyMetricChips(cleanDesc)
      let descTop = adaptY + 56
      if (chips.length > 0) {
        let cx = ac.x + 12
        for (const ch of chips.slice(0, 2)) {
          const ct = inkText(this, 0, adaptY + 64, ch, {
            size: 12,
            color: ac.pal.hex,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
          const cw = Math.round(ct.width + 14)
          if (cx + cw > ac.x + cardW - 12) {
            ct.destroy()
            break
          }
          ct.setX(Math.round(cx + cw / 2))
          const cg = this.add.graphics()
          cg.fillStyle(ac.pal.fill, 0.96)
          cg.fillRoundedRect(cx, adaptY + 54, cw, 20, 4)
          cg.lineStyle(0.9, ac.pal.border, 0.5)
          cg.strokeRoundedRect(cx, adaptY + 54, cw, 20, 4)
          this.detailContainer!.add([cg, ct])
          cx += cw + 6
        }
        descTop = adaptY + 80
      }

      const descObj = inkText(this, ac.x + 12, descTop, cleanDesc, {
        size: 12,
        color: '#1f1b16',
        bold: false,
        wrapWidth: cardW - 24,
        lineSpacing: 2,
        originX: 0,
        originY: 0
      })
      const maxDescH = adaptY + adaptH - 34 - descTop
      if (descObj.height > maxDescH && maxDescH > 16) {
        descObj.setScale(Math.max(0.86, maxDescH / descObj.height))
      }
      this.detailContainer!.add(descObj)

      if (ac.artifact) {
        const footBtnY = adaptY + adaptH - 18
        if (ownedInst) {
          const ownerStar = this.getOwnerHeroStar(ownerHeroId)
          const starReady = ownerStar === undefined || ownerStar >= ac.reqStar
          const slotBtnLabel = isSocketedHere
            ? '✓ 已嵌此槽'
            : !starReady
              ? `需${heroName}${ac.reqStar}★`
              : socketLoc
                ? '移嵌此槽'
                : '直接镶嵌'
          const quickBtn = this.createStyledPillButton(
            ac.x + 62,
            footBtnY,
            100,
            23,
            slotBtnLabel,
            {
              active: !isSocketedHere && starReady,
              accent: isSocketedHere ? 0x2c5929 : starReady ? InkColor.cinnabar : InkColor.inkFaint,
              textHex: isSocketedHere ? '#2c5929' : starReady ? InkText.cinnabar : '#484236',
              fontSize: 12,
              disabled: isSocketedHere,
              onClick: () => {
                const ok = this.equipmentManager.socketGemToArtifact(
                  ownedInst.instanceId,
                  gem.id,
                  ac.slotType,
                  ownerStar
                )
                if (ok) {
                  SoundFX.chime(0.36, 1.08)
                  this.showMessage(`已将 ${getGemName(gem)} 镶嵌至《${artName}》${ac.slotType === 'same' ? '同源槽' : '相生槽'}`)
                  this.refreshListContent(true)
                  this.showGemDetail(gem)
                } else if (typeof ownerStar === 'number') {
                  const gate = EquipmentManager.canSocketSlotByStar(ac.slotType, ownerStar)
                  SoundFX.thud(0.22)
                  this.showMessage(gate.reason || '灵石镶嵌失败')
                }
              }
            }
          )
          this.detailContainer!.add(quickBtn)
        }

        const jumpBtn = this.createStyledPillButton(
          ac.x + cardW - 50,
          footBtnY,
          80,
          23,
          '查看神兵 ▸',
          {
            active: false,
            accent: ac.pal.color,
            textHex: ac.pal.hex,
            fontSize: 12,
            onClick: () => {
              if (ownedInst) {
                SoundFX.tick(0.22)
                this.pendingGemQuench = null
                this.currentTab = 'artifact'
                this.artifactSubTab = 'resonance'
                this.previewGemLevel = gem.level as 1 | 2 | 3 | 4 | 5
                this.selectEquipment(ownedInst, false)
              } else {
                this.showMessage(`尚未铸成《${ac.artifact!.name}》，可前往【蒲元熔炉】查看`)
              }
            }
          }
        )
        this.detailContainer!.add(jumpBtn)
      }
    })

    // ===== Band 4：底部三才升阶快捷条 =====
    const footY = h - 66
    const footH = 52
    const fG = this.add.graphics()
    fG.fillStyle(0xefe9db, 0.92)
    fG.fillRoundedRect(pad, footY, contentW, footH, 5)
    fG.lineStyle(1, 0x9c7b38, 0.45)
    fG.strokeRoundedRect(pad, footY, contentW, footH, 5)
    this.detailContainer.add(fG)

    if (gem.level < 5) {
      const samePoolCount = this.equipmentManager.getGemCountByWuXingAndLevel(
        gem.wuXing,
        gem.level
      )
      const canSynth = samePoolCount >= 3

      this.detailContainer.add(
        inkText(
          this,
          pad + 14,
          footY + 17,
          `◆ 三才炼石升阶（同系 Lv.${gem.level} 库藏：${samePoolCount} / 3 颗）`,
          {
            size: 13,
            color: canSynth ? InkText.cinnabar : '#1f1b16',
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )
      )
      this.detailContainer.add(
        inkText(
          this,
          pad + 14,
          footY + 37,
          canSynth
            ? '已集齐 3 颗同阶灵石，指定当前灵石为主石可 100% 锁定继承其 2 条词条类型！'
            : `再集齐 ${3 - samePoolCount} 颗同系 Lv.${gem.level} 灵石，即可三合一升阶至 Lv.${gem.level + 1}（主石锁词条）。`,
          { size: 12, color: '#383228', bold: false, originX: 0, originY: 0.5 }
        )
      )

      const synthBtn = this.createStyledPillButton(
        pad + contentW - 76,
        footY + Math.round(footH / 2),
        132,
        30,
        canSynth ? '以此为主石升阶 ▸' : '前往三才炼石坊 ▸',
        {
          active: canSynth,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          fontSize: 12,
          onClick: () => {
            SoundFX.stamp(0.28)
            if (canSynth) {
              this.showGemSynthesizeAffixSelectDialog(gem)
            } else {
              this.showGemSynthesisPanel()
            }
          }
        }
      )
      this.detailContainer.add(synthBtn)
    } else {
      this.detailContainer.add(
        inkText(this, pad + 14, footY + 17, '◆ Lv.5 仙玉满阶 · 圣兽法相之钥', {
          size: 13,
          color: '#78520e',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      this.detailContainer.add(
        inkText(
          this,
          pad + 14,
          footY + 37,
          '已达最高品阶，镶嵌于本命神兵【同源槽 + 相生槽】双 Lv.5 即可觉醒 5★ 圣兽终极大招。',
          { size: 12, color: '#383228', bold: false, originX: 0, originY: 0.5 }
        )
      )
      const matBtn = this.createStyledPillButton(
        pad + contentW - 68,
        footY + Math.round(footH / 2),
        118,
        30,
        '查看灵石鉴 5×5 ▸',
        {
          active: false,
          accent: 0x295b7a,
          textHex: '#1d4663',
          fontSize: 12,
          onClick: () => {
            SoundFX.tick(0.22)
            this.showGemCompendiumMatrixDialog()
          }
        }
      )
      this.detailContainer.add(matBtn)
    }
  }

  // ==================== 6. 工坊弹窗委托 ====================

  private showGemSynthesizeAffixSelectDialog(focusGem: Gem): void {
    showGemSynthesizeAffixSelectDialog(this, this.getWorkshopHost(), focusGem)
  }

  private showGemSynthesisPanel(): void {
    showGemSynthesisPanel(this, this.getWorkshopHost(), this.gemWuXingFilter)
  }

  private showPuyuanForgeDialog(initialMode: 'forge' | 'smelt' = 'forge'): void {
    showPuyuanForgeDialog(this, this.getWorkshopHost(), initialMode)
  }

  private showQuartermasterDialog(): void {
    showQuartermasterDialog(this, this.getWorkshopHost())
  }

  private showGemCompendiumMatrixDialog(): void {
    const selectedGem = this.selectedGemId
      ? this.equipmentManager.getGem(this.selectedGemId)
      : undefined
    const initWx: WuXing =
      selectedGem?.wuXing ||
      (this.gemWuXingFilter !== 'all' ? this.gemWuXingFilter : 'wood')
    const initLv = (selectedGem?.level || 5) as 1 | 2 | 3 | 4 | 5
    showGemCompendiumMatrixDialog(this, this.getWorkshopHost(), initWx, initLv)
  }

  private openSalvageGemConfirmDialog(gem: Gem, dustGain: number): void {
    const dialogW = 420
    const dialogH = 196
    let closeAll = () => {}
    const { overlay, panel } = createInkDialog(this, dialogW, dialogH, {
      stroke: InkColor.cinnabar,
      strokeWidth: 2,
      overlayAlpha: 0.46,
      onClose: () => closeAll()
    })
    closeAll = () => {
      overlay.destroy()
      panel.destroy()
    }

    panel.add(
      inkText(this, Math.round(dialogW / 2), 34, '确认分解五行灵石？', {
        size: 18,
        color: InkText.cinnabar,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    const affStr = (gem.affixes || [])
      .map((a) => `${GEM_STAT_LABELS[a.stat] || a.stat} +${(a.value * 100).toFixed(1)}%`)
      .join(' · ')
    panel.add(
      inkText(
        this,
        Math.round(dialogW / 2),
        84,
        `即将永久销毁【Lv.${gem.level} ${getGemName(gem)}】\n${affStr ? `词条：${affStr}\n` : ''}分解后可获得 +${dustGain} 灵砂，操作不可撤销。`,
        {
          size: 13,
          color: InkText.wash,
          bold: true,
          originX: 0.5,
          originY: 0.5,
          wrapWidth: dialogW - 52,
          lineSpacing: 5
        }
      ).setAlign('center')
    )

    panel.add(
      createInkButton(this, Math.round(dialogW / 2 - 74), dialogH - 36, 118, 32, '取消', {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: InkText.strong,
        fontSize: 13,
        stroke: InkColor.inkFaint,
        onClick: closeAll
      })
    )
    panel.add(
      createInkButton(this, Math.round(dialogW / 2 + 74), dialogH - 36, 134, 32, `确认分解 +${dustGain}砂`, {
        fill: InkColor.cinnabar,
        hoverFill: 0xb2362e,
        textColor: '#fbf7ee',
        fontSize: 13,
        stroke: InkColor.cinnabar,
        onClick: () => {
          closeAll()
          const res = this.equipmentManager.salvageGemToDust(gem.id)
          this.showMessage(res.message)
          if (res.success) {
            SoundFX.bowSnap(0.25)
            this.renderToolbar()
            const remain = this.getFilteredGems()
            if (remain.length > 0) this.selectGem(remain[0], true)
            else {
              this.selectedGemId = null
              this.refreshListContent(false)
              this.renderEmptyDetail('该筛选下暂无灵石')
            }
          }
        }
      })
    )
  }

  private showMessage(msg: string): void {
    inkToast(this, msg)
  }

  private autoSave(): void {
    SaveManager.getInstance().saveCurrent()
  }
}
