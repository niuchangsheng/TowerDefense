import { BattleResult, Rarity, WuXing, WuXingNames } from '@/types'
import { SaveManager } from '@/core/save/SaveManager'
import { EquipmentManager } from '@/core/equipment/EquipmentManager'
import { EndlessModeManager } from '@/core/level/EndlessModeManager'
import {
  HERO_UNLOCK_CONDITIONS,
  STARTER_UNLOCKED_HERO_IDS,
  calculateLevelFromExp,
  getHeroConfig
} from '@/data/heroes'
import { getBattlefieldMapMeta, BattlefieldLoreMeta } from '@/data/levels'
import { getWeaponsByRarity } from '@/data/equipment'

export interface BioTrialDefinition {
  id: string
  heroId: string
  title: string
  desc: string
  reward: number
  targetValue: number
  mode: 'add' | 'max'
  unitLabel: string
}

export interface SettlementRewardBundle {
  gold: number
  experience: number
  sharedExperience: number
  refinedIron: number
  equipment: { id: string; name: string; rarity: Rarity }[]
  gems: { wuXing: WuXing; level: number }[]
  soulStones: { heroId: string; heroName: string; amount: number }[]
  divineMaterial?: {
    id: string
    name: string
    amount: number
    weaponId?: string
    weaponName: string
    heroName: string
    wuXing?: WuXing
  }
  firstWinDoubled: boolean
  isFirstClear: boolean
  tierLabel: string
}

export interface SettlementApplicationReport {
  newlyUnlockedHeroId?: string
  newlyUnlockedHeroName?: string
  newlyUnlockedLevelId?: string
  newlyUnlockedEndless: boolean
  newlyCompletedBioTrialIds: string[]
  firstWinDoubled: boolean
  canForgeAnyArtifactNow: boolean
  canSynthesizeAnyGemNow: boolean
  pendingGuideIds: string[]
}

export interface QuartermasterCatalogItem {
  id: string
  name: string
  category: 'gem' | 'material' | 'soul'
  desc: string
  goldCost: number
  weeklyLimit: number
  wuXing?: WuXing
  gemLevel?: number
  ironAmount?: number
  dustAmount?: number
  soulAmount?: number
}

/**
 * 15 幕五虎名将传记试炼（真实战绩追踪，禁止未达标零门槛白嫖）
 */
