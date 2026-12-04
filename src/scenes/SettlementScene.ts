import Phaser from 'phaser'
import { BattleResult, Rarity, WuXing } from '@/types'
import { SaveManager } from '@/core/save/SaveManager'
import { EquipmentManager } from '@/core/equipment/EquipmentManager'
import { EndlessModeManager } from '@/core/level/EndlessModeManager'
import { getHeroConfig } from '@/data/heroes'
import { getBattlefieldMapMeta, BattlefieldLoreMeta } from '@/data/levels'
import { artifacts, getWeaponsByRarity } from '@/data/equipment'
import { getGemName } from '@/data/equipment/gems'
import { WUXING_PALETTE } from '@/data/mechanics'
import { GemIconRenderer } from '@/rendering/GemIconRenderer'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  INK_RARITY,
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  createInkButton
} from '@/ui/InkTheme'

/**
 * 结算奖励数据
 */
interface SettlementReward {
  gold: number
  experience: number
  equipment: { id: string; name: string; rarity: Rarity }[]
  gems: { wuXing: string; level: number }[]
  soulStones: { heroId: string; heroName: string; amount: number }[]
  divineMaterial?: {
    id: string
    name: string
    weaponId?: string
    weaponName: string
    heroName: string
    wuXing?: WuXing
  }
}

interface RewardDisplayRow {
  kind: 'gold' | 'equip' | 'gem' | 'soul'
  tag: string
  name: string
  sub?: string
  qty: string
  accent: number
  hex: string
  fill: number
  gemIconKey?: string
  sealChar: string
}

/**
 * 【战局结算】场景（宋明水墨长卷典藏版 · V3 极简决策化）
 * - 统一 1148px 留白双栏版心 + 动态山水长卷，彻底零 Emoji
 * - 胜利 / 百战无尽 / 折戟战败三态均配 4/3 宫格大数字 KPI 考绩 + 参战诸将双色（直伤/相生）战功复盘
 * - 宿命主材必掉独立高光展卡（含神兵缩略图 + 直达蒲元熔炉），战利品配真实灵石图标与大号数量印章
 * - 战败页结合当前古战场主帅弱点给出针对性破局兵法 + 一键整备养成闭环
 */
export default class SettlementScene extends Phaser.Scene {
  private static readonly CONTENT_W = 1148
  private static readonly LEFT_W = 590
  private static readonly COL_GAP = 16
  private static readonly RIGHT_W = 542 // 590 + 16 + 542 = 1148

  private battleResult!: BattleResult
  private rewards!: SettlementReward
  private saveManager: SaveManager
  private shanshuiBg: ShanshuiShaderHandle | null = null

  constructor() {
    super({ key: 'SettlementScene' })
    this.saveManager = SaveManager.getInstance()
  }

  init(data?: { battleResult?: BattleResult }): void {
    this.battleResult = data?.battleResult ?? {
      levelId: 'chapter1_level1',
      isVictory: false,
      elapsedTime: 0,
      remainingHealth: 0,
      wavesCompleted: 0,
      deployedHeroIds: [],
      rewards: {
        soulStones: [],
        equipment: [],
        gems: [],
        gold: 0,
        experience: 0
      }
    }
    this.rewards = this.calculateRewards()
  }

  private calculateRewards(): SettlementReward {
    const isEndless = Boolean(
      this.battleResult.stats?.isEndless || this.battleResult.levelId.includes('endless')
    )
    const mapMeta = getBattlefieldMapMeta(this.battleResult.levelId)

    if (isEndless) {
      const waves = this.battleResult.wavesCompleted || 0
      const gold = waves * 60 + Math.floor(waves * waves * 1.5)
      const experience = waves * 35 + Math.floor(waves * waves)

      const endlessRewards: SettlementReward = {
        gold,
        experience,
        equipment: [],
        gems: [],
        soulStones: [],
        divineMaterial: mapMeta
          ? {
              id: mapMeta.divineMaterialId,
              name: mapMeta.divineMaterialName,
              weaponId: mapMeta.targetArtifactId,
              weaponName: mapMeta.exclusiveWeaponName,
              heroName: mapMeta.targetHeroName,
              wuXing: mapMeta.guardianBossElement
            }
          : undefined
      }

      // 每 5 波获 1 件装备（高波次掉落高阶）
      const equipCount = Math.floor(waves / 5)
      for (let i = 0; i < equipCount; i++) {
        let rarity: Rarity = 'common'
        const roll = Math.random() + waves * 0.01
        if (roll > 1.3) rarity = 'legendary'
        else if (roll > 1.0) rarity = 'epic'
        else if (roll > 0.6) rarity = 'rare'
        const pool = this.getEquipmentPool(rarity)
        if (pool.length > 0) {
          const eq = pool[Math.floor(Math.random() * pool.length)]
          endlessRewards.equipment.push(eq)
        }
      }

      // 每 4 波获 1 颗宝石（70% 顺天本命五行 / 30% 异行奇石）
      const gemCount = Math.max(1, Math.floor(waves / 4))
      const wuXings: WuXing[] = ['metal', 'wood', 'water', 'fire', 'earth']
      for (let i = 0; i < gemCount; i++) {
        const useTargetElement = mapMeta && Math.random() < 0.7
        const gemWuXing = useTargetElement
          ? mapMeta.guardianBossElement
          : wuXings[Math.floor(Math.random() * wuXings.length)]
        let maxLvl = 1
        if (waves >= 25) maxLvl = 3
        else if (waves >= 12) maxLvl = 2
        const gemLevel = Math.min(3, Math.ceil(Math.random() * maxLvl))
        endlessRewards.gems.push({ wuXing: gemWuXing, level: gemLevel })
      }

      // 每 5 波获本图对应武将将魂（定向刷取，无废品）
      const heroStoneCount = Math.max(1, Math.floor(waves / 5))
      const targetHeroId = mapMeta ? mapMeta.targetHeroId : 'hero_guanyu'
      const heroConfig = getHeroConfig(targetHeroId)
      if (heroConfig) {
        endlessRewards.soulStones.push({
          heroId: targetHeroId,
          heroName: heroConfig.name,
          amount: heroStoneCount
        })
      }

      return endlessRewards
    }

    const baseRewards = this.battleResult.rewards

    const rewards: SettlementReward = {
      gold: baseRewards.gold || 0,
      experience: baseRewards.experience || 0,
      equipment: [],
      gems: [],
      soulStones: []
    }

    // 70% 顺天本命五行 / 30% 异行奇石掉落规则
    if (this.battleResult.isVictory || Math.random() < 0.5) {
      const wuXings: WuXing[] = ['metal', 'wood', 'water', 'fire', 'earth']
      const useTargetElement = mapMeta && Math.random() < 0.7
      const gemWuXing = useTargetElement
        ? mapMeta.guardianBossElement
        : wuXings[Math.floor(Math.random() * wuXings.length)]
      const gemLevel = this.battleResult.isVictory ? 2 : 1
      rewards.gems.push({ wuXing: gemWuXing, level: gemLevel })
    }

    // 通关 15 波战役：100% 必掉本卷镇守统帅对应的【宿命神兵主材】与【专属将魂】
    if (this.battleResult.isVictory) {
      if (mapMeta) {
        rewards.divineMaterial = {
          id: mapMeta.divineMaterialId,
          name: mapMeta.divineMaterialName,
          weaponId: mapMeta.targetArtifactId,
          weaponName: mapMeta.exclusiveWeaponName,
          heroName: mapMeta.targetHeroName,
          wuXing: mapMeta.guardianBossElement
        }
        rewards.soulStones.push({
          heroId: mapMeta.targetHeroId,
          heroName: mapMeta.targetHeroName,
          amount: 1
        })
      } else {
        const heroes = ['hero_guanyu', 'hero_huangzhong', 'hero_zhangfei', 'hero_machao', 'hero_zhaoyun']
        const heroId = heroes[Math.floor(Math.random() * heroes.length)]
        const heroConfig = getHeroConfig(heroId)
        if (heroConfig) {
          rewards.soulStones.push({
            heroId,
            heroName: heroConfig.name,
            amount: 1
          })
        }
      }
    }

    // 根据剩余生命加成金币
    const healthBonus = Math.floor(rewards.gold * (this.battleResult.remainingHealth / 20) * 0.5)
    rewards.gold += healthBonus

    return rewards
  }

