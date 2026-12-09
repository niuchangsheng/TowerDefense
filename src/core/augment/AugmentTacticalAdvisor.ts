import { Augment } from '@/types/augment'
import { WuXing, WuXingGenerate, WuXingNames } from '@/types/wuxing.types'
import { DynamicWeatherId, DYNAMIC_WEATHERS } from '@/core/battle/WeatherSystem'
import { getHeroConfig } from '@/data/heroes'
import { getEnemyConfig } from '@/data/enemies'

export type MatchLevel = 'strong' | 'partial' | 'upcoming' | 'universal' | 'none'

export type WeatherRelation = 'boost' | 'counter' | 'dual' | 'rotation' | 'all'

export type CounterEnemyTrait =
  | 'highHp'
  | 'highDefense'
  | 'highSpeed'
  | 'highTenacity'
  | 'bossAegis'
  | 'lowBaseHp'
  | 'earlyEcon'

export interface AugmentTacticalProfile {
  /** 契合阵容极简说明（局内三选一 & 图鉴共享） */
  rosterSummary: string
  /** 最佳天时极简说明 */
  weatherSummary: string
  /** 专克强敌极简说明 */
  counterSummary: string
  /** 图鉴窄卡片用短签（最佳天时） */
  compendiumWeatherTitle: string
  /** 图鉴窄卡片用短签（专克强敌） */
  compendiumBossTitle: string
  /** 强关联五行（含未设 wuXingRequirement 但机制紧密绑定的卡，如万剑归宗） */
  synergyElements?: WuXing[]
  /** 是否需要全部 synergyElements 同时成双触发相生连环 */
  requiresAllElements?: boolean
  /** 是否强依赖 160px 五行相生阵脉连线 */
  requiresLeyline?: boolean
  /** 是否按在场不同五行数量缩放（如《五气朝元》） */
  prefersMultiElement?: boolean
  /** 天时匹配关系 */
  weatherRelation: WeatherRelation
  /** 最佳契合或天克的天时 ID 列表 */
  weatherIds: DynamicWeatherId[]
  /** 专克统帅 Boss ID 列表 */
  counterBossIds: string[]
  /** 是否通杀五大统帅 Boss（如破铁壁/全军爆发） */
  countersAllBosses?: boolean
  /** 专克的敌军五维特征或战局时机 */
  counterTraits?: CounterEnemyTrait[]
}

export interface TacticalDimensionAdvice {
  key: 'roster' | 'weather' | 'counter'
  label: string
  summary: string
  matchLevel: MatchLevel
  badgeText?: string
  score: number
}

export interface AugmentTacticalEvaluation {
  augmentId: string
  roster: TacticalDimensionAdvice
  weather: TacticalDimensionAdvice
  counter: TacticalDimensionAdvice
  totalScore: number
  strongMatchCount: number
  isRecommended: boolean
  recommendBadgeText?: string
}

export interface AugmentTacticalContext {
  mode?: 'battle' | 'compendium'
  currentWave?: number
  isEndless?: boolean
  deployedHeroIds: string[]
  deployedWuXing: WuXing[]
  availableHeroIds?: string[]
  availableWuXing?: WuXing[]
  activeLeylinePairs?: Array<[WuXing, WuXing]>
  currentWeatherId?: DynamicWeatherId
  nextWeatherId?: DynamicWeatherId
  secondaryWeatherId?: DynamicWeatherId | null
  upcomingBossId?: string
  isBossActiveOnField?: boolean
  stageBossId?: string
  upcomingEnemyIds?: string[]
  playerHealth?: number
  maxPlayerHealth?: number
  activeAugmentIds?: string[]
}

export interface BattleIntelSummary {
  rosterText: string
  weatherText: string
  enemyText: string
  isSimulation: boolean
}

const REACTION_LABEL_MAP: Record<string, string> = {
  nourish: '水木·滋养',
  wildfire: '木火·燎原',
  magma: '火土·熔岩',
  spikes: '土金·锋芒',
  shatter: '金水·碎冰'
}

const BOSS_SHORT_NAME: Record<string, string> = {
  enemy_boss_zhangjiao: '张角',
  enemy_boss_caoren: '曹仁',
  enemy_boss_zhangliao: '张辽',
  enemy_boss_dongzhuo: '董卓',
  enemy_boss_lvbu: '吕布'
}

/**
 * 30 卷军师锦囊结构化战术画像（唯一权威映射，供局内三选一高亮评估与图鉴速查带复用）
 */
