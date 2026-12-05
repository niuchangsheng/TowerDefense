import { EnemyEntity } from '@/entities/EnemyEntity'
import { HeroEntity } from '@/entities/HeroEntity'
import { DamageCalculator } from '../battle/DamageCalculator'
import { WeatherSystem } from '../battle/WeatherSystem'
import { SkillManager, SkillExecutor } from '../skill'
import { CharacterAttackFX } from '@/effects/CharacterAttackFX'
import { WeaponFX, WeaponType } from '@/effects/WeaponFX'
import { playWeaponAttackFX, WeaponVisualType } from '@/render'
import { GemAttackEffectManager } from '@/effects/GemAttackEffectManager'
import { ArtifactResonanceEffectManager } from '@/effects/ArtifactResonanceEffectManager'
import { EquipmentManager } from '../equipment/EquipmentManager'
import { AugmentManager } from '../augment/AugmentManager'
import { MilitarySituationManager } from '../military/MilitarySituationManager'
import { ElementalReactionManager, HandleAttackOptions } from '../elemental/ElementalReactionManager'
import { getActiveSkill } from '@/data/skills'
import { getStarAttachmentRate, getStarAegisBreakBonus, getHeroConfig } from '@/data/heroes'
import { WuXing, WuXingGenerate, LeylineConnection, HeroBattleStatEntry, ElementalReactionResult } from '@/types'
import Phaser from 'phaser'

/** 160px 五行相生阵脉连线最大距离 */
export const LEYLINE_MAX_DISTANCE = 160

/**
 * 英雄战斗管理器
 * 管理英雄的攻击逻辑、四乘区伤害结算、160px 五行相生阵脉连线与技能触发
 */
export class HeroBattleManager {
  private deployedHeroes: Map<string, HeroEntity>
  private enemyManager: any  // EnemyManager类型，避免循环依赖
  private skillManager: SkillManager
  private skillExecutor: SkillExecutor
  private augmentManager?: AugmentManager
  private militarySituationManager?: MilitarySituationManager
  private weatherSystem?: WeatherSystem
  private zhaoyunCombos: Map<string, number> = new Map() // 赵云连击计数: targetId -> 命中次数
  private machaoStacks: Map<string, number> = new Map() // 马超战意层数: instanceId -> 层数 (至多5层)
  private guanyuAttackCounter: Map<string, number> = new Map() // 关羽3★特质每3刀必挂木毒计数
  private zhangfeiAttackCounter: Map<string, number> = new Map() // 张飞3★特质每4击震波计数
  private heroStatsMap: Map<string, HeroBattleStatEntry> = new Map() // 战功榜统计：heroId -> 战功条目

  // 攻击特效（零素材水墨/武器特效 + 音效）
  private scene: Phaser.Scene
  private attackFX: CharacterAttackFX
  private weaponFX: WeaponFX

  /** 每名武将远距命中计数（用于黄忠等名将传记试炼真实战绩校验） */
  private longRangeHitsByHero: Map<string, number> = new Map()

