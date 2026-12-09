import Phaser from 'phaser'
import {
  LevelConfig,
  BattleState,
  BattleResult,
  PlaceHeroResult,
  RetreatHeroResult,
  PlaceTroopResult,
  RetreatTroopResult,
  MoveUnitResult,
  Point,
  Hero,
  DeployedTroop
} from '@/types'
import { CostManager } from './CostManager'
import { WaveManager } from './WaveManager'
import { DeployGrid } from './DeployGrid'
import { TroopBattleManager } from './TroopBattleManager'
import { WeatherSystem, WeatherConfig } from './WeatherSystem'
import { EnemyManager } from '@/core/enemy/EnemyManager'
import { HeroBattleManager } from '@/core/hero/HeroBattleManager'
import { HeroFactory } from '@/core/hero/HeroFactory'
import { HeroEntity } from '@/entities/HeroEntity'
import { TroopEntity } from '@/entities/TroopEntity'
import { EnemyEntity } from '@/entities/EnemyEntity'
import { COST_CONFIG, GridCell, cellCenter } from '@/config/constants'
import { getEnemyConfig } from '@/data/enemies'
import { getTroopConfig } from '@/data/troops'
import { getStarDeploymentCostReduction } from '@/data/heroes'
import { SaveManager } from '@/core/save/SaveManager'
import { ProgressionManager } from '@/core/progression/ProgressionManager'
import { AugmentManager } from '@/core/augment/AugmentManager'
import { AugmentTacticalContext } from '@/core/augment/AugmentTacticalAdvisor'
import { ElementalReactionManager } from '@/core/elemental/ElementalReactionManager'
import { WuXing } from '@/types/wuxing.types'
import { EndlessModeManager } from '@/core/level/EndlessModeManager'
import { EnemySpawnOptions } from '@/core/enemy/EnemyFactory'
import { MilitarySituationManager } from '../military/MilitarySituationManager'
import { MilitarySituation, MilitaryTacticType } from '@/types/militarySituation'

/**
 * 战斗主控制器
 * 协调所有战斗模块（15波紧凑战役、无弹窗动态天时、5次自选锦囊、梯度漏怪惩罚、波间自由换阵、Wave 15 凯旋/北伐抉择）
 */
export class BattleSystem {
  private scene: Phaser.Scene
  private levelConfig: LevelConfig

  // 子模块
  private costManager: CostManager
  private waveManager: WaveManager
  private enemyManager: EnemyManager
  private heroBattleManager: HeroBattleManager
  private troopBattleManager: TroopBattleManager
  private deployGrid: DeployGrid
  private weatherSystem: WeatherSystem

  // 英雄管理
  private heroConfigs: Map<string, Hero>
  private deployedHeroEntities: Map<string, HeroEntity>

  // 兵种管理
  private deployedTroopEntities: Map<string, TroopEntity>
  private troopInstanceCounter: number

  // 战斗状态
  private battleState: BattleState
  private playerHealth: number
  private maxPlayerHealth: number
  private augmentManager: AugmentManager
  private militarySituationManager: MilitarySituationManager
  private elapsedTime: number
  private isRunning: boolean
  private isPaused: boolean
  private timeScale: number = 1.0
  /** 已通知过"波次开始"的最大波次号 */
  private lastNotifiedWave: number
  /** 已结算过"波次清场"的最大波次号 */
  private lastClearedWave: number = 0
  /** 部署冷却剩余（毫秒） */
  private deployCooldownRemaining: number
  /** 是否已从战役第 15 波无缝踏入无尽北伐 (Wave 16+) */
  private endlessTransitioned: boolean = false
  /** 是否正在等待玩家做出第 15 波通关抉择 */
  private awaitingCampaignWave15Choice: boolean = false

  // 事件回调
  private onEnemyKilledCallback?: (enemy: EnemyEntity) => void
  private onEnemyReachedExitCallback?: (enemy: EnemyEntity) => void
  private onWaveStartCallback?: (wave: number) => void
  private onBattleEndCallback?: (result: BattleResult) => void
  private onHeroPlacedCallback?: (hero: HeroEntity) => void
  private onTroopPlacedCallback?: (troop: TroopEntity) => void
  private onMilitarySituationCallback?: (situation: MilitarySituation) => void
  private onWeatherChangedCallback?: (weather: WeatherConfig, wave: number) => void
  private onCampaignWave15ChoiceCallback?: () => void

  // 战斗统计
  private totalKills: number = 0
  private eliteKills: number = 0
  private bossKills: number = 0

