import Phaser from 'phaser'
import { EnemyEntity } from '@/entities/EnemyEntity'
import { TroopEntity } from '@/entities/TroopEntity'
import { DamageCalculator } from './DamageCalculator'
import { CharacterAttackFX } from '@/effects/CharacterAttackFX'
import { WeaponFX } from '@/effects/WeaponFX'
import { playWeaponAttackFX, WeaponVisualType } from '@/render'
import { MilitarySituationManager } from '../military/MilitarySituationManager'

import { HeroEntity } from '@/entities/HeroEntity'

/** 刀兵【护主战意】协同半径（贴近任意五虎主将 120px 内触发） */
const SWORDSMAN_GUARD_RADIUS = 120
/** 枪兵【横扫清杂】溅射半径 */
const SPEARMAN_SWEEP_RADIUS = 56

/**
 * 亲卫四营战斗管理器
 * 严格遵守 AGENTS.md §2 五行边界（不越界占用减速/破甲），赋予四营不可替代的塔防职责：
 * - 统一默认【先登 (first)】索敌（路径进度最靠前者），防漏快怪
 * - 枪兵【横扫】：命中对周围 56px 最多 3 名副目标造成 60% 横扫溅射
 * - 刀兵【护主】：贴近任意五虎主将 120px 内，攻速 +30%、伤害 +35%
 * - 弓兵【斩杀】：250px 远距狙击，对生命 <35% 残血敌军 +60% 斩杀补刀
 * - 骑兵【机动】：战中自由驰援换位后 3s 触发【冲锋】攻速 +45%
 */
export class TroopBattleManager {
  private deployedTroops: Map<string, TroopEntity>
  private enemyManager: any  // EnemyManager类型，避免循环依赖
  private militarySituationManager?: MilitarySituationManager
  private deployedHeroesProvider?: () => HeroEntity[]

  private scene: Phaser.Scene
  private attackFX: CharacterAttackFX
  private weaponFX: WeaponFX

  constructor(scene: Phaser.Scene, enemyManager: any) {
    this.scene = scene
    this.deployedTroops = new Map()
    this.enemyManager = enemyManager
    this.attackFX = new CharacterAttackFX(scene)
    this.weaponFX = new WeaponFX(scene, this.attackFX)
    this.weaponFX.setHitStopGap(650)
  }

  public setDeployedHeroesProvider(provider: () => HeroEntity[]): void {
    this.deployedHeroesProvider = provider
  }

  /**
   * 判定刀兵是否处于我方任意五虎主将 120px 护主协同圈内
   */
  public isSwordsmanGuardingHero(troop: TroopEntity): boolean {
    if (troop.getTroopData().type !== 'swordsman') return false
    const heroes = this.deployedHeroesProvider?.() ?? []
    if (heroes.length === 0) return false
    const pos = troop.getDeployedData().position
    for (const h of heroes) {
      const hp = h.getDeployedData().position
      const dist = Math.hypot(hp.x - pos.x, hp.y - pos.y)
      if (dist <= SWORDSMAN_GUARD_RADIUS) return true
    }
    return false
  }

  /**
   * 添加兵种
   */
  addTroop(troopEntity: TroopEntity): void {
    const deployedData = troopEntity.getDeployedData()
    this.deployedTroops.set(deployedData.instanceId, troopEntity)
  }

  /**
   * 移除兵种
   */
  removeTroop(instanceId: string): TroopEntity | null {
    const troopEntity = this.deployedTroops.get(instanceId)
    if (troopEntity) {
      this.deployedTroops.delete(instanceId)
      return troopEntity
    }
    return null
  }

  /**
   * 更新所有兵种攻击
   * @param deltaTime 时间增量（毫秒）
   * @param currentTime 当前时间（毫秒）
   * @returns 死亡的敌人列表
   */
  update(deltaTime: number, currentTime: number): EnemyEntity[] {
    const killedEnemies: EnemyEntity[] = []

    for (const troopEntity of this.deployedTroops.values()) {
      const killed = this.checkAndAttack(troopEntity, currentTime)
      if (killed.length > 0) {
        killedEnemies.push(...killed)
      }
    }

    return killedEnemies
  }

  public setMilitarySituationManager(militarySituationManager: MilitarySituationManager): void {
    this.militarySituationManager = militarySituationManager
  }