export const AUGMENT_TACTICAL_PROFILES: Record<string, AugmentTacticalProfile> = {
  aug_nourish_spread: {
    rosterSummary: '赵云(水)+关羽(木) · 水木相生',
    weatherSummary: '梅雨瘴林(木) · 定身+1s毒蔓倍增',
    counterSummary: '张辽(弱点·水木) · 截停西凉轻骑',
    compendiumWeatherTitle: '梅雨瘴林（木）',
    compendiumBossTitle: '威震逍遥·张辽',
    synergyElements: ['water', 'wood'],
    requiresAllElements: true,
    weatherRelation: 'boost',
    weatherIds: ['wood_rain'],
    counterBossIds: ['enemy_boss_zhangliao'],
    counterTraits: ['highSpeed']
  },
  aug_wind_fire: {
    rosterSummary: '关羽(木)+黄忠(火) · 木火相生',
    weatherSummary: '赤地焚风(火) · 燎原伤域+40%',
    counterSummary: '张角(弱点·木火) · 融化高血巨汉',
    compendiumWeatherTitle: '赤地焚风（火）',
    compendiumBossTitle: '天公将军·张角',
    synergyElements: ['wood', 'fire'],
    requiresAllElements: true,
    weatherRelation: 'boost',
    weatherIds: ['fire_drought'],
    counterBossIds: ['enemy_boss_zhangjiao'],
    counterTraits: ['highHp']
  },
  aug_molten_core: {
    rosterSummary: '黄忠(火)+张飞(土) · 火土相生',
    weatherSummary: '黄沙漫天(土) · 焦土延+2.5s',
    counterSummary: '董卓(弱点·火土) · 瓦解双抗暴',
    compendiumWeatherTitle: '黄沙漫天（土）',
    compendiumBossTitle: '暴虐太师·董卓',
    synergyElements: ['fire', 'earth'],
    requiresAllElements: true,
    weatherRelation: 'boost',
    weatherIds: ['earth_sand'],
    counterBossIds: ['enemy_boss_dongzhuo'],
    counterTraits: ['highTenacity']
  },
  aug_sharp_edge: {
    rosterSummary: '张飞(土)+马超(金) · 土金相生',
    weatherSummary: '朔风凛冽(金) · 飞刃+2破甲50%',
    counterSummary: '吕布(弱点·土金) · 破无双铁壁',
    compendiumWeatherTitle: '朔风凛冽（金）',
    compendiumBossTitle: '无双飞将·吕布',
    synergyElements: ['earth', 'metal'],
    requiresAllElements: true,
    weatherRelation: 'boost',
    weatherIds: ['metal_wind'],
    counterBossIds: ['enemy_boss_lvbu'],
    counterTraits: ['highDefense']
  },
  aug_ice_shatter: {
    rosterSummary: '马超(金)+赵云(水) · 金水相生',
    weatherSummary: '寒潮暴雪(水) · 冰封+1s碎冰+45%',
    counterSummary: '曹仁(弱点·金水) · 破60%重甲',
    compendiumWeatherTitle: '寒潮暴雪（水）',
    compendiumBossTitle: '八门金锁·曹仁',
    synergyElements: ['metal', 'water'],
    requiresAllElements: true,
    weatherRelation: 'boost',
    weatherIds: ['water_snow'],
    counterBossIds: ['enemy_boss_caoren'],
    counterTraits: ['highDefense']
  },
  aug_iron_chain: {
    rosterSummary: '赵云(水) · 水湿连索共伤',
    weatherSummary: '寒潮暴雪(水) · 水湿延+2s连索',
    counterSummary: '张角 / 张辽 · 疾行群潮共伤',
    compendiumWeatherTitle: '寒潮暴雪（水）',
    compendiumBossTitle: '张角 / 张辽群潮',
    synergyElements: ['water'],
    weatherRelation: 'boost',
    weatherIds: ['water_snow'],
    counterBossIds: ['enemy_boss_zhangjiao', 'enemy_boss_zhangliao'],
    counterTraits: ['highSpeed']
  },
  aug_bowang_fire: {
    rosterSummary: '黄忠(火) · 火灼叠层融甲',
    weatherSummary: '赤地焚风(火) · 灼烧加速爆燃+60%',
    counterSummary: '曹仁 · 高温融甲破重甲巨盾',
    compendiumWeatherTitle: '赤地焚风（火）',
    compendiumBossTitle: '曹仁 · 重甲军',
    synergyElements: ['fire'],
    weatherRelation: 'boost',
    weatherIds: ['fire_drought'],
    counterBossIds: ['enemy_boss_caoren'],
    counterTraits: ['highDefense']
  },
  aug_five_cycle: {
    rosterSummary: '多系五虎(3系+) · 全军通用',
    weatherSummary: '全天时通用 · 晴空朗日决战尤佳',
    counterSummary: '吕布 · 专克五维全能统帅',
    compendiumWeatherTitle: '全天时 · 晴空尤佳',
    compendiumBossTitle: '无双飞将·吕布',
    prefersMultiElement: true,
    weatherRelation: 'all',
    weatherIds: ['clear'],
    counterBossIds: ['enemy_boss_lvbu'],
    counterTraits: ['bossAegis']
  },
  aug_bagua_miracle: {
    rosterSummary: '马超(金)+张飞(土) · 相生破壁',
    weatherSummary: '全天时通用 · 配160px阵脉极速碎盾',
    counterSummary: '通杀五大统帅 · 碎盾削三抗刷CD',
    compendiumWeatherTitle: '全天时 · 阵脉破壁',
    compendiumBossTitle: '通杀五大统帅',
    synergyElements: ['metal', 'earth'],
    requiresLeyline: true,
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    countersAllBosses: true,
    counterTraits: ['bossAegis']
  },
  aug_guanyu_yanyu: {
    rosterSummary: '关羽(木) 专属 · 木毒爆伤',
    weatherSummary: '天克 梅雨瘴林(木) · 回血变毒伤',
    counterSummary: '天克 张角 · 回血100%反转毒爆',
    compendiumWeatherTitle: '天克 梅雨瘴林',
    compendiumBossTitle: '天公将军·张角',
    synergyElements: ['wood'],
    weatherRelation: 'counter',
    weatherIds: ['wood_rain'],
    counterBossIds: ['enemy_boss_zhangjiao'],
    counterTraits: ['highHp']
  },
  aug_zhangfei_roar: {
    rosterSummary: '张飞(土) 专属 · 土重破刚',
    weatherSummary: '黄沙漫天(土) · 强压沙暴韧刚至底',
    counterSummary: '专克 董卓 · 压穿120%刚毅透骨',
    compendiumWeatherTitle: '黄沙漫天（土）',
    compendiumBossTitle: '暴虐太师·董卓',
    synergyElements: ['earth'],
    weatherRelation: 'counter',
    weatherIds: ['earth_sand'],
    counterBossIds: ['enemy_boss_dongzhuo'],
    counterTraits: ['highTenacity']
  },
  aug_zhaoyun_dragon: {
    rosterSummary: '赵云(水) 专属 · 攻速转攻',
    weatherSummary: '朔风凛冽(金) · 敌疾我快双吃红利',
    counterSummary: '天克 张辽 · 敌越快受击越脆',
    compendiumWeatherTitle: '朔风凛冽（金）',
    compendiumBossTitle: '威震逍遥·张辽',
    synergyElements: ['water'],
    weatherRelation: 'boost',
    weatherIds: ['metal_wind'],
    counterBossIds: ['enemy_boss_zhangliao'],
    counterTraits: ['highSpeed']
  },
  aug_huangzhong_bow: {
    rosterSummary: '黄忠(火) 专属 · 超距穿甲',
    weatherSummary: '梅雨瘴林(木) · 射程+15%转穿甲',
    counterSummary: '专克 曹仁 · 超距穿甲破重甲兵',
    compendiumWeatherTitle: '梅雨瘴林（木）',
    compendiumBossTitle: '八门金锁·曹仁',
    synergyElements: ['fire'],
    weatherRelation: 'boost',
    weatherIds: ['wood_rain'],
    counterBossIds: ['enemy_boss_caoren'],
    counterTraits: ['highDefense']
  },
  aug_machao_cavalry: {
    rosterSummary: '马超(金) 专属 · 静亦流血',
    weatherSummary: '寒潮暴雪(水) / 朔风(金) · 冰封照裂',
    counterSummary: '专克 曹仁 · 冰封照跳满额流血',
    compendiumWeatherTitle: '暴雪 / 朔风',
    compendiumBossTitle: '八门金锁·曹仁',
    synergyElements: ['metal'],
    weatherRelation: 'boost',
    weatherIds: ['water_snow', 'metal_wind'],
    counterBossIds: ['enemy_boss_caoren'],
    counterTraits: ['highDefense']
  },
  aug_seven_captures: {
    rosterSummary: '暴击流全军通用（马超/黄忠尤佳）',
    weatherSummary: '天克 黄沙(土) / 梅雨(木) · 韧刚化暴',
    counterSummary: '天克 董卓 · 韧性刚毅100%变暴击',
    compendiumWeatherTitle: '天克 黄沙/梅雨',
    compendiumBossTitle: '暴虐太师·董卓',
    weatherRelation: 'counter',
    weatherIds: ['earth_sand', 'wood_rain'],
    counterBossIds: ['enemy_boss_dongzhuo'],
    counterTraits: ['highTenacity']
  },
  aug_longzhong_plan: {
    rosterSummary: '相生阵脉双将 · 零CD协同放招',
    weatherSummary: '全天时通用 · 160px阵脉双招连爆',
    counterSummary: '五大统帅破壁窗口 · 双大招倾泻',
    compendiumWeatherTitle: '全天时 · 相生阵脉',
    compendiumBossTitle: '通杀五大统帅',
    requiresLeyline: true,
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    countersAllBosses: true,
    counterTraits: ['bossAegis']
  },
  aug_grass_boats: {
    rosterSummary: '高频相生阵脉 · 全军缩CD充能',
    weatherSummary: '全天时通用 · 反应越多大招越快',
    counterSummary: '张角 / 董卓 / 吕布 · 持久战火力',
    compendiumWeatherTitle: '全天时 · 高频相生',
    compendiumBossTitle: '张角/董卓/吕布',
    requiresLeyline: true,
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: ['enemy_boss_zhangjiao', 'enemy_boss_dongzhuo', 'enemy_boss_lvbu'],
    counterTraits: ['highHp', 'bossAegis']
  },
  aug_empty_city: {
    rosterSummary: '重炮大招流（关羽/黄忠/张飞尤佳）',
    weatherSummary: '全天时通用 · 阵脉续印延至3.6s',
    counterSummary: '大招覆盖全线 · 稳控群敌与统帅',
    compendiumWeatherTitle: '全天时 · 阵脉续印',
    compendiumBossTitle: '重炮大招全线',
    requiresLeyline: true,
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    countersAllBosses: true
  },
  aug_wooden_ox: {
    rosterSummary: '全阵容发育 · 易策令+2换牌叠攻速',
    weatherSummary: '全天时通用 · 关键节点保底找核',
    counterSummary: '前期充沛军费 · 速齐五虎稳防线',
    compendiumWeatherTitle: '全天时 · 发育神策',
    compendiumBossTitle: '速齐五虎稳阵',
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    counterTraits: ['earlyEcon']
  },
  aug_wuzhangyuan_star: {
    rosterSummary: '全阵容通用 · 免疫并反转天时负面',
    weatherSummary: '天克 暴雪(水) / 黄沙(土) · 负转正',
    counterSummary: '恶劣天时 / 无尽双象 · 化险为夷',
    compendiumWeatherTitle: '天克 暴雪/黄沙',
    compendiumBossTitle: '逆转天灾双象',
    weatherRelation: 'counter',
    weatherIds: ['water_snow', 'earth_sand'],
    counterBossIds: [],
    counterTraits: ['lowBaseHp']
  },
  aug_celestial_tome: {
    rosterSummary: '全阵容通用 · 吃满当前+预告双天时',
    weatherSummary: '当前+预告双天时并存（相生尤佳）',
    counterSummary: '双倍顺天红利 · 压制中后期统帅',
    compendiumWeatherTitle: '双天时合璧',
    compendiumBossTitle: '跨段压制统帅',
    weatherRelation: 'dual',
    weatherIds: [],
    counterBossIds: [],
    countersAllBosses: true
  },
  aug_endless_wuxing_harmony: {
    rosterSummary: '多系相生阵容 · 轮转必挂五行',
    weatherSummary: '天时轮转(W6/W11/无尽) · 充能60%',
    counterSummary: '统帅登场波必挂印 · 光速碎铁壁',
    compendiumWeatherTitle: '天时轮转爆发',
    compendiumBossTitle: '光速破统帅壁',
    weatherRelation: 'rotation',
    weatherIds: [],
    counterBossIds: [],
    countersAllBosses: true,
    counterTraits: ['bossAegis']
  },
  aug_endless_ink_rain: {
    rosterSummary: '160px 相生阵脉 · 扩距+40提速+30%',
    weatherSummary: '补短 黄沙(土) / 暴雪(水) · 破短板',
    counterSummary: '无尽八门重锁 · 扩火网多环破盾',
    compendiumWeatherTitle: '补短 黄沙/暴雪',
    compendiumBossTitle: '无尽八门重锁',
    requiresLeyline: true,
    weatherRelation: 'counter',
    weatherIds: ['earth_sand', 'water_snow'],
    counterBossIds: [],
    countersAllBosses: true,
    counterTraits: ['bossAegis']
  },
  aug_endless_sword_burst: {
    rosterSummary: '金·裂 / 土·重 暴击破甲队尤佳',
    weatherSummary: '朔风(金) / 黄沙(土) · 暴击收割',
    counterSummary: '曹仁 / 董卓 / 吕布 · 厚甲高刚克星',
    compendiumWeatherTitle: '朔风 / 黄沙',
    compendiumBossTitle: '曹仁/董卓/吕布',
    synergyElements: ['metal', 'earth'],
    weatherRelation: 'boost',
    weatherIds: ['metal_wind', 'earth_sand'],
    counterBossIds: ['enemy_boss_caoren', 'enemy_boss_dongzhuo', 'enemy_boss_lvbu'],
    counterTraits: ['highDefense', 'highTenacity']
  },
  aug_endless_iron_fortress: {
    rosterSummary: '全阵容城防续航 · 军费+50%',
    weatherSummary: '全天时高压容错 · 稳守帅营底线',
    counterSummary: '防轻骑漏怪 · 充沛军费速齐五虎',
    compendiumWeatherTitle: '高压波次容错',
    compendiumBossTitle: '防漏怪 · 充军费',
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    counterTraits: ['lowBaseHp', 'earlyEcon']
  },
  aug_repeat_attack: {
    rosterSummary: '全阵容通用 · 永久叠加攻击力',
    weatherSummary: '全天时通用 · 稳定补足基础输出',
    counterSummary: '无尽北伐持续提升基础火力',
    compendiumWeatherTitle: '全天时通用',
    compendiumBossTitle: '无尽基础火力',
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: []
  },
  aug_repeat_speed: {
    rosterSummary: '全阵容通用 · 永久叠加攻速挂印',
    weatherSummary: '全天时通用 · 配《长坂单骑》转攻',
    counterSummary: '高频挂五行 · 加速削减统帅铁壁',
    compendiumWeatherTitle: '全天时 · 高频挂印',
    compendiumBossTitle: '加速破统帅壁',
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    countersAllBosses: true,
    counterTraits: ['bossAegis']
  },
  aug_repeat_heal: {
    rosterSummary: '全阵容通用 · 帅营回血+4上限+5',
    weatherSummary: '全天时高压续航 · 稳固大营城防',
    counterSummary: '提升残血容错（统帅突营仍判负）',
    compendiumWeatherTitle: '高压续航保障',
    compendiumBossTitle: '残血帅营续航',
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    counterTraits: ['lowBaseHp']
  },
  aug_repeat_cost: {
    rosterSummary: '全阵容通用 · 击杀军费+25%',
    weatherSummary: '全天时通用 · 配《木牛流马》丰饷',
    counterSummary: '速攒军费齐出五虎与临阵晋升',
    compendiumWeatherTitle: '全天时 · 军费发育',
    compendiumBossTitle: '速齐五虎晋升',
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    counterTraits: ['earlyEcon']
  },
  aug_repeat_reaction: {
    rosterSummary: '相生阵脉阵容 · 反应伤害+35%',
    weatherSummary: '全天时通用 · 与阵脉/顺天同享增伤',
    counterSummary: '无尽高层极境破阵 · 放大相生爆发',
    compendiumWeatherTitle: '全天时 · 阵脉共鸣',
    compendiumBossTitle: '无尽极境破阵',
    requiresLeyline: true,
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: [],
    countersAllBosses: true,
    counterTraits: ['bossAegis']
  }
}

