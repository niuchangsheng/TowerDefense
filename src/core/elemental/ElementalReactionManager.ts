import Phaser from 'phaser'
import { WuXing, Point } from '@/types'
import {
  ElementalStatusType,
  ElementalReactionType,
  ActiveElementalStatus,
  ActiveReactionStatus,
  ElementalReactionResult
} from '@/types/elemental'
import { EnemyEntity } from '@/entities/EnemyEntity'
import { EnemyManager } from '@/core/enemy/EnemyManager'
import { CharacterAttackFX } from '@/effects/CharacterAttackFX'
import { DamageCalculator } from '@/core/battle/DamageCalculator'
import { playDualSealReactionBanner } from '@/ui/InkTheme'

export interface HandleAttackOptions {
  /** 攻击者武将ID */
  attackerHeroId?: string
  /** 与该攻击者结成 160px 相生阵脉的单一主搭档五行（兼容旧调用） */
  leylinePartnerWuXing?: WuXing
  /** 与该攻击者结成 160px 相生阵脉的全部搭档五行列表（五虎成环时至多 2 个：生我者 + 我生者） */
  leylinePartnerWuXings?: WuXing[]
  /** 目标实际处于哪几个 160px 相生阵脉搭档的射程交叠区内（按实际参与反应的搭档逐个精准判定 +35% 增伤与破壁） */
  leylineOverlapWuXings?: WuXing[]
  /** 目标是否处于 160px 相生阵脉射程交叠区内（兼容旧调用；若传入 leylineOverlapWuXings 则优先按搭档精确判定） */
  inLeylineOverlap?: boolean
  /** 天时得令/失令等增伤区加成（加算入增伤区） */
  weatherDamageBonus?: number
  /** 易伤区加成（如《五气朝元》、破壁瘫痪等，加算入易伤区） */
  vulnerabilityBonus?: number
  /** 攻击者暴击率 */
  critRate?: number
  /** 攻击者暴击伤害 */
  critDamage?: number
  /** 4★ 将星命盘或神兵赋予的额外破铁壁效率加成 */
  aegisBreakBonus?: number
  /** 元素状态持续时间倍率（如《空城抚琴》延长 +45%，即 1.45） */
  statusDurationMultiplier?: number
  /** 仅挂载/刷新基础状态，不抢占触发相生反应 ICD（供次级附属判定使用） */
  skipReactionTrigger?: boolean
  /** 《潼关割袍》：静止/硬控期间【金·裂】流血真伤按 100% 全额结算（默认为 50% 保底） */
  stationaryBleedFull?: boolean
}

const REACTION_PRIORITY_WEIGHT: Record<ElementalReactionType, number> = {
  wildfire: 2.4,
  spikes: 1.8,
  shatter: 1.7,
  magma: 1.6,
  nourish: 1.5,
  vaporize: 1.2
}

const REACTION_PERSIST_DURATION_MS: Record<ElementalReactionType, number> = {
  nourish: 2000,
  wildfire: 3500,
  magma: 4000,
  spikes: 2500,
  shatter: 2500,
  vaporize: 2000
}

/**
 * 五行元素连锁反应管理器（全局单例 · 10 槽全共存体系）
 * 严格遵循《三国五行塔防》第一性原理设计规范：
 * 1. 五大基础状态（裂/毒/湿/灼/重）+ 五大相生反应态（滋养/燎原/熔岩/锋芒/碎冰）10 槽独立并存、各自计时结算；
 * 2. 触发相生反应【绝不抹除】底层克制状态，且 5 种相生反应各自享有独立 1.5s ICD；
 * 3. 单次攻击可独立结算全部满足条件且未冷却的相生反应（按 Boss 命门弱点 > 阵脉交叠搭档 > 高倍率排序）；
 * 4. 【相生共鸣取优法则】：反应基础基数始终取双将中 max(A, B) + 0.25 * min(A, B)；
 * 5. 【多搭档 160px 相生阵脉】：支持五虎成环同时连结两个相生搭档，按实际参与反应的搭档独立结算交叠区 +35% 增伤与破壁；
 * 6. 严格一对一属性边界：土·重与火生土·熔岩专克【韧性 & 刚毅】，严禁附带减速或破甲。
 */
export class ElementalReactionManager {
  public static readonly DEFAULT_ATTACHMENT_MS = 2500
  public static readonly DEFAULT_REACTION_ICD_MS = 1500

  private static instance: ElementalReactionManager | null = null
  private scene?: Phaser.Scene
  private enemyManager?: EnemyManager

  /**
   * 敌人身上并存的五大五行基础状态槽：Map<EnemyInstanceId, Map<WuXing, ActiveElementalStatus>>
   */
  private multiStatusMap: Map<string, Map<WuXing, ActiveElementalStatus>> = new Map()

  /**
   * 敌人身上并存的五大五行相生反应独立状态槽：Map<EnemyInstanceId, Map<ElementalReactionType, ActiveReactionStatus>>
   */
  private activeReactionMap: Map<string, Map<ElementalReactionType, ActiveReactionStatus>> = new Map()