export const BIO_TRIAL_DEFINITIONS: Record<string, BioTrialDefinition[]> = {
  hero_guanyu: [
    {
      id: 'guanyu_1',
      heroId: 'hero_guanyu',
      title: '传记一 · 温酒斩华雄',
      desc: '派遣关羽出战并累计触发 10 次【木·毒】侵蚀',
      reward: 1,
      targetValue: 10,
      mode: 'add',
      unitLabel: '次木·毒'
    },
    {
      id: 'guanyu_2',
      heroId: 'hero_guanyu',
      title: '传记二 · 水淹七军',
      desc: '单局内以关羽触发 5 次水生木【滋养·蔓延】藤蔓定身',
      reward: 1,
      targetValue: 5,
      mode: 'max',
      unitLabel: '次滋养'
    },
    {
      id: 'guanyu_3',
      heroId: 'hero_guanyu',
      title: '传记三 · 威震华夏',
      desc: '单局内关羽参战触发 8 次木生火【燎原·焚尽】并击败镇守统帅',
      reward: 2,
      targetValue: 8,
      mode: 'max',
      unitLabel: '次燎原'
    }
  ],
  hero_huangzhong: [
    {
      id: 'hz_1',
      heroId: 'hero_huangzhong',
      title: '传记一 · 百步穿杨',
      desc: '派遣黄忠出战并在远距射程命中敌军 15 次',
      reward: 1,
      targetValue: 15,
      mode: 'add',
      unitLabel: '次远射'
    },
    {
      id: 'hz_2',
      heroId: 'hero_huangzhong',
      title: '传记二 · 烈弓焚营',
      desc: '单局内黄忠参战引爆 6 次木生火【燎原·焚尽】火海',
      reward: 1,
      targetValue: 6,
      mode: 'max',
      unitLabel: '次燎原'
    },
    {
      id: 'hz_3',
      heroId: 'hero_huangzhong',
      title: '传记三 · 定军斩渊',
      desc: '单局内黄忠参战触发 6 次火生土【熔岩·焦土】并破除统帅铁壁',
      reward: 2,
      targetValue: 6,
      mode: 'max',
      unitLabel: '次熔岩'
    }
  ],
  hero_zhangfei: [
    {
      id: 'zf_1',
      heroId: 'hero_zhangfei',
      title: '传记一 · 当阳怒吼',
      desc: '派遣张飞出战并累计使 15 名敌军陷入【土·重】削韧',
      reward: 1,
      targetValue: 15,
      mode: 'add',
      unitLabel: '次土·重'
    },
    {
      id: 'zf_2',
      heroId: 'hero_zhangfei',
      title: '传记二 · 焦土震岳',
      desc: '单局内张飞参战触发 5 次火生土【熔岩·焦土】',
      reward: 1,
      targetValue: 5,
      mode: 'max',
      unitLabel: '次熔岩'
    },
    {
      id: 'zf_3',
      heroId: 'hero_zhangfei',
      title: '传记三 · 据水断桥',
      desc: '单局内张飞参战触发 6 次土生金【淬刃·锋芒】并取得胜利',
      reward: 2,
      targetValue: 6,
      mode: 'max',
      unitLabel: '次淬刃'
    }
  ],
  hero_machao: [
    {
      id: 'mc_1',
      heroId: 'hero_machao',
      title: '传记一 · 西凉锦马超',
      desc: '派遣马超出战并累计触发 15 次【金·裂】破甲流血',
      reward: 1,
      targetValue: 15,
      mode: 'add',
      unitLabel: '次金·裂'
    },
    {
      id: 'mc_2',
      heroId: 'hero_machao',
      title: '传记二 · 潼关割袍',
      desc: '单局内马超参战触发 6 次土生金【淬刃·锋芒】剑气迸射',
      reward: 1,
      targetValue: 6,
      mode: 'max',
      unitLabel: '次淬刃'
    },
    {
      id: 'mc_3',
      heroId: 'hero_machao',
      title: '传记三 · 渭水筑冰城',
      desc: '单局内马超参战触发 6 次金生水【寒芒·碎冰】冻结敌军',
      reward: 2,
      targetValue: 6,
      mode: 'max',
      unitLabel: '次碎冰'
    }
  ],
  hero_zhaoyun: [
    {
      id: 'zy_1',
      heroId: 'hero_zhaoyun',
      title: '传记一 · 白马银枪',
      desc: '派遣赵云出战并累计触发 15 次【水·湿】迟滞减速',
      reward: 1,
      targetValue: 15,
      mode: 'add',
      unitLabel: '次水·湿'
    },
    {
      id: 'zy_2',
      heroId: 'hero_zhaoyun',
      title: '传记二 · 汉水拒曹',
      desc: '单局内赵云参战触发 6 次金生水【寒芒·碎冰】绝对冰封',
      reward: 1,
      targetValue: 6,
      mode: 'max',
      unitLabel: '次碎冰'
    },
    {
      id: 'zy_3',
      heroId: 'hero_zhaoyun',
      title: '传记三 · 长坂七进七出',
      desc: '单局内赵云参战触发 6 次水生木【滋养·蔓延】且满血通关战役',
      reward: 2,
      targetValue: 6,
      mode: 'max',
      unitLabel: '次滋养'
    }
  ]
}

/**
 * 军需坊 · 每周金币限购目录（让金币成为定向补齐灵石、玄铁、灵砂、将魂的策略回收阀）
 */
export const QUARTERMASTER_CATALOG: readonly QuartermasterCatalogItem[] = [
  {
    id: 'qm_gem_wood',
    name: 'Lv.2 木系灵石 · 青木精魄',
    category: 'gem',
    desc: '定向补齐木系 2 级灵石（关羽同源 / 黄忠相生），含保底中上品分位',
    goldCost: 600,
    weeklyLimit: 3,
    wuXing: 'wood',
    gemLevel: 2
  },
  {
    id: 'qm_gem_water',
    name: 'Lv.2 水系灵石 · 寒泉碧玉',
    category: 'gem',
    desc: '定向补齐水系 2 级灵石（赵云同源 / 关羽相生），含保底中上品分位',
    goldCost: 600,
    weeklyLimit: 3,
    wuXing: 'water',
    gemLevel: 2
  },
  {
    id: 'qm_gem_fire',
    name: 'Lv.2 火系灵石 · 赤炎丹晶',
    category: 'gem',
    desc: '定向补齐火系 2 级灵石（黄忠同源 / 张飞相生），含保底中上品分位',
    goldCost: 600,
    weeklyLimit: 3,
    wuXing: 'fire',
    gemLevel: 2
  },
  {
    id: 'qm_gem_earth',
    name: 'Lv.2 土系灵石 · 厚土琥珀',
    category: 'gem',
    desc: '定向补齐土系 2 级灵石（张飞同源 / 马超相生），含保底中上品分位',
    goldCost: 600,
    weeklyLimit: 3,
    wuXing: 'earth',
    gemLevel: 2
  },
  {
    id: 'qm_gem_metal',
    name: 'Lv.2 金系灵石 · 庚金锐石',
    category: 'gem',
    desc: '定向补齐金系 2 级灵石（马超同源 / 赵云相生），含保底中上品分位',
    goldCost: 600,
    weeklyLimit: 3,
    wuXing: 'metal',
    gemLevel: 2
  },
  {
    id: 'qm_refined_iron',
    name: '百炼玄铁匣（×30）',
    category: 'material',
    desc: '蒲元铸剑坊锻造本命神兵与洗练五维词条必备良材',
    goldCost: 450,
    weeklyLimit: 4,
    ironAmount: 30
  },
  {
    id: 'qm_spirit_dust',
    name: '五行灵砂匣（×40）',
    category: 'material',
    desc: '三才炼石炉保底淬炼词条与 5 级神品灵石开槽专材',
    goldCost: 500,
    weeklyLimit: 4,
    dustAmount: 40
  },
  {
    id: 'qm_soul_tiger',
    name: '虎将将魂契（×1）',
    category: 'soul',
    desc: '随机赠予一位已拜入帐下的五虎上将专属将魂（加速点亮将星命盘）',
    goldCost: 900,
    weeklyLimit: 3,
    soulAmount: 1
  }
]