/**
 * 获取任意锦囊的结构化战术画像（含安全兜底）
 */
export function getAugmentTacticalProfile(aug: Augment): AugmentTacticalProfile {
  const existing = AUGMENT_TACTICAL_PROFILES[aug.id]
  if (existing) return existing

  const rosterSummary = aug.heroRequirement
    ? `${getHeroConfig(aug.heroRequirement)?.name || '名将'}专属`
    : aug.wuXingRequirement && aug.wuXingRequirement.length > 0
      ? `${aug.wuXingRequirement.map((w) => WuXingNames[w]).join('+')}系共鸣`
      : '全阵容通用'

  const wMatch = (aug.synergyWeather || '').match(/【([^】]+)】/)
  const bMatch = (aug.counterBoss || '').match(/【([^】]+)】/)

  return {
    rosterSummary,
    weatherSummary: wMatch ? wMatch[1] : '全天时通用',
    counterSummary: bMatch ? bMatch[1] : '全兵种 / 首领',
    compendiumWeatherTitle: wMatch ? wMatch[1].slice(0, 10) : '全天时通用',
    compendiumBossTitle: bMatch ? bMatch[1].slice(0, 10) : '全兵种 / 首领',
    synergyElements: aug.wuXingRequirement,
    weatherRelation: 'all',
    weatherIds: [],
    counterBossIds: []
  }
}

