import Phaser from 'phaser'
import { HeroBattleStatEntry, WuXing } from '@/types'
import { WUXING_PALETTE } from '@/data/mechanics'
import { InkColor, InkText, inkText } from './InkTheme'

/**
 * 局内可折叠微型【战功录】（V3 宋明水墨版 · 与结算页战功榜色系/双色条完全同构）
 * 实时透视直伤（深墨）vs 五行相生反应伤害（矿物五行色）占比与协同次数
 */
export class BattleDamageStatsPanel {
  private scene: Phaser.Scene
  private rootContainer: Phaser.GameObjects.Container
  private bodyContainer: Phaser.GameObjects.Container
  private toggleBtnGfx: Phaser.GameObjects.Graphics
  private toggleBtnText: Phaser.GameObjects.Text
  private isExpanded: boolean = false
  private isHovered: boolean = false
  private lastRefreshMs: number = 0
  private lastSignature: string = '__init__'
  private lastStats: HeroBattleStatEntry[] = []

  private readonly btnX: number
  private static readonly BTN_W = 98
  private static readonly BTN_H = 28
  private static readonly PANEL_W = 248
  private static readonly ROW_H = 38

  constructor(scene: Phaser.Scene, x: number, y: number, align: 'left' | 'right' = 'left') {
    this.scene = scene
    this.rootContainer = scene.add.container(Math.round(x), Math.round(y))
    this.rootContainer.setDepth(42)

    const btnW = BattleDamageStatsPanel.BTN_W
    const btnH = BattleDamageStatsPanel.BTN_H
    this.btnX = align === 'left' ? 0 : -btnW
    const btnCenterX = Math.round(this.btnX + btnW / 2)

    this.toggleBtnGfx = scene.add.graphics()
    this.redrawToggleButton()

    this.toggleBtnText = inkText(scene, btnCenterX - 5, Math.round(btnH / 2), '战功录', {
      size: 12,
      color: '#1f1b16',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const hit = scene.add
      .zone(btnCenterX, Math.round(btnH / 2), btnW, btnH)
      .setInteractive({ useHandCursor: true })

    hit.on('pointerover', () => {
      this.isHovered = true
      this.redrawToggleButton()
    })
    hit.on('pointerout', () => {
      this.isHovered = false
      this.redrawToggleButton()
    })
    hit.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation()
        this.toggle()
      }
    )

    this.bodyContainer = scene.add.container(
      align === 'left' ? 0 : -BattleDamageStatsPanel.PANEL_W,
      btnH + 6
    )
    this.bodyContainer.setVisible(false)

    this.rootContainer.add([this.toggleBtnGfx, this.toggleBtnText, hit, this.bodyContainer])
  }

  private redrawToggleButton(): void {
    const g = this.toggleBtnGfx
    const w = BattleDamageStatsPanel.BTN_W
    const h = BattleDamageStatsPanel.BTN_H
    g.clear()
    g.fillStyle(this.isHovered ? 0xf3ece0 : 0xfcf9f2, 0.97)
    g.fillRoundedRect(this.btnX, 0, w, h, 5)
    g.lineStyle(
      1.2,
      this.isExpanded || this.isHovered ? InkColor.cinnabar : InkColor.inkFaint,
      this.isExpanded || this.isHovered ? 0.85 : 0.65
    )
    g.strokeRoundedRect(this.btnX, 0, w, h, 5)
    g.fillStyle(this.isExpanded ? InkColor.cinnabar : InkColor.inkStrong, 0.94)
    g.fillRoundedRect(this.btnX, 0, 3.5, h, { tl: 5, bl: 5, tr: 0, br: 0 })

    // 右侧矢量水墨折角箭头（与「下波敌情」「藏卷」微标统一锐利风格）
    const ax = this.btnX + w - 13
    const ay = Math.round(h / 2)
    g.lineStyle(1.5, this.isExpanded ? InkColor.cinnabar : InkColor.inkStrong, 0.85)
    g.beginPath()
    if (this.isExpanded) {
      g.moveTo(ax - 3.5, ay - 1.5)
      g.lineTo(ax, ay + 2.5)
      g.lineTo(ax + 3.5, ay - 1.5)
    } else {
      g.moveTo(ax - 2, ay - 3.5)
      g.lineTo(ax + 2, ay)
      g.lineTo(ax - 2, ay + 3.5)
    }
    g.strokePath()
  }

  public toggle(): void {
    this.isExpanded = !this.isExpanded
    this.toggleBtnText.setColor(this.isExpanded ? InkText.cinnabar : '#1f1b16')
    this.redrawToggleButton()
    this.bodyContainer.setVisible(this.isExpanded)
    this.lastSignature = '__dirty__'
    if (this.isExpanded) {
      this.renderBody(this.lastStats)
    }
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
    this.lastStats = stats
    if (!this.isExpanded && !force) return

    const now = this.scene.time?.now ?? Date.now()
    if (!force && now - this.lastRefreshMs < 350) return
    this.lastRefreshMs = now

    const sig =
      stats.length === 0
        ? '__empty__'
        : stats
            .map(
              (s) =>
                `${s.heroId}:${s.directDamage}:${s.reactionDamage}:${s.reactionCount}:${s.aegisBrokenGrids}`
            )
            .join('|')
    if (!force && sig === this.lastSignature) return
    this.lastSignature = sig

    this.renderBody(stats)
  }