  /**
   * 同目标同名相生反应内置冷却时间戳：Map<EnemyInstanceId, Map<ElementalReactionType, number>>
   */
  private reactionIcdMap: Map<string, Map<ElementalReactionType, number>> = new Map()

  /** 当前全局相生反应内置冷却时长（默认 1500ms，锦囊可缩短至 900ms） */
  private reactionIcdMs: number = ElementalReactionManager.DEFAULT_REACTION_ICD_MS

  /** 当前全局基础元素附着窗口时长（默认 2500ms；百战二重烽火 Wave 26+ 收紧至 2000ms） */
  private attachmentDurationMs: number = ElementalReactionManager.DEFAULT_ATTACHMENT_MS

  /** 全局元素反应伤害倍率修正（1.0 为基准，超出部分归入增伤区加算） */
  private reactionDamageMultiplier: number = 1.0

  /** 水火蒸发冲击波（兼容保留） */
  private vaporizeShockwaveEnabled: boolean = false

  /** 模拟时钟（当无 Phaser Scene 时用于单元测试 ICD 与状态过期判定） */
  private mockNowMs: number = 10000

  /** 战斗逻辑时钟（与 BattleSystem.elapsedTime 及 timeScale 同步，null 表示使用 scene.time / mockNowMs） */
  private battleClockMs: number | null = null

  /** Boss 铁壁完全击穿时的回调（用于通知 BattleSystem 充能 +35% 军令能量） */
  private onBossAegisShatteredCallback?: (enemy: EnemyEntity, reactionType: ElementalReactionType) => void

  /** 相生反应触发时的全局统计回调（用于战功榜 80%/20% 伤害拆算与双将协同记次） */
  private onReactionTriggeredCallback?: (result: ElementalReactionResult) => void

  /** 本局五行状态附着与相生反应实时遥测（供名将传记试炼真实战绩校验） */
  private statusApplyCounts: Record<string, number> = {}
  private reactionTriggerCounts: Record<string, number> = {}
  private totalAegisBroken: number = 0

  public resetTelemetry(): void {
    this.statusApplyCounts = {}
    this.reactionTriggerCounts = {}
    this.totalAegisBroken = 0
  }

  public getBattleTelemetry(): {
    statusApplications: Record<string, number>
    reactionTriggers: Record<string, number>
    aegisBrokenTotal: number
  } {
    return {
      statusApplications: { ...this.statusApplyCounts },
      reactionTriggers: { ...this.reactionTriggerCounts },
      aegisBrokenTotal: this.totalAegisBroken
    }
  }

  constructor(scene?: Phaser.Scene, enemyManager?: EnemyManager) {
    this.scene = scene
    this.enemyManager = enemyManager
  }

  /**
   * 统一解析敌军实例键名（全项目唯一标准，彻底杜绝 enemyData.id 与 instanceId 错位）
   */
  public static resolveEnemyKey(targetOrId: EnemyEntity | string): string {
    if (typeof targetOrId === 'string') {
      return targetOrId
    }
    const data = targetOrId?.getEnemyData?.() as any
    return data?.instanceId || data?.id || 'unknown_enemy'
  }

  public static getInstance(scene?: Phaser.Scene, enemyManager?: EnemyManager): ElementalReactionManager {
    if (!this.instance) {
      this.instance = new ElementalReactionManager(scene, enemyManager)
    } else {
      if (scene) this.instance.scene = scene
      if (enemyManager) this.instance.enemyManager = enemyManager
    }
    return this.instance
  }

  public setOnBossAegisShattered(cb: (enemy: EnemyEntity, reactionType: ElementalReactionType) => void): void {
    this.onBossAegisShatteredCallback = cb
  }

  public setOnReactionTriggered(cb: (result: ElementalReactionResult) => void): void {
    this.onReactionTriggeredCallback = cb
  }

  public setReactionDamageMultiplier(multiplier: number): void {
    this.reactionDamageMultiplier = Math.max(0.1, multiplier)
  }

  public getReactionDamageMultiplier(): number {
    return this.reactionDamageMultiplier
  }

  public setReactionIcdMs(icdMs: number): void {
    this.reactionIcdMs = Math.max(300, icdMs)
  }

  public getReactionIcdMs(): number {
    return this.reactionIcdMs
  }

  public setAttachmentDurationMs(durationMs: number): void {
    this.attachmentDurationMs = Math.max(1000, durationMs)
  }

  public getAttachmentDurationMs(): number {
    return this.attachmentDurationMs
  }

  /**
   * 同步战斗加速时钟（确保 1x~5x 倍速与暂停下，状态窗口与 1.5s ICD 完全精准对齐）
   */
  public syncBattleClock(elapsedMs: number): void {
    this.battleClockMs = 10000 + Math.max(0, elapsedMs)
  }

  public advanceMockTime(deltaMs: number): void {
    this.mockNowMs += deltaMs
    if (this.battleClockMs !== null) {
      this.battleClockMs += deltaMs
    }
  }

  private getNowMs(): number {
    if (this.battleClockMs !== null) {
      return this.battleClockMs
    }
    return this.scene?.time?.now ?? this.mockNowMs
  }

