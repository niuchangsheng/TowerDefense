import { describe, it, expect, vi } from 'vitest'

vi.mock('phaser', () => ({ default: {} }))

import { AUGMENT_POOL, REPEATABLE_AUGMENTS, getAugmentById } from '@/data/augments'
import { DYNAMIC_WEATHERS } from '@/core/battle/WeatherSystem'
import { getEnemyConfig } from '@/data/enemies'
import {
  AUGMENT_TACTICAL_PROFILES,
  getAugmentTacticalProfile,
  evaluateAugmentOptions,
  buildBattleIntelSummary,
  AugmentTacticalContext
} from '@/core/augment/AugmentTacticalAdvisor'

describe('AugmentTacticalAdvisor 军师定计三鉴（契合阵容 / 最佳天时 / 专克强敌）测试', () => {
  const allAugments = [...AUGMENT_POOL, ...REPEATABLE_AUGMENTS]

  it('30 卷锦囊均具备完整的结构化战术画像且天时与统帅 ID 合法', () => {
    expect(allAugments.length).toBe(30)
    for (const aug of allAugments) {
      const profile = AUGMENT_TACTICAL_PROFILES[aug.id]
      expect(profile, `缺少战术画像: ${aug.id}`).toBeDefined()
      expect(profile.rosterSummary.length).toBeGreaterThan(2)
      expect(profile.weatherSummary.length).toBeGreaterThan(2)
      expect(profile.counterSummary.length).toBeGreaterThan(2)
      expect(profile.compendiumWeatherTitle.length).toBeGreaterThan(2)
      expect(profile.compendiumBossTitle.length).toBeGreaterThan(2)

      for (const wid of profile.weatherIds) {
        expect(DYNAMIC_WEATHERS[wid], `无效天时ID: ${wid}`).toBeDefined()
      }
      for (const bid of profile.counterBossIds) {
        const boss = getEnemyConfig(bid)
        expect(boss, `无效BossID: ${bid}`).toBeDefined()
        expect(boss?.type).toBe('boss')
      }
    }
  })

  it('准确识别名将专属与双五行相生阵脉的在阵 / 缺系 / 待派状态', () => {
    const guanyuAug = getAugmentById('aug_guanyu_yanyu')!
    const waterWoodAug = getAugmentById('aug_nourish_spread')!
    const woodFireAug = getAugmentById('aug_wind_fire')!

    const ctx: AugmentTacticalContext = {
      mode: 'battle',
      currentWave: 4,
      deployedHeroIds: ['hero_zhaoyun', 'hero_guanyu'],
      deployedWuXing: ['water', 'wood'],
      availableHeroIds: ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong'],
      availableWuXing: ['water', 'wood', 'fire'],
      activeLeylinePairs: [['water', 'wood']],
      currentWeatherId: 'wood_rain',
      nextWeatherId: 'fire_drought',
      upcomingBossId: 'enemy_boss_zhangjiao',
      stageBossId: 'enemy_boss_zhangjiao'
    }

    const evals = evaluateAugmentOptions([guanyuAug, waterWoodAug, woodFireAug], ctx)

    // 关羽已上阵 + 天克梅雨瘴林 + 专克本段张角 -> 满格三强契合且军师首推
    expect(evals[0].roster.matchLevel).toBe('strong')
    expect(evals[0].roster.badgeText).toBe('✓ 关羽已上阵')
    expect(evals[0].weather.matchLevel).toBe('strong')
    expect(evals[0].weather.badgeText).toBe('★ 破当前天险')
    expect(evals[0].counter.matchLevel).toBe('strong')
    expect(evals[0].counter.badgeText).toBe('★ 克本段张角')
    expect(evals[0].isRecommended).toBe(true)
    expect(evals[0].recommendBadgeText).toBe('★ 军师首推 · 三全')

    // 水淹七军：水木阵脉已连 + 梅雨当前当令
    expect(evals[1].roster.matchLevel).toBe('strong')
    expect(evals[1].roster.badgeText).toBe('✓ 阵脉已成')
    expect(evals[1].weather.matchLevel).toBe('strong')
    expect(evals[1].weather.badgeText).toBe('★ 当前当令')
    expect(evals[1].isRecommended).toBe(false)

    // 赤壁东风：缺火但帐下黄忠可派 + 下段赤地焚风当令 + 克张角
    expect(evals[2].roster.matchLevel).toBe('partial')
    expect(evals[2].roster.badgeText).toBe('◐ 缺火可派')
    expect(evals[2].weather.matchLevel).toBe('upcoming')
    expect(evals[2].weather.badgeText).toBe('▸ 下段当令')
    expect(evals[2].counter.matchLevel).toBe('strong')
    expect(evals[2].counter.badgeText).toBe('★ 克本段张角')
  })

  it('战前未落子阶段通过帐下已解锁英雄区分「帐下可组 / 待派」与「暂缺该系」', () => {
    const waterWoodAug = getAugmentById('aug_nourish_spread')!
    const earthMetalAug = getAugmentById('aug_sharp_edge')!
    const guanyuAug = getAugmentById('aug_guanyu_yanyu')!

    const prepCtx: AugmentTacticalContext = {
      mode: 'battle',
      currentWave: 1,
      deployedHeroIds: [],
      deployedWuXing: [],
      availableHeroIds: ['hero_zhaoyun', 'hero_guanyu'],
      availableWuXing: ['water', 'wood'],
      currentWeatherId: 'wood_rain',
      nextWeatherId: 'metal_wind',
      upcomingBossId: 'enemy_boss_zhangjiao',
      stageBossId: 'enemy_boss_zhangjiao'
    }

    const evals = evaluateAugmentOptions([waterWoodAug, earthMetalAug, guanyuAug], prepCtx)
    expect(evals[0].roster.badgeText).toBe('◎ 帐下可组')
    expect(evals[1].roster.matchLevel).toBe('none')
    expect(evals[1].roster.badgeText).toBe('○ 暂缺该系')
    expect(evals[2].roster.badgeText).toBe('◎ 关羽待派')
    expect(evals[2].isRecommended).toBe(true)
  })

  it('识别观星借天策双象相生、无尽伴生副天时、本卷守关主帅与残血救急', () => {
    const qimen = getAugmentById('aug_celestial_tome')!
    const starPray = getAugmentById('aug_wuzhangyuan_star')!
    const ironFort = getAugmentById('aug_endless_iron_fortress')!

    const ctx: AugmentTacticalContext = {
      mode: 'battle',
      currentWave: 26,
      isEndless: true,
      deployedHeroIds: ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong'],
      deployedWuXing: ['water', 'wood', 'fire'],
      currentWeatherId: 'wood_rain',
      nextWeatherId: 'fire_drought',
      secondaryWeatherId: 'earth_sand',
      upcomingBossId: 'enemy_boss_caoren',
      stageBossId: 'enemy_boss_lvbu',
      playerHealth: 8,
      maxPlayerHealth: 20
    }

    const evals = evaluateAugmentOptions([qimen, starPray, ironFort], ctx)

    // 奇门遁甲：木雨 + 火风构成木生火双象相生
    expect(evals[0].weather.matchLevel).toBe('strong')
    expect(evals[0].weather.badgeText).toBe('★ 双象相生')

    // 五丈原祈星：命中 Wave 26 伴生副天时 earth_sand -> 破当前天险 + 残血帅营救急
    expect(evals[1].weather.matchLevel).toBe('strong')
    expect(evals[1].weather.badgeText).toBe('★ 破当前天险')
    expect(evals[1].counter.badgeText).toBe('★ 帅营救急')

    // 百战玄甲：残血帅营救急
    expect(evals[2].counter.matchLevel).toBe('strong')
    expect(evals[2].counter.badgeText).toBe('★ 帅营救急')
  })

  it('当三张卡均未达到强契合门槛时，绝不强行颁发「军师首推」', () => {
    const a1 = getAugmentById('aug_repeat_attack')!
    const a2 = getAugmentById('aug_repeat_cost')!
    const a3 = getAugmentById('aug_repeat_heal')!

    const ctx: AugmentTacticalContext = {
      mode: 'battle',
      currentWave: 12,
      deployedHeroIds: ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei'],
      deployedWuXing: ['water', 'wood', 'fire', 'metal', 'earth'],
      currentWeatherId: 'clear',
      upcomingBossId: 'enemy_boss_lvbu',
      playerHealth: 20,
      maxPlayerHealth: 20
    }

    const evals = evaluateAugmentOptions([a1, a2, a3], ctx)
    expect(evals.some((e) => e.isRecommended)).toBe(false)
  })

  it('正确生成顶部战局情报条摘要（含实战与图鉴演练双模式）', () => {
    const battleSummary = buildBattleIntelSummary({
      mode: 'battle',
      currentWave: 4,
      deployedHeroIds: ['hero_zhaoyun', 'hero_guanyu'],
      deployedWuXing: ['water', 'wood'],
      activeLeylinePairs: [['water', 'wood']],
      currentWeatherId: 'wood_rain',
      nextWeatherId: 'fire_drought',
      upcomingBossId: 'enemy_boss_zhangjiao',
      stageBossId: 'enemy_boss_lvbu'
    })

    expect(battleSummary).not.toBeNull()
    expect(battleSummary?.isSimulation).toBe(false)
    expect(battleSummary?.rosterText).toContain('赵云(水)')
    expect(battleSummary?.rosterText).toContain('1阵脉')
    expect(battleSummary?.weatherText).toContain('梅雨瘴林')
    expect(battleSummary?.weatherText).toContain('赤地焚风')
    expect(battleSummary?.enemyText).toContain('张角')
    expect(battleSummary?.enemyText).toContain('主帅吕布')

    const fallbackProfile = getAugmentTacticalProfile({
      id: 'aug_custom_fallback',
      name: '测试奇谋',
      description: '测试',
      rarity: 'common',
      category: 'general',
      effects: {}
    })
    expect(fallbackProfile.rosterSummary).toBe('全阵容通用')
  })
})
