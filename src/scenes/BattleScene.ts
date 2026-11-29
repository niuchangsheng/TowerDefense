import Phaser from 'phaser'
import { BattleSystem } from '@/core/battle/BattleSystem'
import { level1Config } from '@/data/levels/chapter1'
import { getLevelConfig } from '@/data/levels'
import { TerrainManager } from '@/core/terrain/TerrainManager'
import { PathRenderer } from '@/core/terrain/PathRenderer'
import { DeploymentZoneRenderer } from '@/core/terrain/DeploymentZoneRenderer'
import { Hero, TroopConfig, LevelConfig, WuXing } from '@/types'
import { WuxingBaguaArray, BaguaHeroNode, BaguaFormationLink } from '@/render'
import { GridCell, cellAt, cellCenter } from '@/config/constants'
import { troops } from '@/data/troops'
import { SaveManager } from '@/core/save/SaveManager'
import { SoundFX } from '@/effects/SoundFX'
import { HeroEntity } from '@/entities/HeroEntity'
import { TroopEntity } from '@/entities/TroopEntity'
import {
  InkColor,
  InkText,
  InkRadius,
  INK_WUXING,
  inkText,
  createInkButton,
  inkToast,
  drawPaperBackground,
  ShanshuiShaderHandle,
  drawResonanceLeyline,
  drawDragPreviewLeylines,
  getGeneratingReactionPreviewTitle,
  PreviewLeylinePartner
} from '@/ui/InkTheme'
import { InkSilhouetteRenderer } from '@/rendering/InkSilhouetteRenderer'
import { EnergyGaugeBar } from '@/ui/EnergyGaugeBar'
import { BattleDamageStatsPanel } from '@/ui/BattleDamageStatsPanel'
import { AugmentSelectModal } from '@/ui/AugmentSelectModal'
import { WeatherAmbientFX } from '@/effects/WeatherAmbientFX'
import { MilitarySituationModal } from '@/ui/MilitarySituationModal'
import { MilitarySituationDetailModal } from '@/ui/MilitarySituationDetailModal'
import { AugmentStatusModal } from '@/ui/AugmentStatusModal'
import { MechanicsModal } from '@/ui/MechanicsModal'
import { WeatherDetailPopover, drawWeatherVectorIcon } from '@/ui/WeatherDetailPopover'
import { WaveBeaconPopover } from '@/ui/WaveBeaconPopover'
import { StratagemRelicBar } from '@/ui/StratagemRelicBar'
import { MilitarySituation } from '@/types/militarySituation'
import { EndlessModeManager } from '@/core/level/EndlessModeManager'

type RangeUnit = HeroEntity | TroopEntity

type DragPayload =
  | { kind: 'hero'; hero: Hero }
  | { kind: 'troop'; troop: TroopConfig }

/** 已部署单位的按住/拖拽状态 */
interface UnitDrag {
  unit: RangeUnit
  kind: 'hero' | 'troop'
  instanceId: string
  originalFootprint: GridCell[]
  startX: number
  startY: number
  dragging: boolean       // 是否已越过拖拽阈值（否则视为"按住查看"）
  originalDepth: number
}

/** 底部栏武将槽位（上阵后置灰；军粮不足时淡化标红） */
interface DockHeroItem {
  hero: Hero
  image: Phaser.GameObjects.Image
  nameText: Phaser.GameObjects.Text
  costText: Phaser.GameObjects.Text
}

/** 底部栏兵种槽位（军粮不足时淡化标红） */
interface DockTroopItem {
  troop: TroopConfig
  icon: Phaser.GameObjects.Image
  nameText: Phaser.GameObjects.Text
  costText: Phaser.GameObjects.Text
}

/**
 * 战斗场景
 * 游戏核心战斗界面
 */
export default class BattleScene extends Phaser.Scene {
  private levelId: string = ''
  private currentLevelConfig: LevelConfig = level1Config
  private battleSystem!: BattleSystem

  // 地形系统
  private terrainManager!: TerrainManager
  private pathRenderer!: PathRenderer
  private deploymentZoneRenderer!: DeploymentZoneRenderer

  // UI元素
  private costText!: Phaser.GameObjects.Text
  private healthText!: Phaser.GameObjects.Text
  private baseHealthBarGfx?: Phaser.GameObjects.Graphics
  private lastBaseHealthSig: string = ''
  private waveText!: Phaser.GameObjects.Text
  private waveBeaconDotGfx?: Phaser.GameObjects.Graphics
  private currentWaveTextColor: string = InkText.strong
  private lastWaveDisplaySig: string = ''
  private speedBtnText!: Phaser.GameObjects.Text
  private pauseBtnBg?: Phaser.GameObjects.Rectangle
  private pauseIconGfx?: Phaser.GameObjects.Graphics
  private earlyWaveBtn!: Phaser.GameObjects.Container
  private energyGaugeBar!: EnergyGaugeBar
  private augmentModal: AugmentSelectModal | null = null
  private augmentStatusModal: AugmentStatusModal | null = null
  private mechanicsModal: MechanicsModal | null = null
  private militaryModal: MilitarySituationModal | null = null
  private militaryDetailModal: MilitarySituationDetailModal | null = null
  private weatherPopover: WeatherDetailPopover | null = null
  private waveBeaconPopover: WaveBeaconPopover | null = null
  private grainPopover: Phaser.GameObjects.Container | null = null
  private grainPopoverMask: Phaser.GameObjects.Rectangle | null = null
  private grainPopoverEsc?: () => void
  private militaryBadgeContainer?: Phaser.GameObjects.Container
  private militarySealBg?: Phaser.GameObjects.Rectangle
  private militaryWeatherIconGfx?: Phaser.GameObjects.Graphics
  private weatherBadgeAnchorX: number = 640
  private waveBadgeAnchorX: number = 640
  private lastMilitaryTacticId: string | null = null
  private lastAnnouncedWeatherKey: string | null = null
  private readonly speedOptions: number[] = [1.0, 2.0, 3.0, 5.0]
  private startWave: number = 1
  private weatherFX!: WeatherAmbientFX
  private shanshuiBg: ShanshuiShaderHandle | null = null
  private baguaArray: WuxingBaguaArray | null = null
  private onWuxingReaction?: (src: WuXing, tgt: WuXing) => void
  private leylineGraphics!: Phaser.GameObjects.Graphics
  private leylinePreviewBadge: Phaser.GameObjects.Container | null = null
  private leylinePreviewText: Phaser.GameObjects.Text | null = null
  private leylinePreviewBg: Phaser.GameObjects.Rectangle | null = null
  private damageStatsPanel?: BattleDamageStatsPanel
  private stratagemRelicBar: StratagemRelicBar | null = null
  private pauseOverlay: Phaser.GameObjects.Container | null = null
  private wave15ChoiceModal: Phaser.GameObjects.Container | null = null
  private deployDock!: Phaser.GameObjects.Container
  private dockHeight = 66
  private isDockCollapsed: boolean = false
  private dockToggleBtn?: Phaser.GameObjects.Container
  private dockToggleBgGfx?: Phaser.GameObjects.Graphics
  private dockToggleText?: Phaser.GameObjects.Text
  private backConfirmArmed: boolean = false
  private backConfirmTimer?: Phaser.Time.TimerEvent

  // 拖拽部署
  private dragPayload: DragPayload | null = null
  private dragGhost: Phaser.GameObjects.Container | null = null

  // 已部署单位射程（同一时间只展示一个）
  private rangeUnit: RangeUnit | null = null

  // 已部署单位拖拽重定位（按住看射程 → 拖动移位 → 拖回底栏撤下）
  private unitDrag: UnitDrag | null = null

  // 按住时展示的属性卡
  private unitInfoContainer: Phaser.GameObjects.Container | null = null

  // 底部栏槽位（武将上阵后置灰；部署冷却时整体变暗）
  private dockHeroItems: Map<string, DockHeroItem> = new Map()
  private dockTroopItems: Map<string, DockTroopItem> = new Map()
  private dockHintText!: Phaser.GameObjects.Text
  private dockHintBg: Phaser.GameObjects.Rectangle | null = null

  // 战前部署环节状态与UI
  private isDeploymentPhase: boolean = true
  private deploymentBannerContainer: Phaser.GameObjects.Container | null = null
  private deployStartBtn: Phaser.GameObjects.Container | null = null

  constructor() {
    super({ key: 'BattleScene' })
  }

  /**
   * 场景初始化
   */
  init(data: { levelId: string; startWave?: number }): void {
    this.levelId = data.levelId || 'chapter1_level1'
    this.currentLevelConfig = getLevelConfig(this.levelId) || level1Config
    const isEndless =
      this.currentLevelConfig.chapterId === 'endless' ||
      this.currentLevelConfig.id === 'level_endless_tower'
    if (typeof data.startWave === 'number' && data.startWave >= 1) {
      this.startWave = data.startWave
    } else if (isEndless) {
      this.startWave = SaveManager.getInstance().getEndlessCurrentWave()
    } else {
      const savedMapWave = SaveManager.getInstance().getMapHighestWave(this.levelId)
      this.startWave = savedMapWave >= 15 ? Math.max(16, savedMapWave) : 1
    }
    console.log(`BattleScene: 进入关卡 ${this.levelId} (${this.currentLevelConfig.name}), 起始波次: ${this.startWave}`)
  }

  /**
   * 创建场景内容
   */
  create(): void {
    const width = this.cameras.main.width
    const height = this.cameras.main.height

    this.dragPayload = null
    this.dragGhost = null
    this.rangeUnit = null
    this.unitDrag = null
    this.unitInfoContainer = null
    this.militaryModal = null
    this.mechanicsModal = null
    this.wave15ChoiceModal = null
    this.isDeploymentPhase = true
    this.deploymentBannerContainer = null
    this.deployStartBtn = null
    this.dockHintBg = null
    this.dockHeroItems.clear()
    this.dockTroopItems.clear()

    // 0. 解锁零素材音效（首次点击/按键后 WebAudio 才能出声）
    SoundFX.unlock()

    // 0.5 宣纸底（素雅宣纸 + 极淡动态云雾 Shader，关闭额外亭松叠加，避免与关卡山河林重影）
    this.shanshuiBg = drawPaperBackground(this, { preset: 'battle', includeAccents: false })
    InkSilhouetteRenderer.init(this)

    // 初始化水墨天候环境特效与动态五行八卦大阵（锚定在生效相生武将之间的连线上，无连线时不凭空画圆）
    this.weatherFX = new WeatherAmbientFX(this)
    this.baguaArray = new WuxingBaguaArray(this, Math.round(width * 0.5), Math.round(height * 0.5), 148, 7)
    this.baguaArray.setActiveFormation([], [])
    this.onWuxingReaction = (src: WuXing, tgt: WuXing) => {
      if (!this.baguaArray) return
      const fullA = this.baguaArray.lightNode(src)
      const fullB = this.baguaArray.lightNode(tgt)
      if (fullA || fullB) {
        this.baguaArray.resetNodes()
      }
    }
    this.events.on('wuxing:reaction', this.onWuxingReaction)

    this.events.once('shutdown', () => {
      if (this.onWuxingReaction) {
        this.events.off('wuxing:reaction', this.onWuxingReaction)
        this.onWuxingReaction = undefined
      }
      this.baguaArray?.destroy()
      this.baguaArray = null
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
      this.weatherFX?.destroy()
      this.weatherPopover?.close()
      this.weatherPopover = null
      this.waveBeaconPopover?.close()
      this.waveBeaconPopover = null
      this.closeGrainPopover()
      this.backConfirmTimer?.remove(false)
      this.backConfirmTimer = undefined
      this.stratagemRelicBar?.destroy()
      this.stratagemRelicBar = null
      this.mechanicsModal?.destroy()
      this.mechanicsModal = null
    })

    // 1. 创建地形系统
    this.createTerrainSystem()

    // 2. 渲染地形
    this.terrainManager.renderTerrain()

    // 3. 渲染路径
    this.pathRenderer.renderStaticPath()

    // 4. 渲染路径格网（任意格可部署）
    this.deploymentZoneRenderer.renderDeploymentZones()

    // 4.5 160px 五行相生阵脉连线图层（位于地面之上、单位之下）
    this.leylineGraphics = this.add.graphics()
    this.leylineGraphics.setDepth(8)
    this.createLeylinePreviewBadge()

    // 5. 初始化战斗系统（使用存档中的武将数据）
    const saveManager = SaveManager.getInstance()
    const heroes = saveManager.loadHeroes()
    this.battleSystem = new BattleSystem(this, this.currentLevelConfig, heroes, this.startWave)

    // 6. 创建UI（覆盖在最上层）
    this.createUI(width, height)

    // 7. 注册战斗事件回调
    this.registerBattleCallbacks()

    // 8. 注册拖拽部署与点击射程
    this.registerDeploymentInteraction()

    // 8.5 注册键盘快捷施法 (1, 2, 3 键强令施法)
    this.registerSkillShortcuts()

    // 9. 开启战前部署环节（待部署完毕后玩家再行点击出兵）
    this.initDeploymentPhase()

    console.log('BattleScene: 战斗系统与战前部署环节初始化完成')
  }