  public setVaporizeShockwave(enabled: boolean): void {
    this.vaporizeShockwaveEnabled = enabled
  }

  public isVaporizeShockwaveEnabled(): boolean {
    return this.vaporizeShockwaveEnabled
  }

  /**
   * 获取敌人身上的唯一标识（优先取 instanceId，兼容单元测试中的 id）
   */
  private getEnemyKey(target: EnemyEntity): string {
    return ElementalReactionManager.resolveEnemyKey(target)
  }

  /**
   * 按当前时间戳清理目标敌人已自然到期的基础状态槽与相生反应槽（仅删到期槽，绝不影响其他共存槽）
   */
  private pruneExpiredForEnemy(enemyId: string): void {
    const now = this.getNowMs()

    const baseMap = this.multiStatusMap.get(enemyId)
    if (baseMap) {
      for (const [wx, st] of baseMap.entries()) {
        if (st.expiresAtMs !== undefined && now >= st.expiresAtMs) {
          baseMap.delete(wx)
        } else if (st.expiresAtMs !== undefined) {
          st.remainingMs = Math.max(0, st.expiresAtMs - now)
        }
      }
      if (baseMap.size === 0) {
        this.multiStatusMap.delete(enemyId)
      }
    }

    const rxMap = this.activeReactionMap.get(enemyId)
    if (rxMap) {
      for (const [rxType, rxSt] of rxMap.entries()) {
        if (now >= rxSt.expiresAtMs) {
          rxMap.delete(rxType)
        } else {
          rxSt.remainingMs = Math.max(0, rxSt.expiresAtMs - now)
        }
      }
      if (rxMap.size === 0) {
        this.activeReactionMap.delete(enemyId)
      }
    }
  }

  /**
   * 判定目标是否处于攻击者与指定相生搭档的 160px 阵脉射程交叠区内
   */
  private isPartnerInLeylineOverlap(partnerWuXing: WuXing, options?: HandleAttackOptions): boolean {
    if (options?.leylineOverlapWuXings) {
      return options.leylineOverlapWuXings.includes(partnerWuXing)
    }
    if (options?.leylinePartnerWuXing && options.leylinePartnerWuXing !== partnerWuXing) {
      return false
    }
    return Boolean(options?.inLeylineOverlap)
  }

  private isPartnerLinkedByLeyline(partnerWuXing: WuXing, options?: HandleAttackOptions): boolean {
    if (options?.leylinePartnerWuXings) {
      return options.leylinePartnerWuXings.includes(partnerWuXing)
    }
    return options?.leylinePartnerWuXing === partnerWuXing
  }

  /**
   * 当英雄对敌人造成五行附着攻击时调用（兼容返回最高优先级反应结果；内部委托 handleAttackAll 独立结算全部相生）
   */
  public handleAttack(
    target: EnemyEntity,
    attackerWuXing: WuXing,
    baseAttack: number,
    options?: HandleAttackOptions
  ): ElementalReactionResult | null {
    const results = this.handleAttackAll(target, attackerWuXing, baseAttack, options)
    return results.length > 0 ? results[0] : null
  }

