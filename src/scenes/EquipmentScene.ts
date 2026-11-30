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
  RarityNames,
  Rarity,
  Gem,
  GemAffix,
  GemStatType,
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
  INK_RARITY,
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  createPageBackButton,
  inkToast,
  getGemAffixQualityTag,
  drawAffixPercentileBar
} from '@/ui/InkTheme'
import {
  EquipmentWorkshopHost,
  showArtifactReforgeChoiceDialog,
  showGemStatRangesDialog,
  showReforgeChoiceDialog,
  showGemSynthesizeAffixSelectDialog,
  showGemSynthesisPanel,
  showPuyuanForgeDialog,
  showGemCompendiumMatrixDialog
} from '@/ui/equipment'

export interface EquipmentSceneInitData {
  returnScene?: string
  returnHeroId?: string
  tab?: 'artifact' | 'weapon' | 'gem'
  targetHeroId?: string
  openForge?: boolean
  openSynthesis?: boolean
  gemWuXing?: WuXing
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
 * 【神兵灵石】工坊场景（宋明水墨长卷版）
 *
 * UED 核心设计：
 * 1. 居中宋画卷首题眉（兵 · 神兵灵石）+ 统一 `y = 92` 顶栏（左三翼页签 / 中资材清册 / 右三工坊入口）；
 * 2. 左侧名录卷：置顶固定子栏（灵石五行顺时针速筛不随滚轮滚走）+ 水墨滚动条滑块 + 切换选中保留滚动位置；
 * 3. 神兵详页：名兵画卷横幅 + 清晰五大基础洗练 + 单阶直读的 Lv.1~Lv.5 双槽灵石预览 + 5★圣兽终极大招宝匣；
 * 4. 灵石详页：彻底填补原下半屏留白，新增【2★同源 / 4★相生适配神兵共鸣速览】与【三才升阶快捷条】。
 */
export default class EquipmentScene extends Phaser.Scene {
  private static readonly CONTENT_TOTAL_W = 1148
  private static readonly LEFT_W = 360
  private static readonly COL_GAP = 16
  private static readonly DETAIL_W = 772 // 360 + 16 + 772 = 1148
  private static readonly TOP_Y = 122
  private static readonly BODY_H = 576
  private static readonly SUBBAR_H = 42

  private static readonly EQUIP_CARD_W = 332
  private static readonly ARTIFACT_CARD_H = 76
  private static readonly WEAPON_CARD_H = 64
  private static readonly GEM_COLS = 3
  private static readonly GEM_W = 106
  private static readonly GEM_H = 82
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
  private listViewport = { x: 66, y: 168, w: 360, h: 522 }

  private returnScene: string = 'TitleScene'
  private returnHeroId?: string
  private targetHeroId?: string
  private pendingOpenForge: boolean = false
  private pendingOpenSynthesis: boolean = false