  constructor(scene: Phaser.Scene, levelConfig: LevelConfig, heroConfigs: Map<string, Hero>, startWave?: number) {
    this.scene = scene
    this.levelConfig = levelConfig
    this.heroConfigs = heroConfigs

    const maxCost = levelConfig.playerMaxCost ?? COST_CONFIG.maxCost
    this.costManager = new CostManager(levelConfig.playerStartCost, maxCost)

    if (startWave && startWave >= 16) {
      this.endlessTransitioned = true
    }

    // 初始化波次管理
    this.waveManager = new WaveManager(levelConfig.waves)
    const isEndless = this.isEndlessMode()
    if (isEndless) {
      this.waveManager.setWaveGenerator((waveNum) => EndlessModeManager.generateWave(waveNum))
      if (startWave && startWave > 1) {
        this.waveManager.setStartWave(startWave)
        const bonusCost = (startWave - 1) * 20
        this.costManager.addCost(bonusCost)
      }
    }

    // 初始化敌人管理
    this.enemyManager = new EnemyManager(
      scene,
      levelConfig.map.path,
      levelConfig.map.spawnPoint,
      levelConfig.map.exitPoint
    )

    // 初始化肉鸽锦囊管理器
    this.augmentManager = new AugmentManager({
      onHealBase: (amount) => {
        this.playerHealth = Math.min(this.playerHealth + amount, this.maxPlayerHealth)
      },
      onAddMaxHealthBase: (amount) => {
        this.maxPlayerHealth += amount
        this.playerHealth += amount
      }
    })

    if (isEndless && startWave && startWave > 1) {
      const bonusDraws = Math.floor((startWave - 1) / 3)
      for (let i = 0; i < bonusDraws; i++) {
        this.augmentManager.grantInstantStratagem()
      }
      SaveManager.getInstance().setEndlessCurrentWave(startWave)
    }

    // 初始化无弹窗动态天时系统（5波一轮，Wave 11~15 固定晴空朗日）
    this.weatherSystem = new WeatherSystem()
    this.weatherSystem.setOnWeatherChanged((weather) => {
      if (this.onWeatherChangedCallback) {
        this.onWeatherChangedCallback(weather, Math.max(1, this.waveManager.getCurrentWave()))
      }
    })

    // 保留旧军情接口兼容
    this.militarySituationManager = new MilitarySituationManager({
      onSituationTriggered: (situation) => {
        if (this.onMilitarySituationCallback) {
          this.onMilitarySituationCallback(situation)
        }
      }
    })

    // 初始化英雄战斗管理
    this.heroBattleManager = new HeroBattleManager(scene, this.enemyManager)
    this.heroBattleManager.setAugmentManager(this.augmentManager)
    this.heroBattleManager.setMilitarySituationManager(this.militarySituationManager)
    this.heroBattleManager.setWeatherSystem(this.weatherSystem)

    // 监听五行相生反应触发，按【相生共鸣取优法则】80%/20% 拆算归属与协同记次，并响应《草船借箭》
    const reactionMgr = ElementalReactionManager.getInstance(scene, this.enemyManager)
    reactionMgr.resetTelemetry()
    reactionMgr.setOnReactionTriggered((rxRes) => {
      this.heroBattleManager.recordReactionContribution(rxRes)
      if (this.augmentManager.hasSpecialAugment('aug_grass_boats')) {
        this.heroBattleManager.reduceAllActiveSkillCooldowns(1200)
        this.augmentManager.addEnergy(8)
      }
    })

    // 监听 Boss【五行铁壁】击穿：灌注 35% 军令能量，并响应《八门金锁》（削夺 40% 三抗 + 重置全军主动战法 CD）
    reactionMgr.setOnBossAegisShattered((enemy) => {
      this.augmentManager.addEnergy(35)
      if (this.augmentManager.hasSpecialAugment('aug_bagua_miracle')) {
        enemy.applyArmorBreak?.(10000, 0.40)
        enemy.applyHeavy?.(10000, 0.40, 0.40)
        this.heroBattleManager.resetAllActiveSkillCooldowns()
      }
    })

    // 初始化亲卫四营战斗管理（注入已上阵五虎提供器，支持刀兵【护主战意】）
    this.troopBattleManager = new TroopBattleManager(scene, this.enemyManager)
    this.troopBattleManager.setMilitarySituationManager(this.militarySituationManager)
    this.troopBattleManager.setDeployedHeroesProvider(() => Array.from(this.deployedHeroEntities.values()))

    // 初始化部署格占位表（同步排除行军古道与江河水域）
    this.deployGrid = new DeployGrid(
      levelConfig.map.deployableAreas,
      levelConfig.map.path,
      levelConfig.map.terrainAreas
    )

    this.deployedHeroEntities = new Map()
    this.deployedTroopEntities = new Map()
    this.troopInstanceCounter = 0

    this.playerHealth = levelConfig.playerStartHealth
    this.maxPlayerHealth = levelConfig.playerStartHealth
    this.elapsedTime = 0
    this.isRunning = false
    this.isPaused = false
    this.lastNotifiedWave = startWave && startWave > 1 ? startWave - 1 : 0
    this.deployCooldownRemaining = 0

    this.battleState = {
      status: 'preparing',
      levelId: levelConfig.id,
      currentWave: startWave && startWave > 1 ? startWave - 1 : 0,
      totalWaves: isEndless ? Infinity : levelConfig.waves.length,
      currentCost: this.costManager.getCurrentCost(),
      playerHealth: this.playerHealth,
      deployedHeroes: [],
      activeEnemies: [],
      elapsedTime: 0
    }
  }

  /**
   * 计算武将考虑 2★ 将星命盘后的实际部署粮草费用（2★及以上减免 2 点粮草）
   */
  public getEffectiveHeroDeploymentCost(heroConfig: Hero): number {
    const reduction = getStarDeploymentCostReduction(heroConfig.star ?? 1)
    return Math.max(4, heroConfig.deploymentCost - reduction)
  }

  /**
   * 初始化战前部署阶段
   * 保持准备状态 (status = 'preparing')，出兵尚未开始 (isRunning = false)；
   * 开放武将/兵种布防，并提前触发 Wave 1 开局自选锦囊
   */
  public initDeploymentPhase(): void {
    this.isRunning = false
    this.isPaused = false
    this.battleState.status = 'preparing'

    // 在战前部署阶段提前发放 Wave 1 开局自选锦囊（若直入 Wave 16+ 则已在构造时补齐 5 策）
    if (this.lastNotifiedWave === 0) {
      this.augmentManager.checkAndTriggerWaveAugment(1, 'start')
    }
    this.updateBattleState()
  }

  /**
   * 是否处于战前部署准备阶段
   */
  public isPreparing(): boolean {
    return this.battleState.status === 'preparing'
  }

  /**
   * 开始战斗（部署完成，正式开始出兵）
   */
  startBattle(): void {
    this.isRunning = true
    this.isPaused = false
    this.battleState.status = 'running'

    // Wave 1 开局赠送第 1 次三选一锦囊（若部署阶段未触发，此处兜底触发）
    if (
      this.lastNotifiedWave === 0 &&
      this.augmentManager.getActiveAugments().length === 0 &&
      this.augmentManager.getReadyCount() === 0
    ) {
      this.augmentManager.checkAndTriggerWaveAugment(1, 'start')
    }

    // 开始第一波（或设定起始波）
    this.waveManager.startNextWave()
    this.battleState.currentWave = this.waveManager.getCurrentWave()
    this.updateBattleState()
  }

  /**
   * 放置英雄（占 1 格）
   */
  placeHero(heroId: string, cell: GridCell): PlaceHeroResult {
    const heroConfig = this.heroConfigs.get(heroId)
    if (!heroConfig || !heroConfig.isUnlocked) {
      return {
        success: false,
        reason: 'heroNotUnlocked'
      }
    }

    if (this.isHeroDeployed(heroId)) {
      return {
        success: false,
        reason: 'heroAlreadyDeployed'
      }
    }

    const effectiveCost = this.getEffectiveHeroDeploymentCost(heroConfig)
    if (!this.costManager.hasEnoughCost(effectiveCost)) {
      return {
        success: false,
        reason: 'insufficientCost'
      }
    }

    const footprint = this.deployGrid.heroFootprint(cell)
    if (!footprint) {
      const isOnPath = this.deployGrid.isPathCell(cell)
      return {
        success: false,
        reason: isOnPath ? 'onPath' : (this.deployGrid.isCellDeployable(cell) ? 'cellOccupied' : 'invalidPosition')
      }
    }

    this.costManager.consumeCost(effectiveCost)

    const position = this.footprintCenter(footprint)
    const deployedData = HeroFactory.createDeployedHero(heroConfig, position)

    this.deployGrid.occupy(footprint, deployedData.instanceId)

    const heroEntity = new HeroEntity(this.scene, heroConfig, deployedData)

    this.deployedHeroEntities.set(deployedData.instanceId, heroEntity)
    this.heroBattleManager.addHero(heroEntity)

    this.battleState.currentCost = this.costManager.getCurrentCost()
    this.battleState.deployedHeroes.push(deployedData)

    this.deployCooldownRemaining = 0

    this.onHeroPlacedCallback?.(heroEntity)

    return {
      success: true,
      remainingCost: this.costManager.getCurrentCost()
    }
  }

