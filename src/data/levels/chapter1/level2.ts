import { LevelConfig } from '@/types'
import { EndlessModeManager } from '@/core/level/EndlessModeManager'

/**
 * 卷二 · 《樊城破八门》（15 波紧凑战役）
 * - 地形格局：【汉水长堰 · 中央半岛】路径先南下再跨汉水绕行中央宽阔半岛，适合重兵围杀重甲曹仁
 * - 镇守五行统帅：曹仁（金 · 朔风凛冽）
 * - 必掉宿命神兵主材：【八门庚金铁】 -> 定向铸造马超本命神兵【虎头湛金枪】
 */
export const level2Config: LevelConfig = {
  id: 'chapter1_level2',
  chapterId: 'chapter1',
  name: '卷二 · 樊城破八门（曹仁）',
  type: 'main',
  map: {
    path: [
      { x: 0, y: 220 },
      { x: 220, y: 220 },
      { x: 220, y: 500 },
      { x: 660, y: 500 },
      { x: 660, y: 180 },
      { x: 980, y: 180 },
      { x: 980, y: 420 },
      { x: 1280, y: 420 }
    ],
    spawnPoint: { x: 0, y: 220 },
    exitPoint: { x: 1280, y: 420 },
    deployableAreas: [
      { x: 260, y: 220, width: 360, height: 240 },  // 中央半岛主阵（五虎大阵汇聚孤岛）
      { x: 700, y: 220, width: 240, height: 240 },  // 东岸跨水伏兵区
      { x: 40, y: 280, width: 140, height: 200 }    // 西岸前沿阻击台
    ],
    terrainAreas: [
      { type: 'grass', area: { x: 0, y: 0, width: 1280, height: 720 } },
      { type: 'river', area: { x: 520, y: 0, width: 104, height: 720 } },
      { type: 'forest', area: { x: 1020, y: 468, width: 210, height: 130 } },
      { type: 'mountain', area: { x: 680, y: 50, width: 280, height: 96 } }
    ],
    defaultTerrain: 'grass'
  },
  waves: EndlessModeManager.generateCampaign15Waves(
    'enemy_boss_zhangjiao',
    'enemy_boss_dongzhuo',
    'enemy_boss_caoren'
  ),
  rewards: {
    gold: 240,
    experience: 160
  },
  playerStartHealth: 20,
  playerStartCost: 20,
  playerMaxCost: 9999
}

/**
 * 卷三 · 《合淝威逍遥》（15 波紧凑战役）
 * - 地形格局：【逍遥津急渡】跨双汊寒江的短急斜阶快攻道，考验水湿/滋养/碎冰硬控拦截张辽疾袭
 * - 镇守五行统帅：张辽（水 · 寒潮暴雪）
 * - 必掉宿命神兵主材：【逍遥寒泉玉】 -> 定向铸造赵云本命神兵【龙胆亮银枪】
 */
export const level3Config: LevelConfig = {
  id: 'chapter1_level3',
  chapterId: 'chapter1',
  name: '卷三 · 合淝威逍遥（张辽）',
  type: 'main',
  map: {
    path: [
      { x: 0, y: 460 },
      { x: 300, y: 460 },
      { x: 300, y: 260 },
      { x: 620, y: 260 },
      { x: 620, y: 460 },
      { x: 940, y: 460 },
      { x: 940, y: 220 },
      { x: 1280, y: 220 }
    ],
    spawnPoint: { x: 0, y: 460 },
    exitPoint: { x: 1280, y: 220 },
    deployableAreas: [
      { x: 340, y: 300, width: 240, height: 180 },  // 西津双面控场区
      { x: 660, y: 220, width: 240, height: 200 },  // 东津桥头堡阵眼
      { x: 340, y: 120, width: 240, height: 100 }   // 北岸远程高台
    ],
    terrainAreas: [
      { type: 'grass', area: { x: 0, y: 0, width: 1280, height: 720 } },
      { type: 'river', area: { x: 420, y: 0, width: 92, height: 720 } },
      { type: 'river', area: { x: 760, y: 0, width: 92, height: 720 } },
      { type: 'mountain', area: { x: 60, y: 96, width: 240, height: 96 } }
    ],
    defaultTerrain: 'grass'
  },
  waves: EndlessModeManager.generateCampaign15Waves(
    'enemy_boss_caoren',
    'enemy_boss_lvbu',
    'enemy_boss_zhangliao'
  ),
  rewards: {
    gold: 280,
    experience: 180
  },
  playerStartHealth: 20,
  playerStartCost: 20,
  playerMaxCost: 9999
}