function hasGeneratingPair(elements: Set<WuXing>): boolean {
  for (const el of elements) {
    if (elements.has(WuXingGenerate[el])) return true
  }
  return false
}

function hasExactLeylinePair(pairs: Array<[WuXing, WuXing]>, a: WuXing, b: WuXing): boolean {
  return pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
}

function detectUpcomingEnemyTraits(enemyIds: string[]): Set<CounterEnemyTrait> {
  const traits = new Set<CounterEnemyTrait>()
  for (const id of enemyIds) {
    const cfg = getEnemyConfig(id)
    if (!cfg) continue
    if ((cfg.baseDefense ?? 0) >= 0.32) traits.add('highDefense')
    if (cfg.baseSpeed >= 56) traits.add('highSpeed')
    if ((cfg.baseTenacity ?? 0) >= 0.25 || (cfg.baseFortitude ?? 0) >= 0.45) traits.add('highTenacity')
    if (cfg.baseHealth >= 140 && cfg.wuXing === 'wood') traits.add('highHp')
    if (cfg.type === 'boss') traits.add('bossAegis')
  }
  return traits
}

function evaluateRosterDimension(
  aug: Augment,
  profile: AugmentTacticalProfile,
  ctx: AugmentTacticalContext
): TacticalDimensionAdvice {
  const deployedHeroes = new Set(ctx.deployedHeroIds)
  const deployedWx = new Set(ctx.deployedWuXing)
  const availableHeroes = new Set(ctx.availableHeroIds ?? ctx.deployedHeroIds)
  const availableWx = new Set(ctx.availableWuXing ?? ctx.deployedWuXing)
  const leylines = ctx.activeLeylinePairs ?? []
  const hasRosterInfo = deployedHeroes.size > 0 || deployedWx.size > 0 || availableHeroes.size > 0 || availableWx.size > 0

  // 1. 名将专属卡
  if (aug.heroRequirement) {
    const heroName = getHeroConfig(aug.heroRequirement)?.name || '本命将'
    if (deployedHeroes.has(aug.heroRequirement)) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'strong',
        badgeText: `✓ ${heroName}已上阵`,
        score: 4.0
      }
    }
    if (availableHeroes.has(aug.heroRequirement)) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'partial',
        badgeText: `◎ ${heroName}待派`,
        score: 2.0
      }
    }
    return {
      key: 'roster',
      label: '契合阵容',
      summary: profile.rosterSummary,
      matchLevel: 'none',
      badgeText: `○ 未持${heroName}`,
      score: -2.0
    }
  }

  // 2. 双五行相生连环卡（如水淹七军、赤壁东风等）
  const reqWx = profile.synergyElements ?? aug.wuXingRequirement ?? []
  if (profile.requiresAllElements && reqWx.length >= 2) {
    const [a, b] = reqWx
    const hasA = deployedWx.has(a)
    const hasB = deployedWx.has(b)

    if (hasA && hasB) {
      const linked = hasExactLeylinePair(leylines, a, b)
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'strong',
        badgeText: linked ? '✓ 阵脉已成' : '✓ 双将已齐',
        score: linked ? 4.2 : 3.6
      }
    }

    if (hasA || hasB) {
      const missing = hasA ? b : a
      const missingLabel = WuXingNames[missing]
      const missingAvail = availableWx.has(missing)
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'partial',
        badgeText: missingAvail ? `◐ 缺${missingLabel}可派` : `◐ 暂缺${missingLabel}系`,
        score: missingAvail ? 2.0 : 0.4
      }
    }

    if (availableWx.has(a) && availableWx.has(b)) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'partial',
        badgeText: '◎ 帐下可组',
        score: 1.8
      }
    }

    return {
      key: 'roster',
      label: '契合阵容',
      summary: profile.rosterSummary,
      matchLevel: 'none',
      badgeText: hasRosterInfo ? '○ 暂缺该系' : undefined,
      score: -1.0
    }
  }

  // 3. 单五行异变 / 特定双系偏重卡（铁索横江、博望屯火、八门金锁、万剑归宗）
  if (reqWx.length > 0) {
    const matchedDeployed = reqWx.filter((w) => deployedWx.has(w))
    const matchedAvail = reqWx.filter((w) => availableWx.has(w))
    const isStrictlyElemental = Boolean(aug.wuXingRequirement && aug.wuXingRequirement.length > 0 && aug.category === 'elemental' && !profile.requiresLeyline)

    if (matchedDeployed.length > 0) {
      const labels = matchedDeployed.map((w) => WuXingNames[w]).join('+')
      const fullMatch = matchedDeployed.length === reqWx.length
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'strong',
        badgeText: fullMatch ? `✓ ${labels}系在阵` : `✓ ${labels}系已就位`,
        score: fullMatch ? 3.4 : 2.8
      }
    }

    if (matchedAvail.length > 0) {
      const labels = matchedAvail.map((w) => WuXingNames[w]).join('+')
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'partial',
        badgeText: `◎ ${labels}系可派`,
        score: 1.6
      }
    }

    if (isStrictlyElemental) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'none',
        badgeText: hasRosterInfo ? '○ 暂缺该系' : undefined,
        score: -1.0
      }
    }
  }

  // 4. 多系缩放卡（《五气朝元》）
  if (profile.prefersMultiElement) {
    const uniqueDeployed = deployedWx.size
    if (uniqueDeployed >= 3) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'strong',
        badgeText: `✓ 阵中${uniqueDeployed}系`,
        score: 3.6
      }
    }
    if (uniqueDeployed === 2) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'partial',
        badgeText: '◐ 阵中2系',
        score: 2.0
      }
    }
    if (availableWx.size >= 3) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'partial',
        badgeText: `◎ 帐下${availableWx.size}系`,
        score: 1.8
      }
    }
    return {
      key: 'roster',
      label: '契合阵容',
      summary: profile.rosterSummary,
      matchLevel: 'universal',
      badgeText: '✓ 全军生效',
      score: 1.2
    }
  }

  // 5. 依赖 160px 相生阵脉卡（隆中三分 / 草船借箭 / 墨染山河 / 五行共鸣 / 空城抚琴）
  if (profile.requiresLeyline) {
    if (leylines.length > 0) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'strong',
        badgeText: '✓ 阵脉生效',
        score: 3.2
      }
    }
    if (hasGeneratingPair(deployedWx)) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'strong',
        badgeText: '✓ 双将相生',
        score: 2.8
      }
    }
    if (hasGeneratingPair(availableWx)) {
      return {
        key: 'roster',
        label: '契合阵容',
        summary: profile.rosterSummary,
        matchLevel: 'partial',
        badgeText: '◎ 帐下相生',
        score: 1.6
      }
    }
  }

  // 6. 通用策（全阵容生效）
  return {
    key: 'roster',
    label: '契合阵容',
    summary: profile.rosterSummary,
    matchLevel: 'universal',
    badgeText: '✓ 全军通用',
    score: 1.5
  }
}

