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

/** 底部栏武将槽位（上阵后置灰） */
interface DockHeroItem {
  image: Phaser.GameObjects.Image
  nameText: Phaser.GameObjects.Text
  costText: Phaser.GameObjects.Text
}

/** 底部栏兵种槽位（冷却时变暗） */
interface DockTroopItem {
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
  private waveText!: Phaser.GameObjects.Text
  private speedBtnText!: Phaser.GameObjects.Text
  private pauseBtnText!: Phaser.GameObjects.Text
  private earlyWaveBtn!: Phaser.GameObjects.Container
  private energyGaugeBar!: EnergyGaugeBar
  private augmentStatusBtnText!: Phaser.GameObjects.Text
  private augmentModal: AugmentSelectModal | null = null
  private augmentStatusModal: AugmentStatusModal | null = null
  private mechanicsModal: MechanicsModal | null = null
  private militaryModal: MilitarySituationModal | null = null
  private militaryDetailModal: MilitarySituationDetailModal | null = null
  private militaryBadgeContainer?: Phaser.GameObjects.Container
  private militarySealBg?: Phaser.GameObjects.Rectangle
  private militarySealText?: Phaser.GameObjects.Text
  private lastMilitaryTacticId: string | null = null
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
  private pauseOverlay: Phaser.GameObjects.Container | null = null
  private wave15ChoiceModal: Phaser.GameObjects.Container | null = null
  private deployDock!: Phaser.GameObjects.Container
  private dockHeight = 96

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

    // 0.5 宣纸底（WebGL GLSL 动态山水 + 披麻皴法古松，battle 预设克制不抢战局前景）
    this.shanshuiBg = drawPaperBackground(this, { preset: 'battle' })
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
        inkToast(this, '【五行八卦齐鸣 · 周天流转】', 105)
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

    // 空格键 / 回车键：战前部署阶段直接完成布阵开始出兵
    this.input.keyboard.on('keydown-SPACE', () => {
      if (this.isDeploymentPhase) {
        this.completeDeployment()
      }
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
   * 属性卡：单位头顶的宣纸小片（按住时显示五维属性与相生阵脉状态）
   */
  private showUnitInfo(unit: RangeUnit): void {
    this.hideUnitInfo()

    let title: string
    let line: string
    if (unit instanceof HeroEntity) {
      const hero = unit.getHeroData()
      const stats = unit.getEffectiveStats()
      const wuxing = INK_WUXING[hero.wuXing]
      const partner = this.battleSystem.getHeroBattleManager().getHeroLeylinePartner(unit.getDeployedData().instanceId)
      const leylineTag = partner ? ` · 【脉:${partner.getHeroData().name}】` : ''
      title = `${hero.name} (${hero.star ?? 1}★ Lv.${hero.level}) · ${wuxing.label}${leylineTag}`
      const critR = Math.round((stats.critRate ?? 0.1) * 100)
      const critD = Math.round((stats.critDamage ?? 0.5) * 100)
      line = `攻 ${stats.attack} · 速 ${stats.attackSpeed.toFixed(1)}/s · 程 ${stats.attackRange} · 暴 ${critR}%/+${critD}%`
    } else {
      const troop = unit.getTroopData()
      title = `${troop.name} · ${troop.displayChar}`
      line = `攻 ${troop.baseAttack} · 速 ${troop.attackSpeed.toFixed(1)}/秒 · 程 ${troop.attackRange}`
    }

    const width = this.cameras.main.width
    const offsetY = unit instanceof HeroEntity ? 92 : 50
    const cx = Phaser.Math.Clamp(unit.x, 140, width - 140)
    const c = this.add.container(cx, unit.y - offsetY)
    c.setDepth(45)

    const titleText = inkText(this, 0, -9, title, {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5
    })
    const lineText = inkText(this, 0, 9, line, {
      size: 12,
      color: InkText.ink,
      originX: 0.5
    })
    const w = Math.max(titleText.width, lineText.width) + 20
    const h = 40

    const bg = this.add.graphics()
    bg.fillStyle(InkColor.paperPanel, 0.94)
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, InkRadius.sm)
    bg.lineStyle(1, InkColor.ink, 0.55)
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, InkRadius.sm)
    c.add([bg, titleText, lineText])

    this.unitInfoContainer = c
  }

