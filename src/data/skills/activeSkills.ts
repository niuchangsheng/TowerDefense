import { SkillConfig } from '@/types'

/**
 * 主动技能配置
 * 主动技能需要手动或智能触发，有冷却时间
 * 遵循《三国五行塔防》核心准则：五虎上将五行大圆满（金木水火土），伤害依托攻击力百分比加成与五行连锁反应
 */
export const activeSkills: SkillConfig[] = [
  {
    id: 'skill_active_guanyu',
    name: '青龙偃月斩',
    description: '向前方挥出青龙刀气，造成 260% 木系范围伤害并挂【木·毒】；命中【水·湿】目标立即引爆【水生木·滋养】藤蔓定身。',
    type: 'active',
    effect: {
      type: 'damageArea',
      value: 100,
      attackMultiplier: 2.6,
      range: 220,
      target: 'area',
      element: 'wood',
      statusEffect: 'parasite',
      statusDuration: 4000
    },
    cooldown: 8000 // 冷却8秒
  },

  {
    id: 'skill_active_zhangfei',
    name: '当阳断桥喝',
    description: '震天怒吼造成 220% 土系范围伤害、击退并挂【土·重】削减反暴；命中【火·灼】目标立即引爆【火生土·熔岩】焦土。',
    type: 'active',
    effect: {
      type: 'damageArea',
      value: 80,
      attackMultiplier: 2.2,
      range: 180,
      target: 'area',
      element: 'earth',
      statusEffect: 'heavy',
      statusDuration: 4000,
      knockbackDistance: 40,
      stunDuration: 1500
    },
    cooldown: 10000 // 冷却10秒
  },

  {
    id: 'skill_active_zhaoyun',
    name: '惊鸿穿云',
    description: '银龙穿梭突刺至多 5 名敌军，各造成 180% 水系伤害并挂【水·湿】强减速；命中【金·裂】目标立即引爆【金生水·碎冰】。',
    type: 'active',
    effect: {
      type: 'damage',
      value: 50,
      attackMultiplier: 1.8,
      range: 260,
      target: 'enemy',
      maxTargets: 5,
      element: 'water',
      statusEffect: 'wet',
      statusDuration: 4000,
      slowRatio: 0.35
    },
    cooldown: 6000 // 冷却6秒
  },

  {
    id: 'skill_active_huangzhong',
    name: '赤焰落日箭',
    description: '倾泻漫天火雨造成 240% 火系范围伤害并挂【火·灼】；命中【木·毒】敌军立即引爆【木生火·燎原】连环火海。',
    type: 'active',
    effect: {
      type: 'damageArea',
      value: 90,
      attackMultiplier: 2.4,
      range: 220,
      target: 'area',
      element: 'fire',
      statusEffect: 'burn',
      statusDuration: 4000
    },
    cooldown: 8000 // 冷却8秒
  },

  {
    id: 'skill_active_machao',
    name: '神威破军突',
    description: '铁骑贯穿全场造成 280% 金系穿透伤害并挂【金·裂】破甲；命中【土·重】目标立即迸射【土生金·淬刃】三道飞刃。',
    type: 'active',
    effect: {
      type: 'damageArea',
      value: 110,
      attackMultiplier: 2.8,
      range: 240,
      target: 'area',
      element: 'metal',
      statusEffect: 'bleed',
      statusDuration: 4000
    },
    cooldown: 9000 // 冷却9秒
  }
]

/**
 * 获取主动技能配置
 */
export function getActiveSkill(id: string): SkillConfig | undefined {
  return activeSkills.find(skill => skill.id === id)
}