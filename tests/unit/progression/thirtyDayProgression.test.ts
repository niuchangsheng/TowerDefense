import { describe, it, expect, beforeEach } from 'vitest'
import { SaveManager } from '@/core/save/SaveManager'
import { EquipmentManager } from '@/core/equipment/EquipmentManager'
import { ProgressionManager, QUARTERMASTER_CATALOG } from '@/core/progression/ProgressionManager'
import { DamageCalculator } from '@/core/battle/DamageCalculator'
import { createDefaultHeroes, getHeroConfig } from '@/data/heroes'
import { PROGRESSION_GUIDES } from '@/data/guides'
import { BattleResult } from '@/types'

function makeCampaignVictory(
  levelId: string,
  deployedHeroIds: string[],
  overrides?: Partial<BattleResult>
): BattleResult {
  return {
    levelId,
    isVictory: true,
    elapsedTime: 180000,
    remainingHealth: 20,
    wavesCompleted: 15,
    deployedHeroIds,
    rewards: {
      soulStones: [],
      equipment: [],
      gems: [],
      gold: 300,
      experience: 150
    },
    stats: {
      totalKills: 180,
      eliteKills: 12,
      bossKills: 3,
      highestWave: 15,
      isEndless: false,
      battleMetrics: {
        statusApplications: { wet: 20, parasite: 18, burn: 16, heavy: 16, bleed: 16 },
        reactionTriggers: { nourish: 8, wildfire: 8, magma: 8, spikes: 8, shatter: 8 },
        longRangeHitsByHero: { hero_huangzhong: 20 },
        aegisBrokenTotal: 4
      }
    },
    ...overrides
  }
}