function evaluateWeatherDimension(
  aug: Augment,
  profile: AugmentTacticalProfile,
  ctx: AugmentTacticalContext
): TacticalDimensionAdvice {
  const curId = ctx.currentWeatherId
  const nextId = ctx.nextWeatherId
  const secId = ctx.secondaryWeatherId ?? null
  const activeWeathers = new Set<DynamicWeatherId>()
  if (curId) activeWeathers.add(curId)
  if (secId) activeWeathers.add(secId)

  // 无实时天时上下文时仅返回中性速查信息
  if (!curId) {
    return {
      key: 'weather',
      label: '最佳天时',
      summary: profile.weatherSummary,
      matchLevel: profile.weatherRelation === 'all' ? 'universal' : 'none',
      badgeText: profile.weatherRelation === 'all' ? '✓ 全天时' : undefined,
      score: profile.weatherRelation === 'all' ? 0.8 : 0
    }
  }

  // 特殊：双象合璧《奇门遁甲》
  if (profile.weatherRelation === 'dual') {
    const curEl = DYNAMIC_WEATHERS[curId]?.element
    const nextEl = nextId ? DYNAMIC_WEATHERS[nextId]?.element : null
    if (curEl && nextEl && curEl !== nextEl) {
      const isGen = WuXingGenerate[curEl] === nextEl || WuXingGenerate[nextEl] === curEl
      return {
        key: 'weather',
        label: '最佳天时',
        summary: profile.weatherSummary,
        matchLevel: 'strong',
        badgeText: isGen ? '★ 双象相生' : '★ 双象红利',
        score: isGen ? 3.5 : 2.6
      }
    }
    if (curEl || nextEl) {
      return {
        key: 'weather',
        label: '最佳天时',
        summary: profile.weatherSummary,
        matchLevel: 'partial',
        badgeText: '▸ 享双天时',
        score: 1.8
      }
    }
    return {
      key: 'weather',
      label: '最佳天时',
      summary: profile.weatherSummary,
      matchLevel: 'universal',
      badgeText: '✓ 全天时',
      score: 1.0
    }
  }

  // 特殊：天时轮转《望梅止渴》
  if (profile.weatherRelation === 'rotation') {
    const wave = ctx.currentWave ?? 1
    if (wave <= 10 || ctx.isEndless) {
      return {
        key: 'weather',
        label: '最佳天时',
        summary: profile.weatherSummary,
        matchLevel: 'strong',
        badgeText: '★ 轮转爆发',
        score: 2.6
      }
    }
    return {
      key: 'weather',
      label: '最佳天时',
      summary: profile.weatherSummary,
      matchLevel: 'universal',
      badgeText: '✓ 全天时',
      score: 1.0
    }
  }

  // 精准匹配当前生效天时（含 Wave 26+ 伴生副天时）
  const matchesCurrent = profile.weatherIds.some((id) => activeWeathers.has(id))
  if (matchesCurrent) {
    if (profile.weatherRelation === 'counter') {
      return {
        key: 'weather',
        label: '最佳天时',
        summary: profile.weatherSummary,
        matchLevel: 'strong',
        badgeText: '★ 破当前天险',
        score: 3.5
      }
    }
    if (aug.id === 'aug_five_cycle' && curId === 'clear') {
      return {
        key: 'weather',
        label: '最佳天时',
        summary: profile.weatherSummary,
        matchLevel: 'strong',
        badgeText: '★ 晴空决战',
        score: 2.6
      }
    }
    return {
      key: 'weather',
      label: '最佳天时',
      summary: profile.weatherSummary,
      matchLevel: 'strong',
      badgeText: '★ 当前当令',
      score: 3.0
    }
  }

  // 匹配下一阶段预告天时
  if (nextId && profile.weatherIds.includes(nextId)) {
    return {
      key: 'weather',
      label: '最佳天时',
      summary: profile.weatherSummary,
      matchLevel: 'upcoming',
      badgeText: profile.weatherRelation === 'counter' ? '▸ 破下段天险' : '▸ 下段当令',
      score: 1.8
    }
  }

  // 全天时通用
  if (profile.weatherRelation === 'all') {
    return {
      key: 'weather',
      label: '最佳天时',
      summary: profile.weatherSummary,
      matchLevel: 'universal',
      badgeText: '✓ 全天时',
      score: 0.8
    }
  }

  return {
    key: 'weather',
    label: '最佳天时',
    summary: profile.weatherSummary,
    matchLevel: 'none',
    score: 0
  }
}