  /**
   * 【10 槽全共存核心入口】单次攻击独立挂载基础状态，并按战术优先级独立结算全部未冷却的相生反应（至多 2 个：生我者 + 我生者）
   * 1. 先按 Boss 命门弱点 > 阵脉交叠搭档 > 阵脉连线搭档 > 高倍率收集所有可触发且未在 1.5s ICD 内的相生组合；
   * 2. 始终挂载/刷新当前攻击的五行基础状态槽（取最长剩余时间与最高攻击基数，绝不抹除其他 4 个基础槽）；
   * 3. 逐一独立结算每个相生反应，各自按对应搭档精准享受阵脉 +35% 增伤/破壁，各自写入独立相生反应槽与独立 1.5s ICD。
   */
  public handleAttackAll(
    target: EnemyEntity,
    attackerWuXing: WuXing,
    baseAttack: number,
    options?: HandleAttackOptions
  ): ElementalReactionResult[] {
    if (!target.active || target.getEnemyData().currentHealth <= 0) {
      return []
    }

    const enemyId = this.getEnemyKey(target)
    this.pruneExpiredForEnemy(enemyId)

    let enemyStatuses = this.multiStatusMap.get(enemyId)
    if (!enemyStatuses) {
      enemyStatuses = new Map()
      this.multiStatusMap.set(enemyId, enemyStatuses)
    }

    // 1. 收集所有可与本次攻击构成【五行相生】且未在自身 1.5s ICD 内的已附着状态（绝不互相截胡！）
    const weaknessReactions = target.getEnemyData().weaknessReactions ?? []
    const candidates: Array<{
      existing: ActiveElementalStatus
      reaction: ElementalReactionType
      inOverlap: boolean
      isLinked: boolean
      isBossWeakness: boolean
      weight: number
    }> = []

    if (!options?.skipReactionTrigger) {
      for (const existing of enemyStatuses.values()) {
        if (existing.wuXing === attackerWuXing) continue
        const rx = this.checkReaction(existing.wuXing, attackerWuXing)
        if (!rx || this.isReactionOnCooldown(enemyId, rx)) continue
        candidates.push({
          existing,
          reaction: rx,
          inOverlap: this.isPartnerInLeylineOverlap(existing.wuXing, options),
          isLinked: this.isPartnerLinkedByLeyline(existing.wuXing, options),
          isBossWeakness: weaknessReactions.includes(rx),
          weight: REACTION_PRIORITY_WEIGHT[rx] ?? 1.0
        })
      }

      // 战术排序：Boss 命脉弱点优先 > 阵脉交叠区搭档优先 > 阵脉连线搭档优先 > 高倍率优先
      candidates.sort((a, b) => {
        if (a.isBossWeakness !== b.isBossWeakness) return a.isBossWeakness ? -1 : 1
        if (a.inOverlap !== b.inOverlap) return a.inOverlap ? -1 : 1
        if (a.isLinked !== b.isLinked) return a.isLinked ? -1 : 1
        return b.weight - a.weight
      })
    }

    // 2. 始终挂载/刷新当前攻击的五行基础状态槽（相生绝不抹除底层状态！）
    const anyLeylineOverlap =
      Boolean(options?.inLeylineOverlap) || (options?.leylineOverlapWuXings?.length ?? 0) > 0
    this.applyElementalStatus(target, attackerWuXing, baseAttack, {
      ...options,
      inLeylineOverlap: anyLeylineOverlap
    })

    // 3. 逐一独立结算全部满足条件的相生反应（各自独立 ICD、各自独立反应槽、各自精准阵脉判定）
    const results: ElementalReactionResult[] = []
    for (const cand of candidates) {
      if (!target.active || target.getEnemyData().currentHealth <= 0) break
      if (this.isReactionOnCooldown(enemyId, cand.reaction)) continue

      this.recordReactionCooldown(enemyId, cand.reaction)
      const rxResult = this.triggerReaction(
        cand.reaction,
        target,
        attackerWuXing,
        baseAttack,
        cand.existing,
        {
          ...options,
          inLeylineOverlap: cand.inOverlap
        }
      )
      this.recordActiveReactionSlot(enemyId, rxResult)
      results.push(rxResult)
    }

    return results
  }

  private recordActiveReactionSlot(enemyId: string, result: ElementalReactionResult): void {
    const now = this.getNowMs()
    const duration = result.ccDuration ?? REACTION_PERSIST_DURATION_MS[result.reactionType] ?? 2500
    let rxMap = this.activeReactionMap.get(enemyId)
    if (!rxMap) {
      rxMap = new Map()
      this.activeReactionMap.set(enemyId, rxMap)
    }
    const prev = rxMap.get(result.reactionType)
    const expiresAtMs = Math.max(prev?.expiresAtMs ?? 0, now + duration)
    rxMap.set(result.reactionType, {
      reactionType: result.reactionType,
      reactionName: result.reactionName,
      remainingMs: expiresAtMs - now,
      totalMs: Math.max(prev?.totalMs ?? 0, duration),
      expiresAtMs,
      baseAttack: Math.max(prev?.baseAttack ?? 0, result.baseReactionAttack ?? 0),
      leylineBoosted: Boolean(result.leylineBoosted || prev?.leylineBoosted),
      primaryHeroId: result.primaryHeroId || prev?.primaryHeroId,
      assistHeroId: result.assistHeroId || prev?.assistHeroId
    })
  }

  /**
   * 检查目标敌人的指定相生反应是否处于 1.5s 内置冷却 (ICD) 中
   */
  public isReactionOnCooldown(enemyId: string, reaction: ElementalReactionType): boolean {
    const enemyIcds = this.reactionIcdMap.get(enemyId)
    if (!enemyIcds) return false
    const lastTrigger = enemyIcds.get(reaction)
    if (lastTrigger === undefined) return false
    const now = this.getNowMs()
    return now - lastTrigger < this.reactionIcdMs
  }

  private recordReactionCooldown(enemyId: string, reaction: ElementalReactionType): void {
    let enemyIcds = this.reactionIcdMap.get(enemyId)
    if (!enemyIcds) {
      enemyIcds = new Map()
      this.reactionIcdMap.set(enemyId, enemyIcds)
    }
    enemyIcds.set(reaction, this.getNowMs())
  }

  /**
   * 判定两个五行之间是否能产生五行相生反应（双向无序等价触发）
   */
  public checkReaction(
    existingWuXing: WuXing,
    newWuXing: WuXing
  ): ElementalReactionType | null {
    // 1. 水生木【滋养·蔓延】（水+木 双向判定）
    if (
      (existingWuXing === 'water' && newWuXing === 'wood') ||
      (existingWuXing === 'wood' && newWuXing === 'water')
    ) {
      return 'nourish'
    }

    // 2. 木生火【燎原·焚尽】（木+火 双向判定）
    if (
      (existingWuXing === 'wood' && newWuXing === 'fire') ||
      (existingWuXing === 'fire' && newWuXing === 'wood')
    ) {
      return 'wildfire'
    }

    // 3. 火生土【熔岩·焦土】（火+土 双向判定）
    if (
      (existingWuXing === 'fire' && newWuXing === 'earth') ||
      (existingWuXing === 'earth' && newWuXing === 'fire')
    ) {
      return 'magma'
    }

    // 4. 土生金【淬刃·锋芒】（土+金 双向判定）
    if (
      (existingWuXing === 'earth' && newWuXing === 'metal') ||
      (existingWuXing === 'metal' && newWuXing === 'earth')
    ) {
      return 'spikes'
    }

    // 5. 金生水【寒芒·碎冰】（金+水 双向判定）
    if (
      (existingWuXing === 'metal' && newWuXing === 'water') ||
      (existingWuXing === 'water' && newWuXing === 'metal')
    ) {
      return 'shatter'
    }

    return null
  }

