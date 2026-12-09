import Phaser from 'phaser'
import { BattleSystem } from '@/core/battle/BattleSystem'
import { level1Config } from '@/data/levels/chapter1'
import { getLevelConfig, getBattlefieldMapMeta } from '@/data/levels'
import { getEnemyConfig } from '@/data/enemies'
import { TerrainManager } from '@/core/terrain/TerrainManager'
import { PathRenderer } from '@/core/terrain/PathRenderer'
import { DeploymentZoneRenderer } from '@/core/terrain/DeploymentZoneRenderer'
import { Hero, TroopConfig, LevelConfig, WuXing } from '@/types'
import { WuxingBaguaArray, BaguaHeroNode, BaguaFormationLink } from '@/render'
import { GridCell, cellAt, cellCenter } from '@/config/constants'
import { troops } from '@/data/troops'
import { SaveManager } from '@/core/save/SaveManager'
import { getHeroUnlockCondition } from '@/data/heroes'
import { showProgressionGuideIfUnseen } from '@/ui/ProgressionGuideOverlay'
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
  drawCornerBrackets,
  ShanshuiShaderHandle,
  drawDragPreviewLeylines,
  getGeneratingReactionPreviewTitle,
  PreviewLeylinePartner,
  hasActiveInkModal,
  pushInkModal,
  popInkModal,
  resetInkModalCount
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

/** 底部栏武将槽位（V3 卡片：未上阵显示部署粮费；已上阵转为临阵升阶卡） */
interface DockHeroItem {
  hero: Hero
  cardBg: Phaser.GameObjects.Graphics
  cardX: number
  cardY: number
  cardW: number
  cardH: number
  image: Phaser.GameObjects.Image
  nameText: Phaser.GameObjects.Text
  costText: Phaser.GameObjects.Text
  rankBadgeText: Phaser.GameObjects.Text
  lastStateSig: string
}

/** 底部栏亲卫营兵种槽位（V3 卡面：含职能色条、军粮不足/满编状态反馈） */
interface DockTroopItem {
  troop: TroopConfig
  cardBg: Phaser.GameObjects.Graphics
  cardX: number
  cardY: number
  cardW: number
  cardH: number
  icon: Phaser.GameObjects.Image
  nameText: Phaser.GameObjects.Text
  costText: Phaser.GameObjects.Text
  lastStateSig: string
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
  private lastCostSig: number = -1
  private topHpText?: Phaser.GameObjects.Text
  private topHpBarGfx?: Phaser.GameObjects.Graphics
  private lastBaseHealthSig: string = ''
  private waveText!: Phaser.GameObjects.Text
  private waveBeaconDotGfx?: Phaser.GameObjects.Graphics
  private currentWaveTextColor: string = InkText.strong
  private lastWaveDisplaySig: string = ''
  private speedBtnText!: Phaser.GameObjects.Text
  private pauseBtnBg?: Phaser.GameObjects.Rectangle
  private pauseIconGfx?: Phaser.GameObjects.Graphics
  private soundBtnBg?: Phaser.GameObjects.Rectangle
  private soundIconGfx?: Phaser.GameObjects.Graphics
  private bossHudBar: Phaser.GameObjects.Container | null = null
  private bossHudGfx?: Phaser.GameObjects.Graphics
  private bossHudNameText?: Phaser.GameObjects.Text
  private bossHudHpText?: Phaser.GameObjects.Text
  private bossHudWeakText?: Phaser.GameObjects.Text
  private lastBossHudSig: string = ''
  private isBattleEnding: boolean = false
  private pauseModalTracked: boolean = false
  private onWindowBlur?: () => void
  private earlyWaveBtn!: Phaser.GameObjects.Container
  private earlyWaveProgressGfx?: Phaser.GameObjects.Graphics
  private dockPromoPulseGfx?: Phaser.GameObjects.Graphics
  private dockPromoPulsePhase: number = 0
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
  private nextWavePopover: Phaser.GameObjects.Container | null = null
  private nextWavePopoverMask: Phaser.GameObjects.Rectangle | null = null
  private nextWavePopoverEsc?: () => void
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
  private dockHeight = 76
  private isDockCollapsed: boolean = false
  private dockToggleBtn?: Phaser.GameObjects.Container
  private dockToggleBgGfx?: Phaser.GameObjects.Graphics
  private dockToggleText?: Phaser.GameObjects.Text
  private dockTroopCapBg?: Phaser.GameObjects.Graphics
  private dockTroopCapText?: Phaser.GameObjects.Text
  private dockTroopCapBadge?: Phaser.GameObjects.Container
  private lastTroopCapSig: string = ''
  private backConfirmArmed: boolean = false
  private backConfirmTimer?: Phaser.Time.TimerEvent
  private nextWaveIntelContainer: Phaser.GameObjects.Container | null = null
  private nextWaveIntelBg?: Phaser.GameObjects.Graphics
  private nextWaveIntelTitle?: Phaser.GameObjects.Text
  private nextWaveIntelSub?: Phaser.GameObjects.Text
  private lastNextWaveIntelSig: string = ''

  // 拖拽部署
  private dragPayload: DragPayload | null = null
  private dragGhost: Phaser.GameObjects.Container | null = null

  // 已部署单位射程（同一时间只展示一个）
  private rangeUnit: RangeUnit | null = null

  // 已部署单位拖拽重定位（按住看射程 → 拖动移位 → 拖回底栏撤下）
  private unitDrag: UnitDrag | null = null

  // 按住时展示的属性卡
  private unitInfoContainer: Phaser.GameObjects.Container | null = null

  // 底部纯兵员卷轴槽位（五虎上将 + 亲卫四营）
  private dockHeroItems: Map<string, DockHeroItem> = new Map()
  private dockTroopItems: Map<string, DockTroopItem> = new Map()

  // 战前部署环节状态与UI
  private isDeploymentPhase: boolean = true
  private deploymentBannerContainer: Phaser.GameObjects.Container | null = null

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
      const saveMgr = SaveManager.getInstance()
      const savedMapWave = saveMgr.getMapHighestWave(this.levelId)
      this.startWave =
        saveMgr.isEndlessUnlocked() && savedMapWave >= 15 ? Math.max(16, savedMapWave) : 1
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
    this.augmentModal = null
    this.augmentStatusModal = null
    this.militaryModal = null
    this.militaryDetailModal = null
    this.mechanicsModal = null
    this.wave15ChoiceModal = null
    this.pauseOverlay = null
    this.pauseModalTracked = false
    this.weatherPopover = null
    this.waveBeaconPopover = null
    this.grainPopover = null
    this.grainPopoverMask = null
    this.grainPopoverEsc = undefined
    this.nextWavePopover = null
    this.nextWavePopoverMask = null
    this.nextWavePopoverEsc = undefined
    this.lastMilitaryTacticId = null
    this.lastAnnouncedWeatherKey = null
    this.lastWaveDisplaySig = ''
    this.lastBaseHealthSig = ''
    this.lastCostSig = -1
    this.lastBossHudSig = ''
    this.bossHudBar = null
    this.isBattleEnding = false
    this.isDeploymentPhase = true
    this.deploymentBannerContainer = null
    this.dockTroopCapBadge = undefined
    this.dockTroopCapBg = undefined
    this.dockTroopCapText = undefined
    this.dockPromoPulseGfx = undefined
    this.earlyWaveProgressGfx = undefined
    this.dockPromoPulsePhase = 0
    this.lastTroopCapSig = ''
    this.dockHeroItems.clear()
    this.dockTroopItems.clear()
    this.nextWaveIntelContainer = null
    this.lastNextWaveIntelSig = ''
    resetInkModalCount()

    // 0. 解锁零素材音效（首次点击/按键后 WebAudio 才能出声）
    SoundFX.unlock()

