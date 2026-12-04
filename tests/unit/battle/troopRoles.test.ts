import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    GameObjects: {
      Container: class {
        public scene: any
        public x = 0
        public y = 0
        public active = true
        public depth = 0
        constructor(scene?: any, x = 0, y = 0) {
          this.scene = scene
          this.x = x
          this.y = y
        }
        add() { return this }
        addAt() { return this }
        remove() { return this }
        setDepth(d: number) { this.depth = d; return this }
        setAlpha() { return this }
        setScale() { return this }
        setRotation() { return this }
        setSize() { return this }
        setInteractive() { return this }
        setPosition(x: number, y: number) { this.x = x; this.y = y; return this }
        destroy() { this.active = false }
      },
      Text: class {
        setOrigin() { return this }
        setDepth() { return this }
        destroy() {}
      },
      Graphics: class {
        lineStyle() { return this }
        beginPath() { return this }
        moveTo() { return this }
        lineTo() { return this }
        strokePath() { return this }
        fillStyle() { return this }
        fillCircle() { return this }
        strokeCircle() { return this }
        fillEllipse() { return this }
        strokeEllipse() { return this }
        fillRoundedRect() { return this }
        strokeRoundedRect() { return this }
        clear() { return this }
        destroy() {}
        setDepth() { return this }
        setAlpha() { return this }
        setVisible() { return this }
      },
      Rectangle: class {},
      Image: class {}
    },
    Geom: {
      Rectangle: Object.assign(class { constructor(..._args: any[]) {} }, { Contains: () => true }),
      Circle: Object.assign(class { constructor(..._args: any[]) {} }, { Contains: () => true })
    },
    Math: {
      Distance: {
        Between: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1)
      },
      Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
    }
  }
}))

vi.mock('@/effects/CharacterAttackFX', () => ({
  CharacterAttackFX: class {
    lunge() {}
    damageText() {}
    static getWorldXY(obj: any) { return { x: obj?.x ?? 0, y: obj?.y ?? 0 } }
  }
}))
vi.mock('@/effects/WeaponFX', () => ({
  WeaponFX: class {
    setHitStopGap() {}
  }
}))
vi.mock('@/effects/SoundFX', () => ({
  SoundFX: {
    unlock: () => {},
    play: () => {},
    bowSnap: () => {},
    thud: () => {},
    gong: () => {},
    stamp: () => {},
    whoosh: () => {}
  }
}))
vi.mock('@/render', () => ({
  playWeaponAttackFX: (_scene: any, _from: any, _to: any, _weapon: any, _el: any, opts?: { onHit?: () => void }) => {
    opts?.onHit?.()
  },
  ProceduralWarriorRig: class {
    setScale() { return this }
    setPosition() { return this }
    setTint() { return this }
    playAttack() {}
    destroy() {}
  },
  ensureHeroVisualTexture: () => 'hero_placeholder'
}))

import { TroopBattleManager } from '@/core/battle/TroopBattleManager'
import { BattleSystem } from '@/core/battle/BattleSystem'
import { EnemyEntity } from '@/entities/EnemyEntity'
import { bossEnemies } from '@/data/enemies'
import { troops, getTroopConfig } from '@/data/troops'
import { level1Config } from '@/data/levels/chapter1/level1'
import { heroes } from '@/data/heroes'
import { Hero, TroopConfig } from '@/types'

function createMockEnemy(opts: {
  id: string
  x: number
  y: number
  hp: number
  maxHp?: number
  pathProgress: number
}) {
  const data = {
    id: opts.id,
    name: opts.id,
    type: 'normal' as const,
    position: { x: opts.x, y: opts.y },
    currentHealth: opts.hp,
    maxHealth: opts.maxHp ?? opts.hp,
    pathProgress: opts.pathProgress,
    isActive: true
  }
  const taken: number[] = []
  let died = false
  return {
    x: opts.x,
    y: opts.y,
    active: true,
    taken,
    get isDead() { return died },
    getEnemyData: () => data,
    takeDamage: (dmg: number) => {
      taken.push(dmg)
      data.currentHealth = Math.max(0, data.currentHealth - dmg)
      return dmg
    },
    hitShake: () => {},
    die: () => {
      died = true
      data.isActive = false
    }
  }
}

