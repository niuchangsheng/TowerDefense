import Phaser from 'phaser'
import { Augment, StratagemCategory } from '@/types/augment'
import { AUGMENT_POOL, REPEATABLE_AUGMENTS } from '@/data/augments'
import { heroes, getHeroConfig } from '@/data/heroes'
import { AugmentManager } from '@/core/augment/AugmentManager'
import { AugmentSelectModal, getStratagemStyle, STRATAGEM_STYLE_MAP } from '@/ui/AugmentSelectModal'
import { AugmentStatusModal } from '@/ui/AugmentStatusModal'
import { WUXING_PALETTE } from '@/data/mechanics'
import { WuXing } from '@/types'
import {
  InkColor,
  InkText,
  INK_WUXING,
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  createPageBackButton,
  inkToast
} from '@/ui/InkTheme'
import { SoundFX } from '@/effects/SoundFX'

export type FilterTab =
  | 'all'
  | StratagemCategory
  | 'repeatable'
  | 'elemental'
  | 'hero'
  | 'general'
  | 'endless'

interface TabDef {
  key: FilterTab
  title: string
  accent: number
  textHex: string
}

interface CardVisualRef {
  augmentId: string
  aug: Augment
  y: number
  height: number
  drawBg: (selected: boolean, hovered: boolean) => void
  titleTxt: Phaser.GameObjects.Text
}

const WUXING_FILTER_ORDER: Array<{ key: WuXing | 'all'; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'metal', label: '金' },
  { key: 'water', label: '水' },
  { key: 'wood', label: '木' },
  { key: 'fire', label: '火' },
  { key: 'earth', label: '土' }
]

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥']

/**
 * 【天命锦囊】典藏专页（宋明水墨长卷版）
 *
 * UED 核心设计：
 * 1. 宋画长卷视觉体系：与主界面、乾坤经纬一脉相承的居中卷首题眉、宣纸矿物五色与版心暗晕；
 * 2. 策系筛选 + 模拟拆策顶栏：7 大策系胶囊与「模拟拆策 / 已选锦囊」演练台一目了然；
 * 3. 左栏锦囊名录卷：顺时针五行速筛 + 带水墨滑块的流畅滚轮列表 + 空态一键重置，彻底杜绝滚轮监听泄漏；
 * 4. 右栏精解卷轴：卷首名号典故 + 【原规则 → 质变后】对照与动态数值胶囊 + 实战三格指南 + 底部相生五环/同系快切。
 */
export default class AugmentCompendiumScene extends Phaser.Scene {
  private allAugments: Augment[] = []
  private filteredAugments: Augment[] = []
  private currentTab: FilterTab = 'all'
  private selectedWuXingFilter: WuXing | 'all' = 'all'
  private selectedAugmentId: string | null = null

  // 模拟拆锦囊演练管理器（独立沙盒实例）
  private simAugmentManager: AugmentManager = new AugmentManager()
  private simWaveStep: number = 0

  // 场景资源与容器
  private shanshuiBg: ShanshuiShaderHandle | null = null
  private headerContainer: Phaser.GameObjects.Container | null = null
  private toolbarContainer: Phaser.GameObjects.Container | null = null
  private leftPanelContainer: Phaser.GameObjects.Container | null = null
  private wuXingBarContainer: Phaser.GameObjects.Container | null = null
  private listContainer: Phaser.GameObjects.Container | null = null
  private listMaskGraphics: Phaser.GameObjects.Graphics | null = null
  private scrollbarTrackGfx: Phaser.GameObjects.Graphics | null = null
  private scrollbarThumbGfx: Phaser.GameObjects.Graphics | null = null
  private detailContainer: Phaser.GameObjects.Container | null = null

  // 列表滚动与卡片引用
  private listScrollY = 0
  private maxScrollLimit = 0
  private listAreaBounds = { x: 66, y: 168, w: 376, h: 522 }
  private cardRefs: CardVisualRef[] = []
  private wheelHandler?: (
    pointer: Phaser.Input.Pointer,
    gameObjects: Phaser.GameObjects.GameObject[],
    dx: number,
    dy: number
  ) => void

  constructor() {
    super({ key: 'AugmentCompendiumScene' })
  }

  init(data?: { augmentId?: string; volume?: string }): void {
    this.allAugments = [...AUGMENT_POOL, ...REPEATABLE_AUGMENTS]
    this.currentTab = 'all'
    this.selectedWuXingFilter = 'all'
    this.listScrollY = 0
    this.maxScrollLimit = 0
    this.selectedAugmentId = data?.augmentId || this.allAugments[0]?.id || null
    this.simAugmentManager.reset()
    this.simWaveStep = 0
    this.cardRefs = []
  }