  public getLongRangeHitsByHero(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [k, v] of this.longRangeHitsByHero.entries()) {
      out[k] = v
    }
    return out
  }

  constructor(scene: Phaser.Scene, enemyManager: any) {
    this.scene = scene
    this.deployedHeroes = new Map()
    this.enemyManager = enemyManager
    this.skillManager = new SkillManager()
    this.skillExecutor = new SkillExecutor(scene, this.skillManager, enemyManager)
    this.attackFX = new CharacterAttackFX(scene)
    this.weaponFX = new WeaponFX(scene, this.attackFX)
    // 战斗中多英雄高频攻击：给"命中顿帧"做节流，避免一直卡顿
    this.weaponFX.setHitStopGap(650)
  }

  /** 武将 → 武器映射（后续新增武将/弓手在此扩展） */
  private getWeaponType(heroId: string): WeaponType {
    switch (heroId) {
      case 'hero_guanyu':
        return 'blade' // 青龙偃月刀
      case 'hero_zhangfei':
        return 'spear' // 丈八蛇矛（长矛表现）
      case 'hero_zhaoyun':
        return 'spear' // 龙胆亮银枪
      case 'hero_machao':
        return 'spear' // 虎头湛金枪
      case 'hero_huangzhong':
        return 'bow' // 射日万石弓
      default:
        return 'spear'
    }
  }

  /**
   * 添加英雄
   */
  addHero(heroEntity: HeroEntity): void {
    const deployedData = heroEntity.getDeployedData()
    const heroData = heroEntity.getHeroData()
    this.deployedHeroes.set(deployedData.instanceId, heroEntity)
    this.ensureHeroStatEntry(heroData.id, heroData.name, heroData.wuXing)

    // 初始化英雄技能
    this.skillManager.initHeroSkills(
      heroData.passiveSkillId,
      heroData.activeSkillId
    )
  }

  /**
   * 确保武将战功条目已初始化
   */
  public ensureHeroStatEntry(heroId: string, heroName?: string, wuXing?: string): HeroBattleStatEntry {
    let entry = this.heroStatsMap.get(heroId)
    if (!entry) {
      const cfg = getHeroConfig(heroId)
      entry = {
        heroId,
        heroName: heroName || cfg?.name || heroId,
        wuXing: wuXing || cfg?.wuXing || 'wood',
        directDamage: 0,
        reactionDamage: 0,
        totalDamage: 0,
        reactionCount: 0,
        aegisBrokenGrids: 0,
        kills: 0
      }
      this.heroStatsMap.set(heroId, entry)
    }
    return entry
  }

  /**
   * 记录武将直伤（普攻/战法/特质）与斩敌数
   */
  public recordDirectDamage(heroId: string, damage: number, kills: number = 0): void {
    if (!heroId || (damage <= 0 && kills <= 0)) return
    const entry = this.ensureHeroStatEntry(heroId)
    const addDmg = Math.max(0, Math.round(damage))
    entry.directDamage += addDmg
    entry.totalDamage = entry.directDamage + entry.reactionDamage
    if (kills > 0) {
      entry.kills += kills
    }
  }

  /**
   * 记录五行相生反应贡献（遵循【相生共鸣取优法则】：主基数将 80% / 协力搭档 20%，双将均记 1 次相生协同）
   */
  public recordReactionContribution(result: ElementalReactionResult): void {
    const primaryId = result.primaryHeroId
    const assistId = result.assistHeroId
    const totalRxDmg = Math.max(0, Math.round(result.totalReactionDamage ?? result.extraDamage ?? 0))
    const primaryShare = Math.round(result.primaryDamageShare ?? totalRxDmg)
    const assistShare = Math.round(result.assistDamageShare ?? Math.max(0, totalRxDmg - primaryShare))
    const aegisBroken = result.aegisGridsBroken ?? 0

    if (primaryId) {
      const primaryEntry = this.ensureHeroStatEntry(primaryId)
      primaryEntry.reactionDamage += primaryShare
      primaryEntry.totalDamage = primaryEntry.directDamage + primaryEntry.reactionDamage
      primaryEntry.reactionCount += 1
      primaryEntry.aegisBrokenGrids = Number((primaryEntry.aegisBrokenGrids + aegisBroken).toFixed(2))
    }

    if (assistId && assistId !== primaryId) {
      const assistEntry = this.ensureHeroStatEntry(assistId)
      assistEntry.reactionDamage += assistShare
      assistEntry.totalDamage = assistEntry.directDamage + assistEntry.reactionDamage
      assistEntry.reactionCount += 1
    }
  }

  /**
   * 获取按总伤害降序排列的参战武将战功统计列表
   */
  public getHeroBattleStats(): HeroBattleStatEntry[] {
    for (const hero of this.deployedHeroes.values()) {
      const d = hero.getHeroData()
      this.ensureHeroStatEntry(d.id, d.name, d.wuXing)
    }
    return Array.from(this.heroStatsMap.values()).sort((a, b) => b.totalDamage - a.totalDamage)
  }

  /**
   * 移除英雄
   */
  removeHero(instanceId: string): HeroEntity | null {
    const heroEntity = this.deployedHeroes.get(instanceId)
    if (heroEntity) {
      this.deployedHeroes.delete(instanceId)
      return heroEntity
    }
    return null
  }

  /**
   * 计算场上所有 160px 五行相生阵脉连线
   * 当两名具有相生关系的武将部署距离 <= 160px 时，结成相生阵脉
   */
  public getLeylineConnections(): LeylineConnection[] {
    const heroes = Array.from(this.deployedHeroes.values())
    const connections: LeylineConnection[] = []

    for (let i = 0; i < heroes.length; i++) {
      for (let j = i + 1; j < heroes.length; j++) {
        const h1 = heroes[i]
        const h2 = heroes[j]
        const d1 = h1.getDeployedData()
        const d2 = h2.getDeployedData()
        const wx1 = h1.getHeroData().wuXing
        const wx2 = h2.getHeroData().wuXing

        const isGenerating = WuXingGenerate[wx1] === wx2 || WuXingGenerate[wx2] === wx1
        if (!isGenerating) continue

        const dist = Phaser.Math.Distance.Between(
          d1.position.x,
          d1.position.y,
          d2.position.x,
          d2.position.y
        )

        if (dist <= LEYLINE_MAX_DISTANCE) {
          connections.push({
            sourceHeroId: d1.instanceId,
            targetHeroId: d2.instanceId,
            sourceWuXing: wx1,
            targetWuXing: wx2,
            distance: dist
          })
        }
      }
    }

    return connections
  }

  /**
   * 获取指定英雄在 160px 内的【全部】相生阵脉搭档（按距离由近及远排序；五虎成环时至多 2 名：生我者 + 我生者）
   */
  public getHeroLeylinePartners(instanceId: string): HeroEntity[] {
    const hero = this.deployedHeroes.get(instanceId)
    if (!hero) return []

    const d1 = hero.getDeployedData()
    const wx1 = hero.getHeroData().wuXing
    const matched: Array<{ partner: HeroEntity; dist: number }> = []

    for (const [otherId, otherHero] of this.deployedHeroes.entries()) {
      if (otherId === instanceId) continue
      const wx2 = otherHero.getHeroData().wuXing
      if (WuXingGenerate[wx1] !== wx2 && WuXingGenerate[wx2] !== wx1) continue

      const d2 = otherHero.getDeployedData()
      const dist = Phaser.Math.Distance.Between(d1.position.x, d1.position.y, d2.position.x, d2.position.y)
      if (dist <= LEYLINE_MAX_DISTANCE) {
        matched.push({ partner: otherHero, dist })
      }
    }

    matched.sort((a, b) => a.dist - b.dist)
    return matched.map(m => m.partner)
  }

  /**
   * 获取指定英雄最近的 160px 相生阵脉搭档（兼容旧单搭档接口）
   */
  public getHeroLeylinePartner(instanceId: string): HeroEntity | null {
    const partners = this.getHeroLeylinePartners(instanceId)
    return partners.length > 0 ? partners[0] : null
  }

  /**
   * 判断敌军是否处于英雄与其指定 160px 相生阵脉搭档的双人射程交叠区内
   */
  public isEnemyInLeylineOverlap(hero: HeroEntity, partner: HeroEntity | null, target: EnemyEntity): boolean {
    if (!partner) return false
    const rangeBonus = this.augmentManager ? this.augmentManager.getAttackRangeBonus() : 0

    const pos1 = hero.getDeployedData().position
    let range1 = hero.getEffectiveStats().attackRange + rangeBonus
    if (hero.getHeroData().id === 'hero_huangzhong' && (hero.getHeroData().star ?? 1) >= 3) {
      range1 *= 1.25
    }
    const dist1 = Phaser.Math.Distance.Between(pos1.x, pos1.y, target.x, target.y)
    if (dist1 > range1) return false

    const pos2 = partner.getDeployedData().position
    let range2 = partner.getEffectiveStats().attackRange + rangeBonus
    if (partner.getHeroData().id === 'hero_huangzhong' && (partner.getHeroData().star ?? 1) >= 3) {
      range2 *= 1.25
    }
    const dist2 = Phaser.Math.Distance.Between(pos2.x, pos2.y, target.x, target.y)
    return dist2 <= range2
  }

  /**
   * 计算目标敌军实际处于该英雄哪几个 160px 相生阵脉搭档的射程交叠区内
   * 彻底杜绝五虎成环时「近邻夺锁导致原搭档丢失 +35% 阵脉增伤与破壁」的问题
   */
  public getLeylineOverlapWuXings(hero: HeroEntity, partners: HeroEntity[], target: EnemyEntity): WuXing[] {
    const overlapWuXings: WuXing[] = []
    for (const partner of partners) {
      if (this.isEnemyInLeylineOverlap(hero, partner, target)) {
        const wx = partner.getHeroData().wuXing
        if (!overlapWuXings.includes(wx)) {
          overlapWuXings.push(wx)
        }
      }
    }
    return overlapWuXings
  }

  /**
   * 统一构建目标敌军的完整五行反应上下文（普攻、主动战法、专属神兵、锦囊追加共用）
   */
  private buildHeroReactionOptions(
    hero: HeroEntity,
    target: EnemyEntity,
    overrides?: Partial<HandleAttackOptions>
  ): HandleAttackOptions {
    const heroData = hero.getHeroData()
    const stats = hero.getEffectiveStats()
    const deployedData = hero.getDeployedData()
    const reactionMgr = ElementalReactionManager.getInstance(this.scene, this.enemyManager)
    const enemyKey = ElementalReactionManager.resolveEnemyKey(target)

    const partners = this.getHeroLeylinePartners(deployedData.instanceId)
    const partnerWuXings = partners.map(p => p.getHeroData().wuXing)
    const overlapWuXings = this.getLeylineOverlapWuXings(hero, partners, target)

    const weatherBonus = this.weatherSystem ? this.weatherSystem.getDamageIncreaseBonus(heroData.wuXing) : 0
    const enemyVuln = typeof target.isVulnerabilityBroken === 'function' && target.isVulnerabilityBroken() ? 0.50 : 0
    const augmentVuln = this.augmentManager ? this.augmentManager.getVulnerabilityBonus() : 0
    const fiveCycleExtraVuln = this.augmentManager?.hasSpecialAugment('aug_five_cycle')
      ? Math.max(0, Math.min(5, reactionMgr.getActiveStatusCount(enemyKey)) * 0.15 - 0.35)
      : 0

    return {
      attackerHeroId: heroData.id,
      critRate: stats.critRate ?? 0.10,
      critDamage: stats.critDamage ?? 0.50,
      leylinePartnerWuXing: partnerWuXings[0],
      leylinePartnerWuXings: partnerWuXings,
      leylineOverlapWuXings: overlapWuXings,
      inLeylineOverlap: overlapWuXings.length > 0,
      weatherDamageBonus: weatherBonus,
      vulnerabilityBonus: enemyVuln + augmentVuln + fiveCycleExtraVuln,
      aegisBreakBonus: getStarAegisBreakBonus(heroData.star ?? 1),
      statusDurationMultiplier: this.augmentManager?.hasSpecialAugment('aug_empty_city') ? 1.45 : 1.0,
      stationaryBleedFull: Boolean(this.augmentManager?.hasSpecialAugment('aug_machao_cavalry')),
      ...overrides
    }
  }

  /**
   * 更新所有英雄的攻击和技能
   * @param deltaTime 时间增量（毫秒）
   * @param currentTime 当前时间（毫秒）
   * @returns 死亡的敌人列表
   */
  update(deltaTime: number, currentTime: number): EnemyEntity[] {
    const killedEnemies: EnemyEntity[] = []

    // 更新技能冷却
    this.skillManager.updateCooldowns(deltaTime)

    for (const heroEntity of this.deployedHeroes.values()) {
      // 更新技能冷却显示
      this.updateSkillCooldownDisplay(heroEntity)

      // 检查并触发主动技能（自动模式）
      this.checkAutoSkill(heroEntity)

      // 执行普攻
      const killed = this.checkAndAttack(heroEntity, currentTime)
      if (killed) {
        killedEnemies.push(killed)
      }
    }

    return killedEnemies
  }

  /**
   * 更新英雄技能冷却显示
   */
  private updateSkillCooldownDisplay(hero: HeroEntity): void {
    const heroData = hero.getHeroData()
    const activeSkillId = heroData.activeSkillId

    if (!activeSkillId) return

    const progress = this.skillManager.getCooldownProgress(activeSkillId)
    hero.updateSkillCooldownDisplay(progress)
  }

  /**
   * 检查主动技能智能自动触发
   * 规则：不面对空地施放；只有当范围内敌人数量 >= 2 或存在精英/首领时方自动开大
   */
  private checkAutoSkill(hero: HeroEntity): void {
    const heroData = hero.getHeroData()
    const activeSkillId = heroData.activeSkillId

    if (!activeSkillId) return

    const skillState = this.skillManager.getSkillState(activeSkillId)
    if (!skillState || !skillState.isAutoActive || !skillState.isReady) return

    const skillConfig = getActiveSkill(activeSkillId)
    if (!skillConfig) return

    const hasEmptyCity = Boolean(this.augmentManager?.hasSpecialAugment('aug_empty_city'))
    const skillRangeMul = hasEmptyCity ? 1.55 : 1.0
    const skillDmgMul = hasEmptyCity ? 1.55 : 1.0
    const range = Math.round((skillConfig.effect.range || 200) * skillRangeMul)
    const deployedData = hero.getDeployedData()
    const enemiesInRange: EnemyEntity[] = this.enemyManager.getEnemiesInRange(deployedData.position, range)
    if (!enemiesInRange || enemiesInRange.length === 0) return

    const hasHighThreat = enemiesInRange.some(e => {
      const type = e.getEnemyData().type
      return type === 'boss' || type === 'elite'
    })

    // 敌军稀少时保留技能，等待战机或玩家手动强令
    if (enemiesInRange.length < 2 && !hasHighThreat) {
      return
    }

    // 执行主动技能
    const res = this.skillExecutor.executeSkill(
      activeSkillId,
      deployedData.position,
      hero,
      undefined,
      {
        damageMultiplier: skillDmgMul,
        rangeMultiplier: skillRangeMul,
        buildReactionOptions: (target) => this.buildHeroReactionOptions(hero, target)
      }
    )
    if (res !== null) {
      this.recordDirectDamage(heroData.id, res.damageDealt, res.killedEnemies.length)
      if ((heroData.star ?? 1) >= 5 && this.augmentManager) {
        // 5★ 无双天命：每次释放主动战法额外为【军令台】注入 +8% 锦囊充能
        this.augmentManager.addEnergy(8)
      }
      this.tryTriggerLongzhongSynergySkill(hero)
    }
  }

  /**
   * 玩家手动强制施放主动技能（快捷键 1/2/3 或点击武将）
   * @param heroIdentifier 英雄部署索引(0, 1, 2) 或 instanceId 或 heroId
   */
  public manualCastSkill(heroIdentifier: string | number): boolean {
    let heroEntity: HeroEntity | undefined
    if (typeof heroIdentifier === 'number') {
      const heroes = Array.from(this.deployedHeroes.values())
      heroEntity = heroes[heroIdentifier]
    } else {
      heroEntity = this.deployedHeroes.get(heroIdentifier) ||
        Array.from(this.deployedHeroes.values()).find(h => h.getHeroData().id === heroIdentifier)
    }
    if (!heroEntity) return false

    const heroData = heroEntity.getHeroData()
    const activeSkillId = heroData.activeSkillId
    if (!activeSkillId) return false

    const skillState = this.skillManager.getSkillState(activeSkillId)
    if (!skillState || !skillState.isReady) return false

    const hasEmptyCity = Boolean(this.augmentManager?.hasSpecialAugment('aug_empty_city'))
    const skillRangeMul = hasEmptyCity ? 1.55 : 1.0
    const skillDmgMul = hasEmptyCity ? 1.55 : 1.0

    const deployedData = heroEntity.getDeployedData()
    const result = this.skillExecutor.executeSkill(
      activeSkillId,
      deployedData.position,
      heroEntity,
      undefined,
      {
        damageMultiplier: skillDmgMul,
        rangeMultiplier: skillRangeMul,
        buildReactionOptions: (target) => this.buildHeroReactionOptions(heroEntity!, target)
      }
    )
    if (result !== null) {
      this.recordDirectDamage(heroData.id, result.damageDealt, result.killedEnemies.length)
      if ((heroData.star ?? 1) >= 5 && this.augmentManager) {
        // 5★ 无双天命：每次释放主动战法额外为【军令台】注入 +8% 锦囊充能
        this.augmentManager.addEnergy(8)
      }
      this.tryTriggerLongzhongSynergySkill(heroEntity)
    }
    return result !== null
  }

  /**
   * 《隆中三分》：当任意武将释放主动战法时，场上与其存在「五行相生关系」的另一名武将有 60% 概率立即零冷却协同释放一次主动战法
   */
  private tryTriggerLongzhongSynergySkill(caster: HeroEntity): void {
    if (!this.augmentManager?.hasSpecialAugment('aug_longzhong_plan')) return
    if (Math.random() > 0.60) return

    const casterWuXing = caster.getHeroData().wuXing
    const casterId = caster.getDeployedData().instanceId
    const candidates: HeroEntity[] = []

    for (const [id, otherHero] of this.deployedHeroes.entries()) {
      if (id === casterId) continue
      const wx = otherHero.getHeroData().wuXing
      if (WuXingGenerate[casterWuXing] === wx || WuXingGenerate[wx] === casterWuXing) {
        candidates.push(otherHero)
      }
    }

    if (candidates.length === 0) return
    const partner = candidates[Math.floor(Math.random() * candidates.length)]
    const partnerData = partner.getHeroData()
    if (!partnerData.activeSkillId) return

    const hasEmptyCity = Boolean(this.augmentManager?.hasSpecialAugment('aug_empty_city'))
    const skillRangeMul = hasEmptyCity ? 1.55 : 1.0
    const skillDmgMul = hasEmptyCity ? 1.55 : 1.0
    const partnerPos = partner.getDeployedData().position

    const synRes = this.skillExecutor.executeSkill(
      partnerData.activeSkillId,
      partnerPos,
      partner,
      undefined,
      {
        damageMultiplier: skillDmgMul,
        rangeMultiplier: skillRangeMul,
        ignoreCooldown: true,
        buildReactionOptions: (target) => this.buildHeroReactionOptions(partner, target)
      }
    )
    if (synRes) {
      this.recordDirectDamage(partnerData.id, synRes.damageDealt, synRes.killedEnemies.length)
      this.attackFX.damageText({ x: partnerPos.x, y: partnerPos.y - 32 }, '【隆中合击】', { color: '#ffd54f' })
    }
  }

  /**
   * 缩减所有在场武将的主动战法剩余冷却时间（如《草船借箭》每次相生反应缩减 1.2s）
   */
  public reduceAllActiveSkillCooldowns(amountMs: number): void {
    for (const hero of this.deployedHeroes.values()) {
      const activeSkillId = hero.getHeroData().activeSkillId
      if (activeSkillId) {
        this.skillManager.reduceCooldown(activeSkillId, amountMs)
      }
    }
  }

  /**
   * 立即重置所有在场武将的主动战法冷却（如《八门金锁》破盾瞬间全军战法刷新）
   */
  public resetAllActiveSkillCooldowns(): void {
    for (const hero of this.deployedHeroes.values()) {
      const activeSkillId = hero.getHeroData().activeSkillId
      if (activeSkillId) {
        this.skillManager.reduceCooldown(activeSkillId, 999999)
      }
    }
  }

  public setAugmentManager(augmentManager: AugmentManager): void {
    this.augmentManager = augmentManager
  }

  public setMilitarySituationManager(militarySituationManager: MilitarySituationManager): void {
    this.militarySituationManager = militarySituationManager
  }

  public setWeatherSystem(weatherSystem: WeatherSystem): void {
    this.weatherSystem = weatherSystem
  }

  /**
   * 检查攻击条件并执行攻击
   */
  private checkAndAttack(hero: HeroEntity, currentTime: number): EnemyEntity | null {
    const deployedData = hero.getDeployedData()
    const heroData = hero.getHeroData()
    const stats = hero.getEffectiveStats()

    // 计算攻击间隔（考虑锦囊攻速加成 + 局内临阵晋升攻速 + 马超 3★ 特质射程内流血敌军攻速加成 + 军情加成 + 《空城抚琴》普攻攻速 -20%）
    let speedBonus = (this.augmentManager ? this.augmentManager.getAttackSpeedBonus() : 0) +
      (typeof hero.getFieldRankSpeedBonus === 'function' ? hero.getFieldRankSpeedBonus() : 0)
    if (this.augmentManager?.hasSpecialAugment('aug_empty_city')) {
      speedBonus -= 0.20
    }

    // 马超 3★ 特质【神威天将】：射程内每有 1 名处于【金·裂】流血状态的敌军，攻击速度提升 +6%（最高 6 层 +36%）
    if (heroData.id === 'hero_machao' && (heroData.star ?? 1) >= 3) {
      const reactionMgr = ElementalReactionManager.getInstance(this.scene, this.enemyManager)
      const rangeBonus = this.augmentManager ? this.augmentManager.getAttackRangeBonus() : 0
      const enemiesInRange: EnemyEntity[] = this.enemyManager.getEnemiesInRange(
        deployedData.position,
        stats.attackRange + rangeBonus
      )
      const bleedingCount = Math.min(
        6,
        enemiesInRange.filter(e => reactionMgr.hasStatus(ElementalReactionManager.resolveEnemyKey(e), 'bleed')).length
      )
      speedBonus += bleedingCount * 0.06
    }

    let effectiveSpeed = stats.attackSpeed * (1 + speedBonus)
    if (this.militarySituationManager && stats.attackRange <= 150) {
      effectiveSpeed *= this.militarySituationManager.getMeleeAttackSpeedMultiplier()
    }
    const attackInterval = DamageCalculator.calculateAttackInterval(effectiveSpeed)

    // 张飞 3★ 特质【断桥喝水】：处于张飞射程内的敌军，其身上的【土·重】持续时间暂停衰减
    if (heroData.id === 'hero_zhangfei' && (heroData.star ?? 1) >= 3) {
      const reactionMgr = ElementalReactionManager.getInstance(this.scene, this.enemyManager)
      const rangeBonus = this.augmentManager ? this.augmentManager.getAttackRangeBonus() : 0
      const enemiesInRange: EnemyEntity[] = this.enemyManager.getEnemiesInRange(
        deployedData.position,
        stats.attackRange + rangeBonus
      )
      for (const e of enemiesInRange) {
        if (reactionMgr.hasStatus(ElementalReactionManager.resolveEnemyKey(e), 'heavy') || e.isHeavy?.()) {
          e.applyHeavy(2500)
        }
      }
    }

    // 检查是否可以攻击（冷却时间）
    if (currentTime - deployedData.lastAttackTime < attackInterval) {
      return null
    }

    // 选择目标
    const target = this.selectTarget(hero)
    if (!target) {
      return null
    }

    // 执行攻击
    const killed = this.executeAttack(hero, target, currentTime)

    // 更新上次攻击时间
    hero.updateLastAttackTime(currentTime)

    return killed
  }

  /**
   * 选择攻击目标
   * 策略：默认【先登 (first)】优先锁路径进度最靠前敌军（防止漏快怪/Boss 且保证 160px 阵脉搭档同体集火），
   * 支持单将自由切换【擒王 (boss)】/【强敌 (strongest)】/【最近 (closest)】四档优先级。
   */
  private selectTarget(hero: HeroEntity): EnemyEntity | null {
    const deployedData = hero.getDeployedData()
    const heroData = hero.getHeroData()
    const stats = hero.getEffectiveStats()
    const rangeBonus = this.augmentManager ? this.augmentManager.getAttackRangeBonus() : 0
    let effectiveRange = stats.attackRange + rangeBonus
    // 黄忠 3★ 特质【定军斩渊】：射程额外 +25%
    if (heroData.id === 'hero_huangzhong' && (heroData.star ?? 1) >= 3) {
      effectiveRange *= 1.25
    }
    if (this.militarySituationManager && stats.attackRange > 150) {
      effectiveRange *= this.militarySituationManager.getRangedRangeMultiplier()
    }

    const mode = typeof hero.getTargetPriority === 'function' ? hero.getTargetPriority() : 'first'
    if (mode === 'closest') {
      return this.enemyManager.getNearestEnemy(deployedData.position, effectiveRange)
    }

    const candidates: EnemyEntity[] | undefined = this.enemyManager.getEnemiesInRange?.(
      deployedData.position,
      effectiveRange
    )
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return this.enemyManager.getNearestEnemy(deployedData.position, effectiveRange)
    }

    let best = candidates[0]
    const tierWeight = (type: string): number => (type === 'boss' ? 3 : type === 'elite' ? 2 : 1)

    for (let i = 1; i < candidates.length; i++) {
      const cand = candidates[i]
      const cData = cand.getEnemyData()
      const bData = best.getEnemyData()
      const cProg = cData.pathProgress ?? 0
      const bProg = bData.pathProgress ?? 0

      if (mode === 'boss') {
        const ct = tierWeight(cData.type)
        const bt = tierWeight(bData.type)
        if (ct > bt || (ct === bt && cProg > bProg)) {
          best = cand
        }
      } else if (mode === 'strongest') {
        const ch = cData.currentHealth ?? 0
        const bh = bData.currentHealth ?? 0
        if (ch > bh || (ch === bh && cProg > bProg)) {
          best = cand
        }
      } else {
        // 默认先登 (first)：优先路径进度最靠前敌军
        if (cProg > bProg) {
          best = cand
        }
      }
    }

    return best
  }

  /**
   * 执行普攻（严格遵循四独立乘区公式 + 160px 相生阵脉连线 + 将星附着率 + 3★本命特质）
   */
  private executeAttack(hero: HeroEntity, target: EnemyEntity, currentTime: number = 0): EnemyEntity | null {
    const heroData = hero.getHeroData()
    const stats = hero.getEffectiveStats()
    const targetData = target.getEnemyData()
    const deployedData = hero.getDeployedData()
    const reactionMgr = ElementalReactionManager.getInstance(this.scene, this.enemyManager)
    const enemyKey = ElementalReactionManager.resolveEnemyKey(target)

    // 记录远距精准命中（距离 >= 65% 射程）
    const hitDist = Math.hypot((target.x ?? 0) - deployedData.position.x, (target.y ?? 0) - deployedData.position.y)
    if (hitDist >= stats.attackRange * 0.65) {
      this.longRangeHitsByHero.set(heroData.id, (this.longRangeHitsByHero.get(heroData.id) || 0) + 1)
    }

    // 1. 攻击加成区 (Attack Bonus Bucket：锦囊攻击加成 + 局内临阵晋升阶位加成)
    let attackPercentBonus = (this.augmentManager ? this.augmentManager.getAttackPercentBonus() : 0) +
      (typeof hero.getFieldRankAttackBonus === 'function' ? hero.getFieldRankAttackBonus() : 0)

    // 《空城抚琴》：每少部署 1 名武将（以满编 5 人计），额外 +10% 攻击与 +8% 暴击
    const missingHeroes = Math.max(0, 5 - this.deployedHeroes.size)
    if (this.augmentManager?.hasSpecialAugment('aug_empty_city') && missingHeroes > 0) {
      attackPercentBonus += missingHeroes * 0.10
    }

    // 2. 增伤加成区 (Damage Increase Bucket: 天时加成 + 锦囊增伤 + 武将特质增伤)
    const weatherBonus = this.weatherSystem ? this.weatherSystem.getDamageIncreaseBonus(heroData.wuXing) : 0
    const augmentDmgIncrease = this.augmentManager ? this.augmentManager.getDamageIncreaseBonus() : 0
    let damageIncreaseBonus = weatherBonus + augmentDmgIncrease

    // 3. 易伤加成区 (Vulnerability Bucket: Boss破壁瘫痪易伤 + 锦囊易伤 + 《五气朝元》多状态动态易伤)
    const enemyVulnerability = typeof target.isVulnerabilityBroken === 'function' && target.isVulnerabilityBroken() ? 0.50 : 0
    const augmentVulnerability = this.augmentManager ? this.augmentManager.getVulnerabilityBonus() : 0
    const fiveCycleExtraVuln = this.augmentManager?.hasSpecialAugment('aug_five_cycle')
      ? Math.max(0, Math.min(5, reactionMgr.getActiveStatusCount(enemyKey)) * 0.15 - 0.35)
      : 0
    let vulnerabilityBonus = enemyVulnerability + augmentVulnerability + fiveCycleExtraVuln

    // 4. 暴击与暴伤加成 (Crit Bucket)
    let critRate = (stats.critRate ?? 0.10) + (this.augmentManager ? this.augmentManager.getCritRateBonus() : 0)
    let critDamage = (stats.critDamage ?? 0.50) + (this.augmentManager ? this.augmentManager.getCritDamageBonus() : 0)

    // 《七擒孟获》：将目标敌军 100% 的【韧性】反转为额外暴击几率，100% 的【刚毅】反转为额外暴击伤害
    const hasSevenCaptures = Boolean(this.augmentManager?.hasSpecialAugment('aug_seven_captures'))
    if (hasSevenCaptures) {
      critRate += Math.max(0, targetData.tenacity ?? 0)
      critDamage += Math.max(0, targetData.fortitude ?? 0)
    }

    // 《定军斩渊》：每超出 120 码的攻击范围，每 10 码转化为 4% 防御穿透与 6% 暴伤；对防御 > 50 的重甲敌军伤害额外 +30%
    let extraDefenseIgnore = 0
    if (this.augmentManager?.hasSpecialAugment('aug_huangzhong_bow')) {
      const rangeBonus = this.augmentManager.getAttackRangeBonus()
      const totalRange = stats.attackRange + rangeBonus
      const extraRangeSteps = Math.max(0, Math.floor((totalRange - 120) / 10))
      if (extraRangeSteps > 0) {
        extraDefenseIgnore += extraRangeSteps * 0.04
        critDamage += extraRangeSteps * 0.06
      }
      if ((targetData.defense ?? 0) > 50) {
        damageIncreaseBonus += 0.30
      }
    }

    // 《长坂单骑》：敌军移速每超出基准(65) 10%，受击易伤加深 15%；我方每 10% 攻速加成同步提供 15% 攻击力加成
    if (this.augmentManager?.hasSpecialAugment('aug_zhaoyun_dragon')) {
      const enemySpeedRatio = Math.max(0, ((targetData.speed ?? 65) - 65) / 65)
      if (enemySpeedRatio > 0) {
        vulnerabilityBonus += (enemySpeedRatio / 0.10) * 0.15
      }
      const allySpeedBonus = Math.max(0, this.augmentManager.getAttackSpeedBonus())
      if (allySpeedBonus > 0) {
        attackPercentBonus += (allySpeedBonus / 0.10) * 0.15
      }
    }

    // 五行生克表现标识
    const counterBonus = this.augmentManager ? this.augmentManager.getCounterMultiplierBonus() : 0
    const multiplier = DamageCalculator.getCounterMultiplier(heroData.wuXing, targetData.wuXing) + counterBonus
    const isCounter = multiplier > 1.05
    const isResisted = multiplier < 0.95
    damageIncreaseBonus += (multiplier - 1.0)

    // 张飞被动【狂烈】与 3★ 特质【断桥喝水】
    let guaranteedElementAttach =
      this.weatherSystem?.isWangmeiGuaranteedActive(currentTime) ?? false
    let zhangfeiSplashShock = false
    if (heroData.id === 'hero_zhangfei') {
      const isLowHp = targetData.currentHealth / targetData.maxHealth < 0.5
      const isHeavy = reactionMgr.hasStatus(enemyKey, 'heavy') || Boolean(target.isHeavy?.())
      if (isLowHp || isHeavy) {
        damageIncreaseBonus += 0.25
        this.attackFX.damageText({ x: target.x, y: target.y - 20 }, '【狂烈】', { color: '#ff7043' })
      }
      if ((heroData.star ?? 1) >= 3) {
        const count = (this.zhangfeiAttackCounter.get(deployedData.instanceId) || 0) + 1
        if (count >= 4) {
          this.zhangfeiAttackCounter.set(deployedData.instanceId, 0)
          guaranteedElementAttach = true
          zhangfeiSplashShock = true
          target.applyHeavy(2500)
        } else {
          this.zhangfeiAttackCounter.set(deployedData.instanceId, count)
        }
      }
    }

    // 关羽 3★ 特质【威震华夏】：每第 3 刀必挂 1 层【木·毒】
    if (heroData.id === 'hero_guanyu' && (heroData.star ?? 1) >= 3) {
      const count = (this.guanyuAttackCounter.get(deployedData.instanceId) || 0) + 1
      if (count >= 3) {
        this.guanyuAttackCounter.set(deployedData.instanceId, 0)
        guaranteedElementAttach = true
      } else {
        this.guanyuAttackCounter.set(deployedData.instanceId, count)
      }
    }

    // 赵云被动【龙胆】与 3★ 特质【七进七出】：每第 4 次普攻必挂【水·湿】，3★对【水·湿】目标必定暴击且减速翻倍 2s
    if (heroData.id === 'hero_zhaoyun') {
      const currentHits = (this.zhaoyunCombos.get(enemyKey) || 0) + 1
      if (currentHits >= 4) {
        this.zhaoyunCombos.delete(enemyKey)
        guaranteedElementAttach = true
        damageIncreaseBonus += 0.35
        const isTargetWet = reactionMgr.hasStatus(enemyKey, 'wet') || Boolean(target.isSlowed?.())
        if ((heroData.star ?? 1) >= 3 && isTargetWet) {
          critRate = Math.max(critRate, 1.5) // 必定暴击
          target.applySlow(0.60, 2000) // 水·湿减速翻倍持续 2s（独立槽，不影响已有35%长减速）
        } else {
          target.applySlow(0.35, 2500)
        }
        this.attackFX.damageText({ x: target.x, y: target.y - 25 }, '【龙胆突刺】', { color: '#00e5ff' })
        target.hitShake(5)
      } else {
        this.zhaoyunCombos.set(enemyKey, currentHits)
      }
    }

    // 黄忠被动【百步穿杨】与 3★ 特质【定军斩渊】：攻击【火·灼】敌人暴击率 +35%，3★额外无视 20% 韧性
    let extraTenacityIgnore = 0
    if (heroData.id === 'hero_huangzhong') {
      const dist = Phaser.Math.Distance.Between(deployedData.position.x, deployedData.position.y, target.x, target.y)
      const rangeBonus = this.augmentManager ? this.augmentManager.getAttackRangeBonus() : 0
      const maxRange = Math.max(1, stats.attackRange + rangeBonus)
      const distanceRatio = Math.min(1, Math.max(0, dist / maxRange))
      damageIncreaseBonus += distanceRatio * 0.35

      const isBurning = reactionMgr.hasStatus(enemyKey, 'burn')
      if (isBurning) {
        critRate += 0.35
        if ((heroData.star ?? 1) >= 3) {
          extraTenacityIgnore = 0.20
        }
      }
    }

    // 马超被动【西凉铁骑】与 3★ 特质【神威天将】：对【土·重】目标暴击率 +20%
    if (heroData.id === 'hero_machao') {
      const stacks = this.machaoStacks.get(deployedData.instanceId) || 0
      if (stacks > 0) {
        damageIncreaseBonus += stacks * 0.06
      }
      const isHeavy = reactionMgr.hasStatus(enemyKey, 'heavy') || Boolean(target.isHeavy?.())
      if (isHeavy) {
        damageIncreaseBonus += 0.20
        if ((heroData.star ?? 1) >= 3) {
          critRate += 0.20
        }
        this.attackFX.damageText({ x: target.x, y: target.y - 20 }, '【金戈破甲】', { color: '#fbbf24' })
      }
    }

    // 《长坂单骑》：超出 100% 的暴击率转化为 2.5 倍暴击伤害
    if (this.augmentManager?.hasSpecialAugment('aug_zhaoyun_dragon') && critRate > 1.0) {
      critDamage += (critRate - 1.0) * 2.5
    }

    // 四独立乘区结算（含敌方防御/韧性/刚毅 ≥40% 下限保底）
    const baseTenacityRed = typeof target.getTenacityReductionRatio === 'function' ? target.getTenacityReductionRatio() : 0
    const baseDefenseRed = typeof target.getDefenseReductionRatio === 'function' ? target.getDefenseReductionRatio() : 0
    const fourBucketResult = DamageCalculator.calculateFourBucketDamage({
      baseValue: stats.attack,
      attackBoostSum: attackPercentBonus,
      damageIncreaseSum: damageIncreaseBonus,
      vulnerabilitySum: vulnerabilityBonus,
      critRate,
      critDamage,
      enemyInitialDefense: targetData.defense ?? 0,
      defenseReductionRatio: baseDefenseRed + extraDefenseIgnore,
      enemyInitialTenacity: hasSevenCaptures ? 0 : (targetData.tenacity ?? 0),
      tenacityReductionRatio: baseTenacityRed + extraTenacityIgnore,
      enemyInitialFortitude: hasSevenCaptures ? 0 : (targetData.fortitude ?? 0),
      fortitudeReductionRatio: typeof target.getFortitudeReductionRatio === 'function' ? target.getFortitudeReductionRatio() : 0
    })

    const damage = fourBucketResult.finalDamage

    // 应用伤害（四乘区已计入破壁 +50% 易伤，传 skipBrokenVulnerability=true 防重复乘算）
    const actualDamage = target.takeDamage(damage, false, true)
    let totalDirectDealt = actualDamage

    // 《长坂单骑》：每次暴击使自身主动战法 CD 缩减 0.5s
    if (
      fourBucketResult.isCrit &&
      this.augmentManager?.hasSpecialAugment('aug_zhaoyun_dragon') &&
      heroData.activeSkillId
    ) {
      this.skillManager.reduceCooldown(heroData.activeSkillId, 500)
    }

    // 若暴击且敌军处于【土·重】或【熔岩·焦土】，触发【负重内震】额外伤害
    if (fourBucketResult.isCrit && typeof target.triggerHeavyCritShock === 'function') {
      const shockDmg = target.triggerHeavyCritShock(actualDamage)
      if (shockDmg > 0) {
        totalDirectDealt += shockDmg
        this.attackFX.damageText({ x: target.x, y: target.y - 26 }, `【负重内震】-${shockDmg}`, {
          color: '#ffb300',
          crit: true
        })
        // 张飞 3★ 特质【断桥喝水】或《霸桥挑袍》：每第 4 击或暴击内震向周围 85px 溅射 50% 内震伤害并挂【土·重】
        if (zhangfeiSplashShock || this.augmentManager?.hasSpecialAugment('aug_zhangfei_roar')) {
          const nearby: EnemyEntity[] = this.enemyManager.getEnemiesInRange({ x: target.x, y: target.y }, 85)
          for (const ne of nearby) {
            if (ne === target || !ne.active) continue
            totalDirectDealt += ne.takeDamage(Math.max(1, Math.floor(shockDmg * 0.5)))
            ne.applyHeavy(2500)
          }
        }
      }
    }

    // 播放攻击动画与特效
    hero.playAttackAnimation()
    this.playWeaponFX(hero, target, actualDamage, isCounter, isResisted, fourBucketResult.isCrit)

    // 计算多搭档 160px 相生阵脉与完整五行反应上下文（杜绝近邻夺锁与残血抢 ICD）
    const effectiveAttack = Math.floor(stats.attack * (1 + attackPercentBonus))
    const reactionOptions = this.buildHeroReactionOptions(hero, target, {
      critRate,
      critDamage,
      weatherDamageBonus: weatherBonus,
      vulnerabilityBonus
    })

    // 按武将星级【将星命盘 (1★~5★)】判定普攻五行附着率 (25% -> 80%)
    const attachRate = guaranteedElementAttach ? 1.0 : getStarAttachmentRate(heroData.star ?? 1)
    if (Math.random() <= attachRate) {
      reactionMgr.handleAttack(
        target,
        heroData.wuXing,
        effectiveAttack,
        reactionOptions
      )
    }

    // 英雄专属锦囊机制（透传完整攻击基数与多搭档阵脉上下文，绝不残血抢 ICD）
    if (this.augmentManager) {
      if (this.augmentManager.hasSpecialAugment('aug_guanyu_yanyu') && heroData.id === 'hero_guanyu') {
        reactionMgr.handleAttack(
          target,
          'wood',
          effectiveAttack,
          reactionOptions
        )
      } else if (this.augmentManager.hasSpecialAugment('aug_zhangfei_roar') && heroData.id === 'hero_zhangfei') {
        target.applyHeavy(3000, 0.38, 0.60)
        target.hitShake(8)
      } else if (this.augmentManager.hasSpecialAugment('aug_zhaoyun_dragon') && heroData.id === 'hero_zhaoyun') {
        if (Math.random() < 0.25) {
          const fx = new CharacterAttackFX(this.scene)
          fx.damageText({ x: target.x, y: target.y }, Math.floor(damage * 1.35), { color: '#00e5ff' })
          target.takeDamage(Math.floor(damage * 1.35), false, true)
        }
      } else if (this.augmentManager.hasSpecialAugment('aug_huangzhong_bow') && heroData.id === 'hero_huangzhong') {
        const hasWood = reactionMgr.hasStatus(enemyKey, 'parasite')
        if (hasWood) {
          const burnDmg = Math.floor(effectiveAttack * 0.6)
          target.takeDamage(burnDmg)
          this.attackFX.damageText({ x: target.x, y: target.y - 28 }, '【定军烈焰爆破】', { color: '#f97316' })
          target.hitShake(6)
        }
        reactionMgr.handleAttack(
          target,
          'fire',
          effectiveAttack,
          reactionOptions
        )
      } else if (this.augmentManager.hasSpecialAugment('aug_machao_cavalry') && heroData.id === 'hero_machao') {
        const hasHeavy = reactionMgr.hasStatus(enemyKey, 'heavy') || Boolean(target.isHeavy?.())
        if (hasHeavy) {
          const shardDmg = Math.floor(effectiveAttack * 0.7)
          target.takeDamage(shardDmg)
          this.attackFX.damageText({ x: target.x, y: target.y - 25 }, '【神威飞刃】', { color: '#eab308' })
          reactionMgr.handleAttack(
            target,
            'metal',
            effectiveAttack,
            reactionOptions
          )
        }
      }
    }

    // 触发专属神兵器灵共鸣与五行相生机制（透传完整攻击基数与阵脉/天时/易伤上下文）
    this.triggerArtifactResonanceEffects(hero, target, effectiveAttack, reactionOptions)

    // 触发被动技能（攻击时触发）
    this.triggerPassiveSkill(hero, target)

    // 检查是否死亡
    const isKill = targetData.currentHealth <= 0
    this.recordDirectDamage(heroData.id, totalDirectDealt, isKill ? 1 : 0)

    if (isKill) {
      target.die()

      // 关羽被动【武圣】与 3★ 特质【威震华夏】：击杀木毒敌军缩减 CD（3★额外 -0.6s 并扩散 +35% 毒雾）
      if (heroData.id === 'hero_guanyu') {
        const hasWoodStatus = reactionMgr.hasStatus(enemyKey, 'parasite') || (target.getPoisonLayers?.() ?? 0) > 0
        if (hasWoodStatus) {
          const cdReduce = (heroData.star ?? 1) >= 3 ? 1600 : 1000
          this.skillManager.reduceCooldown('skill_active_guanyu', cdReduce)
          if ((heroData.star ?? 1) >= 3) {
            const nearby: EnemyEntity[] = this.enemyManager.getEnemiesInRange({ x: target.x, y: target.y }, 95)
            for (const ne of nearby) {
              if (ne === target || !ne.active) continue
              ne.takeDamage(Math.max(1, Math.floor(effectiveAttack * 0.35)))
              reactionMgr.handleAttack(ne, 'wood', effectiveAttack, {
                ...this.buildHeroReactionOptions(hero, ne),
                skipReactionTrigger: true
              })
            }
          }
          this.attackFX.damageText({ x: hero.x, y: hero.y - 30 }, '【武圣·兵法速决】', { color: '#4caf50' })
        }
      }

      // 马超被动【西凉骠骑】：击杀敌人后叠加西凉战意（至多 5 层）
      if (heroData.id === 'hero_machao') {
        const curStacks = this.machaoStacks.get(deployedData.instanceId) || 0
        if (curStacks < 5) {
          this.machaoStacks.set(deployedData.instanceId, curStacks + 1)
          this.attackFX.damageText({ x: hero.x, y: hero.y - 30 }, `【战意+${curStacks + 1}】`, { color: '#fbbf24' })
        }
      }

      return target
    }

    return null
  }

  /**
   * 触发专属神兵器灵共鸣与五行相生隐藏机制
   */
  private triggerArtifactResonanceEffects(
    hero: HeroEntity,
    target: EnemyEntity,
    effectiveAttack?: number,
    reactionOptions?: HandleAttackOptions
  ): void {
    if (!target.active || target.getEnemyData().currentHealth <= 0) return

    const heroData = hero.getHeroData()
    const resonance = EquipmentManager.getInstance().getHeroResonance(heroData.id, heroData.name, heroData.star)
    if (resonance.isExclusive && resonance.hasResonance) {
      ArtifactResonanceEffectManager.getInstance(this.scene).triggerResonanceAttack(
        hero,
        target,
        resonance,
        this.enemyManager,
        this.skillManager,
        {
          ...reactionOptions,
          effectiveAttack
        }
      )
    }
  }

  /**
   * 触发5级神品宝石专属终极攻击特效（二期 Backlog 保留接口）
   */
  public triggerGemAttackEffects(hero: HeroEntity, target: EnemyEntity): void {
    if (!target.active || target.getEnemyData().currentHealth <= 0) return

    const heroData = hero.getHeroData()
    const gem = EquipmentManager.getInstance().getHeroLevel5Gem(heroData.id)

    if (gem && gem.level === 5) {
      GemAttackEffectManager.getInstance(this.scene).triggerLevel5GemEffect(
        target,
        gem.wuXing,
        hero,
        this.enemyManager
      )
    }
  }

  /**
   * 播放攻击特效（打击感全家桶）
   */
  private playWeaponFX(
    hero: HeroEntity,
    target: EnemyEntity,
    actualDamage: number,
    isCounter: boolean = false,
    isResisted: boolean = false,
    isCritical: boolean = false
  ): void {
    const weapon = this.getWeaponType(hero.getHeroData().id)

    // 两个实体都是直接加入场景的 Container，x/y 即世界坐标
    const from = CharacterAttackFX.getWorldXY(hero)
    const to = CharacterAttackFX.getWorldXY(target)

    // 英雄前冲一点（弓手不前冲，近战大刀抡砍冲得更深）
    if (weapon !== 'bow') {
      this.attackFX.lunge(hero, to, weapon === 'blade' ? 16 : 12)
    }

    const dist = Phaser.Math.Distance.Between(from.x, from.y, to.x, to.y)

    // 武器够到敌人的瞬间：飘伤害 + 敌人抖动
    const onHit = () => {
      if (target.active) target.hitShake()
      this.attackFX.damageText(to, actualDamage, {
        crit: isCritical || actualDamage >= 80,
        counter: isCounter,
        resisted: isResisted
      })
    }

    const heroData = hero.getHeroData()
    const visualWeapon: WeaponVisualType =
      weapon === 'blade'
        ? 'blade'
        : weapon === 'bow'
          ? 'bow'
          : heroData.id === 'hero_machao'
            ? 'sword'
            : 'spear'

    playWeaponAttackFX(this.scene, from, to, visualWeapon, heroData.wuXing, {
      enhanced: isCritical || isCounter,
      onHit,
      depth: 24
    })
  }

  /**
   * 触发被动技能
   */
  private triggerPassiveSkill(hero: HeroEntity, target: EnemyEntity): void {
    const heroData = hero.getHeroData()
    const passiveSkillId = heroData.passiveSkillId

    if (!passiveSkillId) return

    const skillState = this.skillManager.getSkillState(passiveSkillId)
    if (!skillState || !skillState.isReady) return

    // 关羽武圣：20%概率触发横扫
    if (passiveSkillId === 'skill_passive_guanyu') {
      if (Math.random() < 0.20) {
        const deployedData = hero.getDeployedData()
        const pRes = this.skillExecutor.executeSkill(
          passiveSkillId,
          deployedData.position,
          hero,
          undefined,
          { buildReactionOptions: (t) => this.buildHeroReactionOptions(hero, t) }
        )
        if (pRes) {
          this.recordDirectDamage(heroData.id, pRes.damageDealt, pRes.killedEnemies.length)
        }
      }
    }
  }

  /**
   * 获取所有部署的英雄
   */
  getDeployedHeroes(): HeroEntity[] {
    return Array.from(this.deployedHeroes.values())
  }

  /**
   * 获取英雄数量
   */
  getHeroCount(): number {
    return this.deployedHeroes.size
  }

  /**
   * 重置所有英雄至基准变换（波次交替或防御阵型校验）
   */
  resetAllHeroTransforms(): void {
    for (const hero of this.deployedHeroes.values()) {
      hero.resetToBaseTransform()
    }
  }

  /**
   * 重置
   */
  reset(): void {
    for (const heroEntity of this.deployedHeroes.values()) {
      heroEntity.destroy()
    }
    this.deployedHeroes.clear()
    this.zhaoyunCombos.clear()
    this.machaoStacks.clear()
    this.guanyuAttackCounter.clear()
    this.zhangfeiAttackCounter.clear()
    this.heroStatsMap.clear()
    this.longRangeHitsByHero.clear()
  }
}