  /**
   * 挂载五大基础五行状态（默认紧凑附着 2.5s = 2500ms；处于 160px 阵脉交叠区时衰减减缓 30%，即延长至 3250ms）
   * 遵循 10 槽全共存准则：刷新只延长期限与抬高攻击基数（Math.max），绝不缩短或抹除其他元素槽！
   */
  private applyElementalStatus(
    target: EnemyEntity,
    wuXing: WuXing,
    baseAttack: number,
    options?: HandleAttackOptions
  ): void {
    const enemyId = this.getEnemyKey(target)
    const now = this.getNowMs()
    const baseDur = options?.inLeylineOverlap
      ? Math.round(this.attachmentDurationMs * 1.3)
      : this.attachmentDurationMs
    const duration = Math.round(baseDur * (options?.statusDurationMultiplier ?? 1))

    let statusType: ElementalStatusType

    switch (wuXing) {
      case 'water':
        // 【水·湿】专克【移动速度】：降低 35% 移速（唯一基础减速软控）
        statusType = 'wet'
        target.applySlow?.(0.35, duration)
        target.setElementalMark?.('water', '【湿】', '#29b6f6', duration)
        break
      case 'wood':
        // 【木·毒】专克【生命】：每秒 2% 最大生命毒伤（最多3层）+ 50% 禁疗压制
        statusType = 'parasite'
        target.applyPoison?.(duration, 0.02)
        target.setElementalMark?.('wood', '【毒】', '#4caf50', duration)
        break
      case 'fire':
        // 【火·灼】放大【攻击力】：每 0.5s 结算 20% 攻击力火伤（每秒 40%）+ 阵亡余烬爆燃传染
        statusType = 'burn'
        target.applyBurn?.(
          Math.max(8, Math.floor(baseAttack * 0.40)),
          duration,
          (deadEnemy) => this.triggerEmberExplosion(deadEnemy, baseAttack)
        )
        target.setElementalMark?.('fire', '【灼】', '#ff5722', duration)
        break
      case 'earth':
        // 【土·重】专克【韧性 & 刚毅】：降低 25% 韧性与 40% 刚毅（严禁附带破甲、减速或眩晕！）
        statusType = 'heavy'
        if (typeof target.applyHeavy === 'function') {
          target.applyHeavy(duration, 0.25, 0.40)
        }
        target.setElementalMark?.('earth', '【重】', '#a1887f', duration)
        break
      case 'metal':
        // 【金·裂】专克【防御】：唯一具备破甲能力的基础状态（降低 35% 防御）+ 移动/静止保底流血真伤
        statusType = 'bleed'
        if (typeof target.applyBleed === 'function') {
          if (options?.stationaryBleedFull) {
            target.applyBleed(duration, 0.35, Math.max(6, Math.floor(baseAttack * 0.15)), true)
          } else {
            target.applyBleed(duration, 0.35, Math.max(6, Math.floor(baseAttack * 0.15)))
          }
        } else {
          target.applyArmorBreak?.(duration, 0.35)
        }
        target.setElementalMark?.('metal', '【裂】', '#ffd54f', duration)
        break
    }

    // 记录基础状态附着遥测（供名将传记试炼真实校验）
    this.statusApplyCounts[statusType] = (this.statusApplyCounts[statusType] || 0) + 1

    let enemyStatuses = this.multiStatusMap.get(enemyId)
    if (!enemyStatuses) {
      enemyStatuses = new Map()
      this.multiStatusMap.set(enemyId, enemyStatuses)
    }

    const prevStatus = enemyStatuses.get(wuXing)
    const nextStacks = wuXing === 'wood' ? Math.min(3, (prevStatus?.stacks || 0) + 1) : 1
    const expiresAtMs = Math.max(prevStatus?.expiresAtMs ?? 0, now + duration)
    const prevAttack = prevStatus?.attackerAttack ?? 0
    const nextAttack = Math.max(prevAttack, baseAttack)
    const nextHeroId =
      baseAttack >= prevAttack
        ? (options?.attackerHeroId || prevStatus?.attackerHeroId)
        : (prevStatus?.attackerHeroId || options?.attackerHeroId)

    const newStatus: ActiveElementalStatus = {
      type: statusType,
      wuXing,
      remainingMs: expiresAtMs - now,
      totalMs: Math.max(prevStatus?.totalMs ?? 0, duration),
      expiresAtMs,
      stacks: nextStacks,
      attackerAttack: nextAttack,
      attackerHeroId: nextHeroId
    }

    enemyStatuses.set(wuXing, newStatus)
  }