  /**
   * 在首个空位放置英雄（右侧快捷面板用）
   */
  placeHeroAtFirstFit(heroId: string): PlaceHeroResult {
    const footprint = this.deployGrid.findFirstFit('hero')
    if (!footprint) {
      return {
        success: false,
        reason: 'cellOccupied'
      }
    }
    return this.placeHero(heroId, footprint[0])
  }

  private footprintCenter(footprint: GridCell[]): Point {
    const centers = footprint.map(cellCenter)
    const x = centers.reduce((sum, c) => sum + c.x, 0) / centers.length
    const y = centers.reduce((sum, c) => sum + c.y, 0) / centers.length
    return { x, y }
  }

  /** 亲卫四营全场编制上限（防止无限铺兵糊屏，保持五虎上将为核心主角） */
  public static readonly MAX_DEPLOYED_TROOPS = 6

  public getDeployedTroopCount(): number {
    return this.deployedTroopEntities.size
  }

  public getMaxTroopCount(): number {
    return BattleSystem.MAX_DEPLOYED_TROOPS
  }

  public getTroopBattleManager(): TroopBattleManager {
    return this.troopBattleManager
  }

  public getDeployedTroopEntities(): TroopEntity[] {
    return Array.from(this.deployedTroopEntities.values())
  }

  /**
   * 放置亲卫营兵种（占 1 格，全场限编 6 队）
   */
  placeTroop(troopId: string, cell: GridCell): PlaceTroopResult {
    const troopConfig = getTroopConfig(troopId)
    if (!troopConfig) {
      return {
        success: false,
        reason: 'invalidPosition'
      }
    }

    if (this.deployedTroopEntities.size >= BattleSystem.MAX_DEPLOYED_TROOPS) {
      return {
        success: false,
        reason: 'troopLimitReached'
      }
    }

    if (!this.costManager.hasEnoughCost(troopConfig.deploymentCost)) {
      return {
        success: false,
        reason: 'insufficientCost'
      }
    }

    const footprint = [cell]
    if (!this.deployGrid.canPlaceFootprint(footprint)) {
      const isOnPath = this.deployGrid.isPathCell(cell)
      return {
        success: false,
        reason: isOnPath ? 'onPath' : (this.deployGrid.isCellDeployable(cell) ? 'cellOccupied' : 'invalidPosition')
      }
    }

    this.costManager.consumeCost(troopConfig.deploymentCost)

    this.troopInstanceCounter++
    const deployedData: DeployedTroop = {
      troopId: troopConfig.id,
      instanceId: `troop_${Date.now()}_${this.troopInstanceCounter}`,
      position: cellCenter(cell),
      lastAttackTime: 0
    }

    this.deployGrid.occupy(footprint, deployedData.instanceId)

    const troopEntity = new TroopEntity(this.scene, troopConfig, deployedData)

    this.deployedTroopEntities.set(deployedData.instanceId, troopEntity)
    this.troopBattleManager.addTroop(troopEntity)

    this.battleState.currentCost = this.costManager.getCurrentCost()
    this.deployCooldownRemaining = 0

    this.onTroopPlacedCallback?.(troopEntity)

    return {
      success: true,
      remainingCost: this.costManager.getCurrentCost()
    }
  }

  /**
   * 撤退兵种
   */
  retreatTroop(instanceId: string): RetreatTroopResult {
    const troopEntity = this.deployedTroopEntities.get(instanceId)
    if (!troopEntity) {
      return {
        success: false,
        returnedCost: 0
      }
    }

    const troopData = troopEntity.getTroopData()
    const returnedCost = this.costManager.returnCost(troopData.deploymentCost)

    this.deployGrid.release(instanceId)
    this.troopBattleManager.removeTroop(instanceId)
    this.deployedTroopEntities.delete(instanceId)
    troopEntity.destroy()

    this.battleState.currentCost = this.costManager.getCurrentCost()

    return {
      success: true,
      returnedCost
    }
  }

  /**
   * 撤退英雄
   */
  retreatHero(instanceId: string): RetreatHeroResult {
    const heroEntity = this.deployedHeroEntities.get(instanceId)
    if (!heroEntity) {
      return {
        success: false,
        returnedCost: 0
      }
    }

    const heroData = heroEntity.getHeroData()
    const effectiveCost = this.getEffectiveHeroDeploymentCost(heroData)
    const returnedCost = this.costManager.returnCost(effectiveCost)

    this.deployGrid.release(instanceId)
    this.heroBattleManager.removeHero(instanceId)
    this.deployedHeroEntities.delete(instanceId)
    heroEntity.destroy()

    this.battleState.currentCost = this.costManager.getCurrentCost()
    this.battleState.deployedHeroes = this.battleState.deployedHeroes.filter(
      h => h.instanceId !== instanceId
    )

    return {
      success: true,
      returnedCost
    }
  }

  triggerSkill(_instanceId: string): void {
    // 主动技能触发由 HeroBattleManager.manualCastSkill 处理
  }

  /**
   * 更新战斗（每帧调用）
   */
  update(deltaTime: number): void {
    if (!this.isRunning || this.isPaused) {
      return
    }

    const scaledDelta = deltaTime * this.timeScale
    this.elapsedTime += scaledDelta
    ElementalReactionManager.getInstance().syncBattleClock(this.elapsedTime)

    if (this.deployCooldownRemaining > 0) {
      this.deployCooldownRemaining = Math.max(0, this.deployCooldownRemaining - scaledDelta)
    }

    // 更新波次（生成敌人）
    this.updateWaves(scaledDelta)

    // 更新敌人（移动）
    const reachedExitEnemies = this.enemyManager.update(scaledDelta)

    // 处理到达终点的敌人（梯度扣血 / 统帅突破即刻判负）
    for (const enemy of reachedExitEnemies) {
      this.handleEnemyReachedExit(enemy)
    }

    // 更新英雄攻击
    const killedEnemies = this.heroBattleManager.update(scaledDelta, this.elapsedTime)

    for (const enemy of killedEnemies) {
      this.handleEnemyKilled(enemy)
    }

    // 更新兵种攻击
    const troopKilledEnemies = this.troopBattleManager.update(scaledDelta, this.elapsedTime)

    for (const enemy of troopKilledEnemies) {
      this.handleEnemyKilled(enemy)
    }

    // 检查是否有其他死亡的敌人（技能或DoT杀死等），并应用天时梅雨连绵回血
    const weatherEnemyMod = this.weatherSystem.getCurrentEnemyModifiers()
    const reactionMgr = ElementalReactionManager.getInstance()
    const allEnemies = this.enemyManager.getActiveEnemies()
    for (const enemy of allEnemies) {
      const eData = enemy.getEnemyData()
      if (!eData.isActive) {
        this.handleEnemyKilled(enemy)
        continue
      }
      // 梅雨瘴林（wood_rain）：敌军每秒恢复 1.0% 最大生命（受【木·毒】禁疗压制）
      if (
        weatherEnemyMod.hpRegenPerSec > 0 &&
        !reactionMgr.hasStatus(ElementalReactionManager.resolveEnemyKey(enemy), 'parasite')
      ) {
        const healAmt = eData.maxHealth * weatherEnemyMod.hpRegenPerSec * (scaledDelta / 1000)
        eData.currentHealth = Math.min(eData.maxHealth, eData.currentHealth + healAmt)
      }
    }

    // 检测当前波次是否刚刚清场，触发 Wave 4 / 7 / 10 / 13 清波锦囊
    this.checkWaveClearAugment()

    // 更新战斗状态
    this.updateBattleState()

    // 检查胜负
    if (this.isDefeat()) {
      this.handleDefeat()
    } else if (this.isVictory()) {
      // 若为战役模式完成第 15 波，且注册了【凯旋班师 / 乘胜北伐】抉择回调，则先弹出抉择
      if (
        !this.isEndlessMode() &&
        this.onCampaignWave15ChoiceCallback &&
        !this.awaitingCampaignWave15Choice
      ) {
        this.awaitingCampaignWave15Choice = true
        this.pauseBattle()
        this.onCampaignWave15ChoiceCallback()
      } else if (!this.awaitingCampaignWave15Choice) {
        this.handleVictory()
      }
    }
  }