const ALL_WUXING: WuXing[] = ['metal', 'wood', 'water', 'fire', 'earth']

/**
 * 30 天渐进成长总控管理器
 * - 统一四阶战局结算经济（战役 15 波 / 无尽三重烽火 W16-25 / W26-35 / W36+）
 * - 每日观星首胜双倍（2 次/日）
 * - 真实战绩驱动的名将传记试炼进度判定
 * - 军需坊每周金币限购兑换
 * - 关卡/武将/无尽/神兵首次解锁引导队列生成
 */
export class ProgressionManager {
  public static getHeroBioTrials(heroId: string): BioTrialDefinition[] {
    return BIO_TRIAL_DEFINITIONS[heroId] || []
  }

  public static getBioTrialById(trialId: string): BioTrialDefinition | undefined {
    for (const list of Object.values(BIO_TRIAL_DEFINITIONS)) {
      const found = list.find(t => t.id === trialId)
      if (found) return found
    }
    return undefined
  }

  public static getBioTrialStatus(
    trial: BioTrialDefinition,
    saveManager: SaveManager = SaveManager.getInstance()
  ): {
    progress: number
    target: number
    isCompleted: boolean
    isClaimed: boolean
    canClaim: boolean
  } {
    const save = saveManager.getCurrentSave()
    const isClaimed = Boolean(save?.claimedBioTrials?.includes(trial.id))
    const rawProgress = saveManager.getBioTrialProgress(trial.id)
    const progress = Math.min(trial.targetValue, rawProgress)
    const isCompleted = rawProgress >= trial.targetValue
    return {
      progress,
      target: trial.targetValue,
      isCompleted,
      isClaimed,
      canClaim: isCompleted && !isClaimed
    }
  }

  public static getHeroClaimableBioTrialCount(
    heroId: string,
    saveManager: SaveManager = SaveManager.getInstance()
  ): number {
    const trials = this.getHeroBioTrials(heroId)
    return trials.filter(t => this.getBioTrialStatus(t, saveManager).canClaim).length
  }

  public static getHeroClaimableBioSouls(
    heroId: string,
    saveManager: SaveManager = SaveManager.getInstance()
  ): number {
    const trials = this.getHeroBioTrials(heroId)
    return trials
      .filter(t => this.getBioTrialStatus(t, saveManager).canClaim)
      .reduce((sum, t) => sum + t.reward, 0)
  }

  /**
   * 战役早期三卷敌军血量平滑系数（专为 2虎→3虎→4虎→5虎 阶梯成长调优）
   */
  public static getCampaignDifficultyHealthScale(levelId: string, isEndless: boolean): number {
    if (isEndless) return 1.0
    switch (levelId) {
      case 'chapter1_level1':
        return 0.72 // 开局 2 虎（赵云+关羽）+ 亲卫营即可畅快开荒
      case 'chapter1_level2':
        return 0.85 // 3 虎（赵云+关羽+黄忠）成型
      case 'chapter1_level3':
        return 0.93 // 4 虎（+马超）破防
      default:
        return 1.0 // 卷四/卷五 五虎全员齐聚正面对决
    }
  }

  /**
   * 获取指定关卡破关时对应的解锁武将配置
   */
  public static getHeroUnlockedByLevel(levelId: string) {
    return Object.values(HERO_UNLOCK_CONDITIONS).find(c => c.levelId === levelId)
  }

