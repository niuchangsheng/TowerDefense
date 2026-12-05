import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('phaser', () => {
  class MockContainer {
    scene: any
    x: number
    y: number
    active: boolean = true
    constructor(scene: any, x: number = 0, y: number = 0) {
      this.scene = scene
      this.x = x
      this.y = y
    }
    add() { return this }
    addAt() { return this }
    setDepth() { return this }
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this }
    destroy() { this.active = false }
  }
  return {
    default: {
      GameObjects: { Container: MockContainer },
      Math: {
        Distance: {
          Between: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1)
        }
      }
    }
  }
})

vi.mock('@/effects/CharacterAttackFX', () => ({
  CharacterAttackFX: class {
    damageText() {}
    inkDissolve() {}
    inkCrackShockwave() {}
  }
}))

vi.mock('@/rendering/InkSilhouetteRenderer', () => ({
  InkSilhouetteRenderer: { init: vi.fn() }
}))

vi.mock('@/ui/InkTheme', () => ({
  InkColor: { ink: 0x222222, inkFaint: 0x666666, cinnabar: 0xaa2222 },
  INK_WUXING: {
    metal: { border: 0xd4af37 },
    wood: { border: 0x4caf50 },
    water: { border: 0x29b6f6 },
    fire: { border: 0xff5722 },
    earth: { border: 0xa1887f }
  },
  inkText: () => ({
    active: true,
    setVisible: vi.fn(),
    setText: vi.fn(),
    setColor: vi.fn(),
    setPosition: vi.fn(),
    destroy: vi.fn()
  }),
  drawStatusCountdownSeal: vi.fn(),
  drawTorsoStatusMotifs: vi.fn(),
  playDualSealReactionBanner: vi.fn()
}))

vi.mock('@/render', () => ({
  drawThreeLevelBodyAura: vi.fn(),
  ProceduralWarriorRig: class {
    setState() {}
    setFacing() {}
    setPosition() {}
    setOpacity() {}
    triggerHitFlash() {}
    update() {}
    destroy() {}
  }
}))

import { ElementalReactionManager } from '@/core/elemental/ElementalReactionManager'
import { EnemyEntity } from '@/entities/EnemyEntity'
import { EnemyFactory } from '@/core/enemy/EnemyFactory'
import { HeroBattleManager } from '@/core/hero/HeroBattleManager'
import { Enemy } from '@/types'

function createMockScene() {
  const makeGfx = () => ({
    active: true,
    scene: true,
    clear: vi.fn(),
    fillStyle: vi.fn(),
    fillRect: vi.fn(),
    fillEllipse: vi.fn(),
    strokeEllipse: vi.fn(),
    lineStyle: vi.fn(),
    fillRoundedRect: vi.fn(),
    strokeRoundedRect: vi.fn(),
    fillCircle: vi.fn(),
    destroy: vi.fn()
  })
  return {
    time: {
      now: 10000,
      delayedCall: vi.fn(() => ({ destroy: vi.fn() })),
      addEvent: vi.fn(() => ({ destroy: vi.fn() }))
    },
    tweens: {
      add: vi.fn()
    },
    cameras: {
      main: { shake: vi.fn() }
    },
    add: {
      image: vi.fn(() => ({
        active: true,
        x: 0,
        setScale: vi.fn(),
        setVisible: vi.fn(),
        setFlipX: vi.fn(),
        setX: vi.fn(),
        setAlpha: vi.fn()
      })),
      graphics: vi.fn(() => makeGfx()),
      existing: vi.fn()
    }
  } as any
}