  /**
   * 【火·灼】阵亡余烬爆燃：携带火·灼的目标阵亡时，向周围 80px 敌人传染火·灼并造成余烬溅射
   */
  private triggerEmberExplosion(deadEnemy: EnemyEntity, baseAttack: number): void {
    if (!this.enemyManager) return
    const pos: Point = { x: deadEnemy.x, y: deadEnemy.y }
    const nearby = this.enemyManager.getEnemiesInRange(pos, 80)
    const emberDmg = Math.max(10, Math.floor(baseAttack * 0.5))
    for (const near of nearby) {
      if (near !== deadEnemy && near.active && near.getEnemyData().currentHealth > 0) {
        near.takeDamage(emberDmg)
        this.applyElementalStatus(near, 'fire', baseAttack)
      }
    }
  }

  /**
   * 执行五大五行相生化学反应（遵循【相生共鸣取优法则】与【四独立乘区公式】，绝不抹除底层状态！）
   */
  private triggerReaction(
    reaction: ElementalReactionType,
    target: EnemyEntity,
    _newWuXing: WuXing,
    baseAttack: number,
    existingStatus: ActiveElementalStatus,
    options?: HandleAttackOptions
  ): ElementalReactionResult {
    const targetPos: Point = { x: target.x, y: target.y }

    // 1. 【相生共鸣取优法则】：基础伤害基数 = max(A, B) + 0.25 * min(A, B)
    const partnerAttack = existingStatus.attackerAttack ?? baseAttack
    const optimalBaseAttack = DamageCalculator.calculateReactionBaseAttack(partnerAttack, baseAttack)

    // 2. 【增伤区】区内加算：基础反应倍率修正 + 160px 阵脉交叠加成 (+35%) + 天时得令加成
    const reactionAugmentBonus = this.reactionDamageMultiplier - 1.0
    const leylineBonus = options?.inLeylineOverlap ? 0.35 : 0
    const weatherBonus = options?.weatherDamageBonus ?? 0
    const totalDmgIncreaseMult = Math.max(0.2, 1 + reactionAugmentBonus + leylineBonus + weatherBonus)

    // 3. 【易伤区】区内加算
    const totalVulnMult = Math.max(0.2, 1 + (options?.vulnerabilityBonus ?? 0))

    // 4. 破除 Boss【五行铁壁】或精英铁壁护盾
    const aegisBreakEfficiency = (options?.inLeylineOverlap ? 0.35 : 0) + (options?.aegisBreakBonus ?? 0)
    let aegisBrokenCount = 0
    if (typeof target.damageBossAegis === 'function' && (target.getEnemyData().currentAegisGrids ?? 0) > 0) {
      const aegisRes = target.damageBossAegis(reaction, aegisBreakEfficiency)
      aegisBrokenCount = aegisRes.brokenGrids
      if (aegisRes.shatteredAll && this.onBossAegisShatteredCallback) {
        this.onBossAegisShatteredCallback(target, reaction)
      }
    } else {
      target.breakIroncladShield?.(reaction)
    }

    const fx = this.scene ? new CharacterAttackFX(this.scene) : null
    let result: ElementalReactionResult

    switch (reaction) {
      case 'nourish': {
        // 水生木【滋养·蔓延】：将【水·湿】软控升级为 2.0s 藤蔓硬控定身，并向周围 90px 扩散【木·毒】
        const extraDmg = Math.floor(optimalBaseAttack * 1.5 * totalDmgIncreaseMult * totalVulnMult)
        target.takeDamage(extraDmg, true, true)
        target.applyStun(2000)

        if (this.enemyManager) {
          const nearby = this.enemyManager.getEnemiesInRange(targetPos, 90)
          for (const near of nearby) {
            if (near !== target) {
              this.applyElementalStatus(near, 'wood', optimalBaseAttack)
            }
          }
        }

        result = {
          reactionType: 'nourish',
          reactionName: '水生木·滋养',
          color: '#2e6b47',
          extraDamage: extraDmg,
          baseReactionAttack: optimalBaseAttack,
          leylineBoosted: Boolean(options?.inLeylineOverlap),
          aegisGridsBroken: aegisBrokenCount,
          aoeRadius: 90,
          ccDuration: 2000,
          position: targetPos
        }
        break
      }

      case 'wildfire': {
        // 木生火【燎原·焚尽】：引爆【木·毒】造成瞬间最大生命百分比爆发 + 110px 范围火海挂【火·灼】
        const enemyData = target.getEnemyData()
        const poisonStacks = Math.max(1, target.getPoisonLayers?.() || existingStatus.stacks || 1)
        const maxHpBurst = Math.min(optimalBaseAttack * 3, Math.floor((enemyData.maxHealth || 0) * 0.025 * poisonStacks))
        const extraDmg = Math.floor((optimalBaseAttack * 2.4 + maxHpBurst) * totalDmgIncreaseMult * totalVulnMult)
        target.takeDamage(extraDmg, true, true)

        if (this.enemyManager) {
          const nearby = this.enemyManager.getEnemiesInRange(targetPos, 110)
          for (const near of nearby) {
            if (near !== target) {
              near.takeDamage(Math.floor(extraDmg * 0.75), true, true)
            }
            this.applyElementalStatus(near, 'fire', optimalBaseAttack)
            near.hitShake?.(5)
          }
        }

        result = {
          reactionType: 'wildfire',
          reactionName: '木生火·燎原',
          color: '#9e2b25',
          extraDamage: extraDmg,
          baseReactionAttack: optimalBaseAttack,
          leylineBoosted: Boolean(options?.inLeylineOverlap),
          aegisGridsBroken: aegisBrokenCount,
          aoeRadius: 110,
          position: targetPos
        }
        break
      }

      case 'magma': {
        // 火生土【熔岩·焦土】：生成 4.0s 熔岩焦土，区域内削减 40% 韧性与 60% 刚毅 + 独立地火 DoT（严禁附带减速与破甲！）
        const extraDmg = Math.floor(optimalBaseAttack * 1.6 * totalDmgIncreaseMult * totalVulnMult)
        target.takeDamage(extraDmg, true, true)
        target.applyMagmaField?.(4000, 0.40, 0.60)
        target.setMagmaDotDamage?.(Math.max(6, Math.floor(optimalBaseAttack * 0.45)))
        target.triggerHeavyCritShock?.(extraDmg)

        if (this.enemyManager) {
          const nearby = this.enemyManager.getEnemiesInRange(targetPos, 85)
          for (const near of nearby) {
            if (near !== target) {
              near.applyMagmaField?.(4000, 0.40, 0.60)
              near.setMagmaDotDamage?.(Math.max(4, Math.floor(optimalBaseAttack * 0.30)))
              near.takeDamage(Math.floor(extraDmg * 0.5), true, true)
            }
          }
        }

        result = {
          reactionType: 'magma',
          reactionName: '火生土·熔岩',
          color: '#b85b22',
          extraDamage: extraDmg,
          baseReactionAttack: optimalBaseAttack,
          leylineBoosted: Boolean(options?.inLeylineOverlap),
          aegisGridsBroken: aegisBrokenCount,
          aoeRadius: 85,
          ccDuration: 4000,
          position: targetPos
        }
        break
      }

      case 'spikes': {
        // 土生金【淬刃·锋芒】：承接“土破韧刚、金破护甲”双重红利，迸射 3 道淬刃剑气并即时结算一次流血真伤
        const extraDmg = Math.floor(optimalBaseAttack * 1.8 * totalDmgIncreaseMult * totalVulnMult)
        target.takeDamage(extraDmg, true, true)
        const instantBleed = Math.max(8, Math.floor(optimalBaseAttack * 0.30))
        target.takeTrueDamage ? target.takeTrueDamage(instantBleed) : target.takeDamage(instantBleed, true, true)

        if (this.enemyManager) {
          const nearby = this.enemyManager.getEnemiesInRange(targetPos, 160)
            .filter(e => e !== target)
            .slice(0, 3)

          for (const near of nearby) {
            near.takeDamage(extraDmg, true, true)
            this.applyElementalStatus(near, 'metal', optimalBaseAttack, {
              stationaryBleedFull: options?.stationaryBleedFull
            })
            near.hitShake?.(6)
            if (fx) {
              fx.damageText({ x: near.x, y: near.y }, extraDmg, { color: '#a0782f' })
            }
          }
        }

        result = {
          reactionType: 'spikes',
          reactionName: '土生金·锋芒',
          color: '#a0782f',
          extraDamage: extraDmg,
          baseReactionAttack: optimalBaseAttack,
          leylineBoosted: Boolean(options?.inLeylineOverlap),
          aegisGridsBroken: aegisBrokenCount,
          aoeRadius: 160,
          position: targetPos
        }
        break
      }

      case 'shatter':
      default: {
        // 金生水【寒芒·碎冰】：无视防御破冰贯穿伤害 + 2.5s 绝对冰封硬控
        const extraDmg = Math.floor(optimalBaseAttack * 1.7 * totalDmgIncreaseMult * totalVulnMult)
        if (typeof target.takeTrueDamage === 'function') {
          target.takeTrueDamage(extraDmg)
        } else {
          target.takeDamage(extraDmg, true, true)
        }
        target.applyFreeze(2500)

        result = {
          reactionType: 'shatter',
          reactionName: '金生水·碎冰',
          color: '#2b5b84',
          extraDamage: extraDmg,
          baseReactionAttack: optimalBaseAttack,
          leylineBoosted: Boolean(options?.inLeylineOverlap),
          aegisGridsBroken: aegisBrokenCount,
          ccDuration: 2500,
          position: targetPos
        }
        break
      }
    }

    if (fx) {
      fx.damageText(targetPos, result.extraDamage, { color: result.color, offsetX: 10 })
    }

    // 记录相生反应与破铁壁遥测（供名将传记试炼真实校验）
    this.reactionTriggerCounts[reaction] = (this.reactionTriggerCounts[reaction] || 0) + 1
    if (aegisBrokenCount > 0) {
      this.totalAegisBroken += aegisBrokenCount
    }

    // 播放第 3 层反馈：双印合璧 0.25s 极简两字金石印章碰撞
    playDualSealReactionBanner(this.scene, targetPos, existingStatus.wuXing, _newWuXing, reaction)

    // 计算【相生共鸣取优法则】80% 主基数将 / 20% 协力搭档 伤害归属与协同记次
    const triggerHeroId = options?.attackerHeroId
    const existingHeroId = existingStatus.attackerHeroId
    const isTriggerPrimary = baseAttack >= partnerAttack
    const primaryHeroId = isTriggerPrimary ? (triggerHeroId || existingHeroId) : (existingHeroId || triggerHeroId)
    const assistHeroId = isTriggerPrimary ? (existingHeroId || triggerHeroId) : (triggerHeroId || existingHeroId)

    const totalRxDmg = result.totalReactionDamage ?? result.extraDamage
    const primaryShare = assistHeroId && assistHeroId !== primaryHeroId
      ? Math.round(totalRxDmg * 0.8)
      : totalRxDmg
    const assistShare = assistHeroId && assistHeroId !== primaryHeroId
      ? Math.max(0, totalRxDmg - primaryShare)
      : 0

    result.totalReactionDamage = totalRxDmg
    result.primaryHeroId = primaryHeroId
    result.assistHeroId = assistHeroId
    result.primaryDamageShare = primaryShare
    result.assistDamageShare = assistShare

    if (this.onReactionTriggeredCallback) {
      this.onReactionTriggeredCallback(result)
    }

    return result
  }

