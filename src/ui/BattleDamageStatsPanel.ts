import Phaser from 'phaser'
import { HeroBattleStatEntry, WuXing } from '@/types'
import { InkColor, InkText, INK_WUXING, inkText } from './InkTheme'

/**
 * 局内右上角可折叠微型【战功榜】（实时透视直伤 vs 五行相生反应伤害占比与协同次数）
 */
export class BattleDamageStatsPanel {
  private scene: Phaser.Scene
  private rootContainer: Phaser.GameObjects.Container
  private bodyContainer: Phaser.GameObjects.Container
  private toggleBtnBg: Phaser.GameObjects.Rectangle
  private toggleBtnText: Phaser.GameObjects.Text
  private isExpanded: boolean = false
  private lastRefreshMs: number = 0
  private lastSignature: string = ''

  private static readonly PANEL_W = 236
  private static readonly ROW_H = 38

  constructor(scene: Phaser.Scene, x: number, y: number, align: 'left' | 'right' = 'left') {
    this.scene = scene
    this.rootContainer = scene.add.container(Math.round(x), Math.round(y))
    this.rootContainer.setDepth(28)

    // 顶部折叠切换按钮（支持左对齐或右对齐于 x, y）
    const btnW = 96
    const btnH = 26
    const btnCenterX = align === 'left' ? btnW / 2 : -btnW / 2
    this.toggleBtnBg = scene.add.rectangle(btnCenterX, btnH / 2, btnW, btnH, InkColor.paperPanel, 0.92)
    this.toggleBtnBg.setStrokeStyle(1.2, InkColor.ink, 0.7)
    this.toggleBtnBg.setInteractive({ useHandCursor: true })

    this.toggleBtnText = inkText(scene, btnCenterX, btnH / 2, '战功录 ▸', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    this.toggleBtnBg.on('pointerover', () => {
      this.toggleBtnBg.setFillStyle(InkColor.paperDeep, 0.98)
    })
    this.toggleBtnBg.on('pointerout', () => {
      this.toggleBtnBg.setFillStyle(InkColor.paperPanel, 0.94)
    })
    this.toggleBtnBg.on('pointerdown', (
      _p: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      event: Phaser.Types.Input.EventData
    ) => {
      event.stopPropagation()
      this.toggle()
    })

    this.bodyContainer = scene.add.container(align === 'left' ? 0 : -BattleDamageStatsPanel.PANEL_W, btnH + 6)
    this.bodyContainer.setVisible(false)

    this.rootContainer.add([this.toggleBtnBg, this.toggleBtnText, this.bodyContainer])
  }

  public toggle(): void {
    this.isExpanded = !this.isExpanded
    this.toggleBtnText.setText(this.isExpanded ? '战功录 ▾' : '战功录 ▸')
    this.bodyContainer.setVisible(this.isExpanded)
    this.lastSignature = ''
  }

  public setExpanded(expanded: boolean): void {
    if (this.isExpanded === expanded) return
    this.toggle()
  }

  private formatNum(val: number): string {
    if (val >= 10000) return `${(val / 10000).toFixed(1)}万`
    if (val >= 1000) return `${(val / 1000).toFixed(1)}k`
    return `${Math.round(val)}`
  }

  /**
   * 随帧轻量更新（内部自带 350ms 节流与脏检查）
   */
  public update(stats: HeroBattleStatEntry[], force: boolean = false): void {
    if (!this.isExpanded && !force) return

    const now = this.scene.time?.now ?? Date.now()
    if (!force && now - this.lastRefreshMs < 350) return
    this.lastRefreshMs = now

    const sig = stats
      .map(s => `${s.heroId}:${s.directDamage}:${s.reactionDamage}:${s.reactionCount}:${s.aegisBrokenGrids}`)
      .join('|')
    if (!force && sig === this.lastSignature) return
    this.lastSignature = sig

    this.renderBody(stats)
  }

  private renderBody(stats: HeroBattleStatEntry[]): void {
    this.bodyContainer.removeAll(true)

    const W = BattleDamageStatsPanel.PANEL_W
    const rowCount = Math.max(1, stats.length)
    const H = 34 + rowCount * BattleDamageStatsPanel.ROW_H + 8

    const bg = this.scene.add.graphics()
    bg.fillStyle(InkColor.paperPanel, 0.94)
    bg.fillRoundedRect(0, 0, W, H, 6)
    bg.lineStyle(1.2, InkColor.ink, 0.7)
    bg.strokeRoundedRect(0, 0, W, H, 6)
    this.bodyContainer.add(bg)

    // 顶部图例说明：墨=直伤 / 彩=相生 (80/20共鸣拆算)
    const header = inkText(this.scene, 10, 14, '直伤(墨) + 相生共鸣(五行色)', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.bodyContainer.add(header)

    if (stats.length === 0) {
      const emptyTxt = inkText(this.scene, W / 2, 46, '尚未派遣武将出阵', {
        size: 12,
        color: InkText.faint,
        originX: 0.5,
        originY: 0.5
      })
      this.bodyContainer.add(emptyTxt)
      return
    }

    const teamTotal = Math.max(1, stats.reduce((sum, s) => sum + s.totalDamage, 0))

    stats.forEach((entry, idx) => {
      const ry = 30 + idx * BattleDamageStatsPanel.ROW_H
      const wxStyle = INK_WUXING[(entry.wuXing as WuXing) || 'wood'] || INK_WUXING.wood
      const sharePct = entry.totalDamage > 0 ? Math.round((entry.totalDamage / teamTotal) * 100) : 0
      const isMvp = idx === 0 && entry.totalDamage > 0

      // 1. 魁首朱砂小印或序号
      const prefix = isMvp ? '【魁】' : `${idx + 1}.`
      const nameTxt = inkText(
        this.scene,
        10,
        ry + 8,
        `${prefix}${entry.heroName}  相生×${entry.reactionCount}`,
        {
          size: 12,
          color: isMvp ? InkText.cinnabar : InkText.strong,
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )

      const valTxt = inkText(
        this.scene,
        W - 10,
        ry + 8,
        `${this.formatNum(entry.totalDamage)} (${sharePct}%)`,
        {
          size: 12,
          color: InkText.ink,
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
      this.bodyContainer.add([nameTxt, valTxt])

      // 2. 双色进度条（左段浓墨 = 直伤，右段本命五行色 = 相生反应伤害）
      const barX = 10
      const barY = ry + 20
      const barW = W - 20
      const barH = 7

      const barGfx = this.scene.add.graphics()
      barGfx.fillStyle(InkColor.paperDeep, 0.9)
      barGfx.fillRoundedRect(barX, barY, barW, barH, 3)

      if (entry.totalDamage > 0) {
        const totalRatio = Math.min(1, entry.totalDamage / teamTotal)
        const fillW = Math.max(6, Math.round(barW * totalRatio))
        const directRatio = entry.directDamage / entry.totalDamage
        const directW = Math.round(fillW * directRatio)
        const rxW = Math.max(0, fillW - directW)

        if (directW > 0) {
          barGfx.fillStyle(InkColor.ink, 0.85)
          barGfx.fillRect(barX, barY, directW, barH)
        }
        if (rxW > 0) {
          barGfx.fillStyle(wxStyle.border, 0.95)
          barGfx.fillRect(barX + directW, barY, rxW, barH)
        }
      }
      barGfx.lineStyle(0.8, InkColor.inkFaint, 0.5)
      barGfx.strokeRoundedRect(barX, barY, barW, barH, 3)
      this.bodyContainer.add(barGfx)
    })
  }

  public destroy(): void {
    this.rootContainer.destroy()
  }
}