  /**
   * 检测当前波次是否已全部生成且场上敌人清零，触发清波后锦囊（Wave 4, 7, 10, 13）
   */
  private checkWaveClearAugment(): void {
    const currentWave = this.waveManager.getCurrentWave()
    if (
      currentWave > this.lastClearedWave &&
      !this.waveManager.isWaveInProgress() &&
      this.enemyManager.getEnemyCount() === 0
    ) {
      this.lastClearedWave = currentWave
      this.augmentManager.checkAndTriggerWaveAugment(currentWave, 'clear')
    }
  }

  /**
   * 更新波次
   */
  private updateWaves(deltaTime: number): void {
    const enemyIdsToSpawn = this.waveManager.update(deltaTime)

    for (const enemyId of enemyIdsToSpawn) {
      this.spawnEnemy(enemyId)
    }

    if (this.waveManager.isWaiting() && !this.waveManager.isWaveInProgress()) {
      if (this.enemyManager.getEnemyCount() === 0 && !this.waveManager.isAllWavesComplete()) {
        this.waveManager.startNextWave()
      }
    }

    const currentWave = this.waveManager.getCurrentWave()
    if (currentWave > this.lastNotifiedWave) {
      this.lastNotifiedWave = currentWave
      this.heroBattleManager.resetAllHeroTransforms()
      this.troopBattleManager.resetAllTroopTransforms()

      // 同步百战无尽【三重烽火】阶段机制（Wave 26+ 附着窗口收紧至 2.0s）
      const beaconInfo = EndlessModeManager.getBeaconTierInfo(currentWave)
      ElementalReactionManager.getInstance().setAttachmentDurationMs(beaconInfo.attachmentDurationMs)

      // 同步观星借天策锦囊状态：《五丈原祈星》与《奇门遁甲》
      if (this.augmentManager.hasSpecialAugment('aug_wuzhangyuan_star')) {
        this.weatherSystem.setReverseNegativeAndBoostPositive(true)
      }
      if (this.augmentManager.hasSpecialAugment('aug_celestial_tome')) {
        this.weatherSystem.setDualWeatherActive(true)
      }

      // 无弹窗动态天时轮转（Wave 1, 6, 11, 16... 自动切换）
      const rotated = this.weatherSystem.onWaveStart(currentWave)

      // 《望梅止渴》：每当天时轮转或每经过 3 波，开启 10s 普攻 100% 必挂五行元素窗口
      if (
        this.augmentManager.hasSpecialAugment('aug_endless_wuxing_harmony') &&
        (rotated.changed || currentWave % 3 === 1)
      ) {
        this.weatherSystem.triggerWangmeiGuaranteedElement(this.elapsedTime, 10000)
      }

      // 《木牛流马》：每波开始时额外拨付 +10 军费
      if (this.augmentManager.hasSpecialAugment('aug_wooden_ox')) {
        this.costManager.addCost(10)
      }

      // 无尽模式记录进度，每 5 波额外赠送 1 次锦囊与 1 枚易策令
      if (this.isEndlessMode()) {
        SaveManager.getInstance().setEndlessCurrentWave(currentWave)
        if (currentWave > 15 && currentWave % 5 === 1) {
          this.augmentManager.grantInstantStratagem()
          this.augmentManager.grantRerolls(1)
        }
      }

      if (this.onWaveStartCallback) {
        this.onWaveStartCallback(currentWave)
      }
    }
  }

  /**
   * 生成单个敌人（含天时双向敌方属性修正 + Wave 5 / Wave 10 随天时绑定的先锋统帅 + Wave 16+ 三重烽火强化）
   */
  private spawnEnemy(enemyId: string): void {
    let config = getEnemyConfig(enemyId)
    const currentWave = this.waveManager.getCurrentWave()

    // 战役第 5 波与第 10 波：先锋与中军统帅随本段天时动态绑定（第 15 波固定为本卷镇守主帅）
    if (
      config &&
      config.type === 'boss' &&
      !this.isEndlessMode() &&
      (currentWave === 5 || currentWave === 10)
    ) {
      const boundBossId = this.weatherSystem.getCurrentWeather().vanguardBossId
      if (boundBossId) {
        const boundConfig = getEnemyConfig(boundBossId)
        if (boundConfig) {
          config = boundConfig
        }
      }
    }

    if (config) {
      const weatherEnemyMod = this.weatherSystem.getCurrentEnemyModifiers()
      let healthMult = 1.0 + (weatherEnemyMod.hpBonus || 0)
      let speedMult = Math.max(0.4, 1.0 + (weatherEnemyMod.moveSpeedBonus || 0))
      let affixes: EnemySpawnOptions['affixes'] = []

      if (this.isEndlessMode() || currentWave > 1) {
        const mult = EndlessModeManager.getStatMultiplier(currentWave)
        healthMult *= mult.healthMultiplier
        speedMult *= mult.speedMultiplier
        if (this.isEndlessMode()) {
          affixes = EndlessModeManager.getAffixesForWave(currentWave, config.type)
        }
      }

      // 第 5 波先锋统帅温柔调校：此时玩家仅 2~4 将，避免重甲曹仁形成前期卡关断崖
      if (currentWave === 5 && config.type === 'boss') {
        healthMult *= 0.72
      }

      // 30 天阶梯成长前期三卷平滑系数（卷一 2 虎 0.72x / 卷二 3 虎 0.85x / 卷三 4 虎 0.93x / 卷四五 1.0x）
      const campaignScale = ProgressionManager.getCampaignDifficultyHealthScale(
        this.levelConfig.id,
        this.isEndlessMode()
      )
      healthMult *= campaignScale

      const spawnOptions: EnemySpawnOptions = {
        healthMultiplier: healthMult,
        speedMultiplier: speedMult,
        affixes
      }

      const spawned = this.enemyManager.spawnEnemy(config, spawnOptions)
      const eData = spawned.getEnemyData()

      if (currentWave === 5 && eData.type === 'boss' && (eData.maxAegisGrids ?? 0) > 3) {
        eData.maxAegisGrids = 3
        eData.currentAegisGrids = 3
        spawned.updateHealth(eData.currentHealth)
      }

      // 百战一重烽火【八门重锁】（Wave 16+）：Boss 铁壁格数 +2，且连续使用同一种相生反应破盾效率减半
      const beaconInfo = EndlessModeManager.getBeaconTierInfo(currentWave)
      if (eData.type === 'boss' && beaconInfo.bossExtraAegisGrids > 0) {
        eData.maxAegisGrids = (eData.maxAegisGrids ?? 3) + beaconInfo.bossExtraAegisGrids
        eData.currentAegisGrids = eData.maxAegisGrids
        eData.octagonalLockActive = beaconInfo.octagonalLockActive
        spawned.updateHealth(eData.currentHealth)
      }

      if (weatherEnemyMod.defenseBonus) {
        const baseDef = eData.defense ?? 0
        eData.defense = Math.max(baseDef * 0.4, baseDef * (1 + weatherEnemyMod.defenseBonus))
      }
      if (weatherEnemyMod.tenacityBonus) {
        eData.tenacity = Math.max(0, (eData.tenacity ?? 0) + weatherEnemyMod.tenacityBonus)
      }
      if (weatherEnemyMod.fortitudeBonus) {
        eData.fortitude = Math.max(0, (eData.fortitude ?? 0) + weatherEnemyMod.fortitudeBonus)
      }
    }
  }