  /**
   * 清理敌人死亡/突破终点时的全部 10 槽残留状态与 ICD
   */
  public removeEnemy(targetOrId: EnemyEntity | string): void {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.multiStatusMap.delete(enemyId)
    this.activeReactionMap.delete(enemyId)
    this.reactionIcdMap.delete(enemyId)
  }

  /**
   * 查询敌人是否处于某种五行基础元素状态（自动按时间戳剔除到期项）
   */
  public hasStatus(targetOrId: EnemyEntity | string, statusType?: ElementalStatusType): boolean {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.pruneExpiredForEnemy(enemyId)
    const map = this.multiStatusMap.get(enemyId)
    if (!map || map.size === 0) return false
    if (!statusType) return true
    for (const s of map.values()) {
      if (s.type === statusType) return true
    }
    return false
  }

  /**
   * 获取敌人当前并存的基础五行状态数量（0 ~ 5，供《五气朝元》动态易伤计算）
   */
  public getActiveStatusCount(targetOrId: EnemyEntity | string): number {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.pruneExpiredForEnemy(enemyId)
    const map = this.multiStatusMap.get(enemyId)
    return map ? map.size : 0
  }

  /**
   * 获取敌人当前附着的所有基础五行状态列表
   */
  public getAllStatuses(targetOrId: EnemyEntity | string): ActiveElementalStatus[] {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.pruneExpiredForEnemy(enemyId)
    const map = this.multiStatusMap.get(enemyId)
    return map ? Array.from(map.values()) : []
  }