  private currentTab: 'artifact' | 'weapon' | 'gem' = 'artifact'
  private gemWuXingFilter: WuXing | 'all' = 'all'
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
    this.pendingOpenForge = Boolean(data?.openForge)
    this.pendingOpenSynthesis = Boolean(data?.openSynthesis)
    this.currentTab = data?.tab || 'artifact'
    this.gemWuXingFilter = data?.gemWuXing || 'all'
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
    })

    const width = this.cameras.main.width
    const height = this.cameras.main.height
    this.leftX = Math.round((width - EquipmentScene.CONTENT_TOTAL_W) / 2)
    this.detailX = this.leftX + EquipmentScene.LEFT_W + EquipmentScene.COL_GAP

    // 1. 宋画宣纸长卷底景 + 边缘微晕
    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2027,
      includeAccents: true
    })
    this.createScrollFrame(width, height)

    // 2. 初始化灵石图标纹理
    GemIconRenderer.init(this)

    // 3. 卷首题眉 + 统一工坊顶栏
    this.createHeader(width)
    this.renderToolbar()

    // 4. 左侧名录卷壳 + 右侧详情容器
    this.buildLeftShell(height)
    this.detailContainer = this.add.container(this.detailX, EquipmentScene.TOP_Y)
    this.detailContainer.setDepth(10)

    // 5. 返回按钮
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

    // 6. 默认选中项
    this.selectDefaultForCurrentTab()

    // 7. 外部直达弹窗
    if (this.pendingOpenForge) {
      this.pendingOpenForge = false
      this.showPuyuanForgeDialog()
    } else if (this.pendingOpenSynthesis) {
      this.pendingOpenSynthesis = false
      this.showGemSynthesisPanel()
    }
  }

  private selectDefaultForCurrentTab(): void {
    if (this.currentTab === 'gem') {
      let gems = this.equipmentManager.getOwnedGems()
      if (this.gemWuXingFilter !== 'all') {
        gems = gems.filter((g) => g.wuXing === this.gemWuXingFilter)
      }
      gems.sort((a, b) => b.level - a.level || a.wuXing.localeCompare(b.wuXing))
      const firstGem = gems[0] || this.equipmentManager.getOwnedGems()[0]
      if (firstGem) {
        this.selectGem(firstGem, false)
      } else {
        this.refreshListContent(false)
        this.renderEmptyDetail('暂无库藏灵石，战役胜利或无尽北伐后可获赠五行灵石')
      }
    } else if (this.currentTab === 'weapon') {
      const firstWeapon = this.equipmentManager
        .getOwnedEquipment()
        .find((e) => e.type === 'weapon')
      if (firstWeapon) {
        this.selectEquipment(firstWeapon, false)
      } else {
        this.refreshListContent(false)
        this.renderEmptyDetail('当前暂无闲置制式兵械，前往【神兵】查看本命专属神器')
      }
    } else {
      const allEquip = this.equipmentManager.getOwnedEquipment()
      const targetArtifact = this.targetHeroId
        ? allEquip.find(
            (e) =>
              e.type === 'artifact' &&
              this.equipmentManager.isExclusiveForHero(e.instanceId, this.targetHeroId!)
          )
        : undefined
      const preferred =
        targetArtifact ||
        allEquip.find((e) => e.equipmentId === 'artifact_qinglong') ||
        allEquip.find((e) => e.type === 'artifact') ||
        allEquip[0]
      if (preferred) {
        this.selectEquipment(preferred, false)
      } else {
        this.refreshListContent(false)
        this.renderEmptyDetail('尚未铸得本命神兵，可点击顶部【蒲元铸剑】查看铸造配方')
      }
    }
  }

  private getWorkshopHost(): EquipmentWorkshopHost {
    return {
      equipmentManager: this.equipmentManager,
      showMessage: (msg) => this.showMessage(msg),
      renderHeaderResources: () => this.renderToolbar(),
      updateDetailPanel: (equip) => this.updateDetailPanel(equip),
      selectEquipment: (equip) => this.selectEquipment(equip, false),
      selectGem: (gem) => this.selectGem(gem, false),
      setCurrentTab: (tab) => {
        this.currentTab = tab
      },
      navigateToHero: (heroId) => {
        this.autoSave()
        this.scene.start('HeroListScene', { heroId })
      }
    }
  }

  // ==================== 1. 宋画底框、卷首题眉与统一工坊顶栏 ====================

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
   * 统一工坊顶栏（y = 92）：左三翼页签 / 中资材清册 / 右三工坊入口
   */
  private renderToolbar(): void {
    if (this.toolbarContainer) this.toolbarContainer.destroy()
    this.toolbarContainer = this.add.container(0, 0)
    this.toolbarContainer.setDepth(10)

    const barY = 92
    const rightEdge = this.leftX + EquipmentScene.CONTENT_TOTAL_W

    // ===== 左侧：三翼页签（总宽精准对齐左栏 360px） =====
    const allEquip = this.equipmentManager.getOwnedEquipment()
    const artifactCount = allEquip.filter((e) => e.type === 'artifact').length
    const weaponCount = allEquip.filter((e) => e.type === 'weapon').length
    const gemCount = this.equipmentManager.getOwnedGems().length

    const tabs: Array<{ key: 'artifact' | 'weapon' | 'gem'; label: string }> = [
      { key: 'artifact', label: `神兵 ${artifactCount}` },
      { key: 'weapon', label: `兵械 ${weaponCount}` },
      { key: 'gem', label: `灵石 ${gemCount}` }
    ]

    const tabW = 114
    const tabGap = 9
    tabs.forEach((t, idx) => {
      const cx = Math.round(this.leftX + idx * (tabW + tabGap) + tabW / 2)
      const active = this.currentTab === t.key
      const btn = this.createStyledPillButton(cx, barY, tabW, 30, t.label, {
        active,
        accent: InkColor.cinnabar,
        textHex: InkText.cinnabar,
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

    // ===== 右侧：三大工坊功能按钮（自右向左齐边排布） =====
    const actions: Array<{
      label: string
      primary?: boolean
      accent: number
      textHex: string
      onClick: () => void
    }> = [
      {
        label: '蒲元铸剑',
        primary: true,
        accent: 0x8f6b18,
        textHex: '#fbf7ee',
        onClick: () => this.showPuyuanForgeDialog()
      },
      {
        label: '三才升阶',
        accent: InkColor.cinnabar,
        textHex: InkText.cinnabar,
        onClick: () => this.showGemSynthesisPanel()
      },
      {
        label: '灵石鉴 5×5',
        accent: 0x295b7a,
        textHex: '#245270',
        onClick: () => this.showGemCompendiumMatrixDialog()
      }
    ]

    let rightCursor = rightEdge
    actions.forEach((act) => {
      const w = act.label.length >= 6 ? 106 : 96
      const cx = Math.round(rightCursor - w / 2)
      const btn = this.createStyledPillButton(cx, barY, w, 30, act.label, {
        active: Boolean(act.primary),
        accent: act.accent,
        textHex: act.textHex,
        onClick: () => {
          SoundFX.stamp(0.28)
          act.onClick()
        }
      })
      this.toolbarContainer!.add(btn)
      rightCursor -= w + 8
    })

    // ===== 中间：工坊资材清册胶囊（百炼铁 / 宿命神材 / 灵砂） =====
    const iron = this.equipmentManager.getRefinedIron()
    const matCount = this.equipmentManager.getTotalDivineMaterialsCount()
    const dust = this.equipmentManager.getSpiritDust()

    const resLeft = this.detailX
    const resRight = rightCursor - 10
    const resW = Math.max(260, resRight - resLeft)
    const resG = this.add.graphics()
    resG.fillStyle(0xf3ede1, 0.9)
    resG.fillRoundedRect(resLeft, barY - 15, resW, 30, 5)
    resG.lineStyle(1, InkColor.inkFaint, 0.36)
    resG.strokeRoundedRect(resLeft, barY - 15, resW, 30, 5)
    this.toolbarContainer.add(resG)

    const items = [
      { dot: 0x525a61, label: `百炼铁 ${iron}`, color: InkText.strong },
      { dot: 0x8f6b18, label: `宿命神材 ${matCount}/5`, color: matCount > 0 ? '#825f12' : InkText.faint },
      { dot: 0x295b7a, label: `灵砂 ${dust}`, color: '#245270' }
    ]

    const cellW = Math.floor(resW / items.length)
    items.forEach((it, idx) => {
      const cellCx = Math.round(resLeft + idx * cellW + cellW / 2)
      if (idx > 0) {
        resG.lineStyle(1, InkColor.inkFaint, 0.22)
        resG.lineBetween(resLeft + idx * cellW, barY - 8, resLeft + idx * cellW, barY + 8)
      }
      const txt = inkText(this, cellCx + 5, barY, it.label, {
        size: 12,
        color: it.color,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      resG.fillStyle(it.dot, 0.92)
      resG.fillCircle(Math.round(cellCx - txt.width / 2 - 4), barY, 3)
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
        bg.fillStyle(opts.accent, hovered ? 1.0 : 0.95)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, 0xf8f3e6, 0.55)
        bg.strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 3.5)
      } else {
        bg.fillStyle(hovered ? 0xf8f3e8 : InkColor.paperPanel, hovered ? 0.96 : 0.84)
        bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
        bg.lineStyle(1.1, hovered ? opts.accent : InkColor.inkFaint, hovered ? 0.9 : 0.42)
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

  // ==================== 2. 左侧名录卷（置顶固定子栏 + 水墨滚动条 + 卡片） ====================

  private buildLeftShell(height: number): void {
    const bodyH = Math.min(EquipmentScene.BODY_H, height - EquipmentScene.TOP_Y - 22)
    const w = EquipmentScene.LEFT_W

    this.leftShellContainer = this.add.container(this.leftX, EquipmentScene.TOP_Y)
    this.leftShellContainer.setDepth(10)

    const bg = this.add.graphics()
    bg.fillStyle(0xf3ede1, 0.93)
    bg.fillRoundedRect(0, 0, w, bodyH, 6)
    bg.lineStyle(1.3, InkColor.inkFaint, 0.44)
    bg.strokeRoundedRect(0, 0, w, bodyH, 6)
    drawCornerBrackets(bg, 5, 5, w - 10, bodyH - 10, 10, 0x8f7a5a, 0.44)

    // 置顶固定子栏底板
    bg.fillStyle(InkColor.paperDeep, 0.72)
    bg.fillRoundedRect(1, 1, w - 2, EquipmentScene.SUBBAR_H, { tl: 6, tr: 6, bl: 0, br: 0 })
    bg.lineStyle(1, InkColor.inkFaint, 0.28)
    bg.lineBetween(1, EquipmentScene.SUBBAR_H + 1, w - 1, EquipmentScene.SUBBAR_H + 1)
    this.leftShellContainer.add(bg)

    this.leftSubBarContainer = this.add.container(0, 0)
    this.leftShellContainer.add(this.leftSubBarContainer)

    // 滚动视口与几何遮罩
    const viewTopY = EquipmentScene.TOP_Y + EquipmentScene.SUBBAR_H + 4
    const viewH = bodyH - EquipmentScene.SUBBAR_H - 10
    this.listViewport = { x: this.leftX, y: viewTopY, w, h: viewH }

    if (this.listMaskGfx) this.listMaskGfx.destroy()
    this.listMaskGfx = this.make.graphics({ x: 0, y: 0 })
    this.listMaskGfx.fillStyle(0xffffff, 1)
    this.listMaskGfx.fillRect(this.leftX + 2, viewTopY, w - 12, viewH)
    const mask = this.listMaskGfx.createGeometryMask()

    this.listContainer = this.add.container(this.leftX, viewTopY)
    this.listContainer.setDepth(11)
    this.listContainer.setMask(mask)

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
      if (this.maxScrollY <= 0 || !this.listContainer) return
      const v = this.listViewport
      if (pointer.x < v.x || pointer.x > v.x + v.w || pointer.y < v.y || pointer.y > v.y + v.h) {
        return
      }
      this.scrollListTo(this.listScrollY - dy * 0.65, true)
    }
    this.input.on('wheel', this.wheelHandler)
  }

  private renderLeftSubBar(count: number): void {
    if (!this.leftSubBarContainer) return
    this.leftSubBarContainer.removeAll(true)
    const w = EquipmentScene.LEFT_W
    const cy = Math.round(EquipmentScene.SUBBAR_H / 2)

    if (this.currentTab === 'gem') {
      let fx = 10
      for (const wf of WUXING_CYCLE_FILTERS) {
        const active = this.gemWuXingFilter === wf.key
        const pal = wf.key !== 'all' ? WUXING_PALETTE[wf.key] : null
        const pw = wf.key === 'all' ? 44 : 34
        const ph = 24
        const cx = Math.round(fx + pw / 2)

        const btn = this.add.container(cx, cy)
        const bg = this.add.graphics()
        const drawPill = (hovered: boolean) => {
          bg.clear()
          if (active) {
            bg.fillStyle(pal ? pal.color : InkColor.cinnabar, 0.96)
            bg.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, 4)
          } else {
            bg.fillStyle(hovered ? (pal ? pal.lightBg : 0xf7f2e7) : 0xf4eee2, 0.94)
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

      const cntTxt = inkText(this, w - 10, cy, `${count} 颗`, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      this.leftSubBarContainer.add(cntTxt)
    } else if (this.currentTab === 'weapon') {
      const title = inkText(this, 12, cy, `◆ 制式兵械 (${count})`, {
        size: 13,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const salvageBtn = this.createStyledPillButton(w - 72, cy, 124, 24, '一键熔炼闲置', {
        active: false,
        accent: InkColor.cinnabar,
        textHex: InkText.cinnabar,
        onClick: () => {
          const res = this.equipmentManager.salvageAllIdleGenericWeapons()
          this.showMessage(res.message)
          if (res.count > 0) {
            SoundFX.thud(0.4)
            const remain = this.equipmentManager
              .getOwnedEquipment()
              .filter((e) => e.type === 'weapon')
            if (remain.length > 0) {
              this.selectEquipment(remain[0], false)
            } else {
              this.selectedEquipInstanceId = null
              this.refreshListContent(false)
              this.renderEmptyDetail('闲置制式兵械已全部熔炼为【百炼玄铁】！')
            }
          }
        }
      })
      this.leftSubBarContainer.add([title, salvageBtn])
    } else {
      const title = inkText(this, 12, cy, `◆ 本命神兵录 (${count})`, {
        size: 13,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const hint = inkText(this, w - 12, cy, '一生仅铸 1 把', {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      this.leftSubBarContainer.add([title, hint])
    }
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
    const trackTop = EquipmentScene.SUBBAR_H + 10
    const trackH = this.listViewport.h - 12
    const totalH = this.listViewport.h + this.maxScrollY
    const thumbH = Math.max(36, Math.round((this.listViewport.h / totalH) * trackH))
    const progress = Math.abs(this.listScrollY) / this.maxScrollY
    const thumbY = Math.round(trackTop + progress * (trackH - thumbH))

    this.scrollbarTrackGfx.fillStyle(InkColor.inkFaint, 0.14)
    this.scrollbarTrackGfx.fillRoundedRect(trackX, trackTop, 4, trackH, 2)
    this.scrollbarThumbGfx.fillStyle(0x8f7a5a, 0.68)
    this.scrollbarThumbGfx.fillRoundedRect(trackX, thumbY, 4, thumbH, 2)
  }

  private getFilteredGems(): Gem[] {
    let gems = this.equipmentManager.getOwnedGems()
    if (this.gemWuXingFilter !== 'all') {
      gems = gems.filter((g) => g.wuXing === this.gemWuXingFilter)
    }
    return gems.sort((a, b) => b.level - a.level || a.wuXing.localeCompare(b.wuXing))
  }

  private refreshListContent(preserveScroll = false): void {
    this.renderToolbar()
    if (!this.listContainer) return

    const prevScroll = preserveScroll ? this.listScrollY : 0
    this.listContainer.removeAll(true)

    const padX = 10
    let cursorY = 8

    if (this.currentTab === 'artifact' || this.currentTab === 'weapon') {
      const filtered = this.equipmentManager
        .getOwnedEquipment()
        .filter((e) => e.type === this.currentTab)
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
        const emptyMsg = inkText(
          this,
          Math.round((EquipmentScene.LEFT_W - 10) / 2),
          140,
          this.currentTab === 'artifact' ? '尚未铸得本命神兵' : '暂无闲置制式兵械',
          { size: 13, color: InkText.faint, bold: true, originX: 0.5, originY: 0.5 }
        )
        this.listContainer.add(emptyMsg)
      } else {
        const cardH =
          this.currentTab === 'artifact'
            ? EquipmentScene.ARTIFACT_CARD_H
            : EquipmentScene.WEAPON_CARD_H
        filtered.forEach((equip) => {
          this.listContainer!.add(
            this.createEquipmentCard(equip, padX, cursorY, EquipmentScene.EQUIP_CARD_W, cardH)
          )
          cursorY += cardH + 8
        })
      }

      if (this.currentTab === 'artifact') {
        cursorY += 4
        const tipW = EquipmentScene.EQUIP_CARD_W
        const tipH = 66
        const tipG = this.add.graphics()
        tipG.fillStyle(InkColor.paperDeep, 0.72)
        tipG.fillRoundedRect(padX, cursorY, tipW, tipH, 5)
        tipG.lineStyle(1, 0x9c7b38, 0.45)
        tipG.strokeRoundedRect(padX, cursorY, tipW, tipH, 5)

        const tipT = inkText(this, padX + 12, cursorY + 14, '◆ 宿命锻造指南', {
          size: 12,
          color: '#825f12',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const tipD = inkText(
          this,
          padX + 12,
          cursorY + 28,
          '击败第 15 波守关统帅必掉宿命主材，于顶部【蒲元铸剑】定向锻造本命神兵。',
          {
            size: 12,
            color: InkText.wash,
            wrapWidth: tipW - 24,
            lineSpacing: 2,
            originX: 0,
            originY: 0
          }
        )
        this.listContainer.add([tipG, tipT, tipD])
        cursorY += tipH + 10
      }
    } else {
      const gems = this.getFilteredGems()
      this.renderLeftSubBar(gems.length)

      if (gems.length === 0) {
        const emptyMsg = inkText(
          this,
          Math.round((EquipmentScene.LEFT_W - 10) / 2),
          140,
          '当前筛选暂无五行灵石',
          { size: 13, color: InkText.faint, bold: true, originX: 0.5, originY: 0.5 }
        )
        this.listContainer.add(emptyMsg)
      } else {
        gems.forEach((gem, idx) => {
          const col = idx % EquipmentScene.GEM_COLS
          const row = Math.floor(idx / EquipmentScene.GEM_COLS)
          const gx = padX + col * (EquipmentScene.GEM_W + EquipmentScene.GEM_GAP)
          const gy = cursorY + row * (EquipmentScene.GEM_H + EquipmentScene.GEM_GAP)
          this.listContainer!.add(this.createGemCard(gem, gx, gy))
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
   * 左侧单列神兵 / 兵械卡片（神兵卡片直观呈现实战双槽嵌石状态）
   */
  private createEquipmentCard(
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
    const rarityStyle = INK_RARITY[equip.rarity as Rarity] ?? INK_RARITY.common
    const accentColor = wxPal ? wxPal.color : rarityStyle.border

    const bg = this.add.graphics()
    const drawBg = (hovered: boolean) => {
      bg.clear()
      const fill = isSelected ? 0xfcf8ef : hovered ? 0xf8f3e8 : 0xf5efe3
      bg.fillStyle(fill, 0.97)
      bg.fillRoundedRect(0, 0, w, h, 5)
      bg.lineStyle(
        isSelected ? 1.8 : hovered ? 1.3 : 1.0,
        isSelected ? InkColor.cinnabar : hovered ? accentColor : InkColor.inkFaint,
        isSelected ? 0.95 : hovered ? 0.8 : 0.34
      )
      bg.strokeRoundedRect(0, 0, w, h, 5)
      bg.fillStyle(isSelected ? InkColor.cinnabar : accentColor, 0.94)
      bg.fillRoundedRect(0, 0, 4, h, { tl: 5, bl: 5, tr: 0, br: 0 })
    }
    drawBg(false)
    container.add(bg)

    if (equip.type === 'artifact') {
      const hasImage = Boolean(detail.image && this.textures.exists(detail.image))
      const thumbCx = 36
      const thumbCy = Math.round(h / 2)

      const thumbBg = this.add.graphics()
      thumbBg.fillStyle(wxPal ? wxPal.fill : InkColor.paperDeep, 0.9)
      thumbBg.fillRoundedRect(12, thumbCy - 24, 48, 48, 5)
      thumbBg.lineStyle(1.1, accentColor, 0.7)
      thumbBg.strokeRoundedRect(12, thumbCy - 24, 48, 48, 5)
      container.add(thumbBg)

      if (hasImage) {
        container.add(this.add.image(thumbCx, thumbCy, detail.image).setDisplaySize(42, 42))
      } else {
        container.add(
          inkText(this, thumbCx, thumbCy, detail.name?.[0] || '兵', {
            size: 20,
            color: wxPal ? wxPal.hex : InkText.strong,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }

      const textX = 70
      const nameTxt = inkText(this, textX, 22, detail.name, {
        size: 15,
        color: isSelected ? InkText.cinnabar : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      container.add(nameTxt)

      // 名称旁五行小印
      if (wxPal) {
        const tagX = Math.round(textX + nameTxt.width + 6)
        const wxG = this.add.graphics()
        wxG.fillStyle(wxPal.fill, 0.95)
        wxG.fillRoundedRect(tagX, 13, 20, 18, 3)
        wxG.lineStyle(0.9, wxPal.border, 0.65)
        wxG.strokeRoundedRect(tagX, 13, 20, 18, 3)
        const wxT = inkText(this, tagX + 10, 22, wxPal.char, {
          size: 12,
          color: wxPal.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        container.add([wxG, wxT])
      }

      // 右上角：专属名将 / 已佩带标识
      if (equip.isEquipped && equip.equippedHeroId) {
        const heroName = this.equipmentManager.getEquippedHeroName(equip.equippedHeroId)
        const eqTxt = inkText(this, w - 10, 22, `${heroName}佩带`, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        container.add(eqTxt)
      } else if (exclusiveName) {
        const exTxt = inkText(this, w - 10, 22, `${exclusiveName}专属`, {
          size: 12,
          color: InkText.faint,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        container.add(exTxt)
      }

      // 第二行：双槽灵石实时嵌石指示胶囊
      const { sameGem, generatingGem } = this.equipmentManager.getArtifactSocketedGems(
        equip.instanceId
      )
      const sameStr = sameGem ? `同源 Lv.${sameGem.level}` : '同源 未嵌'
      const synStr = generatingGem ? `相生 Lv.${generatingGem.level}` : '相生 未嵌'

      const s1Txt = inkText(this, textX + 6, 52, sameStr, {
        size: 12,
        color: sameGem ? (wxPal ? wxPal.hex : InkText.strong) : InkText.faint,
        bold: Boolean(sameGem),
        originX: 0,
        originY: 0.5
      })
      const s1W = Math.round(s1Txt.width + 12)
      const s2Left = textX + s1W + 6
      const s2Txt = inkText(this, s2Left + 6, 52, synStr, {
        size: 12,
        color: generatingGem ? InkText.cinnabar : InkText.faint,
        bold: Boolean(generatingGem),
        originX: 0,
        originY: 0.5
      })
      const s2W = Math.round(s2Txt.width + 12)

      const slotG = this.add.graphics()
      slotG.fillStyle(sameGem && wxPal ? wxPal.fill : InkColor.paperDeep, sameGem ? 0.9 : 0.55)
      slotG.fillRoundedRect(textX, 42, s1W, 20, 3)
      slotG.fillStyle(generatingGem ? 0xf4e8e3 : InkColor.paperDeep, generatingGem ? 0.9 : 0.55)
      slotG.fillRoundedRect(s2Left, 42, s2W, 20, 3)
      container.add([slotG, s1Txt, s2Txt])
    } else {
      // 制式兵械卡片
      const nameTxt = inkText(this, 14, 21, detail.name, {
        size: 14,
        color: isSelected ? InkText.cinnabar : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const rarityTxt = inkText(this, w - 12, 21, RarityNames[equip.rarity as Rarity] || '凡品', {
        size: 12,
        color: rarityStyle.text,
        bold: true,
        originX: 1,
        originY: 0.5
      })

      const bonusParts: string[] = []
      if (detail.bonuses?.attack) bonusParts.push(`攻+${detail.bonuses.attack}`)
      if (detail.bonuses?.attackSpeed) bonusParts.push(`速+${detail.bonuses.attackSpeed.toFixed(2)}`)
      if (detail.bonuses?.attackRange) bonusParts.push(`距+${detail.bonuses.attackRange}`)
      const bonusTxt = inkText(this, 14, 44, bonusParts.join(' · ') || '制式白板兵械', {
        size: 12,
        color: InkText.faint,
        originX: 0,
        originY: 0.5
      })
      container.add([nameTxt, rarityTxt, bonusTxt])

      if (equip.isEquipped && equip.equippedHeroId) {
        const heroName = this.equipmentManager.getEquippedHeroName(equip.equippedHeroId)
        container.add(
          inkText(this, w - 12, 44, `${heroName}佩带`, {
            size: 12,
            color: InkText.cinnabar,
            bold: true,
            originX: 1,
            originY: 0.5
          })
        )
      }
    }

    const hit = this.add
      .zone(Math.round(w / 2), Math.round(h / 2), w, h)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      if (!isSelected) drawBg(true)
    })
    hit.on('pointerout', () => {
      if (!isSelected) drawBg(false)
    })
    hit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.selectEquipment(equip, true)
    })
    container.add(hit)

    return container
  }

  private createGemCard(gem: Gem, x: number, y: number): Phaser.GameObjects.Container {
    const W = EquipmentScene.GEM_W
    const H = EquipmentScene.GEM_H
    const container = this.add.container(Math.round(x), Math.round(y))
    const pal = WUXING_PALETTE[gem.wuXing]
    const isSelected = this.selectedGemId === gem.id
    const socketLoc = this.equipmentManager.getGemSocketLocation(gem.id)

    const bg = this.add.graphics()
    const drawBg = (hovered: boolean) => {
      bg.clear()
      const fill = isSelected ? 0xfcf8ef : hovered ? pal.lightBg : pal.fill
      bg.fillStyle(fill, isSelected ? 0.98 : 0.92)
      bg.fillRoundedRect(0, 0, W, H, 5)
      bg.lineStyle(
        isSelected ? 2 : hovered ? 1.4 : 1.0,
        isSelected ? InkColor.cinnabar : pal.border,
        isSelected ? 0.98 : 0.72
      )
      bg.strokeRoundedRect(0, 0, W, H, 5)
    }
    drawBg(false)
    container.add(bg)

    const iconKey = `gem_icon_${gem.wuXing}_${gem.level}`
    if (this.textures.exists(iconKey)) {
      container.add(this.add.image(23, 28, iconKey).setScale(0.6))
    }

    container.add(
      inkText(this, 43, 18, `${pal.char} Lv.${gem.level}`, {
        size: 12,
        color: gem.level === 5 ? InkText.cinnabar : pal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    const gemName = getGemName(gem)
    container.add(
      inkText(this, 43, 36, gemName.length > 4 ? gemName.slice(0, 4) : gemName, {
        size: 12,
        color: InkText.strong,
        originX: 0,
        originY: 0.5
      })
    )

    // 底部嵌石状态条
    const statusBg = this.add.graphics()
    statusBg.fillStyle(socketLoc ? 0xf4e8e3 : InkColor.paperDeep, socketLoc ? 0.92 : 0.65)
    statusBg.fillRoundedRect(6, H - 24, W - 12, 18, 3)
    const statusStr = socketLoc ? `嵌·${socketLoc.artifactName.slice(0, 3)}` : '闲置'
    const statusTxt = inkText(this, Math.round(W / 2), H - 15, statusStr, {
      size: 12,
      color: socketLoc ? InkText.cinnabar : InkText.faint,
      bold: Boolean(socketLoc),
      originX: 0.5,
      originY: 0.5
    })
    container.add([statusBg, statusTxt])

    const hit = this.add
      .zone(Math.round(W / 2), Math.round(H / 2), W, H)
      .setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      if (!isSelected) drawBg(true)
    })
    hit.on('pointerout', () => {
      if (!isSelected) drawBg(false)
    })
    hit.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.selectGem(gem, true)
    })
    container.add(hit)

    return container
  }

  // ==================== 3. 选中分发与右栏公用壳 ====================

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

  private resetDetailPanelFrame(crownColor: number): { w: number; h: number; pad: number; contentW: number } {
    const w = EquipmentScene.DETAIL_W
    const h = Math.min(EquipmentScene.BODY_H, this.cameras.main.height - EquipmentScene.TOP_Y - 22)
    const pad = 22
    const contentW = w - pad * 2 // 728px

    if (this.detailContainer) {
      this.detailContainer.removeAll(true)
      const bg = this.add.graphics()
      bg.fillStyle(0xf3ede1, 0.95)
      bg.fillRoundedRect(0, 0, w, h, 6)
      bg.lineStyle(1.3, crownColor, 0.56)
      bg.strokeRoundedRect(0, 0, w, h, 6)
      bg.fillStyle(crownColor, 0.94)
      bg.fillRoundedRect(0, 0, w, 4, { tl: 6, tr: 6, bl: 0, br: 0 })
      drawCornerBrackets(bg, 6, 8, w - 12, h - 14, 10, 0x8f7a5a, 0.42)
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

  // ==================== 4. 右栏模式 A：本命神兵详页 ====================

  private updateDetailPanel(equip: EquipmentInstance): void {
    if (!this.detailContainer) return
    const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
    if (!detail) return

    if (equip.type === 'artifact') {
      this.renderArtifactDetail(equip, detail)
    } else {
      this.renderWeaponDetail(equip, detail)
    }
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

  private renderArtifactDetail(equip: EquipmentInstance, detail: any): void {
    const reqWx: WuXing = detail.gemSocket?.requiredWuXing || 'wood'
    const allowedWx = getAllowedGemWuXing(reqWx)
    const samePal = WUXING_PALETTE[allowedWx.same]
    const synPal = WUXING_PALETTE[allowedWx.generating]
    const exclusiveName = this.getExclusiveHeroName(detail) || '通用'
    const resCfg = detail.exclusiveResonance
    const { sameGem, generatingGem } = this.equipmentManager.getArtifactSocketedGems(
      equip.instanceId
    )
    const lv = this.previewGemLevel

    const { h, pad, contentW } = this.resetDetailPanelFrame(samePal.color)
    if (!this.detailContainer) return

    // ===== Band 1：名兵画卷与神兵进化战法横幅（y = 14 .. 140，高 126px） =====
    const bannerY = 14
    const bannerH = 126
    const bG = this.add.graphics()
    bG.fillStyle(samePal.fill, 0.55)
    bG.fillRoundedRect(pad, bannerY, contentW, bannerH, 6)
    bG.lineStyle(1.1, samePal.border, 0.5)
    bG.strokeRoundedRect(pad, bannerY, contentW, bannerH, 6)

    // 左侧 98×98 神兵器物画框
    const frameSize = 98
    const frameLeft = pad + 14
    const frameTop = bannerY + 14
    const frameCx = Math.round(frameLeft + frameSize / 2)
    const frameCy = Math.round(frameTop + frameSize / 2)

    bG.fillStyle(0xfbf7ee, 0.95)
    bG.fillRoundedRect(frameLeft, frameTop, frameSize, frameSize, 6)
    bG.lineStyle(1.6, samePal.border, 0.9)
    bG.strokeRoundedRect(frameLeft, frameTop, frameSize, frameSize, 6)
    bG.lineStyle(1, samePal.border, 0.28)
    bG.strokeCircle(frameCx, frameCy, 36)
    drawCornerBrackets(bG, frameLeft + 4, frameTop + 4, frameSize - 8, frameSize - 8, 7, samePal.color, 0.7)
    this.detailContainer.add(bG)

    const hasImage = Boolean(detail.image && this.textures.exists(detail.image))
    if (hasImage && detail.image) {
      this.detailContainer.add(this.add.image(frameCx, frameCy, detail.image).setDisplaySize(80, 80))
    } else {
      this.detailContainer.add(
        inkText(this, frameCx, frameCy, detail.name?.[0] || '兵', {
          size: 28,
          color: samePal.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    }

    // 右上角五行方章（置于画框右下角，避免压住左上折角）
    const sealG = this.add.graphics()
    sealG.fillStyle(samePal.color, 0.96)
    sealG.fillRoundedRect(frameLeft + frameSize - 24, frameTop + frameSize - 24, 22, 22, 3)
    const sealChar = inkText(this, frameLeft + frameSize - 13, frameTop + frameSize - 13, samePal.char, {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.detailContainer.add([sealG, sealChar])

    // 右侧标题行 + 进化战法卡
    const infoLeft = frameLeft + frameSize + 16
    const infoW = pad + contentW - infoLeft - 14 // 586px
    const row1Y = bannerY + 24

    const titleTxt = inkText(this, infoLeft, row1Y, detail.name, {
      size: 21,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.detailContainer.add(titleTxt)

    // 专属认主朱砂腰牌（动态测宽）
    const badgeLabel = exclusiveName !== '通用' ? `${exclusiveName} · 本命专属` : '通用五行古宝'
    const badgeTxt = inkText(this, 0, row1Y, badgeLabel, {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const badgeW = Math.round(badgeTxt.width + 16)
    const badgeLeft = Math.round(infoLeft + titleTxt.width + 10)
    badgeTxt.setX(Math.round(badgeLeft + badgeW / 2))
    const badgeG = this.add.graphics()
    badgeG.fillStyle(exclusiveName !== '通用' ? InkColor.cinnabar : 0x6b6355, 0.94)
    badgeG.fillRoundedRect(badgeLeft, row1Y - 11, badgeW, 22, 4)
    this.detailContainer.add([badgeG, badgeTxt])

    // 右上角一键前往武将页佩带
    const heroId = resCfg?.heroId || detail.exclusiveHeroes?.[1]
    if (heroId) {
      const jumpBtn = this.createStyledPillButton(
        pad + contentW - 14 - 72,
        row1Y,
        144,
        26,
        `前往${exclusiveName}页佩带 ▸`,
        {
          active: false,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          onClick: () => {
            SoundFX.stamp(0.28)
            this.autoSave()
            this.scene.start('HeroListScene', { heroId })
          }
        }
      )
      this.detailContainer.add(jumpBtn)
    }

    // 进化战法卡（高 76px，确保 3 行流式 CJK 完整展示零溢出）
    const skillY = bannerY + 42
    const skillH = 74
    const sG = this.add.graphics()
    sG.fillStyle(0xfbf7ee, 0.96)
    sG.fillRoundedRect(infoLeft, skillY, infoW, skillH, 5)
    sG.lineStyle(1, InkColor.inkFaint, 0.34)
    sG.strokeRoundedRect(infoLeft, skillY, infoW, skillH, 5)
    sG.fillStyle(InkColor.cinnabar, 0.94)
    sG.fillRoundedRect(infoLeft, skillY, 4, skillH, { tl: 5, bl: 5, tr: 0, br: 0 })

    const skillName = resCfg?.hiddenSkillName || '《本命神兵技》'
    const skillDesc =
      resCfg?.evolvedSkillDesc || detail.description || '佩带后强化本命主动战法形态与威力'
    const sTitle = inkText(this, infoLeft + 12, skillY + 14, `◆ 神兵进化战法 · ${skillName}`, {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const sDesc = inkText(this, infoLeft + 12, skillY + 26, skillDesc, {
      size: 12,
      color: InkText.ink,
      wrapWidth: infoW - 22,
      lineSpacing: 2,
      originX: 0,
      originY: 0
    })
    this.detailContainer.add([sG, sTitle, sDesc])

    // ===== Band 2：下方黄金双栏工坊（y = 152 .. 560，高 408px） =====
    const bodyY = 152
    const bodyH = h - bodyY - 14 // 410px
    const leftW = 344
    const colGap = 14
    const rightW = contentW - leftW - colGap // 370px
    const rightX = pad + leftW + colGap

    // --- 2A. 左子栏：五大基础属性洗练 ---
    const lG = this.add.graphics()
    lG.fillStyle(InkColor.paperDeep, 0.5)
    lG.fillRoundedRect(pad, bodyY, leftW, bodyH, 6)
    lG.lineStyle(1.1, InkColor.inkFaint, 0.42)
    lG.strokeRoundedRect(pad, bodyY, leftW, bodyH, 6)
    lG.fillStyle(InkColor.paperDeep, 0.92)
    lG.fillRoundedRect(pad + 1, bodyY + 1, leftW - 2, 34, { tl: 6, tr: 6, bl: 0, br: 0 })
    lG.lineStyle(1, InkColor.inkFaint, 0.25)
    lG.lineBetween(pad + 1, bodyY + 35, pad + leftW - 1, bodyY + 35)
    this.detailContainer.add(lG)

    this.detailContainer.add(
      inkText(this, pad + 12, bodyY + 18, '◆ 五大基础属性洗练', {
        size: 13,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(this, pad + leftW - 12, bodyY + 18, `每次 10 玄铁`, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )

    const statAffixes = this.equipmentManager.ensureArtifactStatAffixes(equip)
    const statRowH = 66
    const statGap = 7
    const statStartY = bodyY + 42

    statAffixes.forEach((affix, idx) => {
      const ry = statStartY + idx * (statRowH + statGap)
      const pct = getAffixPercentile(affix)
      const isHigh = pct >= 0.8
      const isMid = pct >= 0.5 && pct < 0.8
      const qualityTag = getGemAffixQualityTag(pct)

      const rowW = leftW - 16
      const rowX = pad + 8
      const rG = this.add.graphics()
      rG.fillStyle(0xfbf7ee, 0.96)
      rG.fillRoundedRect(rowX, ry, rowW, statRowH, 5)
      rG.lineStyle(1, isHigh ? InkColor.cinnabar : InkColor.inkFaint, isHigh ? 0.78 : 0.38)
      rG.strokeRoundedRect(rowX, ry, rowW, statRowH, 5)
      rG.fillStyle(qualityTag.fill, 0.92)
      rG.fillRoundedRect(rowX, ry, 4, statRowH, { tl: 5, bl: 5, tr: 0, br: 0 })
      this.detailContainer!.add(rG)

      const valStr = `+${(affix.value * 100).toFixed(1)}%`
      const rangeStr = `${(affix.min * 100).toFixed(0)}%~${(affix.max * 100).toFixed(0)}%`

      const statNameTxt = inkText(this, rowX + 12, ry + 20, GEM_STAT_LABELS[affix.stat], {
        size: 13,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const statValTxt = inkText(this, rowX + 76, ry + 20, valStr, {
        size: 15,
        color: isHigh ? InkText.cinnabar : isMid ? '#825f12' : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      // 品质标签小牌（5行严格纵列对齐，视觉工整利落）
      const qLeft = rowX + 144
      const qTxt = inkText(this, qLeft + 6, ry + 20, qualityTag.text, {
        size: 12,
        color: qualityTag.color,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const qW = Math.round(qTxt.width + 12)
      rG.fillStyle(InkColor.paperDeep, 0.82)
      rG.fillRoundedRect(qLeft, ry + 11, qW, 18, 3)

      // 进度条 + 区间文字
      drawAffixPercentileBar(this, this.detailContainer!, rowX + 12, ry + 45, 152, 7, pct, qualityTag.fill)
      const rangeTxt = inkText(this, rowX + 172, ry + 45, rangeStr, {
        size: 12,
        color: InkText.faint,
        originX: 0,
        originY: 0.5
      })

      // 右侧精炼洗练按钮
      const reforgeBtn = this.createStyledPillButton(
        rowX + rowW - 38,
        ry + Math.round(statRowH / 2),
        64,
        30,
        '洗练',
        {
          active: false,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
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

      this.detailContainer!.add([statNameTxt, statValTxt, qTxt, rangeTxt, reforgeBtn])
    })

    // --- 2B. 右子栏：双槽灵石阶位预览（单阶直读，零斜杠堆叠） + 5★终极大招宝匣 ---
    const rHeaderG = this.add.graphics()
    rHeaderG.fillStyle(InkColor.paperDeep, 0.92)
    rHeaderG.fillRoundedRect(rightX, bodyY, rightW, 34, 5)
    rHeaderG.lineStyle(1, InkColor.inkFaint, 0.38)
    rHeaderG.strokeRoundedRect(rightX, bodyY, rightW, 34, 5)
    this.detailContainer.add(rHeaderG)

    this.detailContainer.add(
      inkText(this, rightX + 10, bodyY + 17, '◆ 双槽灵石预览', {
        size: 13,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // Lv.1 ~ Lv.5 阶位步进按钮
    const lvBtnW = 36
    const lvGap = 4
    const lvStartX = rightX + rightW - 8 - (5 * lvBtnW + 4 * lvGap)
    for (let tier = 1; tier <= 5; tier++) {
      const isCur = tier === lv
      const bx = Math.round(lvStartX + (tier - 1) * (lvBtnW + lvGap) + lvBtnW / 2)
      const lvBtn = this.createStyledPillButton(bx, bodyY + 17, lvBtnW, 22, `Lv.${tier}`, {
        active: isCur,
        accent: InkColor.cinnabar,
        textHex: InkText.strong,
        onClick: () => {
          if (this.previewGemLevel !== tier) {
            this.previewGemLevel = tier as 1 | 2 | 3 | 4 | 5
            SoundFX.bowSnap(0.22)
            this.updateDetailPanel(equip)
          }
        }
      })
      this.detailContainer.add(lvBtn)
    }

    // 双槽卡片：优先展示清晰直读的单阶文案 sameLevelDescs[lv] / generatingLevelDescs[lv]
    const sameSingleDesc =
      resCfg?.sameLevelDescs?.[lv] ||
      this.highlightPreviewTierInDesc(
        resCfg?.sameEffectDesc || '强化本系基础元素状态持续与威力',
        lv
      )
    const synSingleDesc =
      resCfg?.generatingLevelDescs?.[lv] ||
      this.highlightPreviewTierInDesc(
        resCfg?.generatingEffectDesc || '强化跨属性五行相生反应机制',
        lv
      )

    const slotCards = [
      {
        pal: samePal,
        slotTag: '2★ 同源槽',
        reqTag: sameGem ? `已嵌 Lv.${sameGem.level}` : `${samePal.char}系灵石`,
        isSocketed: Boolean(sameGem),
        title: (resCfg?.sameEffectTitle || '同源强化').replace(/^【|】$/g, ''),
        desc: sameSingleDesc
      },
      {
        pal: synPal,
        slotTag: '4★ 相生槽',
        reqTag: generatingGem
          ? `已嵌 Lv.${generatingGem.level}`
          : `${synPal.char}生${samePal.char}`,
        isSocketed: Boolean(generatingGem),
        title: (resCfg?.generatingEffectTitle || '相生质变').replace(/^【|】$/g, ''),
        desc: synSingleDesc
      }
    ]

    const slotCardH = 104
    const slotGap = 8
    slotCards.forEach((sc, i) => {
      const cy = bodyY + 42 + i * (slotCardH + slotGap)
      const cG = this.add.graphics()
      cG.fillStyle(0xfbf7ee, 0.96)
      cG.fillRoundedRect(rightX, cy, rightW, slotCardH, 5)
      cG.lineStyle(1.2, sc.pal.border, 0.68)
      cG.strokeRoundedRect(rightX, cy, rightW, slotCardH, 5)
      cG.fillStyle(sc.pal.color, 0.94)
      cG.fillRoundedRect(rightX, cy, 4, slotCardH, { tl: 5, bl: 5, tr: 0, br: 0 })

      // 顶部淡染题头条
      cG.fillStyle(sc.pal.fill, 0.72)
      cG.fillRoundedRect(rightX + 4, cy + 1, rightW - 5, 28, { tl: 0, tr: 5, bl: 0, br: 0 })
      cG.fillStyle(sc.pal.color, 0.95)
      cG.fillCircle(rightX + 20, cy + 15, 9.5)
      this.detailContainer!.add(cG)

      const sealC = inkText(this, rightX + 20, cy + 15, sc.pal.char, {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const tTitle = inkText(this, rightX + 34, cy + 15, `${sc.slotTag} · ${sc.title}`, {
        size: 13,
        color: sc.pal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const tReq = inkText(this, rightX + rightW - 10, cy + 15, sc.reqTag, {
        size: 12,
        color: sc.isSocketed ? InkText.cinnabar : InkText.faint,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const tDesc = inkText(this, rightX + 12, cy + 36, sc.desc, {
        size: 12,
        color: InkText.ink,
        wrapWidth: rightW - 22,
        lineSpacing: 3,
        originX: 0,
        originY: 0
      })

      this.detailContainer!.add([sealC, tTitle, tReq, tDesc])
    })

    // 5★ 终极大招金朱宝匣（随 Lv.5 游标点亮）
    const ultY = bodyY + 42 + 2 * (slotCardH + slotGap)
    const ultH = bodyY + bodyH - ultY // ~144px
    const isLv5Active = lv === 5

    const uG = this.add.graphics()
    uG.fillStyle(isLv5Active ? 0xf6eedc : 0xf2ecdf, 0.96)
    uG.fillRoundedRect(rightX, ultY, rightW, ultH, 6)
    uG.lineStyle(isLv5Active ? 1.8 : 1.2, isLv5Active ? 0xa88228 : InkColor.inkFaint, isLv5Active ? 0.95 : 0.5)
    uG.strokeRoundedRect(rightX, ultY, rightW, ultH, 6)

    // 顶部朱金丝带
    uG.fillStyle(isLv5Active ? InkColor.cinnabar : InkColor.paperDeep, 0.95)
    uG.fillRoundedRect(rightX + 1, ultY + 1, rightW - 2, 28, { tl: 5, tr: 5, bl: 0, br: 0 })
    drawCornerBrackets(
      uG,
      rightX + 4,
      ultY + 32,
      rightW - 8,
      ultH - 36,
      7,
      isLv5Active ? 0xa88228 : InkColor.inkFaint,
      isLv5Active ? 0.65 : 0.3
    )
    this.detailContainer.add(uG)

    const ultName = resCfg?.ultimateName || resCfg?.hiddenSkillName || '《圣兽法相》'
    const ultTitle = inkText(this, rightX + 10, ultY + 15, `◆ 5★ 终极大招 · ${ultName}`, {
      size: 13,
      color: isLv5Active ? '#fbf7ee' : InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const ultCond = inkText(
      this,
      rightX + rightW - 10,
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

    const ultDescClean = (resCfg?.ultimateDesc || '召唤五行圣兽法相降临战场')
      .replace(/^🐉?\s*【[^】]+】\s*/, '')
      .trim()
    const ultDesc = inkText(this, rightX + 12, ultY + 38, ultDescClean, {
      size: 12,
      color: isLv5Active ? InkText.strong : InkText.wash,
      wrapWidth: rightW - 24,
      lineSpacing: 3,
      originX: 0,
      originY: 0
    })

    this.detailContainer.add([ultTitle, ultCond, ultDesc])
  }

  // ==================== 5. 右栏模式 B：五行灵石详页（充实无空白 · 适配神兵速览 + 快捷升阶） ====================

  private showGemDetail(gem: Gem): void {
    const pal = WUXING_PALETTE[gem.wuXing]
    const quality = getGemQualityRating(gem)
    const socketLoc = this.equipmentManager.getGemSocketLocation(gem.id)
    const { h, pad, contentW } = this.resetDetailPanelFrame(pal.color)
    if (!this.detailContainer) return

    // ===== Band 1：灵石名号横幅 + 总属性摘要（y = 14 .. 134） =====
    const headY = 14
    const headH = 118
    const hG = this.add.graphics()
    hG.fillStyle(pal.fill, 0.52)
    hG.fillRoundedRect(pad, headY, contentW, headH, 6)
    hG.lineStyle(1.1, pal.border, 0.52)
    hG.strokeRoundedRect(pad, headY, contentW, headH, 6)

    // 灵石图标底座
    hG.fillStyle(0xfbf7ee, 0.96)
    hG.fillRoundedRect(pad + 14, headY + 12, 56, 56, 6)
    hG.lineStyle(1.4, pal.border, 0.85)
    hG.strokeRoundedRect(pad + 14, headY + 12, 56, 56, 6)
    this.detailContainer.add(hG)

    const iconKey = `gem_icon_${gem.wuXing}_${gem.level}`
    if (this.textures.exists(iconKey)) {
      this.detailContainer.add(this.add.image(pad + 42, headY + 40, iconKey).setScale(1.02))
    }

    const rarityLabel = GEM_RARITY_LABELS[gem.level] || `Lv.${gem.level}`
    this.detailContainer.add(
      inkText(this, pad + 82, headY + 26, `${getGemName(gem)}  ·  Lv.${gem.level}`, {
        size: 20,
        color: gem.level === 5 ? InkText.cinnabar : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(
        this,
        pad + 82,
        headY + 52,
        `${pal.char}系灵石 · ${rarityLabel}   |   综合品相：${quality.label}`,
        {
          size: 12,
          color: quality.color,
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )
    )

    // 右上角嵌石状态 + 分解灵砂按钮
    const statusStr = socketLoc
      ? `已嵌于《${socketLoc.artifactName}》${socketLoc.slotLabel}`
      : '闲置（前往武将页镶嵌）'
    const rightEdge = pad + contentW - 14
    if (gem.level < 5) {
      const salvageBtn = this.createStyledPillButton(
        rightEdge - 66,
        headY + 38,
        132,
        28,
        `分解灵砂 (+${gem.level * 15})`,
        {
          active: false,
          accent: socketLoc ? InkColor.inkFaint : InkColor.cinnabar,
          textHex: socketLoc ? InkText.faint : InkText.cinnabar,
          onClick: () => {
            const res = this.equipmentManager.salvageGemToDust(gem.id)
            this.showMessage(res.message)
            if (res.success) {
              SoundFX.bowSnap(0.25)
              const remain = this.getFilteredGems()
              if (remain.length > 0) this.selectGem(remain[0], true)
              else {
                this.selectedGemId = null
                this.refreshListContent(false)
                this.renderEmptyDetail('该筛选下暂无灵石')
              }
            }
          }
        }
      )
      this.detailContainer.add(salvageBtn)
      this.detailContainer.add(
        inkText(this, rightEdge - 144, headY + 38, statusStr, {
          size: 12,
          color: socketLoc ? InkText.cinnabar : InkText.faint,
          bold: Boolean(socketLoc),
          originX: 1,
          originY: 0.5
        })
      )
    } else {
      this.detailContainer.add(
        inkText(this, rightEdge, headY + 38, statusStr, {
          size: 12,
          color: socketLoc ? InkText.cinnabar : InkText.faint,
          bold: Boolean(socketLoc),
          originX: 1,
          originY: 0.5
        })
      )
    }

    // 总属性摘要条
    const sumY = headY + 78
    const sumG = this.add.graphics()
    sumG.fillStyle(0xfbf7ee, 0.94)
    sumG.fillRoundedRect(pad + 14, sumY, contentW - 28, 30, 4)
    sumG.lineStyle(1, pal.border, 0.4)
    sumG.strokeRoundedRect(pad + 14, sumY, contentW - 28, 30, 4)
    this.detailContainer.add(sumG)

    this.detailContainer.add(
      inkText(this, pad + 24, sumY + 15, '◆ 灵石总属性', {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const affixes = gem.affixes || []
    const statTotals = new Map<GemStatType, number>()
    for (const af of affixes) {
      statTotals.set(af.stat, (statTotals.get(af.stat) || 0) + af.value)
    }
    let sx = pad + 118
    for (const [stat, val] of statTotals.entries()) {
      const chipTxt = inkText(
        this,
        0,
        sumY + 15,
        `${GEM_STAT_LABELS[stat]} +${(val * 100).toFixed(1)}%`,
        { size: 12, color: InkText.strong, bold: true, originX: 0.5, originY: 0.5 }
      )
      const cw = Math.round(chipTxt.width + 16)
      chipTxt.setX(Math.round(sx + cw / 2))
      sumG.fillStyle(pal.fill, 0.9)
      sumG.fillRoundedRect(sx, sumY + 5, cw, 20, 3)
      this.detailContainer.add(chipTxt)
      sx += cw + 8
    }

    // ===== Band 2：基础词条淬炼区（y = 144 .. 318） =====
    const secY = 144
    this.detailContainer.add(
      inkText(this, pad, secY + 12, '◆ 灵石词条与灵砂淬炼（固定 2 条基础属性）', {
        size: 14,
        color: InkText.strong,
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
        24,
        'Lv.1~5 属性区间表 ▸',
        {
          active: false,
          accent: InkColor.cinnabar,
          textHex: InkText.cinnabar,
          onClick: () => {
            SoundFX.bowSnap(0.2)
            this.showGemStatRangesDialog(gem)
          }
        }
      )
    )

    const rowStartY = secY + 32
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
      rG.fillStyle(0xfbf7ee, 0.96)
      rG.fillRoundedRect(pad, ry, contentW, rowH, 5)
      rG.lineStyle(1.1, isHigh ? InkColor.cinnabar : InkColor.inkFaint, isHigh ? 0.78 : 0.4)
      rG.strokeRoundedRect(pad, ry, contentW, rowH, 5)
      rG.fillStyle(isHigh ? InkColor.cinnabar : pal.color, 0.92)
      rG.fillRoundedRect(pad, ry, 4, rowH, { tl: 5, bl: 5, tr: 0, br: 0 })
      this.detailContainer.add(rG)

      const valStr = `+${(affix.value * 100).toFixed(1)}%`
      const rangeStr = `区间 ${(affix.min * 100).toFixed(1)}% ~ ${(affix.max * 100).toFixed(1)}%`

      const sTxt = inkText(this, pad + 18, ry + 22, `${GEM_STAT_LABELS[affix.stat]}  ${valStr}`, {
        size: 15,
        color: isHigh ? InkText.cinnabar : InkText.strong,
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

      drawAffixPercentileBar(this, this.detailContainer, pad + 260, ry + 33, 286, 8, pct, qTag.fill)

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

    // ===== Band 3：适配本命神兵共鸣速览（y = 330 .. 492，彻底消除旧版大面积空白） =====
    const adaptSecY = 330
    this.detailContainer.add(
      inkText(
        this,
        pad,
        adaptSecY + 10,
        `◆ 适配本命神兵 · Lv.${gem.level} 镶嵌共鸣效果`,
        { size: 14, color: InkText.strong, bold: true, originX: 0, originY: 0.5 }
      )
    )

    const findTigerByWx = (wx: WuXing) =>
      artifacts.find((a) => TIGER_ARTIFACT_IDS.has(a.id) && a.gemSocket?.requiredWuXing === wx)

    const sameArt = findTigerByWx(gem.wuXing)
    const genTargetWx = WuXingGenerate[gem.wuXing]
    const genPal = WUXING_PALETTE[genTargetWx]
    const genArt = findTigerByWx(genTargetWx)

    const adaptY = adaptSecY + 28
    const adaptH = 132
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
      cG.fillStyle(0xfbf7ee, 0.96)
      cG.fillRoundedRect(ac.x, adaptY, cardW, adaptH, 5)
      cG.lineStyle(1.2, ac.pal.border, 0.62)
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
          color: InkText.strong,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const cleanDesc = ac.desc.replace(/\n/g, ' ').trim()
      this.detailContainer!.add(
        inkText(this, ac.x + 12, adaptY + 56, cleanDesc, {
          size: 12,
          color: InkText.ink,
          wrapWidth: cardW - 24,
          lineSpacing: 2,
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
            onClick: () => {
              const inst = this.equipmentManager
                .getOwnedEquipment()
                .find((e) => e.equipmentId === ac.artifact!.id)
              if (inst) {
                SoundFX.bowSnap(0.22)
                this.currentTab = 'artifact'
                this.previewGemLevel = gem.level as 1 | 2 | 3 | 4 | 5
                this.selectEquipment(inst, false)
              } else {
                this.showMessage(`尚未铸成《${ac.artifact!.name}》，可前往【蒲元铸剑】查看`)
              }
            }
          }
        )
        this.detailContainer!.add(jumpBtn)
      }
    })

    // ===== Band 4：底部三才升阶快捷条（y = 504 .. 558） =====
    const footY = h - 68
    const footH = 52
    const fG = this.add.graphics()
    fG.fillStyle(InkColor.paperDeep, 0.78)
    fG.fillRoundedRect(pad, footY, contentW, footH, 5)
    fG.lineStyle(1, 0x9c7b38, 0.45)
    fG.strokeRoundedRect(pad, footY, contentW, footH, 5)
    this.detailContainer.add(fG)

    if (gem.level < 5) {
      const samePoolCount = this.equipmentManager.getGemCountByWuXingAndLevel(gem.wuXing, gem.level)
      const canSynth = samePoolCount >= 3

      this.detailContainer.add(
        inkText(this, pad + 14, footY + 17, `◆ 三才炼石升阶（同系 Lv.${gem.level} 库藏：${samePoolCount} / 3 颗）`, {
          size: 13,
          color: canSynth ? InkText.cinnabar : InkText.strong,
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
          canSynth
            ? '已集齐 3 颗同阶灵石，指定当前灵石为主石可 100% 锁定继承其 2 条词条类型！'
            : `再集齐 ${3 - samePoolCount} 颗同系 Lv.${gem.level} 灵石，即可三合一升阶至 Lv.${gem.level + 1}（主石锁词条）。`,
          { size: 12, color: InkText.wash, originX: 0, originY: 0.5 }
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
          color: '#825f12',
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
          { size: 12, color: InkText.wash, originX: 0, originY: 0.5 }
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
          textHex: '#245270',
          onClick: () => {
            SoundFX.bowSnap(0.22)
            this.showGemCompendiumMatrixDialog()
          }
        }
      )
      this.detailContainer.add(matBtn)
    }
  }

  // ==================== 6. 右栏模式 C：制式兵械详页 ====================

  private renderWeaponDetail(equip: EquipmentInstance, detail: any): void {
    const rarityStyle = INK_RARITY[equip.rarity as Rarity] ?? INK_RARITY.common
    const { pad, contentW } = this.resetDetailPanelFrame(rarityStyle.border)
    if (!this.detailContainer) return

    const headY = 18
    const headH = 92
    const hG = this.add.graphics()
    hG.fillStyle(rarityStyle.tint, 0.72)
    hG.fillRoundedRect(pad, headY, contentW, headH, 6)
    hG.lineStyle(1.1, rarityStyle.border, 0.6)
    hG.strokeRoundedRect(pad, headY, contentW, headH, 6)

    // 兵械方章
    hG.fillStyle(rarityStyle.border, 0.92)
    hG.fillRoundedRect(pad + 16, headY + 18, 56, 56, 5)
    this.detailContainer.add(hG)

    this.detailContainer.add(
      inkText(this, pad + 44, headY + 46, '兵械', {
        size: 16,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(this, pad + 86, headY + 32, detail.name, {
        size: 22,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const bonusParts: string[] = []
    if (detail.bonuses?.attack) bonusParts.push(`攻击 +${detail.bonuses.attack}`)
    if (detail.bonuses?.attackSpeed) bonusParts.push(`攻速 +${detail.bonuses.attackSpeed.toFixed(2)}`)
    if (detail.bonuses?.attackRange) bonusParts.push(`范围 +${detail.bonuses.attackRange}`)
    this.detailContainer.add(
      inkText(
        this,
        pad + 86,
        headY + 62,
        `${RarityNames[equip.rarity as Rarity] || '凡品'}  ｜  ${bonusParts.join(' · ') || '基础过渡属性'}`,
        { size: 13, color: InkText.wash, bold: true, originX: 0, originY: 0.5 }
      )
    )

    const equippedName = equip.equippedHeroId
      ? this.equipmentManager.getEquippedHeroName(equip.equippedHeroId)
      : ''
    this.detailContainer.add(
      inkText(
        this,
        pad + contentW - 16,
        headY + 46,
        equip.isEquipped ? `当前佩带：${equippedName}` : '闲置（可于武将页佩带）',
        {
          size: 13,
          color: equip.isEquipped ? InkText.cinnabar : InkText.faint,
          bold: equip.isEquipped,
          originX: 1,
          originY: 0.5
        }
      )
    )

    // 兵械志卡
    const descY = 128
    const descH = 104
    const dG = this.add.graphics()
    dG.fillStyle(0xfbf7ee, 0.96)
    dG.fillRoundedRect(pad, descY, contentW, descH, 6)
    dG.lineStyle(1, InkColor.inkFaint, 0.36)
    dG.strokeRoundedRect(pad, descY, contentW, descH, 6)
    this.detailContainer.add(dG)

    this.detailContainer.add(
      inkText(this, pad + 16, descY + 20, '◆ 兵械考略', {
        size: 13,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(
        this,
        pad + 16,
        descY + 42,
        detail.description || '三国行伍制式兵器，前期过渡使用，淘汰后可熔炼为【百炼玄铁】用于铸造本命神兵。',
        { size: 13, color: InkText.ink, wrapWidth: contentW - 32, lineSpacing: 4, originX: 0, originY: 0 }
      )
    )

    // 玄铁熔炼工坊卡
    const rarityIronMap: Record<string, number> = { common: 15, rare: 30, epic: 50, legendary: 80 }
    const ironYield = rarityIronMap[equip.rarity] || 20
    const meltY = 250
    const meltH = 124
    const mG = this.add.graphics()
    mG.fillStyle(InkColor.paperDeep, 0.72)
    mG.fillRoundedRect(pad, meltY, contentW, meltH, 6)
    mG.lineStyle(1.2, InkColor.cinnabar, 0.45)
    mG.strokeRoundedRect(pad, meltY, contentW, meltH, 6)
    this.detailContainer.add(mG)

    this.detailContainer.add(
      inkText(this, pad + 16, meltY + 24, `◆ 剑坊熔炼 · 预期产出 +${ironYield} 百炼玄铁`, {
        size: 14,
        color: InkText.cinnabar,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailContainer.add(
      inkText(
        this,
        pad + 16,
        meltY + 50,
        `当前库藏百炼玄铁：${this.equipmentManager.getRefinedIron()}。玄铁用于蒲元铸造本命神兵及洗练神兵五大基础词条。`,
        { size: 12, color: InkText.wash, wrapWidth: contentW - 32, originX: 0, originY: 0.5 }
      )
    )

    const salvageBtn = this.createStyledPillButton(
      pad + 124,
      meltY + 90,
      216,
      34,
      equip.isEquipped ? '已佩带（卸下后可熔炼）' : `熔炼为百炼玄铁 (+${ironYield})`,
      {
        active: !equip.isEquipped,
        accent: equip.isEquipped ? InkColor.inkFaint : InkColor.cinnabar,
        textHex: equip.isEquipped ? InkText.faint : InkText.cinnabar,
        onClick: () => {
          const res = this.equipmentManager.salvageGenericWeapon(equip.instanceId)
          this.showMessage(res.message)
          if (res.success) {
            SoundFX.thud(0.4)
            const remain = this.equipmentManager
              .getOwnedEquipment()
              .filter((e) => e.type === 'weapon')
            if (remain.length > 0) this.selectEquipment(remain[0], false)
            else {
              this.selectedEquipInstanceId = null
              this.refreshListContent(false)
              this.renderEmptyDetail('闲置制式兵械已熔炼完毕，可前往【蒲元铸剑】铸造本命神兵！')
            }
          }
        }
      }
    )

    const forgeLinkBtn = this.createStyledPillButton(
      pad + 322,
      meltY + 90,
      148,
      34,
      '前往蒲元铸剑坊 ▸',
      {
        active: false,
        accent: 0x8f6b18,
        textHex: '#825f12',
        onClick: () => {
          SoundFX.stamp(0.28)
          this.showPuyuanForgeDialog()
        }
      }
    )
    this.detailContainer.add([salvageBtn, forgeLinkBtn])
  }

  // ==================== 7. 工坊弹窗委托 ====================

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

  private showMessage(msg: string): void {
    inkToast(this, msg)
  }

  private autoSave(): void {
    SaveManager.getInstance().saveCurrent()
  }
}