  /**
   * 获取指定关卡的下一卷关卡 ID
   */
  public static getNextCampaignLevelId(levelId: string): string | null {
    const idx = SaveManager.CAMPAIGN_LEVEL_ORDER.indexOf(levelId)
    if (idx < 0 || idx >= SaveManager.CAMPAIGN_LEVEL_ORDER.length - 1) return null
    return SaveManager.CAMPAIGN_LEVEL_ORDER[idx + 1]
  }

  private static rollElementalGem(
    mapMeta: BattlefieldLoreMeta | undefined,
    level: number,
    rng: () => number = Math.random
  ): { wuXing: WuXing; level: number } {
    const useTarget = Boolean(mapMeta && rng() < 0.7)
    const wuXing = useTarget
      ? mapMeta!.guardianBossElement
      : ALL_WUXING[Math.floor(rng() * ALL_WUXING.length)]
    return { wuXing, level }
  }

  private static rollGenericWeapon(
    rarity: Rarity,
    rng: () => number = Math.random
  ): { id: string; name: string; rarity: Rarity } | null {
    const pool = getWeaponsByRarity(rarity)
    if (pool.length === 0) return null
    const picked = pool[Math.floor(rng() * pool.length)]
    return { id: picked.id, name: picked.name, rarity: picked.rarity }
  }

