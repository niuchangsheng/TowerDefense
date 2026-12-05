import { Gem, GemAffix } from './equipment.types'

export interface SavedEquipmentInstance {
  instanceId: string
  equipmentId: string
  type: 'weapon' | 'artifact'
  rarity: string
  isEquipped: boolean
  equippedHeroId: string | null
  statAffixes?: GemAffix[]
}

export interface SavedArtifactSocketState {
  sameGem?: string | null
  generatingGem?: string | null
  currentGem?: string | null
}

// 存档数据结构
export interface SaveData {
  version: string              // 存档版本
  timestamp: number            // 保存时间戳
  slotId: number               // 存档槽位ID（0=自动存档，1-3=手动存档）

  // 英雄数据
  heroes: {
    id: string
    level: number
    star: number
    experience: number
    isUnlocked: boolean
    equipment: {
      weapon: string | null
      artifact: string | null
    }
  }[]

  // 库存数据
  inventory: {
    soulStones: { heroId: string; amount: number }[]
    equipment: string[]        // 装备ID列表（兼容旧版）
    equipmentInstances?: SavedEquipmentInstance[] // 完整装备实例（含穿戴状态与神兵洗练词条）
    artifactSockets?: Record<string, SavedArtifactSocketState> // 神兵灵石镶嵌状态
    gems: (Gem | { id: string; wuXing: string; level: number; affixes?: GemAffix[] })[]
    gold: number
    spiritDust?: number        // 五行灵砂（灵石淬炼与5级开槽）
    refinedIron?: number       // 百炼玄铁（神兵洗练与蒲元锻造）
    divineMaterials?: Record<string, number> // 统帅宿命神兵主材
  }

  // 已领取的名将传记试炼ID列表
  claimedBioTrials?: string[]

  // 名将传记试炼真实战绩进度（trialId -> 累计/最佳达标数值）
  bioTrialProgress?: Record<string, number>

  // 兵法竹简通用经验池（战斗结算汇入，可由主公自由研习分配给任意已解锁武将）
  sharedExpPool?: number

  // 已阅览的首次功能解锁引导ID列表（确保每个新功能首次解锁只弹出一次水墨引导）
  seenGuides?: string[]

  // 观星每日首胜双倍（每日 2 次结算资源双倍）
  dailyFirstWin?: {
    dateKey: string
    remaining: number
  }

  // 军需坊每周金币限购记录（weekKey 如 '2026-W49'）
  quartermasterQuota?: {
    weekKey: string
    purchased: Record<string, number>
  }

  // 关卡进度（合并记录 15 波破关与百战无尽最高波次）
  levelProgress: {
    levelId: string
    isCompleted: boolean
    starsAchieved: number
    highestWave?: number
  }[]

  // 章节进度
  chapterProgress: {
    chapterId: string
    isCompleted: boolean
  }[]

  // 百战无尽烽火最佳战绩（战役即无尽一体化）
  endlessRecord?: {
    highestWave: number
    currentWave?: number   // 当前挑战进度波次（用于无尽断点续战）
    totalKills: number
    bestDate: number
    mapHighestWaves?: Record<string, number> // 各古战场舆图最高波次记录
  }
}

// 存档版本号（用于存档兼容性检查）
export const SAVE_VERSION = '1.0.0'

// 存档槽位数量
export const SAVE_SLOT_COUNT = 4  // 0=自动存档，1-3=手动存档

// 存档键名前缀（localStorage使用）
export const SAVE_KEY_PREFIX = 'tower_defense_save_'

// 默认存档数据
export function createDefaultSaveData(slotId: number = 0): SaveData {
  return {
    version: SAVE_VERSION,
    timestamp: Date.now(),
    slotId,
    heroes: [],
    inventory: {
      soulStones: [],
      equipment: [],
      equipmentInstances: [],
      artifactSockets: {},
      gems: [],
      gold: 300,
      spiritDust: 0,
      refinedIron: 15,
      divineMaterials: {}
    },
    claimedBioTrials: [],
    bioTrialProgress: {},
    sharedExpPool: 0,
    seenGuides: [],
    levelProgress: [],
    chapterProgress: []
  }
}