    // 0.5 宣纸底（素雅宣纸 + 极淡动态云雾 Shader + 五卷专属宋画设色氛围洗底）
    this.shanshuiBg = drawPaperBackground(this, { preset: 'battle', includeAccents: false })
    this.applyScrollAtmosphereTint(width, height)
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
      if (this.onWindowBlur && typeof window !== 'undefined') {
        window.removeEventListener('blur', this.onWindowBlur)
        this.onWindowBlur = undefined
      }
      if (this.onWuxingReaction) {
        this.events.off('wuxing:reaction', this.onWuxingReaction)
        this.onWuxingReaction = undefined
      }
      this.abortActiveDrag()
      this.hidePauseOverlay()
      this.damageStatsPanel?.destroy()
      this.damageStatsPanel = undefined
      this.bossHudBar?.destroy()
      this.bossHudBar = null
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
      this.closeNextWavePopover()
      this.backConfirmTimer?.remove(false)
      this.backConfirmTimer = undefined
      this.stratagemRelicBar?.destroy()
      this.stratagemRelicBar = null
      this.mechanicsModal?.destroy()
      this.mechanicsModal = null
      this.augmentModal?.destroy()
      this.augmentModal = null
      this.augmentStatusModal?.destroy()
      this.augmentStatusModal = null
      this.militaryDetailModal?.destroy()
      this.militaryDetailModal = null
      resetInkModalCount()
    })

    // 1. 创建地形系统
    this.createTerrainSystem()

    // 2. 渲染地形与战术可布阵校场界桩角标
    this.terrainManager.renderTerrain()
    this.terrainManager.renderDeployableZones(this.currentLevelConfig.map.deployableAreas)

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

    // 10. 首次出征弹出宋明水墨布防引导（介绍水木双虎 160px 相生阵脉与亲卫四营）
    this.time.delayedCall(260, () => {
      if (this.scene.isActive()) {
        showProgressionGuideIfUnseen(this, 'guide_first_battle_leyline')
      }
    })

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

    this.deploymentZoneRenderer = new DeploymentZoneRenderer(
      this,
      mapConfig.deployableAreas,
      mapConfig.path,
      mapConfig.terrainAreas
    )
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
      this.deploymentZoneRenderer.setGridVisible(false)
      this.deploymentZoneRenderer.clearCellHighlight()
    })

    this.input.on('pointerupoutside', () => {
      this.abortActiveDrag()
    })
    this.input.on('gameout', () => {
      if (this.dragPayload || this.unitDrag) {
        this.abortActiveDrag()
      }
    })
    this.input.on('pointercancel', () => {
      this.abortActiveDrag()
    })
    if (typeof window !== 'undefined') {
      this.onWindowBlur = () => {
        this.abortActiveDrag()
      }
      window.addEventListener('blur', this.onWindowBlur)
    }

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.isBattleEnding || hasActiveInkModal()) return
      if (this.dragPayload || this.unitDrag) return
      if (this.isPointerOverDock(pointer)) return
      const hits = this.input.hitTestPointer(pointer)
      const hitDeployed = hits.some(obj => obj instanceof HeroEntity || obj instanceof TroopEntity)
      if (hitDeployed) return
      // 点击打开中的单位战术浮笺内部按钮时不自动关闭
      if (this.unitInfoContainer && this.unitInfoContainer.scene) {
        const b = this.unitInfoContainer.getBounds()
        if (pointer.x >= b.left && pointer.x <= b.right && pointer.y >= b.top && pointer.y <= b.bottom) {
          return
        }
      }
      this.hideRange()
      this.hideUnitInfo()
    })
  }

  /**
   * 拖拽中断兜底（触控取消 / 滑出画布松开 / 窗口失焦），确保绝不泄漏已部署单位的格子占用
   */
  private abortActiveDrag(): void {
    if (this.unitDrag) {
      const drag = this.unitDrag
      this.unitDrag = null
      this.battleSystem?.cancelUnitDrag(drag.instanceId, drag.originalFootprint)
      if (drag.unit?.active) {
        drag.unit.setDepth(drag.originalDepth)
        drag.unit.setAlpha(1)
      }
      this.hideRange()
      this.hideUnitInfo()
      this.deploymentZoneRenderer?.clearCellHighlight()
      this.deploymentZoneRenderer?.setGridVisible(false)
    }
    if (this.dragPayload) {
      this.dragPayload = null
      this.clearDragGhost()
      this.deploymentZoneRenderer?.clearCellHighlight()
      this.deploymentZoneRenderer?.setGridVisible(false)
    }
  }

  /**
   * 注册键盘快捷施法监听 (1-5 键分别触发已上阵名将的大招)
   * 支持 ESC / SPACE 暂停继续，部署阶段支持 ENTER 快速出兵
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
        this.isBattleEnding ||
        this.isDeploymentPhase ||
        this.augmentModal ||
        this.augmentStatusModal ||
        this.mechanicsModal ||
        this.militaryModal ||
        this.militaryDetailModal ||
        this.wave15ChoiceModal
      ) {
        return
      }
      this.togglePause()
    })

    // ESC 键：无顶层弹窗/浮笺时切换暂停菜单（或关闭当前暂停菜单）
    this.input.keyboard.on('keydown-ESC', () => {
      if (this.isBattleEnding) return
      if (
        this.augmentModal ||
        this.augmentStatusModal ||
        this.mechanicsModal ||
        this.militaryModal ||
        this.militaryDetailModal ||
        this.wave15ChoiceModal ||
        this.weatherPopover ||
        this.waveBeaconPopover ||
        this.grainPopover ||
        this.nextWavePopover
      ) {
        return
      }
      this.togglePause()
    })

    this.input.keyboard.on('keydown-ENTER', () => {
      if (this.isBattleEnding || hasActiveInkModal() || this.battleSystem.isBattlePaused()) return
      if (this.isDeploymentPhase) {
        this.completeDeployment()
      }
    })
  }

  /**
   * 快捷键或点击触发武将主动绝技
   */
  private tryManualCastSkill(heroIdentifier: string | number): void {
    if (this.isBattleEnding || this.battleSystem.isBattlePaused() || hasActiveInkModal()) {
      return
    }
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
    if (payload.kind === 'troop' && this.battleSystem.getDeployedTroopCount() >= this.battleSystem.getMaxTroopCount()) {
      this.showTemporaryMessage(`亲卫编制已满（至多 ${this.battleSystem.getMaxTroopCount()} 队）`)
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
    this.deploymentZoneRenderer.setGridVisible(false)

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
    if (this.isDockCollapsed) return false
    const w = this.cameras.main.width
    const dockHalfW = 394 // 精准贴合 V3 772px 纯兵员手卷底栏（含轴头），不侵入左下锦囊遗物栏
    return (
      pointer.y >= this.cameras.main.height - this.dockHeight - 6 &&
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
      const msg =
        result.reason === 'invalidPosition' && this.battleSystem.getDeployGrid().isRiverCell(cell)
          ? '江河水域不可驻军'
          : this.deployFailMessage(result.reason, '该格已被占用')
      this.showTemporaryMessage(msg)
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
      const msg =
        result.reason === 'invalidPosition' && this.battleSystem.getDeployGrid().isRiverCell(cell)
          ? '江河水域不可驻军'
          : this.deployFailMessage(result.reason, '该格已被占用')
      this.showTemporaryMessage(msg)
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

    // 骑兵交火期悬停驰援微光环（提醒玩家骑兵具备战中自由拖拽驰援特权）
    if (unit instanceof TroopEntity && unit.getTroopData().type === 'cavalry') {
      unit.on('pointerover', () => {
        const instId = unit.getDeployedData().instanceId
        if (!this.battleSystem.canRepositionUnits() && this.battleSystem.canRepositionUnit(instId)) {
          unit.setCombatHoverCue(true)
        }
      })
      unit.on('pointerout', () => {
        unit.setCombatHoverCue(false)
      })
    }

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

      // 交火期锁位：非骑兵单位禁止拖拽换位（骑兵拥有战中自由驰援特权！）；点击武将尝试强令绝技
      const instanceId = unit.getDeployedData().instanceId
      if (!this.battleSystem.canRepositionUnit(instanceId)) {
        if (kind === 'hero') {
          this.tryManualCastSkill(instanceId)
        }
        return
      }

      // 预备拖拽重定位：先释放格子占用（松开未拖动时恢复）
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
    this.deploymentZoneRenderer.setGridVisible(false)
    drag.unit.setDepth(drag.originalDepth)
    drag.unit.setAlpha(1)

    // 未越过拖拽阈值：视为点选查看（保留射程与交互战术浮笺，供切换索敌优先级/临阵升阶）
    if (!drag.dragging) {
      this.battleSystem.cancelUnitDrag(drag.instanceId, drag.originalFootprint)
      drag.unit.showRangeIndicator()
      this.rangeUnit = drag.unit
      this.showUnitInfo(drag.unit)
      if (drag.kind === 'hero' && !this.isDeploymentPhase) {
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
      const isRiver = this.battleSystem.getDeployGrid().isRiverCell(cell)
      this.showTemporaryMessage(
        isRiver
          ? '江河水域不可驻军'
          : result.reason === 'onPath'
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
   * 战术属性浮笺：点选场上单位上方展开宣纸详卡
   * 武将支持一键切换四档索敌优先级（先登/擒王/强敌/最近）与消耗军粮【临阵晋升】
   */
  private showUnitInfo(unit: RangeUnit): void {
    this.hideUnitInfo()

    let title: string
    let line: string
    let leylineLine: string | null = null
    let accentHex: number = InkColor.inkFaint
    let accentText: string = InkText.strong
    const isHero = unit instanceof HeroEntity

    if (isHero) {
      const hero = unit.getHeroData()
      const stats = unit.getEffectiveStats()
      const wuxing = INK_WUXING[hero.wuXing]
      const rank = unit.getFieldRank()
      const rankTag = rank > 0 ? ` · ${['', 'Ⅰ阶', 'Ⅱ阶', 'Ⅲ阶'][rank]}` : ''
      accentHex = wuxing.border
      accentText = wuxing.text
      const partners = this.battleSystem.getHeroBattleManager().getHeroLeylinePartners(unit.getDeployedData().instanceId)
      title = `${hero.name} · ${hero.star ?? 1}★${rankTag}  [${wuxing.label}]`
      const effAtk = Math.round(stats.attack * (1 + unit.getFieldRankAttackBonus()))
      const effSpd = stats.attackSpeed * (1 + unit.getFieldRankSpeedBonus())
      const critR = Math.round((stats.critRate ?? 0.1) * 100)
      const critD = Math.round((stats.critDamage ?? 0.5) * 100)
      line = `攻 ${effAtk} · 速 ${effSpd.toFixed(1)}/s · 程 ${stats.attackRange} · 暴 ${critR}%/+${critD}%`
      if (partners.length > 0) {
        const partnerLabels = partners.map(p => {
          const rx = getGeneratingReactionPreviewTitle(hero.wuXing, p.getHeroData().wuXing)
          return `${p.getHeroData().name}${rx ? `(${rx})` : ''}`
        })
        leylineLine = `阵脉搭档：${partnerLabels.join(' · ')}`
      }
    } else {
      const troop = unit.getTroopData()
      const roleColorMap: Record<string, number> = {
        spearman: 0x2c5368,
        swordsman: 0x785527,
        archer: 0x346342,
        cavalry: 0x8e2d24
      }
      accentHex = roleColorMap[troop.type] ?? InkColor.inkFaint
      accentText = troop.color || InkText.strong
      const roleLabel = troop.roleTag ? ` · 【${troop.roleTag}】` : ''
      title = `${troop.name}${roleLabel}`
      const isGuarding = this.battleSystem.getTroopBattleManager().isSwordsmanGuardingHero(unit)
      const effAtk = isGuarding ? Math.round(troop.baseAttack * 1.35) : troop.baseAttack
      const effSpd = isGuarding ? troop.attackSpeed * 1.30 : troop.attackSpeed
      line = `攻 ${effAtk} · 速 ${effSpd.toFixed(2)}/s · 程 ${troop.attackRange}`
      if (troop.type === 'swordsman') {
        leylineLine = isGuarding ? '护主战意已激活（攻+35% · 速+30%）' : '贴近五虎 120px 内激活【护主战意】'
      } else if (troop.type === 'spearman') {
        leylineLine = '枪阵横扫：命中对周围 56px 敌军造成 60% 溅射'
      } else if (troop.type === 'archer') {
        leylineLine = '先登斩杀：对 <35% 残血目标伤害 +60%'
      } else if (troop.type === 'cavalry') {
        leylineLine = '游骑机动：交火期可随时拖换位并获 3s 冲锋'
      }
    }

    const width = this.cameras.main.width
    const padX = 14
    const titleText = inkText(this, padX, 13, title, {
      size: 13,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const lineText = inkText(this, padX, 31, line, {
      size: 12,
      color: InkText.wash,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const children: Phaser.GameObjects.GameObject[] = [titleText, lineText]
    let maxW = Math.max(titleText.width, lineText.width, isHero ? 248 : 160)
    let curY = 44

    if (leylineLine) {
      const leyTxt = inkText(this, padX, curY + 5, leylineLine, {
        size: 12,
        color: accentText,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      maxW = Math.max(maxW, leyTxt.width)
      children.push(leyTxt)
      curY += 20
    }

    // 武将专属交互区：四档索敌优先级 + 局内临阵晋升按钮
    if (isHero) {
      const hero = unit.getHeroData()
      const currentMode = unit.getTargetPriority()
      const modes: Array<{ id: 'first' | 'boss' | 'strongest' | 'closest'; label: string }> = [
        { id: 'first', label: '先登' },
        { id: 'boss', label: '擒王' },
        { id: 'strongest', label: '强敌' },
        { id: 'closest', label: '最近' }
      ]

      const modeLabel = inkText(this, padX, curY + 11, '索敌', {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      children.push(modeLabel)

      let mx = padX + 38
      for (const m of modes) {
        const active = currentMode === m.id
        const chipW = 42
        const chipH = 21
        const chipBg = this.add.rectangle(mx + chipW / 2, curY + 11, chipW, chipH, active ? accentHex : InkColor.paperDeep, active ? 0.96 : 0.9)
        chipBg.setStrokeStyle(1, active ? InkColor.inkStrong : InkColor.inkFaint, active ? 0.85 : 0.5)
        chipBg.setInteractive({ useHandCursor: true })
        const chipTxt = inkText(this, mx + chipW / 2, curY + 11, m.label, {
          size: 12,
          color: active ? '#faf6ee' : InkText.ink,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        chipBg.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation()
          unit.setTargetPriority(m.id)
          SoundFX.stamp(0.32)
          inkToast(this, `${hero.name} 索敌切换：【${m.label}】`, 66)
          this.showUnitInfo(unit)
        })
        children.push(chipBg, chipTxt)
        mx += chipW + 6
      }
      maxW = Math.max(maxW, mx - padX)
      curY += 27

      // 局内临阵晋升行
      const promoCost = this.battleSystem.getHeroFieldPromotionCost(hero.id)
      const curGrain = this.battleSystem.getState().currentCost
      const promoBtnW = Math.max(216, maxW)
      if (promoCost !== null) {
        const canAfford = curGrain >= promoCost
        const nextRankLabel = ['Ⅰ', 'Ⅱ', 'Ⅲ'][unit.getFieldRank()] || 'Ⅲ'
        const promoBg = this.add.rectangle(
          padX + promoBtnW / 2,
          curY + 12,
          promoBtnW,
          24,
          canAfford ? InkColor.cinnabar : InkColor.paperDeep,
          canAfford ? 0.94 : 0.86
        )
        promoBg.setStrokeStyle(1, canAfford ? 0xd4af37 : InkColor.inkFaint, 0.85)
        promoBg.setInteractive({ useHandCursor: true })
        const promoTxt = inkText(
          this,
          padX + promoBtnW / 2,
          curY + 12,
          `临阵晋升 ${nextRankLabel}阶 (+18%攻/+10%速) · 粮${promoCost}`,
          {
            size: 12,
            color: canAfford ? '#fdf8ef' : InkText.faint,
            bold: true,
            originX: 0.5,
            originY: 0.5
          }
        )
        promoBg.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation()
          this.handlePromoteHero(hero.id, unit)
        })
        children.push(promoBg, promoTxt)
        maxW = Math.max(maxW, promoBtnW)
        curY += 30
      } else {
        const maxTxt = inkText(this, padX, curY + 10, '★ 临阵已达极境 Ⅲ阶（+54%攻 / +30%速）', {
          size: 12,
          color: '#8c6115',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        maxW = Math.max(maxW, maxTxt.width)
        children.push(maxTxt)
        curY += 22
      }
    }

    const cardH = Math.round(curY + 6)
    const cardW = Math.round(maxW + padX * 2)
    const cardX = Math.max(12, Math.min(width - cardW - 12, Math.round(unit.x - cardW / 2)))
    const unitTopGap = isHero ? 48 : 30
    const placeBelow = unit.y - unitTopGap - cardH < 48
    const cardY = placeBelow
      ? Math.min(this.cameras.main.height - this.dockHeight - cardH - 10, Math.round(unit.y + (isHero ? 34 : 24)))
      : Math.round(unit.y - unitTopGap - cardH)

    const c = this.add.container(cardX, cardY)
    c.setDepth(45)

    const bg = this.add.graphics()
    const caretX = Math.max(16, Math.min(cardW - 16, Math.round(unit.x - cardX)))
    bg.fillStyle(0x18130e, 0.18)
    bg.fillRoundedRect(2, 4, cardW, cardH, 6)
    bg.fillStyle(0xfaf6ec, 0.98)
    bg.fillRoundedRect(0, 0, cardW, cardH, 6)
    bg.fillStyle(accentHex, 0.94)
    bg.fillRoundedRect(0, 0, 4, cardH, { tl: 6, tr: 0, bl: 6, br: 0 })
    bg.lineStyle(1.2, InkColor.ink, 0.65)
    bg.strokeRoundedRect(0, 0, cardW, cardH, 6)
    bg.fillStyle(0xfaf6ec, 0.99)
    if (placeBelow) {
      bg.fillTriangle(caretX - 5.5, 1.5, caretX, -5, caretX + 5.5, 1.5)
      bg.lineStyle(1.2, InkColor.ink, 0.65)
      bg.lineBetween(caretX - 5.5, 0, caretX, -5)
      bg.lineBetween(caretX, -5, caretX + 5.5, 0)
    } else {
      bg.fillTriangle(caretX - 5.5, cardH - 1.5, caretX, cardH + 5, caretX + 5.5, cardH - 1.5)
      bg.lineStyle(1.2, InkColor.ink, 0.65)
      bg.lineBetween(caretX - 5.5, cardH, caretX, cardH + 5)
      bg.lineBetween(caretX, cardH + 5, caretX + 5.5, cardH)
    }

    c.add([bg, ...children])
    this.unitInfoContainer = c
  }

  /**
   * 局内临阵晋升统一入口（底栏已上阵卡 & 战场战术浮笺复用）
   */
  private handlePromoteHero(heroId: string, refreshUnit?: HeroEntity): void {
    const res = this.battleSystem.promoteDeployedHero(heroId)
    if (res.success) {
      SoundFX.gong(0.45)
      const entity = refreshUnit ?? this.battleSystem.getDeployedHeroEntityById(heroId)
      const name = entity?.getHeroData().name ?? '武将'
      const rankLabel = ['Ⅰ', 'Ⅱ', 'Ⅲ'][(res.rank ?? 1) - 1] ?? 'Ⅲ'
      inkToast(this, `${name} 临阵晋升至 ${rankLabel}阶！（攻+18% · 速+10%）`, 66)
      this.updateDockState()
      if (refreshUnit && this.unitInfoContainer) {
        this.showUnitInfo(refreshUnit)
      }
    } else if (res.reason === 'insufficientCost') {
      SoundFX.stamp(0.28)
      inkToast(this, `军粮不足（临阵晋升需 粮${res.cost ?? ''}）`, 66)
    } else if (res.reason === 'maxRank') {
      inkToast(this, '该将临阵已达极境 Ⅲ阶', 66)
    }
  }

  private hideUnitInfo(): void {
    this.unitInfoContainer?.destroy()
    this.unitInfoContainer = null
  }

  /**
   * 底部栏状态（V3 五虎纯将卷轴）：
   * - 未上阵：高亮展示部署军粮，粮草不足标朱砂；
   * - 已上阵：化为【在阵 · 临阵晋升】功能卡，可直接消耗溢出军粮提升该将本局阶位（Ⅰ/Ⅱ/Ⅲ 阶）！
   */
  private updateDockState(): void {
    const currentCost = this.battleSystem.getState().currentCost

    for (const [heroId, item] of this.dockHeroItems) {
      const unlocked = Boolean(item.hero.isUnlocked)
      if (!unlocked) {
        const sig = 'locked'
        if (sig === item.lastStateSig) continue
        item.lastStateSig = sig

        const g = item.cardBg
        g.clear()
        const cx = item.cardX - item.cardW / 2
        const cy = item.cardY - item.cardH / 2
        g.fillStyle(0xe5dfd2, 0.9)
        g.fillRoundedRect(cx, cy, item.cardW, item.cardH, 5)
        g.fillStyle(0x7c7466, 0.72)
        g.fillRoundedRect(cx, cy, item.cardW, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
        g.lineStyle(1.0, InkColor.inkFaint, 0.45)
        g.strokeRoundedRect(cx, cy, item.cardW, item.cardH, 5)

        item.image.setAlpha(0.28)
        item.image.setTint(0x6e6659)
        item.nameText.setAlpha(0.65)
        item.rankBadgeText.setText('封')
        item.rankBadgeText.setColor('#484236')
        item.rankBadgeText.setVisible(true)
        const cond = getHeroUnlockCondition(heroId)
        const shortUnlock = cond
          ? cond.levelId === 'chapter1_level1'
            ? '通卷一解'
            : cond.levelId === 'chapter1_level2'
              ? '通卷二解'
              : '通卷三解'
          : '待解锁'
        item.costText.setText(shortUnlock)
        item.costText.setColor('#484236')
        item.costText.setAlpha(0.95)
        continue
      }

      const deployed = this.battleSystem.isHeroDeployed(heroId)
      const entity = deployed ? this.battleSystem.getDeployedHeroEntityById(heroId) : null
      const rank = entity ? entity.getFieldRank() : 0
      const promoCost = deployed ? this.battleSystem.getHeroFieldPromotionCost(heroId) : null
      const effectiveCost = this.battleSystem.getEffectiveHeroDeploymentCost(item.hero)
      const affordable = deployed ? (promoCost !== null && currentCost >= promoCost) : currentCost >= effectiveCost

      const sig = `${deployed ? 1 : 0}|${rank}|${promoCost ?? 'max'}|${affordable ? 1 : 0}|${effectiveCost}`
      if (sig === item.lastStateSig) continue
      item.lastStateSig = sig

      const wx = INK_WUXING[item.hero.wuXing]
      const g = item.cardBg
      g.clear()
      const cx = item.cardX - item.cardW / 2
      const cy = item.cardY - item.cardH / 2

      if (deployed) {
        // 已在阵中：温润米金底衬 + 五行顶线 + 可晋升时亮金边框
        g.fillStyle(affordable ? 0xfffaf0 : 0xf2ecdf, 0.96)
        g.fillRoundedRect(cx, cy, item.cardW, item.cardH, 5)
        g.fillStyle(wx.border, 0.92)
        g.fillRoundedRect(cx, cy, item.cardW, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
        g.lineStyle(affordable ? 1.5 : 1.0, affordable ? 0xc89b3c : wx.border, affordable ? 0.95 : 0.45)
        g.strokeRoundedRect(cx, cy, item.cardW, item.cardH, 5)

        item.image.setAlpha(0.95)
        item.image.clearTint()
        item.nameText.setAlpha(1)
        const rankRoman = rank > 0 ? ['Ⅰ', 'Ⅱ', 'Ⅲ'][rank - 1] : '阵'
        item.rankBadgeText.setText(rankRoman)
        item.rankBadgeText.setColor(rank > 0 ? '#78520e' : wx.text)
        item.rankBadgeText.setVisible(true)

        if (promoCost === null) {
          item.costText.setText('满阶极境')
          item.costText.setColor('#78520e')
          item.costText.setAlpha(0.95)
        } else {
          item.costText.setText(`升阶 粮${promoCost}`)
          item.costText.setColor(affordable ? InkText.cinnabar : InkText.faint)
          item.costText.setAlpha(1)
        }
      } else {
        // 待命未上阵：宣纸卡面 + 五行色顶线
        g.fillStyle(affordable ? 0xfbf8f0 : 0xefe9db, 0.96)
        g.fillRoundedRect(cx, cy, item.cardW, item.cardH, 5)
        g.fillStyle(wx.border, affordable ? 0.92 : 0.45)
        g.fillRoundedRect(cx, cy, item.cardW, 3.5, { tl: 5, tr: 5, bl: 0, br: 0 })
        g.lineStyle(1.0, InkColor.ink, affordable ? 0.36 : 0.2)
        g.strokeRoundedRect(cx, cy, item.cardW, item.cardH, 5)

        item.rankBadgeText.setVisible(false)
        if (!affordable) {
          item.image.setAlpha(0.48)
          item.image.setTint(0xc4beb2)
          item.nameText.setAlpha(0.72)
          item.costText.setText(`粮${effectiveCost}`)
          item.costText.setAlpha(0.95)
          item.costText.setColor(InkText.cinnabar)
        } else {
          item.image.setAlpha(1)
          item.image.clearTint()
          item.nameText.setAlpha(1)
          item.costText.setText(`粮${effectiveCost}`)
          item.costText.setAlpha(1)
          item.costText.setColor('#78520e')
        }
      }
    }

    // 亲卫四营状态刷新（军粮判定 + 全场 6 队满编提示）
    const deployedTroops = this.battleSystem.getDeployedTroopCount()
    const maxTroops = this.battleSystem.getMaxTroopCount()
    const troopCapReached = deployedTroops >= maxTroops

    const capSig = `${deployedTroops}/${maxTroops}`
    if (capSig !== this.lastTroopCapSig && this.dockTroopCapText && this.dockTroopCapBg) {
      this.lastTroopCapSig = capSig
      this.dockTroopCapText.setText(`亲卫 ${deployedTroops}/${maxTroops}`)
      this.dockTroopCapText.setColor(troopCapReached ? InkText.cinnabar : InkText.wash)
      const g = this.dockTroopCapBg
      g.clear()
      const bw = 74
      const bh = 19
      g.fillStyle(troopCapReached ? 0xfbf0ed : InkColor.paperPanel, 0.94)
      g.fillRoundedRect(-bw / 2, -bh / 2, bw, bh + 1, { tl: 6, tr: 6, bl: 0, br: 0 })
      g.lineStyle(1.1, troopCapReached ? InkColor.cinnabar : InkColor.ink, troopCapReached ? 0.72 : 0.48)
      g.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh + 1, { tl: 6, tr: 6, bl: 0, br: 0 })
    }

    const roleColorMap: Record<string, number> = {
      spearman: 0x2c5368,
      swordsman: 0x785527,
      archer: 0x346342,
      cavalry: 0x8e2d24
    }

    for (const item of this.dockTroopItems.values()) {
      const affordable = currentCost >= item.troop.deploymentCost
      const usable = affordable && !troopCapReached
      const sig = `${usable ? 1 : 0}|${affordable ? 1 : 0}|${troopCapReached ? 1 : 0}`
      if (sig === item.lastStateSig) continue
      item.lastStateSig = sig

      const accent = roleColorMap[item.troop.type] ?? InkColor.ink
      const g = item.cardBg
      g.clear()
      const cx = item.cardX - item.cardW / 2
      const cy = item.cardY - item.cardH / 2
      g.fillStyle(usable ? 0xfbf8f0 : 0xefe9db, 0.96)
      g.fillRoundedRect(cx, cy, item.cardW, item.cardH, 5)
      g.fillStyle(accent, usable ? 0.88 : 0.38)
      g.fillRoundedRect(cx, cy, item.cardW, 3.0, { tl: 5, tr: 5, bl: 0, br: 0 })
      g.lineStyle(1.0, InkColor.ink, usable ? 0.34 : 0.18)
      g.strokeRoundedRect(cx, cy, item.cardW, item.cardH, 5)

      if (troopCapReached) {
        item.icon.setAlpha(0.45)
        item.icon.setTint(0xbab3a6)
        item.nameText.setAlpha(0.68)
        item.costText.setText('已满编')
        item.costText.setColor(InkText.faint)
        item.costText.setAlpha(0.92)
      } else if (!affordable) {
        item.icon.setAlpha(0.48)
        item.icon.setTint(0xc4beb2)
        item.nameText.setAlpha(0.72)
        item.costText.setText(`粮${item.troop.deploymentCost}`)
        item.costText.setColor(InkText.cinnabar)
        item.costText.setAlpha(0.95)
      } else {
        item.icon.setAlpha(1)
        item.icon.clearTint()
        item.nameText.setAlpha(1)
        item.costText.setText(`粮${item.troop.deploymentCost}`)
        item.costText.setColor('#78520e')
        item.costText.setAlpha(1)
      }
    }
  }

  /**
   * 在阵五虎满足临阵升阶军粮时，于底栏卡面绘制柔和鎏金呼吸边框与上扬金尖标（无弹窗引导溢出军粮转化）
   */
  private refreshDockPromotionPulse(): void {
    const g = this.dockPromoPulseGfx
    if (!g || !g.scene) return
    g.clear()
    if (this.isDockCollapsed) return

    const currentCost = this.battleSystem.getState().currentCost
    this.dockPromoPulsePhase = (this.dockPromoPulsePhase + 0.08) % (Math.PI * 2)
    const pulse = 0.5 + 0.5 * Math.sin(this.dockPromoPulsePhase)

    for (const [heroId, item] of this.dockHeroItems) {
      if (!this.battleSystem.isHeroDeployed(heroId)) continue
      const promoCost = this.battleSystem.getHeroFieldPromotionCost(heroId)
      if (promoCost === null || currentCost < promoCost) continue

      const cx = item.cardX - item.cardW / 2
      const cy = item.cardY - item.cardH / 2
      g.lineStyle(2.0, 0xd4a438, 0.42 + pulse * 0.52)
      g.strokeRoundedRect(cx - 1, cy - 1, item.cardW + 2, item.cardH + 2, 6)

      // 右上微小金升阶三角（▲）
      const ax = item.cardX + item.cardW / 2 - 22
      const ay = item.cardY - item.cardH / 2 + 13 - pulse * 1.4
      g.fillStyle(0xc88a1e, 0.72 + pulse * 0.26)
      g.fillTriangle(ax, ay - 3.6, ax - 3.4, ay + 2.4, ax + 3.4, ay + 2.4)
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
      case 'troopLimitReached': return `亲卫编制已满（至多 ${BattleSystem.MAX_DEPLOYED_TROOPS} 队）`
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
   * 五卷古战场专属宋明宣纸氛围设色洗底（让巨鹿/樊城/合淝/郿坞/虎牢第一眼气质截然不同）
   */
  private applyScrollAtmosphereTint(width: number, height: number): void {
    const id = this.currentLevelConfig?.id || ''
    const themeMap: Record<string, { tint: number; alpha: number; topMist: number; botMist: number }> = {
      chapter1_level1: { tint: 0x3b664b, alpha: 0.042, topMist: 0x456b52, botMist: 0x7a6a50 }, // 巨鹿·梅雨青岚
      chapter1_level2: { tint: 0x3e5b6e, alpha: 0.052, topMist: 0x436073, botMist: 0x6b6052 }, // 樊城·汉水烟波
      chapter1_level3: { tint: 0x2f5a7a, alpha: 0.068, topMist: 0x3b6a8c, botMist: 0x526b7a }, // 合淝·寒潮霜江
      chapter1_level4: { tint: 0x9c6b32, alpha: 0.065, topMist: 0x8f622c, botMist: 0x73522b }, // 郿坞·西凉黄沙
      chapter1_level5: { tint: 0x8a3222, alpha: 0.058, topMist: 0x7a2a1d, botMist: 0x4a2e24 }  // 虎牢·烽火赤霞
    }
    const theme = themeMap[id] ?? { tint: 0x4a5b50, alpha: 0.035, topMist: 0x4a554c, botMist: 0x6b5f4b }

    const g = this.add.graphics()
    g.setDepth(0.5)
    g.fillStyle(theme.tint, theme.alpha)
    g.fillRect(0, 0, width, height)
    // 上下缘极柔大气过渡带，增添长卷画境纵深
    g.fillStyle(theme.topMist, 0.048)
    g.fillRect(0, 0, width, 74)
    g.fillStyle(theme.botMist, 0.045)
    g.fillRect(0, height - 88, width, 88)
  }

  /**
   * 创建顶部 V3 三区令台（左军粮 · 中卷名+天时+波次 · 右军令/倍速/暂停，统一宋明宣纸浮雕质感）
   */
  private createTopCommandBar(width: number): void {
    const bar = this.add.container(0, 0)
    bar.setDepth(40)
    const py = 22
    const plaqueH = 36

    const drawV3Plaque = (g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, topAccent: number) => {
      g.fillStyle(0x1a1510, 0.11)
      g.fillRoundedRect(x + 2, y + 3, w, h, 5)
      g.fillStyle(0xfaf6ec, 0.94)
      g.fillRoundedRect(x, y, w, h, 5)
      g.fillStyle(topAccent, 0.88)
      g.fillRoundedRect(x, y, w, 2.5, { tl: 5, tr: 5, bl: 0, br: 0 })
      g.lineStyle(1, InkColor.ink, 0.36)
      g.strokeRoundedRect(x, y, w, h, 5)
    }

    // 1. 左区：V3 生存与军粮联排铭牌（左侧主公帅营耐久，右侧军粮辎重，生存层级置顶）
    const leftW = 196
    const leftBg = this.add.graphics()
    drawV3Plaque(leftBg, 12, 4, leftW, plaqueH, InkColor.cinnabar)
    bar.add(leftBg)

    // 1a. 帅营生命（左上主视野最高优先级）
    this.topHpBarGfx = this.add.graphics()
    bar.add(this.topHpBarGfx)
    const startHp = this.currentLevelConfig?.playerStartHealth || 20
    this.topHpText = inkText(this, 68, py - 3, `${startHp}/${startHp}`, {
      size: 13,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    bar.add(this.topHpText)

    const leftRule = this.add.graphics()
    leftRule.lineStyle(1, InkColor.ink, 0.16)
    leftRule.lineBetween(110, 10, 110, 34)
    bar.add(leftRule)

    // 1b. 军粮辎重（整区可点击展开粮饷浮笺）
    const grainZone = this.add.rectangle(159, py, 94, 34, 0x000000, 0)
    grainZone.setInteractive({ useHandCursor: true })
    grainZone.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      this.toggleGrainPopover()
    })
    bar.add(grainZone)

    this.createGrainIcon(bar, 130, py)
    this.costText = inkText(this, 173, py, '20', {
      size: 16,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    bar.add(this.costText)

    // 1.2 左上主令台下方「下波敌情」悬浮牌 + 统帅铁壁顶栏（右侧帅营不再重复绘制第二条血条，仅保留场景战损烟火）
    const initHp = this.currentLevelConfig?.playerStartHealth || 20
    this.lastBaseHealthSig = ''
    this.refreshBaseHealthBar(initHp, initHp)
    this.createNextWaveIntelTag()
    this.createBossHudBar(width)

    // 2. 中区：司天战报匾（天时图标 + 卷标 + 居中波次，右侧紧贴统一「击鼓出师 / 击鼓 +8」唤波印钮）
    const mapMeta = getBattlefieldMapMeta(this.currentLevelConfig?.id || '')
    const shortMapTag = mapMeta?.shortLabel || (this.battleSystem.isEndlessMode() ? '北伐' : '战局')
    const midW = 228
    const midX = Math.round((width - midW) / 2)
    const midBg = this.add.graphics()
    drawV3Plaque(midBg, midX, 4, midW, plaqueH, InkColor.cinnabar)
    bar.add(midBg)

    // 天时矢量图标置于中匾左侧
    this.createMilitaryBadge(bar, midX + 24, py)

    const midRule1 = this.add.graphics()
    midRule1.lineStyle(1, InkColor.ink, 0.18)
    midRule1.lineBetween(midX + 46, 10, midX + 46, 34)
    bar.add(midRule1)

    // 古战场小章（如「巨鹿」「樊城」）
    const mapChip = inkText(this, midX + 70, py, shortMapTag, {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    bar.add(mapChip)

    const midRule2 = this.add.graphics()
    midRule2.lineStyle(1, InkColor.ink, 0.16)
    midRule2.lineBetween(midX + 94, 11, midX + 94, 33)
    bar.add(midRule2)

    // 居中对称波次/烽火区（点击展开烽火战阵浮笺）
    const waveCenterX = Math.round(midX + 161)
    this.waveBadgeAnchorX = waveCenterX
    const waveHit = this.add.rectangle(waveCenterX, py, 130, 30, 0x000000, 0)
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

    // 统一全局唤波入口（36px 与顶栏三块铭牌严丝合缝齐平；布阵期「◆ 击鼓出师 ◆」，开战后原地切为「击鼓 +8」并附底边鎏金倒计时槽）
    this.earlyWaveBtn = createInkButton(this, midX + midW + 62, py, 108, plaqueH, '◆ 击鼓出师 ◆', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb53a32,
      textColor: InkText.paper,
      fontSize: 12,
      stroke: 0xd4af37,
      onClick: () => this.handleEarlyWave()
    })
    this.earlyWaveBtn.setDepth(41)
    this.earlyWaveBtn.setVisible(true)
    this.earlyWaveProgressGfx = this.add.graphics()
    this.earlyWaveBtn.add(this.earlyWaveProgressGfx)

    // 3. 右区：V3 系统操作令台（军令令牌 · 静音 · 倍速 · 暂停 · 退阵，统一 28×26 矢量图标风格）
    const rightW = 214
    const rx = width - rightW - 12
    const rightBg = this.add.graphics()
    drawV3Plaque(rightBg, rx, 4, rightW, plaqueH, InkColor.inkStrong)
    bar.add(rightBg)

    this.energyGaugeBar = new EnergyGaugeBar(
      this,
      rx + 23,
      py,
      this.battleSystem.getAugmentManager(),
      () => this.openAugmentModal(),
      () => this.openAugmentStatusModal()
    )
    bar.add(this.energyGaugeBar)

    const rightRule = this.add.graphics()
    rightRule.lineStyle(1, InkColor.ink, 0.16)
    rightRule.lineBetween(rx + 46, 10, rx + 46, 34)
    bar.add(rightRule)

    // 音效静音开关
    const soundContainer = this.add.container(rx + 66, py)
    soundContainer.setDepth(41)
    this.soundBtnBg = this.add.rectangle(0, 0, 28, 26, InkColor.paperDeep, 0.95)
    this.soundBtnBg.setStrokeStyle(1, InkColor.inkFaint, 0.7)
    this.soundBtnBg.setInteractive({ useHandCursor: true })
    this.soundBtnBg.on('pointerover', () => this.soundBtnBg?.setFillStyle(InkColor.paper, 0.98))
    this.soundBtnBg.on('pointerout', () => this.refreshSoundIcon())
    this.soundBtnBg.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      const nowMuted = SoundFX.toggleMuted()
      this.refreshSoundIcon()
      if (!nowMuted) SoundFX.bowSnap(0.2)
      inkToast(this, nowMuted ? '已关闭战局音效' : '已开启战局音效', 64)
    })
    this.soundIconGfx = this.add.graphics()
    soundContainer.add([this.soundBtnBg, this.soundIconGfx])
    this.refreshSoundIcon()

    const speedBtn = createInkButton(this, rx + 106, py, 38, 26, '1X', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.strong,
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => this.toggleSpeed()
    })
    speedBtn.setDepth(41)
    const speedTxt = speedBtn.getAt(1) as Phaser.GameObjects.Text
    if (speedTxt) this.speedBtnText = speedTxt

    const pauseContainer = this.add.container(rx + 146, py)
    pauseContainer.setDepth(41)
    this.pauseBtnBg = this.add.rectangle(0, 0, 28, 26, InkColor.paperDeep, 0.95)
    this.pauseBtnBg.setStrokeStyle(1, InkColor.inkFaint, 0.7)
    this.pauseBtnBg.setInteractive({ useHandCursor: true })
    this.pauseBtnBg.on('pointerover', () => {
      const paused = this.battleSystem?.isBattlePaused()
      this.pauseBtnBg?.setFillStyle(paused ? 0xb53a32 : InkColor.paper, 0.98)
    })
    this.pauseBtnBg.on('pointerout', () => {
      this.refreshPauseIcon(Boolean(this.battleSystem?.isBattlePaused()))
    })
    this.pauseBtnBg.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      this.togglePause()
    })
    this.pauseIconGfx = this.add.graphics()
    pauseContainer.add([this.pauseBtnBg, this.pauseIconGfx])
    this.refreshPauseIcon(false)

    // 暂停与退阵图标之间的细墨竖隔线
    const exitRule = this.add.graphics()
    exitRule.lineStyle(1, InkColor.ink, 0.16)
    exitRule.lineBetween(rx + 168, 10, rx + 168, 34)
    bar.add(exitRule)

    // 退阵退出矢量图标按钮（与静音/暂停严格同宽 28×26；首击变朱砂对勾确认态防误触，再击返回选关）
    this.backConfirmArmed = false
    const backBtn = this.add.container(rx + 190, py)
    backBtn.setDepth(41)
    const backBgRect = this.add.rectangle(0, 0, 28, 26, InkColor.paperDeep, 0.95)
    backBgRect.setStrokeStyle(1, InkColor.inkFaint, 0.7)
    backBgRect.setInteractive({ useHandCursor: true })
    const backIconGfx = this.add.graphics()
    backBtn.add([backBgRect, backIconGfx])

    const applyBackStyle = (hovered: boolean) => {
      backIconGfx.clear()
      if (this.backConfirmArmed) {
        backBgRect.setFillStyle(hovered ? 0xb53a32 : InkColor.cinnabar, 0.96)
        backBgRect.setStrokeStyle(1.1, 0x6e1b15, 0.95)
        // 确认态：宣纸白对勾（✓）
        backIconGfx.lineStyle(2.0, 0xfdfbf7, 0.98)
        backIconGfx.beginPath()
        backIconGfx.moveTo(-5.0, 0.4)
        backIconGfx.lineTo(-1.3, 4.1)
        backIconGfx.lineTo(5.4, -3.9)
        backIconGfx.strokePath()
      } else {
        backBgRect.setFillStyle(hovered ? InkColor.paper : InkColor.paperDeep, 0.95)
        backBgRect.setStrokeStyle(1, hovered ? InkColor.cinnabar : InkColor.inkFaint, hovered ? 0.8 : 0.7)
        // 常态：门框 + 向右离阵箭头（与静音/暂停同等视觉体量）
        const frameCol = InkColor.inkStrong
        const arrowCol = hovered ? InkColor.cinnabar : InkColor.inkStrong
        backIconGfx.lineStyle(1.6, frameCol, 0.9)
        backIconGfx.beginPath()
        backIconGfx.moveTo(0.8, -5.5)
        backIconGfx.lineTo(-5.5, -5.5)
        backIconGfx.lineTo(-5.5, 5.5)
        backIconGfx.lineTo(0.8, 5.5)
        backIconGfx.strokePath()

        backIconGfx.lineStyle(1.65, arrowCol, 0.95)
        backIconGfx.lineBetween(-1.5, 0, 6.2, 0)
        backIconGfx.beginPath()
        backIconGfx.moveTo(3.0, -3.2)
        backIconGfx.lineTo(6.4, 0)
        backIconGfx.lineTo(3.0, 3.2)
        backIconGfx.strokePath()
      }
    }
    applyBackStyle(false)

    let backPressedInside = false
    backBgRect.on('pointerover', () => applyBackStyle(true))
    backBgRect.on('pointerout', () => {
      backPressedInside = false
      backBtn.setScale(1)
      applyBackStyle(false)
    })
    backBgRect.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      backPressedInside = true
      backBtn.setScale(0.95)
    })
    backBgRect.on('pointerup', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      backBtn.setScale(1)
      if (!backPressedInside) return
      backPressedInside = false
      if (this.backConfirmArmed) {
        this.backConfirmTimer?.remove(false)
        this.backConfirmArmed = false
        this.scene.start('LevelSelectScene')
        return
      }
      this.backConfirmArmed = true
      applyBackStyle(true)
      inkToast(this, '再次点击退出图标，确认退阵返回选关', 64)
      this.backConfirmTimer?.remove(false)
      this.backConfirmTimer = this.time.delayedCall(2500, () => {
        this.backConfirmArmed = false
        if (backBgRect.active && backIconGfx.active) {
          applyBackStyle(false)
        }
      })
    })
  }

  /**
   * 绘制顶部音量开关矢量小喇叭图标（静音态加朱砂斜杠）
   */
  private refreshSoundIcon(): void {
    if (!this.soundIconGfx || !this.soundBtnBg) return
    const muted = SoundFX.isMuted()
    this.soundBtnBg.setFillStyle(muted ? 0xe5dfd1 : InkColor.paperDeep, 0.95)
    this.soundBtnBg.setStrokeStyle(1, muted ? InkColor.cinnabar : InkColor.inkFaint, muted ? 0.85 : 0.7)

    const g = this.soundIconGfx
    g.clear()
    const col = muted ? InkColor.inkFaint : InkColor.inkStrong
    g.fillStyle(col, 0.92)
    g.fillRect(-7, -2.5, 3.2, 5)
    g.beginPath()
    g.moveTo(-4, -2.5)
    g.lineTo(0.8, -6)
    g.lineTo(0.8, 6)
    g.lineTo(-4, 2.5)
    g.closePath()
    g.fillPath()
    if (muted) {
      g.lineStyle(1.8, InkColor.cinnabar, 0.95)
      g.lineBetween(2.5, -4, 7.5, 4)
      g.lineBetween(7.5, -4, 2.5, 4)
    } else {
      g.lineStyle(1.3, col, 0.85)
      g.beginPath()
      g.arc(1.5, 0, 3.6, -Math.PI * 0.36, Math.PI * 0.36, false)
      g.strokePath()
      g.beginPath()
      g.arc(1.5, 0, 6.2, -Math.PI * 0.36, Math.PI * 0.36, false)
      g.strokePath()
    }
  }

  /**
   * 统帅 Boss 血条与【五行铁壁】顶部专属战报条（无 Boss 时完全零占位隐藏）
   */
  private createBossHudBar(width: number): void {
    const c = this.add.container(Math.round(width / 2), 62)
    c.setDepth(42)
    c.setVisible(false)

    this.bossHudGfx = this.add.graphics()
    this.bossHudNameText = inkText(this, -172, -7, '', {
      size: 13,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.bossHudHpText = inkText(this, 172, -7, '', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    this.bossHudWeakText = inkText(this, 172, 9, '', {
      size: 12,
      color: InkText.goldDark,
      bold: true,
      originX: 1,
      originY: 0.5
    })

    c.add([this.bossHudGfx, this.bossHudNameText, this.bossHudHpText, this.bossHudWeakText])
    this.bossHudBar = c
  }

  private updateBossHudBar(): void {
    if (!this.bossHudBar || !this.bossHudGfx || !this.bossHudNameText || !this.bossHudHpText || !this.bossHudWeakText) {
      return
    }
    const activeEnemies = this.battleSystem.getState().activeEnemies || []
    const boss = activeEnemies.find((e) => e.type === 'boss' && e.isActive && e.currentHealth > 0)
    if (!boss) {
      if (this.bossHudBar.visible) {
        this.bossHudBar.setVisible(false)
        this.lastBossHudSig = ''
      }
      return
    }

    const hp = Math.max(0, Math.round(boss.currentHealth))
    const maxHp = Math.max(1, Math.round(boss.maxHealth))
    const aegisCur = Math.max(0, Math.round(boss.currentAegisGrids ?? 0))
    const aegisMax = Math.max(0, Math.round(boss.maxAegisGrids ?? 0))
    const isParalyzed = Boolean(boss.aegisParalyzedUntil && Date.now() < boss.aegisParalyzedUntil)
    const sig = `${boss.instanceId}|${hp}/${maxHp}|${aegisCur}/${aegisMax}|${isParalyzed ? 1 : 0}`
    if (sig === this.lastBossHudSig) return
    this.lastBossHudSig = sig

    this.bossHudBar.setVisible(true)
    const rxMap: Record<string, string> = {
      wildfire: '木火·燎原',
      shatter: '金水·碎冰',
      nourish: '水木·滋养',
      magma: '火土·熔岩',
      spikes: '土金·锋芒'
    }
    const weakKey = boss.weaknessReactions?.[0] || ''
    const weakStr = isParalyzed
      ? '铁壁崩碎 · 瘫痪易伤'
      : aegisCur > 0
        ? `弱点：${rxMap[weakKey] || '五行相生'}`
        : '铁壁已破'

    this.bossHudNameText.setText(`统帅 · ${boss.name}`)
    this.bossHudHpText.setText(`${hp} / ${maxHp}`)
    this.bossHudWeakText.setText(weakStr)
    this.bossHudWeakText.setColor(isParalyzed ? InkText.cinnabar : InkText.goldDark)

    const w = 368
    const h = 36
    const g = this.bossHudGfx
    g.clear()
    g.fillStyle(0x18130e, 0.16)
    g.fillRoundedRect(-w / 2 + 2, -h / 2 + 3, w, h, 5)
    g.fillStyle(0xfcf7ed, 0.96)
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
    g.fillStyle(InkColor.cinnabar, 0.94)
    g.fillRoundedRect(-w / 2, -h / 2, w, 2.5, { tl: 5, tr: 5, bl: 0, br: 0 })
    g.lineStyle(1.2, InkColor.cinnabar, 0.72)
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)

    // 血条（左下）
    const barX = -172
    const barY = 5
    const barW = 204
    const barH = 7
    const ratio = Math.max(0, Math.min(1, hp / maxHp))
    g.fillStyle(InkColor.ink, 0.16)
    g.fillRoundedRect(barX, barY, barW, barH, 3)
    if (ratio > 0) {
      g.fillStyle(InkColor.cinnabar, 0.92)
      g.fillRoundedRect(barX, barY, Math.max(3, Math.round(barW * ratio)), barH, 3)
    }

    // 五行铁壁格（置于血条正上方左侧，金盾块逐格可视化）
    if (aegisMax > 0) {
      const pipW = 14
      const pipGap = 3
      const startPipX = Math.round(-172 + this.bossHudNameText.width + 10)
      for (let i = 0; i < aegisMax; i++) {
        const px = startPipX + i * (pipW + pipGap)
        const active = i < aegisCur
        g.fillStyle(active ? 0xc89b3c : 0xd8d1c2, active ? 0.96 : 0.75)
        g.fillRoundedRect(px, -12, pipW, 9, 2)
        g.lineStyle(0.9, active ? 0x734f0e : 0x8a8274, 0.85)
        g.strokeRoundedRect(px, -12, pipW, 9, 2)
      }
    }
  }

  /**
   * 左上角主令台正下方「下波敌情」宣纸浮签（锚定 x=12, y=46，与右上「战功录」左右对称，100% 离开行军路线零遮挡敌军！）
   */
  private createNextWaveIntelTag(): void {
    const container = this.add.container(12, 46)
    container.setDepth(38)

    this.nextWaveIntelBg = this.add.graphics()
    this.nextWaveIntelTitle = inkText(this, 12, 11, '', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.nextWaveIntelSub = inkText(this, 12, 26, '', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const hit = this.add.rectangle(98, 18, 196, 36, 0xffffff, 0.001)
    hit.setInteractive({ useHandCursor: true })
    hit.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      this.toggleNextWavePopover()
    })

    container.add([this.nextWaveIntelBg, this.nextWaveIntelTitle, this.nextWaveIntelSub, hit])
    this.nextWaveIntelContainer = container
    this.updateNextWaveIntelTag()
  }

  /**
   * 刷新左上角「下波敌情」浮签内容（自动标出统帅弱点相生 / 精英威胁 / 五行兵种）
   */
  private updateNextWaveIntelTag(): void {
    if (!this.nextWaveIntelContainer || !this.nextWaveIntelBg || !this.nextWaveIntelTitle || !this.nextWaveIntelSub) return
    const nextWave = this.battleSystem.getNextWaveConfig()
    if (!nextWave) {
      this.nextWaveIntelContainer.setVisible(false)
      return
    }

    const sig = `${nextWave.waveNumber}|${this.isDeploymentPhase ? 1 : 0}|${nextWave.enemies.map(e => `${e.enemyId}:${e.count}`).join(',')}`
    if (sig === this.lastNextWaveIntelSig) return
    this.lastNextWaveIntelSig = sig
    this.nextWaveIntelContainer.setVisible(true)

    const rxNameMap: Record<string, string> = {
      wildfire: '木火·燎原',
      shatter: '金水·碎冰',
      nourish: '水木·滋养',
      magma: '火土·熔岩',
      spikes: '土金·锋芒'
    }

    let bossCfg = null
    let eliteCfg = null
    let totalCount = 0
    const elements = new Set<string>()

    for (const item of nextWave.enemies) {
      totalCount += item.count
      const cfg = getEnemyConfig(item.enemyId)
      if (!cfg) continue
      elements.add(INK_WUXING[cfg.wuXing]?.label || '')
      if (cfg.type === 'boss') bossCfg = cfg
      else if (cfg.type === 'elite') eliteCfg = cfg
    }

    let titleStr = `下波 第${nextWave.waveNumber}波 · ${totalCount}敌`
    let subStr = `五行：${Array.from(elements).filter(Boolean).join('/') || '混编'}`
    let accentCol: number = InkColor.inkStrong
    let titleCol: string = InkText.strong

    if (bossCfg) {
      const weakKey = bossCfg.weaknessReactions?.[0] || ''
      const weakLabel = rxNameMap[weakKey] || '五行相生'
      titleStr = `下波 统帅·${bossCfg.name}`
      subStr = `弱点：${weakLabel}`
      accentCol = InkColor.cinnabar
      titleCol = InkText.cinnabar
    } else if (eliteCfg) {
      titleStr = `下波 精英·${eliteCfg.name.replace(/（.*）/, '')}`
      subStr = `共${totalCount}敌 · ${Array.from(elements).filter(Boolean).join('/')}`
      accentCol = 0xa0782f
      titleCol = '#78520e'
    }

    this.nextWaveIntelTitle.setText(titleStr)
    this.nextWaveIntelTitle.setColor(titleCol)
    this.nextWaveIntelSub.setText(subStr)
    this.nextWaveIntelSub.setColor(bossCfg ? '#78520e' : InkText.wash)

    // 左对齐宽度与上方左上主令台 (196px) 视觉齐整（右侧预留 18px 给矢量下拉标）
    const w = Math.max(196, Math.round(Math.max(this.nextWaveIntelTitle.width, this.nextWaveIntelSub.width) + 34))
    const h = 36
    const g = this.nextWaveIntelBg
    g.clear()
    g.fillStyle(0x1a1410, 0.12)
    g.fillRoundedRect(2, 3, w, h, 5)
    g.fillStyle(bossCfg ? 0xfff8f2 : 0xfaf5ea, 0.94)
    g.fillRoundedRect(0, 0, w, h, 5)
    g.fillStyle(accentCol, 0.92)
    g.fillRoundedRect(0, 0, 3.5, h, { tl: 5, tr: 0, bl: 5, br: 0 })
    g.lineStyle(1, accentCol, bossCfg ? 0.65 : 0.35)
    g.strokeRoundedRect(0, 0, w, h, 5)

    // 右侧矢量水墨展开折角（直观提示点击可查下波敌军详情，不再误触发波）
    const cx = w - 13
    const cy = Math.round(h / 2)
    g.lineStyle(1.4, accentCol, 0.72)
    g.beginPath()
    g.moveTo(cx - 3.5, cy - 1.5)
    g.lineTo(cx, cy + 2.5)
    g.lineTo(cx + 3.5, cy - 1.5)
    g.strokePath()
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
   * 刷新唯一主视野帅营生命（左上主令台朱盾与血条）并联动右侧大汉辕门场景战损烽烟（不再重复绘制第二条血条）
   */
  private refreshBaseHealthBar(hp: number, maxHp: number): void {
    const sig = `${hp}/${maxHp}`
    if (sig === this.lastBaseHealthSig) return
    this.lastBaseHealthSig = sig

    const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0))
    const isCritical = ratio <= 0.25
    this.pathRenderer?.setBaseHealthRatio(ratio)

    const fillCol = ratio > 0.5 ? 0x5f7a4a : ratio > 0.25 ? 0xb5832d : InkColor.cinnabar

    if (this.topHpText) {
      this.topHpText.setText(`${hp}/${maxHp}`)
      this.topHpText.setColor(isCritical ? InkText.cinnabar : InkText.strong)
    }
    if (this.topHpBarGfx) {
      const tg = this.topHpBarGfx
      tg.clear()
      const tx = 28
      const ty = 21
      tg.fillStyle(0x9e2b25, 0.95)
      tg.beginPath()
      tg.moveTo(tx, ty - 7)
      tg.lineTo(tx + 6, ty - 4.5)
      tg.lineTo(tx + 5.4, ty + 1.8)
      tg.lineTo(tx, ty + 7.2)
      tg.lineTo(tx - 5.4, ty + 1.8)
      tg.lineTo(tx - 6, ty - 4.5)
      tg.closePath()
      tg.fillPath()
      tg.lineStyle(1, 0xd4af37, 0.92)
      tg.strokePath()
      const tbX = 42
      const tbY = 29
      const tbW = 54
      const tbH = 4
      tg.fillStyle(InkColor.ink, 0.18)
      tg.fillRoundedRect(tbX, tbY, tbW, tbH, 2)
      if (ratio > 0) {
        tg.fillStyle(fillCol, 0.96)
        tg.fillRoundedRect(tbX, tbY, Math.max(3, Math.round(tbW * ratio)), tbH, 2)
      }
    }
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

    pushInkModal()
    this.pauseModalTracked = true

    const c = this.add.container(0, 0)
    c.setDepth(82)

    const mask = this.add.rectangle(width / 2, height / 2, width, height, 0x100d0a, 0.56)
    mask.setInteractive()
    mask.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
    })
    mask.on('pointerup', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
    })
    c.add(mask)

    const panelW = 356
    const panelH = 292
    const px = Math.round(width / 2 - panelW / 2)
    const py = Math.round(height / 2 - panelH / 2)
    const cx = Math.round(width / 2)

    const box = this.add.graphics()
    box.fillStyle(0x18130e, 0.28)
    box.fillRoundedRect(px + 3, py + 5, panelW, panelH, 8)
    box.fillStyle(InkColor.paper, 0.99)
    box.fillRoundedRect(px, py, panelW, panelH, 8)
    box.fillStyle(InkColor.cinnabar, 0.94)
    box.fillRoundedRect(px, py, panelW, 4, { tl: 8, tr: 8, bl: 0, br: 0 })
    box.lineStyle(1.8, InkColor.inkStrong, 0.85)
    box.strokeRoundedRect(px, py, panelW, panelH, 8)
    drawCornerBrackets(box, px + 7, py + 7, panelW - 14, panelH - 14, 9, InkColor.inkFaint, 0.4)
    box.lineStyle(1, InkColor.inkFaint, 0.22)
    box.lineBetween(px + 22, py + 62, px + panelW - 22, py + 62)
    c.add(box)

    const title = inkText(this, cx, py + 32, '战局休整 · 暂停中', {
      size: 22,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const subTip = inkText(this, cx, py + 50, '按 ESC 或 SPACE 可快速恢复战局', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    c.add([title, subTip])

    // 主行动钮：继续战斗（朱砂强焦点）
    const resumeBtn = createInkButton(this, cx, py + 98, 260, 40, '◆ 继续战斗 ◆', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb53a32,
      textColor: '#fbf7ee',
      fontSize: 15,
      stroke: 0xd4af37,
      onClick: () => this.togglePause()
    })

    // 次级操作第一排：音效开关 | 五行经纬速查
    const soundLabel = () => (SoundFX.isMuted() ? '音效：已静音' : '音效：已开启')
    const soundBtn = createInkButton(this, cx - 68, py + 150, 124, 34, soundLabel(), {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.strong,
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: () => {
        const nowMuted = SoundFX.toggleMuted()
        const txt = soundBtn.getAt(1) as Phaser.GameObjects.Text
        txt?.setText(soundLabel())
        this.refreshSoundIcon()
        if (!nowMuted) SoundFX.bowSnap(0.2)
      }
    })
    const guideBtn = createInkButton(this, cx + 68, py + 150, 124, 34, '五行经纬', {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.strong,
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: () => {
        this.openMechanicsModal()
      }
    })

    // 次级操作第二排：重开本关 | 返回选关
    const retryBtn = createInkButton(this, cx - 68, py + 196, 124, 34, '重开本关', {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.cinnabar,
      fontSize: 13,
      stroke: InkColor.cinnabar,
      onClick: () => {
        this.hidePauseOverlay()
        this.scene.restart({ levelId: this.levelId, startWave: this.startWave })
      }
    })
    const exitBtn = createInkButton(this, cx + 68, py + 196, 124, 34, '返回选关', {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.ink,
      fontSize: 13,
      stroke: InkColor.inkFaint,
      onClick: () => {
        this.hidePauseOverlay()
        this.scene.start('LevelSelectScene')
      }
    })

    // 底部返回主菜单轻链接
    const homeBtn = createInkButton(this, cx, py + 248, 150, 30, '返回主标题', {
      fill: 0xf1ece0,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.faint,
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => {
        this.hidePauseOverlay()
        this.scene.start('TitleScene')
      }
    })

    c.add([resumeBtn, soundBtn, guideBtn, retryBtn, exitBtn, homeBtn])
    this.pauseOverlay = c
  }

  private hidePauseOverlay(): void {
    if (this.pauseModalTracked) {
      this.pauseModalTracked = false
      popInkModal()
    }
    if (this.pauseOverlay) {
      this.pauseOverlay.destroy()
      this.pauseOverlay = null
    }
  }

  /**
   * 开启军师锦囊三选一弹窗（保留进入前的手动暂停态）
   */
  private openAugmentModal(): void {
    if (this.augmentModal || this.isBattleEnding) return
    const wasPaused = this.battleSystem.isBattlePaused()
    if (!wasPaused) {
      this.battleSystem.setPaused(true)
    }

    const deployedHeroIds = this.battleSystem.getDeployedHeroIds()
    const deployedWuXing = this.battleSystem.getDeployedWuXing()
    const drawHeroIds = deployedHeroIds.length > 0 ? deployedHeroIds : this.battleSystem.getUnlockedHeroIds()
    const drawWuXing = deployedWuXing.length > 0 ? deployedWuXing : this.battleSystem.getUnlockedWuXing()

    this.augmentModal = new AugmentSelectModal(
      this,
      this.battleSystem.getAugmentManager(),
      drawHeroIds,
      drawWuXing,
      (selected) => {
        this.augmentModal = null
        if (!wasPaused && !this.pauseOverlay) {
          this.battleSystem.setPaused(false)
        }
        this.energyGaugeBar.updateProgress()
        this.stratagemRelicBar?.refresh(true)
        inkToast(this, `【获锦囊】${selected.name}：${selected.subtitle || ''}`, 90)
      },
      () => {
        this.augmentModal = null
        if (!wasPaused && !this.pauseOverlay) {
          this.battleSystem.setPaused(false)
        }
        this.energyGaugeBar.updateProgress()
      },
      {
        tacticalContext: this.battleSystem.getTacticalDraftContext()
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

    // 顶部统一唤波印钮在布阵期展示「◆ 击鼓出师 ◆」，开战后原地切为「击鼓 +8」
    if (this.earlyWaveBtn) {
      this.earlyWaveBtn.setVisible(true)
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      if (earlyWaveTxt) {
        earlyWaveTxt.setText('◆ 击鼓出师 ◆')
      }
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

    // 开战瞬间自动收起布阵期遗留的射程圈、战术浮笺、敌情侦察笺与网格，保持交火画心通透
    this.hideRange()
    this.hideUnitInfo()
    this.closeNextWavePopover()
    this.deploymentZoneRenderer.setGridVisible(false)

    // 正式开启战斗与出兵
    this.battleSystem.startBattle()

    // 顶部唤波印钮切为「击鼓 +8」并根据波次节奏控制显隐
    if (this.earlyWaveBtn) {
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      if (earlyWaveTxt) {
        earlyWaveTxt.setText('击鼓 +8')
      }
      this.earlyWaveBtn.setVisible(this.battleSystem.canCallNextWaveEarly())
    }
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
    // 战功录置于右上角右对齐，彻底避让第 1~5 关左侧敌军入口主道与下波敌情签
    this.damageStatsPanel = new BattleDamageStatsPanel(this, width - 12, 46, 'right')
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
   * 底部居中悬浮 V3 纯兵员手卷 Dock（五虎上将 5 卡 | 水墨竖隔线 | 亲卫四营 4 卡，无退阵/出师杂钮）
   */
  private createDeployDock(width: number, height: number): void {
    this.dockHeight = 76
    this.isDockCollapsed = false
    const dockW = 772
    const dockX = Math.round(width / 2)
    const dockY = Math.round(height - this.dockHeight / 2 - 4)

    this.deployDock = this.add.container(0, 0)
    this.deployDock.setDepth(41)

    // 1. 悬浮 V3 宋明手卷底衬（柔影 + 澄心宣纸 + 乌木卷轴杆与鎏金玉轴头）
    const scrollG = this.add.graphics()
    scrollG.fillStyle(InkColor.inkStrong, 0.14)
    scrollG.fillRoundedRect(dockX - dockW / 2 + 3, dockY - this.dockHeight / 2 + 4, dockW, this.dockHeight, 6)
    scrollG.fillStyle(0xf8f3e8, 0.95)
    scrollG.fillRoundedRect(dockX - dockW / 2, dockY - this.dockHeight / 2, dockW, this.dockHeight, 6)
    scrollG.lineStyle(1.4, InkColor.ink, 0.68)
    scrollG.strokeRoundedRect(dockX - dockW / 2, dockY - this.dockHeight / 2, dockW, this.dockHeight, 6)
    scrollG.lineStyle(0.8, InkColor.inkFaint, 0.28)
    scrollG.strokeRoundedRect(dockX - dockW / 2 + 4, dockY - this.dockHeight / 2 + 4, dockW - 8, this.dockHeight - 8, 4)

    const leftRollerX = dockX - dockW / 2 - 5
    const rightRollerX = dockX + dockW / 2 - 3
    scrollG.fillStyle(0x2f241f, 0.96)
    scrollG.fillRoundedRect(leftRollerX, dockY - this.dockHeight / 2 - 2, 7, this.dockHeight + 4, 3)
    scrollG.fillRoundedRect(rightRollerX, dockY - this.dockHeight / 2 - 2, 7, this.dockHeight + 4, 3)
    scrollG.fillStyle(0xc89b3c, 0.96)
    scrollG.fillRect(leftRollerX + 1, dockY - this.dockHeight / 2 - 5, 5, 3)
    scrollG.fillRect(leftRollerX + 1, dockY + this.dockHeight / 2 + 2, 5, 3)
    scrollG.fillRect(rightRollerX + 1, dockY - this.dockHeight / 2 - 5, 5, 3)
    scrollG.fillRect(rightRollerX + 1, dockY + this.dockHeight / 2 + 2, 5, 3)

    // 五虎上将与亲卫四营之间的细墨竖隔线 + 朱金菱点
    const dividerX = dockX + 62
    scrollG.lineStyle(1.1, InkColor.ink, 0.26)
    scrollG.lineBetween(dividerX, dockY - 25, dividerX, dockY + 25)
    scrollG.fillStyle(0xc89b3c, 0.85)
    scrollG.fillPoints(
      [
        { x: dividerX, y: dockY - 3.5 },
        { x: dividerX + 3, y: dockY },
        { x: dividerX, y: dockY + 3.5 },
        { x: dividerX - 3, y: dockY }
      ],
      true
    )
    this.deployDock.add(scrollG)

    const hitBg = this.add.rectangle(dockX, dockY, dockW, this.dockHeight, 0xffffff, 0.001)
    hitBg.setInteractive()
    hitBg.on('pointerover', () => {
      if (!this.isDockCollapsed) this.deployDock.setAlpha(1)
    })
    hitBg.on('pointerout', () => {
      if (!this.isDockCollapsed && !this.isDeploymentPhase) this.deployDock.setAlpha(0.88)
    })
    this.deployDock.add(hitBg)

    // 2. 五虎上将 V3 专属将卡（宽敞 78×60 卡片，22px 对称边距，支持拖拽上阵与已上阵点击临阵升阶）
    const saveManager = SaveManager.getInstance()
    const heroes = Array.from(saveManager.loadHeroes().values())
    const dockLeft = dockX - dockW / 2

    let heroX = dockLeft + 22 + 39
    for (const hero of heroes) {
      this.addDockHero(hero, heroX, dockY)
      heroX += 84
    }

    // 3. 亲卫四营 V3 战术兵种卡（68×60 卡片：枪·横扫 / 刀·护主 / 弓·斩杀 / 骑·机动，上限 6 队）
    let troopX = dividerX + 12 + 34
    for (const troop of troops) {
      this.addDockTroop(troop, troopX, dockY)
      troopX += 74
    }

    // 在阵五虎可升阶柔和鎏金呼吸框叠加层
    this.dockPromoPulseGfx = this.add.graphics()
    this.deployDock.add(this.dockPromoPulseGfx)

    // 4. 与卷轴顶边无缝融合的居中「藏卷」拉耳 + 亲卫四营上方「亲卫 X/6」肩标
    const tabY = height - this.dockHeight - 13
    const tabContainer = this.add.container(Math.round(dockX), Math.round(tabY))
    tabContainer.setDepth(42)
    this.dockToggleBgGfx = this.add.graphics()
    const tabHit = this.add.rectangle(0, 0, 62, 20, 0x000000, 0)
    tabHit.setInteractive({ useHandCursor: true })
    this.dockToggleText = inkText(this, 6, 1, '藏卷', {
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

    // 亲卫编制计数肩标（居于亲卫四营正上方，实时显示 亲卫 0/6）
    const capContainer = this.add.container(Math.round(dockX + 219), Math.round(tabY))
    capContainer.setDepth(42)
    this.dockTroopCapBg = this.add.graphics()
    this.dockTroopCapText = inkText(this, 0, 1, `亲卫 0/${BattleSystem.MAX_DEPLOYED_TROOPS}`, {
      size: 12,
      color: InkText.wash,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    capContainer.add([this.dockTroopCapBg, this.dockTroopCapText])
    this.dockTroopCapBadge = capContainer

    // 首帧即时渲染全部将卡、亲卫卡与编制肩标，杜绝首帧空白
    this.updateDockState()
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

    // 矢量水墨折角箭头（清晰锐利，告别楷体微小三角发虚）
    const cx = -15
    const cy = 0.5
    g.lineStyle(1.5, hovered ? InkColor.inkStrong : InkColor.ink, hovered ? 0.92 : 0.72)
    g.beginPath()
    if (this.isDockCollapsed) {
      g.moveTo(cx - 3.5, cy + 2)
      g.lineTo(cx, cy - 2)
      g.lineTo(cx + 3.5, cy + 2)
    } else {
      g.moveTo(cx - 3.5, cy - 2)
      g.lineTo(cx, cy + 2)
      g.lineTo(cx + 3.5, cy - 2)
    }
    g.strokePath()
  }

  /**
   * 一键收起/展开底部纯兵员卷轴
   */
  private toggleDeployDockCollapse(): void {
    const height = this.cameras.main.height
    this.isDockCollapsed = !this.isDockCollapsed
    const targetDockY = this.isDockCollapsed ? this.dockHeight + 10 : 0
    const targetTabY = this.isDockCollapsed ? height - 10 : height - this.dockHeight - 13

    this.tweens.add({
      targets: this.deployDock,
      y: targetDockY,
      alpha: this.isDockCollapsed ? 0.15 : (this.isDeploymentPhase ? 1 : 0.88),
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
    if (this.dockTroopCapBadge) {
      this.tweens.add({
        targets: this.dockTroopCapBadge,
        y: targetTabY,
        alpha: this.isDockCollapsed ? 0 : 1,
        duration: 200,
        ease: 'Cubic.easeOut'
      })
    }
    this.dockToggleText?.setText(this.isDockCollapsed ? '展卷' : '藏卷')
    this.drawDockToggleTab(false)
  }

  private addDockHero(hero: Hero, x: number, y: number): void {
    const imageKey = this.getHeroImageKey(hero.id)
    if (!this.textures.exists(imageKey)) return

    const cardW = 78
    const cardH = 60
    const wx = INK_WUXING[hero.wuXing]
    const rx = Math.round(x)
    const ry = Math.round(y)

    const cardBg = this.add.graphics()
    this.deployDock.add(cardBg)

    // 左上角微型五行方印（一眼区分木/土/水/火/金）
    const sealG = this.add.graphics()
    sealG.fillStyle(wx.border, 0.92)
    sealG.fillRoundedRect(rx - cardW / 2 + 4, ry - cardH / 2 + 6, 15, 15, 2)
    this.deployDock.add(sealG)

    const sealTxt = inkText(this, rx - cardW / 2 + 11.5, ry - cardH / 2 + 13.5, wx.label, {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.deployDock.add(sealTxt)

    // 右上角在阵/阶位微章
    const rankBadgeText = inkText(this, rx + cardW / 2 - 11, ry - cardH / 2 + 13, '阵', {
      size: 12,
      color: wx.text,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    rankBadgeText.setVisible(false)
    this.deployDock.add(rankBadgeText)

    const heroImage = this.add.image(rx + 2, ry - 11, imageKey)
    heroImage.setDisplaySize(32, 32)
    this.deployDock.add(heroImage)

    const nameText = inkText(this, rx, ry + 10, hero.name, {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const effectiveCost = this.battleSystem.getEffectiveHeroDeploymentCost(hero)
    const costText = inkText(this, rx, ry + 23, `粮${effectiveCost}`, {
      size: 12,
      color: '#78520e',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.deployDock.add(nameText)
    this.deployDock.add(costText)

    // 整卡交互热区：未解锁提示破关卷次；未上阵拖动部署；已上阵点击直接临阵升阶！
    const cardHit = this.add.rectangle(rx, ry, cardW, cardH, 0xffffff, 0.001)
    cardHit.setInteractive({ useHandCursor: true })
    cardHit.on('pointerover', () => {
      if (hero.isUnlocked) heroImage.setScale(heroImage.scaleX * 1.08)
    })
    cardHit.on('pointerout', () => heroImage.setDisplaySize(32, 32))
    cardHit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!hero.isUnlocked) {
        const cond = getHeroUnlockCondition(hero.id)
        inkToast(this, cond ? `【${hero.name}】${cond.unlockDesc}` : `【${hero.name}】尚未拜入帐下`, 96)
        SoundFX.bowSnap(0.18)
        return
      }
      if (this.battleSystem.isHeroDeployed(hero.id)) {
        this.handlePromoteHero(hero.id)
        return
      }
      this.beginDrag({ kind: 'hero', hero }, pointer)
    })
    this.deployDock.add(cardHit)

    this.dockHeroItems.set(hero.id, {
      hero,
      cardBg,
      cardX: rx,
      cardY: ry,
      cardW,
      cardH,
      image: heroImage,
      nameText,
      costText,
      rankBadgeText,
      lastStateSig: ''
    })
  }

  private addDockTroop(troop: TroopConfig, x: number, y: number): void {
    const textureKey = this.getTroopTextureKey(troop.type)
    const cardW = 68
    const cardH = 60
    const rx = Math.round(x)
    const ry = Math.round(y)

    const cardBg = this.add.graphics()
    this.deployDock.add(cardBg)

    const troopIcon = this.add.image(rx, ry - 12, textureKey)
    troopIcon.setDisplaySize(28, 28)
    this.deployDock.add(troopIcon)

    const labelStr = troop.roleTag ? `${troop.displayChar}·${troop.roleTag}` : troop.name
    const nameText = inkText(this, rx, ry + 10, labelStr, {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const costText = inkText(this, rx, ry + 23, `粮${troop.deploymentCost}`, {
      size: 12,
      color: '#78520e',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.deployDock.add(nameText)
    this.deployDock.add(costText)

    const cardHit = this.add.rectangle(rx, ry, cardW, cardH, 0xffffff, 0.001)
    cardHit.setInteractive({ useHandCursor: true })
    cardHit.on('pointerover', () => troopIcon.setDisplaySize(31, 31))
    cardHit.on('pointerout', () => troopIcon.setDisplaySize(28, 28))
    cardHit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.beginDrag({ kind: 'troop', troop }, pointer)
    })
    this.deployDock.add(cardHit)

    this.dockTroopItems.set(troop.id, {
      troop,
      cardBg,
      cardX: rx,
      cardY: ry,
      cardW,
      cardH,
      icon: troopIcon,
      nameText,
      costText,
      lastStateSig: ''
    })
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

    // 第 15 波通关抉择：百战无尽已解封或破关卷五时弹出【凯旋班师 vs 乘胜北伐】，否则直接凯旋结算解锁下一卷与新虎将
    this.battleSystem.onCampaignWave15Choice(() => {
      const endlessReady =
        SaveManager.getInstance().isEndlessUnlocked() || this.levelId === 'chapter1_level5'
      if (!endlessReady) {
        this.battleSystem.confirmCampaignVictory()
        return
      }
      this.showCampaignWave15ChoiceModal()
    })

    this.battleSystem.onBattleEnd((result) => {
      if (this.isBattleEnding) return
      this.isBattleEnding = true
      this.abortActiveDrag()
      // 锁止 1000ms 战局收束期交互，避免误触退出或弹窗
      const w = this.cameras.main.width
      const h = this.cameras.main.height
      const lockMask = this.add.rectangle(w / 2, h / 2, w, h, 0x100d0a, 0.22)
      lockMask.setDepth(90)
      lockMask.setInteractive()
      lockMask.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
        ev?.stopPropagation?.()
      })
      this.time.delayedCall(900, () => {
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
   * 弹出第 15 波关底统帅击败后的水墨抉择（V3 双卡对比决策版）：
   * [◆ 凯旋班师 ◆] 或 [◆ 乘胜北伐 (Wave 16+) ◆]
   */
  private showCampaignWave15ChoiceModal(): void {
    if (this.wave15ChoiceModal) {
      this.wave15ChoiceModal.destroy()
      this.wave15ChoiceModal = null
    }

    const width = this.cameras.main.width
    const height = this.cameras.main.height
    const mapMeta = getBattlefieldMapMeta(this.levelId)

    const modal = this.add.container(0, 0)
    modal.setDepth(84)

    const mask = this.add.rectangle(width / 2, height / 2, width, height, 0x0d0a07, 0.62)
    mask.setInteractive()
    modal.add(mask)

    const cardW = 584
    const cardH = 322
    const cardX = Math.round(width / 2 - cardW / 2)
    const cardY = Math.round(height / 2 - cardH / 2)
    const cx = Math.round(width / 2)

    const box = this.add.graphics()
    box.fillStyle(0xfcf9f2, 0.99)
    box.fillRoundedRect(cardX, cardY, cardW, cardH, 8)
    box.lineStyle(1.8, InkColor.cinnabar, 0.88)
    box.strokeRoundedRect(cardX, cardY, cardW, cardH, 8)
    box.fillStyle(InkColor.cinnabar, 0.96)
    box.fillRoundedRect(cardX, cardY, cardW, 4, { tl: 8, tr: 8, bl: 0, br: 0 })
    drawCornerBrackets(box, cardX + 7, cardY + 7, cardW - 14, cardH - 14, 9, InkColor.cinnabar, 0.3)
    box.lineStyle(1, InkColor.inkFaint, 0.24)
    box.lineBetween(cardX + 22, cardY + 78, cardX + cardW - 22, cardY + 78)
    modal.add(box)

    // 卷首居中方印 + 大题
    const titleY = cardY + 32
    const title = inkText(this, 0, titleY, '十五波主帅授首 · 大捷', {
      size: 22,
      variant: 'calligraphy',
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const headerW = 28 + 10 + title.width
    const headerStartX = Math.round(cx - headerW / 2)
    box.fillStyle(InkColor.cinnabar, 0.96)
    box.fillRoundedRect(headerStartX, titleY - 14, 28, 28, 4)
    box.lineStyle(0.9, 0xf8f3e6, 0.68)
    box.strokeRoundedRect(headerStartX + 2, titleY - 12, 24, 24, 3)
    const sealTxt = inkText(this, headerStartX + 14, titleY, '捷', {
      size: 16,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    title.setX(headerStartX + 38)

    const subStr = mapMeta
      ? `${mapMeta.scrollTitle} · 镇守主帅【${mapMeta.guardianBossName}】已伏诛`
      : '本卷镇守主帅已伏诛 · 请主公抉择大军去向'
    const subPillG = this.add.graphics()
    const subTxt = inkText(this, cx, cardY + 60, subStr, {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const subPillW = Math.round(subTxt.width + 22)
    subPillG.fillStyle(0xf3ede0, 0.96)
    subPillG.fillRoundedRect(cx - Math.round(subPillW / 2), cardY + 50, subPillW, 20, 4)
    modal.add([sealTxt, title, subPillG, subTxt])

    // 左右双卡对比抉择
    const optY = cardY + 90
    const optW = 260
    const optH = 212
    const optGap = 16
    const leftX = cardX + 24
    const rightX = leftX + optW + optGap

    const renderOptionCard = (cfg: {
      x: number
      bgFill: number
      borderColor: number
      borderAlpha: number
      stripeColor: number
      title: string
      titleColor: string
      chips: Array<{ label: string; fill: number; color: string }>
      desc: string
      btnLabel: string
      btnFill: number
      btnHover: number
      btnStroke: number
      onConfirm: () => void
    }) => {
      const ox = cfg.x
      const ocx = Math.round(ox + optW / 2)
      const g = this.add.graphics()
      g.fillStyle(cfg.bgFill, 0.99)
      g.fillRoundedRect(ox, optY, optW, optH, 6)
      g.lineStyle(1.3, cfg.borderColor, cfg.borderAlpha)
      g.strokeRoundedRect(ox, optY, optW, optH, 6)
      g.fillStyle(cfg.stripeColor, 0.95)
      g.fillRoundedRect(ox, optY, optW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
      modal.add(g)

      const tTxt = inkText(this, ocx, optY + 24, cfg.title, {
        size: 15,
        color: cfg.titleColor,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      modal.add(tTxt)

      // 2 个语义亮点胶囊
      const chipW = 112
      const chipGap = 8
      const chipStartX = ocx - chipW - Math.round(chipGap / 2)
      cfg.chips.forEach((chip, i) => {
        const chx = chipStartX + i * (chipW + chipGap)
        g.fillStyle(chip.fill, 0.96)
        g.fillRoundedRect(chx, optY + 41, chipW, 22, 4)
        const cTxt = inkText(this, chx + Math.round(chipW / 2), optY + 52, chip.label, {
          size: 12,
          color: chip.color,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        modal.add(cTxt)
      })

      const dTxt = inkText(this, ox + 16, optY + 76, cfg.desc, {
        size: 12,
        color: '#383228',
        wrapWidth: optW - 32,
        lineSpacing: 4,
        originX: 0,
        originY: 0
      })
      modal.add(dTxt)

      const btn = createInkButton(this, ocx, optY + 176, 224, 38, cfg.btnLabel, {
        fill: cfg.btnFill,
        hoverFill: cfg.btnHover,
        textColor: '#fbf7ee',
        fontSize: 14,
        stroke: cfg.btnStroke,
        onClick: cfg.onConfirm
      })
      modal.add(btn)
    }

    renderOptionCard({
      x: leftX,
      bgFill: 0xf6f2e8,
      borderColor: InkColor.inkFaint,
      borderAlpha: 0.58,
      stripeColor: InkColor.inkStrong,
      title: '凯旋班师 · 落袋为安',
      titleColor: '#1f1b16',
      chips: [
        { label: '全额战役封赏', fill: 0xebe4d4, color: '#1f1b16' },
        { label: '必得宿命主材', fill: 0xf6ece8, color: InkText.cinnabar }
      ],
      desc: `即刻结算本卷全部战利、武将功勋与${mapMeta ? `【${mapMeta.divineMaterialName}】` : '宿命神兵主材'}，稳妥班师回朝。`,
      btnLabel: '◆ 凯旋班师 ◆',
      btnFill: InkColor.inkStrong,
      btnHover: InkColor.ink,
      btnStroke: InkColor.inkStrong,
      onConfirm: () => {
        modal.destroy()
        this.wave15ChoiceModal = null
        this.battleSystem.confirmCampaignVictory()
      }
    })

    renderOptionCard({
      x: rightX,
      bgFill: 0xfffaf2,
      borderColor: InkColor.cinnabar,
      borderAlpha: 0.82,
      stripeColor: InkColor.cinnabar,
      title: '乘胜北伐 · 第 16 波+',
      titleColor: InkText.cinnabar,
      chips: [
        { label: '保留当前全阵', fill: 0xf4ecd8, color: '#78520e' },
        { label: '灵石保底跃升', fill: 0xf6ece8, color: InkText.cinnabar }
      ],
      desc: '携现有五将与锦囊构筑无缝直入无尽烽火；推进波次愈深，掉落灵石词条保底分位愈高。',
      btnLabel: '◆ 乘胜北伐 ◆',
      btnFill: InkColor.cinnabar,
      btnHover: 0xb53a32,
      btnStroke: InkColor.cinnabar,
      onConfirm: () => {
        modal.destroy()
        this.wave15ChoiceModal = null
        inkToast(this, '大军北伐 · 踏入第 16 波无尽烽火', 96)
        this.battleSystem.continueToEndlessNorthExpedition()
      }
    })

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

    // 1.5 已部署刀兵【护主战意】120px 淡金协同微丝（一眼确认护主增益生效）
    const activeDragTroopId = this.unitDrag?.dragging && this.unitDrag.kind === 'troop'
      ? this.unitDrag.instanceId
      : null
    const deployedTroops = this.battleSystem.getDeployedTroopEntities()
    for (const tr of deployedTroops) {
      if (tr.getTroopData().type !== 'swordsman') continue
      if (tr.getDeployedData().instanceId === activeDragTroopId) continue
      let nearestHero: HeroEntity | null = null
      let bestDist = 120
      for (const h of heroes) {
        if (h.getDeployedData().instanceId === activeDragInstanceId) continue
        const d = Phaser.Math.Distance.Between(tr.x, tr.y, h.x, h.y)
        if (d <= bestDist) {
          bestDist = d
          nearestHero = h
        }
      }
      if (nearestHero) {
        const steps = 8
        this.leylineGraphics.lineStyle(1.3, 0xb8862b, 0.56)
        for (let s = 0; s < steps; s += 2) {
          const t0 = s / steps
          const t1 = Math.min(1, (s + 1) / steps)
          this.leylineGraphics.lineBetween(
            tr.x + (nearestHero.x - tr.x) * t0,
            tr.y + (nearestHero.y - tr.y) * t0,
            tr.x + (nearestHero.x - tr.x) * t1,
            tr.y + (nearestHero.y - tr.y) * t1
          )
        }
        const mx = (tr.x + nearestHero.x) / 2
        const my = (tr.y + nearestHero.y) / 2
        this.leylineGraphics.fillStyle(0xf8f3e8, 0.92)
        this.leylineGraphics.fillCircle(mx, my, 3.2)
        this.leylineGraphics.lineStyle(1.1, 0xb8862b, 0.82)
        this.leylineGraphics.strokeCircle(mx, my, 3.2)
      }
    }

    // 2. 拖拽亲卫四营时：实时绘制角色射程圈 + 刀兵 120px 护主协同连线 / 骑兵战中驰援提示
    let dragTroop: TroopConfig | null = null
    let dragTroopX = 0
    let dragTroopY = 0
    let isRepositioningTroop = false

    if (this.dragPayload?.kind === 'troop' && this.dragGhost && this.dragGhost.visible) {
      dragTroop = this.dragPayload.troop
      const cell = cellAt(this.dragGhost.x, this.dragGhost.y)
      const pt = cell ? cellCenter(cell) : { x: this.dragGhost.x, y: this.dragGhost.y }
      dragTroopX = pt.x
      dragTroopY = pt.y
    } else if (this.unitDrag?.dragging && this.unitDrag.kind === 'troop' && this.unitDrag.unit instanceof TroopEntity) {
      dragTroop = this.unitDrag.unit.getTroopData()
      const cell = cellAt(this.unitDrag.unit.x, this.unitDrag.unit.y)
      const pt = cell ? cellCenter(cell) : { x: this.unitDrag.unit.x, y: this.unitDrag.unit.y }
      dragTroopX = pt.x
      dragTroopY = pt.y
      isRepositioningTroop = true
    }

    if (dragTroop && dragTroopY < this.cameras.main.height - this.dockHeight) {
      const roleColorMap: Record<string, number> = {
        spearman: 0x2c5368,
        swordsman: 0x9c6e22,
        archer: 0x346342,
        cavalry: 0x8e2d24
      }
      const roleCol = roleColorMap[dragTroop.type] ?? InkColor.ink
      this.leylineGraphics.fillStyle(roleCol, 0.06)
      this.leylineGraphics.fillCircle(dragTroopX, dragTroopY, dragTroop.attackRange)
      this.leylineGraphics.lineStyle(1.4, roleCol, 0.52)
      this.leylineGraphics.strokeCircle(dragTroopX, dragTroopY, dragTroop.attackRange)

      let badgeMsg: string | null = null
      let badgeAnchorX = dragTroopX
      let badgeAnchorY = dragTroopY - 28

      if (dragTroop.type === 'swordsman') {
        // 刀兵 120px 护主协同虚线圈
        const segs = 28
        const stepA = (Math.PI * 2) / segs
        this.leylineGraphics.lineStyle(1.2, 0xb8862b, 0.45)
        for (let i = 0; i < segs; i += 2) {
          this.leylineGraphics.beginPath()
          this.leylineGraphics.arc(dragTroopX, dragTroopY, 120, i * stepA, (i + 1) * stepA, false)
          this.leylineGraphics.strokePath()
        }
        let guardedHero: HeroEntity | null = null
        let bestD = 120
        for (const h of heroes) {
          const d = Phaser.Math.Distance.Between(dragTroopX, dragTroopY, h.x, h.y)
          if (d <= bestD) {
            bestD = d
            guardedHero = h
          }
        }
        if (guardedHero) {
          this.leylineGraphics.lineStyle(2.2, 0xc89b3c, 0.88)
          this.leylineGraphics.lineBetween(dragTroopX, dragTroopY, guardedHero.x, guardedHero.y)
          badgeMsg = `【护主】${guardedHero.getHeroData().name} · 攻+35% 速+30%`
          badgeAnchorX = Math.round((dragTroopX + guardedHero.x) / 2)
          badgeAnchorY = Math.round((dragTroopY + guardedHero.y) / 2 - 16)
        }
      } else if (dragTroop.type === 'cavalry' && isRepositioningTroop && !this.battleSystem.canRepositionUnits()) {
        badgeMsg = '【驰援】换格落位触发 3s 冲锋 +45%速'
      }

      if (badgeMsg && this.leylinePreviewBadge && this.leylinePreviewText && this.leylinePreviewBg) {
        this.leylinePreviewText.setText(badgeMsg)
        const badgeW = Math.max(156, Math.round(this.leylinePreviewText.width + 20))
        this.leylinePreviewBg.setSize(badgeW, 22)
        const viewW = this.cameras.main.width
        const viewH = this.cameras.main.height
        const mx = Phaser.Math.Clamp(badgeAnchorX, Math.ceil(badgeW / 2) + 10, viewW - Math.ceil(badgeW / 2) - 10)
        const my = Phaser.Math.Clamp(badgeAnchorY, 56, viewH - this.dockHeight - 20)
        this.leylinePreviewBadge.setPosition(mx, my)
        this.leylinePreviewBadge.setVisible(true)
      } else {
        this.leylinePreviewBadge?.setVisible(false)
      }
      return
    }

    // 3. 拖拽新武将或波间拖拽已部署武将时，实时预览 160px 相生阵脉与双圆交叠火力区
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
      const badgeStr = `【脉】${p0.partnerName} · ${p0.reactionTitle}`
      this.leylinePreviewText.setText(badgeStr)
      const badgeW = Math.max(148, Math.round(this.leylinePreviewText.width + 20))
      this.leylinePreviewBg.setSize(badgeW, 22)
      const viewW = this.cameras.main.width
      const viewH = this.cameras.main.height
      const mx = Phaser.Math.Clamp(
        Math.round((dragX + p0.partnerX) / 2),
        Math.ceil(badgeW / 2) + 10,
        viewW - Math.ceil(badgeW / 2) - 10
      )
      const my = Phaser.Math.Clamp(
        Math.round((dragY + p0.partnerY) / 2 - 16),
        56,
        viewH - this.dockHeight - 20
      )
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
    this.closeNextWavePopover()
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
    this.closeNextWavePopover()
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
    this.closeNextWavePopover()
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
      this.closeNextWavePopover()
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
    mask.setDepth(50)
    mask.setInteractive()
    mask.on('pointerdown', () => this.closeGrainPopover())
    this.grainPopoverMask = mask

    this.grainPopoverEsc = () => this.closeGrainPopover()
    this.input.keyboard?.on('keydown-ESC', this.grainPopoverEsc)

    const card = this.add.container(cardX, cardY)
    card.setDepth(52)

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

    addRow('征召', 0x5f7a4a, '拖拽武将出阵；拖回底栏返还 50% 军粮')
    addRow('补给', 0x734f0e, '击杀敌军、清波赏赐及提前「击鼓」+8')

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
    const caretX = 118 // 精准对准顶部联排铭牌中的军粮袋图标中心 (x = 130 -> 130 - 12 = 118)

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
   * 展开/收起左上「下波敌军侦察笺」：透明呈现即将来犯的敌军构成、高甲/疾行/厚血/坚韧威胁与五行克制建议
   */
  private toggleNextWavePopover(): void {
    this.closeGrainPopover()
    if (this.weatherPopover) {
      this.weatherPopover.close()
      this.weatherPopover = null
    }
    if (this.waveBeaconPopover) {
      this.waveBeaconPopover.close()
      this.waveBeaconPopover = null
    }
    if (this.nextWavePopover) {
      this.closeNextWavePopover()
      return
    }

    const nextWave = this.battleSystem.getNextWaveConfig()
    if (!nextWave) return

    const viewW = this.cameras.main.width
    const viewH = this.cameras.main.height
    const cardW = 282
    const cardX = 12
    const cardY = 88
    const padX = 14
    const innerW = cardW - padX * 2

    const mask = this.add.rectangle(0, 0, viewW, viewH, 0x000000, 0.001)
    mask.setOrigin(0, 0)
    mask.setDepth(50)
    mask.setInteractive()
    mask.on('pointerdown', () => this.closeNextWavePopover())
    this.nextWavePopoverMask = mask

    this.nextWavePopoverEsc = () => this.closeNextWavePopover()
    this.input.keyboard?.on('keydown-ESC', this.nextWavePopoverEsc)

    const card = this.add.container(cardX, cardY)
    card.setDepth(52)

    const bgGfx = this.add.graphics()
    card.add(bgGfx)

    const rxMap: Record<string, string> = {
      wildfire: '木生火·燎原',
      shatter: '金生水·碎冰',
      nourish: '水生木·滋养',
      magma: '火生土·熔岩',
      spikes: '土生金·锋芒'
    }

    // 聚合相同 enemyId 避免重行，并识别最高威胁等级
    const mergedMap = new Map<string, number>()
    for (const item of nextWave.enemies) {
      mergedMap.set(item.enemyId, (mergedMap.get(item.enemyId) ?? 0) + item.count)
    }

    let hasBoss: ReturnType<typeof getEnemyConfig> | null = null
    let hasArmored = false
    let hasFast = false
    let hasHighHp = false
    let hasTenacious = false
    let totalCount = 0

    for (const [eid, cnt] of mergedMap) {
      totalCount += cnt
      const cfg = getEnemyConfig(eid)
      if (!cfg) continue
      if (cfg.type === 'boss') hasBoss = cfg
      if ((cfg.baseDefense ?? 0) >= 0.30) hasArmored = true
      if (cfg.baseSpeed >= 60) hasFast = true
      if (cfg.type !== 'boss' && cfg.baseHealth >= 135) hasHighHp = true
      if ((cfg.baseTenacity ?? 0) >= 0.25 || (cfg.baseFortitude ?? 0) >= 0.45) hasTenacious = true
    }

    let cursorY = 12
    const accentHex = hasBoss ? InkColor.cinnabar : InkColor.inkStrong
    const headerTitle = hasBoss
      ? `第 ${nextWave.waveNumber} 波 · 统帅压境（${totalCount}敌）`
      : `第 ${nextWave.waveNumber} 波 · 敌情侦察（共 ${totalCount} 敌）`
    const titleTxt = inkText(this, padX, cursorY, headerTitle, {
      size: 13,
      color: hasBoss ? InkText.cinnabar : InkText.strong,
      bold: true,
      originX: 0,
      originY: 0
    })
    card.add(titleTxt)
    cursorY += 22

    const ruleG = this.add.graphics()
    ruleG.lineStyle(1, InkColor.ink, 0.14)
    ruleG.lineBetween(padX, cursorY, cardW - padX, cursorY)
    card.add(ruleG)
    cursorY += 8

    for (const [eid, cnt] of mergedMap) {
      const cfg = getEnemyConfig(eid)
      if (!cfg) continue
      const wx = INK_WUXING[cfg.wuXing]

      // 威胁标签自动推导
      let tagLabel = '步卒'
      let tagBg = 0xe9e2d4
      let tagCol: string = InkText.wash
      if (cfg.type === 'boss') {
        tagLabel = `统帅·壁${cfg.maxAegisGrids ?? 3}`
        tagBg = 0xf5e0dd
        tagCol = InkText.cinnabar
      } else if (cfg.type === 'elite') {
        tagLabel = '精英·-3命'
        tagBg = 0xf3e7cf
        tagCol = '#78520e'
      } else if ((cfg.baseDefense ?? 0) >= 0.30) {
        tagLabel = '重甲'
        tagBg = 0xe3e6ea
        tagCol = '#35485b'
      } else if (cfg.baseSpeed >= 60) {
        tagLabel = '疾行'
        tagBg = 0xddeaf0
        tagCol = '#234e66'
      } else if ((cfg.baseTenacity ?? 0) >= 0.25 || (cfg.baseFortitude ?? 0) >= 0.45) {
        tagLabel = '坚韧'
        tagBg = 0xede5d3
        tagCol = '#6e4e18'
      } else if (cfg.baseHealth >= 135) {
        tagLabel = '厚血'
        tagBg = 0xe1ece0
        tagCol = '#2b5934'
      } else {
        tagLabel = '狂攻'
        tagBg = 0xf4e3dc
        tagCol = '#8a3222'
      }

      const rowG = this.add.graphics()
      rowG.fillStyle(wx.border, 0.92)
      rowG.fillRoundedRect(padX, cursorY + 1, 16, 16, 2.5)
      card.add(rowG)

      const wxTxt = inkText(this, padX + 8, cursorY + 9, wx.label, {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const cleanName = cfg.name.replace(/（.*）/, '')
      const nameTxt = inkText(this, padX + 22, cursorY + 9, `${cleanName} ×${cnt}`, {
        size: 12,
        color: cfg.type === 'boss' ? InkText.cinnabar : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const tagTxt = inkText(this, cardW - padX - 6, cursorY + 9, tagLabel, {
        size: 12,
        color: tagCol,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const pillW = Math.round(tagTxt.width + 10)
      const pillG = this.add.graphics()
      pillG.fillStyle(tagBg, 0.95)
      pillG.fillRoundedRect(cardW - padX - pillW - 1, cursorY, pillW + 2, 18, 3)
      card.add([pillG, wxTxt, nameTxt, tagTxt])
      cursorY += 23
    }

    // 底部战术应对建言
    let tipStr = '开战或提前迎敌请点击顶栏「击鼓出师 / 击鼓 +8」'
    if (hasBoss) {
      const weakKey = hasBoss.weaknessReactions?.[0] || ''
      const weakName = rxMap[weakKey] || '五行相生'
      tipStr = `破壁要诀：触发【${weakName}】连削 2 格铁壁并瘫痪 3s！`
    } else if (hasArmored) {
      tipStr = '应对建议：部署马超【金·裂】破甲，或土金锋芒斩穿重甲。'
    } else if (hasFast) {
      tipStr = '应对建议：赵云【水·湿】减速控场，配弓兵【斩杀】防漏快怪。'
    } else if (hasTenacious) {
      tipStr = '应对建议：张飞【土·重】削减韧性刚毅，放大暴击收割。'
    } else if (hasHighHp) {
      tipStr = '应对建议：关羽【木·毒】百分比腐蚀，木火燎原高爆清场。'
    }

    cursorY += 2
    const tipTxt = inkText(this, padX + 8, cursorY + 5, tipStr, {
      size: 12,
      color: hasBoss ? InkText.cinnabar : '#383228',
      bold: true,
      originX: 0,
      originY: 0,
      wrapWidth: innerW - 14
    })
    const tipH = Math.ceil(tipTxt.height) + 10
    const tipBg = this.add.graphics()
    tipBg.fillStyle(hasBoss ? 0xf8eae6 : 0xebe4d4, 0.88)
    tipBg.fillRoundedRect(padX, cursorY, innerW, tipH, 3)
    tipBg.fillStyle(accentHex, 0.88)
    tipBg.fillRoundedRect(padX, cursorY, 2.5, tipH, 1)
    card.add([tipBg, tipTxt])
    cursorY += tipH + 6

    const cardH = Math.round(cursorY + 4)
    const caretX = 96

    const cardHit = this.add.rectangle(cardW / 2, cardH / 2, cardW, cardH, 0x000000, 0)
    cardHit.setInteractive()
    card.addAt(cardHit, 0)

    bgGfx.fillStyle(0x18130e, 0.16)
    bgGfx.fillRoundedRect(2, 4, cardW, cardH, 6)
    bgGfx.fillStyle(InkColor.paper, 0.98)
    bgGfx.fillRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1.3, accentHex, hasBoss ? 0.72 : 0.60)
    bgGfx.strokeRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(0.9, InkColor.inkFaint, 0.25)
    bgGfx.strokeRoundedRect(3.5, 3.5, cardW - 7, cardH - 7, 4)

    bgGfx.fillStyle(InkColor.paper, 0.99)
    bgGfx.fillTriangle(caretX - 6, 1.8, caretX, -5.5, caretX + 6, 1.8)
    bgGfx.lineStyle(1.3, accentHex, hasBoss ? 0.72 : 0.60)
    bgGfx.lineBetween(caretX - 6, 0, caretX, -5.5)
    bgGfx.lineBetween(caretX, -5.5, caretX + 6, 0)

    card.setAlpha(0)
    card.setY(cardY - 5)
    this.tweens.add({ targets: card, alpha: 1, y: cardY, duration: 130, ease: 'Cubic.easeOut' })
    SoundFX.whoosh(0.15)
    this.nextWavePopover = card
  }

  private closeNextWavePopover(): void {
    if (this.nextWavePopoverEsc) {
      this.input?.keyboard?.off('keydown-ESC', this.nextWavePopoverEsc)
      this.nextWavePopoverEsc = undefined
    }
    if (this.nextWavePopoverMask) {
      this.nextWavePopoverMask.destroy()
      this.nextWavePopoverMask = null
    }
    if (this.nextWavePopover) {
      this.nextWavePopover.destroy()
      this.nextWavePopover = null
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
   * 打开已激活锦囊叠加状态总览弹窗（打开时自动暂停战局，防后台漏怪）
   */
  private openAugmentStatusModal(onCloseExtra?: () => void): void {
    if (this.augmentStatusModal) {
      this.augmentStatusModal.destroy()
      this.augmentStatusModal = null
    }
    const wasPaused = this.battleSystem.isBattlePaused()
    if (!wasPaused) {
      this.battleSystem.setPaused(true)
    }
    this.augmentStatusModal = new AugmentStatusModal(
      this,
      this.battleSystem.getAugmentManager(),
      () => {
        this.augmentStatusModal = null
        if (!wasPaused && !this.pauseOverlay) {
          this.battleSystem.setPaused(false)
        }
        onCloseExtra?.()
      }
    )
  }

  /**
   * 打开【乾坤经纬】底层机制速查手册
   * 自动暂停战斗，闭卷时自适应恢复（不提供会销毁当前战局的外跳按钮）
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
        if (!wasPaused && !this.pauseOverlay && this.battleSystem.isBattlePaused()) {
          this.battleSystem.resume()
          this.refreshPauseIcon(false)
        }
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
    if (!this.battleSystem.isBattlePaused()) {
      this.renderGeneratingLeylines()
      this.baguaArray?.update(delta)
    } else if (this.dragPayload || this.unitDrag) {
      this.renderGeneratingLeylines()
    }
    this.updateUI()
  }

  /**
   * 更新UI
   */
  private updateUI(): void {
    const state = this.battleSystem.getState()

    if (state.currentCost !== this.lastCostSig) {
      this.lastCostSig = state.currentCost
      this.costText.setText(`${state.currentCost}`)
    }
    const maxHp = Math.max(
      this.battleSystem.getMaxPlayerHealth(),
      this.currentLevelConfig?.playerStartHealth || 20,
      state.playerHealth
    )
    this.refreshBaseHealthBar(state.playerHealth, maxHp)
    this.updateBossHudBar()

    // 部署阶段显示为布阵，战斗中显示波次（中匾居中对称 + 烽火重数色韵分层）
    let waveLabel = ''
    let waveColor: string = InkText.strong
    let beaconDotColor: number | null = null

    if (this.isDeploymentPhase) {
      waveLabel = '布阵待发'
      this.earlyWaveBtn.setVisible(true)
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      if (earlyWaveTxt && earlyWaveTxt.text !== '◆ 击鼓出师 ◆') {
        earlyWaveTxt.setText('◆ 击鼓出师 ◆')
      }
      this.earlyWaveProgressGfx?.clear()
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

      // 动态更新击鼓迎敌按钮状态 + 底部鎏金下一波自动倒计时进度细条
      const canEarly = this.battleSystem.canCallNextWaveEarly()
      this.earlyWaveBtn.setVisible(canEarly)
      const earlyWaveTxt = this.earlyWaveBtn.getAt(1) as Phaser.GameObjects.Text
      const countdown = this.battleSystem.getNextWaveCountdown()
      const btnBg = this.earlyWaveBtn.getAt(0) as Phaser.GameObjects.Rectangle | undefined
      if (canEarly) {
        const targetLabel = countdown.waiting && countdown.remainingSec > 0
          ? `击鼓 +8 · ${countdown.remainingSec}s`
          : '击鼓 +8'
        if (earlyWaveTxt && earlyWaveTxt.text !== targetLabel) {
          earlyWaveTxt.setText(targetLabel)
        }
        if (btnBg && typeof btnBg.setFillStyle === 'function') {
          btnBg.setFillStyle(countdown.waiting ? InkColor.cinnabar : 0x7b3a2e, 0.96)
        }
        if (this.earlyWaveProgressGfx) {
          this.earlyWaveProgressGfx.clear()
          if (countdown.waiting && countdown.progress > 0) {
            const trackW = 98
            const bx = -trackW / 2
            const by = 13
            this.earlyWaveProgressGfx.fillStyle(0x2d140f, 0.45)
            this.earlyWaveProgressGfx.fillRoundedRect(bx, by, trackW, 3, 1.5)
            this.earlyWaveProgressGfx.fillStyle(0xf0c965, 0.96)
            this.earlyWaveProgressGfx.fillRoundedRect(bx, by, Math.max(3, Math.round(trackW * countdown.progress)), 3, 1.5)
          }
        }
      } else {
        this.earlyWaveProgressGfx?.clear()
      }
    }

    // 刷新底栏在阵五虎可升阶柔和鎏金呼吸提示
    this.refreshDockPromotionPulse()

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
    this.updateNextWaveIntelTag()
  }
}