function evaluateCounterDimension(
  _aug: Augment,
  profile: AugmentTacticalProfile,
  ctx: AugmentTacticalContext
): TacticalDimensionAdvice {
  const upcomingBossId = ctx.upcomingBossId
  const stageBossId = ctx.stageBossId
  const traits = profile.counterTraits ?? []

  // 1. 直克当前在场或本段统帅 Boss
  if (upcomingBossId && profile.counterBossIds.includes(upcomingBossId)) {
    const bossName = BOSS_SHORT_NAME[upcomingBossId] || getEnemyConfig(upcomingBossId)?.name || '统帅'
    return {
      key: 'counter',
      label: '专克强敌',
      summary: profile.counterSummary,
      matchLevel: 'strong',
      badgeText: ctx.isBossActiveOnField ? `★ 专克${bossName}` : `★ 克本段${bossName}`,
      score: 3.5
    }
  }

  // 2. 直克本卷第 15 波守关主帅（与本段先锋不同）
  if (stageBossId && stageBossId !== upcomingBossId && profile.counterBossIds.includes(stageBossId)) {
    const bossName = BOSS_SHORT_NAME[stageBossId] || getEnemyConfig(stageBossId)?.name || '主帅'
    return {
      key: 'counter',
      label: '专克强敌',
      summary: profile.counterSummary,
      matchLevel: 'upcoming',
      badgeText: `▸ 克主帅${bossName}`,
      score: 2.2
    }
  }

  // 3. 残血帅营救急匹配
  if (
    traits.includes('lowBaseHp') &&
    ctx.playerHealth !== undefined &&
    ctx.maxPlayerHealth &&
    ctx.playerHealth / ctx.maxPlayerHealth <= 0.55
  ) {
    return {
      key: 'counter',
      label: '专克强敌',
      summary: profile.counterSummary,
      matchLevel: 'strong',
      badgeText: '★ 帅营救急',
      score: 2.8
    }
  }

  // 4. 通杀五大统帅 Boss 破壁策
  if (profile.countersAllBosses) {
    const wave = ctx.currentWave ?? 1
    const bossImminent = Boolean(ctx.isBossActiveOnField || wave % 5 === 0 || wave % 5 === 4)
    return {
      key: 'counter',
      label: '专克强敌',
      summary: profile.counterSummary,
      matchLevel: bossImminent ? 'strong' : 'universal',
      badgeText: bossImminent ? '★ 破统帅铁壁' : '✓ 通杀统帅',
      score: bossImminent ? 2.6 : 1.2
    }
  }

  // 5. 前期经济发育时机（阵容尚未齐备 5 虎）
  if (
    traits.includes('earlyEcon') &&
    (ctx.currentWave ?? 1) <= 7 &&
    ctx.deployedHeroIds.length < 5
  ) {
    return {
      key: 'counter',
      label: '专克强敌',
      summary: profile.counterSummary,
      matchLevel: 'partial',
      badgeText: '▸ 速齐五虎',
      score: 2.0
    }
  }

  // 6. 匹配下波/当前敌军兵种五维特征（重甲/疾行/高韧/高血）
  if (ctx.upcomingEnemyIds && ctx.upcomingEnemyIds.length > 0 && traits.length > 0) {
    const enemyTraits = detectUpcomingEnemyTraits(ctx.upcomingEnemyIds)
    const matchedTrait = traits.find((t) => enemyTraits.has(t))
    if (matchedTrait) {
      const traitLabel: Record<CounterEnemyTrait, string> = {
        highDefense: '▸ 克重甲敌',
        highSpeed: '▸ 克疾行敌',
        highTenacity: '▸ 克高韧敌',
        highHp: '▸ 克高血敌',
        bossAegis: '▸ 破铁壁',
        lowBaseHp: '▸ 稳防线',
        earlyEcon: '▸ 速齐五虎'
      }
      return {
        key: 'counter',
        label: '专克强敌',
        summary: profile.counterSummary,
        matchLevel: 'partial',
        badgeText: traitLabel[matchedTrait],
        score: 1.5
      }
    }
  }

  return {
    key: 'counter',
    label: '专克强敌',
    summary: profile.counterSummary,
    matchLevel: 'none',
    score: 0
  }
}

