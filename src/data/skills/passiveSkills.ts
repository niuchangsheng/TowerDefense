import { SkillConfig } from '@/types'

/**
 * 被动技能配置
 * 被动技能在特定战斗条件下自动触发或提供机制型属性联动
 */
export const passiveSkills: SkillConfig[] = [
  {
    id: 'skill_passive_guanyu',
    name: '武圣',
    description: '普攻 20% 概率触发 80% 攻击木系横扫；击杀带【木·毒】或相生反应敌军时，【青龙偃月斩】冷却 -1s。',
    type: 'passive',
    effect: {
      type: 'damageArea',
      value: 30,
      attackMultiplier: 0.8,
      range: 120,
      target: 'area',
      element: 'wood'
    }
  },

  {
    id: 'skill_passive_zhangfei',
    name: '狂烈',
    description: '攻击半血以下或带【土·重】敌军增伤 25%；击退目标后附加 20% 易伤。',
    type: 'passive',
    effect: {
      type: 'buff',
      value: 25,
      target: 'self',
      element: 'earth'
    }
  },

  {
    id: 'skill_passive_zhaoyun',
    name: '龙胆',
    description: '攻速 +15%；每连击同一目标 3 次，第 4 击触发三连突刺（每次 50% 伤害并刷新【水·湿】）。',
    type: 'passive',
    effect: {
      type: 'buff',
      value: 15,
      target: 'self',
      element: 'water'
    }
  },

  {
    id: 'skill_passive_huangzhong',
    name: '百步穿杨',
    description: '目标越远伤害越高（至高 +35%）；攻击【火·灼】敌军暴击率 +25%。',
    type: 'passive',
    effect: {
      type: 'buff',
      value: 25,
      target: 'self',
      element: 'fire'
    }
  },

  {
    id: 'skill_passive_machao',
    name: '西凉骠骑',
    description: '攻速 +15%；每击杀 1 名敌军叠 1 层战意（攻击 +6%，最高 5 层共 +30%）。',
    type: 'passive',
    effect: {
      type: 'buff',
      value: 15,
      target: 'self',
      element: 'metal'
    }
  }
]

/**
 * 获取被动技能配置
 */
export function getPassiveSkill(id: string): SkillConfig | undefined {
  return passiveSkills.find(skill => skill.id === id)
}