  /**
   * 处理敌人被击杀
   */
  private handleEnemyKilled(enemy: EnemyEntity): void {
    const enemyData = enemy.getEnemyData()

    this.totalKills++
    if (enemyData.type === 'elite') this.eliteKills++
    if (enemyData.type === 'boss') this.bossKills++

    const healBase = this.militarySituationManager.onEnemyKilled()
    if (healBase > 0) {
      this.playerHealth = Math.min(this.playerHealth + healBase, this.maxPlayerHealth)
    }

    let costMultiplier = this.augmentManager.getCostGainMultiplier()
    costMultiplier *= this.militarySituationManager.getCostAndEnergyMultiplier()

    const enemyPos = { x: enemy.x, y: enemy.y }
    const exitPos = this.levelConfig.map.exitPoint
    const distToBase = Phaser.Math.Distance.Between(enemyPos.x, enemyPos.y, exitPos.x, exitPos.y)
    if (distToBase <= 200) {
      costMultiplier *= this.militarySituationManager.getNearBaseRewardMultiplier()
    }

    const finalReward = Math.floor(enemyData.rewardCost * costMultiplier)
    this.costManager.addCost(finalReward)

    this.augmentManager.onEnemyKilled(enemyData.type)

    ElementalReactionManager.getInstance().removeEnemy(ElementalReactionManager.resolveEnemyKey(enemy))
    this.enemyManager.removeEnemy(enemyData.instanceId)

    if (this.onEnemyKilledCallback) {
      this.onEnemyKilledCallback(enemy)
    }
  }

  /**
   * 处理敌人突破终点（漏怪梯度惩罚铁律）：
   * - 普通怪突破：扣除主公 1 点生命
   * - 精英怪突破：扣除主公 3 点生命
   * - 三国统帅 Boss 突破：直接触发【大营沦陷 · 斩将夺旗】即刻判负！
   */
  private handleEnemyReachedExit(enemy: EnemyEntity): void {
    const enemyData = enemy.getEnemyData()

    if (enemyData.type === 'boss') {
      // 统帅突破防线：大营沦陷，即刻判负
      this.playerHealth = 0
    } else if (enemyData.type === 'elite') {
      this.playerHealth = Math.max(0, this.playerHealth - 3)
    } else {
      this.playerHealth = Math.max(0, this.playerHealth - 1)
    }

    ElementalReactionManager.getInstance().removeEnemy(ElementalReactionManager.resolveEnemyKey(enemy))
    this.enemyManager.removeEnemy(enemyData.instanceId)

    if (this.onEnemyReachedExitCallback) {
      this.onEnemyReachedExitCallback(enemy)
    }
  }

  /**
   * 更新战斗状态
   */
  private updateBattleState(): void {
    this.battleState.currentWave = this.waveManager.getCurrentWave()
    this.battleState.totalWaves = this.isEndlessMode() ? Infinity : this.waveManager.getTotalWaves()
    this.battleState.currentCost = this.costManager.getCurrentCost()
    this.battleState.playerHealth = this.playerHealth
    this.battleState.elapsedTime = this.elapsedTime
    this.battleState.activeEnemies = this.enemyManager.getActiveEnemies().map(e => e.getEnemyData())
    this.battleState.activeSituation = this.militarySituationManager.getActiveSituation() || undefined
    this.battleState.activeTactic = this.militarySituationManager.getActiveTactic() || undefined
  }

  /**
   * 判断胜利
   */
  isVictory(): boolean {
    return this.waveManager.isAllWavesComplete() && this.enemyManager.getEnemyCount() === 0
  }

  /**
   * 判断失败
   */
  isDefeat(): boolean {
    return this.playerHealth <= 0
  }

  /**
   * 玩家在第 15 波通关抉择中选择【🏆 凯旋班师】
   */
  public confirmCampaignVictory(): void {
    this.awaitingCampaignWave15Choice = false
    this.handleVictory()
  }

  /**
   * 玩家在第 15 波通关抉择中选择【🔥 乘胜北伐 · 踏入无尽烽火 (Wave 16+)】
   * 先保存第 15 波通关进度，再无缝绑定动态波次生成器并开启第 16 波！
   */
  public continueToEndlessNorthExpedition(): void {
    this.awaitingCampaignWave15Choice = false

    // 保存战役通关进度与已解锁武将状态（经验与战利品统一由最终结算场景发放，避免双倍经验重复入账）
    this.updateSaveManagerHeroes()
    const campaignVictoryResult = this.endBattle()
    campaignVictoryResult.isVictory = true
    SaveManager.getInstance().autoSave(campaignVictoryResult)

    // 切换至无尽北伐模式 (Wave 16+)
    this.endlessTransitioned = true
    this.waveManager.setWaveGenerator((waveNum) => EndlessModeManager.generateWave(waveNum))
    this.battleState.totalWaves = Infinity
    this.resumeBattle()
    this.waveManager.startNextWave()
    this.updateBattleState()
  }

