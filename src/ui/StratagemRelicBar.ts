import Phaser from 'phaser'
import { Augment } from '@/types/augment'
import { AugmentManager } from '@/core/augment/AugmentManager'
import { InkColor, InkText, inkText } from './InkTheme'
import { getStratagemStyle } from './AugmentSelectModal'

interface RelicEntry {
  augment: Augment
  count: number
}

interface CumulativeStatItem {
  shortLabel: string
  fullLabel: string
  valueText: string
  color: string
}

/**
 * 左下角「策印卷匣」（与底部出战卷轴 66px 等高齐平，避开战功录、部署区与全图路线）
 * - 0 策时完全隐形零占位，守护宋画留白；
 * - 上行实时展示锦囊累积效果速览，悬停向上展开全项累积数据与机制详表；
 * - 下行呈《杀戮尖塔》遗物栏式迷你策系印章（7 枚/页），多锦囊无尽局自动支持翻页与滚轮切换，
 *   重复锦囊自动归并叠层，悬停单枚印章向上展开单策浮笺，点击打开完整锦囊总览。
 */
export class StratagemRelicBar extends Phaser.GameObjects.Container {
  private augmentManager: AugmentManager
  private onOpenOverview: () => void

  private frameGfx: Phaser.GameObjects.Graphics
  private headerLayer: Phaser.GameObjects.Container
  private sealLayer: Phaser.GameObjects.Container
  private tooltipContainer: Phaser.GameObjects.Container | null = null

  private lastSignature: string = ''
  private seenIds: Set<string> = new Set()
  private currentPage: number = 0
  private totalPages: number = 1
  private wheelHandler?: (
    pointer: Phaser.Input.Pointer,
    gameObjects: Phaser.GameObjects.GameObject[],
    dx: number,
    dy: number
  ) => void