  /**
   * 亲卫营统一【先登 (first)】索敌：优先锁定射程内路径进度最靠前者（防止漏残血快怪）
   */
  private selectTarget(position: { x: number; y: number }, range: number): EnemyEntity | null {
    const candidates: EnemyEntity[] | undefined = this.enemyManager.getEnemiesInRange?.(position, range)
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return this.enemyManager.getNearestEnemy(position, range)
    }
    let lead = candidates[0]
    for (let i = 1; i < candidates.length; i++) {
      const cProg = candidates[i].getEnemyData().pathProgress ?? 0
      const lProg = lead.getEnemyData().pathProgress ?? 0
      if (cProg > lProg) {
        lead = candidates[i]
      }
    }
    return lead
  }

  /**
   * 检查攻击条件并执行攻击（含四营专属战术特质）
   */
  private checkAndAttack(troop: TroopEntity, currentTime: number): EnemyEntity[] {
    const troopData = troop.getTroopData()
    const deployedData = troop.getDeployedData()

    let speed = troopData.attackSpeed
    let range = troopData.attackRange

    // 刀兵【护主战意】：贴近任意五虎主将 120px 内，攻速 +30%
    const isGuardingHero = this.isSwordsmanGuardingHero(troop)
    if (isGuardingHero) {
      speed *= 1.30
    }
    // 骑兵【机动冲锋】：战中驰援换位后 3s 内攻速 +45%
    if (troopData.type === 'cavalry' && typeof troop.isChargeBuffActive === 'function' && troop.isChargeBuffActive(currentTime)) {
      speed *= 1.45
    }

    if (this.militarySituationManager) {
      if (troopData.attackStyle === 'bow' || range > 150) {
        range *= this.militarySituationManager.getRangedRangeMultiplier()
      } else {
        speed *= this.militarySituationManager.getMeleeAttackSpeedMultiplier()
      }
    }

    // 攻击间隔 = 1000 / 攻速(次每秒)
    const attackInterval = DamageCalculator.calculateAttackInterval(speed)
    if (currentTime - deployedData.lastAttackTime < attackInterval) {
      return []
    }

    const target = this.selectTarget(deployedData.position, range)
    if (!target) {
      return []
    }

    const killed = this.executeAttack(troop, target, isGuardingHero)

    troop.updateLastAttackTime(currentTime)
    return killed
  }

  /**
   * 执行攻击（含枪兵横扫溅射 / 刀兵护主增伤 / 弓兵残血斩杀）
   */
  private executeAttack(
    troop: TroopEntity,
    target: EnemyEntity,
    isGuardingHero: boolean = false
  ): EnemyEntity[] {
    const killedList: EnemyEntity[] = []
    const troopData = troop.getTroopData()
    const targetData = target.getEnemyData()

    let damage = troopData.baseAttack

    // 刀兵【护主战意】：贴近主将伤害 +35%
    if (isGuardingHero) {
      damage = Math.round(damage * 1.35)
    }

    // 弓兵【残血斩杀】：对生命 < 35% 目标造成 +60% 斩杀补刀伤害
    let isExecute = false
    if (troopData.type === 'archer' && targetData.maxHealth > 0 && targetData.currentHealth / targetData.maxHealth < 0.35) {
      damage = Math.round(damage * 1.60)
      isExecute = true
    }

    if (this.militarySituationManager) {
      if (troopData.attackStyle === 'bow' || troopData.attackRange > 150) {
        const pen = this.militarySituationManager.getRangedDefensePenetration()
        if (pen > 0) damage = Math.floor(damage * (1 + pen))
      } else {
        const critBonus = this.militarySituationManager.getMeleeCritChanceBonus()
        if (critBonus > 0 && Math.random() < critBonus) damage = Math.floor(damage * 1.5)
      }
    }

    const actualDamage = target.takeDamage(damage)
    troop.playAttackAnimation()
    this.playWeaponFX(troop, target, actualDamage)

    if (isExecute && this.scene?.add) {
      this.attackFX.damageText({ x: target.x, y: target.y - 22 }, `斩 ${actualDamage}`, { color: '#9e2b25', crit: true })
    }

    // 枪兵【横扫清杂】：对命中目标周围 56px 内至多 3 名副目标造成 60% 横扫溅射
    if (troopData.type === 'spearman' && typeof this.enemyManager.getEnemiesInRange === 'function') {
      const nearby: EnemyEntity[] = this.enemyManager.getEnemiesInRange(targetData.position, SPEARMAN_SWEEP_RADIUS)
      const splashDmg = Math.max(1, Math.round(damage * 0.60))
      let splashCount = 0
      for (const other of nearby) {
        if (other === target || splashCount >= 3) continue
        const oData = other.getEnemyData()
        if (!oData.isActive || oData.currentHealth <= 0) continue
        other.takeDamage(splashDmg)
        if (other.active && typeof other.hitShake === 'function') {
          other.hitShake()
        }
        splashCount++
        if (oData.currentHealth <= 0) {
          other.die()
          killedList.push(other)
        }
      }
    }

    if (targetData.currentHealth <= 0) {
      target.die()
      killedList.push(target)
    }

    return killedList
  }

  /**
   * 播放攻击特效（按攻击动作映射武器）
   *  - thrust → 长枪前刺（枪兵/骑兵）
   *  - slash  → 大刀挥砍（刀兵）
   *  - bow    → 拉弓放箭（弓兵）
   */
  private playWeaponFX(troop: TroopEntity, target: EnemyEntity, actualDamage: number): void {
    const troopData = troop.getTroopData()

    const from = CharacterAttackFX.getWorldXY(troop)
    const to = CharacterAttackFX.getWorldXY(target)

    // 近战前冲一点
    if (troopData.attackStyle !== 'bow') {
      this.attackFX.lunge(troop, to, 10)
    }

    const onHit = () => {
      if (target.active) target.hitShake()
      this.attackFX.damageText(to, actualDamage)
    }

    const visualWeapon: WeaponVisualType =
      troopData.attackStyle === 'slash'
        ? 'blade'
        : troopData.attackStyle === 'bow'
          ? 'bow'
          : 'spear'

    playWeaponAttackFX(this.scene, from, to, visualWeapon, 'metal', {
      enhanced: false,
      scale: 0.48,
      onHit,
      depth: 23
    })
  }

  /**
   * 获取兵种数量
   */
  getTroopCount(): number {
    return this.deployedTroops.size
  }

  /**
   * 重置所有兵种至基准变换（波次交替或防御阵型校验）
   */
  resetAllTroopTransforms(): void {
    for (const troop of this.deployedTroops.values()) {
      troop.resetToBaseTransform()
    }
  }

  /**
   * 重置
   */
  reset(): void {
    for (const troopEntity of this.deployedTroops.values()) {
      troopEntity.destroy()
    }
    this.deployedTroops.clear()
  }
}