  /**
   * 计算 30 天阶梯成长战局结算奖励（单一权威来源，彻底消除 BattleSystem + SettlementScene 双倍经验 BUG）
   */
  public static calculateSettlementRewards(
    battleResult: BattleResult,
    saveManager: SaveManager = SaveManager.getInstance(),
    options?: { rng?: () => number; now?: Date; previewOnly?: boolean }
  ): SettlementRewardBundle {
    const rng = options?.rng || Math.random
    const now = options?.now || new Date()
    const isEndless = Boolean(
      battleResult.stats?.isEndless || battleResult.levelId.includes('endless')
    )
    const isVictory = Boolean(battleResult.isVictory)
    const waves = battleResult.wavesCompleted || 0
    const mapMeta = getBattlefieldMapMeta(battleResult.levelId)
    const mapIdx = Math.max(0, SaveManager.CAMPAIGN_LEVEL_ORDER.indexOf(battleResult.levelId))
    const isFirstClear = !isEndless && isVictory && !saveManager.isLevelCompleted(battleResult.levelId)

    const qualifiesForFirstWin = isVictory || (isEndless && waves >= 16)
    const hasFirstWinCharge = qualifiesForFirstWin && saveManager.getDailyFirstWinRemaining(now) > 0

    let gold = 0
    let experience = 0
    let refinedIron = 0
    let tierLabel = '历战抚恤'
    const equipment: { id: string; name: string; rarity: Rarity }[] = []
    const gems: { wuXing: WuXing; level: number }[] = []
    const soulStones: { heroId: string; heroName: string; amount: number }[] = []
    let divineMaterial: SettlementRewardBundle['divineMaterial'] = undefined

    const targetHeroId = mapMeta?.targetHeroId || 'hero_guanyu'
    const targetHeroName = mapMeta?.targetHeroName || getHeroConfig(targetHeroId)?.name || '关羽'

    if (isEndless && waves >= 16) {
      // ===== 无尽三重烽火四阶梯掉落 =====
      if (waves >= 36) {
        // Tier 3（Wave 36+ · 第四周巅峰成型）
        tierLabel = '无尽三阶 · 极境烽火 (W36+)'
        gold = 1450 + (waves - 35) * 60
        experience = 600 + (waves - 35) * 25
        refinedIron = 65 + (waves - 35) * 2
        if (waves >= 40) {
          gems.push(this.rollElementalGem(mapMeta, 4, rng))
        } else {
          gems.push(this.rollElementalGem(mapMeta, 3, rng))
          gems.push(this.rollElementalGem(mapMeta, 3, rng))
          gems.push(this.rollElementalGem(mapMeta, 2, rng))
          gems.push(this.rollElementalGem(mapMeta, 2, rng))
        }
        soulStones.push({ heroId: targetHeroId, heroName: targetHeroName, amount: 4 })
        const eq1 = this.rollGenericWeapon('epic', rng)
        const eq2 = this.rollGenericWeapon(waves >= 42 ? 'legendary' : 'epic', rng)
        if (eq1) equipment.push(eq1)
        if (eq2) equipment.push(eq2)
        if (mapMeta) {
          divineMaterial = {
            id: mapMeta.divineMaterialId,
            name: mapMeta.divineMaterialName,
            amount: 2,
            weaponId: mapMeta.targetArtifactId,
            weaponName: mapMeta.exclusiveWeaponName,
            heroName: mapMeta.targetHeroName,
            wuXing: mapMeta.guardianBossElement
          }
        }
      } else if (waves >= 26) {
        // Tier 2（Wave 26-35 · 第三周冲刺 4★/5★ 与 Lv.5 灵石）
        tierLabel = '无尽二阶 · 破阵烽火 (W26-35)'
        gold = 920 + (waves - 25) * 55
        experience = 420 + (waves - 25) * 22
        refinedIron = 45 + (waves - 25) * 2
        gems.push(this.rollElementalGem(mapMeta, 3, rng))
        gems.push(this.rollElementalGem(mapMeta, 3, rng))
        soulStones.push({ heroId: targetHeroId, heroName: targetHeroName, amount: 3 })
        const eq1 = this.rollGenericWeapon('rare', rng)
        const eq2 = this.rollGenericWeapon('epic', rng)
        if (eq1) equipment.push(eq1)
        if (eq2) equipment.push(eq2)
        if (mapMeta) {
          divineMaterial = {
            id: mapMeta.divineMaterialId,
            name: mapMeta.divineMaterialName,
            amount: 1,
            weaponId: mapMeta.targetArtifactId,
            weaponName: mapMeta.exclusiveWeaponName,
            heroName: mapMeta.targetHeroName,
            wuXing: mapMeta.guardianBossElement
          }
        }
      } else {
        // Tier 1（Wave 16-25 · 第二周神兵成型与三合一）
        tierLabel = '无尽一阶 · 北伐初燃 (W16-25)'
        gold = 520 + (waves - 15) * 45
        experience = 280 + (waves - 15) * 18
        refinedIron = 28 + (waves - 15) * 2
        gems.push(this.rollElementalGem(mapMeta, 3, rng))
        gems.push(this.rollElementalGem(mapMeta, 2, rng))
        soulStones.push({ heroId: targetHeroId, heroName: targetHeroName, amount: 2 })
        const eq1 = this.rollGenericWeapon('rare', rng)
        if (eq1) equipment.push(eq1)
        if (mapMeta) {
          divineMaterial = {
            id: mapMeta.divineMaterialId,
            name: mapMeta.divineMaterialName,
            amount: 1,
            weaponId: mapMeta.targetArtifactId,
            weaponName: mapMeta.exclusiveWeaponName,
            heroName: mapMeta.targetHeroName,
            wuXing: mapMeta.guardianBossElement
          }
        }
      }
    } else if (isVictory) {
      // ===== Tier 0：战役 15 波凯旋（第 1~2 周核心推进） =====
      tierLabel = isFirstClear ? '战役首通 · 破卷建功' : '战役凯旋 · 军功封赏'
      const baseGold = 350 + mapIdx * 60
      const healthBonus = Math.floor(baseGold * (Math.max(0, battleResult.remainingHealth) / 20) * 0.35)
      gold = baseGold + healthBonus
      experience = 180 + mapIdx * 30
      refinedIron = 18 + mapIdx * 3

      // 1× Lv.2 + 2× Lv.1（= 5 颗 Lv.1 等效）
      gems.push(this.rollElementalGem(mapMeta, 2, rng))
      gems.push(this.rollElementalGem(mapMeta, 1, rng))
      gems.push(this.rollElementalGem(mapMeta, 1, rng))

      // 1 件可装备/可熔炼的制式过渡兵械
      const dropWeapon = this.rollGenericWeapon(mapIdx >= 2 ? 'rare' : 'common', rng)
      if (dropWeapon) equipment.push(dropWeapon)

      // 宿命主材：首通 ×2，复刷 ×1（首通 + 1 次复刷即凑满 3 枚铸造首把本命神兵）
      if (mapMeta) {
        divineMaterial = {
          id: mapMeta.divineMaterialId,
          name: mapMeta.divineMaterialName,
          amount: isFirstClear ? 2 : 1,
          weaponId: mapMeta.targetArtifactId,
          weaponName: mapMeta.exclusiveWeaponName,
          heroName: mapMeta.targetHeroName,
          wuXing: mapMeta.guardianBossElement
        }
      }

      // 专属将魂：战役保底 1 枚，首通或单局破除铁壁 >= 3 格额外 +1 枚
      const aegisBroken = battleResult.stats?.battleMetrics?.aegisBrokenTotal ?? 0
      const bonusSoul = isFirstClear || aegisBroken >= 3 ? 1 : 0
      soulStones.push({
        heroId: targetHeroId,
        heroName: targetHeroName,
        amount: 1 + bonusSoul
      })
    } else {
      // ===== 折戟战败抚恤（推进越多抚恤越厚，杜绝纯挫败） =====
      tierLabel = '折戟抚恤 · 厉兵秣马'
      gold = 60 + waves * 14
      experience = 45 + waves * 10
      refinedIron = Math.max(2, Math.floor(waves * 0.8))
      if (waves >= 5) {
        gems.push(this.rollElementalGem(mapMeta, 1, rng))
      }
    }

    // ===== 观星每日首胜双倍（2 次/日） =====
    let firstWinDoubled = false
    if (hasFirstWinCharge) {
      firstWinDoubled = true
      gold = Math.round(gold * 2)
      experience = Math.round(experience * 2)
      refinedIron = Math.round(refinedIron * 2)
      if (soulStones.length > 0) {
        soulStones[0].amount += 1
      }
      gems.push(this.rollElementalGem(mapMeta, isEndless ? 3 : 2, rng))
    }

    // 经验拆算：60% 直接发放给参战武将 + 40% 存入【兵法竹简通用经验池】供新解锁武将追赶等级
    const heroExp = Math.round(experience * 0.6)
    const sharedExperience = Math.max(0, experience - heroExp)

    return {
      gold,
      experience: heroExp,
      sharedExperience,
      refinedIron,
      equipment,
      gems,
      soulStones,
      divineMaterial,
      firstWinDoubled,
      isFirstClear,
      tierLabel
    }
  }