  private readonly boxW = 218
  private readonly boxH = 66
  private readonly padX = 8
  private readonly sealSize = 24
  private readonly gap = 5
  private readonly pageSize = 7

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    augmentManager: AugmentManager,
    onOpenOverview: () => void
  ) {
    super(scene, Math.round(x), Math.round(y))
    this.augmentManager = augmentManager
    this.onOpenOverview = onOpenOverview

    // 底层宣纸卷匣边框与点击拦截
    const hitBg = scene.add.rectangle(this.boxW / 2, this.boxH / 2, this.boxW, this.boxH, 0x000000, 0.001)
    hitBg.setInteractive()
    this.add(hitBg)

    this.frameGfx = scene.add.graphics()
    this.add(this.frameGfx)

    this.headerLayer = scene.add.container(0, 0)
    this.add(this.headerLayer)

    this.sealLayer = scene.add.container(0, 0)
    this.add(this.sealLayer)

    // 支持滚轮翻页（多锦囊场景下极顺手）
    this.wheelHandler = (pointer, _objs, _dx, dy) => {
      if (!this.visible || this.totalPages <= 1) return
      const inside =
        pointer.x >= this.x &&
        pointer.x <= this.x + this.boxW &&
        pointer.y >= this.y &&
        pointer.y <= this.y + this.boxH
      if (!inside) return
      if (dy > 0 && this.currentPage < this.totalPages - 1) {
        this.currentPage += 1
        this.lastSignature = ''
        this.refresh(false)
      } else if (dy < 0 && this.currentPage > 0) {
        this.currentPage -= 1
        this.lastSignature = ''
        this.refresh(false)
      }
    }
    scene.input.on('wheel', this.wheelHandler)

    this.setDepth(41)
    scene.add.existing(this)
    this.drawFrame()
    this.refresh(false)
  }

  private drawFrame(): void {
    const g = this.frameGfx
    g.clear()

    // 贴底微影（与中间出战卷轴视觉一致）
    g.fillStyle(InkColor.inkStrong, 0.12)
    g.fillRoundedRect(2, 3, this.boxW, this.boxH, 5)

    // 宣纸卷匣底
    g.fillStyle(InkColor.paperPanel, 0.92)
    g.fillRoundedRect(0, 0, this.boxW, this.boxH, 5)
    g.lineStyle(1.3, InkColor.ink, 0.65)
    g.strokeRoundedRect(0, 0, this.boxW, this.boxH, 5)
    g.lineStyle(0.8, InkColor.inkFaint, 0.26)
    g.strokeRoundedRect(3.5, 3.5, this.boxW - 7, this.boxH - 7, 3)

    // 上下行淡墨分隔细线
    g.lineStyle(1, InkColor.ink, 0.14)
    g.lineBetween(this.padX, 29, this.boxW - this.padX, 29)
  }

  private getAggregatedEntries(): RelicEntry[] {
    const active = this.augmentManager.getActiveAugments()
    const map = new Map<string, RelicEntry>()
    for (const aug of active) {
      const prev = map.get(aug.id)
      if (prev) {
        prev.count += 1
      } else {
        map.set(aug.id, { augment: aug, count: 1 })
      }
    }
    return Array.from(map.values())
  }

  /**
   * 汇总所有已修得锦囊的实时累积加成数据
   */
  private collectCumulativeStats(): CumulativeStatItem[] {
    const items: CumulativeStatItem[] = []
    const mgr = this.augmentManager

    const atkPct = Math.round(mgr.getAttackPercentBonus() * 100)
    if (atkPct !== 0) {
      items.push({ shortLabel: '攻', fullLabel: '全体攻击力', valueText: `+${atkPct}%`, color: InkText.cinnabar })
    }

    const dmgPct = Math.round(mgr.getDamageIncreaseBonus() * 100)
    if (dmgPct !== 0) {
      items.push({ shortLabel: '增', fullLabel: '全军增伤', valueText: `+${dmgPct}%`, color: '#235739' })
    }

    const reactPct = Math.round(mgr.getReactionMultiplierBonus() * 100)
    if (reactPct !== 0) {
      items.push({ shortLabel: '生', fullLabel: '五行相生增伤', valueText: `+${reactPct}%`, color: '#2e6b47' })
    }

    const vulnPct = Math.round(mgr.getVulnerabilityBonus() * 100)
    if (vulnPct !== 0) {
      items.push({ shortLabel: '易', fullLabel: '敌军易伤加深', valueText: `+${vulnPct}%`, color: '#563082' })
    }

    const critRatePct = Math.round(mgr.getCritRateBonus() * 100)
    if (critRatePct !== 0) {
      items.push({ shortLabel: '暴', fullLabel: '暴击几率', valueText: `+${critRatePct}%`, color: '#875714' })
    }

    const critDmgPct = Math.round(mgr.getCritDamageBonus() * 100)
    if (critDmgPct !== 0) {
      items.push({ shortLabel: '伤', fullLabel: '暴击伤害', valueText: `+${critDmgPct}%`, color: InkText.goldDark })
    }

    const spdPct = Math.round(mgr.getAttackSpeedBonus() * 100)
    if (spdPct !== 0) {
      items.push({ shortLabel: '速', fullLabel: '攻击速度', valueText: `+${spdPct}%`, color: '#1c496e' })
    }

    const rangeBonus = Math.round(mgr.getAttackRangeBonus())
    if (rangeBonus !== 0) {
      items.push({ shortLabel: '程', fullLabel: '攻击范围', valueText: `+${rangeBonus}`, color: '#255c8a' })
    }

    const costPct = Math.round((mgr.getCostGainMultiplier() - 1) * 100)
    if (costPct !== 0) {
      items.push({ shortLabel: '粮', fullLabel: '军费获取', valueText: `+${costPct}%`, color: InkText.greenDark })
    }

    const baseHpBonus = mgr
      .getActiveAugments()
      .reduce((sum, a) => sum + (a.effects.baseMaxHealthBonus || 0), 0)
    if (baseHpBonus !== 0) {
      items.push({ shortLabel: '营', fullLabel: '帅营耐久上限', valueText: `+${baseHpBonus}`, color: '#9e2b25' })
    }

    const oxStacks = mgr.getWoodenOxRerollStacks()
    if (oxStacks > 0) {
      // 攻击/攻速加成已汇入上述两项；此处仅提示已触发换牌层数，避免重复计入与文字重叠
      items.push({
        shortLabel: '牛',
        fullLabel: '木牛换牌层数',
        valueText: `${oxStacks}层`,
        color: InkText.goldDark
      })
    }

    return items
  }

  private extractSealGlyph(name: string): string {
    const clean = name.replace(/[《》【】「」·\s]/g, '')
    return clean.charAt(0) || '策'
  }

  private buildEffectSummary(aug: Augment, count: number): string {
    const ef = aug.effects
    const items: string[] = []
    if (ef.attackPercentBonus) items.push(`攻击 +${Math.round(ef.attackPercentBonus * 100 * count)}%`)
    if (ef.damageIncreaseBonus) items.push(`增伤 +${Math.round(ef.damageIncreaseBonus * 100 * count)}%`)
    if (ef.reactionDamageMultiplier) items.push(`相生 +${Math.round(ef.reactionDamageMultiplier * 100 * count)}%`)
    if (ef.vulnerabilityBonus) items.push(`易伤 +${Math.round(ef.vulnerabilityBonus * 100 * count)}%`)
    if (ef.critRateBonus) items.push(`暴率 +${Math.round(ef.critRateBonus * 100 * count)}%`)
    if (ef.critDamageBonus) items.push(`暴伤 +${Math.round(ef.critDamageBonus * 100 * count)}%`)
    if (ef.attackSpeedBonus) items.push(`攻速 +${Math.round(ef.attackSpeedBonus * 100 * count)}%`)
    if (ef.attackRangeBonus) items.push(`射程 +${Math.round(ef.attackRangeBonus * count)}`)
    if (ef.costGainBonus) items.push(`军费 +${Math.round(ef.costGainBonus * 100 * count)}%`)
    if (ef.baseMaxHealthBonus) items.push(`帅营 +${Math.round(ef.baseMaxHealthBonus * count)}`)
    return items.slice(0, 3).join(' · ')
  }

  /**
   * 随帧轻量同步（自带签名脏检查，无变动零重绘）
   */
  public refresh(animateNew: boolean = true): void {
    const entries = this.getAggregatedEntries()
    const totalPicked = this.augmentManager.getActiveAugments().length
    const oxStacks = this.augmentManager.getWoodenOxRerollStacks()
    const sig = `${entries.map(e => `${e.augment.id}:${e.count}`).join('|')}@${this.currentPage}#${oxStacks}`
    if (sig === this.lastSignature) return
    this.lastSignature = sig

    this.hideTooltip()
    this.headerLayer.removeAll(true)
    this.sealLayer.removeAll(true)

    if (entries.length === 0) {
      this.seenIds.clear()
      this.currentPage = 0
      this.totalPages = 1
      this.setVisible(false)
      return
    }

    this.setVisible(true)

    this.totalPages = Math.max(1, Math.ceil(entries.length / this.pageSize))
    if (this.currentPage >= this.totalPages) {
      this.currentPage = this.totalPages - 1
    }

    // 新增锦囊时自动切到末页以展示最新策印
    const hasUnseen = animateNew && entries.some(e => !this.seenIds.has(e.augment.id))
    if (hasUnseen && this.currentPage !== this.totalPages - 1) {
      this.currentPage = this.totalPages - 1
    }

    const stats = this.collectCumulativeStats()
    this.renderHeader(stats, totalPicked, entries)
    this.renderSealsPage(entries, animateNew)
  }

  /**
   * 渲染上行：实时累积加成速览 + 右侧策数/分页控钮
   */
  private renderHeader(
    stats: CumulativeStatItem[],
    totalPicked: number,
    entries: RelicEntry[]
  ): void {
    const headerY = 16
    const rightReserved = this.totalPages > 1 ? 58 : 38
    const maxSummaryW = this.boxW - this.padX * 2 - rightReserved

    // 1. 左侧可悬停累积数据速览区
    const summaryHit = this.scene.add.rectangle(
      this.padX + maxSummaryW / 2,
      headerY,
      maxSummaryW + 4,
      22,
      0x000000,
      0
    )
    summaryHit.setInteractive({ useHandCursor: true })
    this.headerLayer.add(summaryHit)

    let cursorX = this.padX
    if (stats.length === 0) {
      const mechNote = inkText(this.scene, cursorX, headerY, `已启 ${entries.length} 项奇谋机制`, {
        size: 12,
        color: InkText.wash,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      this.headerLayer.add(mechNote)
    } else {
      let shownCount = 0
      for (let i = 0; i < stats.length; i++) {
        const item = stats[i]
        const remainMore = i < stats.length - 1
        const reserveDots = remainMore ? 14 : 0
        const token = `${item.shortLabel}${item.valueText}`
        const t = inkText(this.scene, cursorX, headerY, token, {
          size: 12,
          color: item.color,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        if (shownCount > 0 && cursorX + t.width + reserveDots > this.padX + maxSummaryW) {
          t.destroy()
          const moreTxt = inkText(this.scene, cursorX, headerY, '…', {
            size: 12,
            color: InkText.faint,
            bold: true,
            originX: 0,
            originY: 0.5
          })
          this.headerLayer.add(moreTxt)
          break
        }
        this.headerLayer.add(t)
        cursorX += Math.round(t.width + 6)
        shownCount += 1
      }
    }

    summaryHit.on('pointerover', () => {
      this.showCumulativeTooltip(stats, entries, totalPicked, this.x + this.padX + maxSummaryW / 2, this.y - 6)
    })
    summaryHit.on('pointerout', () => this.hideTooltip())
    summaryHit.on('pointerdown', (
      _p: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      event: Phaser.Types.Input.EventData
    ) => {
      event.stopPropagation()
      this.hideTooltip()
      this.onOpenOverview()
    })

    // 2. 右侧：单页显示「N策」，多页显示紧凑翻页器「◂ 1/2 ▸」
    const rightX = this.boxW - this.padX
    if (this.totalPages > 1) {
      const prevTxt = inkText(this.scene, rightX - 48, headerY, '◂', {
        size: 13,
        color: this.currentPage > 0 ? InkText.strong : InkText.faint,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const prevHit = this.scene.add.rectangle(rightX - 48, headerY, 16, 20, 0x000000, 0)
      prevHit.setInteractive({ useHandCursor: this.currentPage > 0 })
      prevHit.on('pointerdown', (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation()
        if (this.currentPage > 0) {
          this.currentPage -= 1
          this.lastSignature = ''
          this.refresh(false)
        }
      })

      const pageTxt = inkText(this.scene, rightX - 28, headerY, `${this.currentPage + 1}/${this.totalPages}`, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const nextTxt = inkText(this.scene, rightX - 8, headerY, '▸', {
        size: 13,
        color: this.currentPage < this.totalPages - 1 ? InkText.strong : InkText.faint,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const nextHit = this.scene.add.rectangle(rightX - 8, headerY, 16, 20, 0x000000, 0)
      nextHit.setInteractive({ useHandCursor: this.currentPage < this.totalPages - 1 })
      nextHit.on('pointerdown', (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation()
        if (this.currentPage < this.totalPages - 1) {
          this.currentPage += 1
          this.lastSignature = ''
          this.refresh(false)
        }
      })

      this.headerLayer.add([prevTxt, prevHit, pageTxt, nextTxt, nextHit])
    } else {
      const countTxt = inkText(this.scene, rightX, headerY, `${totalPicked}策`, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const countHit = this.scene.add.rectangle(rightX - 16, headerY, 34, 20, 0x000000, 0)
      countHit.setInteractive({ useHandCursor: true })
      countHit.on('pointerover', () => {
        countTxt.setColor(InkText.cinnabar)
        this.showCumulativeTooltip(stats, entries, totalPicked, this.x + rightX - 16, this.y - 6)
      })
      countHit.on('pointerout', () => {
        countTxt.setColor(InkText.faint)
        this.hideTooltip()
      })
      countHit.on('pointerdown', (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation()
        this.hideTooltip()
        this.onOpenOverview()
      })
      this.headerLayer.add([countTxt, countHit])
    }
  }

  /**
   * 渲染下行：当前页迷你策系印章（最多 7 枚，严格居中齐平）
   */
  private renderSealsPage(entries: RelicEntry[], animateNew: boolean): void {
    const startIdx = this.currentPage * this.pageSize
    const pageItems = entries.slice(startIdx, startIdx + this.pageSize)
    const step = this.sealSize + this.gap
    const startX = this.padX + 2
    const cy = 47

    pageItems.forEach((entry, idx) => {
      const cx = Math.round(startX + idx * step + this.sealSize / 2)
      const isNew = animateNew && !this.seenIds.has(entry.augment.id)
      this.seenIds.add(entry.augment.id)

      const seal = this.createMiniSeal(entry, cx, cy)
      this.sealLayer.add(seal)

      if (isNew) {
        seal.setScale(0.55)
        seal.setAlpha(0)
        this.scene.tweens.add({
          targets: seal,
          scaleX: 1,
          scaleY: 1,
          alpha: 1,
          duration: 220,
          ease: 'Back.easeOut'
        })
      }
    })

    // 同步记录其余页已见过 ID
    entries.forEach(e => this.seenIds.add(e.augment.id))
  }

  /**
   * 创建单枚 24×24 古籍迷你策系方印
   */
  private createMiniSeal(entry: RelicEntry, cx: number, cy: number): Phaser.GameObjects.Container {
    const { augment, count } = entry
    const style = getStratagemStyle(augment)
    const size = this.sealSize
    const half = size / 2

    const seal = this.scene.add.container(cx, cy)
    const bg = this.scene.add.graphics()

    const drawSeal = (hovered: boolean): void => {
      bg.clear()

      bg.fillStyle(0x18130e, hovered ? 0.22 : 0.12)
      bg.fillRoundedRect(-half + 1, -half + 1.2, size, size, 3.5)

      bg.fillStyle(hovered ? InkColor.paper : style.tint, 0.96)
      bg.fillRoundedRect(-half, -half, size, size, 3.5)

      // 顶部 3px 策系矿彩眉条
      bg.fillStyle(style.badgeBg, 0.92)
      bg.fillRoundedRect(-half + 1, -half + 1, size - 2, 3, { tl: 2.5, tr: 2.5, bl: 0, br: 0 })

      // 古印双框
      bg.lineStyle(hovered ? 1.5 : 1.15, hovered ? 0xc89b3c : style.stroke, hovered ? 0.98 : 0.88)
      bg.strokeRoundedRect(-half, -half, size, size, 3.5)
      bg.lineStyle(0.75, style.stroke, 0.25)
      bg.strokeRoundedRect(-half + 2.2, -half + 4.2, size - 4.4, size - 6.4, 2)
    }

    drawSeal(false)

    const glyph = inkText(this.scene, 0, 1, this.extractSealGlyph(augment.name), {
      size: 12,
      color: style.text,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const children: Phaser.GameObjects.GameObject[] = [bg, glyph]

    if (count > 1) {
      const countStr = `${count}`
      const badgeW = countStr.length >= 2 ? Math.max(18, countStr.length * 7 + 5) : 14
      const badgeH = 14
      const bx = 14 - badgeW
      const by = 1
      const stackBg = this.scene.add.graphics()
      stackBg.fillStyle(0x241e18, 0.96)
      stackBg.fillRoundedRect(bx, by, badgeW, badgeH, 3)
      stackBg.lineStyle(0.8, 0xd4af37, 0.9)
      stackBg.strokeRoundedRect(bx, by, badgeW, badgeH, 3)
      const stackTxt = inkText(this.scene, bx + badgeW / 2, by + badgeH / 2, countStr, {
        size: 12,
        color: '#fdfbf7',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      children.push(stackBg, stackTxt)
    }

    const hit = this.scene.add.rectangle(0, 0, size + 3, size + 3, 0x000000, 0)
    hit.setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      drawSeal(true)
      seal.setScale(1.1)
      this.showRelicTooltip(entry, this.x + cx, this.y - 6)
    })
    hit.on('pointerout', () => {
      drawSeal(false)
      seal.setScale(1)
      this.hideTooltip()
    })
    hit.on('pointerdown', (
      _p: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      event: Phaser.Types.Input.EventData
    ) => {
      event.stopPropagation()
      this.hideTooltip()
      this.onOpenOverview()
    })
    children.push(hit)

    seal.add(children)
    return seal
  }

  /**
   * 向上展开「锦囊累积总加成」宣纸浮笺（全维度累加数值 + 已启机制明细）
   */
  private showCumulativeTooltip(
    stats: CumulativeStatItem[],
    entries: RelicEntry[],
    totalPicked: number,
    anchorX: number,
    bottomY: number
  ): void {
    this.hideTooltip()

    const viewW = this.scene.cameras.main.width
    const cardW = 312
    const padX = 13
    const innerW = cardW - padX * 2
    const cardX = Math.max(12, Math.min(viewW - cardW - 12, Math.round(anchorX - cardW / 2)))

    const tip = this.scene.add.container(cardX, 0)
    tip.setDepth(52)

    const bgGfx = this.scene.add.graphics()
    tip.add(bgGfx)

    let cursorY = 11

    // 标题行
    const title = inkText(this.scene, padX, cursorY + 8, '锦囊累积加成总览', {
      size: 15,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const badge = inkText(this.scene, cardW - padX, cursorY + 8, `已修 ${totalPicked} 策`, {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    tip.add([title, badge])
    cursorY += 22

    const sep1 = this.scene.add.graphics()
    sep1.lineStyle(1, InkColor.ink, 0.14)
    sep1.lineBetween(padX, cursorY, cardW - padX, cursorY)
    tip.add(sep1)
    cursorY += 8

    // 双列全项累积数值网格
    if (stats.length > 0) {
      const colW = Math.floor((innerW - 8) / 2)
      const rowH = 22
      stats.forEach((item, idx) => {
        const col = idx % 2
        const row = Math.floor(idx / 2)
        const ix = padX + col * (colW + 8)
        const iy = cursorY + row * rowH

        const cellBg = this.scene.add.graphics()
        cellBg.fillStyle(InkColor.paperDeep, 0.72)
        cellBg.fillRoundedRect(ix, iy, colW, rowH - 3, 3)

        const lbl = inkText(this.scene, ix + 6, Math.round(iy + (rowH - 3) / 2), item.fullLabel, {
          size: 12,
          color: InkText.wash,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const val = inkText(this.scene, ix + colW - 6, Math.round(iy + (rowH - 3) / 2), item.valueText, {
          size: 12,
          color: item.color,
          bold: true,
          originX: 1,
          originY: 0.5
        })
        tip.add([cellBg, lbl, val])
      })
      cursorY += Math.ceil(stats.length / 2) * rowH + 4
    } else {
      const noNumTxt = inkText(this.scene, padX, cursorY, '当前已选皆为底层规则质变奇谋', {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0,
        originY: 0
      })
      tip.add(noNumTxt)
      cursorY += Math.ceil(noNumTxt.height) + 6
    }

    // 已激活奇谋机制简列（最多列 5 条，超额显示剩余条数）
    const mechEntries = entries.filter(e => e.augment.mechanismTitle || e.augment.effects.specialId)
    if (mechEntries.length > 0) {
      const sep2 = this.scene.add.graphics()
      sep2.lineStyle(1, InkColor.ink, 0.12)
      sep2.lineBetween(padX, cursorY, cardW - padX, cursorY)
      tip.add(sep2)
      cursorY += 7

      const mechHeader = inkText(this.scene, padX, cursorY, `已启奇谋机制（${mechEntries.length}）`, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0,
        originY: 0
      })
      tip.add(mechHeader)
      cursorY += Math.ceil(mechHeader.height) + 4

      const maxShow = 5
      mechEntries.slice(0, maxShow).forEach(entry => {
        const style = getStratagemStyle(entry.augment)
        const tag = entry.augment.mechanismTitle ? ` ${entry.augment.mechanismTitle}` : ''
        const line = inkText(this.scene, padX + 4, cursorY, `· 《${entry.augment.name}》${tag}`, {
          size: 12,
          color: style.text,
          bold: true,
          originX: 0,
          originY: 0,
          wrapWidth: innerW - 4
        })
        tip.add(line)
        cursorY += Math.ceil(line.height) + 3
      })

      if (mechEntries.length > maxShow) {
        const more = inkText(this.scene, padX + 4, cursorY, `… 其余 ${mechEntries.length - maxShow} 项点击查看总览`, {
          size: 12,
          color: InkText.faint,
          bold: true,
          originX: 0,
          originY: 0
        })
        tip.add(more)
        cursorY += Math.ceil(more.height) + 3
      }
      cursorY += 3
    }

    const hint = inkText(this.scene, padX, cursorY, '点击打开完整锦囊总览（滚轮可翻页）', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0
    })
    tip.add(hint)
    cursorY += Math.ceil(hint.height) + 10

    const cardH = Math.round(cursorY)
    const cardY = Math.max(46, Math.round(bottomY - cardH))
    tip.setY(cardY)
    this.drawUpwardTooltipFrame(bgGfx, cardW, cardH, Math.round(anchorX - cardX), InkColor.inkFaint)

    tip.setAlpha(0)
    this.scene.tweens.add({ targets: tip, alpha: 1, duration: 110, ease: 'Sine.easeOut' })
    this.tooltipContainer = tip
  }

  /**
   * 悬停单枚策印向上展开宣纸浮笺（底部指角直指对应策印）
   */
  private showRelicTooltip(entry: RelicEntry, anchorX: number, bottomY: number): void {
    this.hideTooltip()

    const { augment, count } = entry
    const style = getStratagemStyle(augment)
    const viewW = this.scene.cameras.main.width
    const cardW = 308
    const padX = 13
    const innerW = cardW - padX * 2
    const cardX = Math.max(12, Math.min(viewW - cardW - 12, Math.round(anchorX - 42)))

    const tip = this.scene.add.container(cardX, 0)
    tip.setDepth(52)

    const bgGfx = this.scene.add.graphics()
    tip.add(bgGfx)

    let cursorY = 11

    const titleStr = count > 1 ? `《${augment.name}》 ×${count}` : `《${augment.name}》`
    const titleTxt = inkText(this.scene, padX, cursorY + 8, titleStr, {
      size: 15,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    tip.add(titleTxt)

    const catLabel = augment.repeatable ? '无尽精进策' : (augment.stratagemCategory || '军师锦囊')
    const catTxt = inkText(this.scene, cardW - padX - 6, cursorY + 8, catLabel, {
      size: 12,
      color: '#fdfbf7',
      bold: true,
      originX: 1,
      originY: 0.5
    })
    const catW = Math.round(catTxt.width + 12)
    const catBg = this.scene.add.graphics()
    catBg.fillStyle(style.badgeBg, 0.94)
    catBg.fillRoundedRect(cardW - padX - catW, cursorY - 1, catW, 18, 3)
    tip.add([catBg, catTxt])

    cursorY += 22

    const subStr = [augment.subtitle, augment.targetDimension].filter(Boolean).join(' · ')
    if (subStr) {
      const subTxt = inkText(this.scene, padX, cursorY, subStr, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0,
        originY: 0,
        wrapWidth: innerW
      })
      tip.add(subTxt)
      cursorY += Math.ceil(subTxt.height) + 6
    }

    const sep = this.scene.add.graphics()
    sep.lineStyle(1, InkColor.ink, 0.14)
    sep.lineBetween(padX, cursorY, cardW - padX, cursorY)
    tip.add(sep)
    cursorY += 7

    if (augment.mechanismTitle) {
      const mechTxt = inkText(this.scene, padX, cursorY, augment.mechanismTitle, {
        size: 12,
        color: style.text,
        bold: true,
        originX: 0,
        originY: 0,
        wrapWidth: innerW
      })
      tip.add(mechTxt)
      cursorY += Math.ceil(mechTxt.height) + 4
    }

    const descBody = augment.ruleAfter || augment.description
    const bodyTxt = inkText(this.scene, padX, cursorY, descBody, {
      size: 12,
      color: InkText.ink,
      bold: true,
      originX: 0,
      originY: 0,
      wrapWidth: innerW,
      lineSpacing: 4
    })
    tip.add(bodyTxt)
    cursorY += Math.ceil(bodyTxt.height) + 7

    const statSummary = this.buildEffectSummary(augment, count)
    if (statSummary) {
      const statTxt = inkText(this.scene, padX + 8, cursorY + 5, statSummary, {
        size: 12,
        color: style.text,
        bold: true,
        originX: 0,
        originY: 0,
        wrapWidth: innerW - 16
      })
      const statH = Math.ceil(statTxt.height) + 10
      const statBg = this.scene.add.graphics()
      statBg.fillStyle(style.tint, 0.9)
      statBg.fillRoundedRect(padX, cursorY, innerW, statH, 3)
      statBg.fillStyle(style.badgeBg, 0.85)
      statBg.fillRoundedRect(padX, cursorY, 2.5, statH, 1)
      tip.add([statBg, statTxt])
      cursorY += statH + 6
    }

    const hintTxt = inkText(this.scene, padX, cursorY, '点击策印展开锦囊总览', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0
    })
    tip.add(hintTxt)
    cursorY += Math.ceil(hintTxt.height) + 10

    const cardH = Math.round(cursorY)
    const cardY = Math.max(46, Math.round(bottomY - cardH))
    tip.setY(cardY)
    this.drawUpwardTooltipFrame(bgGfx, cardW, cardH, Math.round(anchorX - cardX), style.stroke)

    tip.setAlpha(0)
    this.scene.tweens.add({ targets: tip, alpha: 1, duration: 110, ease: 'Sine.easeOut' })
    this.tooltipContainer = tip
  }

  /**
   * 绘制向上浮笺的宣纸底板、水墨双框与底部无缝下指角
   */
  private drawUpwardTooltipFrame(
    bgGfx: Phaser.GameObjects.Graphics,
    cardW: number,
    cardH: number,
    rawCaretX: number,
    accentStroke: number
  ): void {
    const caretX = Math.max(18, Math.min(cardW - 18, rawCaretX))

    bgGfx.fillStyle(0x18130e, 0.18)
    bgGfx.fillRoundedRect(2, 4, cardW, cardH, 6)
    bgGfx.fillStyle(InkColor.paper, 0.98)
    bgGfx.fillRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1.3, InkColor.ink, 0.65)
    bgGfx.strokeRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1, accentStroke, 0.3)
    bgGfx.strokeRoundedRect(3, 3, cardW - 6, cardH - 6, 4)

    // 底部无缝下指三角（覆盖底边接缝后仅描两腰）
    bgGfx.fillStyle(InkColor.paper, 0.99)
    bgGfx.fillTriangle(caretX - 6, cardH - 1.8, caretX, cardH + 5.5, caretX + 6, cardH - 1.8)
    bgGfx.lineStyle(1.25, InkColor.ink, 0.65)
    bgGfx.lineBetween(caretX - 6, cardH, caretX, cardH + 5.5)
    bgGfx.lineBetween(caretX, cardH + 5.5, caretX + 6, cardH)
  }

  public hideTooltip(): void {
    if (this.tooltipContainer) {
      this.tooltipContainer.destroy()
      this.tooltipContainer = null
    }
  }

  destroy(fromScene?: boolean): void {
    if (this.wheelHandler && this.scene?.input) {
      this.scene.input.off('wheel', this.wheelHandler)
      this.wheelHandler = undefined
    }
    this.hideTooltip()
    super.destroy(fromScene)
  }
}