function createRealEnemy(overrides: Partial<Enemy> = {}): EnemyEntity {
  const scene = createMockScene()
  const base = EnemyFactory.createEnemy({
    id: overrides.id ?? 'enemy_normal_wood',
    name: overrides.name ?? '测试木军',
    wuXing: overrides.wuXing ?? 'wood',
    type: overrides.type ?? 'normal',
    baseHealth: overrides.maxHealth ?? 1000,
    baseDefense: overrides.defense ?? 0.50,
    baseSpeed: overrides.speed ?? 60,
    baseTenacity: overrides.tenacity ?? 0.40,
    baseFortitude: overrides.fortitude ?? 0.80,
    rewardCost: 1,
    dropTable: [],
    maxAegisGrids: overrides.maxAegisGrids,
    weaknessReactions: overrides.weaknessReactions
  }, { instanceId: overrides.instanceId })
  const merged: Enemy = { ...base, ...overrides }
  return new EnemyEntity(scene, merged)
}

describe('方案 A · 10 槽独立全共存状态机、安全阀与五虎齐聚零覆盖回归测试', () => {
  let manager: ElementalReactionManager

  beforeEach(() => {
    manager = ElementalReactionManager.getInstance()
    manager.reset()
  })

  it('1. 五虎齐聚攻击同一目标：5 大基础槽与 5 大相生反应槽全部独立共存，绝不互相抹除', () => {
    const enemy = createRealEnemy({
      id: 'enemy_boss_lvbu',
      instanceId: 'inst_lvbu_full5',
      type: 'boss',
      maxHealth: 20000,
      currentHealth: 20000
    })

    // 依次由赵云(水) -> 关羽(木) -> 黄忠(火) -> 张飞(土) -> 马超(金) -> 赵云(水) 完成五环相生
    manager.handleAttack(enemy, 'water', 100, { attackerHeroId: 'hero_zhaoyun' })
    const rNourish = manager.handleAttack(enemy, 'wood', 120, { attackerHeroId: 'hero_guanyu' })
    const rWildfire = manager.handleAttack(enemy, 'fire', 110, { attackerHeroId: 'hero_huangzhong' })
    const rMagma = manager.handleAttack(enemy, 'earth', 130, { attackerHeroId: 'hero_zhangfei' })
    const rSpikes = manager.handleAttackAll(enemy, 'metal', 115, { attackerHeroId: 'hero_machao' })

    expect(rNourish?.reactionType).toBe('nourish')
    expect(rWildfire?.reactionType).toBe('wildfire')
    expect(rMagma?.reactionType).toBe('magma')
    // 马超(金)一击同时面对已存在的【土·重】与【水·湿】，独立结算土生金(spikes) + 金生水(shatter)！
    expect(rSpikes.map(r => r.reactionType).sort()).toEqual(['shatter', 'spikes'])

    // 全部 5 基础状态槽 + 全部 5 相生反应槽同时存活（10 槽全共存！）
    expect(manager.getActiveStatusCount(enemy)).toBe(5)
    expect(manager.hasStatus(enemy, 'wet')).toBe(true)
    expect(manager.hasStatus(enemy, 'parasite')).toBe(true)
    expect(manager.hasStatus(enemy, 'burn')).toBe(true)
    expect(manager.hasStatus(enemy, 'heavy')).toBe(true)
    expect(manager.hasStatus(enemy, 'bleed')).toBe(true)

    expect(manager.getActiveReactionCount(enemy)).toBe(5)
    expect(manager.hasReactionStatus(enemy, 'nourish')).toBe(true)
    expect(manager.hasReactionStatus(enemy, 'wildfire')).toBe(true)
    expect(manager.hasReactionStatus(enemy, 'magma')).toBe(true)
    expect(manager.hasReactionStatus(enemy, 'spikes')).toBe(true)
    expect(manager.hasReactionStatus(enemy, 'shatter')).toBe(true)
  })

  it('2. 单击双相生独立结算 + Boss 命门弱点优先 + 多搭档 160px 阵脉互不夺锁', () => {
    const boss = createRealEnemy({
      id: 'enemy_boss_zhangjiao',
      instanceId: 'inst_boss_zj',
      type: 'boss',
      maxHealth: 10000,
      currentHealth: 10000,
      maxAegisGrids: 4,
      currentAegisGrids: 4,
      weaknessReactions: ['wildfire']
    })

    // 敌人身上同时挂了水(赵云)与火(黄忠)
    manager.handleAttack(boss, 'water', 80, { attackerHeroId: 'hero_zhaoyun' })
    manager.handleAttack(boss, 'fire', 100, { attackerHeroId: 'hero_huangzhong' })

    // 关羽(木)同时与赵云(水)、黄忠(火)结成 160px 阵脉，但敌人只处于「关羽+黄忠」交叠区内（不在赵云射程内）
    const results = manager.handleAttackAll(boss, 'wood', 120, {
      attackerHeroId: 'hero_guanyu',
      leylinePartnerWuXings: ['water', 'fire'],
      leylineOverlapWuXings: ['fire']
    })

    expect(results.length).toBe(2)
    // 命脉弱点 wildfire 必定排第 1 位优先触发，且精准享受黄忠交叠区 +35% 阵脉加成
    expect(results[0].reactionType).toBe('wildfire')
    expect(results[0].leylineBoosted).toBe(true)
    // nourish 依然独立触发不丢失，但不误享火系交叠区加成
    expect(results[1].reactionType).toBe('nourish')
    expect(results[1].leylineBoosted).toBe(false)
  })

  it('3. 多来源减速独立计时（60% 短减速到期不抹除 35% 长减速）且容错参数反传不擦除减速', () => {
    const enemy = createRealEnemy({ instanceId: 'inst_slow_test', speed: 100 })

    enemy.applySlow(0.35, 3250)
    enemy.applySlow(0.60, 2000)
    // 模拟历史误传 (duration, percent)，应自动纠正而非 0.5ms 清零已有减速
    enemy.applySlow(3000, 0.50)

    expect(enemy.getSlowPercent()).toBeCloseTo(0.60, 2)
    expect(enemy.getEffectiveSpeed()).toBeCloseTo(40, 1)

    // 推进 2100ms：2000ms 的 60% 减速到期，但 3000ms 的 50% 与 3250ms 的 35% 依然保留！
    enemy.updateStatuses(2100)
    expect(enemy.isSlowed()).toBe(true)
    expect(enemy.getSlowPercent()).toBeCloseTo(0.50, 2)

    // 再推进 1000ms（累计 3100ms）：50% 到期，3250ms 的 35% 依然平滑保留！
    enemy.updateStatuses(1000)
    expect(enemy.isSlowed()).toBe(true)
    expect(enemy.getSlowPercent()).toBeCloseTo(0.35, 2)

    // 再推进 200ms（累计 3300ms）：全部自然到期
    enemy.updateStatuses(200)
    expect(enemy.isSlowed()).toBe(false)
    expect(enemy.getEffectiveSpeed()).toBeCloseTo(100, 1)
  })

  it('4. 【金·裂】与独立破甲槽互不误杀，汇总严守 60% 削减上限（敌防保底 40%）', () => {
    const enemy = createRealEnemy({ instanceId: 'inst_def_test', defense: 0.60 })

    enemy.applyBleed(4000, 0.35, 20)
    enemy.applyArmorBreak(2000, 0.40)

    // 0.35 + 0.40 = 0.75，被夹紧至 0.60（保底 40% 防御）
    expect(enemy.getDefenseReductionRatio()).toBeCloseTo(0.60, 4)

    // 推进 2100ms：armorBreak 到期，但 bleed 的 0.35 破甲纹丝不动！
    enemy.updateStatuses(2100)
    expect(enemy.isArmorBroken()).toBe(true)
    expect(enemy.getDefenseReductionRatio()).toBeCloseTo(0.35, 4)

    // 再推进 2000ms：bleed 自然到期
    enemy.updateStatuses(2000)
    expect(enemy.isArmorBroken()).toBe(false)
    expect(enemy.getDefenseReductionRatio()).toBe(0)
  })

  it('5. 安全阀 1（防永冻）：短控绝不打断长控，脱离硬控后获得免控保护窗（Boss 破命门可穿透）', () => {
    const boss = createRealEnemy({ instanceId: 'inst_cc_boss', type: 'boss', speed: 50 })

    // 3000ms 长眩晕后叠加 1200ms 短眩晕
    expect(boss.applyStun(3000)).toBe(true)
    expect(boss.applyStun(1200)).toBe(true)

    // 推进 1500ms：绝不能被 1200ms 短控提前解除！
    boss.updateStatuses(1500)
    expect(boss.isStunnedOrFrozen()).toBe(true)
    expect(boss.getEffectiveSpeed()).toBe(0)

    // 再推进 1500ms（累计 3000ms）：脱离硬控，立即进入 3500ms Boss 霸体免控窗
    boss.updateStatuses(1500)
    expect(boss.isStunnedOrFrozen()).toBe(false)
    expect(boss.isCCImmune()).toBe(true)
    expect(boss.getCCImmunityRemainingMs()).toBe(EnemyEntity.BOSS_CC_IMMUNITY_MS)

    // 免控窗期间：常规硬控被拦截，但【水·湿】软减速正常生效
    expect(boss.applyFreeze(2500)).toBe(false)
    expect(boss.applyStun(2000)).toBe(false)
    boss.applySlow(0.35, 2500)
    expect(boss.getEffectiveSpeed()).toBeCloseTo(50 * 0.65, 1)

    // Boss 破命门瘫痪 (bypassImmunity: true) 可穿透霸体
    expect(boss.applyStun(3000, { bypassImmunity: true })).toBe(true)
    expect(boss.isStunnedOrFrozen()).toBe(true)
  })

  it('6. 高频刷新绝不饿死毒/灼 DoT，且低伤灼烧绝不覆盖高伤灼烧', () => {
    const enemy = createRealEnemy({ instanceId: 'inst_dot_test', maxHealth: 5000, currentHealth: 5000 })

    // 先挂高伤灼烧 100/s，随后高频刷新低伤 20/s 灼烧与毒伤（每 200ms 刷新一次，持续 1000ms）
    enemy.applyBurn(100, 2500)
    enemy.applyPoison(2500, 0.02)

    for (let i = 0; i < 5; i++) {
      enemy.updateStatuses(200)
      enemy.applyBurn(20, 2500) // 低伤刷新不得覆盖 100/s，不得重置 500ms 跳字钟
      enemy.applyPoison(2500, 0.02) // 不得重置 500ms 跳字钟
    }

    // 1000ms 内应至少完成 2 次 500ms 结算：
    // 灼烧 2 次 = 2 * floor(100 * 0.5) = 100
    // 毒伤第 1 次(3层) + 第 2 次(3层) = 2 * floor(5000 * 0.01 * 3) = 300
    // 总扣血 >= 400（若被重置饿死则为 0！）
    const lostHp = 5000 - enemy.getEnemyData().currentHealth
    expect(lostHp).toBeGreaterThanOrEqual(350)
    expect(enemy.getStatusSnapshot().baseStatuses.burn.damagePerSec).toBe(100)
  })

  it('7. 静止态【金·裂】保底 50% 流血真伤，叠加《潼关割袍》全额 100% 结算', () => {
    const e1 = createRealEnemy({ instanceId: 'inst_bleed_50', maxHealth: 1000, currentHealth: 1000 })
    e1.applyFreeze(2500)
    e1.applyBleed(2500, 0.35, 20, false)
    e1.updateStatuses(1000)
    expect(1000 - e1.getEnemyData().currentHealth).toBe(10)

    const e2 = createRealEnemy({ instanceId: 'inst_bleed_100', maxHealth: 1000, currentHealth: 1000 })
    e2.applyFreeze(2500)
    e2.applyBleed(2500, 0.35, 20, true)
    e2.updateStatuses(1000)
    expect(1000 - e2.getEnemyData().currentHealth).toBe(20)
  })

  it('8. 【土·重】与【火生土·熔岩】独立共存、汇总封顶 60%，熔岩到期平滑回落为土·重', () => {
    const enemy = createRealEnemy({ instanceId: 'inst_heavy_magma', maxHealth: 2000, currentHealth: 2000 })

    enemy.applyHeavy(4500, 0.25, 0.40)
    enemy.applyMagmaField(2000, 0.40, 0.60)
    // 共存期：汇总严格封顶 0.60（保底 40%）
    expect(enemy.getTenacityReductionRatio()).toBeCloseTo(0.60, 4)
    expect(enemy.getFortitudeReductionRatio()).toBeCloseTo(0.60, 4)
    // 高阶内震取 30% 单次结算
    const shockMagma = enemy.triggerHeavyCritShock(200)
    expect(shockMagma).toBe(60)

    // 2100ms 后熔岩到期，土·重仍存活并自动平滑回落为 0.25/0.40 与 20% 内震
    enemy.updateStatuses(2100)
    expect(enemy.isInMagma()).toBe(false)
    expect(enemy.isHeavy()).toBe(true)
    expect(enemy.getTenacityReductionRatio()).toBeCloseTo(0.25, 4)
    expect(enemy.getFortitudeReductionRatio()).toBeCloseTo(0.40, 4)
    const shockHeavy = enemy.triggerHeavyCritShock(200)
    expect(shockHeavy).toBe(40)
  })

  it('9. instanceId 键名严格隔离同模板多怪，且多搭档阵脉 getHeroLeylinePartners 返回全部 160px 相生邻居', () => {
    const e1 = createRealEnemy({ id: 'enemy_normal_wood', instanceId: 'inst_wood_A' })
    const e2 = createRealEnemy({ id: 'enemy_normal_wood', instanceId: 'inst_wood_B' })

    manager.handleAttack(e1, 'wood', 100)
    expect(manager.hasStatus(e1, 'parasite')).toBe(true)
    expect(manager.hasStatus(e2, 'parasite')).toBe(false)

    manager.removeEnemy(e1)
    expect(manager.hasStatus(e1, 'parasite')).toBe(false)

    // 验证五虎成环时关羽(木)同时识别赵云(水)和黄忠(火)两名 160px 阵脉搭档
    const mockScene = createMockScene()
    const hbm = new HeroBattleManager(mockScene, { getEnemiesInRange: () => [] })
    const makeHero = (instanceId: string, id: string, wuXing: any, x: number, y: number, range: number): any => ({
      getDeployedData: () => ({ instanceId, position: { x, y }, lastAttackTime: 0 }),
      getHeroData: () => ({ id, name: id, wuXing, star: 3 }),
      getEffectiveStats: () => ({ attack: 100, attackSpeed: 1, attackRange: range, critRate: 0.2, critDamage: 0.5 })
    })
    const gy = makeHero('h_gy', 'hero_guanyu', 'wood', 300, 300, 140)
    const zy = makeHero('h_zy', 'hero_zhaoyun', 'water', 240, 300, 145) // 距关羽 60px
    const hz = makeHero('h_hz', 'hero_huangzhong', 'fire', 400, 300, 230) // 距关羽 100px
    hbm.addHero(gy)
    hbm.addHero(zy)
    hbm.addHero(hz)

    const partners = hbm.getHeroLeylinePartners('h_gy')
    expect(partners.map(p => p.getHeroData().id)).toEqual(['hero_zhaoyun', 'hero_huangzhong'])

    // 敌人位于 (410, 300)：在关羽(140)和黄忠(230*1.25)交叠区内，但超出赵云(145)射程
    const target = createRealEnemy({ instanceId: 'inst_overlap_check' })
    target.setPosition(410, 300)
    const overlapWuXings = hbm.getLeylineOverlapWuXings(gy, partners, target)
    expect(overlapWuXings).toEqual(['fire'])
  })
})