  private renderBody(stats: HeroBattleStatEntry[]): void {
    this.bodyContainer.removeAll(true)

    const W = BattleDamageStatsPanel.PANEL_W
    const rowCount = Math.max(1, stats.length)
    const H = 36 + rowCount * BattleDamageStatsPanel.ROW_H + 8

    // 拦截点击透传，防止误触战功录背后的武将或格子
    const blocker = this.scene.add
      .rectangle(W / 2, H / 2, W, H, 0x000000, 0.001)
      .setInteractive()
    blocker.on(
      'pointerdown',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
        ev?.stopPropagation?.()
      }
    )
    blocker.on(
      'pointerup',
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
        ev?.stopPropagation?.()
      }
    )
    this.bodyContainer.add(blocker)

    const bg = this.scene.add.graphics()
    bg.fillStyle(0xfcf9f2, 0.94)
    bg.fillRoundedRect(0, 0, W, H, 6)
    bg.lineStyle(1.2, InkColor.inkFaint, 0.62)
    bg.strokeRoundedRect(0, 0, W, H, 6)
    bg.fillStyle(InkColor.cinnabar, 0.94)
    bg.fillRoundedRect(0, 0, W, 3, { tl: 6, tr: 6, bl: 0, br: 0 })

    // 顶部双色图例（与结算页一致）
    bg.fillStyle(InkColor.inkStrong, 0.92)
    bg.fillRoundedRect(12, 12, 9, 9, 2)
    bg.fillStyle(InkColor.cinnabar, 0.92)
    bg.fillRoundedRect(64, 12, 9, 9, 2)
    bg.lineStyle(1, InkColor.inkFaint, 0.22)
    bg.lineBetween(10, 30, W - 10, 30)
    this.bodyContainer.add(bg)

    const legDirect = inkText(this.scene, 25, 16, '直伤', {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const legRx = inkText(this.scene, 77, 16, '相生共鸣', {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.bodyContainer.add([legDirect, legRx])

    if (stats.length === 0) {
      const emptyTxt = inkText(this.scene, Math.round(W / 2), 52, '尚未派遣武将出阵', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      this.bodyContainer.add(emptyTxt)
      return
    }

    const teamTotal = Math.max(1, stats.reduce((sum, s) => sum + s.totalDamage, 0))

    stats.forEach((entry, idx) => {
      const ry = 36 + idx * BattleDamageStatsPanel.ROW_H
      const pal = WUXING_PALETTE[(entry.wuXing as WuXing) || 'wood'] || WUXING_PALETTE.wood
      const sharePct =
        entry.totalDamage > 0 ? Math.round((entry.totalDamage / teamTotal) * 100) : 0
      const isMvp = idx === 0 && entry.totalDamage > 0

      // 1. 魁首朱砂小印或序号
      const rowG = this.scene.add.graphics()
      this.bodyContainer.add(rowG)

      let nameX = 12
      if (isMvp) {
        rowG.fillStyle(InkColor.cinnabar, 0.96)
        rowG.fillRoundedRect(12, ry + 1, 18, 18, 3)
        const mvpChar = inkText(this.scene, 21, ry + 10, '魁', {
          size: 12,
          color: '#fbf7ee',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        this.bodyContainer.add(mvpChar)
        nameX = 35
      } else {
        const rankTxt = inkText(this.scene, 12, ry + 10, `${idx + 1}.`, {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        this.bodyContainer.add(rankTxt)
        nameX = 28
      }

      const nameTxt = inkText(this.scene, nameX, ry + 10, entry.heroName, {
        size: 12,
        color: isMvp ? InkText.cinnabar : '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      this.bodyContainer.add(nameTxt)

      if (entry.reactionCount > 0) {
        const rxTxt = inkText(
          this.scene,
          Math.round(nameX + nameTxt.width + 6),
          ry + 10,
          `×${entry.reactionCount}`,
          {
            size: 12,
            color: pal.hex,
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )
        this.bodyContainer.add(rxTxt)
      }

      const valTxt = inkText(
        this.scene,
        W - 12,
        ry + 10,
        `${this.formatNum(entry.totalDamage)} (${sharePct}%)`,
        {
          size: 12,
          color: '#1f1b16',
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
      this.bodyContainer.add(valTxt)

      // 2. 圆角双色进度条（左段浓墨 = 直伤，右段本命五行矿物色 = 相生反应伤害）
      const barX = 12
      const barY = ry + 24
      const barW = W - 24
      const barH = 7

      rowG.fillStyle(0xe7e0d0, 0.95)
      rowG.fillRoundedRect(barX, barY, barW, barH, 3.5)

      if (entry.totalDamage > 0) {
        const totalRatio = Math.min(1, entry.totalDamage / teamTotal)
        const fillW = Math.max(7, Math.round(barW * totalRatio))
        const directRatio = entry.directDamage / entry.totalDamage
        const directW = Math.round(fillW * directRatio)
        const rxW = Math.max(0, fillW - directW)

        if (directW > 0) {
          rowG.fillStyle(InkColor.inkStrong, 0.88)
          rowG.fillRoundedRect(
            barX,
            barY,
            directW,
            barH,
            rxW > 0 ? { tl: 3.5, bl: 3.5, tr: 0, br: 0 } : 3.5
          )
        }
        if (rxW > 0) {
          rowG.fillStyle(pal.color, 0.96)
          rowG.fillRoundedRect(
            barX + directW,
            barY,
            rxW,
            barH,
            directW > 0 ? { tl: 0, bl: 0, tr: 3.5, br: 3.5 } : 3.5
          )
        }
      }
    })
  }

  public destroy(): void {
    this.rootContainer.destroy()
  }
}
