import Phaser from 'phaser'
import { Augment, StratagemCategory } from '@/types/augment'
import { AUGMENT_POOL, REPEATABLE_AUGMENTS } from '@/data/augments'
import { heroes, getHeroConfig } from '@/data/heroes'
import { AugmentManager } from '@/core/augment/AugmentManager'
import {
  AugmentTacticalContext,
  getAugmentTacticalProfile
} from '@/core/augment/AugmentTacticalAdvisor'
import { WeatherSystem } from '@/core/battle/WeatherSystem'
import {
  AugmentSelectModal,
  getStratagemStyle,
  STRATAGEM_STYLE_MAP,
  getAugmentOneLiner
} from '@/ui/AugmentSelectModal'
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
  inkToast,
  hasActiveInkModal,
  resetInkModalCount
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

  // 模拟拆锦囊演练管理器（独立沙盒实例 + 模拟动态天时流转）
  private simAugmentManager: AugmentManager = new AugmentManager()
  private simWeatherSystem: WeatherSystem = new WeatherSystem()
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
  private returnScene: string = 'TitleScene'
  private returnHeroId?: string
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

  init(data?: { augmentId?: string; volume?: string; returnScene?: string; returnHeroId?: string }): void {
    this.allAugments = [...AUGMENT_POOL, ...REPEATABLE_AUGMENTS]
    this.currentTab = 'all'
    this.selectedWuXingFilter = 'all'
    this.listScrollY = 0
    this.maxScrollLimit = 0
    this.returnScene = data?.returnScene || 'TitleScene'
    this.returnHeroId = data?.returnHeroId
    this.selectedAugmentId = data?.augmentId || this.allAugments[0]?.id || null
    this.simAugmentManager.reset()
    this.simWeatherSystem.reset()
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
      resetInkModalCount()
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

    // 7. 标准水墨返回按钮（支持跨场景返回栈）
    createPageBackButton(this, () => {
      SoundFX.stamp(0.4)
      try {
        if (this.returnScene === 'HeroListScene') {
          this.scene.start('HeroListScene', { heroId: this.returnHeroId })
        } else {
          this.scene.start(this.returnScene || 'TitleScene')
        }
      } catch (err) {
        console.error('Failed to return from AugmentCompendiumScene:', err)
        this.scene.start('TitleScene')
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
    this.toolbarContainer.setDepth(12)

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

    // 右侧静雅卷册题注（模拟拆策与构筑统一收口至右栏下方「当前模拟构筑」工作台）
    this.toolbarContainer.add(
      inkText(this, rightEdge, barY, '全卷 30 策 · 单局 5 次三选一', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 1,
        originY: 0.5
      })
    )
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
      this.simWeatherSystem.reset()
      this.simWaveStep = 0
      inkToast(this, '已重置 5 次选策模拟，重新开启第 1 轮三选一', 678)
    }

    this.simAugmentManager.grantInstantStratagem()
    this.simWeatherSystem.onWaveStart(currentWave)
    const simWeather = this.simWeatherSystem.getCurrentWeather()
    const simNextWeather = this.simWeatherSystem.getNextWeatherForecast()
    const simSeg = this.simWeatherSystem.getSegmentIndex(currentWave)
    const deployedHeroIds = heroes.map((h) => h.id)
    const deployedWuXing: WuXing[] = ['metal', 'wood', 'water', 'fire', 'earth']
    const simContext: AugmentTacticalContext = {
      mode: 'compendium',
      currentWave,
      isEndless: false,
      deployedHeroIds,
      deployedWuXing,
      availableHeroIds: deployedHeroIds,
      availableWuXing: deployedWuXing,
      activeLeylinePairs: [
        ['water', 'wood'],
        ['wood', 'fire'],
        ['fire', 'earth'],
        ['earth', 'metal'],
        ['metal', 'water']
      ],
      currentWeatherId: simWeather.id,
      nextWeatherId: simNextWeather.id,
      upcomingBossId: simSeg <= 1 ? simWeather.vanguardBossId : 'enemy_boss_lvbu',
      stageBossId: 'enemy_boss_lvbu',
      activeAugmentIds: this.simAugmentManager.getActiveAugments().map((a) => a.id)
    }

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
          678
        )
      },
      () => {
        this.renderToolbar(width)
      },
      { backdropAlpha: 0.62, tacticalContext: simContext }
    )
  }

  // ==================== 3. 左栏：锦囊名录卷（五行速筛 + 可滚列表 + 水墨滑块） ====================

  private isPointerInListViewport(pointer: Phaser.Input.Pointer): boolean {
    if (hasActiveInkModal()) return false
    const b = this.listAreaBounds
    return pointer.x >= b.x && pointer.x <= b.x + b.w && pointer.y >= b.y && pointer.y <= b.y + b.h
  }

  private buildLeftListShell(width: number, height: number): void {
    const leftX = Math.round((width - 1148) / 2) // 66
    const listY = 122
    const listW = 376
    const listH = height - listY - 22 // 576

    this.leftPanelContainer = this.add.container(leftX, listY)
    this.leftPanelContainer.setDepth(9)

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

    // 五行筛选按钮置于 depth 12，高于滚动列表 (depth 10)，防止被滚出视口的隐形卡片拦截点击
    this.wuXingBarContainer = this.add.container(leftX, listY)
    this.wuXingBarContainer.setDepth(12)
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
    this.listContainer.setDepth(10)
    this.listContainer.setMask(mask)

    // 右侧纤细水墨滚动条轨道 + 滑块
    this.scrollbarTrackGfx = this.add.graphics()
    this.scrollbarThumbGfx = this.add.graphics()
    this.leftPanelContainer.add([this.scrollbarTrackGfx, this.scrollbarThumbGfx])

    // 唯一滚轮监听（弹窗打开时自动锁止，绝不透传底层）
    if (this.wheelHandler) {
      this.input.off('wheel', this.wheelHandler)
    }
    this.wheelHandler = (
      pointer: Phaser.Input.Pointer,
      _gameObjects: Phaser.GameObjects.GameObject[],
      _dx: number,
      dy: number
    ) => {
      if (hasActiveInkModal() || this.maxScrollLimit <= 0 || !this.listContainer) return
      if (!this.isPointerInListViewport(pointer)) return
      this.scrollListTo(this.listScrollY - dy * 0.72, true)
    }
    this.input.on('wheel', this.wheelHandler)

    // 支持触屏/指针拖拽列表滚动
    let dragStartY: number | null = null
    let dragStartScroll = 0
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.maxScrollLimit <= 0 || !this.isPointerInListViewport(pointer)) return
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

    // 第二行：完整极简一句核心卖点（告别掐头去尾的“…”截断残句）
    const subTxt = inkText(this, 14, 49, getAugmentOneLiner(aug), {
      size: 12,
      color: '#383228',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const hit = this.add
      .zone(Math.round(w / 2), Math.round(h / 2), w, h)
      .setInteractive({ useHandCursor: true })

    hit.on('pointerover', (pointer: Phaser.Input.Pointer) => {
      if (!this.isPointerInListViewport(pointer)) return
      if (this.selectedAugmentId !== aug.id) {
        drawBg(false, true)
      }
    })
    hit.on('pointerout', () => {
      if (this.selectedAugmentId !== aug.id) {
        drawBg(false, false)
      }
    })
    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.isPointerInListViewport(pointer)) return
      SoundFX.thud(0.18)
      this.selectAugment(aug.id, false)
    })

    container.add([affinBg, titleTxt, affinTxt, subTxt, hit])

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
      inkToast(this, `已从模拟构筑移出《${aug.name}》（当前 ${remaining.length}/5）`, 678)
    } else {
      if (active.length >= 5) {
        SoundFX.thud(0.25)
        inkToast(this, '模拟构筑已满 5 卷（单局上限），可先点击右上【已选构筑】调整或清空', 678)
        return
      }
      this.simAugmentManager.selectAugment(aug)
      this.simWaveStep = this.simAugmentManager.getActiveAugments().length
      SoundFX.stamp(0.32)
      inkToast(
        this,
        `已试装《${aug.name}》进模拟构筑（${this.simAugmentManager.getActiveAugments().length}/5）`,
        678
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

    // ===== Band 3：极简战局速查带（y = 340 .. 396，高 56px，砍掉 156px 模板套话） =====
    const stripY = 340
    const stripH = 56
    const stripColGap = 12
    const stripColW = Math.floor((contentW - stripColGap * 2) / 3) // 228px
    const firstWx = aug.wuXingRequirement?.[0]

    const tacticalItems = [
      {
        label: '◆ 契合阵容',
        value: this.getShortAffinityTag(aug),
        stroke: style.stroke,
        color: style.text,
        linkLabel: firstWx ? `查${WUXING_PALETTE[firstWx].char}行 ▸` : undefined,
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
        label: '◆ 最佳天时',
        value: this.getShortWeatherTitle(aug),
        stroke: 0x295b7a,
        color: '#1d4663'
      },
      {
        label: '◆ 专克强敌',
        value: this.getShortBossTitle(aug),
        stroke: 0xa33229,
        color: '#992b22'
      }
    ]

    tacticalItems.forEach((ti, i) => {
      const cxLeft = padX + i * (stripColW + stripColGap)
      const qCard = this.add.container(cxLeft, stripY)
      const qBg = this.add.graphics()
      qBg.fillStyle(0xfcf9f2, 0.98)
      qBg.fillRoundedRect(0, 0, stripColW, stripH, 5)
      qBg.lineStyle(1, ti.stroke, 0.45)
      qBg.strokeRoundedRect(0, 0, stripColW, stripH, 5)
      qBg.fillStyle(ti.stroke, 0.92)
      qBg.fillRoundedRect(0, 0, 3.5, stripH, { tl: 5, bl: 5, tr: 0, br: 0 })
      qCard.add(qBg)

      qCard.add(
        inkText(this, 12, 16, ti.label, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )
      const valTxt = inkText(this, 12, 38, ti.value, {
        size: 14,
        color: ti.color,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      if (valTxt.width > stripColW - 22) {
        valTxt.setScale((stripColW - 22) / valTxt.width)
      }
      qCard.add(valTxt)

      if (ti.linkLabel && ti.onLinkClick) {
        const lTxt = inkText(this, stripColW - 10, 16, ti.linkLabel, {
          size: 12,
          color: ti.color,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        const lW = Math.round(lTxt.width + 12)
        const lG = this.add.graphics()
        const drawL = (hovered: boolean) => {
          lG.clear()
          lG.fillStyle(hovered ? style.tint : 0xf1ece0, 0.96)
          lG.fillRoundedRect(stripColW - 4 - lW, 6, lW, 20, 4)
        }
        drawL(false)
        const lHit = this.add
          .zone(stripColW - 4 - lW / 2, 16, lW + 4, 22)
          .setInteractive({ useHandCursor: true })
        lHit.on('pointerover', () => drawL(true))
        lHit.on('pointerout', () => drawL(false))
        lHit.on('pointerdown', ti.onLinkClick)
        qCard.add([lG, lTxt, lHit])
      }

      this.detailContainer?.add(qCard)
    })

    // ===== Band 4：当前模拟构筑 · 实时 BD 总览台（y = 406 .. 502，高 96px） =====
    const bdY = 406
    const bdH = 96
    const bdBox = this.add.container(padX, bdY)
    const activeBuild = this.simAugmentManager.getActiveAugments()

    const bdBg = this.add.graphics()
    bdBg.fillStyle(0xfcf9f2, 0.98)
    bdBg.fillRoundedRect(0, 0, contentW, bdH, 6)
    bdBg.lineStyle(1.1, activeBuild.length > 0 ? 0x8f6b18 : InkColor.inkFaint, activeBuild.length > 0 ? 0.65 : 0.36)
    bdBg.strokeRoundedRect(0, 0, contentW, bdH, 6)
    bdBg.fillStyle(0x8f6b18, activeBuild.length > 0 ? 0.94 : 0.45)
    bdBg.fillRoundedRect(0, 0, 4, bdH, { tl: 6, bl: 6, tr: 0, br: 0 })
    bdBox.add(bdBg)

    bdBox.add(
      inkText(this, 14, 18, `◆ 当前模拟构筑 (${activeBuild.length}/5)`, {
        size: 13,
        color: '#78520e',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 右上角：实时 4 乘区累计收益胶囊（仅展示非零项，零噪音）
    const totalSummaryParts: Array<{ label: string; color: string; bg: number }> = []
    const atkSum = Math.round(this.simAugmentManager.getAttackPercentBonus() * 100)
    const spdSum = Math.round(this.simAugmentManager.getAttackSpeedBonus() * 100)
    const dmgSum = Math.round(this.simAugmentManager.getDamageIncreaseBonus() * 100)
    const rxSum = Math.round(this.simAugmentManager.getReactionMultiplierBonus() * 100)
    const vulnSum = Math.round(this.simAugmentManager.getVulnerabilityBonus() * 100)
    const critDSum = Math.round(this.simAugmentManager.getCritDamageBonus() * 100)
    if (atkSum > 0) totalSummaryParts.push({ label: `攻击 +${atkSum}%`, color: '#992b22', bg: 0xf4e8e3 })
    if (dmgSum > 0) totalSummaryParts.push({ label: `增伤 +${dmgSum}%`, color: '#2c5929', bg: 0xe7efe2 })
    if (rxSum > 0) totalSummaryParts.push({ label: `相生 +${rxSum}%`, color: '#2c5929', bg: 0xe7efe2 })
    if (vulnSum > 0) totalSummaryParts.push({ label: `易伤 +${vulnSum}%`, color: '#4f3566', bg: 0xede7f0 })
    if (spdSum > 0) totalSummaryParts.push({ label: `攻速 +${spdSum}%`, color: '#1d4663', bg: 0xe4edf1 })
    if (critDSum > 0) totalSummaryParts.push({ label: `暴伤 +${critDSum}%`, color: '#78520e', bg: 0xf2ebd8 })

    // 右侧统一操作钮（自右向左：清空 [非空时] + 随机三选一）
    let rightActionEdge = contentW - 12

    if (activeBuild.length > 0) {
      const clrW = 46
      const clrCx = Math.round(rightActionEdge - clrW / 2)
      const clrBtn = this.add.container(clrCx, 18)
      const clrBg = this.add.graphics()
      const drawClr = (hovered: boolean) => {
        clrBg.clear()
        clrBg.fillStyle(hovered ? InkColor.cinnabar : 0xf1ece0, 0.96)
        clrBg.fillRoundedRect(-clrW / 2, -11, clrW, 22, 4)
        clrBg.lineStyle(1, InkColor.cinnabar, hovered ? 0.95 : 0.45)
        clrBg.strokeRoundedRect(-clrW / 2, -11, clrW, 22, 4)
      }
      drawClr(false)
      const clrTxt = inkText(this, 0, 0, '清空', {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const clrHit = this.add.zone(0, 0, clrW, 22).setInteractive({ useHandCursor: true })
      clrHit.on('pointerover', () => {
        drawClr(true)
        clrTxt.setColor('#fbf7ee')
      })
      clrHit.on('pointerout', () => {
        drawClr(false)
        clrTxt.setColor(InkText.cinnabar)
      })
      clrHit.on('pointerdown', () => {
        this.simAugmentManager.reset()
        this.simWeatherSystem.reset()
        this.simWaveStep = 0
        const savedScroll = this.listScrollY
        this.renderToolbar(this.cameras.main.width)
        this.filterAndRenderList()
        this.scrollListTo(savedScroll, false)
        inkToast(this, '已清空模拟构筑', 678)
      })
      clrBtn.add([clrBg, clrTxt, clrHit])
      bdBox.add(clrBtn)
      rightActionEdge -= clrW + 8
    }

    // 「随机三选一」泥金印钮（原顶栏「模拟拆策」统一收口至此，与手选「＋ 试装构筑」共用下方 5 槽）
    const draftW = 98
    const draftCx = Math.round(rightActionEdge - draftW / 2)
    const draftBtn = this.add.container(draftCx, 18)
    const draftBg = this.add.graphics()
    const drawDraft = (hovered: boolean) => {
      draftBg.clear()
      draftBg.fillStyle(hovered ? 0xa37820 : 0x8f6b18, 0.96)
      draftBg.fillRoundedRect(-draftW / 2, -11, draftW, 22, 4)
      draftBg.lineStyle(1, 0xf6e6be, 0.72)
      draftBg.strokeRoundedRect(-draftW / 2 + 1.5, -9.5, draftW - 3, 19, 3)

      // 微型矢量锦囊标识
      const ix = -33
      draftBg.lineStyle(1.2, 0xfbf7ee, 0.95)
      draftBg.strokeRoundedRect(ix - 4, -3.5, 8, 8, 2.5)
      draftBg.lineBetween(ix - 2.5, -3.5, ix - 3.5, -6)
      draftBg.lineBetween(ix + 2.5, -3.5, ix + 3.5, -6)
      draftBg.lineBetween(ix - 3.5, -6, ix + 3.5, -6)
    }
    drawDraft(false)
    const draftTxt = inkText(this, 7, 0, '随机三选一', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const draftHit = this.add.zone(0, 0, draftW, 22).setInteractive({ useHandCursor: true })
    draftHit.on('pointerover', () => drawDraft(true))
    draftHit.on('pointerout', () => drawDraft(false))
    draftHit.on('pointerdown', () => this.openSimulateDraftModal(this.cameras.main.width))
    draftBtn.add([draftBg, draftTxt, draftHit])
    bdBox.add(draftBtn)
    rightActionEdge -= draftW + 10

    if (activeBuild.length > 0) {
      let sumX = 166
      for (const sp of totalSummaryParts.slice(0, 5)) {
        const st = inkText(this, 0, 18, sp.label, {
          size: 12,
          color: sp.color,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const sw = Math.round(st.width + 14)
        if (sumX + sw > rightActionEdge) {
          st.destroy()
          break
        }
        st.setX(Math.round(sumX + sw / 2))
        const sg = this.add.graphics()
        sg.fillStyle(sp.bg, 0.96)
        sg.fillRoundedRect(sumX, 8, sw, 20, 4)
        bdBox.add([sg, st])
        sumX += sw + 6
      }
    } else {
      bdBox.add(
        inkText(
          this,
          166,
          18,
          '点右上【＋ 试装构筑】手选，或点【随机三选一】模拟拆策',
          {
            size: 12,
            color: '#484236',
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )
      )
    }

    // 5 枚构筑槽位（已装锦囊可点击跳转，空槽呈现极简虚框）
    const slotCount = 5
    const slotGap = 8
    const slotW = Math.floor((contentW - 28 - slotGap * (slotCount - 1)) / slotCount) // 129px
    const slotH = 44
    const slotY = 40
    for (let s = 0; s < slotCount; s++) {
      const sx = 14 + s * (slotW + slotGap)
      const picked = activeBuild[s]
      const sG = this.add.graphics()
      if (picked) {
        const pStyle = getStratagemStyle(picked)
        sG.fillStyle(pStyle.tint, 0.92)
        sG.fillRoundedRect(sx, slotY, slotW, slotH, 5)
        sG.lineStyle(1.1, pStyle.stroke, 0.72)
        sG.strokeRoundedRect(sx, slotY, slotW, slotH, 5)
        bdBox.add(sG)

        bdBox.add(
          inkText(this, Math.round(sx + slotW / 2), slotY + 15, `《${picked.name}》`, {
            size: 12,
            color: pStyle.text,
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
        const shortTag = (picked.mechanismTitle || '').replace(/[【】]/g, '').split('·')[0] || '已装'
        bdBox.add(
          inkText(this, Math.round(sx + slotW / 2), slotY + 32, shortTag, {
            size: 12,
            color: '#383228',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )

        const sHit = this.add
          .zone(Math.round(sx + slotW / 2), Math.round(slotY + slotH / 2), slotW, slotH)
          .setInteractive({ useHandCursor: true })
        sHit.on('pointerdown', () => {
          SoundFX.bowSnap(0.18)
          this.selectAugment(picked.id, true)
        })
        bdBox.add(sHit)
      } else {
        const drawEmptySlot = (hovered: boolean) => {
          sG.clear()
          sG.fillStyle(hovered ? 0xf9f3e4 : 0xf4efe4, hovered ? 0.96 : 0.85)
          sG.fillRoundedRect(sx, slotY, slotW, slotH, 5)
          sG.lineStyle(1, hovered ? 0x8f6b18 : InkColor.inkFaint, hovered ? 0.78 : 0.34)
          sG.strokeRoundedRect(sx, slotY, slotW, slotH, 5)
        }
        drawEmptySlot(false)
        bdBox.add(sG)
        const emptyTxt = inkText(
          this,
          Math.round(sx + slotW / 2),
          Math.round(slotY + slotH / 2),
          `＋ 锦囊槽 ${s + 1}`,
          {
            size: 12,
            color: '#484236',
            bold: true,
            originX: 0.5,
            originY: 0.5
          }
        )
        bdBox.add(emptyTxt)
        const emptyHit = this.add
          .zone(Math.round(sx + slotW / 2), Math.round(slotY + slotH / 2), slotW, slotH)
          .setInteractive({ useHandCursor: true })
        emptyHit.on('pointerover', () => {
          drawEmptySlot(true)
          emptyTxt.setColor('#78520e')
        })
        emptyHit.on('pointerout', () => {
          drawEmptySlot(false)
          emptyTxt.setColor('#484236')
        })
        emptyHit.on('pointerdown', () => {
          this.openSimulateDraftModal(this.cameras.main.width)
        })
        bdBox.add(emptyHit)
      }
    }

    this.detailContainer.add(bdBox)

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
    const maxVisiblePeers = 6
    const needsWindow = peers.length > maxVisiblePeers
    const curPeerIdx = Math.max(0, peers.findIndex((p) => p.id === aug.id))
    const winStart = needsWindow
      ? Phaser.Math.Clamp(curPeerIdx - Math.floor(maxVisiblePeers / 2), 0, peers.length - maxVisiblePeers)
      : 0
    const visiblePeers = needsWindow ? peers.slice(winStart, winStart + maxVisiblePeers) : peers

    const arrowW = needsWindow ? 24 : 0
    const arrowGap = needsWindow ? 5 : 0
    const peersStartX = startPx + (needsWindow ? arrowW + arrowGap : 0)
    const availW = contentW - peersStartX - 12 - (needsWindow ? arrowW + arrowGap : 0)
    const btnGap = 6
    const btnW = Math.min(
      106,
      Math.floor((availW - (visiblePeers.length - 1) * btnGap) / Math.max(1, visiblePeers.length))
    )

    if (needsWindow) {
      const makeArrow = (ax: number, glyph: string, targetIdx: number, enabled: boolean) => {
        const aBtn = this.add.container(Math.round(ax + arrowW / 2), Math.round(chainH / 2))
        const aBg = this.add.graphics()
        aBg.fillStyle(enabled ? 0xfcf9f2 : 0xe5dfd1, 0.96)
        aBg.fillRoundedRect(-arrowW / 2, -14, arrowW, 28, 4)
        aBg.lineStyle(1, InkColor.inkFaint, enabled ? 0.55 : 0.25)
        aBg.strokeRoundedRect(-arrowW / 2, -14, arrowW, 28, 4)
        const aTxt = inkText(this, 0, 0, glyph, {
          size: 12,
          color: enabled ? InkText.strong : InkText.faint,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        aBtn.add([aBg, aTxt])
        if (enabled) {
          const aHit = this.add.zone(0, 0, arrowW, 28).setInteractive({ useHandCursor: true })
          aHit.on('pointerdown', () => {
            SoundFX.thud(0.18)
            this.selectAugment(peers[targetIdx].id, true)
          })
          aBtn.add(aHit)
        } else {
          aBtn.setAlpha(0.5)
        }
        chainBar.add(aBtn)
      }
      makeArrow(startPx, '◀', Math.max(0, curPeerIdx - 1), curPeerIdx > 0)
      makeArrow(
        contentW - 12 - arrowW,
        '▶',
        Math.min(peers.length - 1, curPeerIdx + 1),
        curPeerIdx < peers.length - 1
      )
    }

    let px = peersStartX
    visiblePeers.forEach((peer, localIdx) => {
      const idx = winStart + localIdx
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
      if (pTxt.width > btnW - 8) {
        pTxt.setScale((btnW - 8) / pTxt.width)
      }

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
      return `${aug.wuXingRequirement.map((wx) => INK_WUXING[wx]?.label || wx).join('+')}系共鸣`
    }
    if (aug.repeatable) {
      return '无限叠加'
    }
    return '全阵容通用'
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
    return getAugmentTacticalProfile(aug).compendiumWeatherTitle
  }

  private getShortBossTitle(aug: Augment): string {
    return getAugmentTacticalProfile(aug).compendiumBossTitle
  }
}