  /**
   * 处理胜利
   */
  private handleVictory(): void {
    this.battleState.status = 'victory'
    this.isRunning = false

    // 经验与战利品由 SettlementScene -> ProgressionManager.applySettlementResult 单一权威发放，彻底杜绝双倍经验重复发
    this.updateSaveManagerHeroes()

    const result = this.endBattle()

    const saveManager = SaveManager.getInstance()
    saveManager.autoSave(result)

    if (this.onBattleEndCallback) {
      this.onBattleEndCallback(result)
    }
  }

  private updateSaveManagerHeroes(): void {
    const saveManager = SaveManager.getInstance()
    const currentSave = saveManager.getCurrentSave()

    if (!currentSave) {
      saveManager.createNewSave(1)
    }

    const save = saveManager.getCurrentSave() || saveManager.loadFromSlot(1)
    if (!save) return

    // 完整保留全部 5 位五虎名将（含尚未解锁状态），防止只写已解锁武将导致其余武将条目丢失
    const existingMap = new Map((save.heroes || []).filter(Boolean).map(h => [h.id, h]))
    for (const hero of this.heroConfigs.values()) {
      const prev = existingMap.get(hero.id)
      existingMap.set(hero.id, {
        id: hero.id,
        level: Math.max(prev?.level ?? 1, hero.level),
        star: Math.max(prev?.star ?? 1, hero.star),
        experience: Math.max(prev?.experience ?? 0, hero.experience),
        isUnlocked: Boolean(prev?.isUnlocked || hero.isUnlocked),
        equipment: hero.equipment
      })
    }

    save.heroes = Array.from(existingMap.values())
    saveManager.setCurrentSave(save)
  }

  /**
   * 处理失败（战败亦触发自动存档，记录当前进度与状态）
   */
  private handleDefeat(): void {
    this.battleState.status = 'defeat'
    this.isRunning = false

    this.updateSaveManagerHeroes()

    const result = this.endBattle()

    const saveManager = SaveManager.getInstance()
    saveManager.autoSave(result)

    if (this.onBattleEndCallback) {
      this.onBattleEndCallback(result)
    }
  }

  /**
   * 是否处于无尽试炼 / 乘胜北伐模式
   */
  isEndlessMode(): boolean {
    return (
      this.endlessTransitioned ||
      this.levelConfig.chapterId === 'endless' ||
      this.levelConfig.id === 'level_endless_tower'
    )
  }

  /**
   * 结束战斗
   */
  endBattle(): BattleResult {
    const deployedHeroIds = Array.from(this.deployedHeroEntities.values())
      .map(entity => entity.getHeroData().id)

    const isEndless = this.isEndlessMode()
    const highestWave = this.waveManager.getCurrentWave()
    let isNewRecord = false

    if (isEndless || this.battleState.status === 'victory') {
      const saveManager = SaveManager.getInstance()
      isNewRecord = saveManager.updateEndlessRecord(highestWave, this.totalKills, this.levelConfig.id)
    }

    const reactionTelemetry = ElementalReactionManager.getInstance().getBattleTelemetry()
    const longRangeHitsByHero = this.heroBattleManager.getLongRangeHitsByHero()

    return {
      levelId: this.levelConfig.id,
      isVictory: this.battleState.status === 'victory',
      elapsedTime: this.elapsedTime,
      remainingHealth: this.playerHealth,
      wavesCompleted: highestWave,
      deployedHeroIds,
      rewards: {
        soulStones: [],
        equipment: [],
        gems: [],
        gold: this.levelConfig.rewards.gold || 0,
        experience: this.levelConfig.rewards.experience || 0
      },
      stats: {
        totalKills: this.totalKills,
        eliteKills: this.eliteKills,
        bossKills: this.bossKills,
        highestWave,
        isEndless,
        isNewRecord,
        heroStats: this.heroBattleManager.getHeroBattleStats(),
        battleMetrics: {
          statusApplications: reactionTelemetry.statusApplications,
          reactionTriggers: reactionTelemetry.reactionTriggers,
          longRangeHitsByHero,
          aegisBrokenTotal: reactionTelemetry.aegisBrokenTotal
        }
      }
    }
  }

  getState(): BattleState {
    return this.battleState
  }

  getDeployGrid(): DeployGrid {
    return this.deployGrid
  }

  getDeployedTroops(): TroopEntity[] {
    return Array.from(this.deployedTroopEntities.values())
  }

  isHeroDeployed(heroId: string): boolean {
    for (const entity of this.deployedHeroEntities.values()) {
      if (entity.getHeroData().id === heroId) return true
    }
    return false
  }

  /**
   * 按 heroId 获取已上阵的武将实体
   */
  public getDeployedHeroEntityById(heroId: string): HeroEntity | null {
    for (const entity of this.deployedHeroEntities.values()) {
      if (entity.getHeroData().id === heroId) return entity
    }
    return null
  }

  /**
   * 查询已上阵武将的下一次【局内临阵晋升】军粮费用（0→1: 16粮，1→2: 28粮，2→3: 44粮，满阶返回 null）
   */
  public getHeroFieldPromotionCost(heroId: string): number | null {
    const entity = this.getDeployedHeroEntityById(heroId)
    if (!entity) return null
    const costs = [16, 28, 44]
    const rank = entity.getFieldRank()
    return rank < costs.length ? costs[rank] : null
  }

  /**
   * 消耗局内军粮对已上阵武将执行【临阵晋升】（每阶本局攻击 +18% / 攻速 +10%，至多 3 阶）
   * 解决五虎全齐后中后期军费溢出问题，完全属于局内策略消耗，不触碰局外 <= +50% 铁律。
   */
  public promoteDeployedHero(heroId: string): {
    success: boolean
    rank?: number
    cost?: number
    reason?: 'notDeployed' | 'maxRank' | 'insufficientCost'
  } {
    const entity = this.getDeployedHeroEntityById(heroId)
    if (!entity) return { success: false, reason: 'notDeployed' }
    const cost = this.getHeroFieldPromotionCost(heroId)
    if (cost === null) return { success: false, reason: 'maxRank' }
    if (!this.costManager.consumeCost(cost)) {
      return { success: false, cost, reason: 'insufficientCost' }
    }
    entity.upgradeFieldRank()
    this.battleState.currentCost = this.costManager.getCurrentCost()
    return { success: true, rank: entity.getFieldRank(), cost }
  }

  /**
   * 获取即将到来的下一波配置（用于敌营入口「下波敌情」预告）
   */
  public getNextWaveConfig(): { waveNumber: number; enemies: Array<{ enemyId: string; count: number }> } | null {
    const cur = this.waveManager.getCurrentWave()
    const nextWaveNum = cur + 1
    if (!this.isEndlessMode()) {
      if (cur >= this.levelConfig.waves.length) return null
      const w = this.levelConfig.waves[cur]
      return w ? { waveNumber: w.waveNumber, enemies: w.enemies } : null
    }
    if (cur < this.levelConfig.waves.length) {
      const w = this.levelConfig.waves[cur]
      return w ? { waveNumber: w.waveNumber, enemies: w.enemies } : null
    }
    const dyn = EndlessModeManager.generateWave(nextWaveNum)
    return { waveNumber: dyn.waveNumber, enemies: dyn.enemies }
  }