describe('30天渐进成长体系、首次解锁引导与全经济闭环校验', () => {
  let saveMgr: SaveManager
  let eqMgr: EquipmentManager

  beforeEach(() => {
    saveMgr = SaveManager.getInstance()
    eqMgr = EquipmentManager.getInstance()
    eqMgr.reset()
    saveMgr.deleteSlot(0)
    saveMgr.deleteSlot(1)
    saveMgr.createNewSave(1)
  })

  it('1. Day 1 新存档初出茅庐状态：仅水木双虎解锁、仅2件制式过渡兵械、0神兵0灵石0主材', () => {
    const heroes = saveMgr.loadHeroes()
    expect(heroes.get('hero_zhaoyun')?.isUnlocked).toBe(true)
    expect(heroes.get('hero_guanyu')?.isUnlocked).toBe(true)
    expect(heroes.get('hero_huangzhong')?.isUnlocked).toBe(false)
    expect(heroes.get('hero_machao')?.isUnlocked).toBe(false)
    expect(heroes.get('hero_zhangfei')?.isUnlocked).toBe(false)

    // 初始装备仅有2件制式过渡兵器（赵云精铁长枪 + 关羽百炼环首刀），无专属神兵、无满级宝石
    const ownedEq = eqMgr.getOwnedEquipment()
    expect(ownedEq.filter(e => e.type === 'artifact').length).toBe(0)
    expect(ownedEq.filter(e => e.type === 'weapon').length).toBe(2)
    expect(eqMgr.getHeroEquipment('hero_zhaoyun').weapon?.equipmentId).toBe('weapon_rare_1')
    expect(eqMgr.getHeroEquipment('hero_guanyu').weapon?.equipmentId).toBe('weapon_common_1')
    expect(eqMgr.getOwnedGems().length).toBe(0)
    expect(eqMgr.getTotalDivineMaterialsCount()).toBe(0)
    expect(eqMgr.getSpiritDust()).toBe(0)
    expect(eqMgr.getRefinedIron()).toBe(15)
    expect(saveMgr.getGold()).toBe(300)

    // 战役顺序锁定：仅卷一解封，卷二~五及无尽全部锁定
    expect(saveMgr.isLevelUnlocked('chapter1_level1')).toBe(true)
    expect(saveMgr.isLevelUnlocked('chapter1_level2')).toBe(false)
    expect(saveMgr.isLevelUnlocked('chapter1_level3')).toBe(false)
    expect(saveMgr.isLevelUnlocked('chapter1_level4')).toBe(false)
    expect(saveMgr.isLevelUnlocked('chapter1_level5')).toBe(false)
    expect(saveMgr.isEndlessUnlocked()).toBe(false)

    // 战役前三卷平滑血量系数
    expect(ProgressionManager.getCampaignDifficultyHealthScale('chapter1_level1', false)).toBeLessThan(0.8)
    expect(ProgressionManager.getCampaignDifficultyHealthScale('chapter1_level2', false)).toBeLessThan(0.9)
    expect(ProgressionManager.getCampaignDifficultyHealthScale('chapter1_level5', false)).toBe(1.0)
    expect(ProgressionManager.getCampaignDifficultyHealthScale('chapter1_level1', true)).toBe(1.0)
  })

  it('2. 破关顺序解锁链路：卷一→黄忠、卷二→马超、卷三→张飞(五虎全齐)、卷五→百战无尽 + 首次引导精准入队', () => {
    const day1 = new Date('2026-12-01T10:00:00Z')

    // 通关卷一 → 解锁黄忠 + 卷二 + 首通双倍宿命主材(×2) + 触发黄忠/铸剑/传记首次引导
    const res1 = makeCampaignVictory('chapter1_level1', ['hero_zhaoyun', 'hero_guanyu'])
    const rew1 = ProgressionManager.calculateSettlementRewards(res1, saveMgr, { now: day1, rng: () => 0.2 })
    expect(rew1.isFirstClear).toBe(true)
    expect(rew1.firstWinDoubled).toBe(true)
    expect(rew1.divineMaterial?.amount).toBe(2)

    const rep1 = ProgressionManager.applySettlementResult(res1, rew1, saveMgr, day1)
    expect(rep1.newlyUnlockedHeroId).toBe('hero_huangzhong')
    expect(rep1.newlyUnlockedLevelId).toBe('chapter1_level2')
    expect(rep1.newlyUnlockedEndless).toBe(false)
    expect(saveMgr.isHeroUnlocked('hero_huangzhong')).toBe(true)
    expect(saveMgr.isLevelUnlocked('chapter1_level2')).toBe(true)
    expect(saveMgr.isLevelUnlocked('chapter1_level3')).toBe(false)
    expect(rep1.pendingGuideIds).toContain('guide_hero_unlock_huangzhong')
    expect(rep1.pendingGuideIds).toContain('guide_forge_artifact')

    // 标记已阅后再次结算绝不重复弹出同一引导
    saveMgr.markGuideSeen('guide_hero_unlock_huangzhong')
    saveMgr.markGuideSeen('guide_forge_artifact')
    expect(saveMgr.hasSeenGuide('guide_hero_unlock_huangzhong')).toBe(true)

    // 通关卷二 → 解锁马超 + 卷三
    const res2 = makeCampaignVictory('chapter1_level2', ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong'])
    const rew2 = ProgressionManager.calculateSettlementRewards(res2, saveMgr, { now: day1, rng: () => 0.2 })
    const rep2 = ProgressionManager.applySettlementResult(res2, rew2, saveMgr, day1)
    expect(rep2.newlyUnlockedHeroId).toBe('hero_machao')
    expect(saveMgr.isHeroUnlocked('hero_machao')).toBe(true)
    expect(saveMgr.isLevelUnlocked('chapter1_level3')).toBe(true)
    expect(rep2.pendingGuideIds).toContain('guide_hero_unlock_machao')
    expect(rep2.pendingGuideIds).not.toContain('guide_forge_artifact') // 已阅览不复弹

    // 通关卷三 → 解锁张飞(五虎全齐!) + 卷四
    const res3 = makeCampaignVictory('chapter1_level3', ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao'])
    const rew3 = ProgressionManager.calculateSettlementRewards(res3, saveMgr, { now: day1, rng: () => 0.2 })
    const rep3 = ProgressionManager.applySettlementResult(res3, rew3, saveMgr, day1)
    expect(rep3.newlyUnlockedHeroId).toBe('hero_zhangfei')
    expect(saveMgr.isHeroUnlocked('hero_zhangfei')).toBe(true)
    expect(saveMgr.isLevelUnlocked('chapter1_level4')).toBe(true)
    expect(rep3.pendingGuideIds).toContain('guide_hero_unlock_zhangfei')

    // 通关卷四 → 解锁卷五
    const res4 = makeCampaignVictory('chapter1_level4', ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei'])
    const rew4 = ProgressionManager.calculateSettlementRewards(res4, saveMgr, { now: day1, rng: () => 0.2 })
    ProgressionManager.applySettlementResult(res4, rew4, saveMgr, day1)
    expect(saveMgr.isLevelUnlocked('chapter1_level5')).toBe(true)
    expect(saveMgr.isEndlessUnlocked()).toBe(false)

    // 通关卷五 → 正式解封【百战无尽 · 三重烽火】并推入首次引导
    const res5 = makeCampaignVictory('chapter1_level5', ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei'])
    const rew5 = ProgressionManager.calculateSettlementRewards(res5, saveMgr, { now: day1, rng: () => 0.2 })
    const rep5 = ProgressionManager.applySettlementResult(res5, rew5, saveMgr, day1)
    expect(rep5.newlyUnlockedEndless).toBe(true)
    expect(saveMgr.isEndlessUnlocked()).toBe(true)
    expect(rep5.pendingGuideIds).toContain('guide_endless_unlock')

    // 确认所有引用的引导 ID 在 PROGRESSION_GUIDES 中皆有完整宋明水墨文案定义
    for (const id of Object.keys(PROGRESSION_GUIDES)) {
      const g = PROGRESSION_GUIDES[id]
      expect(g.title.length).toBeGreaterThan(3)
      expect(g.bullets.length).toBeGreaterThanOrEqual(2)
    }
  })

  it('3. 通用兵械、神兵五维洗练词条与宝石统一计入有效属性，且严格遵守局外 <= +50% 铁律', () => {
    const zhaoyun = createDefaultHeroes().get('hero_zhaoyun')!
    // Day 1 赵云默认佩带 weapon_rare_1 (精铁长枪: +12攻, +8%攻速)
    const bonusesDay1 = eqMgr.getHeroEquipmentStatBonuses('hero_zhaoyun', 1)
    expect(bonusesDay1.attackFlat).toBe(12)
    expect(bonusesDay1.attackSpeedPercent).toBeCloseTo(0.08, 4)

    // 铸造并佩戴本命神兵【龙胆亮银枪】后，其 5 条 statAffixes 立即产生有效属性增益
    const longdan = eqMgr.addEquipment('artifact_longdan')!
    eqMgr.equipToHero(longdan.instanceId, 'hero_zhaoyun', '赵云')
    const bonusesWithArt = eqMgr.getHeroEquipmentStatBonuses('hero_zhaoyun', 1)
    expect(bonusesWithArt.attackPercent).toBeGreaterThanOrEqual(0.04)
    expect(bonusesWithArt.critRateBonus).toBeGreaterThanOrEqual(0.03)
    expect(bonusesWithArt.critDamageBonus).toBeGreaterThanOrEqual(0.08)

    // 即使叠满 Lv.10 (+36%) + 武器 + 神兵 + 双 Lv.5 宝石，总局外攻击增益依然被铁律硬锁 <= +50%
    const rawAttackRatio =
      0.36 + bonusesWithArt.attackPercent + bonusesWithArt.attackFlat / zhaoyun.baseStats.attack + 0.25
    expect(DamageCalculator.clampOutOfBattleBonus(rawAttackRatio)).toBeLessThanOrEqual(0.50)
  })

  it('4. 将星命盘严格门禁：1★ 禁镶同源槽、2★ 开同源禁相生、4★ 开双槽、5★+双Lv.5 开终极大招', () => {
    const qinglong = eqMgr.addEquipment('artifact_qinglong')!
    eqMgr.equipToHero(qinglong.instanceId, 'hero_guanyu', '关羽')
    const woodGem5 = eqMgr.addGem('wood', 5, 0.8)
    const waterGem5 = eqMgr.addGem('water', 5, 0.8)

    // 1★：同源槽与相生槽皆被星级门禁拦截
    expect(eqMgr.socketGemToArtifact(qinglong.instanceId, woodGem5.id, 'same', 1)).toBe(false)
    expect(eqMgr.socketGemToArtifact(qinglong.instanceId, waterGem5.id, 'generating', 1)).toBe(false)

    // 2★：打通同源槽，仍拦截相生槽
    expect(eqMgr.socketGemToArtifact(qinglong.instanceId, woodGem5.id, 'same', 2)).toBe(true)
    expect(eqMgr.socketGemToArtifact(qinglong.instanceId, waterGem5.id, 'generating', 2)).toBe(false)
    expect(eqMgr.getHeroResonance('hero_guanyu', '关羽', 2).sameGem?.id).toBe(woodGem5.id)
    expect(eqMgr.getHeroResonance('hero_guanyu', '关羽', 2).hasDualLv5Ultimate).toBe(false)

    // 3★：仍拦截相生槽
    expect(eqMgr.socketGemToArtifact(qinglong.instanceId, waterGem5.id, 'generating', 3)).toBe(false)

    // 4★：打通相生槽，双槽齐鸣，但未达 5★ 尚未解锁终极大招
    expect(eqMgr.socketGemToArtifact(qinglong.instanceId, waterGem5.id, 'generating', 4)).toBe(true)
    const res4 = eqMgr.getHeroResonance('hero_guanyu', '关羽', 4)
    expect(res4.sameGem?.id).toBe(woodGem5.id)
    expect(res4.generatingGem?.id).toBe(waterGem5.id)
    expect(res4.hasDualLv5Ultimate).toBe(false)

    // 5★ + 双 Lv.5：正式唤醒圣兽终极大招！
    const res5 = eqMgr.getHeroResonance('hero_guanyu', '关羽', 5)
    expect(res5.hasDualLv5Ultimate).toBe(true)
  })

  it('5. 蒲元铸剑坊严格校验并扣除 3 主材 + 60 玄铁 + 800 金币', () => {
    // 只有 1 主材时无法铸造
    eqMgr.addDivineMaterial('mat_wood_zhangjiao', 1)
    eqMgr.addRefinedIron(60)
    saveMgr.addGold(1000)
    expect(eqMgr.forgeExclusiveArtifact('mat_wood_zhangjiao').success).toBe(false)

    // 凑齐 3 主材但金币不足 800 时被拦截
    eqMgr.addDivineMaterial('mat_wood_zhangjiao', 2)
    saveMgr.spendGold(saveMgr.getGold()) // 清零金币
    saveMgr.addGold(500)
    const lowGoldRes = eqMgr.forgeExclusiveArtifact('mat_wood_zhangjiao')
    expect(lowGoldRes.success).toBe(false)
    expect(lowGoldRes.message).toContain('金币')

    // 补足至 900 金 → 成功铸成并精准扣除 800 金、60 铁、3 主材
    saveMgr.addGold(400)
    const ironBefore = eqMgr.getRefinedIron()
    const okRes = eqMgr.forgeExclusiveArtifact('mat_wood_zhangjiao')
    expect(okRes.success).toBe(true)
    expect(saveMgr.getGold()).toBe(100)
    expect(eqMgr.getRefinedIron()).toBe(ironBefore - 60)
    expect(eqMgr.getDivineMaterialCount('mat_wood_zhangjiao')).toBe(0)
    expect(eqMgr.hasOwnedEquipmentId('artifact_qinglong')).toBe(true)
  })

  it('6. 真实名将传记进度校验 + 兵法竹简通用经验池 + 每日首胜双倍 + 军需坊每周限购', () => {
    const guanyuTrials = ProgressionManager.getHeroBioTrials('hero_guanyu')
    // 开局零战绩：任何传记皆不可白嫖领取
    for (const t of guanyuTrials) {
      expect(ProgressionManager.getBioTrialStatus(t, saveMgr).canClaim).toBe(false)
    }

    // 经历 1 场关羽出战的真实战役（18 次木·毒 + 8 次滋养 + 8 次燎原 + 斩 Boss）后，三幕传记真实达标！
    const day1 = new Date('2026-12-01T10:00:00Z')
    const battle1 = makeCampaignVictory('chapter1_level1', ['hero_zhaoyun', 'hero_guanyu'])
    const rew1 = ProgressionManager.calculateSettlementRewards(battle1, saveMgr, { now: day1, rng: () => 0.1 })
    const rep1 = ProgressionManager.applySettlementResult(battle1, rew1, saveMgr, day1)
    expect(rep1.newlyCompletedBioTrialIds).toContain('guanyu_1')
    expect(rep1.newlyCompletedBioTrialIds).toContain('guanyu_2')
    expect(ProgressionManager.getBioTrialStatus(guanyuTrials[0], saveMgr).canClaim).toBe(true)

    // 兵法竹简已存入 40% 结算经验，可直接传授给新解锁的黄忠追赶等级
    const poolBefore = saveMgr.getSharedExpPool()
    expect(poolBefore).toBeGreaterThan(0)
    const investRes = saveMgr.investSharedExpToHero('hero_huangzhong', poolBefore)
    expect(investRes.success).toBe(true)
    expect(saveMgr.loadHeroes().get('hero_huangzhong')!.experience).toBe(poolBefore)
    expect(saveMgr.getSharedExpPool()).toBe(0)

    // 每日首胜双倍每日仅 2 次，第 3 次不再翻倍，次日自动恢复为 2 次
    expect(saveMgr.getDailyFirstWinRemaining(day1)).toBe(1) // 第 1 次已在 battle1 消耗
    saveMgr.consumeDailyFirstWin(day1)
    expect(saveMgr.getDailyFirstWinRemaining(day1)).toBe(0)
    const rewNoDouble = ProgressionManager.calculateSettlementRewards(battle1, saveMgr, { now: day1, rng: () => 0.1 })
    expect(rewNoDouble.firstWinDoubled).toBe(false)
    const day2 = new Date('2026-12-02T10:00:00Z')
    expect(saveMgr.getDailyFirstWinRemaining(day2)).toBe(2)

    // 军需坊每周限购：金币不足拦截，金币充足可购且受周上限约束
    const woodGemItem = QUARTERMASTER_CATALOG.find(i => i.id === 'qm_gem_wood')!
    saveMgr.addGold(5000)
    for (let i = 0; i < woodGemItem.weeklyLimit; i++) {
      expect(ProgressionManager.purchaseQuartermasterItem(woodGemItem.id, saveMgr, day1).success).toBe(true)
    }
    expect(ProgressionManager.purchaseQuartermasterItem(woodGemItem.id, saveMgr, day1).success).toBe(false)
  })

  it('7. 30天（75局）完整成长闭环数值推演：五虎全5★、全神兵、足额10颗Lv.5神品灵石', () => {
    const levels = ['chapter1_level1', 'chapter1_level2', 'chapter1_level3', 'chapter1_level4', 'chapter1_level5']
    let totalL1GemEquiv = 0
    let totalSoulStones = 0
    let totalGoldEarned = 0
    let totalIronEarned = 0

    // 模拟 30 天 × 平均每日 2.5 局 = 75 局
    for (let day = 1; day <= 30; day++) {
      const dateObj = new Date(Date.UTC(2026, 11, day, 12, 0, 0))
      const runsToday = day % 2 === 0 ? 3 : 2
      for (let r = 0; r < runsToday; r++) {
        let res: BattleResult
        if (day <= 7) {
          // 第 1 周：顺序推进并复刷五卷战役（凑主材、解五虎、开无尽）
          const lvl = levels[Math.min(4, Math.floor((day - 1) * 0.85))]
          res = makeCampaignVictory(lvl, ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei'])
        } else if (day <= 14) {
          // 第 2 周：无尽一阶 W22
          const lvl = levels[(day + r) % 5]
          res = makeCampaignVictory(lvl, ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei'], {
            wavesCompleted: 22,
            stats: { totalKills: 300, eliteKills: 24, bossKills: 4, highestWave: 22, isEndless: true }
          })
        } else if (day <= 22) {
          // 第 3 周：无尽二阶 W32
          const lvl = levels[(day + r) % 5]
          res = makeCampaignVictory(lvl, ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei'], {
            wavesCompleted: 32,
            stats: { totalKills: 480, eliteKills: 38, bossKills: 6, highestWave: 32, isEndless: true }
          })
        } else {
          // 第 4 周：无尽三阶 W40
          const lvl = levels[(day + r) % 5]
          res = makeCampaignVictory(lvl, ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei'], {
            wavesCompleted: 40,
            stats: { totalKills: 650, eliteKills: 50, bossKills: 8, highestWave: 40, isEndless: true }
          })
        }

        const bundle = ProgressionManager.calculateSettlementRewards(res, saveMgr, {
          now: dateObj,
          rng: () => 0.25
        })
        ProgressionManager.applySettlementResult(res, bundle, saveMgr, dateObj)

        totalGoldEarned += bundle.gold
        totalIronEarned += bundle.refinedIron
        for (const s of bundle.soulStones) totalSoulStones += s.amount
        for (const g of bundle.gems) {
          totalL1GemEquiv += Math.pow(3, g.level - 1)
        }
      }
    }

    // 校验 30 天末达成完全体所需全部核心阈值：
    // 1. 五虎全员解锁 + 无尽已解封
    for (const id of ['hero_zhaoyun', 'hero_guanyu', 'hero_huangzhong', 'hero_machao', 'hero_zhangfei']) {
      expect(saveMgr.isHeroUnlocked(id)).toBe(true)
      expect(getHeroConfig(id)).toBeDefined()
    }
    expect(saveMgr.isEndlessUnlocked()).toBe(true)

    // 2. 10 颗满级 Lv.5 灵石需 810 颗 Lv.1 等效（30天产出应充裕超出，剩余供分解炼砂开槽淬炼）
    expect(totalL1GemEquiv).toBeGreaterThanOrEqual(810)

    // 3. 五虎满 5★ 共需 100 将魂（含 20 传记将魂，战斗产出应 >= 80 将魂）
    expect(totalSoulStones).toBeGreaterThanOrEqual(80)

    // 4. 5 把神兵共需 300 玄铁 + 4000 金币（产出应大幅充裕以支持洗练与军需坊采购）
    expect(totalIronEarned).toBeGreaterThanOrEqual(1500)
    expect(totalGoldEarned).toBeGreaterThanOrEqual(40000)
  })
})