  /**
   * 从真实战斗统计提取名将传记试炼进度增量，写入存档并返回本次新达标的试炼 ID 列表
   */
  public static applyBattleResultBioProgress(
    battleResult: BattleResult,
    saveManager: SaveManager = SaveManager.getInstance()
  ): string[] {
    const deployed = new Set(battleResult.deployedHeroIds || [])
    const metrics = battleResult.stats?.battleMetrics
    const statusApps = metrics?.statusApplications || {}
    const reactions = metrics?.reactionTriggers || {}
    const longRangeHits = metrics?.longRangeHitsByHero || {}
    const bossKills = battleResult.stats?.bossKills || 0
    const aegisBroken = metrics?.aegisBrokenTotal || 0
    const isVictory = Boolean(battleResult.isVictory)
    const fullHealthWin = isVictory && (battleResult.remainingHealth ?? 0) >= 20

    // 记录更新前未达标的试炼
    const previouslyCompleted = new Set<string>()
    for (const list of Object.values(BIO_TRIAL_DEFINITIONS)) {
      for (const t of list) {
        if (saveManager.getBioTrialProgress(t.id) >= t.targetValue) {
          previouslyCompleted.add(t.id)
        }
      }
    }

    const updates: Record<string, { mode: 'add' | 'max'; value: number }> = {}

    if (deployed.has('hero_guanyu')) {
      updates.guanyu_1 = { mode: 'add', value: statusApps.parasite || 0 }
      updates.guanyu_2 = { mode: 'max', value: reactions.nourish || 0 }
      const wildfireCount = reactions.wildfire || 0
      updates.guanyu_3 = {
        mode: 'max',
        value: bossKills >= 1 ? wildfireCount : Math.min(7, wildfireCount)
      }
    }

    if (deployed.has('hero_huangzhong')) {
      updates.hz_1 = { mode: 'add', value: longRangeHits.hero_huangzhong || statusApps.burn || 0 }
      updates.hz_2 = { mode: 'max', value: reactions.wildfire || 0 }
      const magmaCount = reactions.magma || 0
      updates.hz_3 = {
        mode: 'max',
        value: aegisBroken >= 1 ? magmaCount : Math.min(5, magmaCount)
      }
    }

    if (deployed.has('hero_zhangfei')) {
      updates.zf_1 = { mode: 'add', value: statusApps.heavy || 0 }
      updates.zf_2 = { mode: 'max', value: reactions.magma || 0 }
      const spikesCount = reactions.spikes || 0
      updates.zf_3 = {
        mode: 'max',
        value: isVictory ? spikesCount : Math.min(5, spikesCount)
      }
    }

    if (deployed.has('hero_machao')) {
      updates.mc_1 = { mode: 'add', value: statusApps.bleed || 0 }
      updates.mc_2 = { mode: 'max', value: reactions.spikes || 0 }
      updates.mc_3 = { mode: 'max', value: reactions.shatter || 0 }
    }

    if (deployed.has('hero_zhaoyun')) {
      updates.zy_1 = { mode: 'add', value: statusApps.wet || 0 }
      updates.zy_2 = { mode: 'max', value: reactions.shatter || 0 }
      const nourishCount = reactions.nourish || 0
      updates.zy_3 = {
        mode: 'max',
        value: fullHealthWin ? nourishCount : Math.min(5, nourishCount)
      }
    }

    saveManager.recordBioTrialProgress(updates, false)

    const newlyCompleted: string[] = []
    for (const list of Object.values(BIO_TRIAL_DEFINITIONS)) {
      for (const t of list) {
        if (!previouslyCompleted.has(t.id) && saveManager.getBioTrialProgress(t.id) >= t.targetValue) {
          newlyCompleted.push(t.id)
        }
      }
    }
    return newlyCompleted
  }

