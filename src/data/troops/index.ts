import { TroopConfig, TroopType } from '@/types'

/**
 * 亲卫四营配置（限编 6 队 · 严格遵守 AGENTS.md §2 五行边界，不越界占用减速/破甲，各自承担不可替代的塔防战术职责）
 * - 枪兵（粮5 · 横扫）：前期低费稳线，56px 小范围横扫溅射清杂
 * - 刀兵（粮6 · 护主）：贴近五虎主将 120px 内触发【护主战意】+30%攻速/+35%伤害
 * - 弓兵（粮6 · 斩杀）：250px 先登远距狙击，对 <35% 残血敌军 +60% 斩杀补刀
 * - 骑兵（粮8 · 机动）：唯一战斗交火期可随时拖拽驰援换位的机动游骑，换位后 3s 冲锋 +45% 攻速
 */
export const troops: TroopConfig[] = [
  {
    id: 'troop_spearman',
    type: 'spearman',
    name: '枪兵',
    displayChar: '枪',
    weapon: 'spear',
    weaponChar: '枪',
    attackStyle: 'thrust',
    range: 'melee',
    terrainUnit: 'infantry',
    baseHealth: 110,
    baseAttack: 22,
    baseSpeed: 50,
    deploymentCost: 5,
    attackRange: 105,
    attackSpeed: 1.05,
    color: '#2c5368',
    roleTag: '横扫',
    description: '低费守口亲卫，命中对周围 56px 敌军造成 60% 横扫溅射清杂'
  },
  {
    id: 'troop_swordsman',
    type: 'swordsman',
    name: '刀兵',
    displayChar: '刀',
    weapon: 'blade',
    weaponChar: '刀',
    attackStyle: 'slash',
    range: 'melee',
    terrainUnit: 'infantry',
    baseHealth: 120,
    baseAttack: 26,
    baseSpeed: 55,
    deploymentCost: 6,
    attackRange: 100,
    attackSpeed: 1.15,
    color: '#785527',
    roleTag: '护主',
    description: '贴近五虎主将 120px 内激活【护主战意】：攻速 +30%、伤害 +35%'
  },
  {
    id: 'troop_archer',
    type: 'archer',
    name: '弓兵',
    displayChar: '弓',
    weapon: 'bow',
    weaponChar: '弓',
    attackStyle: 'bow',
    range: 'ranged',
    terrainUnit: 'archer',
    baseHealth: 90,
    baseAttack: 24,
    baseSpeed: 45,
    deploymentCost: 6,
    attackRange: 250,
    attackSpeed: 0.95,
    color: '#346342',
    roleTag: '斩杀',
    description: '250px 先登远程狙击，对生命低于 35% 的残血目标造成 +60% 斩杀补刀'
  },
  {
    id: 'troop_cavalry',
    type: 'cavalry',
    name: '骑兵',
    displayChar: '骑',
    weapon: 'spear',
    weaponChar: '枪',
    attackStyle: 'thrust',
    range: 'melee',
    terrainUnit: 'cavalry',
    baseHealth: 130,
    baseAttack: 28,
    baseSpeed: 90,
    deploymentCost: 8,
    attackRange: 112,
    attackSpeed: 1.25,
    color: '#8e2d24',
    roleTag: '机动',
    description: '唯一可在战斗交火期自由拖拽换位的游骑，每次驰援换位后 3s 攻速 +45%'
  }
]

/**
 * 兵种索引（按 id 查找）
 */
export const troopConfigs: Map<string, TroopConfig> = new Map(
  troops.map((t) => [t.id, t] as [string, TroopConfig])
)

/**
 * 根据 id 获取兵种配置
 */
export function getTroopConfig(id: string): TroopConfig | undefined {
  return troopConfigs.get(id)
}

/**
 * 根据兵种类型获取兵种配置
 */
export function getTroopByType(type: TroopType): TroopConfig | undefined {
  return troops.find((t) => t.type === type)
}