/**
 * 评估三选一候选锦囊在当前战局上下文下的契合度，并推选至多 1 枚「军师首推」
 */
export function evaluateAugmentOptions(
  options: Augment[],
  ctx: AugmentTacticalContext
): AugmentTacticalEvaluation[] {
  const evals: AugmentTacticalEvaluation[] = options.map((aug) => {
    const profile = getAugmentTacticalProfile(aug)
    const roster = evaluateRosterDimension(aug, profile, ctx)
    const weather = evaluateWeatherDimension(aug, profile, ctx)
    const counter = evaluateCounterDimension(aug, profile, ctx)

    const strongMatchCount = [roster, weather, counter].filter((d) => d.matchLevel === 'strong').length
    const totalScore = Number((roster.score + weather.score + counter.score).toFixed(2))

    return {
      augmentId: aug.id,
      roster,
      weather,
      counter,
      totalScore,
      strongMatchCount,
      isRecommended: false
    }
  })

  // 仅当存在明确战局上下文（至少包含天时、统帅或已布阵武将）时标示唯一「军师首推」
  const hasTacticalContext = Boolean(
    ctx.currentWeatherId ||
      ctx.upcomingBossId ||
      ctx.stageBossId ||
      ctx.deployedHeroIds.length > 0 ||
      ctx.deployedWuXing.length > 0
  )

  if (!hasTacticalContext || evals.length === 0) {
    return evals
  }

  let bestIdx = -1
  let bestScore = -Infinity
  let bestStrong = -1
  let bestRoster = -Infinity

  evals.forEach((ev, idx) => {
    if (ev.totalScore < 4.5 || ev.strongMatchCount < 1) return
    const better =
      ev.totalScore > bestScore ||
      (ev.totalScore === bestScore && ev.strongMatchCount > bestStrong) ||
      (ev.totalScore === bestScore && ev.strongMatchCount === bestStrong && ev.roster.score > bestRoster)
    if (better) {
      bestIdx = idx
      bestScore = ev.totalScore
      bestStrong = ev.strongMatchCount
      bestRoster = ev.roster.score
    }
  })

  if (bestIdx !== -1) {
    const winner = evals[bestIdx]
    winner.isRecommended = true
    if (winner.strongMatchCount >= 3) {
      winner.recommendBadgeText = '★ 军师首推 · 三全'
    } else if (winner.strongMatchCount >= 2) {
      winner.recommendBadgeText = '★ 军师首推'
    } else {
      winner.recommendBadgeText = '◆ 军师荐策'
    }
  }

  return evals
}