  /**
   * 将计算好的战局结算奖励、解锁事件、传记进度统一落盘存档，并返回首次功能解锁引导队列
   */
  public static applySettlementResult(
    battleResult: BattleResult,
    rewards: SettlementRewardBundle,
    saveManager: SaveManager = SaveManager.getInstance(),
    now: Date = new Date()
  ): SettlementApplicationReport {
    const saveData = saveManager.ensureSaveInitialized()
    const eqMgr = EquipmentManager.getInstance()
    const isVictory = Boolean(battleResult.isVictory)
    const wavesCompleted = battleResult.wavesCompleted || 0
    const wasEndlessUnlockedBefore = saveManager.isEndlessUnlocked()
    const wasLevelCompletedBefore = saveManager.isLevelCompleted(battleResult.levelId)

    // 1. 消耗观星每日首胜双倍次数
    if (rewards.firstWinDoubled) {
      saveManager.consumeDailyFirstWin(now, false)
    }

    // 2. 发放金币与经验（60% 参战武将 + 40% 通用兵法竹简）
    saveData.inventory.gold = (saveData.inventory.gold || 0) + rewards.gold
    const deployedHeroIds = battleResult.deployedHeroIds || []
    for (const heroId of deployedHeroIds) {
      const heroData = saveData.heroes.find(h => h && h.id === heroId)
      if (heroData) {
        heroData.experience = (heroData.experience || 0) + rewards.experience
        const nextLv = calculateLevelFromExp(heroData.experience)
        if (nextLv > heroData.level) {
          heroData.level = nextLv
        }
      }
    }
    if (rewards.sharedExperience > 0) {
      saveData.sharedExpPool = (saveData.sharedExpPool || 0) + rewards.sharedExperience
    }

    // 3. 发放装备、玄铁、宿命主材、宝石与将魂
    if (rewards.refinedIron > 0) {
      eqMgr.addRefinedIron(rewards.refinedIron)
    }
    for (const equip of rewards.equipment) {
      eqMgr.addEquipment(equip.id)
    }
    if (rewards.divineMaterial) {
      eqMgr.addDivineMaterial(rewards.divineMaterial.id, rewards.divineMaterial.amount)
    }
    const minRollPct = EndlessModeManager.getGemMinRollPercentile(wavesCompleted)
    for (const gem of rewards.gems) {
      eqMgr.addGem(gem.wuXing, gem.level, minRollPct)
    }
    for (const stone of rewards.soulStones) {
      const existing = saveData.inventory.soulStones.find(s => s.heroId === stone.heroId)
      if (existing) {
        existing.amount += stone.amount
      } else {
        saveData.inventory.soulStones.push({ heroId: stone.heroId, amount: stone.amount })
      }
    }

    // 4. 更新关卡进度
    const stars = !isVictory ? 0 : battleResult.remainingHealth >= 15 ? 3 : battleResult.remainingHealth >= 8 ? 2 : 1
    const levelProgress = saveData.levelProgress.find(l => l.levelId === battleResult.levelId)
    if (levelProgress) {
      levelProgress.isCompleted = levelProgress.isCompleted || isVictory
      levelProgress.starsAchieved = Math.max(levelProgress.starsAchieved, stars)
      levelProgress.highestWave = Math.max(levelProgress.highestWave || 0, wavesCompleted)
    } else {
      saveData.levelProgress.push({
        levelId: battleResult.levelId,
        isCompleted: isVictory,
        starsAchieved: stars,
        highestWave: wavesCompleted
      })
    }

    // 5. 推进名将传记试炼真实进度
    const newlyCompletedBioTrialIds = this.applyBattleResultBioProgress(battleResult, saveManager)

    // 6. 检查新武将 / 下一卷 / 无尽模式解锁
    let newlyUnlockedHeroId: string | undefined
    let newlyUnlockedHeroName: string | undefined
    let newlyUnlockedLevelId: string | undefined
    const pendingGuideIds: string[] = []

    if (isVictory) {
      const heroUnlock = this.getHeroUnlockedByLevel(battleResult.levelId)
      if (heroUnlock && saveManager.unlockHero(heroUnlock.heroId, false)) {
        newlyUnlockedHeroId = heroUnlock.heroId
        newlyUnlockedHeroName = getHeroConfig(heroUnlock.heroId)?.name || heroUnlock.heroId
        pendingGuideIds.push(heroUnlock.guideId)
      }
      if (!wasLevelCompletedBefore) {
        const nextLvl = this.getNextCampaignLevelId(battleResult.levelId)
        if (nextLvl) {
          newlyUnlockedLevelId = nextLvl
        }
      }
    }

    const newlyUnlockedEndless = !wasEndlessUnlockedBefore && saveManager.isEndlessUnlocked()
    if (newlyUnlockedEndless) {
      pendingGuideIds.push('guide_endless_unlock')
    }

    // 7. 检查首次神兵锻造 / 首次三合一炼石 / 首次传记可领引导资格
    const canForgeAnyArtifactNow = EquipmentManager.DIVINE_FORGE_RECIPES.some(
      r =>
        !eqMgr.hasOwnedEquipmentId(r.artifactId) &&
        eqMgr.getDivineMaterialCount(r.materialId) >= r.materialCost
    )
    if (rewards.divineMaterial && !saveManager.hasSeenGuide('guide_forge_artifact')) {
      pendingGuideIds.push('guide_forge_artifact')
    }

    const canSynthesizeAnyGemNow = ALL_WUXING.some(wx =>
      [1, 2, 3, 4].some(lv => eqMgr.canSynthesize(wx, lv))
    )
    if (canSynthesizeAnyGemNow && !saveManager.hasSeenGuide('guide_gem_synthesis')) {
      pendingGuideIds.push('guide_gem_synthesis')
    }

    if (newlyCompletedBioTrialIds.length > 0 && !saveManager.hasSeenGuide('guide_bio_trial_ready')) {
      pendingGuideIds.push('guide_bio_trial_ready')
    }

    // 8. 统一落盘存档
    saveManager.saveCurrent()

    // 过滤已阅览引导并去重
    const unseenGuides = Array.from(new Set(pendingGuideIds)).filter(
      id => !saveManager.hasSeenGuide(id)
    )

    return {
      newlyUnlockedHeroId,
      newlyUnlockedHeroName,
      newlyUnlockedLevelId,
      newlyUnlockedEndless,
      newlyCompletedBioTrialIds,
      firstWinDoubled: rewards.firstWinDoubled,
      canForgeAnyArtifactNow,
      canSynthesizeAnyGemNow,
      pendingGuideIds: unseenGuides
    }
  }

