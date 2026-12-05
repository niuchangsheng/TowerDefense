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
  showArtifactReforgeChoiceDialog,
  showGemStatRangesDialog,
  showReforgeChoiceDialog,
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
  private gemWuXingFilter: WuXing | 'all' = 'all'
  private gemSortMode: GemSortMode = 'level'
  private previewGemLevel: 1 | 2 | 3 | 4 | 5 = 5

  private selectedEquipInstanceId: string | null = null
  private selectedGemId: string | null = null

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
    this.gemWuXingFilter = data?.gemWuXing || 'all'
    this.gemSortMode = 'level'
    this.previewGemLevel = 5
    this.listScrollY = 0
    this.maxScrollY = 0
  }

  create(): void {
    SoundFX.unlock()
    SaveManager.getInstance().ensureSaveInitialized()

    this.events.once('shutdown', () => {
      if (this.wheelHandler) {
        this.input.off('wheel', this.wheelHandler)
        this.wheelHandler = undefined
      }
      if (this.listMaskGfx) {
        this.listMaskGfx.destroy()
        this.listMaskGfx = null
      }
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

    createPageBackButton(this, () => {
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
    })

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

  /**
   * 统一工坊顶栏（y = 92）：左双主翼（本命神兵 / 五行灵石）+ 中资材清册 + 右三工坊入口
   */
  private renderToolbar(): void {
    if (this.toolbarContainer) this.toolbarContainer.destroy()
    this.toolbarContainer = this.add.container(0, 0)
    this.toolbarContainer.setDepth(12)

    const barY = 92
    const rightEdge = this.leftX + EquipmentScene.CONTENT_TOTAL_W

    // ===== 左侧：双主翼（总宽精准对齐左栏 360px） =====
    const allEquip = this.equipmentManager.getOwnedEquipment()
    const artifactCount = allEquip.filter((e) => e.type === 'artifact').length
    const idleWeaponCount = allEquip.filter((e) => e.type === 'weapon' && !e.isEquipped).length
    const gemCount = this.equipmentManager.getOwnedGems().length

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
          this.currentTab = t.key
          this.listScrollY = 0
          SoundFX.bowSnap(0.22)
          this.selectDefaultForCurrentTab()
        }
      })
      this.toolbarContainer!.add(btn)
    })

    // ===== 右侧：四大工坊功能钮（蒲元熔炉 / 军需坊 / 三才升阶 / 灵石鉴） =====
    const forgeLabel = idleWeaponCount > 0 ? `蒲元熔炉·熔${idleWeaponCount}` : '蒲元熔炉'
    const forgeW = idleWeaponCount > 0 ? 116 : 94
    const actions: Array<{
      label: string
      w: number
      primary?: boolean
      accent: number
      textHex: string
      onClick: () => void
    }> = [
      {
        label: forgeLabel,
        w: forgeW,
        primary: true,
        accent: 0x8f6b18,
        textHex: '#fbf7ee',
        onClick: () => this.showPuyuanForgeDialog()
      },
      {
        label: '军需坊',
        w: 76,
        accent: 0x2c5929,
        textHex: '#2c5929',
        onClick: () => this.showQuartermasterDialog()
      },
      {
        label: '三才升阶',
        w: 84,
        accent: InkColor.cinnabar,
        textHex: InkText.cinnabar,
        onClick: () => this.showGemSynthesisPanel()
      },
      {
        label: '灵石鉴',
        w: 72,
        accent: 0x295b7a,
        textHex: '#1d4663',
        onClick: () => this.showGemCompendiumMatrixDialog()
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
        onClick: () => {
          SoundFX.stamp(0.28)
          act.onClick()
        }
      })
      this.toolbarContainer!.add(btn)
      rightCursor -= act.w + 8
    })

    // ===== 中间：工坊资材清册（军饷金币 + 百炼玄铁 + 宿命主材 + 五行灵砂） =====
    const gold = SaveManager.getInstance().getGold()
    const iron = this.equipmentManager.getRefinedIron()
    const matCount = this.equipmentManager.getTotalDivineMaterialsCount()
    const dust = this.equipmentManager.getSpiritDust()

    const resLeft = this.detailX
    const resRight = rightCursor - 10
    const resW = Math.max(260, resRight - resLeft)
    const resG = this.add.graphics()
    resG.fillStyle(0xfaf6ec, 0.96)
    resG.fillRoundedRect(resLeft, barY - 16, resW, 32, 5)
    resG.lineStyle(1, InkColor.inkFaint, 0.36)
    resG.strokeRoundedRect(resLeft, barY - 16, resW, 32, 5)
    this.toolbarContainer.add(resG)

    const items = [
      { dot: 0xa0782f, label: `金 ${gold}`, color: '#78520e' },
      { dot: 0x454d54, label: `铁 ${iron}`, color: '#1f1b16' },
      { dot: 0x9e2a22, label: `材 ${matCount}`, color: matCount > 0 ? InkText.cinnabar : '#484236' },
      { dot: 0x295b7a, label: `砂 ${dust}`, color: '#1d4663' }
    ]

    const cellW = Math.floor(resW / items.length)
    items.forEach((it, idx) => {
      const cellCx = Math.round(resLeft + idx * cellW + cellW / 2)
      if (idx > 0) {
        resG.lineStyle(1, InkColor.inkFaint, 0.2)
        resG.lineBetween(resLeft + idx * cellW, barY - 8, resLeft + idx * cellW, barY + 8)
      }
      const txt = inkText(this, cellCx + 5, barY, it.label, {
        size: 13,
        color: it.color,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      resG.fillStyle(it.dot, 0.94)
      resG.fillCircle(Math.round(cellCx - txt.width / 2 - 4), barY, 3.2)
      this.toolbarContainer!.add(txt)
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
        bg.lineStyle(1.1, 0xf8f3e6, 0.55)
        bg.strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 3.5)
      } else {
        bg.fillStyle(hovered ? 0xfffdf8 : 0xfaf6ec, 0.96)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, hovered ? opts.accent : InkColor.inkFaint, hovered ? 0.9 : 0.44)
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

    const padX = 10
    let cursorY = 8

    if (this.currentTab === 'artifact') {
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
      SoundFX.bowSnap(0.2)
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
    if (isSwitching && equip.type === 'artifact') {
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

    // 2. 水墨星盘器灵展台（140×140 大尺寸神兵居中悬浮）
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

    // 八卦方位微刻度
    pedG.lineStyle(1.1, samePal.border, 0.45)
    for (let i = 0; i < 8; i++) {
      const rad = Phaser.Math.DegToRad(i * 45)
      pedG.lineBetween(
        stageCx + Math.cos(rad) * (pedR - 6),
        pedCy + Math.sin(rad) * (pedR - 6),
        stageCx + Math.cos(rad) * (pedR + 3),
        pedCy + Math.sin(rad) * (pedR + 3)
      )
    }

    // 三才连线：器灵底座 → 左2★同源槽 / 右4★相生槽
    const slotW = 140
    const slotH = 128
    const slotGap = 12
    const slotY = 274
    const leftSlotX = stageLeft
    const rightSlotX = stageLeft + slotW + slotGap
    const leftSlotCx = Math.round(leftSlotX + slotW / 2)
    const rightSlotCx = Math.round(rightSlotX + slotW / 2)

    pedG.lineStyle(sameGem ? 1.8 : 1.1, sameGem ? samePal.color : InkColor.inkFaint, sameGem ? 0.8 : 0.35)
    pedG.lineBetween(stageCx - 24, pedCy + pedR - 6, leftSlotCx, slotY)
    pedG.lineStyle(generatingGem ? 1.8 : 1.1, generatingGem ? synPal.color : InkColor.inkFaint, generatingGem ? 0.8 : 0.35)
    pedG.lineBetween(stageCx + 24, pedCy + pedR - 6, rightSlotCx, slotY)
    this.detailContainer.add(pedG)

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
      this.detailContainer.add(
        this.add.image(stageCx, pedCy, detail.image).setDisplaySize(iconFrameSize, iconFrameSize)
      )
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

    // 3. 双交互宝石嵌槽（支持直接在工坊点击镶嵌 / 更换 / 卸下！）
    const socketDefs: Array<{
      x: number
      slotType: 'same' | 'generating'
      reqStar: number
      pal: typeof samePal
      wx: WuXing
      title: string
      gem: Gem | null
    }> = [
      {
        x: leftSlotX,
        slotType: 'same',
        reqStar: 2,
        pal: samePal,
        wx: allowedWx.same,
        title: `2★ 同源(${samePal.char})`,
        gem: sameGem
      },
      {
        x: rightSlotX,
        slotType: 'generating',
        reqStar: 4,
        pal: synPal,
        wx: allowedWx.generating,
        title: `4★ 相生(${synPal.char})`,
        gem: generatingGem
      }
    ]

    socketDefs.forEach((sd) => {
      const sc = this.add.container(sd.x, slotY)
      const isStarReady = ownerStar === undefined || ownerStar >= sd.reqStar
      const sG = this.add.graphics()
      const drawSocket = (hovered: boolean) => {
        sG.clear()
        sG.fillStyle(hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
        sG.fillRoundedRect(0, 0, slotW, slotH, 6)
        sG.lineStyle(
          hovered ? 1.8 : sd.gem ? 1.4 : 1.1,
          hovered ? InkColor.cinnabar : sd.gem ? sd.pal.border : InkColor.inkFaint,
          hovered ? 0.95 : sd.gem ? 0.85 : 0.42
        )
        sG.strokeRoundedRect(0, 0, slotW, slotH, 6)
        sG.fillStyle(sd.pal.color, sd.gem ? 0.94 : 0.55)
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
      sc.add(
        inkText(
          this,
          slotW - 8,
          17,
          sd.gem ? `Lv.${sd.gem.level}` : isStarReady ? '可嵌' : `需${sd.reqStar}★`,
          {
            size: 12,
            color: sd.gem ? InkText.cinnabar : isStarReady ? '#2c5929' : '#78520e',
            bold: true,
            originX: 1,
            originY: 0.5
          }
        )
      )

      const cx = Math.round(slotW / 2)
      if (sd.gem) {
        const iconKey = `gem_icon_${sd.gem.wuXing}_${sd.gem.level}`
        if (this.textures.exists(iconKey)) {
          sc.add(this.add.image(cx, 56, iconKey).setScale(0.76))
        }
        sc.add(
          inkText(this, cx, 88, getGemName(sd.gem), {
            size: 13,
            color: '#1f1b16',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      } else {
        const ringG = this.add.graphics()
        ringG.lineStyle(1.4, sd.pal.border, 0.65)
        ringG.strokeCircle(cx, 58, 18)
        ringG.lineStyle(1.8, sd.pal.color, 0.85)
        ringG.lineBetween(cx - 6, 58, cx + 6, 58)
        ringG.lineBetween(cx, 52, cx, 64)
        sc.add(ringG)
        sc.add(
          inkText(this, cx, 88, `嵌${sd.pal.char}系灵石`, {
            size: 12,
            color: sd.pal.hex,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      // 底部状态行：有石时常态直接展示首条词条价值，悬停再浮现「换石 / 卸下」操作提示（去重复噪音）
      const defaultCueStr = sd.gem
        ? sd.gem.affixes?.[0]
          ? `${GEM_STAT_LABELS[sd.gem.affixes[0].stat]} +${(sd.gem.affixes[0].value * 100).toFixed(1)}%`
          : '已激活共鸣'
        : '＋ 镶嵌灵石'
      const cueBg = this.add.graphics()
      const drawCue = (hovered: boolean) => {
        cueBg.clear()
        cueBg.fillStyle(hovered ? InkColor.cinnabar : 0xf1ece0, hovered ? 0.94 : 0.95)
        cueBg.fillRoundedRect(6, slotH - 25, slotW - 12, 19, 3)
      }
      drawCue(false)
      const cueTxt = inkText(this, cx, slotH - 15, defaultCueStr, {
        size: 12,
        color: sd.gem ? '#2c5929' : sd.pal.hex,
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
        cueTxt.setText(sd.gem ? '换石 / 卸下' : '选择灵石')
        cueTxt.setColor('#fbf7ee')
      })
      hit.on('pointerout', () => {
        drawSocket(false)
        drawCue(false)
        cueTxt.setText(defaultCueStr)
        cueTxt.setColor(sd.gem ? '#2c5929' : sd.pal.hex)
      })
      hit.on('pointerdown', () => {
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

    // 4. 觉醒里程碑条（器灵 → 同源 → 相生 → 法相）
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
      { label: '器灵', active: evo.isExclusiveOwnerEquipped },
      { label: '同源', active: Boolean(sameGem) },
      { label: '相生', active: Boolean(generatingGem) },
      { label: '法相', active: evo.hasDualLv5Ultimate }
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
      }
      mG.fillStyle(m.active ? InkColor.cinnabar : 0xf4efe4, 1)
      mG.fillCircle(mx, dotY, 6)
      mG.lineStyle(1.4, m.active ? InkColor.cinnabar : 0x8f8572, 1)
      mG.strokeCircle(mx, dotY, 6)

      this.detailContainer!.add(
        inkText(this, mx, dotY + 19, m.label, {
          size: 12,
          color: m.active ? InkText.cinnabar : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    })
    this.detailContainer.add(mG)

    // 5. 底部直达武将页按钮
    if (heroId) {
      const goHeroLabel =
        ownerStar !== undefined
          ? `前往${exclusiveName}页（${ownerStar}★）佩带 / 升星 ▸`
          : `前往${exclusiveName}页佩带 ▸`
      this.detailContainer.add(
        this.createStyledPillButton(stageCx, h - 34, stageW, 34, goHeroLabel, {
          active: false,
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
          SoundFX.bowSnap(0.2)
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
   * 右子页一：五大基础属性洗练（极简账册流：色彩直观表品相，自动高亮最低分位「建议洗」）
   */
  private renderArtifactStatsSubTab(
    equip: EquipmentInstance,
    leftX: number,
    width: number,
    startY: number
  ): void {
    if (!this.detailContainer) return

    this.detailContainer.add(
      inkText(this, leftX + 2, startY + 10, '◆ 基础属性洗练', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(this, leftX + width - 2, startY + 10, '每次 10 百炼铁', {
        size: 12,
        color: '#78520e',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const statAffixes = this.equipmentManager.ensureArtifactStatAffixes(equip)
    // 自动定位短板词条（百分位最低且未达 80% 极品线者，给一枚轻量朱砂「建议洗」决策提示）
    let weakestIdx = -1
    let weakestPct = 0.8
    statAffixes.forEach((af, i) => {
      const p = getAffixPercentile(af)
      if (p < weakestPct) {
        weakestPct = p
        weakestIdx = i
      }
    })

    // 统一账册底板（去 5 层套娃卡片框，改为 5 行疏朗分割流）
    const ledgerTop = startY + 26
    const rowH = 88
    const ledgerH = rowH * statAffixes.length
    const ledgerG = this.add.graphics()
    ledgerG.fillStyle(0xfcf9f2, 0.98)
    ledgerG.fillRoundedRect(leftX, ledgerTop, width, ledgerH, 6)
    ledgerG.lineStyle(1.1, InkColor.inkFaint, 0.42)
    ledgerG.strokeRoundedRect(leftX, ledgerTop, width, ledgerH, 6)
    this.detailContainer.add(ledgerG)

    statAffixes.forEach((affix, idx) => {
      const ry = ledgerTop + idx * rowH
      const pct = getAffixPercentile(affix)
      const isHigh = pct >= 0.85
      const isWeakest = idx === weakestIdx
      const qualityTag = getGemAffixQualityTag(pct)

      if (idx > 0) {
        ledgerG.lineStyle(1, InkColor.inkFaint, 0.2)
        ledgerG.lineBetween(leftX + 14, ry, leftX + width - 14, ry)
      }
      if (isWeakest) {
        ledgerG.fillStyle(0xfcf3ea, 0.85)
        ledgerG.fillRect(leftX + 1, ry + 1, width - 2, rowH - 2)
      }
      ledgerG.fillStyle(qualityTag.fill, 0.92)
      ledgerG.fillRoundedRect(leftX + 1, ry + 12, 3.5, rowH - 24, 2)

      const valStr = `+${(affix.value * 100).toFixed(1)}%`
      const rangeStr = `${(affix.min * 100).toFixed(0)}%~${(affix.max * 100).toFixed(0)}%`

      const statNameTxt = inkText(this, leftX + 16, ry + 28, GEM_STAT_LABELS[affix.stat], {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const statValTxt = inkText(this, leftX + 94, ry + 28, valStr, {
        size: 18,
        variant: 'body',
        color: isHigh ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })

      // 仅对决策关键状态打标（极品满 Roll 或 最低短板「建议洗」），绝不重复印 5 遍“中品·尚可”
      if (isWeakest) {
        const badgeX = Math.round(leftX + 178)
        const bG = this.add.graphics()
        bG.fillStyle(InkColor.cinnabar, 0.94)
        bG.fillRoundedRect(badgeX, ry + 18, 52, 20, 4)
        const bT = inkText(this, badgeX + 26, ry + 28, '建议洗', {
          size: 12,
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        this.detailContainer!.add([bG, bT])
      } else if (isHigh) {
        const badgeX = Math.round(leftX + 178)
        const bG = this.add.graphics()
        bG.fillStyle(0xf2ebd8, 0.98)
        bG.fillRoundedRect(badgeX, ry + 18, 44, 20, 4)
        bG.lineStyle(1, 0xa88228, 0.85)
        bG.strokeRoundedRect(badgeX, ry + 18, 44, 20, 4)
        const bT = inkText(this, badgeX + 22, ry + 28, '极品', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        this.detailContainer!.add([bG, bT])
      }

      drawAffixPercentileBar(
        this,
        this.detailContainer!,
        leftX + 16,
        ry + 60,
        214,
        8,
        pct,
        qualityTag.fill
      )
      const rangeTxt = inkText(this, leftX + 240, ry + 60, rangeStr, {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const reforgeBtn = this.createStyledPillButton(
        leftX + width - 48,
        ry + Math.round(rowH / 2),
        72,
        32,
        '洗练',
        {
          active: isWeakest,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          fontSize: 13,
          onClick: () => {
            const res = this.equipmentManager.previewReforgeArtifactStat(equip.instanceId, idx)
            if (!res.success || !res.oldAffix || !res.newAffix) {
              this.showMessage(res.message)
              return
            }
            SoundFX.thud(0.35)
            this.renderToolbar()
            this.showArtifactReforgeChoiceDialog(equip, idx, res.oldAffix, res.newAffix)
          }
        }
      )

      this.detailContainer!.add([statNameTxt, statValTxt, rangeTxt, reforgeBtn])
    })
  }

  /**
   * 右子页二：进化战法 + Lv.1~5 双槽共鸣 + 5★ 圣兽大招（关键数值芯片前置，一扫即懂）
   */
  private renderArtifactResonanceSubTab(
    equip: EquipmentInstance,
    detail: any,
    samePal: (typeof WUXING_PALETTE)[WuXing],
    synPal: (typeof WUXING_PALETTE)[WuXing],
    sameGem: Gem | null,
    generatingGem: Gem | null,
    leftX: number,
    width: number,
    startY: number,
    bottomY: number
  ): void {
    if (!this.detailContainer) return
    const resCfg = detail.exclusiveResonance
    const lv = this.previewGemLevel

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
        const t = inkText(this, 0, y + 10, label, {
          size: 12,
          color: textHex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const wChip = Math.round(t.width + 14)
        if (cx + wChip > maxRight) {
          t.destroy()
          break
        }
        t.setX(Math.round(cx + wChip / 2))
        const g = this.add.graphics()
        g.fillStyle(fillHex, 0.96)
        g.fillRoundedRect(cx, y, wChip, 20, 4)
        g.lineStyle(0.9, accentColor, 0.55)
        g.strokeRoundedRect(cx, y, wChip, 20, 4)
        this.detailContainer!.add([g, t])
        cx += wChip + 6
      }
      return y + 25
    }

    const fitTextInHeight = (txt: Phaser.GameObjects.Text, maxH: number): void => {
      if (txt.height > maxH && maxH > 16) {
        const ratio = Math.max(0.84, maxH / txt.height)
        txt.setScale(ratio)
      }
    }

    // 1. 神兵进化战法卡（数值芯片前置 + 精炼正句）
    const skillH = 114
    const sG = this.add.graphics()
    sG.fillStyle(0xfcf9f2, 0.98)
    sG.fillRoundedRect(leftX, startY, width, skillH, 6)
    sG.lineStyle(1.1, InkColor.cinnabar, 0.52)
    sG.strokeRoundedRect(leftX, startY, width, skillH, 6)
    sG.fillStyle(InkColor.cinnabar, 0.94)
    sG.fillRoundedRect(leftX, startY, 4, skillH, { tl: 6, bl: 6, tr: 0, br: 0 })
    this.detailContainer.add(sG)

    const skillName = resCfg?.hiddenSkillName || '《本命神兵技》'
    const skillDesc =
      resCfg?.evolvedSkillDesc || detail.description || '佩带后强化本命主动战法形态与威力'
    this.detailContainer.add(
      inkText(this, leftX + 14, startY + 15, `◆ 进化战法 · ${skillName}`, {
        size: 13,
        color: InkText.cinnabar,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    const skillChips = this.extractKeyMetricChips(skillDesc)
    const skillDescY = renderChipsRow(
      leftX + 14,
      startY + 27,
      leftX + width - 12,
      skillChips,
      InkColor.cinnabar,
      InkText.cinnabar,
      0xf7ebe7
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

    // 2. Lv.1 ~ Lv.5 阶位游标栏
    const barY = startY + skillH + 18
    this.detailContainer.add(
      inkText(this, leftX + 2, barY, '◆ 共鸣阶位', {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const lvBtnW = 46
    const lvGap = 5
    const lvStartX = leftX + width - (5 * lvBtnW + 4 * lvGap)
    for (let tier = 1; tier <= 5; tier++) {
      const isCur = tier === lv
      const bx = Math.round(lvStartX + (tier - 1) * (lvBtnW + lvGap) + lvBtnW / 2)
      const lvBtn = this.createStyledPillButton(bx, barY, lvBtnW, 26, `Lv.${tier}`, {
        active: isCur,
        accent: InkColor.cinnabar,
        textHex: '#1f1b16',
        fontSize: 12,
        onClick: () => {
          if (this.previewGemLevel !== tier) {
            this.previewGemLevel = tier as 1 | 2 | 3 | 4 | 5
            SoundFX.bowSnap(0.22)
            this.renderArtifactShowcaseAndTabs(equip, detail)
          }
        }
      })
      this.detailContainer.add(lvBtn)
    }

    // 3. 双槽共鸣单阶直读卡片（数值芯片前置 + 精简说明）
    const sameDesc = (
      resCfg?.sameLevelDescs?.[lv] ||
      this.highlightPreviewTierInDesc(
        resCfg?.sameEffectDesc || '强化本系基础元素状态持续与威力',
        lv
      )
    )
      .replace(/^Lv\.\d+\s*[^：:]+[：:]\s*/, '')
      .trim()
    const synDesc = (
      resCfg?.generatingLevelDescs?.[lv] ||
      this.highlightPreviewTierInDesc(
        resCfg?.generatingEffectDesc || '强化跨属性五行相生反应机制',
        lv
      )
    )
      .replace(/^Lv\.\d+\s*[^：:]+[：:]\s*/, '')
      .trim()

    const slots = [
      {
        pal: samePal,
        title: `2★ 同源 · ${(resCfg?.sameEffectTitle || '同源强化').replace(/^【|】$/g, '')}`,
        status: sameGem ? `已嵌 Lv.${sameGem.level}` : `预览 Lv.${lv}`,
        socketed: Boolean(sameGem),
        desc: sameDesc
      },
      {
        pal: synPal,
        title: `4★ 相生 · ${(resCfg?.generatingEffectTitle || '相生质变').replace(/^【|】$/g, '')}`,
        status: generatingGem ? `已嵌 Lv.${generatingGem.level}` : `预览 Lv.${lv}`,
        socketed: Boolean(generatingGem),
        desc: synDesc
      }
    ]

    const slotStartY = barY + 19
    const slotH = 104
    const slotGap = 9
    slots.forEach((sl, idx) => {
      const sy = slotStartY + idx * (slotH + slotGap)
      const cG = this.add.graphics()
      cG.fillStyle(0xfcf9f2, 0.98)
      cG.fillRoundedRect(leftX, sy, width, slotH, 6)
      cG.lineStyle(1.1, sl.pal.border, 0.62)
      cG.strokeRoundedRect(leftX, sy, width, slotH, 6)
      cG.fillStyle(sl.pal.color, 0.94)
      cG.fillRoundedRect(leftX, sy, 4, slotH, { tl: 6, bl: 6, tr: 0, br: 0 })
      this.detailContainer!.add(cG)

      this.detailContainer!.add(
        inkText(this, leftX + 14, sy + 17, sl.title, {
          size: 13,
          color: sl.pal.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      this.detailContainer!.add(
        inkText(this, leftX + width - 12, sy + 17, sl.status, {
          size: 12,
          color: sl.socketed ? InkText.cinnabar : '#484236',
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

    // 4. 底部：5★ 圣兽终极大招金朱宝匣
    const ultY = slotStartY + 2 * (slotH + slotGap)
    const ultH = Math.max(112, bottomY - ultY)
    const isLv5Active = lv === 5

    const uG = this.add.graphics()
    uG.fillStyle(isLv5Active ? 0xf8f0dc : 0xf4efe4, 0.98)
    uG.fillRoundedRect(leftX, ultY, width, ultH, 6)
    uG.lineStyle(
      isLv5Active ? 1.8 : 1.1,
      isLv5Active ? 0xa88228 : InkColor.inkFaint,
      isLv5Active ? 0.95 : 0.48
    )
    uG.strokeRoundedRect(leftX, ultY, width, ultH, 6)
    uG.fillStyle(isLv5Active ? InkColor.cinnabar : 0xe5ddca, 0.96)
    uG.fillRoundedRect(leftX + 1, ultY + 1, width - 2, 28, { tl: 5, tr: 5, bl: 0, br: 0 })
    this.detailContainer.add(uG)

    const ultName = resCfg?.ultimateName || resCfg?.hiddenSkillName || '《圣兽法相》'
    this.detailContainer.add(
      inkText(this, leftX + 12, ultY + 15, `◆ 5★ 终极大招 · ${ultName}`, {
        size: 13,
        color: isLv5Active ? '#fbf7ee' : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(
        this,
        leftX + width - 12,
        ultY + 15,
        isLv5Active ? '双 Lv.5 觉醒' : '双槽 Lv.5 解锁',
        {
          size: 12,
          color: isLv5Active ? '#f7dfa0' : InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
    )

    const ultDescClean = (resCfg?.ultimateDesc || '召唤五行圣兽法相降临战场')
      .replace(/^🐉?\s*【[^】]+】\s*/, '')
      .trim()
    const ultDescTxt = inkText(this, leftX + 12, ultY + 34, ultDescClean, {
      size: 12,
      color: '#1f1b16',
      bold: true,
      wrapWidth: width - 24,
      lineSpacing: 2,
      originX: 0,
      originY: 0
    })
    fitTextInHeight(ultDescTxt, ultH - 40)
    this.detailContainer.add(ultDescTxt)
  }

  // ==================== 5. 右栏模式 B：五行灵石详页（彻底去重，聚焦淬炼与共鸣） ====================

  private showGemDetail(gem: Gem): void {
    const pal = WUXING_PALETTE[gem.wuXing]
    const quality = getGemQualityRating(gem)
    const socketLoc = this.equipmentManager.getGemSocketLocation(gem.id)
    const { h, pad, contentW } = this.resetDetailPanelFrame(pal.color)
    if (!this.detailContainer) return

    // ===== Band 1：灵石名号横幅（删掉下方 100% 重复的「灵石总属性」横条） =====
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
        `${pal.char}系 · ${rarityLabel}   |   ${quality.label}`,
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

    // ===== Band 2：词条淬炼区（顺势上移，更充裕呼吸留白） =====
    const secY = 112
    this.detailContainer.add(
      inkText(this, pad, secY + 12, '◆ 灵石双词条 · 灵砂淬炼', {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      this.createStyledPillButton(
        pad + contentW - 72,
        secY + 12,
        144,
        26,
        'Lv.1~5 属性区间表 ▸',
        {
          active: false,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          fontSize: 12,
          onClick: () => {
            SoundFX.bowSnap(0.2)
            this.showGemStatRangesDialog(gem)
          }
        }
      )
    )

    const rowStartY = secY + 34
    const rowH = 66
    const rowGap = 8
    for (let idx = 0; idx < 2; idx++) {
      const ry = rowStartY + idx * (rowH + rowGap)
      const affix = affixes[idx]
      if (!affix) continue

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
      const rTxt = inkText(this, pad + 18, ry + 45, `${qTag.text} · ${rangeStr}`, {
        size: 12,
        color: qTag.color,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      drawAffixPercentileBar(
        this,
        this.detailContainer,
        pad + 266,
        ry + 33,
        280,
        8,
        pct,
        qTag.fill
      )

      const reforgeBtn = this.createStyledPillButton(
        pad + contentW - 66,
        ry + Math.round(rowH / 2),
        112,
        30,
        '淬炼 (20灵砂)',
        {
          active: false,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          fontSize: 12,
          onClick: () => {
            const res = this.equipmentManager.previewReforgeGemAffix(gem.id, idx)
            if (!res.success || !res.oldAffix || !res.newAffix) {
              this.showMessage(res.message)
              return
            }
            SoundFX.thud(0.35)
            this.renderToolbar()
            this.showReforgeChoiceDialog(gem, idx, res.oldAffix, res.newAffix)
          }
        }
      )

      this.detailContainer.add([sTxt, rTxt, reforgeBtn])
    }

    // ===== Band 3：适配本命神兵共鸣速览（关键数值芯片前置 + 零前缀噪音） =====
    const adaptSecY = 304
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
    const adaptH = 160
    const cardGap = 14
    const cardW = Math.floor((contentW - cardGap) / 2) // 357px

    const adaptItems = [
      {
        x: pad,
        pal,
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

      const cleanDesc = ac.desc
        .replace(/\n/g, ' ')
        .replace(/^Lv\.\d+\s*[^：:]+[：:]\s*/, '')
        .trim()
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

      this.detailContainer!.add(
        inkText(this, ac.x + 12, descTop, cleanDesc, {
          size: 12,
          color: '#1f1b16',
          bold: false,
          wrapWidth: cardW - 24,
          lineSpacing: 3,
          originX: 0,
          originY: 0
        })
      )

      if (ac.artifact) {
        const jumpBtn = this.createStyledPillButton(
          ac.x + cardW - 48,
          adaptY + 22,
          80,
          24,
          '查看神兵 ▸',
          {
            active: false,
            accent: ac.pal.color,
            textHex: ac.pal.hex,
            fontSize: 12,
            onClick: () => {
              const inst = this.equipmentManager
                .getOwnedEquipment()
                .find((e) => e.equipmentId === ac.artifact!.id)
              if (inst) {
                SoundFX.bowSnap(0.22)
                this.currentTab = 'artifact'
                this.artifactSubTab = 'resonance'
                this.previewGemLevel = gem.level as 1 | 2 | 3 | 4 | 5
                this.selectEquipment(inst, false)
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
            SoundFX.bowSnap(0.22)
            this.showGemCompendiumMatrixDialog()
          }
        }
      )
      this.detailContainer.add(matBtn)
    }
  }

  // ==================== 6. 工坊弹窗委托 ====================

  private showArtifactReforgeChoiceDialog(
    equip: EquipmentInstance,
    statIndex: number,
    oldAffix: GemAffix,
    newAffix: GemAffix
  ): void {
    showArtifactReforgeChoiceDialog(
      this,
      this.getWorkshopHost(),
      equip,
      statIndex,
      oldAffix,
      newAffix
    )
  }

  private showGemStatRangesDialog(gem: Gem): void {
    showGemStatRangesDialog(this, gem)
  }

  private showReforgeChoiceDialog(
    gem: Gem,
    affixIndex: number,
    oldAffix: GemAffix,
    newAffix: GemAffix
  ): void {
    showReforgeChoiceDialog(this, this.getWorkshopHost(), gem, affixIndex, oldAffix, newAffix)
  }

  private showGemSynthesizeAffixSelectDialog(focusGem: Gem): void {
    showGemSynthesizeAffixSelectDialog(this, this.getWorkshopHost(), focusGem)
  }

  private showGemSynthesisPanel(): void {
    showGemSynthesisPanel(this, this.getWorkshopHost(), this.gemWuXingFilter)
  }

  private showPuyuanForgeDialog(): void {
    showPuyuanForgeDialog(this, this.getWorkshopHost())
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