  private hideUnitInfo(): void {
    this.unitInfoContainer?.destroy()
    this.unitInfoContainer = null
  }

  /**
   * 底部栏状态：已上阵武将置灰
   */
  private updateDockState(): void {
    if (this.dockHintText) {
      this.dockHintText.setText('按住观势 · 拖回撤阵')
      this.dockHintText.setColor(InkText.faint)
    }

    for (const [heroId, item] of this.dockHeroItems) {
      const deployed = this.battleSystem.isHeroDeployed(heroId)
      const textAlpha = deployed ? 0.4 : 1
      item.image.setAlpha(deployed ? 0.3 : 1)
      item.image.setTint(deployed ? 0x8a8a8a : 0xffffff)
      item.nameText.setAlpha(textAlpha)
      item.costText.setAlpha(textAlpha)
    }

    for (const item of this.dockTroopItems.values()) {
      item.icon.setAlpha(1)
      item.nameText.setAlpha(1)
      item.costText.setAlpha(1)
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
   * 创建中军令台（【宋画边角题跋与古石篆印】：彻底解构整条横贯长杠，左侧粮帅阵题跋、右侧军机印玺，中央百里江山完全留白）
   */
  private createTopCommandBar(width: number): void {
    const bar = this.add.container(0, 0)
    bar.setDepth(25)
    const py = 22
    const plaqueH = 36

    // 1. 左侧宋代边角题跋底衬（粮草 · 帅营 · 阵法波次）
    const leftW = 310
    const leftBg = this.add.graphics()
    leftBg.fillStyle(InkColor.paperPanel, 0.92)
    leftBg.fillRoundedRect(12, 4, leftW, plaqueH, 4)
    leftBg.lineStyle(1.2, InkColor.ink, 0.45)
    leftBg.strokeRoundedRect(12, 4, leftW, plaqueH, 4)
    leftBg.lineStyle(0.8, InkColor.cinnabar, 0.25)
    leftBg.strokeRoundedRect(14.5, 6.5, leftW - 5, plaqueH - 5, 3)
    bar.add(leftBg)

    // 左区：粮草 · 帅营 · 波次
    this.createBadgeInBar(bar, 34, py, '粮', 0xdadfc9, 0x5f7a4a)
    this.costText = inkText(this, 54, py, '20', {
      size: 15,
      color: InkText.strong,
      bold: true,
      originY: 0.5
    })
    bar.add(this.costText)

    this.createBadgeInBar(bar, 134, py, '帅', 0xe6d2ca, InkColor.cinnabar)
    this.healthText = inkText(this, 154, py, '20', {
      size: 15,
      color: InkText.strong,
      bold: true,
      originY: 0.5
    })
    bar.add(this.healthText)

    this.createBadgeInBar(bar, 230, py, '阵', InkColor.paperDeep, InkColor.ink)
    this.waveText = inkText(this, 250, py, '1 / 15', {
      size: 14,
      color: InkText.strong,
      bold: true,
      originY: 0.5
    })
    bar.add(this.waveText)

    // 2. 右侧军机令台印玺区（精确计算各控件宽度与净空，彻底杜绝「天时」与「军令」重叠）
    const rightW = 556
    const rx = width - rightW - 12
    const rightBg = this.add.graphics()
    rightBg.fillStyle(InkColor.paperPanel, 0.92)
    rightBg.fillRoundedRect(rx, 4, rightW, plaqueH, 4)
    rightBg.lineStyle(1.2, InkColor.ink, 0.45)
    rightBg.strokeRoundedRect(rx, 4, rightW, plaqueH, 4)
    rightBg.lineStyle(0.8, 0xa0782f, 0.25)
    rightBg.strokeRoundedRect(rx + 2.5, 6.5, rightW - 5, plaqueH - 5, 3)
    bar.add(rightBg)

    // 司天监天时玉璧印 (rx + 62，最大半宽 56 -> [rx+6, rx+118])
    this.createMilitaryBadge(bar, rx + 62, py)

    // 军令蓄气条 (rx + 208，「军令」左缘 rx+132、进度条右缘 rx+252，与左侧留足 14px 净空)
    this.energyGaugeBar = new EnergyGaugeBar(
      this,
      rx + 208,
      py,
      this.battleSystem.getAugmentManager(),
      () => this.openAugmentModal()
    )
    bar.add(this.energyGaugeBar)

    const augmentBtn = createInkButton(this, rx + 290, py, 52, 26, '策 0', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 12,
      stroke: InkColor.ink,
      onClick: () => this.openAugmentStatusModal()
    })
    bar.add(augmentBtn)
    const augmentTxt = augmentBtn.getAt(1) as Phaser.GameObjects.Text
    if (augmentTxt) this.augmentStatusBtnText = augmentTxt

    this.earlyWaveBtn = createInkButton(this, rx + 356, py, 58, 26, '出师', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb53a32,
      textColor: InkText.paper,
      fontSize: 12,
      onClick: () => this.handleEarlyWave()
    })
    this.earlyWaveBtn.setDepth(26)

    const speedBtn = createInkButton(this, rx + 416, py, 40, 26, '1X', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 12,
      stroke: InkColor.ink,
      onClick: () => this.toggleSpeed()
    })
    speedBtn.setDepth(26)
    const speedTxt = speedBtn.getAt(1) as Phaser.GameObjects.Text
    if (speedTxt) this.speedBtnText = speedTxt