  /**
   * 创建地形系统
   */
  private createTerrainSystem(): void {
    const mapConfig = this.currentLevelConfig.map

    this.terrainManager = new TerrainManager(
      this,
      mapConfig.terrainAreas || [],
      mapConfig.defaultTerrain || 'grass'
    )

    this.pathRenderer = new PathRenderer(this, mapConfig.path, true, this.terrainManager)

    this.deploymentZoneRenderer = new DeploymentZoneRenderer(this, mapConfig.deployableAreas, mapConfig.path)
  }

  /**
   * 部署交互：
   * - 从底部栏拖到任意格子部署
   * - 按住已部署单位 → 显示攻击范围与属性；拖动 → 重定位；拖回底栏 → 撤下；松开 → 恢复
   */
  private registerDeploymentInteraction(): void {
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.unitDrag) {
        this.updateUnitDrag(pointer)
        return
      }
      if (this.dragPayload) {
        this.updateDrag(pointer)
        return
      }

      // 常态下无拖拽操作时保持战场清爽，不随鼠标全图漫游高亮
      this.deploymentZoneRenderer.clearCellHighlight()
    })

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.unitDrag) {
        this.endUnitDrag(pointer)
        return
      }
      if (this.dragPayload) {
        this.endDrag(pointer)
        return
      }
      // 松开：收起射程与属性卡
      this.hideRange()
      this.hideUnitInfo()
      if (!this.isDeploymentPhase) {
        this.deploymentZoneRenderer.setGridVisible(false)
      }
      this.deploymentZoneRenderer.clearCellHighlight()
    })

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.dragPayload || this.unitDrag) return
      if (this.isPointerOverDock(pointer)) return
      const hits = this.input.hitTestPointer(pointer)
      const hitDeployed = hits.some(obj => obj instanceof HeroEntity || obj instanceof TroopEntity)
      if (hitDeployed) return
      this.hideRange()
      this.hideUnitInfo()
    })
  }

  /**
   * 注册键盘快捷施法监听 (1, 2, 3 键分别触发第 1, 2, 3 位已上阵名将的大招)
   * 部署阶段支持 SPACE / ENTER 快速出兵
   */
  private registerSkillShortcuts(): void {
    if (!this.input.keyboard) return

    this.input.keyboard.on('keydown-ONE', () => this.tryManualCastSkill(0))
    this.input.keyboard.on('keydown-TWO', () => this.tryManualCastSkill(1))
    this.input.keyboard.on('keydown-THREE', () => this.tryManualCastSkill(2))
    this.input.keyboard.on('keydown-FOUR', () => this.tryManualCastSkill(3))
    this.input.keyboard.on('keydown-FIVE', () => this.tryManualCastSkill(4))

    // 空格键：仅在战斗中切换暂停/继续（部署阶段不触发出师；弹窗打开时不误触）
    this.input.keyboard.on('keydown-SPACE', () => {
      if (
        this.isDeploymentPhase ||
        this.augmentModal ||
        this.augmentStatusModal ||
        this.mechanicsModal ||
        this.militaryModal ||
        this.wave15ChoiceModal
      ) {
        return
      }
      this.togglePause()
    })
    this.input.keyboard.on('keydown-ENTER', () => {
      if (this.isDeploymentPhase) {
        this.completeDeployment()
      }
    })
  }

  /**
   * 快捷键或点击触发武将主动绝技
   */
  private tryManualCastSkill(heroIdentifier: string | number): void {
    if (this.isDeploymentPhase) {
      inkToast(this, '战前布防阶段，待开战后方可强令绝技', 60)
      return
    }
    const heroBattleManager = this.battleSystem.getHeroBattleManager()
    if (!heroBattleManager) return

    const success = heroBattleManager.manualCastSkill(heroIdentifier)
    if (success) {
      SoundFX.bowSnap(0.25)
      inkToast(this, '军师强令 · 绝技破阵！', 100)
    }
  }

  /**
   * 从底部栏开始拖拽（武将已上阵时拒绝）
   */
  private beginDrag(payload: DragPayload, pointer: Phaser.Input.Pointer): void {
    if (payload.kind === 'hero' && this.battleSystem.isHeroDeployed(payload.hero.id)) {
      this.showTemporaryMessage('该武将已上阵，拖回底栏可撤下')
      return
    }

    this.hideRange()
    this.hideUnitInfo()
    this.dragPayload = payload
    this.dragGhost = this.createDragGhost(payload)
    this.dragGhost.setPosition(pointer.x, pointer.y)
    // 动态唤起战场网格
    this.deploymentZoneRenderer.setGridVisible(true)
    this.updateDrag(pointer)
  }

  /**
   * 拖拽中：幽灵跟随指针，高亮落点脚印
   */
  private updateDrag(pointer: Phaser.Input.Pointer): void {
    if (!this.dragGhost || !this.dragPayload) return

    this.dragGhost.setPosition(pointer.x, pointer.y)

    if (this.isPointerOverDock(pointer)) {
      this.deploymentZoneRenderer.clearCellHighlight()
      this.dragGhost.setAlpha(0.35)
      return
    }

    this.dragGhost.setAlpha(0.85)
    const preview = this.getDropPreview(pointer, this.dragPayload.kind)
    if (!preview) {
      this.deploymentZoneRenderer.clearCellHighlight()
      return
    }
    this.deploymentZoneRenderer.highlightDropPreview(preview.cells, preview.valid)
  }

  /**
   * 松手：合法格则部署，否则取消
   */
  private endDrag(pointer: Phaser.Input.Pointer): void {
    const payload = this.dragPayload
    this.clearDragGhost()
    this.dragPayload = null
    this.deploymentZoneRenderer.clearCellHighlight()
    if (!this.isDeploymentPhase) {
      this.deploymentZoneRenderer.setGridVisible(false)
    }

    if (!payload) return
    if (this.isPointerOverDock(pointer)) return

    const preview = this.getDropPreview(pointer, payload.kind)
    if (!preview) {
      this.showTemporaryMessage('请放到战场格子上')
      return
    }

    if (payload.kind === 'hero') {
      this.tryPlaceHero(payload.hero, preview.cells[0])
    } else {
      this.tryPlaceTroop(payload.troop, preview.cells[0])
    }
  }

  /**
   * 当前指针对应的落点脚印与是否可放（武将与士兵均占 1 格）
   */
  private getDropPreview(
    pointer: Phaser.Input.Pointer,
    _shape: 'hero' | 'troop'
  ): { cells: GridCell[]; valid: boolean } | null {
    const cell = cellAt(pointer.x, pointer.y)
    if (!cell) return null

    const grid = this.battleSystem.getDeployGrid()
    return { cells: [cell], valid: grid.canPlaceFootprint([cell]) }
  }

  /**
   * 拖拽幽灵（神将立像或兵人剪影）
   */
  private createDragGhost(payload: DragPayload): Phaser.GameObjects.Container {
    const ghost = this.add.container(0, 0)
    ghost.setDepth(40)
    ghost.setAlpha(0.85)

    if (payload.kind === 'hero') {
      const imageKey = this.getHeroImageKey(payload.hero.id)
      if (this.textures.exists(imageKey)) {
        const img = this.add.image(0, 0, imageKey)
        img.setDisplaySize(36, 36)
        ghost.add(img)
      }
      const name = inkText(this, 0, 24, payload.hero.name, {
        size: 12,
        color: InkText.ink,
        bold: true,
        originX: 0.5
      })
      ghost.add(name)
    } else {
      const textureKey = this.getTroopTextureKey(payload.troop.type)
      if (this.textures.exists(textureKey)) {
        const img = this.add.image(0, 0, textureKey)
        img.setDisplaySize(36, 36)
        ghost.add(img)
      }
      const name = inkText(this, 0, 26, payload.troop.name, {
        size: 12,
        color: InkText.ink,
        bold: true,
        originX: 0.5
      })
      ghost.add(name)
    }

    return ghost
  }

  private clearDragGhost(): void {
    if (this.dragGhost) {
      this.dragGhost.destroy()
      this.dragGhost = null
    }
  }

  private isPointerOverDock(pointer: Phaser.Input.Pointer): boolean {
    const w = this.cameras.main.width
    const dockHalfW = 430
    return (
      pointer.y >= this.cameras.main.height - this.dockHeight - 10 &&
      pointer.x >= w / 2 - dockHalfW &&
      pointer.x <= w / 2 + dockHalfW
    )
  }

  /**
   * 部署英雄（占 1 格）
   */
  private tryPlaceHero(hero: Hero, cell: GridCell): void {
    const result = this.battleSystem.placeHero(hero.id, cell)

    if (result.success) {
      console.log(`成功在格子(${cell.col},${cell.row})部署英雄 ${hero.name}`)
    } else {
      console.log(`部署失败: ${result.reason}`)
      this.showTemporaryMessage(this.deployFailMessage(result.reason, '该格已被占用'))
    }
  }

  /**
   * 部署兵种（占 1 格）
   */
  private tryPlaceTroop(troop: TroopConfig, cell: GridCell): void {
    const result = this.battleSystem.placeTroop(troop.id, cell)

    if (result.success) {
      console.log(`成功在格子(${cell.col},${cell.row})部署兵种 ${troop.name}`)
    } else {
      console.log(`部署失败: ${result.reason}`)
      this.showTemporaryMessage(this.deployFailMessage(result.reason, '该格已被占用'))
    }
  }

  /**
   * 已部署单位按住交互：
   * 按下 → 显示攻击范围 + 五维属性卡；
   * 波间布阵期拖动越过阈值 → 重定位；拖回底栏 → 撤下；
   * 交火期（场上有敌军行军）锁定位置，点击英雄直接触发绝技或查看射程。
   */
  private wireUnitPress(unit: RangeUnit): void {
    const kind: 'hero' | 'troop' = unit instanceof HeroEntity ? 'hero' : 'troop'

    unit.on('pointerdown', (
      pointer: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      event: Phaser.Types.Input.EventData
    ) => {
      if (this.dragPayload || this.unitDrag) return
      event.stopPropagation()

      // 按住即显示射程与属性（松开恢复）
      this.hideRange()
      unit.showRangeIndicator()
      this.rangeUnit = unit
      this.showUnitInfo(unit)

      // 交火期锁定阵位：不允许拖拽换位，点击武将直接尝试施放主动绝技
      if (!this.battleSystem.canRepositionUnits()) {
        if (kind === 'hero') {
          this.tryManualCastSkill(unit.getDeployedData().instanceId)
        }
        return
      }

      // 波间布阵期预备拖拽重定位：先释放格子占用（松开未拖动时恢复）
      const instanceId = unit.getDeployedData().instanceId
      const footprint = this.battleSystem.beginUnitDrag(instanceId)
      if (!footprint) return

      this.unitDrag = {
        unit,
        kind,
        instanceId,
        originalFootprint: footprint,
        startX: pointer.x,
        startY: pointer.y,
        dragging: false,
        originalDepth: unit.depth
      }
    })
  }

  private hideRange(): void {
    this.rangeUnit?.hideRangeIndicator()
    this.rangeUnit = null
  }

  /**
   * 单位拖拽中：越过阈值后实体跟随指针，落点脚印实时预览
   */
  private updateUnitDrag(pointer: Phaser.Input.Pointer): void {
    const drag = this.unitDrag
    if (!drag) return

    if (!drag.dragging) {
      const dist = Phaser.Math.Distance.Between(drag.startX, drag.startY, pointer.x, pointer.y)
      if (dist < 8) return  // 未越过阈值：视为"按住查看射程"
      drag.dragging = true
      this.hideUnitInfo()   // 拖动中收起属性卡
      drag.unit.setDepth(40)
      drag.unit.setAlpha(0.85)
      this.deploymentZoneRenderer.setGridVisible(true)
    }

    drag.unit.setPosition(pointer.x, pointer.y)

    if (this.isPointerOverDock(pointer)) {
      this.deploymentZoneRenderer.clearCellHighlight()
      return
    }

    const preview = this.getDropPreview(pointer, drag.kind)
    if (!preview) {
      this.deploymentZoneRenderer.clearCellHighlight()
      return
    }
    this.deploymentZoneRenderer.highlightDropPreview(preview.cells, preview.valid)
  }

  /**
   * 松开：未拖动 → 恢复占用；拖到底栏 → 撤下；拖到格子 → 重定位
   */
  private endUnitDrag(pointer: Phaser.Input.Pointer): void {
    const drag = this.unitDrag
    this.unitDrag = null
    if (!drag) return

    this.hideRange()
    this.hideUnitInfo()
    this.deploymentZoneRenderer.clearCellHighlight()
    if (!this.isDeploymentPhase) {
      this.deploymentZoneRenderer.setGridVisible(false)
    }
    drag.unit.setDepth(drag.originalDepth)
    drag.unit.setAlpha(1)

    // 未越过拖拽阈值：视为按住查看，恢复占用即可；若为武将且大招就绪，触发强令施法！
    if (!drag.dragging) {
      this.battleSystem.cancelUnitDrag(drag.instanceId, drag.originalFootprint)
      if (drag.kind === 'hero') {
        this.tryManualCastSkill(drag.instanceId)
      }
      return
    }

    // 拖回底部栏：撤下单位（返还费用，武将可重新上阵）
    if (this.isPointerOverDock(pointer)) {
      this.retreatUnitToDock(drag)
      return
    }

    const cell = cellAt(pointer.x, pointer.y)
    if (!cell) {
      this.battleSystem.cancelUnitDrag(drag.instanceId, drag.originalFootprint)
      this.showTemporaryMessage('请放到战场格子上')
      return
    }

    const result = this.battleSystem.dropUnitOnCell(drag.instanceId, cell, drag.originalFootprint)
    if (!result.success) {
      this.battleSystem.cancelUnitDrag(drag.instanceId, drag.originalFootprint)
      this.showTemporaryMessage(
        result.reason === 'onPath'
          ? '行军路线上不可布防'
          : (result.reason === 'cellOccupied'
              ? '该格已被占用'
              : '无法移动到该格')
      )
    }
  }

  /**
   * 拖回底栏撤下单位（复用撤退逻辑：返还全额费用、销毁实体、释放占位）
   */
  private retreatUnitToDock(drag: UnitDrag): void {
    if (drag.kind === 'hero') {
      const result = this.battleSystem.retreatHero(drag.instanceId)
      if (result.success) {
        this.showTemporaryMessage(`武将已撤回，返还费用 ${result.returnedCost}`)
      }
    } else {
      const result = this.battleSystem.retreatTroop(drag.instanceId)
      if (result.success) {
        this.showTemporaryMessage(`兵种已撤回，返还费用 ${result.returnedCost}`)
      }
    }
  }

  /**
   * 属性浮笺：长按战场单位上方展开宣纸详卡（五行色标 + 向下无缝指角 + 阵脉搭档高亮）
   */
  private showUnitInfo(unit: RangeUnit): void {
    this.hideUnitInfo()

    let title: string
    let line: string
    let leylineLine: string | null = null
    let accentHex: number = InkColor.inkFaint
    let accentText: string = InkText.strong

    if (unit instanceof HeroEntity) {
      const hero = unit.getHeroData()
      const stats = unit.getEffectiveStats()
      const wuxing = INK_WUXING[hero.wuXing]
      accentHex = wuxing.border
      accentText = wuxing.text
      const partner = this.battleSystem.getHeroBattleManager().getHeroLeylinePartner(unit.getDeployedData().instanceId)
      title = `${hero.name} · ${hero.star ?? 1}★ Lv.${hero.level}  [${wuxing.label}]`
      const critR = Math.round((stats.critRate ?? 0.1) * 100)
      const critD = Math.round((stats.critDamage ?? 0.5) * 100)
      line = `攻 ${stats.attack} · 速 ${stats.attackSpeed.toFixed(1)}/s · 程 ${stats.attackRange} · 暴 ${critR}%/+${critD}%`
      if (partner) {
        const rx = getGeneratingReactionPreviewTitle(hero.wuXing, partner.getHeroData().wuXing)
        leylineLine = `阵脉搭档：${partner.getHeroData().name}${rx ? `（${rx}）` : ''}`
      }
    } else {
      const troop = unit.getTroopData()
      title = `${troop.name} · ${troop.displayChar}`
      line = `攻 ${troop.baseAttack} · 速 ${troop.attackSpeed.toFixed(1)}/s · 程 ${troop.attackRange}`
    }

    const width = this.cameras.main.width
    const padX = 14
    const titleText = inkText(this, padX, 12, title, {
      size: 13,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const lineText = inkText(this, padX, 30, line, {
      size: 12,
      color: InkText.wash,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const children: Phaser.GameObjects.GameObject[] = [titleText, lineText]
    let maxW = Math.max(titleText.width, lineText.width)
    let cardH = 42

    if (leylineLine) {
      const leyTxt = inkText(this, padX, 48, leylineLine, {
        size: 12,
        color: accentText,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      maxW = Math.max(maxW, leyTxt.width)
      cardH = 60
      children.push(leyTxt)
    }

    const cardW = Math.round(maxW + padX * 2)
    const cardX = Math.max(12, Math.min(width - cardW - 12, Math.round(unit.x - cardW / 2)))
    const unitTopGap = unit instanceof HeroEntity ? 44 : 30
    const cardY = Math.max(46, Math.round(unit.y - unitTopGap - cardH))

    const c = this.add.container(cardX, cardY)
    c.setDepth(45)

    const bg = this.add.graphics()
    const caretX = Math.max(16, Math.min(cardW - 16, Math.round(unit.x - cardX)))
    bg.fillStyle(0x18130e, 0.16)
    bg.fillRoundedRect(2, 3, cardW, cardH, 5)
    bg.fillStyle(InkColor.paper, 0.97)
    bg.fillRoundedRect(0, 0, cardW, cardH, 5)
    bg.fillStyle(accentHex, 0.92)
    bg.fillRoundedRect(0, 0, 3.5, cardH, { tl: 5, tr: 0, bl: 5, br: 0 })
    bg.lineStyle(1.2, InkColor.ink, 0.62)
    bg.strokeRoundedRect(0, 0, cardW, cardH, 5)
    bg.fillStyle(InkColor.paper, 0.99)
    bg.fillTriangle(caretX - 5.5, cardH - 1.5, caretX, cardH + 5, caretX + 5.5, cardH - 1.5)
    bg.lineStyle(1.2, InkColor.ink, 0.62)
    bg.lineBetween(caretX - 5.5, cardH, caretX, cardH + 5)
    bg.lineBetween(caretX, cardH + 5, caretX + 5.5, cardH)

    c.add([bg, ...children])
    this.unitInfoContainer = c
  }

  private hideUnitInfo(): void {
    this.unitInfoContainer?.destroy()
    this.unitInfoContainer = null
  }

  /**
   * 底部栏状态：已上阵武将置灰 + 实时军粮不足视觉反馈（立绘淡化 + 费用转朱砂）
   */
  private updateDockState(): void {
    const currentCost = this.battleSystem.getState().currentCost

    for (const [heroId, item] of this.dockHeroItems) {
      const deployed = this.battleSystem.isHeroDeployed(heroId)
      const effectiveCost = this.battleSystem.getEffectiveHeroDeploymentCost(item.hero)
      const affordable = currentCost >= effectiveCost

      if (deployed) {
        item.image.setAlpha(0.3)
        item.image.setTint(0x8a8a8a)
        item.nameText.setAlpha(0.4)
        item.costText.setAlpha(0.4)
        item.costText.setColor(InkText.faint)
      } else if (!affordable) {
        item.image.setAlpha(0.54)
        item.image.setTint(0xc8c2b8)
        item.nameText.setAlpha(0.75)
        item.costText.setAlpha(0.95)
        item.costText.setColor(InkText.cinnabar)
      } else {
        item.image.setAlpha(1)
        item.image.clearTint()
        item.nameText.setAlpha(1)
        item.costText.setAlpha(1)
        item.costText.setColor(InkText.gold)
      }
    }

    for (const item of this.dockTroopItems.values()) {
      const affordable = currentCost >= item.troop.deploymentCost
      if (!affordable) {
        item.icon.setAlpha(0.54)
        item.icon.setTint(0xc8c2b8)
        item.nameText.setAlpha(0.75)
        item.costText.setAlpha(0.95)
        item.costText.setColor(InkText.cinnabar)
      } else {
        item.icon.setAlpha(1)
        item.icon.clearTint()
        item.nameText.setAlpha(1)
        item.costText.setAlpha(1)
        item.costText.setColor(InkText.gold)
      }
    }
  }

  /**
   * 部署失败文案
   */
  private deployFailMessage(reason: string | undefined, occupiedHint: string): string {
    switch (reason) {
      case 'insufficientCost': return '费用不足'
      case 'heroNotUnlocked': return '尚未解锁'
      case 'onPath': return '行军路线上不可布防'
      case 'invalidPosition': return '无法部署到该格'
      case 'cellOccupied': return occupiedHint
      case 'heroAlreadyDeployed': return '该武将已上阵'
      default: return '部署失败'
    }
  }

  /**
   * 显示临时消息（顶部墨块提示）
   */
  private showTemporaryMessage(message: string): void {
    inkToast(this, message, 100)
  }

  /**
   * 创建顶部极简三区令台（左资源 · 中天时阵次 · 右纯粹操作，去双层重框、零空洞）
   */
  private createTopCommandBar(width: number): void {
    const bar = this.add.container(0, 0)
    bar.setDepth(25)
    const py = 21
    const plaqueH = 34

    // 1. 左区：极简军粮铭牌（96px 宽，矢量粮袋图标 + 居中数值，与下方 96px「战功录」严格对齐）
    const leftW = 96
    const leftBg = this.add.graphics()
    leftBg.fillStyle(InkColor.paperPanel, 0.88)
    leftBg.fillRoundedRect(12, 4, leftW, plaqueH, 4)
    leftBg.lineStyle(1, InkColor.ink, 0.36)
    leftBg.strokeRoundedRect(12, 4, leftW, plaqueH, 4)
    bar.add(leftBg)

    this.createGrainIcon(bar, 32, py)
    this.costText = inkText(this, 72, py, '20', {
      size: 15,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    bar.add(this.costText)

    // 1.2 地图终点「大汉帅营」营门下方宣纸朱盾耐久铭牌（避开上方「帥」字大旗与来敌路径）
    this.createBaseHealthOverlay(width)

    // 2. 中区：司天战报匾（天时图标 + 居中波次，按需于右侧紧贴浮现「击鼓」）
    const midW = 176
    const midX = Math.round((width - midW) / 2)
    const midBg = this.add.graphics()
    midBg.fillStyle(InkColor.paperPanel, 0.88)
    midBg.fillRoundedRect(midX, 4, midW, plaqueH, 4)
    midBg.lineStyle(1, InkColor.ink, 0.36)
    midBg.strokeRoundedRect(midX, 4, midW, plaqueH, 4)
    bar.add(midBg)

    // 天时矢量图标置于中匾左侧
    this.createMilitaryBadge(bar, midX + 24, py)

    // 淡墨细竖分隔线
    const midRule = this.add.graphics()
    midRule.lineStyle(1, InkColor.ink, 0.18)
    midRule.lineBetween(midX + 46, 10, midX + 46, 32)
    bar.add(midRule)

    // 居中对称波次/烽火区（涵盖 [midX + 46, midX + midW] 中心，点击展开烽火战阵浮笺）
    const waveCenterX = Math.round(midX + 111)
    this.waveBadgeAnchorX = waveCenterX
    const waveHit = this.add.rectangle(waveCenterX, py, 126, 28, 0x000000, 0)
    waveHit.setInteractive({ useHandCursor: true })
    waveHit.on('pointerover', () => {
      this.waveText?.setColor(InkText.cinnabar)
    })
    waveHit.on('pointerout', () => {
      this.waveText?.setColor(this.currentWaveTextColor)
    })
    waveHit.on('pointerdown', () => {
      this.toggleWaveBeaconPopover()
    })
    bar.add(waveHit)

    this.waveBeaconDotGfx = this.add.graphics()
    bar.add(this.waveBeaconDotGfx)

    this.waveText = inkText(this, waveCenterX, py, '1 / 15', {
      size: 14,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    bar.add(this.waveText)

    // 战斗中提前唤波「击鼓」按钮（独立紧贴中匾右侧浮现，隐藏时零空洞！）
    this.earlyWaveBtn = createInkButton(this, midX + midW + 30, py, 48, 28, '击鼓', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb53a32,
      textColor: InkText.paper,
      fontSize: 12,
      onClick: () => this.handleEarlyWave()
    })
    this.earlyWaveBtn.setDepth(26)
    this.earlyWaveBtn.setVisible(false)

    // 3. 右区：极简纯粹操作令台（军令令牌二合一 · 倍速 · 矢量暂停，紧凑 136px 全图标化）
    const rightW = 136
    const rx = width - rightW - 12
    const rightBg = this.add.graphics()
    rightBg.fillStyle(InkColor.paperPanel, 0.88)
    rightBg.fillRoundedRect(rx, 4, rightW, plaqueH, 4)
    rightBg.lineStyle(1, InkColor.ink, 0.36)
    rightBg.strokeRoundedRect(rx, 4, rightW, plaqueH, 4)
    bar.add(rightBg)

    // 军令令牌二合一图标（有令拆策、无令览策）(rx + 22)
    this.energyGaugeBar = new EnergyGaugeBar(
      this,
      rx + 22,
      py,
      this.battleSystem.getAugmentManager(),
      () => this.openAugmentModal(),
      () => this.openAugmentStatusModal()
    )
    bar.add(this.energyGaugeBar)

    // 令牌与播控之间的淡墨细竖分隔线
    const rightRule = this.add.graphics()
    rightRule.lineStyle(1, InkColor.ink, 0.16)
    rightRule.lineBetween(rx + 44, 10, rx + 44, 32)
    bar.add(rightRule)

    // 倍速切换 (rx + 71)
    const speedBtn = createInkButton(this, rx + 71, py, 38, 26, '1X', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => this.toggleSpeed()
    })
    speedBtn.setDepth(26)
    const speedTxt = speedBtn.getAt(1) as Phaser.GameObjects.Text
    if (speedTxt) this.speedBtnText = speedTxt

    // 矢量水墨暂停/继续印钮 (rx + 112)
    const pauseContainer = this.add.container(rx + 112, py)
    pauseContainer.setDepth(26)
    this.pauseBtnBg = this.add.rectangle(0, 0, 28, 26, InkColor.paperDeep, 0.95)
    this.pauseBtnBg.setStrokeStyle(1, InkColor.inkFaint, 0.7)
    this.pauseBtnBg.setInteractive({ useHandCursor: true })
    this.pauseBtnBg.on('pointerdown', () => this.togglePause())
    this.pauseIconGfx = this.add.graphics()
    pauseContainer.add([this.pauseBtnBg, this.pauseIconGfx])
    this.refreshPauseIcon(false)
  }

  /**
   * 绘制矢量水墨暂停(||) / 继续(▶)图标，暂停态朱砂高亮一目了然
   */
  private refreshPauseIcon(paused: boolean): void {
    if (!this.pauseIconGfx || !this.pauseBtnBg) return
    this.pauseIconGfx.clear()
    if (paused) {
      this.pauseBtnBg.setFillStyle(InkColor.cinnabar, 0.94)
      this.pauseBtnBg.setStrokeStyle(1, 0x6e1b15, 0.9)
      this.pauseIconGfx.fillStyle(0xfdfbf7, 0.98)
      this.pauseIconGfx.fillTriangle(-3.5, -5.5, 5.5, 0, -3.5, 5.5)
    } else {
      this.pauseBtnBg.setFillStyle(InkColor.paperDeep, 0.95)
      this.pauseBtnBg.setStrokeStyle(1, InkColor.inkFaint, 0.7)
      this.pauseIconGfx.fillStyle(InkColor.inkStrong, 0.9)
      this.pauseIconGfx.fillRect(-4.2, -5.2, 2.8, 10.4)
      this.pauseIconGfx.fillRect(1.4, -5.2, 2.8, 10.4)
    }
  }

  /**
   * 在地图终点大汉帅营辕门正下方绘制「同轴对齐无框水墨血线」
   * 坐标严格与 PathRenderer.createHanCommandGate(Math.min(1254, endPt.x), endPt.y) 同轴居中、同宽 44px
   */
  private createBaseHealthOverlay(width: number): void {
    const path = this.currentLevelConfig?.map?.path
    const endPt = path && path.length > 0 ? path[path.length - 1] : { x: width - 80, y: 360 }
    const gateX = Math.min(1254, endPt.x)
    const cx = Math.round(gateX)
    const cy = Math.min(this.cameras.main.height - 90, Math.round(endPt.y + 24))

    const container = this.add.container(cx, cy)
    container.setDepth(22)

    this.baseHealthBarGfx = this.add.graphics()
    const startHp = this.currentLevelConfig?.playerStartHealth || 20
    this.healthText = inkText(this, 6, 11, `${startHp}`, {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    container.add([this.baseHealthBarGfx, this.healthText])
    this.lastBaseHealthSig = ''
    this.refreshBaseHealthBar(startHp, startHp)
  }

  /**
   * 刷新帅营同轴无框水墨血线（上：与辕门同宽 44px 枯笔血线；下：居中微盾 + 锐利墨数）
   */
  private refreshBaseHealthBar(hp: number, maxHp: number): void {
    const sig = `${hp}/${maxHp}`
    if (sig === this.lastBaseHealthSig) return
    this.lastBaseHealthSig = sig

    const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0))
    const isCritical = ratio <= 0.25

    if (this.healthText) {
      this.healthText.setText(`${hp}`)
      this.healthText.setColor(isCritical ? InkText.cinnabar : InkText.strong)
    }

    const g = this.baseHealthBarGfx
    if (!g) return
    g.clear()

    const fillCol = ratio > 0.5 ? 0x5f7a4a : ratio > 0.25 ? 0xb5832d : InkColor.cinnabar

    // 1. 极淡无边宣纸透气晕（居中贴合辕门宽度，零框线）
    g.fillStyle(InkColor.paper, 0.42)
    g.fillEllipse(0, 6, 50, 22)

    // 2. 与大汉辕门飞檐严格同宽（44px）、同轴居中的枯笔血线
    const barW = 44
    const barH = 3.5
    const barX = -barW / 2
    const barY = -barH / 2
    g.fillStyle(InkColor.ink, 0.2)
    g.fillRoundedRect(barX, barY, barW, barH, 1.5)
    if (ratio > 0) {
      const fillW = Math.max(2, barW * ratio)
      g.fillStyle(fillCol, 0.95)
      g.fillRoundedRect(barX, barY, fillW, barH, 1.5)
    }

    // 3. 血线正下方居中排布：微缩朱漆金边汉盾 + 墨字耐久（视觉重心严格落在 gateX 中轴）
    const sx = -10
    const sy = 11
    g.fillStyle(0x9e2b25, 0.94)
    g.beginPath()
    g.moveTo(sx, sy - 4.4)
    g.lineTo(sx + 3.8, sy - 2.9)
    g.lineTo(sx + 3.4, sy + 1.1)
    g.lineTo(sx, sy + 4.5)
    g.lineTo(sx - 3.4, sy + 1.1)
    g.lineTo(sx - 3.8, sy - 2.9)
    g.closePath()
    g.fillPath()
    g.lineStyle(0.95, 0xd4af37, 0.9)
    g.strokePath()
    g.fillStyle(0xf2d479, 0.95)
    g.fillCircle(sx, sy - 0.1, 1.05)
  }

  /**
   * 绘制顶部左区「水墨军粮袋」矢量图标（束口麻袋 + 朱砂绳结 + 袋面禾穗纹）
   */
  private createGrainIcon(
    container: Phaser.GameObjects.Container,
    x: number,
    y: number
  ): void {
    const cx = Math.round(x)
    const cy = Math.round(y)
    const iconContainer = this.add.container(cx, cy)

    const hit = this.add.rectangle(0, 0, 26, 26, 0x000000, 0)
    hit.setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => iconContainer.setScale(1.07))
    hit.on('pointerout', () => iconContainer.setScale(1))
    hit.on('pointerdown', () => {
      this.toggleGrainPopover()
    })

    const g = this.add.graphics()

    // 淡青宣圆徽底晕（与右侧圆形军令令牌视觉呼应）
    g.fillStyle(0xe5e4d2, 0.72)
    g.fillCircle(0, 0, 12)
    g.lineStyle(1, 0x6b6048, 0.42)
    g.strokeCircle(0, 0, 12)

    // 束口折褶袋顶
    g.fillStyle(0xebd291, 1)
    g.beginPath()
    g.moveTo(-3.5, -3.5)
    g.lineTo(-5.5, -7.8)
    g.lineTo(-1.6, -6.3)
    g.lineTo(0, -8.1)
    g.lineTo(1.6, -6.3)
    g.lineTo(5.5, -7.8)
    g.lineTo(3.5, -3.5)
    g.closePath()
    g.fillPath()
    g.lineStyle(1.15, 0x2a2117, 0.9)
    g.strokePath()

    // 饱满军粮袋身 + 暖赭立体阴面
    g.fillStyle(0xdcb25f, 1)
    g.fillEllipse(0, 2.4, 14, 11.4)
    g.fillStyle(0xb98a3b, 0.48)
    g.fillEllipse(1.6, 3.8, 9, 7)
    g.lineStyle(1.25, 0x2a2117, 0.92)
    g.strokeEllipse(0, 2.4, 14, 11.4)

    // 朱砂束袋绳与结尾
    g.lineStyle(2.0, 0xa82e26, 0.98)
    g.lineBetween(-4.2, -3.2, 4.2, -3.2)
    g.fillStyle(0xa82e26, 1)
    g.fillCircle(3.8, -3.2, 1.4)
    g.lineStyle(1.2, 0xa82e26, 0.92)
    g.lineBetween(4.2, -3.2, 6.2, -1.0)

    // 袋面微缩禾穗暗纹
    g.lineStyle(1.0, 0x5c4116, 0.85)
    g.lineBetween(0, -0.4, 0, 5.4)
    g.lineBetween(0, 1.4, -2.4, 0.2)
    g.lineBetween(0, 1.4, 2.4, 0.2)
    g.lineBetween(0, 3.6, -2.4, 2.4)
    g.lineBetween(0, 3.6, 2.4, 2.4)

    iconContainer.add([hit, g])
    container.add(iconContainer)
  }

  /**
   * 切换战斗速度 (1X / 2X / 3X / 5X)
   */
  private toggleSpeed(): void {
    const current = this.battleSystem.getTimeScale()
    let idx = this.speedOptions.findIndex(s => Math.abs(s - current) < 0.1)
    if (idx === -1) idx = 0
    const next = this.speedOptions[(idx + 1) % this.speedOptions.length]
    this.battleSystem.setTimeScale(next)
    if (this.speedBtnText) {
      this.speedBtnText.setText(`${next}X`)
    }
    inkToast(this, `战速已调整为 ${next}X`, 60)
  }

  /**
   * 切换暂停 / 继续
   */
  private togglePause(): void {
    const paused = this.battleSystem.togglePause()
    this.refreshPauseIcon(paused)
    if (paused) {
      this.showPauseOverlay()
    } else {
      this.hidePauseOverlay()
    }
  }

  /**
   * 显示暂停状态幕帘
   */
  private showPauseOverlay(): void {
    if (this.pauseOverlay) return
    const width = this.cameras.main.width
    const height = this.cameras.main.height

    const c = this.add.container(0, 0)
    c.setDepth(50)

    const mask = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.25)
    mask.setInteractive()
    mask.on('pointerdown', () => this.togglePause())
    c.add(mask)

    const box = this.add.graphics()
    box.fillStyle(InkColor.paperPanel, 0.96)
    box.fillRoundedRect(width / 2 - 140, height / 2 - 45, 280, 90, 8)
    box.lineStyle(2, InkColor.ink, 0.75)
    box.strokeRoundedRect(width / 2 - 140, height / 2 - 45, 280, 90, 8)
    c.add(box)

    const title = inkText(this, width / 2, height / 2 - 15, '战局休整 · 暂停中', {
      size: 20,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const tip = inkText(this, width / 2, height / 2 + 18, '点击屏幕任意处或右上角继续战斗', {
      size: 13,
      color: InkText.faint,
      originX: 0.5,
      originY: 0.5
    })
    c.add([title, tip])

    this.pauseOverlay = c
  }

  private hidePauseOverlay(): void {
    if (this.pauseOverlay) {
      this.pauseOverlay.destroy()
      this.pauseOverlay = null
    }
  }

  /**
   * 开启军师锦囊三选一弹窗
   */
  private openAugmentModal(): void {
    if (this.augmentModal) return
    this.battleSystem.setPaused(true)

    this.augmentModal = new AugmentSelectModal(
      this,
      this.battleSystem.getAugmentManager(),
      this.battleSystem.getDeployedHeroIds(),
      this.battleSystem.getDeployedWuXing(),
      (selected) => {
        this.augmentModal = null
        this.battleSystem.setPaused(false)
        this.energyGaugeBar.updateProgress()
        this.stratagemRelicBar?.refresh(true)
        inkToast(this, `【获锦囊】${selected.name}：${selected.subtitle || ''}`, 90)
      },
      () => {
        this.augmentModal = null
        this.battleSystem.setPaused(false)
        this.energyGaugeBar.updateProgress()
      }
    )
  }

  /**
   * 开启战前部署环节（零悬浮横幅、零重复Toast，保持古战场画心通透无遮挡）
   */
  private initDeploymentPhase(): void {
    this.isDeploymentPhase = true

    // 保持战前山水留白（仅在按住拖拽武将/兵种时动态唤出极淡网格）
    this.deploymentZoneRenderer.setGridVisible(false)

    // 初始化战斗系统处于战前部署状态
    this.battleSystem.initDeploymentPhase()

    // 底部画卷展示「击鼓出师」印钮
    if (this.deployStartBtn) {
      this.deployStartBtn.setVisible(true)
    }
    if (this.dockHintBg) {
      this.dockHintBg.setVisible(false)
    }
    if (this.dockHintText) {
      this.dockHintText.setVisible(false)
    }

    // 部署阶段隐藏顶部「击鼓」，统一由底部「击鼓出师」触发，杜绝重复
    if (this.earlyWaveBtn) {
      this.earlyWaveBtn.setVisible(false)
    }
  }

  /**
   * 完成战前部署，正式开始出兵迎敌
   */
  private completeDeployment(): void {
    if (!this.isDeploymentPhase) return
    this.isDeploymentPhase = false

    // 战鼓铜锣轰鸣音效与镜头微震
    SoundFX.gong(0.8)
    SoundFX.thud(0.6)
    this.cameras.main.shake(200, 0.003)

    if (this.deploymentBannerContainer) {
      this.deploymentBannerContainer.destroy()
      this.deploymentBannerContainer = null
    }

    // 底部画卷切换为简雅题识
    if (this.deployStartBtn) {
      this.deployStartBtn.setVisible(false)
    }
    if (this.dockHintText) {
      this.dockHintText.setVisible(true)
    }

    // 战场网格淡出为清爽水墨画卷
    this.deploymentZoneRenderer.setGridVisible(false)

    // 正式开启战斗与出兵
    this.battleSystem.startBattle()
  }

  /**
   * 击鼓迎敌：战前部署阶段触发开始出兵；战斗交火期则提前召唤下一波敌人
   */
  private handleEarlyWave(): void {
    if (this.isDeploymentPhase) {
      this.completeDeployment()
      return
    }
    const res = this.battleSystem.callNextWaveEarly()
    if (res.success) {
      inkToast(this, `擂鼓迎敌 · 军费 +${res.bonusCost}`, 88)
    } else {
      inkToast(this, '尚未到迎敌时机', 60)
    }
  }

  /**
   * 创建UI
   */
  private createUI(width: number, height: number): void {
    this.createTopCommandBar(width)
    this.createDeployDock(width, height)
    this.createScrollVignette(width, height)
    this.damageStatsPanel = new BattleDamageStatsPanel(this, 12, 44, 'left')
    this.stratagemRelicBar = new StratagemRelicBar(
      this,
      12,
      height - 70,
      this.battleSystem.getAugmentManager(),
      () => this.openAugmentStatusModal()
    )
  }

  /**
   * 宋画长卷宣纸焦墨柔晕暗角（极淡非交互氛围收口，无硬黑框）
   */
  private createScrollVignette(width: number, height: number): void {
    const vg = this.add.graphics()
    vg.setDepth(20)
    const layers = [
      { thick: 34, alpha: 0.03 },
      { thick: 16, alpha: 0.045 },
      { thick: 6, alpha: 0.06 }
    ]
    for (const l of layers) {
      vg.fillStyle(0x2a231c, l.alpha)
      vg.fillRect(0, 0, width, l.thick)
      vg.fillRect(0, height - l.thick, width, l.thick)
      vg.fillRect(0, l.thick, l.thick, height - l.thick * 2)
      vg.fillRect(width - l.thick, l.thick, l.thick, height - l.thick * 2)
    }
  }

  /**
   * 底部居中悬浮矮卷轴 Dock（高 66px、左右留白透出山水，战斗中自动微淡并支持一键收起/展开）
   */
  private createDeployDock(width: number, height: number): void {
    this.dockHeight = 66
    this.isDockCollapsed = false
    const dockW = 796
    const dockX = width / 2
    const dockY = height - this.dockHeight / 2 - 4

    this.deployDock = this.add.container(0, 0)
    this.deployDock.setDepth(35)

    // 1. 悬浮矮手卷底衬（紫檀卷轴杆与玉轴头）
    const scrollG = this.add.graphics()
    scrollG.fillStyle(InkColor.inkStrong, 0.12)
    scrollG.fillRoundedRect(dockX - dockW / 2 + 3, dockY - this.dockHeight / 2 + 4, dockW, this.dockHeight, 6)
    scrollG.fillStyle(InkColor.paperPanel, 0.92)
    scrollG.fillRoundedRect(dockX - dockW / 2, dockY - this.dockHeight / 2, dockW, this.dockHeight, 5)
    scrollG.lineStyle(1.4, InkColor.ink, 0.72)
    scrollG.strokeRoundedRect(dockX - dockW / 2, dockY - this.dockHeight / 2, dockW, this.dockHeight, 5)
    scrollG.lineStyle(0.8, InkColor.inkFaint, 0.30)
    scrollG.strokeRoundedRect(dockX - dockW / 2 + 4, dockY - this.dockHeight / 2 + 4, dockW - 8, this.dockHeight - 8, 3)

    // 左右乌木卷轴杆与鎏金轴头
    const leftRollerX = dockX - dockW / 2 - 5
    const rightRollerX = dockX + dockW / 2 - 3
    scrollG.fillStyle(0x2f241f, 0.95)
    scrollG.fillRoundedRect(leftRollerX, dockY - this.dockHeight / 2 - 2, 7, this.dockHeight + 4, 3)
    scrollG.fillRoundedRect(rightRollerX, dockY - this.dockHeight / 2 - 2, 7, this.dockHeight + 4, 3)
    scrollG.fillStyle(0xa0782f, 0.95)
    scrollG.fillRect(leftRollerX + 1, dockY - this.dockHeight / 2 - 5, 5, 3)
    scrollG.fillRect(leftRollerX + 1, dockY + this.dockHeight / 2 + 2, 5, 3)
    scrollG.fillRect(rightRollerX + 1, dockY - this.dockHeight / 2 - 5, 5, 3)
    scrollG.fillRect(rightRollerX + 1, dockY + this.dockHeight / 2 + 2, 5, 3)
    this.deployDock.add(scrollG)

    // 拦截画卷区域点击穿透 + 悬停恢复满透明度
    const hitBg = this.add.rectangle(dockX, dockY, dockW, this.dockHeight, 0xffffff, 0.001)
    hitBg.setInteractive()
    hitBg.on('pointerover', () => {
      if (!this.isDockCollapsed) this.deployDock.setAlpha(1)
    })
    hitBg.on('pointerout', () => {
      if (!this.isDockCollapsed && !this.isDeploymentPhase) this.deployDock.setAlpha(0.82)
    })
    this.deployDock.add(hitBg)

    // 2. 左侧退阵按钮（二次轻确认防误触：首点转朱砂「确认?」，2.5s 自动还原）
    this.backConfirmArmed = false
    const backBtn = createInkButton(this, dockX - dockW / 2 + 42, dockY, 58, 30, '退阵', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 12,
      stroke: InkColor.ink,
      onClick: () => {
        const bgRect = backBtn.getAt(0) as Phaser.GameObjects.Rectangle
        const labelTxt = backBtn.getAt(1) as Phaser.GameObjects.Text
        if (this.backConfirmArmed) {
          this.backConfirmTimer?.remove(false)
          this.backConfirmArmed = false
          this.scene.start('TitleScene')
          return
        }
        this.backConfirmArmed = true
        bgRect?.setFillStyle(InkColor.cinnabar, 0.96)
        labelTxt?.setText('确认退阵')
        labelTxt?.setColor(InkText.paper)
        this.backConfirmTimer?.remove(false)
        this.backConfirmTimer = this.time.delayedCall(2500, () => {
          this.backConfirmArmed = false
          if (bgRect?.active) bgRect.setFillStyle(InkColor.paperDeep, 1)
          if (labelTxt?.active) {
            labelTxt.setText('退阵')
            labelTxt.setColor(InkText.ink)
          }
        })
      }
    })
    const backBgRect = backBtn.getAt(0) as Phaser.GameObjects.Rectangle
    backBgRect?.on('pointerover', () => {
      if (this.backConfirmArmed) backBgRect.setFillStyle(0xb53a32, 0.98)
    })
    backBgRect?.on('pointerout', () => {
      if (this.backConfirmArmed) backBgRect.setFillStyle(InkColor.cinnabar, 0.96)
    })
    this.deployDock.add(backBtn)

    // 3. 五虎上将槽位
    const saveManager = SaveManager.getInstance()
    const heroes = Array.from(saveManager.loadHeroes().values())

    let x = dockX - dockW / 2 + 108
    for (const hero of heroes) {
      this.addDockHero(hero, x, dockY)
      x += 64
    }

    // 竖向中锋墨线分隔
    const divider = this.add.rectangle(x - 16, dockY, 1, 42, InkColor.ink, 0.24)
    this.deployDock.add(divider)
    x += 10

    // 4. 四系兵种槽位
    for (const troop of troops) {
      this.addDockTroop(troop, x, dockY)
      x += 58
    }

    // 5. 右侧卷尾：布阵期为朱砂虎符「击鼓出师」，交火期呈精炼题识
    const actionX = dockX + dockW / 2 - 62
    this.dockHintText = inkText(this, actionX, dockY, '按住观势 · 拖回撤', {
      size: 12,
      color: InkText.faint,
      originX: 0.5,
      originY: 0.5
    })
    this.dockHintText.setVisible(false)
    this.deployDock.add(this.dockHintText)

    this.deployStartBtn = createInkButton(
      this,
      actionX,
      dockY,
      98,
      34,
      '◆ 击鼓出师 ◆',
      {
        fill: InkColor.cinnabar,
        hoverFill: 0xb53a32,
        textColor: InkText.paper,
        fontSize: 12,
        stroke: 0xd4af37,
        onClick: () => this.completeDeployment()
      }
    )
    this.deployDock.add(this.deployStartBtn)

    // 6. 与卷轴顶边无缝融合的半拱小拉耳（去生硬四边补丁方框，战斗中一键藏卷赏山水）
    const tabY = height - this.dockHeight - 13
    const tabContainer = this.add.container(Math.round(dockX), Math.round(tabY))
    tabContainer.setDepth(36)
    this.dockToggleBgGfx = this.add.graphics()
    const tabHit = this.add.rectangle(0, 0, 62, 20, 0x000000, 0)
    tabHit.setInteractive({ useHandCursor: true })
    this.dockToggleText = inkText(this, 0, 1, '▾ 藏卷', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    tabContainer.add([this.dockToggleBgGfx, this.dockToggleText, tabHit])
    this.drawDockToggleTab(false)

    tabHit.on('pointerover', () => {
      this.drawDockToggleTab(true)
      this.dockToggleText?.setColor(InkText.strong)
    })
    tabHit.on('pointerout', () => {
      this.drawDockToggleTab(false)
      this.dockToggleText?.setColor(InkText.faint)
    })
    tabHit.on('pointerup', () => this.toggleDeployDockCollapse())
    this.dockToggleBtn = tabContainer
  }

  private drawDockToggleTab(hovered: boolean): void {
    const g = this.dockToggleBgGfx
    if (!g) return
    g.clear()
    const w = 60
    const h = 19
    const r = { tl: 7, tr: 7, bl: 0, br: 0 }
    g.fillStyle(hovered ? InkColor.paper : InkColor.paperPanel, hovered ? 0.98 : 0.93)
    g.fillRoundedRect(-w / 2, -h / 2, w, h + 1, r)
    g.lineStyle(1.2, InkColor.ink, hovered ? 0.78 : 0.58)
    g.beginPath()
    g.moveTo(-w / 2, h / 2)
    g.lineTo(-w / 2, -h / 2 + 7)
    g.arc(-w / 2 + 7, -h / 2 + 7, 7, Math.PI, Math.PI * 1.5, false)
    g.lineTo(w / 2 - 7, -h / 2)
    g.arc(w / 2 - 7, -h / 2 + 7, 7, Math.PI * 1.5, Math.PI * 2, false)
    g.lineTo(w / 2, h / 2)
    g.strokePath()
  }

  /**
   * 一键收起/展开底部矮卷轴
   */
  private toggleDeployDockCollapse(): void {
    const height = this.cameras.main.height
    this.isDockCollapsed = !this.isDockCollapsed
    const targetDockY = this.isDockCollapsed ? this.dockHeight + 10 : 0
    const targetTabY = this.isDockCollapsed ? height - 10 : height - this.dockHeight - 13

    this.tweens.add({
      targets: this.deployDock,
      y: targetDockY,
      alpha: this.isDockCollapsed ? 0.15 : (this.isDeploymentPhase ? 1 : 0.82),
      duration: 200,
      ease: 'Cubic.easeOut'
    })
    if (this.dockToggleBtn) {
      this.tweens.add({
        targets: this.dockToggleBtn,
        y: targetTabY,
        duration: 200,
        ease: 'Cubic.easeOut'
      })
    }
    this.dockToggleText?.setText(this.isDockCollapsed ? '▴ 展卷' : '▾ 藏卷')
    this.drawDockToggleTab(false)
  }

  private addDockHero(hero: Hero, x: number, y: number): void {
    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      const heroImage = this.add.image(x, y - 11, imageKey)
      heroImage.setDisplaySize(32, 32)
      heroImage.setInteractive({ useHandCursor: true })
      heroImage.on('pointerover', () => heroImage.setScale(heroImage.scaleX * 1.08))
      heroImage.on('pointerout', () => heroImage.setDisplaySize(32, 32))
      heroImage.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.beginDrag({ kind: 'hero', hero }, pointer)
      })
      this.deployDock.add(heroImage)

      const nameText = inkText(this, x, y + 11, hero.name, {
        size: 12,
        color: InkText.ink,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const effectiveCost = this.battleSystem.getEffectiveHeroDeploymentCost(hero)
      const costText = inkText(this, x, y + 24, `粮${effectiveCost}`, {
        size: 12,
        color: InkText.gold,
        originX: 0.5,
        originY: 0.5
      })
      this.deployDock.add(nameText)
      this.deployDock.add(costText)

      this.dockHeroItems.set(hero.id, { hero, image: heroImage, nameText, costText })
    }
  }

  private addDockTroop(troop: TroopConfig, x: number, y: number): void {
    const textureKey = this.getTroopTextureKey(troop.type)
    const troopIcon = this.add.image(x, y - 11, textureKey)
    troopIcon.setDisplaySize(30, 30)
    troopIcon.setInteractive({ useHandCursor: true })
    troopIcon.on('pointerover', () => troopIcon.setScale(troopIcon.scaleX * 1.12))
    troopIcon.on('pointerout', () => troopIcon.setDisplaySize(30, 30))
    troopIcon.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.beginDrag({ kind: 'troop', troop }, pointer)
    })

    const nameText = inkText(this, x, y + 11, troop.name, {
      size: 12,
      color: InkText.ink,
      originX: 0.5,
      originY: 0.5
    })
    const costText = inkText(this, x, y + 24, `粮${troop.deploymentCost}`, {
      size: 12,
      color: InkText.gold,
      originX: 0.5,
      originY: 0.5
    })
    this.deployDock.add(troopIcon)
    this.deployDock.add(nameText)
    this.deployDock.add(costText)

    this.dockTroopItems.set(troop.id, { troop, icon: troopIcon, nameText, costText })
  }

  /**
   * 获取兵种剪影纹理key
   */
  private getTroopTextureKey(type: string): string {
    const map: Record<string, string> = {
      spearman: 'ink_troop_spearman',
      archer: 'ink_troop_archer',
      cavalry: 'ink_troop_cavalry',
      swordsman: 'ink_troop_swordsman'
    }
    return map[type] || 'ink_troop_spearman'
  }

  /**
   * 获取英雄头像图片key（优先使用水墨将魂剪影）
   */
  private getHeroImageKey(heroId: string): string {
    const silhouetteMap: Record<string, string> = {
      'hero_guanyu': 'ink_hero_guanyu',
      'hero_zhangfei': 'ink_hero_zhangfei',
      'hero_zhaoyun': 'ink_hero_zhaoyun',
      'hero_huangzhong': 'ink_hero_huangzhong',
      'hero_machao': 'ink_hero_machao'
    }

    const key = silhouetteMap[heroId]
    if (key && this.textures.exists(key)) {
      return key
    }

    if (this.textures.exists('ink_hero_generic')) {
      return 'ink_hero_generic'
    }

    return 'hero_placeholder'
  }

  /**
   * 注册战斗事件回调
   */
  private registerBattleCallbacks(): void {
    this.battleSystem.onEnemyKilled((enemy) => {
      console.log(`敌人 ${enemy.getEnemyData().name} 被击杀`)
    })

    this.battleSystem.onEnemyReachedExit((enemy) => {
      const data = enemy.getEnemyData()
      if (data.type === 'boss') {
        this.showTemporaryMessage(`【大营沦陷 · 斩将夺旗】统帅 ${data.name} 突破防线！`)
      } else if (data.type === 'elite') {
        this.showTemporaryMessage(`精英【${data.name}】突破防线，帅营 -3！`)
      } else {
        this.showTemporaryMessage('敌兵突破防线，帅营 -1！')
      }
    })

    // 记录初始天时键值并同步战前天象氛围（新一波到来静默出兵，仅在天时真正流转变化时弹出提示）
    const initWs = this.battleSystem.getWeatherSystem()
    const initWeather = initWs.getCurrentWeather()
    const initSec = initWs.getCurrentSecondaryWeather()
    this.lastAnnouncedWeatherKey = initSec ? `${initWeather.id}+${initSec.id}` : initWeather.id
    const initMood = initWeather.ambientWeatherKey || 'clear'
    this.weatherFX.setWeather(initWeather.id)
    this.shanshuiBg?.setWeatherMood(initMood)

    // 无弹窗动态天时轮转监听（仅天时发生变化时提示）
    this.battleSystem.onWeatherChanged((weather) => {
      const ws = this.battleSystem.getWeatherSystem()
      const secWeather = ws.getCurrentSecondaryWeather()
      const nextKey = secWeather ? `${weather.id}+${secWeather.id}` : weather.id
      const mood = weather.ambientWeatherKey || 'clear'
      this.updateMilitaryBadge()
      this.weatherFX.setWeather(weather.id)
      this.shanshuiBg?.setWeatherMood(mood)

      if (nextKey !== this.lastAnnouncedWeatherKey) {
        this.lastAnnouncedWeatherKey = nextKey
        if (secWeather) {
          this.showTemporaryMessage(`天时流转 · 双象【${weather.name} · ${secWeather.name}】`)
        } else {
          this.showTemporaryMessage(`天时流转 · 【${weather.name}】`)
        }
      }
    })

    // 第 15 波通关抉择：【凯旋班师】 vs 【乘胜北伐 (Wave 16+)】
    this.battleSystem.onCampaignWave15Choice(() => {
      this.showCampaignWave15ChoiceModal()
    })

    this.battleSystem.onBattleEnd((result) => {
      this.time.delayedCall(1000, () => {
        this.scene.start('SettlementScene', { battleResult: result })
      })
    })

    this.battleSystem.onHeroPlaced((hero) => {
      this.wireUnitPress(hero)
    })

    this.battleSystem.onTroopPlaced((troop) => {
      this.wireUnitPress(troop)
    })

    // 监听军师锦囊就绪事件（静默刷新军令条，不再弹出冗余文字提示）
    this.battleSystem.getAugmentManager().setCallbacks({
      onStratagemReady: () => {
        this.energyGaugeBar?.updateProgress()
      }
    })

    this.battleSystem.onMilitarySituation((situation) => {
      this.openMilitarySituationModal(situation)
    })
  }

  /**
   * 弹出第 15 波关底统帅击败后的水墨抉择：
   * [◆ 凯旋班师 ◆] 或 [◆ 乘胜北伐 (Wave 16+) ◆]
   */
  private showCampaignWave15ChoiceModal(): void {
    if (this.wave15ChoiceModal) {
      this.wave15ChoiceModal.destroy()
      this.wave15ChoiceModal = null
    }

    const width = this.cameras.main.width
    const height = this.cameras.main.height

    const modal = this.add.container(0, 0)
    modal.setDepth(60)

    const mask = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.55)
    mask.setInteractive()
    modal.add(mask)

    const cardW = 500
    const cardH = 240
    const cardX = width / 2 - cardW / 2
    const cardY = height / 2 - cardH / 2

    const box = this.add.graphics()
    box.fillStyle(InkColor.paperPanel, 0.98)
    box.fillRoundedRect(cardX, cardY, cardW, cardH, 8)
    box.lineStyle(2.2, InkColor.cinnabar, 0.9)
    box.strokeRoundedRect(cardX, cardY, cardW, cardH, 8)
    box.lineStyle(1, InkColor.ink, 0.35)
    box.strokeRoundedRect(cardX + 6, cardY + 6, cardW - 12, cardH - 12, 6)
    modal.add(box)

    const title = inkText(this, width / 2, cardY + 46, '十五波主帅授首 · 大捷', {
      size: 24,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const desc = inkText(
      this,
      width / 2,
      cardY + 102,
      '今可凯旋班师受赏，或率原阵踏入第 16 波无尽烽火。',
      {
        size: 15,
        color: InkText.ink,
        originX: 0.5,
        originY: 0.5
      }
    )
    desc.setAlign('center')
    modal.add([title, desc])

    const triumphBtn = createInkButton(this, width / 2 - 120, cardY + 178, 204, 44, '◆ 凯旋班师 ◆', {
      fill: InkColor.inkStrong,
      hoverFill: InkColor.ink,
      textColor: InkText.paper,
      fontSize: 15,
      onClick: () => {
        modal.destroy()
        this.wave15ChoiceModal = null
        this.battleSystem.confirmCampaignVictory()
      }
    })

    const endlessBtn = createInkButton(this, width / 2 + 120, cardY + 178, 204, 44, '◆ 乘胜北伐 ◆', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb53a32,
      textColor: InkText.paper,
      fontSize: 15,
      onClick: () => {
        modal.destroy()
        this.wave15ChoiceModal = null
        inkToast(this, '大军北伐 · 踏入第 16 波无尽烽火', 96)
        this.battleSystem.continueToEndlessNorthExpedition()
      }
    })

    modal.add([triumphBtn, endlessBtn])
    this.wave15ChoiceModal = modal
  }

  /**
   * 创建拖拽预览时的 160px 相生阵脉浮动标牌
   */
  private createLeylinePreviewBadge(): void {
    const bg = this.add.rectangle(0, 0, 156, 22, InkColor.paperPanel, 0.96)
    bg.setStrokeStyle(1.4, InkColor.cinnabar, 0.9)
    const txt = inkText(this, 0, 0, '', {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const c = this.add.container(0, 0, [bg, txt])
    c.setDepth(42)
    c.setVisible(false)
    this.leylinePreviewBg = bg
    this.leylinePreviewText = txt
    this.leylinePreviewBadge = c
  }

  /**
   * 渲染地面 160px 五行相生阵脉连线（含拖拽上阵/换位时的实时 160px 阵脉连线与双圆射程交叠预览）
   */
  private renderGeneratingLeylines(): void {
    if (!this.leylineGraphics || !this.battleSystem) return
    this.leylineGraphics.clear()

    const heroMgr = this.battleSystem.getHeroBattleManager()
    const heroes = heroMgr.getDeployedHeroes()
    const heroMap = new Map<string, HeroEntity>()
    for (const h of heroes) {
      heroMap.set(h.getDeployedData().instanceId, h)
    }

    // 1. 渲染已部署武将之间的常态 160px 相生阵脉连线（若某武将正被拖拽换位，跳过其旧连线改由实时预览绘制）
    const activeDragInstanceId = this.unitDrag?.dragging && this.unitDrag.kind === 'hero'
      ? this.unitDrag.instanceId
      : null

    const connections = heroMgr.getLeylineConnections()
    const baguaLinks: BaguaFormationLink[] = []
    const baguaNodeMap = new Map<string, BaguaHeroNode>()

    for (const conn of connections) {
      if (conn.sourceHeroId === activeDragInstanceId || conn.targetHeroId === activeDragInstanceId) {
        continue
      }
      const h1 = heroMap.get(conn.sourceHeroId)
      const h2 = heroMap.get(conn.targetHeroId)
      if (!h1 || !h2) continue

      baguaLinks.push({
        from: { x: h1.x, y: h1.y },
        to: { x: h2.x, y: h2.y },
        sourceWuXing: conn.sourceWuXing,
        targetWuXing: conn.targetWuXing
      })
      baguaNodeMap.set(conn.sourceHeroId, { wuXing: conn.sourceWuXing, x: h1.x, y: h1.y })
      baguaNodeMap.set(conn.targetHeroId, { wuXing: conn.targetWuXing, x: h2.x, y: h2.y })
    }

    // 同步生效武将连线到动态五行八卦大阵（无生效连线时自动隐去）
    this.baguaArray?.setActiveFormation(Array.from(baguaNodeMap.values()), baguaLinks)

    // 2. 拖拽新武将或波间拖拽已部署武将时，实时预览 160px 相生阵脉与双圆交叠火力区
    let dragHero: Hero | null = null
    let dragX = 0
    let dragY = 0
    let dragRange = 150

    if (this.dragPayload?.kind === 'hero' && this.dragGhost && this.dragGhost.visible) {
      dragHero = this.dragPayload.hero
      const cell = cellAt(this.dragGhost.x, this.dragGhost.y)
      const pt = cell ? cellCenter(cell) : { x: this.dragGhost.x, y: this.dragGhost.y }
      dragX = pt.x
      dragY = pt.y
      dragRange = dragHero.baseStats.attackRange
    } else if (this.unitDrag?.dragging && this.unitDrag.kind === 'hero' && this.unitDrag.unit instanceof HeroEntity) {
      dragHero = this.unitDrag.unit.getHeroData()
      const cell = cellAt(this.unitDrag.unit.x, this.unitDrag.unit.y)
      const pt = cell ? cellCenter(cell) : { x: this.unitDrag.unit.x, y: this.unitDrag.unit.y }
      dragX = pt.x
      dragY = pt.y
      dragRange = this.unitDrag.unit.getEffectiveStats().attackRange
    }

    if (!dragHero || dragY >= this.cameras.main.height - this.dockHeight) {
      this.leylinePreviewBadge?.setVisible(false)
      return
    }

    const rangeBonus = this.battleSystem.getAugmentManager().getAttackRangeBonus()
    const effectiveDragRange = dragRange + rangeBonus
    const partners: PreviewLeylinePartner[] = []

    for (const other of heroes) {
      const otherInstId = other.getDeployedData().instanceId
      if (otherInstId === activeDragInstanceId) continue
      const otherHeroData = other.getHeroData()
      const rxTitle = getGeneratingReactionPreviewTitle(dragHero.wuXing, otherHeroData.wuXing)
      if (!rxTitle) continue

      const dist = Phaser.Math.Distance.Between(dragX, dragY, other.x, other.y)
      if (dist <= 160) {
        partners.push({
          partnerX: other.x,
          partnerY: other.y,
          partnerWuXing: otherHeroData.wuXing,
          partnerRange: other.getEffectiveStats().attackRange + rangeBonus,
          partnerName: otherHeroData.name,
          reactionTitle: rxTitle
        })
      }
    }

    drawDragPreviewLeylines(
      this.leylineGraphics,
      { x: dragX, y: dragY, wuXing: dragHero.wuXing, range: effectiveDragRange },
      partners,
      160
    )

    if (partners.length > 0 && this.leylinePreviewBadge && this.leylinePreviewText && this.leylinePreviewBg) {
      const p0 = partners[0]
      const mx = Math.round((dragX + p0.partnerX) / 2)
      const my = Math.round((dragY + p0.partnerY) / 2 - 16)
      const badgeStr = `【脉】${p0.partnerName} · ${p0.reactionTitle}`
      this.leylinePreviewText.setText(badgeStr)
      this.leylinePreviewBg.setSize(Math.max(148, Math.round(this.leylinePreviewText.width + 20)), 22)
      this.leylinePreviewBadge.setPosition(mx, my)
      this.leylinePreviewBadge.setVisible(true)
    } else {
      this.leylinePreviewBadge?.setVisible(false)
    }
  }

  /**
   * 打开军机密信水墨文书弹窗
   */
  private openMilitarySituationModal(situation: MilitarySituation): void {
    if (this.militaryModal) {
      this.militaryModal.destroy()
      this.militaryModal = null
    }

    this.militaryModal = new MilitarySituationModal(this, situation, (type) => {
      this.battleSystem.applyMilitaryTactic(type)
      const tactic = this.battleSystem.getMilitarySituationManager().getActiveTactic()
      if (tactic) {
        inkToast(this, `【军机决断 · ${tactic.name}】已启奏全军`, 120)
        this.weatherFX.setWeather(situation.weather)
        this.shanshuiBg?.setWeatherMood(situation.weather)
        this.updateMilitaryBadge()
      }
      this.militaryModal = null
    })
  }

  /**
   * 创建顶部令台【观星台·天时】紧凑矢量图标印（晴空/朔风/梅雨/暴雪/焚风/黄沙专属水墨图标，点击展开司天浮笺）
   */
  private createMilitaryBadge(bar: Phaser.GameObjects.Container, posX: number = 726, posY: number = 22): void {
    const rx = Math.round(posX)
    const ry = Math.round(posY)
    this.weatherBadgeAnchorX = rx
    this.militaryBadgeContainer = this.add.container(rx, ry)
    this.militaryBadgeContainer.setVisible(true)

    this.militarySealBg = this.add.rectangle(0, 0, 32, 26, InkColor.paperDeep, 0.95)
    this.militarySealBg.setStrokeStyle(1.2, InkColor.ink, 0.75)
    this.militarySealBg.setInteractive({ useHandCursor: true })
    this.militarySealBg.on('pointerover', () => {
      this.militarySealBg?.setStrokeStyle(1.6, 0xc89b3c, 0.95)
    })
    this.militarySealBg.on('pointerout', () => {
      this.militarySealBg?.setStrokeStyle(1.2, InkColor.ink, 0.75)
    })
    this.militarySealBg.on('pointerdown', () => {
      this.toggleWeatherPopover()
    })

    this.militaryWeatherIconGfx = this.add.graphics()
    this.militaryBadgeContainer.add([this.militarySealBg, this.militaryWeatherIconGfx])
    bar.add(this.militaryBadgeContainer)
    drawWeatherVectorIcon(this.militaryWeatherIconGfx, 'clear', false, false)
  }

  /**
   * 展开/收起「司天观星浮笺」天时详情卡
   */
  private toggleWeatherPopover(): void {
    this.closeGrainPopover()
    if (this.waveBeaconPopover) {
      this.waveBeaconPopover.close()
      this.waveBeaconPopover = null
    }
    if (this.weatherPopover) {
      this.weatherPopover.close()
      this.weatherPopover = null
      return
    }
    const wave = this.battleSystem.getState().currentWave || 1
    this.weatherPopover = new WeatherDetailPopover(
      this,
      this.battleSystem.getWeatherSystem(),
      wave,
      this.weatherBadgeAnchorX,
      () => {
        this.weatherPopover = null
      }
    )
  }

  /**
   * 展开/收起「烽火战阵浮笺」（查看无尽烽火Ⅰ/Ⅱ/Ⅲ机制倍率与战役三段节拍）
   */
  private toggleWaveBeaconPopover(): void {
    this.closeGrainPopover()
    if (this.weatherPopover) {
      this.weatherPopover.close()
      this.weatherPopover = null
    }
    if (this.waveBeaconPopover) {
      this.waveBeaconPopover.close()
      this.waveBeaconPopover = null
      return
    }
    const state = this.battleSystem.getState()
    const wave = Math.max(1, state.currentWave || this.startWave || 1)
    this.waveBeaconPopover = new WaveBeaconPopover(
      this,
      wave,
      this.battleSystem.isEndlessMode(),
      this.currentLevelConfig?.name || '战役征伐',
      this.battleSystem.getWeatherSystem(),
      this.waveBadgeAnchorX,
      () => {
        this.waveBeaconPopover = null
      }
    )
  }

  /**
   * 展开/收起左上「军粮辎重」宣纸浮笺（替换旧版黑框 Toast，与天时/烽火浮笺视觉统一）
   */
  private toggleGrainPopover(): void {
    if (this.weatherPopover) {
      this.weatherPopover.close()
      this.weatherPopover = null
    }
    if (this.waveBeaconPopover) {
      this.waveBeaconPopover.close()
      this.waveBeaconPopover = null
    }
    if (this.grainPopover) {
      this.closeGrainPopover()
      return
    }

    const viewW = this.cameras.main.width
    const viewH = this.cameras.main.height
    const cardW = 264
    const cardX = 12
    const cardY = 46
    const padX = 14
    const innerW = cardW - padX * 2

    const mask = this.add.rectangle(0, 0, viewW, viewH, 0x000000, 0.001)
    mask.setOrigin(0, 0)
    mask.setDepth(44)
    mask.setInteractive()
    mask.on('pointerdown', () => this.closeGrainPopover())
    this.grainPopoverMask = mask

    this.grainPopoverEsc = () => this.closeGrainPopover()
    this.input.keyboard?.on('keydown-ESC', this.grainPopoverEsc)

    const card = this.add.container(cardX, cardY)
    card.setDepth(45)

    const bgGfx = this.add.graphics()
    card.add(bgGfx)

    const state = this.battleSystem.getState()
    const augMgr = this.battleSystem.getAugmentManager()
    const costPct = Math.round((augMgr.getCostGainMultiplier() - 1) * 100)
    const hasWoodenOx = augMgr.hasSpecialAugment('aug_wooden_ox')

    let cursorY = 12
    const titleTxt = inkText(this, padX, cursorY + 7, '军粮辎重', {
      size: 15,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const curValTxt = inkText(this, cardW - padX, cursorY + 7, `现存 ${state.currentCost}`, {
      size: 13,
      color: '#4f6e3f',
      bold: true,
      originX: 1,
      originY: 0.5
    })
    card.add([titleTxt, curValTxt])
    cursorY += 20

    const sep = this.add.graphics()
    sep.lineStyle(1, InkColor.ink, 0.14)
    sep.lineBetween(padX, cursorY, cardW - padX, cursorY)
    card.add(sep)
    cursorY += 8

    const addRow = (tag: string, tagCol: number, body: string): void => {
      const tagG = this.add.graphics()
      tagG.fillStyle(tagCol, 0.92)
      tagG.fillRoundedRect(padX, cursorY + 1, 36, 18, 3)
      const tagT = inkText(this, padX + 18, cursorY + 10, tag, {
        size: 12,
        color: '#fdfbf7',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const bodyT = inkText(this, padX + 44, cursorY + 1, body, {
        size: 12,
        color: InkText.ink,
        bold: true,
        originX: 0,
        originY: 0,
        wrapWidth: innerW - 44,
        lineSpacing: 3
      })
      card.add([tagG, tagT, bodyT])
      cursorY += Math.max(20, Math.ceil(bodyT.height) + 2) + 6
    }

    addRow('征召', 0x5f7a4a, '拖拽武将/兵卒出阵；拖回底栏全额返还')
    addRow('补给', 0xa0782f, '击杀敌军、清波赏赐及提前「击鼓」+8')

    if (costPct > 0 || hasWoodenOx) {
      const bonusParts: string[] = []
      if (costPct > 0) bonusParts.push(`军费获取 +${costPct}%`)
      if (hasWoodenOx) bonusParts.push('木牛流马每波 +10')
      const bonusTxt = inkText(this, padX + 8, cursorY + 5, `锦囊增益：${bonusParts.join(' · ')}`, {
        size: 12,
        color: '#4f6e3f',
        bold: true,
        originX: 0,
        originY: 0,
        wrapWidth: innerW - 16
      })
      const bh = Math.ceil(bonusTxt.height) + 10
      const bbg = this.add.graphics()
      bbg.fillStyle(0xe8eddf, 0.85)
      bbg.fillRoundedRect(padX, cursorY, innerW, bh, 3)
      bbg.fillStyle(0x5f7a4a, 0.88)
      bbg.fillRoundedRect(padX, cursorY, 2.5, bh, 1)
      card.add([bbg, bonusTxt])
      cursorY += bh + 6
    }

    const cardH = Math.round(cursorY + 6)
    const caretX = 20 // 精准对准顶部军粮袋图标中心 (x = 32 -> 32 - 12 = 20)

    const cardHit = this.add.rectangle(cardW / 2, cardH / 2, cardW, cardH, 0x000000, 0)
    cardHit.setInteractive()
    card.addAt(cardHit, 0)

    bgGfx.fillStyle(0x18130e, 0.16)
    bgGfx.fillRoundedRect(2, 4, cardW, cardH, 6)
    bgGfx.fillStyle(InkColor.paper, 0.98)
    bgGfx.fillRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1.3, InkColor.ink, 0.66)
    bgGfx.strokeRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1, 0x5f7a4a, 0.28)
    bgGfx.strokeRoundedRect(3.5, 3.5, cardW - 7, cardH - 7, 4)

    bgGfx.fillStyle(InkColor.paper, 0.99)
    bgGfx.fillTriangle(caretX - 6, 1.8, caretX, -5.5, caretX + 6, 1.8)
    bgGfx.lineStyle(1.3, InkColor.ink, 0.66)
    bgGfx.lineBetween(caretX - 6, 0, caretX, -5.5)
    bgGfx.lineBetween(caretX, -5.5, caretX + 6, 0)

    card.setAlpha(0)
    card.setY(cardY - 5)
    this.tweens.add({ targets: card, alpha: 1, y: cardY, duration: 130, ease: 'Cubic.easeOut' })
    SoundFX.whoosh(0.15)
    this.grainPopover = card
  }

  private closeGrainPopover(): void {
    if (this.grainPopoverEsc) {
      this.input?.keyboard?.off('keydown-ESC', this.grainPopoverEsc)
      this.grainPopoverEsc = undefined
    }
    if (this.grainPopoverMask) {
      this.grainPopoverMask.destroy()
      this.grainPopoverMask = null
    }
    if (this.grainPopover) {
      this.grainPopover.destroy()
      this.grainPopover = null
    }
  }

  /**
   * 打开军机密报战况详情弹窗
   */
  private openMilitaryDetailModal(): void {
    if (this.militaryDetailModal) {
      this.militaryDetailModal.destroy()
      this.militaryDetailModal = null
    }
    const mgr = this.battleSystem.getMilitarySituationManager()
    this.militaryDetailModal = new MilitarySituationDetailModal(
      this,
      mgr.getActiveSituation(),
      mgr.getActiveTactic(),
      () => {
        this.militaryDetailModal = null
      }
    )
  }

  /**
   * 打开已激活锦囊叠加状态总览弹窗
   */
  private openAugmentStatusModal(onCloseExtra?: () => void): void {
    if (this.augmentStatusModal) {
      this.augmentStatusModal.destroy()
      this.augmentStatusModal = null
    }
    this.augmentStatusModal = new AugmentStatusModal(
      this,
      this.battleSystem.getAugmentManager(),
      () => {
        this.augmentStatusModal = null
        onCloseExtra?.()
      }
    )
  }

  /**
   * 打开【乾坤经纬】底层机制速查手册
   * 自动暂停战斗，闭卷时自适应恢复，亦支持切入全卷图鉴
   */
  private openMechanicsModal(): void {
    if (this.mechanicsModal) {
      this.mechanicsModal.destroy()
      this.mechanicsModal = null
      return
    }
    const wasPaused = this.battleSystem.isBattlePaused()
    if (!wasPaused) {
      this.battleSystem.pause()
      this.refreshPauseIcon(true)
    }
    this.mechanicsModal = new MechanicsModal(
      this,
      'wuxing',
      () => {
        this.mechanicsModal = null
        if (!wasPaused && this.battleSystem.isBattlePaused()) {
          this.battleSystem.resume()
          this.refreshPauseIcon(false)
        }
      },
      () => {
        this.scene.start('MechanicsScene', { returnScene: 'BattleScene' })
      }
    )
  }

  /**
   * 刷新观星台天时图标徽章显示
   */
  private updateMilitaryBadge(): void {
    if (!this.militaryBadgeContainer || !this.militarySealBg || !this.militaryWeatherIconGfx) return
    const ws = this.battleSystem.getWeatherSystem()
    const weather = ws.getCurrentWeather()
    const secWeather = ws.getCurrentSecondaryWeather()
    const weatherKey = secWeather ? `${weather.id}+${secWeather.id}` : weather.id

    if (weatherKey === this.lastMilitaryTacticId) return
    this.lastMilitaryTacticId = weatherKey

    const hasColoredBg = Boolean(weather.element)
    if (weather.element) {
      const wxColor = INK_WUXING[weather.element]?.border ?? InkColor.cinnabar
      this.militarySealBg.setFillStyle(wxColor, 0.92)
    } else {
      this.militarySealBg.setFillStyle(InkColor.paperDeep, 0.95)
    }
    this.militaryWeatherIconGfx.clear()
    drawWeatherVectorIcon(this.militaryWeatherIconGfx, weather.id, hasColoredBg, Boolean(secWeather))
    if (this.weatherPopover) {
      this.weatherPopover.close()
      this.weatherPopover = null
    }
  }

  /**
   * 场景更新（每帧调用）
   */
  update(_time: number, delta: number): void {
    if (!this.battleSystem) return

    this.battleSystem.update(delta)
    this.renderGeneratingLeylines()
    this.baguaArray?.update(delta)
    this.updateUI()
  }

  /**
   * 更新UI
   */
  private updateUI(): void {
    const state = this.battleSystem.getState()

    this.costText.setText(`${state.currentCost}`)
    const startHp = this.currentLevelConfig?.playerStartHealth || 20
    this.refreshBaseHealthBar(state.playerHealth, Math.max(startHp, state.playerHealth))

    // 部署阶段显示为布阵，战斗中显示波次（中匾居中对称 + 烽火重数色韵分层）
    let waveLabel = ''
    let waveColor: string = InkText.strong
    let beaconDotColor: number | null = null

    if (this.isDeploymentPhase) {
      waveLabel = '布阵待发'
      this.earlyWaveBtn.setVisible(false)
    } else {
      if (this.battleSystem.isEndlessMode()) {
        const beacon = EndlessModeManager.getBeaconTierInfo(state.currentWave)
        const roman = beacon.tier === 1 ? 'Ⅰ' : beacon.tier === 2 ? 'Ⅱ' : beacon.tier >= 3 ? 'Ⅲ' : ''
        const prefix = roman ? `烽火${roman}` : '无尽'
        waveLabel = `${prefix}·${state.currentWave}波`
        if (beacon.tier === 1) {
          waveColor = '#8c4e15'
          beaconDotColor = 0xb56b26
        } else if (beacon.tier === 2) {
          waveColor = '#264673'
          beaconDotColor = 0x3b5984
        } else if (beacon.tier >= 3) {
          waveColor = InkText.cinnabar
          beaconDotColor = InkColor.cinnabar
        }
      } else {
        waveLabel = `第 ${state.currentWave} / ${state.totalWaves} 波`
      }

      // 动态更新击鼓迎敌按钮状态
      const canEarly = this.battleSystem.canCallNextWaveEarly()
      this.earlyWaveBtn.setVisible(canEarly)
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      if (earlyWaveTxt && earlyWaveTxt.text !== '击鼓') {
        earlyWaveTxt.setText('击鼓')
      }
    }

    const waveSig = `${waveLabel}|${waveColor}|${beaconDotColor ?? 'none'}`
    if (waveSig !== this.lastWaveDisplaySig) {
      this.lastWaveDisplaySig = waveSig
      this.currentWaveTextColor = waveColor
      this.waveText.setText(waveLabel)
      this.waveText.setColor(waveColor)
      this.waveText.setX(beaconDotColor !== null ? this.waveBadgeAnchorX + 4 : this.waveBadgeAnchorX)

      if (this.waveBeaconDotGfx) {
        this.waveBeaconDotGfx.clear()
        if (beaconDotColor !== null) {
          const dx = Math.round(this.waveText.x - this.waveText.width / 2 - 8)
          const dy = 21
          this.waveBeaconDotGfx.fillStyle(beaconDotColor, 0.95)
          this.waveBeaconDotGfx.beginPath()
          this.waveBeaconDotGfx.moveTo(dx, dy - 3.6)
          this.waveBeaconDotGfx.lineTo(dx + 3.6, dy)
          this.waveBeaconDotGfx.lineTo(dx, dy + 3.6)
          this.waveBeaconDotGfx.lineTo(dx - 3.6, dy)
          this.waveBeaconDotGfx.closePath()
          this.waveBeaconDotGfx.fillPath()
        }
      }
    }

    // 刷新军令令牌蓄气环与左侧《杀戮尖塔》式迷你策系印章栏
    this.energyGaugeBar?.updateProgress()
    this.stratagemRelicBar?.refresh(true)
    this.damageStatsPanel?.update(this.battleSystem.getHeroBattleManager().getHeroBattleStats())
    this.updateDockState()
    this.updateMilitaryBadge()
  }
}