/**
 * 构建三选一弹窗顶部【战局情报条】三段极简摘要（阵容 / 天时 / 强敌）
 */
export function buildBattleIntelSummary(ctx?: AugmentTacticalContext): BattleIntelSummary | null {
  if (!ctx) return null
  const hasAny = Boolean(
    ctx.currentWeatherId ||
      ctx.upcomingBossId ||
      ctx.stageBossId ||
      ctx.deployedHeroIds.length > 0 ||
      (ctx.availableHeroIds && ctx.availableHeroIds.length > 0)
  )
  if (!hasAny) return null

  // 1. 我方阵容摘要
  let rosterText: string
  if (ctx.deployedHeroIds.length > 0) {
    const names = ctx.deployedHeroIds
      .map((id) => {
        const h = getHeroConfig(id)
        return h ? `${h.name}(${WuXingNames[h.wuXing]})` : ''
      })
      .filter(Boolean)
    const leyCount = ctx.activeLeylinePairs?.length ?? 0
    const leyNote = leyCount > 0 ? ` · ${leyCount}阵脉` : ''
    rosterText =
      names.length >= 5
        ? `在阵：五虎齐聚${leyNote}`
        : `在阵：${names.join('·')}${leyNote}`
  } else if (ctx.availableHeroIds && ctx.availableHeroIds.length > 0) {
    const names = ctx.availableHeroIds
      .map((id) => {
        const h = getHeroConfig(id)
        return h ? `${h.name}(${WuXingNames[h.wuXing]})` : ''
      })
      .filter(Boolean)
    rosterText =
      names.length >= 5 ? '备战 · 帐下：五虎全员可派' : `备战 · 帐下：${names.join('·')}`
  } else {
    rosterText = '在阵：待布阵'
  }

  // 2. 当前与预告天时摘要
  let weatherText = '天时：晴空朗日'
  if (ctx.currentWeatherId) {
    const cur = DYNAMIC_WEATHERS[ctx.currentWeatherId]
    const curEl = cur.element ? `(${WuXingNames[cur.element]})` : ''
    const sec = ctx.secondaryWeatherId ? DYNAMIC_WEATHERS[ctx.secondaryWeatherId] : null
    const next = ctx.nextWeatherId ? DYNAMIC_WEATHERS[ctx.nextWeatherId] : null

    if (sec) {
      weatherText = `双象：${cur.name}+${sec.name}`
    } else if (next && next.id !== cur.id) {
      weatherText = `天时：${cur.name}${curEl} → ${next.name}`
    } else {
      weatherText = `天时：${cur.name}${curEl}`
    }
  }

  // 3. 当前/即将到来强敌统帅摘要
  let enemyText = '强敌：全军迎敌'
  const wavePrefix = ctx.currentWave ? `W${ctx.currentWave} ` : ''
  const upBoss = ctx.upcomingBossId ? getEnemyConfig(ctx.upcomingBossId) : undefined
  const stBoss = ctx.stageBossId ? getEnemyConfig(ctx.stageBossId) : undefined

  if (upBoss) {
    const weakKey = upBoss.weaknessReactions?.[0] || ''
    const weakLabel = REACTION_LABEL_MAP[weakKey] || '相生'
    const upName = BOSS_SHORT_NAME[upBoss.id] || upBoss.name
    if (stBoss && stBoss.id !== upBoss.id) {
      const stName = BOSS_SHORT_NAME[stBoss.id] || stBoss.name
      enemyText = `${wavePrefix}统帅：${upName}(弱·${weakLabel}) · 主帅${stName}`
    } else {
      enemyText = `${wavePrefix}统帅：${upName}(弱点·${weakLabel})`
    }
  } else if (stBoss) {
    const weakKey = stBoss.weaknessReactions?.[0] || ''
    const weakLabel = REACTION_LABEL_MAP[weakKey] || '相生'
    const stName = BOSS_SHORT_NAME[stBoss.id] || stBoss.name
    enemyText = `${wavePrefix}主帅：${stName}(弱点·${weakLabel})`
  }

  return {
    rosterText,
    weatherText,
    enemyText,
    isSimulation: ctx.mode === 'compendium'
  }
}
