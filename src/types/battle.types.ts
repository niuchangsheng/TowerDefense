import { DeployedHero } from './hero.types'
import { Enemy } from './enemy.types'
import { MilitarySituation, MilitaryTactic } from './militarySituation'

// 战斗状态
export type BattleStatus = 'preparing' | 'running' | 'paused' | 'victory' | 'defeat'

// 战斗数据
export interface BattleState {
  status: BattleStatus
  levelId: string
  currentWave: number
  totalWaves: number
  currentCost: number        // 当前部署费用
  playerHealth: number       // 玩家剩余生命
  deployedHeroes: DeployedHero[]
  activeEnemies: Enemy[]
  elapsedTime: number        // 已用时间（毫秒）
  activeSituation?: MilitarySituation
  activeTactic?: MilitaryTactic
}

// 单位武将战功统计条目（直伤 vs 相生反应伤害拆算 + 协同记次）
export interface HeroBattleStatEntry {
  heroId: string
  heroName: string
  wuXing: string
  directDamage: number       // 普攻与战法直伤
  reactionDamage: number     // 相生反应归属伤害（主基数将 80% / 协力搭档 20%）
  totalDamage: number        // 累计总伤害 (directDamage + reactionDamage)
  reactionCount: number      // 参与五行相生协同次数
  aegisBrokenGrids: number   // 破除 Boss 铁壁格数
  kills: number              // 斩敌数
}

// 战斗结果
export interface BattleResult {
  levelId: string
  isVictory: boolean
  elapsedTime: number
  remainingHealth: number
  wavesCompleted: number
  deployedHeroIds: string[]  // 上场的英雄ID列表
  rewards: {
    soulStones: { heroId: string; amount: number }[]
    equipment: string[]
    gems: string[]
    gold: number
    experience: number
  }
  stats?: {
    totalKills: number
    eliteKills: number
    bossKills: number
    highestWave: number
    isEndless: boolean
    isNewRecord?: boolean
    heroStats?: HeroBattleStatEntry[]
    battleMetrics?: {
      statusApplications: Record<string, number>
      reactionTriggers: Record<string, number>
      longRangeHitsByHero: Record<string, number>
      aegisBrokenTotal: number
    }
  }
}

// 放置英雄请求
export interface PlaceHeroRequest {
  heroId: string
  position: { x: number; y: number }
}

// 放置英雄结果
export interface PlaceHeroResult {
  success: boolean
  reason?:
    | 'insufficientCost'
    | 'invalidPosition'
    | 'heroNotUnlocked'
    | 'cellOccupied'
    | 'onPath'               // 目标格在行军路线上（不可布防）
    | 'deployCooling'        // 部署冷却中
    | 'heroAlreadyDeployed'  // 该武将已上阵（每位武将同时只能部署一次）
    | 'troopLimitReached'    // 亲卫营编制已达全场上限
  remainingCost?: number
}

// 拖拽移动已部署单位的结果
export interface MoveUnitResult {
  success: boolean
  reason?: 'cellOccupied' | 'invalidPosition' | 'onPath'
}

// 撤退英雄结果
export interface RetreatHeroResult {
  success: boolean
  returnedCost: number  // 返还的部署费用
}

// 放置兵种结果（失败原因与放置英雄一致）
export type PlaceTroopResult = PlaceHeroResult

// 撤退兵种结果
export type RetreatTroopResult = RetreatHeroResult

// 5级宝石专属攻击特效类型
export type GemAttackEffectType = 'armor_break' | 'poison' | 'freeze' | 'burn' | 'stun'

// 5级宝石特效生效配置
export interface GemAttackEffectConfig {
  type: GemAttackEffectType
  duration: number
  value?: number
  attackerHeroId?: string
}