function createMockTroop(cfg: TroopConfig, pos: { x: number; y: number }, opts?: { chargeUntil?: number }) {
  const deployed = {
    troopId: cfg.id,
    instanceId: `inst_${cfg.id}`,
    position: { ...pos },
    lastAttackTime: 0
  }
  let chargeUntil = opts?.chargeUntil ?? 0
  return {
    x: pos.x,
    y: pos.y,
    active: true,
    getTroopData: () => cfg,
    getDeployedData: () => deployed,
    updateLastAttackTime: (t: number) => { deployed.lastAttackTime = t },
    playAttackAnimation: () => {},
    triggerChargeBuff: (nowMs: number, durationMs = 3000) => { chargeUntil = nowMs + durationMs },
    isChargeBuffActive: (nowMs: number) => nowMs < chargeUntil
  }
}

function createMockScene(): any {
  const objProxy: any = new Proxy({}, { get: () => () => objProxy })
  return {
    add: new Proxy(
      {},
      {
        get() {
          return () => objProxy
        }
      }
    ),
    tweens: { add: () => {}, killTweensOf: () => {} },
    textures: {
      exists: () => false,
      createCanvas: () => {
        const mockGrad = { addColorStop: () => {} }
        const proxyCtx = new Proxy(
          { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', textAlign: '', textBaseline: '' },
          {
            get(target, prop) {
              if (prop in target) return (target as any)[prop]
              if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => mockGrad
              return () => {}
            }
          }
        )
        return { getContext: () => proxyCtx, refresh: () => {} }
      }
    },
    time: {
      now: 1000,
      addEvent: () => ({ remove: () => {} }),
      delayedCall: () => ({ remove: () => {} })
    },
    events: { on: () => {}, off: () => {}, once: () => {} }
  }
}

function collectDeployableCells(bs: BattleSystem): Array<{ col: number; row: number }> {
  const grid = bs.getDeployGrid()
  const out: Array<{ col: number; row: number }> = []
  for (let row = 2; row <= 14; row++) {
    for (let col = 2; col <= 28; col++) {
      if (grid.canPlaceFootprint([{ col, row }])) {
        out.push({ col, row })
      }
    }
  }
  return out
}

describe('亲卫四营重构机制单元测试（Option B）', () => {
  it('1. 亲卫四营配置齐备：枪横扫 / 刀护主 / 弓斩杀 / 骑机动，成本分明且不越界五行基础状态', () => {
    expect(troops).toHaveLength(4)
    expect(getTroopConfig('troop_spearman')?.roleTag).toBe('横扫')
    expect(getTroopConfig('troop_swordsman')?.roleTag).toBe('护主')
    expect(getTroopConfig('troop_archer')?.roleTag).toBe('斩杀')
    expect(getTroopConfig('troop_cavalry')?.roleTag).toBe('机动')

    expect(getTroopConfig('troop_spearman')?.deploymentCost).toBe(5)
    expect(getTroopConfig('troop_swordsman')?.deploymentCost).toBe(6)
    expect(getTroopConfig('troop_archer')?.deploymentCost).toBe(6)
    expect(getTroopConfig('troop_cavalry')?.deploymentCost).toBe(8)
  })

  it('2. 亲卫营统一采用【先登 (first)】索敌：优先攻击路径进度最靠前敌军', () => {
    const closeEnemy = createMockEnemy({ id: 'close', x: 210, y: 200, hp: 100, pathProgress: 0.2 })
    const leadEnemy = createMockEnemy({ id: 'lead', x: 280, y: 200, hp: 100, pathProgress: 0.85 })
    const enemyMgr = {
      getEnemiesInRange: () => [closeEnemy, leadEnemy],
      getNearestEnemy: () => closeEnemy
    }
    const mgr = new TroopBattleManager(createMockScene(), enemyMgr)
    const archer = createMockTroop(getTroopConfig('troop_archer')!, { x: 200, y: 200 })
    mgr.addTroop(archer as any)

    mgr.update(16, 2000)
    expect(leadEnemy.taken.length).toBe(1)
    expect(closeEnemy.taken.length).toBe(0)
  })

  it('3. 枪兵【横扫】：主目标受 100% 伤害，周围 56px 至多 3 名副目标受 60% 横扫溅射（并计入击杀列表）', () => {
    const spearCfg = getTroopConfig('troop_spearman')!
    const primary = createMockEnemy({ id: 'p', x: 250, y: 200, hp: 100, pathProgress: 0.9 })
    const near1 = createMockEnemy({ id: 'n1', x: 270, y: 200, hp: 10, pathProgress: 0.8 }) // 会被溅射直接击杀
    const near2 = createMockEnemy({ id: 'n2', x: 240, y: 230, hp: 100, pathProgress: 0.7 })
    const near3 = createMockEnemy({ id: 'n3', x: 260, y: 220, hp: 100, pathProgress: 0.6 })
    const near4 = createMockEnemy({ id: 'n4', x: 255, y: 190, hp: 100, pathProgress: 0.5 }) // 第4名副目标超上限不溅射
    const far = createMockEnemy({ id: 'far', x: 350, y: 200, hp: 100, pathProgress: 0.4 })

    const allEnemies = [primary, near1, near2, near3, near4, far]
    const enemyMgr = {
      getEnemiesInRange: (pos: { x: number; y: number }, r: number) =>
        allEnemies.filter(e => Math.hypot(e.x - pos.x, e.y - pos.y) <= r),
      getNearestEnemy: () => primary
    }
    const mgr = new TroopBattleManager(createMockScene(), enemyMgr)
    const spear = createMockTroop(spearCfg, { x: 200, y: 200 })
    mgr.addTroop(spear as any)

    const killed = mgr.update(16, 2000)
    const expectedSplash = Math.round(spearCfg.baseAttack * 0.60)

    expect(primary.taken).toEqual([spearCfg.baseAttack])
    expect(near1.taken).toEqual([expectedSplash])
    expect(near2.taken).toEqual([expectedSplash])
    expect(near3.taken).toEqual([expectedSplash])
    expect(near4.taken).toEqual([])
    expect(far.taken).toEqual([])
    expect(killed.map(e => e.getEnemyData().id)).toContain('n1')
  })

  it('4. 刀兵【护主】：120px 内贴近五虎主将时伤害 +35%、攻速 +30%，远离后恢复基础面板', () => {
    const swordCfg = getTroopConfig('troop_swordsman')!
    const target = createMockEnemy({ id: 'e1', x: 230, y: 200, hp: 500, pathProgress: 0.5 })
    const enemyMgr = {
      getEnemiesInRange: () => [target],
      getNearestEnemy: () => target
    }
    const mgr = new TroopBattleManager(createMockScene(), enemyMgr)
    const sword = createMockTroop(swordCfg, { x: 200, y: 200 })
    mgr.addTroop(sword as any)

    // 无主将附近：基础伤害
    mgr.setDeployedHeroesProvider(() => [{ getDeployedData: () => ({ position: { x: 500, y: 500 } }) } as any])
    expect(mgr.isSwordsmanGuardingHero(sword as any)).toBe(false)
    mgr.update(16, 2000)
    expect(target.taken[0]).toBe(swordCfg.baseAttack)

    // 有主将在 100px 内：触发护主（+35% 伤害、+30% 攻速）
    mgr.setDeployedHeroesProvider(() => [{ getDeployedData: () => ({ position: { x: 280, y: 200 } }) } as any])
    expect(mgr.isSwordsmanGuardingHero(sword as any)).toBe(true)
    const guardedInterval = Math.ceil(1000 / (swordCfg.attackSpeed * 1.30))
    // 间隔比基础间隔更短（原间隔约 769ms，护主后约 592ms），在 2000 + guardedInterval 时即可提前出刀
    mgr.update(16, 2000 + guardedInterval + 5)
    expect(target.taken[1]).toBe(Math.round(swordCfg.baseAttack * 1.35))
  })

  it('5. 弓兵【斩杀】：敌军生命 < 35% 时触发 +60% 斩杀补刀伤害', () => {
    const archerCfg = getTroopConfig('troop_archer')!
    const healthy = createMockEnemy({ id: 'full', x: 250, y: 200, hp: 80, maxHp: 100, pathProgress: 0.9 })
    const lowHp = createMockEnemy({ id: 'low', x: 250, y: 200, hp: 30, maxHp: 100, pathProgress: 0.9 })

    let currentTarget = healthy
    const enemyMgr = {
      getEnemiesInRange: () => [currentTarget],
      getNearestEnemy: () => currentTarget
    }
    const mgr = new TroopBattleManager(createMockScene(), enemyMgr)
    const archer = createMockTroop(archerCfg, { x: 200, y: 200 })
    mgr.addTroop(archer as any)

    mgr.update(16, 2000)
    expect(healthy.taken[0]).toBe(archerCfg.baseAttack)

    currentTarget = lowHp
    mgr.update(16, 4000)
    expect(lowHp.taken[0]).toBe(Math.round(archerCfg.baseAttack * 1.60))
  })

  it('6. 骑兵【机动冲锋】：3s 冲锋增益期间攻速 +45%', () => {
    const cavCfg = getTroopConfig('troop_cavalry')!
    const target = createMockEnemy({ id: 'e1', x: 240, y: 200, hp: 500, pathProgress: 0.5 })
    const enemyMgr = {
      getEnemiesInRange: () => [target],
      getNearestEnemy: () => target
    }
    const mgr = new TroopBattleManager(createMockScene(), enemyMgr)
    const cav = createMockTroop(cavCfg, { x: 200, y: 200 })
    mgr.addTroop(cav as any)

    // 首次攻击在 t=2000
    mgr.update(16, 2000)
    expect(target.taken.length).toBe(1)

    // 激活 3s 冲锋：攻速 1.2 * 1.45 = 1.74 -> 间隔约 575ms（基础间隔约 833ms）
    cav.triggerChargeBuff(2000, 3000)
    mgr.update(16, 2600)
    expect(target.taken.length).toBe(2)
  })
})

describe('BattleSystem 亲卫限编 6 队与骑兵战中驰援验证', () => {
  let battleSystem: BattleSystem
  let heroMap: Map<string, Hero>

  beforeEach(() => {
    heroMap = new Map()
    for (const h of heroes) {
      heroMap.set(h.id, { ...h, isUnlocked: true })
    }
    const richLevel = { ...level1Config, playerStartCost: 200 }
    battleSystem = new BattleSystem(createMockScene(), richLevel, heroMap)
    battleSystem.initDeploymentPhase()
  })

  it('1. 亲卫全场限编 6 队：第 7 队返回 troopLimitReached，撤下 1 队后恢复可部署', () => {
    const deployableCells = collectDeployableCells(battleSystem)
    expect(deployableCells.length).toBeGreaterThanOrEqual(8)

    let firstTroopInstanceId = ''
    battleSystem.onTroopPlaced((entity) => {
      if (!firstTroopInstanceId) firstTroopInstanceId = entity.getDeployedData().instanceId
    })

    for (let i = 0; i < BattleSystem.MAX_DEPLOYED_TROOPS; i++) {
      const res = battleSystem.placeTroop('troop_spearman', deployableCells[i])
      expect(res.success).toBe(true)
    }
    expect(battleSystem.getDeployedTroopCount()).toBe(6)

    // 第 7 队被硬上限拦截
    const seventh = battleSystem.placeTroop('troop_archer', deployableCells[6])
    expect(seventh.success).toBe(false)
    expect(seventh.reason).toBe('troopLimitReached')

    // 撤下 1 队后可再补编 1 队
    const retreat = battleSystem.retreatTroop(firstTroopInstanceId)
    expect(retreat.success).toBe(true)
    expect(battleSystem.getDeployedTroopCount()).toBe(5)

    const replacement = battleSystem.placeTroop('troop_archer', deployableCells[6])
    expect(replacement.success).toBe(true)
    expect(battleSystem.getDeployedTroopCount()).toBe(6)
  })

  it('2. 交火期仅骑兵允许自由换位，且真正换格落地后才触发 3s【机动冲锋】', () => {
    const cells = collectDeployableCells(battleSystem)
    let cavEntity: any = null
    let spearEntity: any = null
    let heroEntity: any = null

    battleSystem.onTroopPlaced((entity) => {
      if (entity.getTroopData().type === 'cavalry') cavEntity = entity
      if (entity.getTroopData().type === 'spearman') spearEntity = entity
    })
    battleSystem.onHeroPlaced((entity) => { heroEntity = entity })

    expect(battleSystem.placeTroop('troop_cavalry', cells[0]).success).toBe(true)
    expect(battleSystem.placeTroop('troop_spearman', cells[1]).success).toBe(true)
    expect(battleSystem.placeHero('hero_guanyu', cells[2]).success).toBe(true)

    // 开战并模拟场上有活跃敌军
    battleSystem.startBattle()
    const enemyMgr = (battleSystem as any).enemyManager
    vi.spyOn(enemyMgr, 'getEnemyCount').mockReturnValue(2)

    expect(battleSystem.canRepositionUnits()).toBe(false)
    expect(battleSystem.canRepositionUnit(cavEntity.getDeployedData().instanceId)).toBe(true)
    expect(battleSystem.canRepositionUnit(spearEntity.getDeployedData().instanceId)).toBe(false)
    expect(battleSystem.canRepositionUnit(heroEntity.getDeployedData().instanceId)).toBe(false)

    // 原地落回不白嫖冲锋
    const cavId = cavEntity.getDeployedData().instanceId
    const fp1 = battleSystem.beginUnitDrag(cavId)!
    expect(fp1).toBeTruthy()
    expect(battleSystem.dropUnitOnCell(cavId, cells[0], fp1).success).toBe(true)
    expect(cavEntity.isChargeBuffActive(100)).toBe(false)

    // 真正换格驰援落地触发 3s 冲锋
    const fp2 = battleSystem.beginUnitDrag(cavId)!
    expect(battleSystem.dropUnitOnCell(cavId, cells[3], fp2).success).toBe(true)
    expect(cavEntity.isChargeBuffActive(100)).toBe(true)
    expect(cavEntity.isChargeBuffActive(3500)).toBe(false)
  })

  it('3. 江河水域禁止陆军落水驻防，河岸陆地格仍保持合法可布阵', () => {
    const grid = battleSystem.getDeployGrid()
    // 卷一河道区域为 x: 850..948 (col 21: x=840..880 中心 860 在河内；col 22: x=880..920 中心 900 在河内)
    expect(grid.isRiverCell({ col: 22, row: 3 })).toBe(true)
    expect(grid.canPlaceFootprint([{ col: 22, row: 3 }])).toBe(false)
    const waterAttempt = battleSystem.placeTroop('troop_spearman', { col: 22, row: 3 })
    expect(waterAttempt.success).toBe(false)
    expect(waterAttempt.reason).toBe('invalidPosition')

    // 河岸外陆地格（col 10, row 6）可正常部署
    expect(grid.isRiverCell({ col: 10, row: 6 })).toBe(false)
    expect(grid.canPlaceFootprint([{ col: 10, row: 6 }])).toBe(true)
  })

  it('4. 下一波自动倒计时接口在出兵中返回 waiting=false，波次出完读秒中返回递减进度', () => {
    battleSystem.startBattle()
    const duringSpawn = battleSystem.getNextWaveCountdown()
    expect(duringSpawn.waiting).toBe(false)
    expect(duringSpawn.progress).toBe(0)

    // 推进足够时长让第 1 波敌人全部出完进入波间等待读秒
    const wm = (battleSystem as any).waveManager
    for (let i = 0; i < 40 && !wm.isWaiting(); i++) {
      wm.update(500)
    }
    expect(wm.isWaiting()).toBe(true)
    const cd1 = battleSystem.getNextWaveCountdown()
    expect(cd1.waiting).toBe(true)
    expect(cd1.progress).toBeGreaterThan(0)
    expect(cd1.progress).toBeLessThanOrEqual(1)
    expect(cd1.remainingSec).toBeGreaterThan(0)

    wm.update(1000)
    const cd2 = battleSystem.getNextWaveCountdown()
    if (cd2.waiting) {
      expect(cd2.progress).toBeLessThan(cd1.progress)
    }
  })

  it('5. 五大三国统帅 Boss（张角/曹仁/张辽/董卓/吕布）各自映射为互不相同的独立 2D 骨架原型', () => {
    const archetypes = bossEnemies.map(b => EnemyEntity.resolveBossArchetype({ id: b.id, wuXing: b.wuXing }))
    expect(bossEnemies).toHaveLength(5)
    expect(new Set(archetypes).size).toBe(5)
    expect(EnemyEntity.resolveBossArchetype({ id: 'enemy_boss_zhangjiao', wuXing: 'wood' })).toBe('boss_zhangjiao')
    expect(EnemyEntity.resolveBossArchetype({ id: 'enemy_boss_caoren', wuXing: 'metal' })).toBe('boss_caoren')
    expect(EnemyEntity.resolveBossArchetype({ id: 'enemy_boss_zhangliao', wuXing: 'water' })).toBe('boss_zhangliao')
    expect(EnemyEntity.resolveBossArchetype({ id: 'enemy_boss_dongzhuo', wuXing: 'earth' })).toBe('boss_dongzhuo')
    expect(EnemyEntity.resolveBossArchetype({ id: 'enemy_boss_lvbu', wuXing: 'fire' })).toBe('lvbu')
  })
})