  /**
   * 军需坊 · 消耗金币购买每周限购补给
   */
  public static purchaseQuartermasterItem(
    itemId: string,
    saveManager: SaveManager = SaveManager.getInstance(),
    now: Date = new Date()
  ): { success: boolean; message: string } {
    const item = QUARTERMASTER_CATALOG.find(i => i.id === itemId)
    if (!item) {
      return { success: false, message: '未知的军需物资条目' }
    }
    const bought = saveManager.getQuartermasterPurchased(item.id, now)
    if (bought >= item.weeklyLimit) {
      return {
        success: false,
        message: `本周【${item.name}】已达限购上限（${item.weeklyLimit}/${item.weeklyLimit}）`
      }
    }
    const gold = saveManager.getGold()
    if (gold < item.goldCost) {
      return {
        success: false,
        message: `军饷金币不足（需 ${item.goldCost} 金，当前 ${gold} 金）`
      }
    }

    if (!saveManager.spendGold(item.goldCost, false)) {
      return { success: false, message: '金币扣除失败' }
    }

    const eqMgr = EquipmentManager.getInstance()
    let detailMsg = ''

    if (item.category === 'gem' && item.wuXing && item.gemLevel) {
      eqMgr.addGem(item.wuXing, item.gemLevel, 0.45)
      detailMsg = `获赠 Lv.${item.gemLevel} ${WuXingNames[item.wuXing]}灵石（保底中上品）`
    } else if (item.ironAmount) {
      eqMgr.addRefinedIron(item.ironAmount)
      detailMsg = `获赠【百炼玄铁】×${item.ironAmount}`
    } else if (item.dustAmount) {
      eqMgr.addSpiritDust(item.dustAmount)
      detailMsg = `获赠【五行灵砂】×${item.dustAmount}`
    } else if (item.soulAmount) {
      const save = saveManager.ensureSaveInitialized()
      const unlockedIds = save.heroes.filter(h => h && h.isUnlocked).map(h => h.id)
      const pool = unlockedIds.length > 0 ? unlockedIds : [...STARTER_UNLOCKED_HERO_IDS]
      const chosenId = pool[Math.floor(Math.random() * pool.length)]
      const heroName = getHeroConfig(chosenId)?.name || chosenId
      const existing = save.inventory.soulStones.find(s => s.heroId === chosenId)
      if (existing) existing.amount += item.soulAmount
      else save.inventory.soulStones.push({ heroId: chosenId, amount: item.soulAmount })
      detailMsg = `获赠【${heroName}专属将魂】×${item.soulAmount}`
    }

    saveManager.recordQuartermasterPurchase(item.id, 1, now, false)
    saveManager.saveCurrent()
    return {
      success: true,
      message: `军需兑换成功！消耗 ${item.goldCost} 金，${detailMsg}`
    }
  }
}