  create(): void {
    SoundFX.unlock()

    this.events.once('shutdown', () => {
      if (this.wheelHandler) {
        this.input.off('wheel', this.wheelHandler)
        this.wheelHandler = undefined
      }
      if (this.listMaskGraphics) {
        this.listMaskGraphics.destroy()
        this.listMaskGraphics = null
      }
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
    })

    const width = this.cameras.main.width
    const height = this.cameras.main.height

    // 1. 宣纸底纹 + GLSL 水墨山水长卷
    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2028,
      includeAccents: true
    })

    // 2. 长卷边缘柔晕与版心细线
    this.createScrollFrame(width, height)

    // 3. 居中卷首题眉
    this.createHeader(width)

    // 4. 策系筛选与模拟演练顶栏
    this.renderToolbar(width)

    // 5. 左侧锦囊名录卷（一次性挂载唯一滚轮事件）
    this.buildLeftListShell(width, height)

    // 6. 右侧锦囊精解卷轴
    this.filterAndRenderList()

    // 7. 标准水墨返回按钮
    createPageBackButton(this, () => {
      SoundFX.stamp(0.4)
      try {
        this.scene.start('TitleScene')
      } catch (err) {
        console.error('Failed to return to TitleScene:', err)
      }
    })
  }

  // ==================== 1. 长卷底框与卷首题眉 ====================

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
    if (this.headerContainer) {
      this.headerContainer.destroy()
    }
    const centerX = Math.round(width / 2)
    this.headerContainer = this.add.container(centerX, 38)
    this.headerContainer.setDepth(10)

    const sealSize = 32
    const titleText = inkText(this, 0, -1, '天 命 锦 囊', {
      size: 26,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const subText = inkText(this, 0, 1, '五大典故策系 · 三十卷三国奇谋', {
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

    const sealText = inkText(this, Math.round(startX + sealSize / 2), 0, '策', {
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

  // ==================== 2. 策系筛选栏 + 模拟演练台 ====================

  private renderToolbar(width: number): void {
    if (this.toolbarContainer) {
      this.toolbarContainer.destroy()
    }
    this.toolbarContainer = this.add.container(0, 0)
    this.toolbarContainer.setDepth(10)

    const leftEdge = Math.round((width - 1148) / 2) // 66
    const rightEdge = leftEdge + 1148 // 1214
    const barY = 92

    const tabs: TabDef[] = [
      { key: 'all', title: '全部', accent: InkColor.cinnabar, textHex: InkText.cinnabar },
      {
        key: '五行异变策',
        title: '五行异变',
        accent: STRATAGEM_STYLE_MAP['五行异变策'].stroke,
        textHex: STRATAGEM_STYLE_MAP['五行异变策'].text
      },
      {
        key: '相生连环策',
        title: '相生连环',
        accent: STRATAGEM_STYLE_MAP['相生连环策'].stroke,
        textHex: STRATAGEM_STYLE_MAP['相生连环策'].text
      },
      {
        key: '攻防逆转策',
        title: '攻防逆转',
        accent: STRATAGEM_STYLE_MAP['攻防逆转策'].stroke,
        textHex: STRATAGEM_STYLE_MAP['攻防逆转策'].text
      },
      {
        key: '奇谋战法策',
        title: '奇谋战法',
        accent: STRATAGEM_STYLE_MAP['奇谋战法策'].stroke,
        textHex: STRATAGEM_STYLE_MAP['奇谋战法策'].text
      },
      {
        key: '观星借天策',
        title: '观星借天',
        accent: STRATAGEM_STYLE_MAP['观星借天策'].stroke,
        textHex: STRATAGEM_STYLE_MAP['观星借天策'].text
      },
      {
        key: 'repeatable',
        title: '无尽精进',
        accent: STRATAGEM_STYLE_MAP['无尽精进策'].stroke,
        textHex: STRATAGEM_STYLE_MAP['无尽精进策'].text
      }
    ]

    let tabX = leftEdge
    const tabGap = 8

    for (const tab of tabs) {
      const isActive = this.currentTab === tab.key
      const count = this.getTabCount(tab.key)
      const label = `${tab.title} ${count}`

      const txt = inkText(this, 0, 0, label, {
        size: 12,
        color: isActive ? '#fbf7ee' : InkText.strong,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const hasDot = tab.key !== 'all'
      const pillW = Math.round(txt.width + (hasDot ? 28 : 20))
      const pillH = 30
      const cx = Math.round(tabX + pillW / 2)

      const btn = this.add.container(cx, barY)
      const bg = this.add.graphics()

      const drawTabBg = (hovered: boolean) => {
        bg.clear()
        if (isActive) {
          bg.fillStyle(tab.accent, 0.96)
          bg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 5)
          bg.lineStyle(1.2, 0xf8f3e6, 0.55)
          bg.strokeRoundedRect(-pillW / 2 + 2, -pillH / 2 + 2, pillW - 4, pillH - 4, 3.5)
        } else {
          bg.fillStyle(hovered ? 0xf6f0e3 : InkColor.paperPanel, hovered ? 0.95 : 0.8)
          bg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 5)
          bg.lineStyle(1.1, hovered ? tab.accent : InkColor.inkFaint, hovered ? 0.85 : 0.38)
          bg.strokeRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 5)
        }
        if (hasDot) {
          bg.fillStyle(isActive ? 0xfbf7ee : tab.accent, isActive ? 0.9 : 0.9)
          bg.fillCircle(Math.round(-pillW / 2 + 11), 0, 3.2)
        }
      }
      drawTabBg(false)

      if (hasDot) {
        txt.setX(4)
      }

      const hit = this.add.zone(0, 0, pillW, pillH).setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => {
        if (!isActive) {
          drawTabBg(true)
          txt.setColor(tab.textHex)
        }
      })
      hit.on('pointerout', () => {
        if (!isActive) {
          drawTabBg(false)
          txt.setColor(InkText.strong)
        }
      })
      hit.on('pointerdown', () => {
        if (this.currentTab === tab.key) return
        SoundFX.stamp(0.28)
        this.currentTab = tab.key
        this.listScrollY = 0
        this.renderToolbar(width)
        this.filterAndRenderList()
      })

      btn.add([bg, txt, hit])
      this.toolbarContainer.add(btn)
      tabX += pillW + tabGap
    }

    // 右侧演练台操作按钮（自右向左齐边排布）
    const simPickedCount = this.simAugmentManager.getActiveAugments().length

    // 1. 已选构筑按钮
    const statusLabel = simPickedCount > 0 ? `已选构筑 (${simPickedCount})` : '已选构筑 (0)'
    const statusTxt = inkText(this, 0, 0, statusLabel, {
      size: 12,
      color: simPickedCount > 0 ? InkText.cinnabar : InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const statusW = Math.round(Math.max(106, statusTxt.width + 22))
    const statusCx = Math.round(rightEdge - statusW / 2)
    const statusBtn = this.add.container(statusCx, barY)
    const statusBg = this.add.graphics()
    const drawStatusBg = (hovered: boolean) => {
      statusBg.clear()
      statusBg.fillStyle(hovered ? 0xf6f0e3 : InkColor.paperPanel, 0.94)
      statusBg.fillRoundedRect(-statusW / 2, -15, statusW, 30, 5)
      statusBg.lineStyle(
        1.2,
        simPickedCount > 0 || hovered ? InkColor.cinnabar : InkColor.inkFaint,
        simPickedCount > 0 || hovered ? 0.85 : 0.48
      )
      statusBg.strokeRoundedRect(-statusW / 2, -15, statusW, 30, 5)
    }
    drawStatusBg(false)
    const statusHit = this.add.zone(0, 0, statusW, 30).setInteractive({ useHandCursor: true })
    statusHit.on('pointerover', () => drawStatusBg(true))
    statusHit.on('pointerout', () => drawStatusBg(false))
    statusHit.on('pointerdown', () => {
      SoundFX.thud(0.2)
      new AugmentStatusModal(
        this,
        this.simAugmentManager,
        () => {
          this.renderToolbar(width)
        },
        () => {
          this.simAugmentManager.reset()
          this.simWaveStep = 0
          const savedScroll = this.listScrollY
          this.renderToolbar(width)
          this.filterAndRenderList()
          this.scrollListTo(savedScroll, false)
          inkToast(this, '已清空已选锦囊，可重新模拟三选一或自由试装', 96)
        }
      )
    })
    statusBtn.add([statusBg, statusTxt, statusHit])

    // 2. 模拟拆策按钮（泥金鎏边印钮 + 矢量锦囊微标）
    const simW = 114
    const simCx = Math.round(statusCx - statusW / 2 - 10 - simW / 2)
    const simBtn = this.add.container(simCx, barY)
    const simBg = this.add.graphics()
    const drawSimBg = (hovered: boolean) => {
      simBg.clear()
      simBg.fillStyle(hovered ? 0xa37820 : 0x8f6b18, 0.96)
      simBg.fillRoundedRect(-simW / 2, -15, simW, 30, 5)
      simBg.lineStyle(1.1, 0xf6e6be, 0.72)
      simBg.strokeRoundedRect(-simW / 2 + 2, -13, simW - 4, 26, 3.5)

      // 小型锦囊矢量微标
      const ix = -36
      simBg.lineStyle(1.3, 0xfbf7ee, 0.95)
      simBg.strokeRoundedRect(ix - 5, -4, 10, 10, 3)
      simBg.lineBetween(ix - 3, -4, ix - 4, -7)
      simBg.lineBetween(ix + 3, -4, ix + 4, -7)
      simBg.lineBetween(ix - 4, -7, ix + 4, -7)
    }
    drawSimBg(false)
    const simTxt = inkText(this, 8, 0, '模拟拆策', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const simHit = this.add.zone(0, 0, simW, 30).setInteractive({ useHandCursor: true })
    simHit.on('pointerover', () => drawSimBg(true))
    simHit.on('pointerout', () => drawSimBg(false))
    simHit.on('pointerdown', () => this.openSimulateDraftModal(width))
    simBtn.add([simBg, simTxt, simHit])

    this.toolbarContainer.add([statusBtn, simBtn])
  }

  public getTabCount(tab: FilterTab): number {
    return this.allAugments.filter((a) => this.matchesTab(a, tab)).length
  }

  public matchesTab(a: Augment, tab: FilterTab): boolean {
    switch (tab) {
      case 'all':
        return true
      case '五行异变策':
      case '相生连环策':
      case '攻防逆转策':
      case '奇谋战法策':
      case '观星借天策':
        return !a.repeatable && a.stratagemCategory === tab
      case 'elemental':
        return a.category === 'elemental' && !a.id.startsWith('aug_endless_') && !a.repeatable
      case 'hero':
        return a.category === 'hero'
      case 'general':
        return a.category === 'general' && !a.repeatable && !a.id.startsWith('aug_endless_')
      case 'endless':
        return a.id.startsWith('aug_endless_')
      case 'repeatable':
        return Boolean(a.repeatable)
      default:
        return true
    }
  }

  private openSimulateDraftModal(width: number): void {
    SoundFX.stamp(0.32)
    const simWaves = [1, 4, 7, 10, 13]
    const currentWave = simWaves[this.simWaveStep % simWaves.length]

    if (this.simAugmentManager.getActiveAugments().length >= 5 && this.simWaveStep >= 5) {
      this.simAugmentManager.reset()
      this.simWaveStep = 0
      inkToast(this, '已重置 5 次选策模拟，重新开启第 1 轮三选一', 90)
    }

    this.simAugmentManager.grantInstantStratagem()
    const deployedHeroIds = heroes.map((h) => h.id)
    const deployedWuXing: WuXing[] = ['metal', 'wood', 'water', 'fire', 'earth']

    new AugmentSelectModal(
      this,
      this.simAugmentManager,
      deployedHeroIds,
      deployedWuXing,
      (selected) => {
        this.simWaveStep++
        this.selectedAugmentId = selected.id
        this.renderToolbar(width)
        this.filterAndRenderList()
        this.ensureCardVisible(selected.id)
        inkToast(
          this,
          `已选《${selected.name}》（Wave ${currentWave} · ${this.simAugmentManager.getActiveAugments().length}/5）`,
          96
        )
      },
      () => {
        this.renderToolbar(width)
      },
      { backdropAlpha: 0.62 }
    )
  }

  // ==================== 3. 左栏：锦囊名录卷（五行速筛 + 可滚列表 + 水墨滑块） ====================

  private buildLeftListShell(width: number, height: number): void {
    const leftX = Math.round((width - 1148) / 2) // 66
    const listY = 122
    const listW = 376
    const listH = height - listY - 22 // 576

    this.leftPanelContainer = this.add.container(leftX, listY)
    this.leftPanelContainer.setDepth(10)

    const panelBg = this.add.graphics()
    panelBg.fillStyle(0xf5f0e5, 0.96)
    panelBg.fillRoundedRect(0, 0, listW, listH, 6)
    panelBg.lineStyle(1.3, InkColor.inkFaint, 0.44)
    panelBg.strokeRoundedRect(0, 0, listW, listH, 6)
    drawCornerBrackets(panelBg, 5, 5, listW - 10, listH - 10, 10, 0x8f7a5a, 0.45)

    // 顶部五行筛选条底板
    panelBg.fillStyle(0xefe9db, 0.94)
    panelBg.fillRoundedRect(1, 1, listW - 2, 42, { tl: 6, tr: 6, bl: 0, br: 0 })
    panelBg.lineStyle(1, InkColor.inkFaint, 0.28)
    panelBg.lineBetween(1, 43, listW - 1, 43)
    this.leftPanelContainer.add(panelBg)

    // 五行筛选按钮容器
    this.wuXingBarContainer = this.add.container(0, 0)
    this.leftPanelContainer.add(this.wuXingBarContainer)
    this.renderWuXingFilterBar(listW)

    // 列表滚动视口与几何遮罩
    const scrollTopY = listY + 46
    const scrollViewH = listH - 52
    this.listAreaBounds = { x: leftX, y: scrollTopY, w: listW, h: scrollViewH }

    if (this.listMaskGraphics) {
      this.listMaskGraphics.destroy()
    }
    this.listMaskGraphics = this.make.graphics({ x: 0, y: 0 })
    this.listMaskGraphics.fillStyle(0xffffff, 1)
    this.listMaskGraphics.fillRect(leftX + 2, scrollTopY, listW - 12, scrollViewH)
    const mask = this.listMaskGraphics.createGeometryMask()

    this.listContainer = this.add.container(leftX, scrollTopY)
    this.listContainer.setDepth(11)
    this.listContainer.setMask(mask)

    // 右侧纤细水墨滚动条轨道 + 滑块
    this.scrollbarTrackGfx = this.add.graphics()
    this.scrollbarThumbGfx = this.add.graphics()
    this.leftPanelContainer.add([this.scrollbarTrackGfx, this.scrollbarThumbGfx])

    // 唯一滚轮监听（绝不重复绑定）
    if (this.wheelHandler) {
      this.input.off('wheel', this.wheelHandler)
    }
    this.wheelHandler = (
      pointer: Phaser.Input.Pointer,
      _gameObjects: Phaser.GameObjects.GameObject[],
      _dx: number,
      dy: number
    ) => {
      if (this.maxScrollLimit <= 0 || !this.listContainer) return
      const b = this.listAreaBounds
      if (pointer.x < b.x || pointer.x > b.x + b.w || pointer.y < b.y || pointer.y > b.y + b.h) {
        return
      }
      this.scrollListTo(this.listScrollY - dy * 0.72, true)
    }
    this.input.on('wheel', this.wheelHandler)
  }

  private renderWuXingFilterBar(listW: number): void {
    if (!this.wuXingBarContainer) return
    this.wuXingBarContainer.removeAll(true)

    let fx = 12
    const fy = 22

    for (const wf of WUXING_FILTER_ORDER) {
      const isAct = this.selectedWuXingFilter === wf.key
      const pal = wf.key !== 'all' ? WUXING_PALETTE[wf.key] : null
      const pillW = wf.key === 'all' ? 46 : 36
      const pillH = 24
      const cx = Math.round(fx + pillW / 2)

      const btn = this.add.container(cx, fy)
      const bg = this.add.graphics()

      const drawPill = (hovered: boolean) => {
        bg.clear()
        if (isAct) {
          bg.fillStyle(pal ? pal.color : InkColor.cinnabar, 0.96)
          bg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 4)
        } else {
          bg.fillStyle(hovered ? (pal ? pal.lightBg : 0xf7f2e7) : 0xf4eee2, 0.94)
          bg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 4)
          bg.lineStyle(1, pal ? pal.border : InkColor.inkFaint, hovered ? 0.9 : 0.45)
          bg.strokeRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 4)
        }
      }
      drawPill(false)

      const txt = inkText(this, 0, 0, wf.label, {
        size: 12,
        color: isAct ? '#fbf7ee' : pal ? pal.hex : InkText.strong,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const hit = this.add.zone(0, 0, pillW, pillH).setInteractive({ useHandCursor: true })
      hit.on('pointerover', () => {
        if (!isAct) drawPill(true)
      })
      hit.on('pointerout', () => {
        if (!isAct) drawPill(false)
      })
      hit.on('pointerdown', () => {
        if (this.selectedWuXingFilter === wf.key) return
        SoundFX.thud(0.15)
        this.selectedWuXingFilter = wf.key
        this.listScrollY = 0
        this.renderWuXingFilterBar(listW)
        this.filterAndRenderList()
      })

      btn.add([bg, txt, hit])
      this.wuXingBarContainer.add(btn)
      fx += pillW + 6
    }

    // 右侧实时卷数统计（稍后在 filterAndRenderList 更新）
    const countTxt = inkText(this, listW - 12, fy, '', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    countTxt.setName('wxCountTxt')
    this.wuXingBarContainer.add(countTxt)
  }

  private scrollListTo(targetScrollY: number, animate: boolean): void {
    if (!this.listContainer) return
    this.listScrollY = Phaser.Math.Clamp(Math.round(targetScrollY), -this.maxScrollLimit, 0)
    const destY = Math.round(this.listAreaBounds.y + this.listScrollY)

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

    if (this.maxScrollLimit <= 0) return

    const trackX = this.listAreaBounds.w - 9
    const trackTop = 52
    const trackH = this.listAreaBounds.h - 12
    const totalContentH = this.listAreaBounds.h + this.maxScrollLimit
    const thumbH = Math.max(36, Math.round((this.listAreaBounds.h / totalContentH) * trackH))
    const progress = Math.abs(this.listScrollY) / this.maxScrollLimit
    const thumbY = Math.round(trackTop + progress * (trackH - thumbH))

    this.scrollbarTrackGfx.fillStyle(InkColor.inkFaint, 0.14)
    this.scrollbarTrackGfx.fillRoundedRect(trackX, trackTop, 4, trackH, 2)

    this.scrollbarThumbGfx.fillStyle(0x8f7a5a, 0.68)
    this.scrollbarThumbGfx.fillRoundedRect(trackX, thumbY, 4, thumbH, 2)
  }

  private filterAndRenderList(): void {
    this.filteredAugments = this.allAugments.filter((a) => {
      if (!this.matchesTab(a, this.currentTab)) return false
      if (this.selectedWuXingFilter !== 'all') {
        return Boolean(a.wuXingRequirement && a.wuXingRequirement.includes(this.selectedWuXingFilter))
      }
      return true
    })

    // 刷新左侧卷数显示
    const countTxt = this.wuXingBarContainer?.getByName('wxCountTxt') as
      | Phaser.GameObjects.Text
      | undefined
    if (countTxt) {
      countTxt.setText(`${this.filteredAugments.length} 卷`)
    }

    if (!this.listContainer) return
    this.listContainer.removeAll(true)
    this.cardRefs = []
    this.listScrollY = 0
    this.listContainer.setY(this.listAreaBounds.y)

    if (this.filteredAugments.length === 0) {
      this.maxScrollLimit = 0
      this.updateScrollbar()
      this.renderEmptyListState()
      this.selectedAugmentId = null
      this.renderDetailPanel()
      return
    }

    const cardW = this.listAreaBounds.w - 28 // 348px，为右侧滑块留足空隙
    const cardH = 72
    const gap = 8
    const padX = 10
    const padY = 8

    let currentY = padY
    for (const aug of this.filteredAugments) {
      const { container, ref } = this.createAugmentCard(padX, currentY, cardW, cardH, aug)
      this.listContainer.add(container)
      this.cardRefs.push(ref)
      currentY += cardH + gap
    }

    const totalHeight = currentY + padY
    this.maxScrollLimit = Math.max(0, totalHeight - this.listAreaBounds.h)
    this.updateScrollbar()

    if (!this.filteredAugments.some((a) => a.id === this.selectedAugmentId)) {
      this.selectAugment(this.filteredAugments[0].id, false)
    } else if (this.selectedAugmentId) {
      this.refreshCardHighlight(this.selectedAugmentId)
      this.renderDetailPanel()
    }
  }

  private renderEmptyListState(): void {
    if (!this.listContainer) return
    const cx = Math.round((this.listAreaBounds.w - 10) / 2)
    const cy = Math.round(this.listAreaBounds.h / 2 - 20)

    const msg = inkText(this, cx, cy, '当前策系与五行筛选暂无匹配锦囊', {
      size: 13,
      color: InkText.faint,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const btnW = 112
    const btnH = 30
    const resetBtn = this.add.container(cx, cy + 38)
    const bg = this.add.graphics()
    const drawReset = (hovered: boolean) => {
      bg.clear()
      bg.fillStyle(hovered ? InkColor.cinnabar : InkColor.paperDeep, 0.94)
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 4)
      bg.lineStyle(1.1, InkColor.cinnabar, 0.8)
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 4)
    }
    drawReset(false)

    const txt = inkText(this, 0, 0, '重置全部筛选', {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const hit = this.add.zone(0, 0, btnW, btnH).setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      drawReset(true)
      txt.setColor('#fbf7ee')
    })
    hit.on('pointerout', () => {
      drawReset(false)
      txt.setColor(InkText.cinnabar)
    })
    hit.on('pointerdown', () => {
      SoundFX.stamp(0.28)
      this.currentTab = 'all'
      this.selectedWuXingFilter = 'all'
      this.renderToolbar(this.cameras.main.width)
      this.renderWuXingFilterBar(this.listAreaBounds.w)
      this.filterAndRenderList()
    })
    resetBtn.add([bg, txt, hit])
    this.listContainer.add([msg, resetBtn])
  }

  /**
   * 极简左栏宣纸卡片（348 × 72，左 4px 矿物色条，杜绝文字拥挤与裁切）
   */
  private createAugmentCard(
    x: number,
    y: number,
    w: number,
    h: number,
    aug: Augment
  ): { container: Phaser.GameObjects.Container; ref: CardVisualRef } {
    const container = this.add.container(Math.round(x), Math.round(y))
    const style = getStratagemStyle(aug)
    const bg = this.add.graphics()

    const drawBg = (selected: boolean, hovered: boolean) => {
      bg.clear()
      const fill = selected ? 0xfffdf8 : hovered ? 0xfcf9f2 : 0xf9f6ee
      bg.fillStyle(fill, 0.98)
      bg.fillRoundedRect(0, 0, w, h, 5)
      bg.lineStyle(
        selected ? 1.8 : hovered ? 1.3 : 1.0,
        selected ? InkColor.cinnabar : hovered ? style.stroke : InkColor.inkFaint,
        selected ? 0.96 : hovered ? 0.78 : 0.34
      )
      bg.strokeRoundedRect(0, 0, w, h, 5)

      // 左侧 4px 策系矿物色条
      bg.fillStyle(selected ? InkColor.cinnabar : style.stroke, 0.94)
      bg.fillRoundedRect(0, 0, 4, h, { tl: 5, bl: 5, tr: 0, br: 0 })
    }

    const isSelected = this.selectedAugmentId === aug.id
    const isInBuild = this.isAugmentInSimBuild(aug.id)
    drawBg(isSelected, false)
    container.add(bg)

    // 第一行：锦囊名 + （已装小印） + 右对齐契合小牌
    const titleTxt = inkText(this, 14, 22, aug.name, {
      size: 16,
      variant: 'calligraphy',
      color: isSelected ? InkText.cinnabar : '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    if (isInBuild) {
      const bLeft = Math.round(14 + titleTxt.width + 6)
      const bG = this.add.graphics()
      bG.fillStyle(InkColor.cinnabar, 0.95)
      bG.fillRoundedRect(bLeft, 13, 34, 18, 3)
      const bT = inkText(this, bLeft + 17, 22, '已装', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      container.add([bG, bT])
    }

    const affinLabel = this.getCompactAffinityTag(aug)
    const affinTxt = inkText(this, w - 16, 22, affinLabel, {
      size: 12,
      color: style.text,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    const affinW = Math.round(affinTxt.width + 14)
    const affinBg = this.add.graphics()
    affinBg.fillStyle(style.tint, 0.96)
    affinBg.fillRoundedRect(w - 9 - affinW, 12, affinW, 20, 3)
    affinBg.lineStyle(0.9, style.stroke, 0.48)
    affinBg.strokeRoundedRect(w - 9 - affinW, 12, affinW, 20, 3)

    // 第二行：四字词头 + 一句话精炼亮点（高对比加粗，绝不发虚）
    const shortMech = this.getShortMechanismTag(aug)
    const mechTxt = inkText(this, 14, 49, shortMech, {
      size: 12,
      color: style.text,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const highlightX = Math.round(14 + mechTxt.width + 6)
    const remainW = Math.max(80, w - highlightX - 12)
    const maxChars = Math.max(8, Math.floor(remainW / 12.4))
    const rawHighlight = this.getConciseCoreEffect(aug)
    const oneLine =
      rawHighlight.length > maxChars ? `${rawHighlight.slice(0, maxChars - 1)}…` : rawHighlight

    const subTxt = inkText(this, highlightX, 49, `· ${oneLine}`, {
      size: 12,
      color: '#383228',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const hit = this.add
      .zone(Math.round(w / 2), Math.round(h / 2), w, h)
      .setInteractive({ useHandCursor: true })

    hit.on('pointerover', () => {
      if (this.selectedAugmentId !== aug.id) {
        drawBg(false, true)
      }
    })
    hit.on('pointerout', () => {
      if (this.selectedAugmentId !== aug.id) {
        drawBg(false, false)
      }
    })
    hit.on('pointerdown', () => {
      SoundFX.thud(0.18)
      this.selectAugment(aug.id, false)
    })

    container.add([affinBg, titleTxt, affinTxt, mechTxt, subTxt, hit])

    return {
      container,
      ref: { augmentId: aug.id, aug, y, height: h, drawBg, titleTxt }
    }
  }

  private selectAugment(id: string, ensureVisible = false): void {
    this.selectedAugmentId = id
    this.refreshCardHighlight(id)
    if (ensureVisible) {
      this.ensureCardVisible(id)
    }
    this.renderDetailPanel()
  }

  private refreshCardHighlight(selectedId: string): void {
    for (const ref of this.cardRefs) {
      const active = ref.augmentId === selectedId
      ref.drawBg(active, false)
      ref.titleTxt.setColor(active ? InkText.cinnabar : InkText.strong)
    }
  }

  private ensureCardVisible(id: string): void {
    const ref = this.cardRefs.find((r) => r.augmentId === id)
    if (!ref || this.maxScrollLimit <= 0) return
    const viewTop = -this.listScrollY
    const viewBottom = viewTop + this.listAreaBounds.h
    if (ref.y < viewTop + 8) {
      this.scrollListTo(-(ref.y - 8), true)
    } else if (ref.y + ref.height > viewBottom - 8) {
      this.scrollListTo(-(ref.y + ref.height - this.listAreaBounds.h + 8), true)
    }
  }

  // ==================== 4. 右栏：锦囊精解卷轴（零留白空洞 · 原规则对照 · 实战三格 · 快切栏） ====================

  private isAugmentInSimBuild(augmentId: string): boolean {
    return this.simAugmentManager.getActiveAugments().some((a) => a.id === augmentId)
  }

  private toggleAugmentInSimBuild(aug: Augment): void {
    const active = this.simAugmentManager.getActiveAugments()
    const existsIdx = active.findIndex((a) => a.id === aug.id)

    if (existsIdx !== -1 && !aug.repeatable) {
      // 从模拟构筑中移出该锦囊并重建其余累加效果
      const remaining = active.filter((_, idx) => idx !== existsIdx)
      this.simAugmentManager.reset()
      for (const item of remaining) {
        this.simAugmentManager.selectAugment(item)
      }
      this.simWaveStep = remaining.length
      SoundFX.bowSnap(0.22)
      inkToast(this, `已从模拟构筑移出《${aug.name}》（当前 ${remaining.length}/5）`, 96)
    } else {
      if (active.length >= 5) {
        SoundFX.thud(0.25)
        inkToast(this, '模拟构筑已满 5 卷（单局上限），可先点击右上【已选构筑】调整或清空', 96)
        return
      }
      this.simAugmentManager.selectAugment(aug)
      this.simWaveStep = this.simAugmentManager.getActiveAugments().length
      SoundFX.stamp(0.32)
      inkToast(
        this,
        `已试装《${aug.name}》进模拟构筑（${this.simAugmentManager.getActiveAugments().length}/5）`,
        96
      )
    }

    const savedScroll = this.listScrollY
    this.renderToolbar(this.cameras.main.width)
    this.filterAndRenderList()
    this.scrollListTo(savedScroll, false)
  }

  private getBucketAttributionLabel(aug: Augment): { label: string; color: string; bg: number; border: number } {
    const ef = aug.effects
    if (ef.vulnerabilityBonus) {
      return { label: '易伤区加算', color: '#4f3566', bg: 0xede7f0, border: 0x6b4c7a }
    }
    if (ef.damageIncreaseBonus || ef.reactionDamageMultiplier) {
      return { label: '增伤区加算', color: '#2c5929', bg: 0xe7efe2, border: 0x3b6b38 }
    }
    if (ef.attackPercentBonus) {
      return { label: '攻击区加算', color: '#992b22', bg: 0xf4e8e3, border: 0xa33229 }
    }
    if (ef.critRateBonus || ef.critDamageBonus) {
      return { label: '暴击乘区', color: '#78520e', bg: 0xf2ebd8, border: 0x8f6b18 }
    }
    return { label: '纯机制质变', color: '#1d4663', bg: 0xe4edf1, border: 0x295b7a }
  }

  private renderDetailPanel(): void {
    const width = this.cameras.main.width
    const height = this.cameras.main.height
    const leftEdge = Math.round((width - 1148) / 2) // 66
    const detailX = leftEdge + 376 + 16 // 458
    const detailY = 122
    const detailW = 756
    const detailH = height - detailY - 22 // 576

    if (this.detailContainer) {
      this.detailContainer.destroy()
    }
    this.detailContainer = this.add.container(detailX, detailY)
    this.detailContainer.setDepth(10)

    const aug = this.allAugments.find((a) => a.id === this.selectedAugmentId)
    const style = aug ? getStratagemStyle(aug) : STRATAGEM_STYLE_MAP['奇谋战法策']

    const panelBg = this.add.graphics()
    panelBg.fillStyle(0xf5f0e5, 0.96)
    panelBg.fillRoundedRect(0, 0, detailW, detailH, 6)
    panelBg.lineStyle(1.3, aug ? style.stroke : InkColor.inkFaint, aug ? 0.62 : 0.42)
    panelBg.strokeRoundedRect(0, 0, detailW, detailH, 6)
    panelBg.fillStyle(style.stroke, 0.94)
    panelBg.fillRoundedRect(0, 0, detailW, 4, { tl: 6, tr: 6, bl: 0, br: 0 })
    drawCornerBrackets(panelBg, 6, 8, detailW - 12, detailH - 14, 10, 0x8f7a5a, 0.42)
    this.detailContainer.add(panelBg)

    if (!aug) {
      const emptyTxt = inkText(this, Math.round(detailW / 2), Math.round(detailH / 2), '请从左侧名录择一锦囊览阅', {
        size: 16,
        color: '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      this.detailContainer.add(emptyTxt)
      return
    }

    const padX = 24
    const contentW = detailW - padX * 2 // 708px

    // ===== Band 1：卷首名号 + 词头胶囊 + 右侧试装构筑 / 名将跳转 / 策系印 + 典故题跋 =====
    const headBg = this.add.graphics()
    headBg.fillStyle(style.tint, 0.58)
    headBg.fillRoundedRect(1, 4, detailW - 2, 88, { tl: 2, tr: 2, bl: 0, br: 0 })
    headBg.lineStyle(1, style.stroke, 0.25)
    headBg.lineBetween(padX, 92, detailW - padX, 92)
    this.detailContainer.add(headBg)

    const titleY = 34
    const title = inkText(this, padX, titleY, `《${aug.name}》`, {
      size: 24,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.detailContainer.add(title)

    const mechLabel = (aug.mechanismTitle || aug.subtitle || '').replace(/^【|】$/g, '')
    if (mechLabel) {
      const mechLeft = Math.round(padX + title.width + 10)
      const mechTxt = inkText(this, mechLeft + 9, titleY, mechLabel, {
        size: 12,
        color: style.text,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const mechW = Math.round(mechTxt.width + 18)
      const mechBg = this.add.graphics()
      mechBg.fillStyle(0xfcf9f2, 0.98)
      mechBg.fillRoundedRect(mechLeft, titleY - 11, mechW, 22, 4)
      mechBg.lineStyle(1.1, style.stroke, 0.65)
      mechBg.strokeRoundedRect(mechLeft, titleY - 11, mechW, 22, 4)
      this.detailContainer.add([mechBg, mechTxt])
    }

    // 右侧按钮组自右向左对齐：策系方印 ← 试装构筑按钮 ← （可选）名将直达按钮
    const cleanSealLabel = style.label.replace(/^【|】$/g, '')
    const sealTxt = inkText(this, 0, titleY, cleanSealLabel, {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const sealW = Math.round(sealTxt.width + 18)
    const sealLeft = detailW - padX - sealW
    sealTxt.setX(Math.round(sealLeft + sealW / 2))

    const sealBg = this.add.graphics()
    sealBg.fillStyle(style.badgeBg, 0.96)
    sealBg.fillRoundedRect(sealLeft, titleY - 13, sealW, 26, 4)
    sealBg.lineStyle(1, 0xf8f3e6, 0.65)
    sealBg.strokeRoundedRect(sealLeft + 2.5, titleY - 10.5, sealW - 5, 21, 2.5)
    this.detailContainer.add([sealBg, sealTxt])

    // 自由试装进模拟构筑切换钮
    const inBuild = this.isAugmentInSimBuild(aug.id)
    const simToggleLabel = inBuild && !aug.repeatable ? '✓ 移出构筑' : '＋ 试装构筑'
    const simToggleTxt = inkText(this, 0, 0, simToggleLabel, {
      size: 12,
      color: inBuild && !aug.repeatable ? '#fbf7ee' : '#78520e',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const simToggleW = Math.round(simToggleTxt.width + 18)
    const simToggleLeft = sealLeft - 8 - simToggleW
    const simToggleBtn = this.add.container(Math.round(simToggleLeft + simToggleW / 2), titleY)
    const simToggleBg = this.add.graphics()
    const drawSimToggle = (hovered: boolean) => {
      simToggleBg.clear()
      if (inBuild && !aug.repeatable) {
        simToggleBg.fillStyle(hovered ? 0xb53a32 : InkColor.cinnabar, 0.96)
        simToggleBg.fillRoundedRect(-simToggleW / 2, -13, simToggleW, 26, 4)
      } else {
        simToggleBg.fillStyle(hovered ? 0xf6eed8 : 0xfcf9f2, 0.98)
        simToggleBg.fillRoundedRect(-simToggleW / 2, -13, simToggleW, 26, 4)
        simToggleBg.lineStyle(1.1, 0x8f6b18, hovered ? 0.95 : 0.72)
        simToggleBg.strokeRoundedRect(-simToggleW / 2, -13, simToggleW, 26, 4)
      }
    }
    drawSimToggle(false)
    const simToggleHit = this.add.zone(0, 0, simToggleW, 26).setInteractive({ useHandCursor: true })
    simToggleHit.on('pointerover', () => drawSimToggle(true))
    simToggleHit.on('pointerout', () => drawSimToggle(false))
    simToggleHit.on('pointerdown', () => this.toggleAugmentInSimBuild(aug))
    simToggleBtn.add([simToggleBg, simToggleTxt, simToggleHit])
    this.detailContainer.add(simToggleBtn)

    if (aug.heroRequirement) {
      const hCfg = getHeroConfig(aug.heroRequirement)
      if (hCfg) {
        const jTxt = inkText(this, 0, 0, `查看${hCfg.name} ▸`, {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const jW = Math.round(jTxt.width + 16)
        const jCx = Math.round(simToggleLeft - 8 - jW / 2)
        const jBtn = this.add.container(jCx, titleY)
        const jBg = this.add.graphics()
        const drawJump = (hovered: boolean) => {
          jBg.clear()
          jBg.fillStyle(hovered ? InkColor.cinnabar : 0xfcf9f2, 0.98)
          jBg.fillRoundedRect(-jW / 2, -13, jW, 26, 4)
          jBg.lineStyle(1.1, InkColor.cinnabar, 0.85)
          jBg.strokeRoundedRect(-jW / 2, -13, jW, 26, 4)
        }
        drawJump(false)
        const jHit = this.add.zone(0, 0, jW, 26).setInteractive({ useHandCursor: true })
        jHit.on('pointerover', () => {
          drawJump(true)
          jTxt.setColor('#fbf7ee')
        })
        jHit.on('pointerout', () => {
          drawJump(false)
          jTxt.setColor(InkText.cinnabar)
        })
        jHit.on('pointerdown', () => {
          SoundFX.stamp(0.28)
          this.scene.start('HeroListScene', { heroId: hCfg.id })
        })
        jBtn.add([jBg, jTxt, jHit])
        this.detailContainer.add(jBtn)
      }
    }

    // 典故题跋（清晰深褐正文）
    const loreOneLine = aug.historicalLore || aug.subtitle || ''
    const loreTxt = inkText(this, padX + 2, 70, `“${loreOneLine}”`, {
      size: 13,
      color: '#383228',
      bold: false,
      wrapWidth: contentW - 4,
      originX: 0,
      originY: 0.5
    })
    this.detailContainer.add(loreTxt)

    // ===== Band 2：核心机制改写对照卡（y = 104 .. 332，高 228px） =====
    const effectY = 104
    const effectH = 228
    const effectCard = this.add.container(padX, effectY)

    const eBg = this.add.graphics()
    eBg.fillStyle(0xfcf9f2, 0.98)
    eBg.fillRoundedRect(0, 0, contentW, effectH, 6)
    eBg.lineStyle(1.3, style.stroke, 0.65)
    eBg.strokeRoundedRect(0, 0, contentW, effectH, 6)
    eBg.fillStyle(style.stroke, 0.94)
    eBg.fillRoundedRect(0, 0, 4, effectH, { tl: 6, bl: 6, tr: 0, br: 0 })

    const eTagW = 72
    eBg.fillStyle(style.badgeBg, 0.95)
    eBg.fillRoundedRect(16, 12, eTagW, 22, 4)
    const eTagTxt = inkText(this, 16 + eTagW / 2, 23, '机制改写', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    // 乘区归属徽标（严格呼应四独立乘区法则）
    const bucketInfo = this.getBucketAttributionLabel(aug)
    const bTagLeft = 16 + eTagW + 8
    const bTagTxt = inkText(this, bTagLeft + 8, 23, bucketInfo.label, {
      size: 12,
      color: bucketInfo.color,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const bTagW = Math.round(bTagTxt.width + 16)
    eBg.fillStyle(bucketInfo.bg, 0.96)
    eBg.fillRoundedRect(bTagLeft, 12, bTagW, 22, 4)
    eBg.lineStyle(1, bucketInfo.border, 0.6)
    eBg.strokeRoundedRect(bTagLeft, 12, bTagW, 22, 4)

    effectCard.add([eBg, eTagTxt, bTagTxt])

    if (aug.targetDimension) {
      const cleanDim = aug.targetDimension.replace(/\s*\([a-zA-Z0-9_\s]+\)/g, '').trim()
      const dimTxt = inkText(this, contentW - 16, 23, `作用维度：${cleanDim}`, {
        size: 12,
        color: style.text,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      effectCard.add(dimTxt)
    }

    // 子块 A：原规则（明宣暖底，去脏底）
    const beforeClean = (aug.ruleBefore || '常规基础战斗规则结算。').replace(/^原规则：\s*/, '').trim()
    const beforeTxt = inkText(this, 78, 50, beforeClean, {
      size: 12,
      color: '#383228',
      bold: true,
      wrapWidth: contentW - 96,
      lineSpacing: 2,
      originX: 0,
      originY: 0
    })
    const beforeBoxH = Math.max(30, Math.round(beforeTxt.height + 12))
    const beforeBoxY = 44
    beforeTxt.setY(Math.round(beforeBoxY + (beforeBoxH - beforeTxt.height) / 2))

    const beforeG = this.add.graphics()
    beforeG.fillStyle(0xf1ece0, 0.96)
    beforeG.fillRoundedRect(16, beforeBoxY, contentW - 32, beforeBoxH, 4)
    beforeG.fillStyle(0x6e6659, 0.92)
    beforeG.fillRoundedRect(24, Math.round(beforeBoxY + beforeBoxH / 2 - 9), 46, 18, 3)

    const beforeBadge = inkText(this, 47, Math.round(beforeBoxY + beforeBoxH / 2), '原规则', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    effectCard.add([beforeG, beforeBadge, beforeTxt])

    // 子块 B：奇谋质变（朱砂柔光高显聚焦框）
    const afterTopY = beforeBoxY + beforeBoxH + 10
    const pillRowY = effectH - 25
    const afterBoxH = Math.max(66, pillRowY - 24 - afterTopY)

    const afterG = this.add.graphics()
    afterG.fillStyle(0xfffaf2, 0.98)
    afterG.fillRoundedRect(16, afterTopY, contentW - 32, afterBoxH, 5)
    afterG.lineStyle(1, InkColor.cinnabar, 0.36)
    afterG.strokeRoundedRect(16, afterTopY, contentW - 32, afterBoxH, 5)
    afterG.fillStyle(InkColor.cinnabar, 0.95)
    afterG.fillRoundedRect(24, afterTopY + 11, 46, 20, 3)

    const afterBadge = inkText(this, 47, afterTopY + 21, '质变后', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const coreEffectStr = this.getConciseCoreEffect(aug)
    const coreEffectTxt = inkText(this, 80, afterTopY + 10, coreEffectStr, {
      size: 14,
      color: '#1f1b16',
      bold: true,
      wrapWidth: contentW - 104,
      lineSpacing: 3,
      originX: 0,
      originY: 0
    })
    effectCard.add([afterG, afterBadge, coreEffectTxt])

    // 底部数值胶囊条
    const pillDivG = this.add.graphics()
    pillDivG.lineStyle(1, InkColor.inkFaint, 0.2)
    pillDivG.lineBetween(16, pillRowY - 19, contentW - 16, pillRowY - 19)
    effectCard.add(pillDivG)

    const pills = this.getStatPills(aug)
    let pillX = 16
    for (const pill of pills) {
      const pTxt = inkText(this, 0, pillRowY, pill.text, {
        size: 12,
        color: pill.color,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const pw = Math.round(pTxt.width + 20)
      if (pillX + pw > contentW - 14) {
        pTxt.destroy()
        break
      }
      pTxt.setX(Math.round(pillX + pw / 2))

      const pBg = this.add.graphics()
      pBg.fillStyle(pill.bg, 0.98)
      pBg.fillRoundedRect(pillX, pillRowY - 12, pw, 24, 4)
      pBg.lineStyle(1.1, pill.stroke, 0.72)
      pBg.strokeRoundedRect(pillX, pillRowY - 12, pw, 24, 4)

      effectCard.add([pBg, pTxt])
      pillX += pw + 10
    }

    this.detailContainer.add(effectCard)

    // ===== Band 3：实战选策三格指南（y = 342 .. 498，高 156px，纯净明宣 + 13px 高清正文 + 跨馆直达） =====
    const gridY = 342
    const colGap = 15
    const colW = Math.floor((contentW - colGap * 2) / 3) // 226px
    const colH = 156

    const firstWx = aug.wuXingRequirement?.[0]
    const quickCards = [
      {
        header: '◆ 契合阵容',
        main: this.getShortAffinityTag(aug),
        sub: this.getAffinitySubNote(aug),
        stroke: style.stroke,
        color: style.text,
        linkLabel: firstWx ? `查${WUXING_PALETTE[firstWx].char}行脉络 ▸` : undefined,
        onLinkClick: firstWx
          ? () => {
              SoundFX.stamp(0.28)
              this.scene.start('MechanicsScene', {
                returnScene: 'AugmentCompendiumScene',
                tab: 'wuxing',
                element: firstWx
              })
            }
          : undefined
      },
      {
        header: '◆ 最佳天时',
        main: this.getShortWeatherTitle(aug),
        sub: this.getShortWeatherSub(aug),
        stroke: 0x295b7a,
        color: '#1d4663'
      },
      {
        header: '◆ 专克强敌',
        main: this.getShortBossTitle(aug),
        sub: this.getShortBossSub(aug),
        stroke: 0xa33229,
        color: '#992b22'
      }
    ]

    quickCards.forEach((qc, i) => {
      const cardLeft = padX + i * (colW + colGap)
      const cx = Math.round(colW / 2)
      const qCard = this.add.container(cardLeft, gridY)

      const qBg = this.add.graphics()
      qBg.fillStyle(0xfcf9f2, 0.98)
      qBg.fillRoundedRect(0, 0, colW, colH, 5)
      qBg.lineStyle(1.1, qc.stroke, 0.5)
      qBg.strokeRoundedRect(0, 0, colW, colH, 5)
      qBg.fillStyle(qc.stroke, 0.94)
      qBg.fillRoundedRect(0, 0, colW, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
      qBg.lineStyle(1, InkColor.inkFaint, 0.22)
      qBg.lineBetween(16, 70, colW - 16, 70)

      const hTxt = inkText(this, cx, 20, qc.header, {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const mTxt = inkText(this, cx, 47, qc.main, {
        size: 15,
        color: qc.color,
        bold: true,
        wrapWidth: colW - 16,
        originX: 0.5,
        originY: 0.5
      })
      mTxt.setAlign('center')

      const sTxt = inkText(this, cx, 78, qc.sub, {
        size: 13,
        color: '#1f1b16',
        bold: false,
        wrapWidth: colW - 22,
        lineSpacing: 2,
        originX: 0.5,
        originY: 0
      })
      sTxt.setAlign('center')

      qCard.add([qBg, hTxt, mTxt, sTxt])

      if (qc.linkLabel && qc.onLinkClick) {
        const lBtnY = colH - 18
        const lTxt = inkText(this, cx, lBtnY, qc.linkLabel, {
          size: 12,
          color: qc.color,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const lW = Math.round(lTxt.width + 16)
        const lG = this.add.graphics()
        const drawLink = (hovered: boolean) => {
          lG.clear()
          lG.fillStyle(hovered ? style.tint : 0xf1ece0, 0.96)
          lG.fillRoundedRect(cx - lW / 2, lBtnY - 10, lW, 20, 4)
          lG.lineStyle(1, qc.stroke, hovered ? 0.9 : 0.48)
          lG.strokeRoundedRect(cx - lW / 2, lBtnY - 10, lW, 20, 4)
        }
        drawLink(false)
        const lHit = this.add.zone(cx, lBtnY, lW + 6, 22).setInteractive({ useHandCursor: true })
        lHit.on('pointerover', () => drawLink(true))
        lHit.on('pointerout', () => drawLink(false))
        lHit.on('pointerdown', qc.onLinkClick)
        qCard.add([lG, lTxt, lHit])
      }

      this.detailContainer?.add(qCard)
    })

    // ===== Band 4：底部相生五环 / 同系奇谋快切栏（y = 512 .. 558，高 46px） =====
    const chainY = detailH - 64
    const chainH = 46
    const chainBar = this.add.container(padX, chainY)

    const chainBg = this.add.graphics()
    chainBg.fillStyle(0xefe9db, 0.94)
    chainBg.fillRoundedRect(0, 0, contentW, chainH, 5)
    chainBg.lineStyle(1, InkColor.inkFaint, 0.36)
    chainBg.strokeRoundedRect(0, 0, contentW, chainH, 5)
    chainBar.add(chainBg)

    const isChainCategory = aug.stratagemCategory === '相生连环策' && !aug.repeatable
    const chainLabelStr = isChainCategory ? '◆ 相生五环' : '◆ 同系奇谋'
    const chainLabel = inkText(this, 14, Math.round(chainH / 2), chainLabelStr, {
      size: 12,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    chainBar.add(chainLabel)

    const peers = aug.repeatable
      ? REPEATABLE_AUGMENTS
      : this.allAugments.filter((a) => !a.repeatable && a.stratagemCategory === aug.stratagemCategory)

    const startPx = Math.round(14 + chainLabel.width + 12)
    const availW = contentW - startPx - 12
    const btnGap = 7
    const btnW = Math.min(
      106,
      Math.floor((availW - (peers.length - 1) * btnGap) / Math.max(1, peers.length))
    )

    let px = startPx
    peers.forEach((peer, idx) => {
      const isCur = peer.id === aug.id
      const label =
        isChainCategory && idx < 5 ? `${CIRCLED_NUMS[idx]} ${peer.name}` : peer.name

      const pBtn = this.add.container(Math.round(px + btnW / 2), Math.round(chainH / 2))
      const pBg = this.add.graphics()
      const drawPeer = (hovered: boolean) => {
        pBg.clear()
        if (isCur) {
          pBg.fillStyle(style.badgeBg, 0.96)
          pBg.fillRoundedRect(-btnW / 2, -14, btnW, 28, 4)
        } else {
          pBg.fillStyle(hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
          pBg.fillRoundedRect(-btnW / 2, -14, btnW, 28, 4)
          pBg.lineStyle(1, hovered ? style.stroke : InkColor.inkFaint, hovered ? 0.88 : 0.42)
          pBg.strokeRoundedRect(-btnW / 2, -14, btnW, 28, 4)
        }
      }
      drawPeer(false)

      const pTxt = inkText(this, 0, 0, label, {
        size: 12,
        color: isCur ? '#fbf7ee' : '#1f1b16',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const pHit = this.add.zone(0, 0, btnW, 28).setInteractive({ useHandCursor: true })
      pHit.on('pointerover', () => {
        if (!isCur) {
          drawPeer(true)
          pTxt.setColor(style.text)
        }
      })
      pHit.on('pointerout', () => {
        if (!isCur) {
          drawPeer(false)
          pTxt.setColor('#1f1b16')
        }
      })
      pHit.on('pointerdown', () => {
        if (peer.id === aug.id) return
        SoundFX.thud(0.18)
        this.selectAugment(peer.id, true)
      })

      pBtn.add([pBg, pTxt, pHit])
      chainBar.add(pBtn)
      px += btnW + btnGap
    })

    this.detailContainer.add(chainBar)
  }

  // ==================== 5. 文本提炼与数值胶囊助手 ====================

  private getShortMechanismTag(aug: Augment): string {
    const raw = (aug.mechanismTitle || aug.subtitle || '专属奇谋').replace(/^【|】$/g, '')
    const parts = raw.split('·')
    return parts[0] || raw
  }

  private getCompactAffinityTag(aug: Augment): string {
    if (aug.heroRequirement) {
      const hCfg = getHeroConfig(aug.heroRequirement)
      return `${hCfg?.name || '名将'}专属`
    }
    if (aug.wuXingRequirement && aug.wuXingRequirement.length > 0) {
      return aug.wuXingRequirement.map((wx) => INK_WUXING[wx]?.label || wx).join('+') + '系'
    }
    if (aug.repeatable) {
      return '无限叠加'
    }
    return '全军通用'
  }

  private getShortAffinityTag(aug: Augment): string {
    if (aug.heroRequirement) {
      const hCfg = getHeroConfig(aug.heroRequirement)
      return `${hCfg?.name || '名将'}专属`
    }
    if (aug.wuXingRequirement && aug.wuXingRequirement.length > 0) {
      return `${aug.wuXingRequirement.map((wx) => INK_WUXING[wx]?.label || wx).join(' + ')}系共鸣`
    }
    if (aug.repeatable) {
      return '无限叠加'
    }
    return '全阵容通用'
  }

  private getAffinitySubNote(aug: Augment): string {
    if (aug.heroRequirement) {
      const hCfg = getHeroConfig(aug.heroRequirement)
      return `${hCfg?.name || '该将'}在场时优先触发保底抽取，核心机制完全解锁`
    }
    if (aug.wuXingRequirement && aug.wuXingRequirement.length > 0) {
      return '对应五行武将在场时触发三选一保底，契合相生体系'
    }
    if (aug.repeatable) {
      return '25 卷典故奇谋修满后自动接续，可无限叠加成长'
    }
    return '任意五虎上将阵容均可直接生效，泛用度极高'
  }

  private getConciseCoreEffect(aug: Augment): string {
    return (aug.ruleAfter || aug.description || '')
      .replace(/^改写后：\s*/, '')
      .replace(/（归入【[^】]+】[^）]*）/g, '')
      .replace(/（严格归入[^）]*）/g, '')
      .trim()
  }

  private getStatPills(
    aug: Augment
  ): { text: string; bg: number; stroke: number; color: string }[] {
    const ef = aug.effects
    const pills: { text: string; bg: number; stroke: number; color: string }[] = []

    if (ef.attackPercentBonus) {
      pills.push({
        text: `攻击力 +${Math.round(ef.attackPercentBonus * 100)}%`,
        bg: 0xf4e8e3,
        stroke: 0xa33229,
        color: '#992b22'
      })
    }
    if (ef.attackSpeedBonus) {
      pills.push({
        text: `攻速 +${Math.round(ef.attackSpeedBonus * 100)}%`,
        bg: 0xe4edf1,
        stroke: 0x295b7a,
        color: '#245270'
      })
    }
    if (ef.attackRangeBonus) {
      pills.push({
        text: `射程 +${ef.attackRangeBonus}px`,
        bg: 0xe7efe2,
        stroke: 0x3b6b38,
        color: '#336130'
      })
    }
    if (ef.critRateBonus) {
      pills.push({
        text: `暴击率 +${Math.round(ef.critRateBonus * 100)}%`,
        bg: 0xf2ebd8,
        stroke: 0x8f6b18,
        color: '#825f12'
      })
    }
    if (ef.critDamageBonus) {
      pills.push({
        text: `暴击伤害 +${Math.round(ef.critDamageBonus * 100)}%`,
        bg: 0xf2ebd8,
        stroke: 0x8f6b18,
        color: '#825f12'
      })
    }
    if (ef.damageIncreaseBonus) {
      pills.push({
        text: `全军增伤 +${Math.round(ef.damageIncreaseBonus * 100)}%`,
        bg: 0xe7efe2,
        stroke: 0x3b6b38,
        color: '#336130'
      })
    }
    if (ef.reactionDamageMultiplier) {
      pills.push({
        text: `相生伤害 +${Math.round(ef.reactionDamageMultiplier * 100)}%`,
        bg: 0xe7efe2,
        stroke: 0x3b6b38,
        color: '#336130'
      })
    }
    if (ef.vulnerabilityBonus) {
      pills.push({
        text: `敌军易伤 +${Math.round(ef.vulnerabilityBonus * 100)}%`,
        bg: 0xede7f0,
        stroke: 0x6b4c7a,
        color: '#5c3f6b'
      })
    }
    if (ef.costGainBonus) {
      pills.push({
        text: `军费获取 +${Math.round(ef.costGainBonus * 100)}%`,
        bg: 0xf2ebd8,
        stroke: 0x8f6b18,
        color: '#825f12'
      })
    }
    if (ef.baseMaxHealthBonus) {
      pills.push({
        text: `城防上限 +${ef.baseMaxHealthBonus}`,
        bg: 0xe7efe2,
        stroke: 0x3b6b38,
        color: '#336130'
      })
    }
    if (ef.baseHealthHeal && !ef.baseMaxHealthBonus) {
      pills.push({
        text: `城防恢复 +${ef.baseHealthHeal}`,
        bg: 0xe7efe2,
        stroke: 0x3b6b38,
        color: '#336130'
      })
    }
    if (aug.id === 'aug_wooden_ox') {
      pills.push({
        text: '免费易策令 +2',
        bg: 0xf2ebd8,
        stroke: 0x8f6b18,
        color: '#825f12'
      })
    }

    if (pills.length === 0) {
      pills.push({
        text: `${aug.mechanismTitle || '专属机制质变'}`,
        bg: 0xf2ebd8,
        stroke: 0x8f6b18,
        color: '#825f12'
      })
    }

    return pills.slice(0, 4)
  }

  private getShortWeatherTitle(aug: Augment): string {
    const w = aug.synergyWeather || ''
    const match = w.match(/【([^】]+)】/)
    if (match) {
      return match[1].length > 10 ? `${match[1].slice(0, 10)}` : match[1]
    }
    return '全天时通用'
  }

  private getShortWeatherSub(aug: Augment): string {
    const raw = (aug.synergyWeather || '').trim()
    if (!raw) return '不受天时限制，全天候稳定发挥'
    const stripped = raw
      .replace(/^(?:天克|配合)?【[^】]+】\s*[·：:]?\s*/, '')
      .replace(/^（([^）]+)）$/, '$1')
      .trim()
    const finalStr = stripped || raw
    return finalStr.length > 40 ? `${finalStr.slice(0, 39)}…` : finalStr
  }

  private getShortBossTitle(aug: Augment): string {
    const b = aug.counterBoss || ''
    const match = b.match(/【([^】]+)】/)
    if (match) {
      return match[1].length > 10 ? `${match[1].slice(0, 10)}` : match[1]
    }
    if (b.includes('五大统帅')) return '通杀五大统帅'
    return '全兵种 / 首领'
  }

  private getShortBossSub(aug: Augment): string {
    const raw = (aug.counterBoss || '').trim()
    if (!raw) return '加速击碎统帅五行铁壁，稳定攻坚'
    const stripped = raw
      .replace(/^(?:专克|天克)?【[^】]+】\s*[·：:]?\s*/, '')
      .replace(/^（([^）]+)）$/, '$1')
      .trim()
    const finalStr = stripped || raw
    return finalStr.length > 40 ? `${finalStr.slice(0, 39)}…` : finalStr
  }
}
