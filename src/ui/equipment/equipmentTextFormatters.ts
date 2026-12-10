import { getAffixPercentile, GEM_STAT_LABELS } from '@/data/equipment/gems'
import type { Gem, GemAffix } from '@/types'

export function formatCleanAffix(affix: GemAffix): string {
  const label = GEM_STAT_LABELS[affix.stat]
  const val = affix.isPercentage ? `+${(affix.value * 100).toFixed(1)}%` : `+${affix.value}`
  return `${label} ${val}`
}

export function getGemAveragePercentile(gem: Gem): number {
  if (!gem.affixes || gem.affixes.length === 0) return 0
  const total = gem.affixes.reduce((sum, af) => sum + getAffixPercentile(af), 0)
  return total / gem.affixes.length
}

export function extractForgeChips(raw: string): string[] {
  const clean = raw.replace(/\s+/g, '')
  const matches = clean.match(
    /【[金水木火土]·[裂湿毒灼重]】|【[金水木火土]生[金水木火土]·[^】]+】|(?:伤害(?:提升至|升至)?|额外造成|(?:范围|半径)扩大至?|立即缩短|击杀返还|暴击[率伤]?|暴伤|范围|攻速|冷却|定身|冰封|破甲(?:提升至)?|易伤|增伤|减速(?:提升至)?|流血真伤|削韧升至|削刚升至|内震伤升至)[+-]?\d+(?:\.\d+)?[%s秒层倍码]?/g
  )
  if (!matches) return []
  const uniq: string[] = []
  for (const m of matches) {
    const s = m.trim()
    if (s.length >= 3 && s.length <= 14 && /[\u4e00-\u9fa5]/.test(s) && !uniq.includes(s)) {
      uniq.push(s)
      if (uniq.length >= 3) break
    }
  }
  return uniq
}

/**
 * 提炼蒲元熔炉「2★ 同源共鸣 (Lv.5 巅峰)」双行完整摘要：
 * 按完整中文语义分句截断，杜绝半截数值（如「每秒附加3.0%」丢失主语）或行尾截字。
 */
export function formatForgeResonanceSummary(raw: string): string {
  const cleaned = raw
    .replace(/^Lv\.\d+\s*[^:：]+[:：]\s*/, '')
    .replace(/\n/g, ' ')
    .replace(/[（(][^）)]*保底极限[^）)]*[）)]/g, '')
    .replace(/[！!。]+$/, '')
    .trim()
  if (cleaned.length <= 38) return cleaned
  const clauses = cleaned
    .split(/[，,]/)
    .map((c) => c.trim())
    .filter(Boolean)
  let result = ''
  for (const clause of clauses) {
    const candidate = result ? `${result}，${clause}` : clause
    if (candidate.length <= 42 || !result) {
      result = candidate
    } else {
      break
    }
  }
  return result
}