  private getEquipmentPool(rarity: Rarity): { id: string; name: string; rarity: Rarity }[] {
    return getWeaponsByRarity(rarity).map((w) => ({ id: w.id, name: w.name, rarity: w.rarity }))
  }

  private isLastLevelOfChapter(): boolean {
    return this.battleResult.levelId.includes('_level5')
  }

  private getNextLevelId(): string | null {
    if (this.isLastLevelOfChapter()) return null
    const parts = this.battleResult.levelId.split('_')
    const chapter = parts[0]
    const levelNum = parseInt(parts[1].replace('level', ''), 10)
    return `${chapter}_level${levelNum + 1}`
  }

  private formatTime(ms: number): string {
    const totalSeconds = Math.floor(ms / 1000)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
  }

  private calculateStars(): number {
    if (!this.battleResult.isVictory) return 0
    if (this.battleResult.remainingHealth >= 15) return 3
    if (this.battleResult.remainingHealth >= 8) return 2
    return 1
  }

  create(): void {
    SoundFX.unlock()
    GemIconRenderer.init(this)
    this.events.once('shutdown', () => {
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
    })

    const width = this.cameras.main.width
    const leftX = Math.round((width - SettlementScene.CONTENT_W) / 2) // 66
    const rightX = leftX + SettlementScene.LEFT_W + SettlementScene.COL_GAP // 672
    const bodyY = 112
    const bodyH = 504

    // 1. 宋明山水宣纸长卷底景
    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2042,
      includeAccents: true
    })

    const isEndless = Boolean(
      this.battleResult.stats?.isEndless || this.battleResult.levelId.includes('endless')
    )
    const isVictory = Boolean(this.battleResult.isVictory)
    const mapMeta = getBattlefieldMapMeta(this.battleResult.levelId)

    // 2. 统一宋明卷首题眉（三态：百战无尽 / 战役凯旋 / 折戟复盘）
    this.createScrollHeader(width, isEndless, isVictory, mapMeta)

    // 3. 左右 1148px 黄金双栏主区
    if (isEndless) {
      this.createKpiRow(leftX, bodyY, SettlementScene.LEFT_W, 104, 'endless')
      this.createHeroCombatPanel(leftX, bodyY + 116, SettlementScene.LEFT_W, bodyH - 116)
      this.createRewardsPanel(rightX, bodyY, SettlementScene.RIGHT_W, bodyH, true, mapMeta)
    } else if (isVictory) {
      this.createKpiRow(leftX, bodyY, SettlementScene.LEFT_W, 104, 'victory')
      this.createHeroCombatPanel(leftX, bodyY + 116, SettlementScene.LEFT_W, bodyH - 116)
      this.createRewardsPanel(rightX, bodyY, SettlementScene.RIGHT_W, bodyH, false, mapMeta)
    } else {
      this.createKpiRow(leftX, bodyY, SettlementScene.LEFT_W, 104, 'defeat')
      this.createHeroCombatPanel(leftX, bodyY + 116, SettlementScene.LEFT_W, bodyH - 116)
      this.createDefeatTacticsAndLootPanel(rightX, bodyY, SettlementScene.RIGHT_W, bodyH, mapMeta)
    }

    // 4. 自动持久化奖励与进度
    this.saveRewards()

    // 5. 底部对称主次操作栏
    this.createButtons()
  }

  /**
   * 顶部宋明方印卷首（动态严格居中 + 副题胶囊）
   */
  private createScrollHeader(
    width: number,
    isEndless: boolean,
    isVictory: boolean,
    mapMeta?: BattlefieldLoreMeta
  ): void {
    const cx = Math.round(width / 2)
    const titleY = 38
    const waves = this.battleResult.wavesCompleted || 0
    const beacon = EndlessModeManager.getBeaconTierInfo(waves)
    const stars = this.calculateStars()

    const sealChar = isEndless ? '烽' : isVictory ? '捷' : '戟'
    const sealColor = isEndless || isVictory ? InkColor.cinnabar : InkColor.inkStrong
    const mainTitle = isEndless
      ? '百战无尽 · 烽火结算'
      : isVictory
        ? '大捷 · 战役凯旋'
        : '折戟 · 战局复盘'

    const titleTxt = inkText(this, 0, titleY, mainTitle, {
      size: 30,
      variant: 'calligraphy',
      color: isEndless || isVictory ? InkText.cinnabar : '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    // 计算居中组合宽度：方印(34) + 间距(12) + 主标题 + 可选徽章
    const extraW =
      isEndless && this.battleResult.stats?.isNewRecord
        ? 90
        : !isEndless && isVictory
          ? 86
          : 0
    const totalHeaderW = 34 + 12 + titleTxt.width + (extraW > 0 ? 14 + extraW : 0)
    const startX = Math.round(cx - totalHeaderW / 2)

    const hG = this.add.graphics()
    hG.fillStyle(sealColor, 0.96)
    hG.fillRoundedRect(startX, titleY - 17, 34, 34, 5)
    hG.lineStyle(1, 0xf8f3e6, 0.68)
    hG.strokeRoundedRect(startX + 3, titleY - 14, 28, 28, 3)

    // 卷首底部分隔细墨线与中菱纹
    hG.lineStyle(1, InkColor.inkFaint, 0.28)
    hG.lineBetween(66, 98, width - 66, 98)
    hG.fillStyle(0xa0782f, 0.85)
    hG.fillPoints(
      [
        new Phaser.Geom.Point(cx, 94),
        new Phaser.Geom.Point(cx + 4, 98),
        new Phaser.Geom.Point(cx, 102),
        new Phaser.Geom.Point(cx - 4, 98)
      ],
      true
    )

    inkText(this, startX + 17, titleY, sealChar, {
      size: 18,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    titleTxt.setX(startX + 46)

    // 右侧亮点印章（三星评定 / 百战新篇）
    const extraX = Math.round(startX + 46 + titleTxt.width + 14)
    if (isEndless && this.battleResult.stats?.isNewRecord) {
      hG.fillStyle(InkColor.cinnabar, 0.96)
      hG.fillRoundedRect(extraX, titleY - 12, 84, 24, 4)
      hG.lineStyle(0.9, 0xf8f3e6, 0.65)
      hG.strokeRoundedRect(extraX + 2, titleY - 10, 80, 20, 3)
      inkText(this, extraX + 42, titleY, '百战新篇', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    } else if (!isEndless && isVictory) {
      hG.fillStyle(0xf4ecd8, 0.96)
      hG.fillRoundedRect(extraX, titleY - 13, 82, 26, 4)
      hG.lineStyle(1, 0xa0782f, 0.65)
      hG.strokeRoundedRect(extraX, titleY - 13, 82, 26, 4)
      inkText(this, extraX + 41, titleY, `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`, {
        size: 16,
        color: '#9c6214',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    }

    // 副标题信息带
    const mapLabel = mapMeta
      ? `${mapMeta.scrollTitle} · ${mapMeta.guardianBossName}`
      : this.battleResult.levelId
    const minRollPct = Math.round(beacon.gemMinRollPercentile * 100)
    const subStr = isEndless
      ? `${mapLabel}   ｜   止步第 ${waves} 波 · 境界【${beacon.title}】 · 灵石保底 +${minRollPct}%`
      : isVictory
        ? `${mapLabel}   ｜   十五波守关统帅已伏诛 · 全军按功封赏`
        : `${mapLabel}   ｜   止步第 ${waves} / 15 波 · 复盘战功与五行对策后再图大业`

    inkText(this, cx, 76, subStr, {
      size: 13,
      color: '#484236',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  }

  /**
   * 左栏顶部：大数字 KPI 考绩卡片行（结论数字前置，0.3 秒扫清全局表现）
   */
  private createKpiRow(
    x: number,
    y: number,
    w: number,
    h: number,
    mode: 'victory' | 'endless' | 'defeat'
  ): void {
    const stats = this.battleResult.stats
    const waves = this.battleResult.wavesCompleted || 0
    const timeStr = this.formatTime(this.battleResult.elapsedTime)
    const stars = this.calculateStars()

    let tiles: Array<{ label: string; value: string; sub: string; accent: number; hex: string }>
    if (mode === 'endless') {
      const record = this.saveManager.getEndlessRecord()
      const bestWave = Math.max(record?.highestWave ?? 0, stats?.highestWave ?? waves)
      const beacon = EndlessModeManager.getBeaconTierInfo(waves)
      tiles = [
        {
          label: '止步波次',
          value: `第 ${waves} 波`,
          sub: beacon.title,
          accent: InkColor.cinnabar,
          hex: InkText.cinnabar
        },
        {
          label: '斩敌总数',
          value: `${stats?.totalKills ?? 0}`,
          sub: `精英 ${stats?.eliteKills ?? 0} 名`,
          accent: 0x3b6b38,
          hex: '#2c5929'
        },
        {
          label: '降服统帅',
          value: `${stats?.bossKills ?? 0} 尊`,
          sub: `耗时 ${timeStr}`,
          accent: 0x295b7a,
          hex: '#1d4663'
        },
        {
          label: '百战纪录',
          value: `第 ${bestWave} 波`,
          sub: stats?.isNewRecord ? '刷新历史新高' : '历史最高波次',
          accent: 0x8f6b18,
          hex: '#78520e'
        }
      ]
    } else if (mode === 'victory') {
      const starDesc = stars === 3 ? '完美守御' : stars === 2 ? '稳健破敌' : '险胜过关'
      tiles = [
        {
          label: '破阵波次',
          value: `${waves} / 15`,
          sub: '战役全通',
          accent: 0x3b6b38,
          hex: '#2c5929'
        },
        {
          label: '帅营防务',
          value: `${this.battleResult.remainingHealth} / 20`,
          sub: this.battleResult.remainingHealth >= 15 ? '满星防线' : '防线受损',
          accent: InkColor.cinnabar,
          hex: InkText.cinnabar
        },
        {
          label: '历战耗时',
          value: timeStr,
          sub: `斩敌 ${stats?.totalKills ?? 0} 众`,
          accent: 0x295b7a,
          hex: '#1d4663'
        },
        {
          label: '战勋评定',
          value: `${stars} 星大捷`,
          sub: starDesc,
          accent: 0x8f6b18,
          hex: '#78520e'
        }
      ]
    } else {
      tiles = [
        {
          label: '推进波次',
          value: `第 ${waves} / 15 波`,
          sub: waves >= 11 ? '已近关底决战' : waves >= 6 ? '中军交锋阶段' : '先锋遭遇阶段',
          accent: InkColor.cinnabar,
          hex: InkText.cinnabar
        },
        {
          label: '斩敌总数',
          value: `${stats?.totalKills ?? 0} 众`,
          sub: `精英 ${stats?.eliteKills ?? 0} · 统帅 ${stats?.bossKills ?? 0}`,
          accent: 0x295b7a,
          hex: '#1d4663'
        },
        {
          label: '历战耗时',
          value: timeStr,
          sub: `每人获 +${this.rewards.experience} 功勋`,
          accent: 0x8f6b18,
          hex: '#78520e'
        }
      ]
    }

    const gap = 10
    const tileW = Math.floor((w - gap * (tiles.length - 1)) / tiles.length)

    tiles.forEach((t, idx) => {
      const tx = x + idx * (tileW + gap)
      const cx = Math.round(tx + tileW / 2)
      const g = this.add.graphics()
      g.fillStyle(0xfcf9f2, 0.98)
      g.fillRoundedRect(tx, y, tileW, h, 6)
      g.lineStyle(1.1, t.accent, 0.5)
      g.strokeRoundedRect(tx, y, tileW, h, 6)
      g.fillStyle(t.accent, 0.94)
      g.fillRoundedRect(tx, y, tileW, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })

      inkText(this, cx, y + 23, t.label, {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      inkText(this, cx, y + 54, t.value, {
        size: 20,
        color: t.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      inkText(this, cx, y + 84, t.sub, {
        size: 12,
        color: '#484236',
        bold: false,
        originX: 0.5,
        originY: 0.5
      })
    })
  }

  /**
   * 左栏下方：参战诸将双色战功榜（直伤深墨 + 相生五行矿物色 + 魁首印 + 实景立绘缩略图）
   */
  private createHeroCombatPanel(x: number, y: number, w: number, h: number): void {
    const shell = this.add.graphics()
    shell.fillStyle(0xfcf9f2, 0.97)
    shell.fillRoundedRect(x, y, w, h, 6)
    shell.lineStyle(1.2, InkColor.inkFaint, 0.48)
    shell.strokeRoundedRect(x, y, w, h, 6)
    shell.fillStyle(InkColor.inkStrong, 0.9)
    shell.fillRoundedRect(x, y, w, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
    drawCornerBrackets(shell, x + 6, y + 6, w - 12, h - 12, 8, InkColor.inkFaint, 0.25)

    // 标题与双色图例
    inkText(this, x + 18, y + 24, '◆ 参战诸将战功榜', {
      size: 14,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    // 右侧直观色块图例
    const legG = this.add.graphics()
    legG.fillStyle(InkColor.inkStrong, 0.92)
    legG.fillRoundedRect(x + w - 190, y + 19, 10, 10, 2)
    legG.fillStyle(InkColor.cinnabar, 0.92)
    legG.fillRoundedRect(x + w - 128, y + 19, 10, 10, 2)
    inkText(this, x + w - 176, y + 24, '直伤', {
      size: 12,
      color: '#383228',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    inkText(this, x + w - 114, y + 24, '相生共鸣', {
      size: 12,
      color: '#383228',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    shell.lineStyle(1, InkColor.inkFaint, 0.22)
    shell.lineBetween(x + 16, y + 42, x + w - 16, y + 42)

    const deployedHeroIds = this.battleResult.deployedHeroIds || []
    if (deployedHeroIds.length === 0) {
      inkText(this, Math.round(x + w / 2), Math.round(y + h / 2), '此役未派遣将领出阵', {
        size: 14,
        color: '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      return
    }

    const rawStats = this.battleResult.stats?.heroStats || []
    const statMap = new Map(rawStats.map((s) => [s.heroId, s]))

    const rows = deployedHeroIds
      .map((heroId) => {
        const cfg = getHeroConfig(heroId)
        const st = statMap.get(heroId)
        return {
          heroId,
          heroConfig: cfg,
          directDamage: st?.directDamage ?? 0,
          reactionDamage: st?.reactionDamage ?? 0,
          totalDamage: st?.totalDamage ?? 0,
          reactionCount: st?.reactionCount ?? 0,
          aegisBrokenGrids: st?.aegisBrokenGrids ?? 0
        }
      })
      .filter((r) => Boolean(r.heroConfig))
      .sort((a, b) => b.totalDamage - a.totalDamage)

    const teamTotalDmg = Math.max(1, rows.reduce((sum, r) => sum + r.totalDamage, 0))
    const formatDmg = (v: number): string => {
      if (v >= 10000) return `${(v / 10000).toFixed(1)}万`
      if (v >= 1000) return `${(v / 1000).toFixed(1)}k`
      return `${Math.round(v)}`
    }

    const rowH = 58
    const rowGap = 8
    const startY = y + 52
    const expPerHero = this.rewards.experience

    rows.slice(0, 5).forEach((item, idx) => {
      const heroConfig = item.heroConfig!
      const pal = WUXING_PALETTE[heroConfig.wuXing]
      const isMvp = idx === 0 && item.totalDamage > 0
      const ry = startY + idx * (rowH + rowGap)
      const rx = x + 16
      const rw = w - 32

      const rG = this.add.graphics()
      rG.fillStyle(isMvp ? 0xfffaf2 : 0xf6f2e8, 0.98)
      rG.fillRoundedRect(rx, ry, rw, rowH, 5)
      rG.lineStyle(isMvp ? 1.4 : 1, isMvp ? InkColor.cinnabar : pal.border, isMvp ? 0.85 : 0.42)
      rG.strokeRoundedRect(rx, ry, rw, rowH, 5)
      rG.fillStyle(isMvp ? InkColor.cinnabar : pal.color, 0.94)
      rG.fillRoundedRect(rx, ry, 4, rowH, { tl: 5, bl: 5, tr: 0, br: 0 })

      // 武将立绘缩略框（40×40）
      const avX = rx + 12
      const avY = ry + 9
      rG.fillStyle(0x26211b, 0.92)
      rG.fillRoundedRect(avX, avY, 40, 40, 5)
      rG.lineStyle(1, isMvp ? InkColor.cinnabar : pal.border, 0.72)
      rG.strokeRoundedRect(avX, avY, 40, 40, 5)

      if (this.textures.exists(heroConfig.id)) {
        this.add.image(avX + 20, avY + 20, heroConfig.id).setDisplaySize(36, 36)
      } else if (this.textures.exists(`ink_${heroConfig.id}`)) {
        this.add.image(avX + 20, avY + 20, `ink_${heroConfig.id}`).setDisplaySize(34, 34)
      } else {
        inkText(this, avX + 20, avY + 20, pal.char, {
          size: 16,
          variant: 'calligraphy',
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      }

      // Row 1: 姓名 + 五行印 + 魁首印 ｜ 右侧分胶囊指标（总伤占比 + 相生次数 + 功勋）
      const textL = rx + 62
      const r1Y = ry + 19

      const nameTxt = inkText(this, textL, r1Y, heroConfig.name, {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })

      let leftCur = Math.round(textL + nameTxt.width + 8)
      const wxG = this.add.graphics()
      wxG.fillStyle(pal.fill, 0.95)
      wxG.fillRoundedRect(leftCur, r1Y - 9, 20, 18, 3)
      wxG.lineStyle(0.9, pal.border, 0.55)
      wxG.strokeRoundedRect(leftCur, r1Y - 9, 20, 18, 3)
      inkText(this, leftCur + 10, r1Y, pal.char, {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      leftCur += 26

      if (isMvp) {
        const mG = this.add.graphics()
        mG.fillStyle(InkColor.cinnabar, 0.96)
        mG.fillRoundedRect(leftCur, r1Y - 9, 36, 18, 3)
        inkText(this, leftCur + 18, r1Y, '魁首', {
          size: 12,
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      }

      // 右侧自右向左排布功勋胶囊 + 相生次数 + 总伤占比（先建底图后建文字，严防遮挡）
      let rightCur = rx + rw - 12
      if (expPerHero > 0) {
        const eG = this.add.graphics()
        const expT = inkText(this, 0, r1Y, `+${expPerHero} 功勋`, {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const ew = Math.round(expT.width + 12)
        expT.setX(Math.round(rightCur - ew / 2))
        eG.fillStyle(0xf4ecd8, 0.96)
        eG.fillRoundedRect(rightCur - ew, r1Y - 9, ew, 18, 3)
        eG.lineStyle(0.8, 0xa0782f, 0.45)
        eG.strokeRoundedRect(rightCur - ew, r1Y - 9, ew, 18, 3)
        rightCur -= ew + 8
      }

      if (item.reactionCount > 0) {
        const rxG = this.add.graphics()
        const rxT = inkText(this, 0, r1Y, `相生 ×${item.reactionCount}`, {
          size: 12,
          color: pal.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const rxw = Math.round(rxT.width + 12)
        rxT.setX(Math.round(rightCur - rxw / 2))
        rxG.fillStyle(pal.fill, 0.94)
        rxG.fillRoundedRect(rightCur - rxw, r1Y - 9, rxw, 18, 3)
        rxG.lineStyle(0.8, pal.border, 0.45)
        rxG.strokeRoundedRect(rightCur - rxw, r1Y - 9, rxw, 18, 3)
        rightCur -= rxw + 8
      }

      if (item.totalDamage > 0) {
        const sharePct = Math.round((item.totalDamage / teamTotalDmg) * 100)
        inkText(this, rightCur, r1Y, `${formatDmg(item.totalDamage)} (${sharePct}%)`, {
          size: 13,
          color: isMvp ? InkText.cinnabar : '#1f1b16',
          bold: true,
          originX: 1,
          originY: 0.5
        })
      }

      // Row 2: 双色伤害条（直伤深墨 + 相生五行色）
      const barX = textL
      const barY = ry + 39
      const barW = rw - 74
      const barH = 8

      const barG = this.add.graphics()
      barG.fillStyle(0xe7e0d0, 0.95)
      barG.fillRoundedRect(barX, barY, barW, barH, 4)

      if (item.totalDamage > 0) {
        const totalRatio = Math.min(1, item.totalDamage / teamTotalDmg)
        const fillW = Math.max(8, Math.round(barW * totalRatio))
        const directRatio = item.directDamage / item.totalDamage
        const directW = Math.round(fillW * directRatio)
        const rxW = Math.max(0, fillW - directW)

        if (directW > 0) {
          barG.fillStyle(InkColor.inkStrong, 0.88)
          barG.fillRoundedRect(barX, barY, directW, barH, rxW > 0 ? { tl: 4, bl: 4, tr: 0, br: 0 } : 4)
        }
        if (rxW > 0) {
          barG.fillStyle(pal.color, 0.96)
          barG.fillRoundedRect(
            barX + directW,
            barY,
            rxW,
            barH,
            directW > 0 ? { tl: 0, bl: 0, tr: 4, br: 4 } : 4
          )
        }
      }
    })
  }

  /**
   * 汇总标准奖励条（零 Emoji、附真实灵石图标键与色系）
   */
  private getGroupedRewardRows(): RewardDisplayRow[] {
    const rows: RewardDisplayRow[] = []

    if (this.rewards.gold > 0) {
      rows.push({
        kind: 'gold',
        tag: '军饷',
        name: '军饷铜钱',
        sub: '用于招募整备与工坊铸炼',
        qty: `×${this.rewards.gold}`,
        accent: 0x8f6b18,
        hex: '#78520e',
        fill: 0xf4ecd8,
        sealChar: '饷'
      })
    }

    if (this.rewards.soulStones.length > 0) {
      const groupedStones = new Map<string, { heroName: string; amount: number }>()
      for (const stone of this.rewards.soulStones) {
        const existing = groupedStones.get(stone.heroId)
        if (existing) existing.amount += stone.amount
        else groupedStones.set(stone.heroId, { heroName: stone.heroName, amount: stone.amount })
      }
      for (const item of groupedStones.values()) {
        rows.push({
          kind: 'soul',
          tag: '将魂',
          name: `${item.heroName}专属将魂`,
          sub: '点亮北斗命星，解锁同源槽与特质',
          qty: `×${item.amount}`,
          accent: 0x6b4c7a,
          hex: '#4f3566',
          fill: 0xede7f0,
          sealChar: '魂'
        })
      }
    }

    if (this.rewards.gems.length > 0) {
      const minRollPct = Math.round(
        EndlessModeManager.getGemMinRollPercentile(this.battleResult.wavesCompleted || 0) * 100
      )
      const groupedGems = new Map<string, { wuXing: WuXing; level: number; count: number }>()
      for (const gem of this.rewards.gems) {
        const key = `${gem.wuXing}_${gem.level}`
        const existing = groupedGems.get(key)
        if (existing) existing.count += 1
        else groupedGems.set(key, { wuXing: gem.wuXing as WuXing, level: gem.level, count: 1 })
      }
      for (const item of groupedGems.values()) {
        const pal = WUXING_PALETTE[item.wuXing]
        const gemName = getGemName({ id: '', wuXing: item.wuXing, level: item.level })
        rows.push({
          kind: 'gem',
          tag: `${pal.char}石`,
          name: `Lv.${item.level} ${gemName}`,
          sub: minRollPct > 0 ? `无尽保底词条分位 ≥ ${minRollPct}%` : `${pal.char}系五行灵石`,
          qty: `×${item.count}`,
          accent: pal.color,
          hex: pal.hex,
          fill: pal.fill,
          gemIconKey: `gem_icon_${item.wuXing}_${item.level}`,
          sealChar: pal.char
        })
      }
    }

    if (this.rewards.equipment.length > 0) {
      const groupedEquip = new Map<string, { name: string; rarity: Rarity; count: number }>()
      for (const equip of this.rewards.equipment) {
        const existing = groupedEquip.get(equip.id)
        if (existing) existing.count += 1
        else groupedEquip.set(equip.id, { name: equip.name, rarity: equip.rarity, count: 1 })
      }
      for (const item of groupedEquip.values()) {
        const rStyle = INK_RARITY[item.rarity]
        rows.push({
          kind: 'equip',
          tag: '兵械',
          name: item.name,
          sub: '可佩带过渡或在蒲元熔炉熔炼玄铁',
          qty: `×${item.count}`,
          accent: rStyle?.border ?? InkColor.ink,
          hex: rStyle?.text ?? '#1f1b16',
          fill: 0xf4efe4,
          sealChar: '兵'
        })
      }
    }

    return rows
  }

  /**
   * 右栏（胜利 / 百战无尽）：凯旋战利封赏台
   * - 顶部独立高光展卡展示「宿命神兵主材必掉」（含目标兵器缩略图 + 去蒲元熔炉直达钮）
   * - 下方明宣战利品行（配真实灵石图标 + 大号数量）+ 底部一键养成闭环条
   */
  private createRewardsPanel(
    x: number,
    y: number,
    w: number,
    h: number,
    isEndless: boolean,
    _mapMeta?: BattlefieldLoreMeta
  ): void {
    const shell = this.add.graphics()
    shell.fillStyle(0xfcf9f2, 0.97)
    shell.fillRoundedRect(x, y, w, h, 6)
    shell.lineStyle(1.3, 0xa0782f, 0.65)
    shell.strokeRoundedRect(x, y, w, h, 6)
    shell.fillStyle(InkColor.cinnabar, 0.94)
    shell.fillRoundedRect(x, y, w, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
    drawCornerBrackets(shell, x + 6, y + 6, w - 12, h - 12, 8, 0xa0782f, 0.3)

    inkText(this, x + 18, y + 24, isEndless ? '◆ 百战无尽丰赏' : '◆ 凯旋战利封赏', {
      size: 15,
      color: '#78520e',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    // 右上朱砂犒赏印
    const sG = this.add.graphics()
    sG.fillStyle(InkColor.cinnabar, 0.95)
    sG.fillRoundedRect(x + w - 58, y + 14, 42, 20, 4)
    inkText(this, x + w - 37, y + 24, '犒赏', {
      size: 12,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    shell.lineStyle(1, InkColor.inkFaint, 0.22)
    shell.lineBetween(x + 16, y + 42, x + w - 16, y + 42)

    let curY = y + 54

    // 1. 宿命神兵主材独立高光卡
    if (this.rewards.divineMaterial) {
      const dm = this.rewards.divineMaterial
      const pal = dm.wuXing ? WUXING_PALETTE[dm.wuXing] : WUXING_PALETTE.wood
      const cardH = 74
      const cx = x + 16
      const cw = w - 32

      const dG = this.add.graphics()
      dG.fillStyle(0xfffaf0, 0.99)
      dG.fillRoundedRect(cx, curY, cw, cardH, 6)
      dG.lineStyle(1.5, InkColor.cinnabar, 0.82)
      dG.strokeRoundedRect(cx, curY, cw, cardH, 6)
      dG.fillStyle(InkColor.cinnabar, 0.95)
      dG.fillRoundedRect(cx, curY, 4, cardH, { tl: 6, bl: 6, tr: 0, br: 0 })

      // 目标神兵缩略图框（48×48）
      const artCfg = dm.weaponId ? artifacts.find((a) => a.id === dm.weaponId) : undefined
      dG.fillStyle(0x26211b, 0.92)
      dG.fillRoundedRect(cx + 12, curY + 13, 48, 48, 5)
      dG.lineStyle(1.1, pal.border, 0.85)
      dG.strokeRoundedRect(cx + 12, curY + 13, 48, 48, 5)

      if (artCfg?.image && this.textures.exists(artCfg.image)) {
        this.add.image(cx + 36, curY + 37, artCfg.image).setDisplaySize(44, 44)
      } else {
        inkText(this, cx + 36, curY + 37, pal.char, {
          size: 18,
          variant: 'calligraphy',
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      }

      const bG = this.add.graphics()
      const bT = inkText(this, cx + 77, curY + 22, '宿命主材必掉', {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const bw = Math.round(bT.width + 14)
      bG.fillStyle(InkColor.cinnabar, 0.95)
      bG.fillRoundedRect(cx + 70, curY + 12, bw, 20, 4)

      inkText(this, cx + 70 + bw + 8, curY + 22, `${dm.name} ×1`, {
        size: 14,
        color: InkText.cinnabar,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      inkText(this, cx + 70, curY + 50, `可定向铸造《${dm.weaponName}》 · ${dm.heroName}本命神兵`, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0,
        originY: 0.5
      })

      createInkButton(this, cx + cw - 52, curY + Math.round(cardH / 2), 86, 28, '去铸造 ▸', {
        fill: InkColor.cinnabar,
        hoverFill: 0xb2362e,
        textColor: '#fbf7ee',
        fontSize: 12,
        stroke: InkColor.cinnabar,
        onClick: () => {
          SoundFX.stamp(0.3)
          this.scene.start('EquipmentScene', { tab: 'artifact', openForge: true })
        }
      })

      curY += cardH + 10
    }

    // 2. 标准战利品明细行（若超出可见上限，明确标注溢出条目数而非静默丢弃）
    const rows = this.getGroupedRewardRows()
    const footerReserve = 56
    const availH = y + h - footerReserve - curY
    const rowGap = 7
    const rawMax = Math.max(1, Math.floor((availH + rowGap) / 50))
    const hasOverflow = rows.length > rawMax
    const overflowReserve = hasOverflow ? 22 : 0
    const maxVisible = hasOverflow
      ? Math.max(1, Math.min(rows.length - 1, Math.floor((availH - overflowReserve + rowGap) / 48)))
      : Math.min(rows.length, rawMax)
    const rowH = Math.min(
      54,
      Math.max(40, Math.floor((availH - overflowReserve - (maxVisible - 1) * rowGap) / maxVisible))
    )

    rows.slice(0, maxVisible).forEach((row) => {
      this.renderRewardCard(x + 16, curY, w - 32, rowH, row)
      curY += rowH + rowGap
    })
    if (hasOverflow) {
      const hiddenCount = rows.length - maxVisible
      inkText(
        this,
        x + Math.round(w / 2),
        curY + 6,
        `+ 其余 ${hiddenCount} 项战利品已自动入库（可在神兵灵石坊查阅）`,
        { size: 12, color: InkText.faint, bold: true, originX: 0.5, originY: 0.5 }
      )
    }

    // 3. 底部战后养成直达条（形成「战斗 → 结算 → 冲穴/工坊」无缝闭环）
    const shortY = y + h - 28
    const shortW = Math.floor((w - 42) / 2)
    createInkButton(this, x + 16 + Math.round(shortW / 2), shortY, shortW, 30, '前往聚贤 · 经脉冲穴 ▸', {
      fill: 0xf1ece0,
      hoverFill: 0xf6ece8,
      textColor: '#1f1b16',
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => {
        SoundFX.bowSnap(0.22)
        this.scene.start('HeroListScene', { returnScene: 'LevelSelectScene' })
      }
    })
    createInkButton(this, x + w - 16 - Math.round(shortW / 2), shortY, shortW, 30, '前往工坊 · 神兵灵石 ▸', {
      fill: 0xf1ece0,
      hoverFill: 0xf6ece8,
      textColor: InkText.cinnabar,
      fontSize: 12,
      stroke: InkColor.cinnabar,
      onClick: () => {
        SoundFX.bowSnap(0.22)
        this.scene.start('EquipmentScene', { returnScene: 'LevelSelectScene' })
      }
    })
  }

  private renderRewardCard(
    x: number,
    y: number,
    w: number,
    h: number,
    row: RewardDisplayRow
  ): void {
    const g = this.add.graphics()
    g.fillStyle(0xf6f2e8, 0.98)
    g.fillRoundedRect(x, y, w, h, 5)
    g.lineStyle(1, row.accent, 0.42)
    g.strokeRoundedRect(x, y, w, h, 5)
    g.fillStyle(row.accent, 0.92)
    g.fillRoundedRect(x, y, 4, h, { tl: 5, bl: 5, tr: 0, br: 0 })

    const midY = y + Math.round(h / 2)

    // 左侧真实灵石图标或宋明方印
    if (row.gemIconKey && this.textures.exists(row.gemIconKey)) {
      g.fillStyle(row.fill, 0.92)
      g.fillRoundedRect(x + 12, midY - 16, 32, 32, 5)
      g.lineStyle(1, row.accent, 0.65)
      g.strokeRoundedRect(x + 12, midY - 16, 32, 32, 5)
      this.add.image(x + 28, midY, row.gemIconKey).setScale(0.56)
    } else {
      g.fillStyle(row.accent, 0.94)
      g.fillRoundedRect(x + 14, midY - 14, 28, 28, 4)
      inkText(this, x + 28, midY, row.sealChar, {
        size: 14,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    }

    const nameY = row.sub && h >= 46 ? midY - 8 : midY
    inkText(this, x + 54, nameY, row.name, {
      size: 14,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    if (row.sub && h >= 46) {
      inkText(this, x + 54, midY + 11, row.sub, {
        size: 12,
        color: '#484236',
        originX: 0,
        originY: 0.5
      })
    }

    // 右侧大号数量印章
    inkText(this, x + w - 16, midY, row.qty, {
      size: 16,
      color: row.hex,
      bold: true,
      originX: 1,
      originY: 0.5
    })
  }

  /**
   * 右栏（战败复盘）：本卷专属破局兵法卡 + 历战抚恤封赏
   */
  private createDefeatTacticsAndLootPanel(
    x: number,
    y: number,
    w: number,
    h: number,
    mapMeta?: BattlefieldLoreMeta
  ): void {
    const shell = this.add.graphics()
    shell.fillStyle(0xfcf9f2, 0.97)
    shell.fillRoundedRect(x, y, w, h, 6)
    shell.lineStyle(1.2, InkColor.inkFaint, 0.5)
    shell.strokeRoundedRect(x, y, w, h, 6)
    shell.fillStyle(InkColor.cinnabar, 0.92)
    shell.fillRoundedRect(x, y, w, 3.5, { tl: 6, tr: 6, bl: 0, br: 0 })
    drawCornerBrackets(shell, x + 6, y + 6, w - 12, h - 12, 8, InkColor.inkFaint, 0.25)

    // ===== 上半：本卷针对性破局兵法 =====
    inkText(this, x + 18, y + 24, '◆ 破局兵法建言', {
      size: 15,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const weakRx = mapMeta?.weaknessReactionName || '五行相生连环'
    const bossPal = mapMeta ? WUXING_PALETTE[mapMeta.bossWuXing] : WUXING_PALETTE.wood

    if (mapMeta) {
      const wG = this.add.graphics()
      const wT = inkText(this, x + w - 24, y + 24, `命脉弱点：${weakRx}`, {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const ww = Math.round(wT.width + 16)
      wG.fillStyle(0xf6ece8, 0.96)
      wG.fillRoundedRect(x + w - 16 - ww, y + 14, ww, 20, 4)
      wG.lineStyle(0.9, InkColor.cinnabar, 0.5)
      wG.strokeRoundedRect(x + w - 16 - ww, y + 14, ww, 20, 4)
    }

    shell.lineStyle(1, InkColor.inkFaint, 0.22)
    shell.lineBetween(x + 16, y + 42, x + w - 16, y + 42)

    const tips = [
      {
        title: `① 针对破壁 · 优先触发${weakRx.startsWith('【') ? weakRx : ` ${weakRx}`}`,
        desc: mapMeta
          ? `本卷守关主帅为【${mapMeta.bossTitle}·${mapMeta.bossName}】，命中其命脉弱点可直接震碎 2 格铁壁并附加 3s 瘫痪易伤（+50%）。`
          : '优先触发守关统帅的命脉弱点相生，震碎 2 格铁壁并触发 3s 瘫痪易伤。',
        accent: InkColor.cinnabar
      },
      {
        title: '② 空间阵脉 · 相生搭档紧邻 ≤ 160px',
        desc: '布阵期将相生武将部署于 160px 内连成水墨阵脉，反应威力与破壁效率立增 +35%，并锁定搭档防散兵抢反应。',
        accent: bossPal.color
      },
      {
        title: '③ 整备再战 · 功勋冲穴与神兵洗练',
        desc: '本役已为参战武将结算历战功勋，可先往【聚贤武将】冲开经脉要穴或至【神兵灵石】洗练低分位词条。',
        accent: 0x8f6b18
      }
    ]

    let ty = y + 54
    const tipH = 66
    tips.forEach((tp) => {
      const tG = this.add.graphics()
      tG.fillStyle(0xf6f2e8, 0.96)
      tG.fillRoundedRect(x + 16, ty, w - 32, tipH, 5)
      tG.lineStyle(1, tp.accent, 0.36)
      tG.strokeRoundedRect(x + 16, ty, w - 32, tipH, 5)
      tG.fillStyle(tp.accent, 0.92)
      tG.fillRoundedRect(x + 16, ty, 4, tipH, { tl: 5, bl: 5, tr: 0, br: 0 })

      inkText(this, x + 30, ty + 17, tp.title, {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      inkText(this, x + 30, ty + 30, tp.desc, {
        size: 12,
        color: '#383228',
        wrapWidth: w - 62,
        lineSpacing: 2,
        originX: 0,
        originY: 0
      })
      ty += tipH + 8
    })

    // ===== 下半：历战抚恤封赏 =====
    const lootTop = ty + 14
    inkText(this, x + 18, lootTop, '◆ 历战抚恤封赏', {
      size: 14,
      color: '#78520e',
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const rows = this.getGroupedRewardRows()
    let ly = lootTop + 20
    if (rows.length === 0) {
      inkText(this, x + 18, ly + 18, '此役尚浅，参战武将已领取历战功勋。', {
        size: 12,
        color: '#484236',
        originX: 0,
        originY: 0.5
      })
    } else {
      let shown = 0
      rows.slice(0, 2).forEach((row) => {
        if (ly + 48 > y + h - 64) return
        this.renderRewardCard(x + 16, ly, w - 32, 48, row)
        ly += 54
        shown++
      })
      if (rows.length > shown) {
        inkText(
          this,
          x + Math.round(w / 2),
          ly + 6,
          `+ 其余 ${rows.length - shown} 项战利品已自动入库`,
          { size: 12, color: InkText.faint, bold: true, originX: 0.5, originY: 0.5 }
        )
      }
    }

    // 底部快捷整备条
    const shortY = y + h - 28
    const shortW = Math.floor((w - 42) / 2)
    createInkButton(this, x + 16 + Math.round(shortW / 2), shortY, shortW, 30, '查乾坤经纬 · 五行相生 ▸', {
      fill: 0xf1ece0,
      hoverFill: 0xfcf9f2,
      textColor: '#1f1b16',
      fontSize: 12,
      stroke: InkColor.inkFaint,
      onClick: () => {
        SoundFX.bowSnap(0.22)
        this.scene.start('MechanicsScene', { returnScene: 'LevelSelectScene' })
      }
    })
    createInkButton(this, x + w - 16 - Math.round(shortW / 2), shortY, shortW, 30, '前往聚贤 · 整备冲穴 ▸', {
      fill: 0xf1ece0,
      hoverFill: 0xf6ece8,
      textColor: InkText.cinnabar,
      fontSize: 12,
      stroke: InkColor.cinnabar,
      onClick: () => {
        SoundFX.bowSnap(0.22)
        this.scene.start('HeroListScene', { returnScene: 'LevelSelectScene' })
      }
    })
  }

  private saveRewards(): void {
    const saveData = this.saveManager.getCurrentSave()
    if (!saveData) return

    const isVictory = Boolean(this.battleResult.isVictory)
    const wavesCompleted = this.battleResult.wavesCompleted || 0

    saveData.inventory.gold += this.rewards.gold

    const deployedHeroIds = this.battleResult.deployedHeroIds || []
    const expPerHero = this.rewards.experience
    for (const heroId of deployedHeroIds) {
      const heroData = saveData.heroes.find((h) => h.id === heroId)
      if (heroData) {
        heroData.experience += expPerHero
      }
    }

    const eqMgr = EquipmentManager.getInstance()
    for (const equip of this.rewards.equipment) {
      eqMgr.addEquipment(equip.id)
    }

    if (this.rewards.divineMaterial) {
      eqMgr.addDivineMaterial(this.rewards.divineMaterial.id, 1)
    }

    const minRollPct = EndlessModeManager.getGemMinRollPercentile(wavesCompleted)
    for (const gem of this.rewards.gems) {
      eqMgr.addGem(gem.wuXing as WuXing, gem.level, minRollPct)
    }

    for (const stone of this.rewards.soulStones) {
      const existing = saveData.inventory.soulStones.find((s) => s.heroId === stone.heroId)
      if (existing) {
        existing.amount += stone.amount
      } else {
        saveData.inventory.soulStones.push({
          heroId: stone.heroId,
          amount: stone.amount
        })
      }
    }

    const stars = this.calculateStars()
    const levelProgress = saveData.levelProgress.find(
      (l) => l.levelId === this.battleResult.levelId
    )
    if (levelProgress) {
      levelProgress.isCompleted = levelProgress.isCompleted || isVictory
      levelProgress.starsAchieved = Math.max(levelProgress.starsAchieved, stars)
      levelProgress.highestWave = Math.max(levelProgress.highestWave || 0, wavesCompleted)
    } else {
      saveData.levelProgress.push({
        levelId: this.battleResult.levelId,
        isCompleted: isVictory,
        starsAchieved: stars,
        highestWave: wavesCompleted
      })
    }

    this.saveManager.saveCurrent()
  }

  /**
   * 底部对称操作栏（零 Emoji、主次清晰）
   */
  private createButtons(): void {
    const width = this.cameras.main.width
    const height = this.cameras.main.height
    const buttonY = height - 56

    const targetLevelId = this.battleResult.levelId || 'chapter1_level1'
    const isEndless = Boolean(
      this.battleResult.stats?.isEndless || targetLevelId.includes('endless')
    )
    const isConquered =
      isEndless || this.battleResult.isVictory || (this.battleResult.wavesCompleted || 0) >= 15
    const resumeWave = Math.max(
      16,
      this.saveManager.getMapHighestWave(targetLevelId),
      this.battleResult.wavesCompleted || 0
    )

    if (isEndless) {
      const leftW = 196
      const rightW = 152
      const gap = 22
      const startX = Math.round(width / 2 - (leftW + gap + rightW) / 2)
      createInkButton(
        this,
        Math.round(startX + leftW / 2),
        buttonY,
        leftW,
        42,
        `再战无尽（第 ${resumeWave} 波）`,
        {
          fill: InkColor.cinnabar,
          hoverFill: 0xb53a32,
          textColor: '#fbf7ee',
          fontSize: 15,
          stroke: InkColor.cinnabar,
          onClick: () => {
            SoundFX.stamp(0.35)
            this.scene.start('BattleScene', { levelId: targetLevelId, startWave: resumeWave })
          }
        }
      )
      createInkButton(this, Math.round(startX + leftW + gap + rightW / 2), buttonY, rightW, 42, '返回选卷', {
        fill: 0xfcf9f2,
        hoverFill: 0xf1ece0,
        textColor: '#1f1b16',
        fontSize: 15,
        stroke: InkColor.ink,
        onClick: () => {
          SoundFX.bowSnap(0.25)
          this.scene.start('LevelSelectScene')
        }
      })
      return
    }

    const nextLevelId = this.getNextLevelId()
    const showNext = this.battleResult.isVictory && Boolean(nextLevelId)

    if (showNext) {
      createInkButton(this, Math.round(width / 2 - 190), buttonY, 152, 42, '征战下一卷 ▸', {
        fill: InkColor.cinnabar,
        hoverFill: 0xb53a32,
        textColor: '#fbf7ee',
        fontSize: 15,
        stroke: InkColor.cinnabar,
        onClick: () => {
          SoundFX.stamp(0.35)
          this.scene.start('BattleScene', { levelId: nextLevelId })
        }
      })

      createInkButton(
        this,
        Math.round(width / 2),
        buttonY,
        192,
        42,
        `乘胜无尽（第 ${resumeWave} 波）`,
        {
          fill: InkColor.inkStrong,
          hoverFill: InkColor.ink,
          textColor: '#fbf7ee',
          fontSize: 14,
          stroke: InkColor.inkStrong,
          onClick: () => {
            SoundFX.stamp(0.35)
            this.scene.start('BattleScene', { levelId: targetLevelId, startWave: resumeWave })
          }
        }
      )

      createInkButton(this, Math.round(width / 2 + 190), buttonY, 152, 42, '返回选卷', {
        fill: 0xfcf9f2,
        hoverFill: 0xf1ece0,
        textColor: '#1f1b16',
        fontSize: 15,
        stroke: InkColor.ink,
        onClick: () => {
          SoundFX.bowSnap(0.25)
          this.scene.start('LevelSelectScene')
        }
      })
    } else {
      const retryLabel = isConquered
        ? `继续无尽（第 ${resumeWave} 波）`
        : '重整旗鼓 · 再战第 1 波'
      const retryStartWave = isConquered ? resumeWave : 1
      const leftW = 204
      const rightW = 152
      const gap = 22
      const startX = Math.round(width / 2 - (leftW + gap + rightW) / 2)

      createInkButton(this, Math.round(startX + leftW / 2), buttonY, leftW, 42, retryLabel, {
        fill: InkColor.cinnabar,
        hoverFill: 0xb53a32,
        textColor: '#fbf7ee',
        fontSize: 15,
        stroke: InkColor.cinnabar,
        onClick: () => {
          SoundFX.stamp(0.35)
          this.scene.start('BattleScene', { levelId: targetLevelId, startWave: retryStartWave })
        }
      })

      createInkButton(this, Math.round(startX + leftW + gap + rightW / 2), buttonY, rightW, 42, '返回选卷', {
        fill: 0xfcf9f2,
        hoverFill: 0xf1ece0,
        textColor: '#1f1b16',
        fontSize: 15,
        stroke: InkColor.ink,
        onClick: () => {
          SoundFX.bowSnap(0.25)
          this.scene.start('LevelSelectScene')
        }
      })
    }
  }
}