    const pauseBtn = createInkButton(this, rx + 464, py, 36, 26, '止', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 12,
      stroke: InkColor.ink,
      onClick: () => this.togglePause()
    })
    pauseBtn.setDepth(26)
    const pauseTxt = pauseBtn.getAt(1) as Phaser.GameObjects.Text
    if (pauseTxt) this.pauseBtnText = pauseTxt

    const mechanicsBtn = createInkButton(this, rx + 516, py, 46, 26, '天机', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.cinnabar,
      fontSize: 12,
      stroke: InkColor.cinnabar,
      onClick: () => this.openMechanicsModal()
    })
    mechanicsBtn.setDepth(26)
  }

  /**
   * 中军令台徽章图标小方块
   */
  private createBadgeInBar(
    container: Phaser.GameObjects.Container,
    x: number,
    y: number,
    text: string,
    bgColor: number,
    borderColor: number
  ): void {
    const size = 26
    const g = this.add.graphics()
    g.fillStyle(bgColor, 1)
    g.fillRoundedRect(x - size / 2, y - size / 2, size, size, 4)
    g.lineStyle(1.5, borderColor, 0.9)
    g.strokeRoundedRect(x - size / 2, y - size / 2, size, size, 4)
    container.add(g)

    const label = inkText(this, x, y, text, {
      size: 13,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add(label)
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
    if (this.pauseBtnText) {
      this.pauseBtnText.setText(paused ? '行' : '止')
    }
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

    // 部署星位网格显现
    this.deploymentZoneRenderer.setGridVisible(true)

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

    // 顶部令台按钮呈现【出师】
    if (this.earlyWaveBtn) {
      this.earlyWaveBtn.setVisible(true)
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      if (earlyWaveTxt) earlyWaveTxt.setText('出师')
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
    this.damageStatsPanel = new BattleDamageStatsPanel(this, width - 16, 54)
  }

  /**
   * 底部居中悬浮水墨画卷 Dock（不再1280px通栏遮挡两侧底部地形，去除右侧说教长框）
   */
  private createDeployDock(width: number, height: number): void {
    this.dockHeight = 82
    const dockW = 860
    const dockX = width / 2
    const dockY = height - this.dockHeight / 2 - 4

    this.deployDock = this.add.container(0, 0)
    this.deployDock.setDepth(35)

    // 1. 悬浮手卷装裱底衬（两端带紫檀卷轴杆与玉轴头）
    const scrollG = this.add.graphics()
    // 柔和卷影
    scrollG.fillStyle(InkColor.inkStrong, 0.14)
    scrollG.fillRoundedRect(dockX - dockW / 2 + 4, dockY - this.dockHeight / 2 + 5, dockW, this.dockHeight, 6)
    // 宣纸画心
    scrollG.fillStyle(InkColor.paperPanel, 0.94)
    scrollG.fillRoundedRect(dockX - dockW / 2, dockY - this.dockHeight / 2, dockW, this.dockHeight, 5)
    scrollG.lineStyle(1.5, InkColor.ink, 0.78)
    scrollG.strokeRoundedRect(dockX - dockW / 2, dockY - this.dockHeight / 2, dockW, this.dockHeight, 5)
    scrollG.lineStyle(0.8, InkColor.inkFaint, 0.35)
    scrollG.strokeRoundedRect(dockX - dockW / 2 + 4, dockY - this.dockHeight / 2 + 4, dockW - 8, this.dockHeight - 8, 3)

    // 左右卷轴乌木轴杆与鎏金轴头
    const leftRollerX = dockX - dockW / 2 - 5
    const rightRollerX = dockX + dockW / 2 - 3
    scrollG.fillStyle(0x2f241f, 0.96)
    scrollG.fillRoundedRect(leftRollerX, dockY - this.dockHeight / 2 - 3, 8, this.dockHeight + 6, 3)
    scrollG.fillRoundedRect(rightRollerX, dockY - this.dockHeight / 2 - 3, 8, this.dockHeight + 6, 3)
    scrollG.fillStyle(0xa0782f, 0.95)
    scrollG.fillRect(leftRollerX + 1, dockY - this.dockHeight / 2 - 6, 6, 4)
    scrollG.fillRect(leftRollerX + 1, dockY + this.dockHeight / 2 + 2, 6, 4)
    scrollG.fillRect(rightRollerX + 1, dockY - this.dockHeight / 2 - 6, 6, 4)
    scrollG.fillRect(rightRollerX + 1, dockY + this.dockHeight / 2 + 2, 6, 4)
    this.deployDock.add(scrollG)

    // 拦截画卷区域点击穿透
    const hitBg = this.add.rectangle(dockX, dockY, dockW, this.dockHeight, 0xffffff, 0.001)
    hitBg.setInteractive()
    this.deployDock.add(hitBg)

    // 2. 左侧退阵按钮 (x: 256)
    const backBtn = createInkButton(this, dockX - dockW / 2 + 48, dockY, 64, 34, '退阵', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.ink,
      fontSize: 14,
      stroke: InkColor.ink,
      onClick: () => {
        this.scene.start('TitleScene')
      }
    })
    this.deployDock.add(backBtn)

    // 3. 五虎上将槽位
    const saveManager = SaveManager.getInstance()
    const heroes = Array.from(saveManager.loadHeroes().values())

    let x = dockX - dockW / 2 + 122
    for (const hero of heroes) {
      this.addDockHero(hero, x, dockY)
      x += 70
    }

    // 竖向中锋墨线分隔
    const divider = this.add.rectangle(x - 18, dockY, 1, 52, InkColor.ink, 0.25)
    this.deployDock.add(divider)
    x += 12

    // 4. 四系兵种槽位
    for (const troop of troops) {
      this.addDockTroop(troop, x, dockY)
      x += 64
    }

    // 5. 右侧卷尾：布阵期为朱砂虎符「击鼓出师」，交火期为4字淡墨题识（无多余底框）
    const actionX = dockX + dockW / 2 - 68
    this.dockHintText = inkText(this, actionX, dockY, '按住观势\n拖回撤阵', {
      size: 12,
      color: InkText.faint,
      originX: 0.5,
      originY: 0.5
    })
    this.dockHintText.setAlign('center')
    this.deployDock.add(this.dockHintText)

    this.deployStartBtn = createInkButton(
      this,
      actionX,
      dockY,
      106,
      40,
      '◆ 击鼓出师 ◆',
      {
        fill: InkColor.cinnabar,
        hoverFill: 0xb53a32,
        textColor: InkText.paper,
        fontSize: 13,
        stroke: 0xd4af37,
        onClick: () => this.completeDeployment()
      }
    )
    this.deployDock.add(this.deployStartBtn)
  }

  private addDockHero(hero: Hero, x: number, y: number): void {
    const imageKey = this.getHeroImageKey(hero.id)
    if (this.textures.exists(imageKey)) {
      const heroImage = this.add.image(x, y - 14, imageKey)
      heroImage.setDisplaySize(40, 40)
      heroImage.setInteractive({ useHandCursor: true })
      heroImage.on('pointerover', () => heroImage.setScale(heroImage.scaleX * 1.08))
      heroImage.on('pointerout', () => heroImage.setDisplaySize(40, 40))
      heroImage.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.beginDrag({ kind: 'hero', hero }, pointer)
      })
      this.deployDock.add(heroImage)

      const nameText = inkText(this, x, y + 16, hero.name, {
        size: 12,
        color: InkText.ink,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const effectiveCost = this.battleSystem.getEffectiveHeroDeploymentCost(hero)
      const costText = inkText(this, x, y + 31, `粮 ${effectiveCost}`, {
        size: 12,
        color: InkText.gold,
        originX: 0.5,
        originY: 0.5
      })
      this.deployDock.add(nameText)
      this.deployDock.add(costText)

      this.dockHeroItems.set(hero.id, { image: heroImage, nameText, costText })
    }
  }

  private addDockTroop(troop: TroopConfig, x: number, y: number): void {
    const textureKey = this.getTroopTextureKey(troop.type)
    const troopIcon = this.add.image(x, y - 14, textureKey)
    troopIcon.setDisplaySize(36, 36)
    troopIcon.setInteractive({ useHandCursor: true })
    troopIcon.on('pointerover', () => troopIcon.setScale(troopIcon.scaleX * 1.12))
    troopIcon.on('pointerout', () => troopIcon.setDisplaySize(36, 36))
    troopIcon.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.beginDrag({ kind: 'troop', troop }, pointer)
    })

    const nameText = inkText(this, x, y + 16, troop.name, {
      size: 12,
      color: InkText.ink,
      originX: 0.5,
      originY: 0.5
    })
    const costText = inkText(this, x, y + 31, `粮 ${troop.deploymentCost}`, {
      size: 12,
      color: InkText.gold,
      originX: 0.5,
      originY: 0.5
    })
    this.deployDock.add(troopIcon)
    this.deployDock.add(nameText)
    this.deployDock.add(costText)

    this.dockTroopItems.set(troop.id, { icon: troopIcon, nameText, costText })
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

    this.battleSystem.onWaveStart((wave) => {
      const ws = this.battleSystem.getWeatherSystem()
      const weather = ws.getCurrentWeather()
      const secWeather = ws.getCurrentSecondaryWeather()
      if (wave === 16 || wave === 26 || wave === 36) {
        const beacon = EndlessModeManager.getBeaconTierInfo(wave)
        this.showTemporaryMessage(
          `【${beacon.title}】${beacon.mechanicSummary} · 灵石保底 +${Math.round(beacon.gemMinRollPercentile * 100)}%`
        )
      } else if (secWeather) {
        this.showTemporaryMessage(`第 ${wave} 波 · 双象【${weather.name} · ${secWeather.name}】`)
      } else {
        this.showTemporaryMessage(`第 ${wave} 波 · 天时【${weather.name}】`)
      }
    })

    // 无弹窗动态天时轮转监听
    this.battleSystem.onWeatherChanged((weather) => {
      const mood = weather.ambientWeatherKey || 'clear'
      this.updateMilitaryBadge()
      this.weatherFX.setWeather(mood)
      this.shanshuiBg?.setWeatherMood(mood)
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

      drawResonanceLeyline(
        this.leylineGraphics,
        { x: h1.x, y: h1.y, wuXing: conn.sourceWuXing },
        { x: h2.x, y: h2.y, wuXing: conn.targetWuXing }
      )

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
   * 创建顶部令台中央【观星台·天时】令印徽章（八卦天象玉璧，点击可查看当前与下段天时预告）
   */
  private createMilitaryBadge(bar: Phaser.GameObjects.Container, posX: number = 726, posY: number = 22): void {
    this.militaryBadgeContainer = this.add.container(posX, posY)
    this.militaryBadgeContainer.setVisible(true)

    this.militarySealBg = this.add.rectangle(0, 0, 92, 26, InkColor.paperDeep, 0.95)
    this.militarySealBg.setStrokeStyle(1.2, InkColor.ink)
    this.militarySealBg.setInteractive({ useHandCursor: true })
    this.militarySealBg.on('pointerdown', () => {
      const ws = this.battleSystem.getWeatherSystem()
      const cur = ws.getCurrentWeather()
      const sec = ws.getCurrentSecondaryWeather()
      const next = ws.getNextSegmentWeather(this.battleSystem.getState().currentWave || 1)
      const secNote = sec ? ` · ${sec.name}` : ''
      inkToast(
        this,
        `天时：${cur.name}${secNote}（${cur.description}）｜下段：${next.name}`,
        96
      )
    })

    this.militarySealText = inkText(this, 0, 0, '天时·晴空', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    this.militaryBadgeContainer.add([this.militarySealBg, this.militarySealText])
    bar.add(this.militaryBadgeContainer)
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
  private openAugmentStatusModal(): void {
    if (this.augmentStatusModal) {
      this.augmentStatusModal.destroy()
      this.augmentStatusModal = null
    }
    this.augmentStatusModal = new AugmentStatusModal(
      this,
      this.battleSystem.getAugmentManager(),
      () => {
        this.augmentStatusModal = null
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
      if (this.pauseBtnText) this.pauseBtnText.setText('行')
    }
    this.mechanicsModal = new MechanicsModal(
      this,
      'wuxing',
      () => {
        this.mechanicsModal = null
        if (!wasPaused && this.battleSystem.isBattlePaused()) {
          this.battleSystem.resume()
          if (this.pauseBtnText) this.pauseBtnText.setText('止')
        }
      },
      () => {
        this.scene.start('MechanicsScene', { returnScene: 'BattleScene' })
      }
    )
  }

  /**
   * 刷新观星台天时徽章显示
   */
  private updateMilitaryBadge(): void {
    if (!this.militaryBadgeContainer || !this.militarySealBg || !this.militarySealText) return
    const ws = this.battleSystem.getWeatherSystem()
    const weather = ws.getCurrentWeather()
    const secWeather = ws.getCurrentSecondaryWeather()
    const weatherKey = secWeather ? `${weather.id}+${secWeather.id}` : weather.id

    if (weatherKey === this.lastMilitaryTacticId) return
    this.lastMilitaryTacticId = weatherKey

    const shortName = weather.name.slice(0, 2)
    const label = secWeather
      ? `双象·${shortName}/${secWeather.name.slice(0, 2)}`
      : `天时·${shortName}`

    if (weather.element) {
      const wxColor = INK_WUXING[weather.element]?.border ?? InkColor.cinnabar
      this.militarySealBg.setFillStyle(wxColor, 0.9)
      this.militarySealBg.setSize(secWeather ? 112 : 96, 26)
      this.militarySealText.setColor('#ffffff')
      this.militarySealText.setText(label)
    } else {
      this.militarySealBg.setFillStyle(InkColor.paperDeep, 0.95)
      this.militarySealBg.setSize(96, 26)
      this.militarySealText.setColor(InkText.strong)
      this.militarySealText.setText(label)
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
    this.healthText.setText(`${state.playerHealth}`)

    // 部署阶段显示为布阵，正式战斗后显示当前波次
    if (this.isDeploymentPhase) {
      this.waveText.setText('布阵')
      this.earlyWaveBtn.setVisible(true)
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      if (earlyWaveTxt && earlyWaveTxt.text !== '出师') {
        earlyWaveTxt.setText('出师')
      }
    } else {
      if (this.battleSystem.isEndlessMode()) {
        const beacon = EndlessModeManager.getBeaconTierInfo(state.currentWave)
        this.waveText.setText(`${beacon.title.slice(0, 2)} · ${state.currentWave}波`)
      } else {
        this.waveText.setText(`${state.currentWave} / ${state.totalWaves}`)
      }

      // 动态更新击鼓迎敌按钮状态
      const canEarly = this.battleSystem.canCallNextWaveEarly()
      this.earlyWaveBtn.setVisible(canEarly)
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      if (earlyWaveTxt && earlyWaveTxt.text !== '击鼓') {
        earlyWaveTxt.setText('击鼓')
      }
    }

    // 动态刷新锦囊徽章已获得数量
    const augmentCount = this.battleSystem.getAugmentManager().getActiveAugments().length
    if (this.augmentStatusBtnText) {
      this.augmentStatusBtnText.setText(`策 ${augmentCount}`)
    }

    this.energyGaugeBar?.updateProgress()
    this.damageStatsPanel?.update(this.battleSystem.getHeroBattleManager().getHeroBattleStats())
    this.updateDockState()
    this.updateMilitaryBadge()
  }
}