  getDeployCooldownRemaining(): number {
    return this.deployCooldownRemaining
  }

  /**
   * 是否处于【波间布阵期】允许全员自由拖拽换位
   */
  public canRepositionUnits(): boolean {
    if (!this.isRunning) return true
    return this.enemyManager.getEnemyCount() === 0
  }

  /**
   * 指定单位当前是否允许拖拽换位：
   * - 波间布阵期：全员自由换位；
   * - 战斗交火期：仅亲卫【骑兵】拥有战中驰援自由换位特权！
   */
  public canRepositionUnit(instanceId?: string): boolean {
    if (this.canRepositionUnits()) return true
    if (!instanceId) return false
    const troop = this.deployedTroopEntities.get(instanceId)
    return Boolean(troop && troop.getTroopData().type === 'cavalry')
  }

  /**
   * 开始拖拽已部署单位（波间布阵期全员可拖；交火期仅骑兵可随时驰援换位）
   */
  beginUnitDrag(instanceId: string): GridCell[] | null {
    if (!this.canRepositionUnit(instanceId)) {
      return null
    }
    const footprint = this.deployGrid.getFootprint(instanceId)
    if (!footprint) return null

    this.deployGrid.release(instanceId)
    return footprint
  }

  /**
   * 拖拽单位落到目标格（骑兵战中驰援换位落地触发 3s【机动冲锋】攻速 +45%）
   */
  dropUnitOnCell(instanceId: string, cell: GridCell, _originalFootprint: GridCell[]): MoveUnitResult {
    const heroEntity = this.deployedHeroEntities.get(instanceId)
    const troopEntity = heroEntity ? undefined : this.deployedTroopEntities.get(instanceId)

    if (!heroEntity && !troopEntity) {
      return { success: false, reason: 'invalidPosition' }
    }

    const footprint = heroEntity
      ? this.deployGrid.heroFootprint(cell)
      : (this.deployGrid.canPlaceFootprint([cell]) ? [cell] : null)

    if (!footprint) {
      const isOnPath = this.deployGrid.isPathCell(cell)
      return { success: false, reason: isOnPath ? 'onPath' : 'cellOccupied' }
    }

    this.deployGrid.occupy(footprint, instanceId)
    const position = this.footprintCenter(footprint)

    if (heroEntity) {
      heroEntity.setPosition(position.x, position.y)
      heroEntity.updateDeployedData({ position })
    } else if (troopEntity) {
      troopEntity.updatePosition(position)
      const orig = _originalFootprint[0]
      const actuallyMoved = !orig || orig.col !== cell.col || orig.row !== cell.row
      if (
        actuallyMoved &&
        troopEntity.getTroopData().type === 'cavalry' &&
        this.isRunning &&
        this.enemyManager.getEnemyCount() > 0
      ) {
        troopEntity.triggerChargeBuff(this.elapsedTime, 3000)
      }
    }

    return { success: true }
  }

  /**
   * 取消拖拽：恢复原脚印占用并把实体移回原位
   */
  cancelUnitDrag(instanceId: string, originalFootprint: GridCell[]): void {
    this.deployGrid.occupy(originalFootprint, instanceId)

    const position = this.footprintCenter(originalFootprint)
    const heroEntity = this.deployedHeroEntities.get(instanceId)
    if (heroEntity) {
      heroEntity.setPosition(position.x, position.y)
      return
    }
    const troopEntity = this.deployedTroopEntities.get(instanceId)
    if (troopEntity) {
      troopEntity.updatePosition(position)
    }
  }

  onEnemyKilled(callback: (enemy: EnemyEntity) => void): void {
    this.onEnemyKilledCallback = callback
  }

  onEnemyReachedExit(callback: (enemy: EnemyEntity) => void): void {
    this.onEnemyReachedExitCallback = callback
  }

  onWaveStart(callback: (wave: number) => void): void {
    this.onWaveStartCallback = callback
  }

  onBattleEnd(callback: (result: BattleResult) => void): void {
    this.onBattleEndCallback = callback
  }

  onHeroPlaced(callback: (hero: HeroEntity) => void): void {
    this.onHeroPlacedCallback = callback
  }

  onTroopPlaced(callback: (troop: TroopEntity) => void): void {
    this.onTroopPlacedCallback = callback
  }

  onWeatherChanged(callback: (weather: WeatherConfig, wave: number) => void): void {
    this.onWeatherChangedCallback = callback
  }

  onCampaignWave15Choice(callback: () => void): void {
    this.onCampaignWave15ChoiceCallback = callback
  }

  pause(): void {
    this.isPaused = true
  }

  resume(): void {
    this.isPaused = false
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused
  }

  togglePause(): boolean {
    this.isPaused = !this.isPaused
    return this.isPaused
  }

  isBattlePaused(): boolean {
    return this.isPaused
  }

  setTimeScale(scale: number): void {
    this.timeScale = Math.max(0.5, Math.min(5.0, scale))
  }

  getTimeScale(): number {
    return this.timeScale
  }

  canCallNextWaveEarly(): boolean {
    return (
      this.isRunning &&
      !this.isPaused &&
      !this.waveManager.isAllWavesComplete() &&
      (this.isEndlessMode() || this.waveManager.getCurrentWave() < this.levelConfig.waves.length)
    )
  }

  getNextWaveCountdown(): { waiting: boolean; progress: number; remainingSec: number } {
    return this.waveManager.getNextWaveCountdown()
  }

  /**
   * 提前击鼓迎敌：直接启动下一波，并奖励 +8 粮草
   */
  callNextWaveEarly(): { success: boolean; bonusCost: number } {
    if (!this.canCallNextWaveEarly()) {
      return { success: false, bonusCost: 0 }
    }
    const bonusCost = 8
    this.costManager.addCost(bonusCost)
    this.battleState.currentCost = this.costManager.getCurrentCost()
    this.waveManager.startNextWave()
    return { success: true, bonusCost }
  }