/**
 * 卷四 · 《焚城讨董卓》（15 波紧凑战役）
 * - 地形格局：【郿坞三重回廊】官道三层横向折返（0 自交），双中央演武长台可同时覆盖上下双线来敌
 * - 镇守五行统帅：董卓（土 · 黄沙漫天）
 * - 必掉宿命神兵主材：【西凉镇岳铜】 -> 定向铸造张飞本命神兵【丈八蛇矛】
 */
export const level4Config: LevelConfig = {
  id: 'chapter1_level4',
  chapterId: 'chapter1',
  name: '卷四 · 焚城讨董卓（董卓）',
  type: 'main',
  map: {
    path: [
      { x: 0, y: 180 },
      { x: 980, y: 180 },
      { x: 980, y: 320 },
      { x: 260, y: 320 },
      { x: 260, y: 480 },
      { x: 1280, y: 480 }
    ],
    spawnPoint: { x: 0, y: 180 },
    exitPoint: { x: 1280, y: 480 },
    deployableAreas: [
      { x: 300, y: 210, width: 640, height: 80 },   // 北回廊双面压制带（上下双线全覆盖）
      { x: 300, y: 360, width: 640, height: 80 },   // 南回廊双面压制带（160px 阵脉黄金区）
      { x: 60, y: 240, width: 160, height: 200 }    // 西坞侧翼阵位
    ],
    terrainAreas: [
      { type: 'grass', area: { x: 0, y: 0, width: 1280, height: 720 } },
      { type: 'mountain', area: { x: 1020, y: 54, width: 220, height: 96 } },
      { type: 'mountain', area: { x: 1030, y: 230, width: 210, height: 108 } },
      { type: 'forest', area: { x: 40, y: 480, width: 180, height: 125 } }
    ],
    defaultTerrain: 'grass'
  },
  waves: EndlessModeManager.generateCampaign15Waves(
    'enemy_boss_zhangjiao',
    'enemy_boss_zhangliao',
    'enemy_boss_dongzhuo'
  ),
  rewards: {
    gold: 320,
    experience: 200
  },
  playerStartHealth: 20,
  playerStartCost: 20,
  playerMaxCost: 9999
}

/**
 * 卷五 · 《虎牢战温侯》（15 波紧凑战役）
 * - 地形格局：【虎牢雄关双卡口】南北重峦夹峙，形成西关、中关、东关三座深折绝险卡口，正面决战无双吕布
 * - 镇守五行统帅：吕布（火 · 赤地焚风）
 * - 必掉宿命神兵主材：【赤兔焚天晶】 -> 定向铸造黄忠本命神兵【宝雕射日弓】
 */
export const level5Config: LevelConfig = {
  id: 'chapter1_level5',
  chapterId: 'chapter1',
  name: '卷五 · 虎牢战温侯（吕布）',
  type: 'main',
  map: {
    path: [
      { x: 0, y: 340 },
      { x: 180, y: 340 },
      { x: 180, y: 160 },
      { x: 420, y: 160 },
      { x: 420, y: 500 },
      { x: 660, y: 500 },
      { x: 660, y: 160 },
      { x: 900, y: 160 },
      { x: 900, y: 500 },
      { x: 1100, y: 500 },
      { x: 1100, y: 340 },
      { x: 1280, y: 340 }
    ],
    spawnPoint: { x: 0, y: 340 },
    exitPoint: { x: 1280, y: 340 },
    deployableAreas: [
      { x: 220, y: 200, width: 160, height: 280 },  // 西关深折第一阵脉口
      { x: 460, y: 200, width: 160, height: 260 },  // 中关隘口主战阵
      { x: 700, y: 200, width: 160, height: 260 },  // 东关深折决胜阵
      { x: 940, y: 220, width: 120, height: 240 }   // 帅营前收官防线
    ],
    terrainAreas: [
      { type: 'grass', area: { x: 0, y: 0, width: 1280, height: 720 } },
      { type: 'mountain', area: { x: 200, y: 44, width: 200, height: 88 } },
      { type: 'mountain', area: { x: 680, y: 44, width: 200, height: 88 } },
      { type: 'forest', area: { x: 24, y: 430, width: 126, height: 140 } }
    ],
    defaultTerrain: 'grass'
  },
  waves: EndlessModeManager.generateCampaign15Waves(
    'enemy_boss_caoren',
    'enemy_boss_dongzhuo',
    'enemy_boss_lvbu'
  ),
  rewards: {
    gold: 400,
    experience: 250
  },
  playerStartHealth: 20,
  playerStartCost: 20,
  playerMaxCost: 9999
}

export default level2Config