  /**
   * 获取敌人当前附着的单个基础五行状态（若未指定五行则返回最新附着的状态）
   */
  public getStatus(targetOrId: EnemyEntity | string, wuXing?: WuXing): ActiveElementalStatus | undefined {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.pruneExpiredForEnemy(enemyId)
    const map = this.multiStatusMap.get(enemyId)
    if (!map || map.size === 0) return undefined
    if (wuXing) return map.get(wuXing)
    const values = Array.from(map.values())
    return values[values.length - 1]
  }

  /**
   * 查询敌人当前并存的五大相生反应独立状态槽
   */
  public getActiveReactions(targetOrId: EnemyEntity | string): ActiveReactionStatus[] {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.pruneExpiredForEnemy(enemyId)
    const rxMap = this.activeReactionMap.get(enemyId)
    return rxMap ? Array.from(rxMap.values()) : []
  }

  public hasReactionStatus(targetOrId: EnemyEntity | string, reactionType?: ElementalReactionType): boolean {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.pruneExpiredForEnemy(enemyId)
    const rxMap = this.activeReactionMap.get(enemyId)
    if (!rxMap || rxMap.size === 0) return false
    if (!reactionType) return true
    return rxMap.has(reactionType)
  }

  public getActiveReactionCount(targetOrId: EnemyEntity | string): number {
    const enemyId = ElementalReactionManager.resolveEnemyKey(targetOrId)
    this.pruneExpiredForEnemy(enemyId)
    const rxMap = this.activeReactionMap.get(enemyId)
    return rxMap ? rxMap.size : 0
  }

  /**
   * 重置全场
   */
  public reset(): void {
    this.multiStatusMap.clear()
    this.activeReactionMap.clear()
    this.reactionIcdMap.clear()
    this.reactionIcdMs = ElementalReactionManager.DEFAULT_REACTION_ICD_MS
    this.attachmentDurationMs = ElementalReactionManager.DEFAULT_ATTACHMENT_MS
    this.reactionDamageMultiplier = 1.0
    this.vaporizeShockwaveEnabled = false
    this.battleClockMs = null
    this.resetTelemetry()
  }
}