  reset(): void {
    this.costManager.reset(this.levelConfig.playerStartCost)
    this.waveManager.reset()
    this.enemyManager.reset()
    this.heroBattleManager.reset()
    const reactionMgr = ElementalReactionManager.getInstance(this.scene, this.enemyManager)
    reactionMgr.reset()
    reactionMgr.setOnReactionTriggered((rxRes) => {
      this.heroBattleManager.recordReactionContribution(rxRes)
      if (this.augmentManager.hasSpecialAugment('aug_grass_boats')) {
        this.heroBattleManager.reduceAllActiveSkillCooldowns(1200)
        this.augmentManager.addEnergy(8)
      }
    })
    reactionMgr.setOnBossAegisShattered((enemy) => {
      this.augmentManager.addEnergy(35)
      if (this.augmentManager.hasSpecialAugment('aug_bagua_miracle')) {
        enemy.applyArmorBreak?.(10000, 0.40)
        enemy.applyHeavy?.(10000, 0.40, 0.40)
        this.heroBattleManager.resetAllActiveSkillCooldowns()
      }
    })
    this.troopBattleManager.reset()
    this.deployGrid.reset()
    this.weatherSystem.reset()
    this.deployedHeroEntities.clear()
    this.deployedTroopEntities.clear()

    this.playerHealth = this.levelConfig.playerStartHealth
    this.elapsedTime = 0
    this.isRunning = false
    this.isPaused = false
    this.lastNotifiedWave = 0
    this.lastClearedWave = 0
    this.deployCooldownRemaining = 0
    this.endlessTransitioned = false
    this.awaitingCampaignWave15Choice = false

    this.militarySituationManager.reset()
    this.augmentManager.reset()

    this.battleState = {
      status: 'preparing',
      levelId: this.levelConfig.id,
      currentWave: 0,
      totalWaves: this.levelConfig.waves.length,
      currentCost: this.costManager.getCurrentCost(),
      playerHealth: this.playerHealth,
      deployedHeroes: [],
      activeEnemies: [],
      elapsedTime: 0
    }
  }

  public pauseBattle(): void {
    this.isPaused = true
    this.battleState.status = 'paused'
  }

  public resumeBattle(): void {
    this.isPaused = false
    this.battleState.status = 'running'
  }

  public getWeatherSystem(): WeatherSystem {
    return this.weatherSystem
  }

  public getMilitarySituationManager(): MilitarySituationManager {
    return this.militarySituationManager
  }

  public onMilitarySituation(callback: (situation: MilitarySituation) => void): void {
    this.onMilitarySituationCallback = callback
  }

  public applyMilitaryTactic(type: MilitaryTacticType): void {
    const tactic = this.militarySituationManager.selectTactic(type)
    if (tactic) {
      if (tactic.costDeduction && tactic.costDeduction > 0) {
        this.costManager.consumeCost(tactic.costDeduction)
      }
      if (tactic.grantRerolls && tactic.grantRerolls > 0) {
        this.augmentManager.grantRerolls(tactic.grantRerolls)
      }
      if (tactic.modifiers.reactionDamageMultiplier) {
        ElementalReactionManager.getInstance().setReactionDamageMultiplier(
          tactic.modifiers.reactionDamageMultiplier
        )
      }
    }
    this.resumeBattle()
  }

  public getAugmentManager(): AugmentManager {
    return this.augmentManager
  }

  public getMaxPlayerHealth(): number {
    return this.maxPlayerHealth
  }

  public getDeployedHeroIds(): string[] {
    return Array.from(this.deployedHeroEntities.values()).map(h => h.getHeroData().id)
  }

  public getDeployedWuXing(): WuXing[] {
    return Array.from(this.deployedHeroEntities.values()).map(h => h.getHeroData().wuXing)
  }

  public getUnlockedHeroIds(): string[] {
    return Array.from(this.heroConfigs.values())
      .filter(h => h.isUnlocked)
      .map(h => h.id)
  }

  public getUnlockedWuXing(): WuXing[] {
    return Array.from(this.heroConfigs.values())
      .filter(h => h.isUnlocked)
      .map(h => h.wuXing)
  }

  /**
   * 汇总当前战局的阵容、阵脉、天时与来敌统帅情报，供「军师定计」三选一弹窗实时评估与高亮推荐
   */
  public getTacticalDraftContext(): AugmentTacticalContext {
    const isEndless = this.isEndlessMode()
    const rawWave = this.waveManager.getCurrentWave()
    const effectiveWave = Math.max(1, rawWave)
    const activeEnemies = this.enemyManager.getActiveEnemies()
    const activeBoss = activeEnemies.find(e => e.getEnemyData().type === 'boss')

    // 战役模式第 15 波镇守主帅 ID
    let stageBossId: string | undefined
    if (!isEndless && this.levelConfig.waves.length >= 15) {
      const wave15 = this.levelConfig.waves[14]
      const bossEntry = wave15?.enemies.find(e => getEnemyConfig(e.enemyId)?.type === 'boss')
      stageBossId = bossEntry?.enemyId
    }

    // 当前在场或本段即将登场的统帅 Boss ID
    let upcomingBossId: string | undefined
    if (activeBoss) {
      upcomingBossId = activeBoss.getEnemyData().id
    } else if (!isEndless) {
      const seg = this.weatherSystem.getSegmentIndex(effectiveWave)
      upcomingBossId = seg <= 1
        ? this.weatherSystem.getWeatherForSegment(seg).vanguardBossId
        : stageBossId
    } else {
      const nextBossWave = Math.ceil(effectiveWave / 5) * 5
      const bossWaveCfg = EndlessModeManager.generateWave(nextBossWave)
      const bossEntry = bossWaveCfg.enemies.find(e => getEnemyConfig(e.enemyId)?.type === 'boss')
      upcomingBossId = bossEntry?.enemyId
    }

    // 汇总当前在场与下波敌军 ID（用于识别重甲/疾行/高韧/高血来敌特征）
    const enemyIdSet = new Set<string>()
    for (const e of activeEnemies) {
      enemyIdSet.add(e.getEnemyData().id)
    }
    const nextWave = this.getNextWaveConfig()
    if (nextWave) {
      for (const item of nextWave.enemies) {
        enemyIdSet.add(item.enemyId)
      }
    }

    const activeLeylinePairs: Array<[WuXing, WuXing]> = this.heroBattleManager
      .getLeylineConnections()
      .map(conn => [conn.sourceWuXing, conn.targetWuXing])

    return {
      mode: 'battle',
      currentWave: effectiveWave,
      isEndless,
      deployedHeroIds: this.getDeployedHeroIds(),
      deployedWuXing: this.getDeployedWuXing(),
      availableHeroIds: this.getUnlockedHeroIds(),
      availableWuXing: this.getUnlockedWuXing(),
      activeLeylinePairs,
      currentWeatherId: this.weatherSystem.getCurrentWeather().id,
      nextWeatherId: this.weatherSystem.getNextWeatherForecast().id,
      secondaryWeatherId: this.weatherSystem.getCurrentSecondaryWeather()?.id ?? null,
      upcomingBossId,
      isBossActiveOnField: Boolean(activeBoss),
      stageBossId,
      upcomingEnemyIds: Array.from(enemyIdSet),
      playerHealth: this.playerHealth,
      maxPlayerHealth: this.maxPlayerHealth,
      activeAugmentIds: this.augmentManager.getActiveAugments().map(a => a.id)
    }
  }

  public getHeroBattleManager(): HeroBattleManager {
    return this.heroBattleManager
  }
}