import { describe, it, expect, vi } from 'vitest'

vi.mock('phaser', () => ({
  default: {
    Math: {
      Distance: {
        Between: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1)
      }
    }
  }
}))

import { HeroBattleManager } from '@/core/hero/HeroBattleManager'
import { EndlessModeManager } from '@/core/level/EndlessModeManager'
import { level1Config, level2Config, level3Config, level4Config, level5Config } from '@/data/levels/chapter1'

describe('Phase C · 塔防索敌优先级、波次曲线与五卷地图拓扑验证', () => {
  const makeMockEnemy = (id: string, type: 'normal' | 'elite' | 'boss', pathProgress: number, hp: number, x: number, y: number) => ({
    x,
    y,
    getEnemyData: () => ({ id, type, pathProgress, currentHealth: hp, maxHealth: hp, isActive: true, position: { x, y } })
  })

  const makeMockHero = (mode: 'first' | 'boss' | 'strongest' | 'closest') => ({
    getDeployedData: () => ({ instanceId: 'h1', position: { x: 200, y: 200 }, lastAttackTime: 0 }),
    getHeroData: () => ({ id: 'hero_guanyu', name: '关羽', wuXing: 'wood', star: 1 }),
    getEffectiveStats: () => ({ attack: 90, attackSpeed: 1, attackRange: 200, critRate: 0.15, critDamage: 0.5 }),
    getTargetPriority: () => mode
  })

  it('1. 四档索敌优先级（先登 first / 擒王 boss / 强敌 strongest / 最近 closest）精准命中对应目标', () => {
    const leadMinion = makeMockEnemy('e_lead', 'normal', 0.85, 100, 320, 200)
    const closeMinion = makeMockEnemy('e_close', 'normal', 0.25, 110, 215, 200)
    const tankElite = makeMockEnemy('e_elite', 'elite', 0.45, 450, 280, 200)
    const boss = makeMockEnemy('e_boss', 'boss', 0.35, 1500, 290, 200)

    const enemyMgr: any = {
      getEnemiesInRange: () => [closeMinion, tankElite, boss, leadMinion],
      getNearestEnemy: () => closeMinion
    }
    const mockScene: any = { add: {}, tweens: {}, time: { now: 1000 } }
    const hbm = new HeroBattleManager(mockScene, enemyMgr) as any

    expect(hbm.selectTarget(makeMockHero('first')).getEnemyData().id).toBe('e_lead')
    expect(hbm.selectTarget(makeMockHero('boss')).getEnemyData().id).toBe('e_boss')
    expect(hbm.selectTarget(makeMockHero('strongest')).getEnemyData().id).toBe('e_boss')
    expect(hbm.selectTarget(makeMockHero('closest')).getEnemyData().id).toBe('e_close')
  })

  it('2. 15 波成长曲线：前 5 波平缓开局，6~15 波稳步拉升杜绝后期失压', () => {
    const w1 = EndlessModeManager.getStatMultiplier(1).healthMultiplier
    const w5 = EndlessModeManager.getStatMultiplier(5).healthMultiplier
    const w10 = EndlessModeManager.getStatMultiplier(10).healthMultiplier
    const w15 = EndlessModeManager.getStatMultiplier(15).healthMultiplier

    expect(w1).toBe(1)
    expect(w5).toBeGreaterThan(1.18)
    expect(w5).toBeLessThan(1.30)
    expect(w10).toBeGreaterThan(2.0)
    expect(w15).toBeGreaterThan(3.4)
  })

  it('3. 五卷古战场地图路径拓扑互不雷同', () => {
    const sigs = [level1Config, level2Config, level3Config, level4Config, level5Config].map(cfg =>
      cfg.map.path.map(p => `${p.x},${p.y}`).join('->')
    )
    expect(new Set(sigs).size).toBe(5)
  })
})
