import Phaser from 'phaser'
import { EndlessBeaconTier, EndlessModeManager } from '@/core/level/EndlessModeManager'
import { WeatherSystem } from '@/core/battle/WeatherSystem'
import { InkColor, InkText, inkText } from './InkTheme'
import { SoundFX } from '@/effects/SoundFX'

const TIER_COLORS: Record<EndlessBeaconTier, { bg: number; border: number; text: string; roman: string }> = {
  0: { bg: InkColor.paperDeep, border: InkColor.ink, text: InkText.strong, roman: '阵' },
  1: { bg: 0xb56b26, border: 0x7d4512, text: '#8c4e15', roman: 'Ⅰ' },
  2: { bg: 0x3b5984, border: 0x223859, text: '#264673', roman: 'Ⅱ' },
  3: { bg: 0x9e2b25, border: 0x691813, text: InkText.cinnabar, roman: 'Ⅲ' }
}

/**
 * 烽火战阵浮笺（点击顶部中匾波次 / 「烽火Ⅰ·Ⅱ·Ⅲ」区域展开的非阻断水墨详卡）
 *
 * - 无尽模式（Wave 16+）：清晰呈现当前烽火层级（八门重锁 / 双象疾电 / 极境北伐）、
 *   元素附着窗口、Boss 铁壁加格、敌军实时强度倍率、灵石保底分位与三重烽火进阶标尺；
 * - 战役模式（Wave 1~15）：呈现三段天时与统帅节拍预告及第 15 波破关衔接说明。
 */
export class WaveBeaconPopover extends Phaser.GameObjects.Container {
  private dismissMask: Phaser.GameObjects.Rectangle
  private onCloseCallback?: () => void
  private onEscKey: () => void
  private isClosing: boolean = false

  constructor(
    scene: Phaser.Scene,
    currentWave: number,
    isEndless: boolean,
    levelName: string,
    weatherSystem: WeatherSystem,
    anchorX: number,
    onClose?: () => void
  ) {
    const viewW = scene.cameras.main.width
    const viewH = scene.cameras.main.height
    const cardW = 416
    const cardX = Math.max(12, Math.min(viewW - cardW - 12, Math.round(viewW / 2 - cardW / 2)))
    const cardY = 46

    super(scene, cardX, cardY)
    this.onCloseCallback = onClose
    this.setDepth(45)

    // 1. 透明卡外点击收起层
    this.dismissMask = scene.add.rectangle(0, 0, viewW, viewH, 0x000000, 0.001)
    this.dismissMask.setOrigin(0, 0)
    this.dismissMask.setDepth(44)
    this.dismissMask.setInteractive()
    this.dismissMask.on('pointerdown', () => this.close())
    this.onEscKey = () => this.close()
    scene.input.keyboard?.on('keydown-ESC', this.onEscKey)

    const bgGfx = scene.add.graphics()
    this.add(bgGfx)

    const safeWave = Math.max(1, currentWave)
    const beacon = EndlessModeManager.getBeaconTierInfo(safeWave)
    const mult = EndlessModeManager.getStatMultiplier(safeWave)
    const tierStyle = TIER_COLORS[beacon.tier]
    const padX = 16
    const innerW = cardW - padX * 2
    let cursorY = 14

    // === 区块 1：卷首（烽火/战阵徽标 + 阶名 + 波次胶囊 + 副标题 + 关闭叉） ===
    const emblemSize = 36
    const emblemGfx = scene.add.graphics()
    emblemGfx.fillStyle(tierStyle.bg, beacon.tier > 0 ? 0.94 : 0.96)
    emblemGfx.fillRoundedRect(padX, cursorY, emblemSize, emblemSize, 6)
    emblemGfx.lineStyle(1.2, InkColor.ink, beacon.tier > 0 ? 0.55 : 0.45)
    emblemGfx.strokeRoundedRect(padX, cursorY, emblemSize, emblemSize, 6)
    this.drawBeaconEmblem(emblemGfx, padX + emblemSize / 2, cursorY + emblemSize / 2, beacon.tier)
    this.add(emblemGfx)

    const titleX = padX + emblemSize + 12
    const titleText = inkText(scene, titleX, cursorY + 10, beacon.title, {
      size: 17,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.add(titleText)

    const waveBadgeLabel = isEndless ? `第 ${safeWave} 波` : `第 ${safeWave} / 15 波`
    const pillX = Math.round(titleX + titleText.width + 10)
    const pillTxt = inkText(scene, pillX + 7, cursorY + 10, waveBadgeLabel, {
      size: 12,
      color: InkText.wash,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const pillW = Math.round(pillTxt.width + 14)
    const pillBg = scene.add.graphics()
    pillBg.fillStyle(InkColor.paperDeep, 0.92)
    pillBg.fillRoundedRect(pillX, cursorY + 1, pillW, 18, 3)
    pillBg.lineStyle(1, InkColor.inkFaint, 0.42)
    pillBg.strokeRoundedRect(pillX, cursorY + 1, pillW, 18, 3)
    this.add([pillBg, pillTxt])

    const spdPct = Math.round((mult.speedMultiplier - 1) * 100)
    const subStr =
      beacon.tier > 0
        ? `百战无尽北伐 · 敌军生命 ×${mult.healthMultiplier.toFixed(2)} · 移速 +${spdPct}%`
        : `${levelName} · 敌军生命 ×${mult.healthMultiplier.toFixed(2)}`
    const subText = inkText(scene, titleX, cursorY + 29, subStr, {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.add(subText)

    // 右上角极简合卷「×」按钮
    const closeHit = scene.add.rectangle(cardW - 22, cursorY + 11, 26, 26, 0x000000, 0)
    closeHit.setInteractive({ useHandCursor: true })
    const closeTxt = inkText(scene, cardW - 22, cursorY + 11, '×', {
      size: 17,
      color: InkText.faint,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    closeHit.on('pointerover', () => closeTxt.setColor(InkText.cinnabar))
    closeHit.on('pointerout', () => closeTxt.setColor(InkText.faint))
    closeHit.on('pointerdown', () => this.close())
    this.add([closeHit, closeTxt])

    cursorY += emblemSize + 10

    // === 区块 2：三项核心战局指标卡 ===
    const statH = 38
    const statGap = 8
    const statW = Math.floor((innerW - statGap * 2) / 3)
    const metrics = [
      {
        label: '元素附着窗',
        value: `${(beacon.attachmentDurationMs / 1000).toFixed(1)}s`,
        color: beacon.attachmentDurationMs < 2500 ? InkText.cinnabar : InkText.strong
      },
      {
        label: '统帅五行铁壁',
        value: beacon.bossExtraAegisGrids > 0 ? `+${beacon.bossExtraAegisGrids} 格` : '标准',
        color: beacon.bossExtraAegisGrids > 0 ? '#8c4e15' : InkText.strong
      },
      {
        label: '灵石保底分位',
        value: beacon.gemMinRollPercentile > 0 ? `+${Math.round(beacon.gemMinRollPercentile * 100)}%` : '基准',
        color: beacon.gemMinRollPercentile > 0 ? '#2e6b47' : InkText.wash
      }
    ]

    metrics.forEach((m, idx) => {
      const mx = padX + idx * (statW + statGap)
      const mg = scene.add.graphics()
      mg.fillStyle(InkColor.paperDeep, 0.7)
      mg.fillRoundedRect(mx, cursorY, statW, statH, 4)
      mg.lineStyle(1, InkColor.ink, 0.14)
      mg.strokeRoundedRect(mx, cursorY, statW, statH, 4)

      const valT = inkText(scene, Math.round(mx + statW / 2), cursorY + 13, m.value, {
        size: 14,
        color: m.color,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const lblT = inkText(scene, Math.round(mx + statW / 2), cursorY + 29, m.label, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      this.add([mg, valT, lblT])
    })

    cursorY += statH + 10

    // === 区块 3：当前阶段生效规则 / 战役三段节拍 ===
    if (beacon.tier > 0) {
      cursorY = this.addRuleRow(
        scene,
        padX,
        cursorY,
        innerW,
        '重锁',
        0xb56b26,
        'Boss 五行铁壁额外 +2 格；同种相生连续破壁效率减半，鼓励多系交替破盾'
      )
      cursorY += 7

      if (beacon.tier >= 2) {
        cursorY = this.addRuleRow(
          scene,
          padX,
          cursorY,
          innerW,
          '双象',
          0x3b5984,
          '每 5 波同时降临主、伴双天时（敌军同享双天时增幅），元素附着窗口收紧至 2.0s'
        )
        cursorY += 7
      }

      if (beacon.tier >= 3) {
        cursorY = this.addRuleRow(
          scene,
          padX,
          cursorY,
          innerW,
          '魔神',
          0x9e2b25,
          '全精英与统帅 Boss 携带复合双词缀高压冲阵，全面考验阵脉与破壁构筑'
        )
        cursorY += 7
      }

      cursorY = this.addRuleRow(
        scene,
        padX,
        cursorY,
        innerW,
        '嘉赏',
        0x3b6e44,
        `掉落灵石基础词条保底分位 +${Math.round(beacon.gemMinRollPercentile * 100)}%；每 5 波自动增补 1 军令与 1 枚易策令`
      )
      cursorY += 10

      // 三重烽火进阶标尺
      const divGfx = scene.add.graphics()
      divGfx.lineStyle(1, InkColor.ink, 0.14)
      divGfx.lineBetween(padX, cursorY, cardW - padX, cursorY)
      this.add(divGfx)
      cursorY += 8

      const ladderItems: Array<{ tier: EndlessBeaconTier; label: string; range: string }> = [
        { tier: 1, label: '烽火Ⅰ · 重锁', range: '16~25波' },
        { tier: 2, label: '烽火Ⅱ · 双象', range: '26~35波' },
        { tier: 3, label: '烽火Ⅲ · 极境', range: '36波+' }
      ]
      const segGap = 6
      const segW = Math.floor((innerW - segGap * 2) / 3)
      const segH = 34
      ladderItems.forEach((item, idx) => {
        const sx = padX + idx * (segW + segGap)
        const isCurrent = item.tier === beacon.tier
        const isPassed = item.tier < beacon.tier
        const st = TIER_COLORS[item.tier]

        const sg = scene.add.graphics()
        sg.fillStyle(isCurrent ? st.bg : InkColor.paperDeep, isCurrent ? 0.94 : isPassed ? 0.55 : 0.72)
        sg.fillRoundedRect(sx, cursorY, segW, segH, 4)
        sg.lineStyle(isCurrent ? 1.4 : 1, isCurrent ? 0xd4af37 : InkColor.ink, isCurrent ? 0.95 : 0.22)
        sg.strokeRoundedRect(sx, cursorY, segW, segH, 4)

        const t1 = inkText(scene, Math.round(sx + segW / 2), cursorY + 11, item.label, {
          size: 12,
          color: isCurrent ? '#fdfbf7' : InkText.strong,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const t2 = inkText(scene, Math.round(sx + segW / 2), cursorY + 25, item.range, {
          size: 12,
          color: isCurrent ? '#f5df9c' : InkText.faint,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        this.add([sg, t1, t2])
      })
      cursorY += segH + 10
    } else {
      // 战役模式：三段天时与统帅节拍
      const curSeg = weatherSystem.getSegmentIndex(safeWave)
      const w0 = weatherSystem.getWeatherForSegment(0)
      const w1 = weatherSystem.getWeatherForSegment(1)
      const segments = [
        { seg: 0, range: '1~5 波', desc: `天时【${w0.name}】· 先锋统帅【${w0.vanguardBossName}】` },
        { seg: 1, range: '6~10 波', desc: `天时【${w1.name}】· 中军统帅【${w1.vanguardBossName}】` },
        { seg: 2, range: '11~15 波', desc: '天时【晴空朗日】· 终局决战本卷镇守主帅' }
      ]

      for (const s of segments) {
        const active = s.seg === curSeg
        const rowBg = scene.add.graphics()
        rowBg.fillStyle(active ? 0xefe5d0 : InkColor.paperDeep, active ? 0.92 : 0.52)
        rowBg.fillRoundedRect(padX, cursorY, innerW, 24, 4)
        if (active) {
          rowBg.fillStyle(InkColor.cinnabar, 0.9)
          rowBg.fillRoundedRect(padX, cursorY, 3, 24, 1.5)
        }
        const rTag = inkText(scene, padX + 10, cursorY + 12, s.range, {
          size: 12,
          color: active ? InkText.cinnabar : InkText.faint,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const rDesc = inkText(scene, padX + 68, cursorY + 12, s.desc, {
          size: 12,
          color: active ? InkText.strong : InkText.wash,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        this.add([rowBg, rTag, rDesc])
        cursorY += 28
      }

      cursorY += 2
      const footerTip = inkText(
        scene,
        padX,
        cursorY,
        '击败第 15 波镇守主帅后，可凯旋班师或无缝踏入第 16 波【一重烽火】无尽北伐',
        {
          size: 12,
          color: InkText.faint,
          bold: true,
          originX: 0,
          originY: 0,
          wrapWidth: innerW,
          lineSpacing: 3
        }
      )
      this.add(footerTip)
      cursorY += Math.ceil(footerTip.height) + 10
    }

    // === 最终精准绘制宣纸底板、双框与顶部指向波次区的无缝三角指角 ===
    const cardH = Math.round(cursorY)
    const caretX = Math.max(24, Math.min(cardW - 24, Math.round(anchorX - cardX)))

    const cardHit = scene.add.rectangle(cardW / 2, cardH / 2, cardW, cardH, 0x000000, 0)
    cardHit.setInteractive()
    this.addAt(cardHit, 0)

    bgGfx.fillStyle(0x18130e, 0.18)
    bgGfx.fillRoundedRect(2, 4, cardW, cardH, 6)
    bgGfx.fillStyle(InkColor.paper, 0.98)
    bgGfx.fillRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1.4, InkColor.ink, 0.68)
    bgGfx.strokeRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1, tierStyle.border, 0.28)
    bgGfx.strokeRoundedRect(3.5, 3.5, cardW - 7, cardH - 7, 4)

    bgGfx.fillStyle(InkColor.paper, 0.99)
    bgGfx.fillTriangle(caretX - 7, 1.8, caretX, -6, caretX + 7, 1.8)
    bgGfx.lineStyle(1.35, InkColor.ink, 0.68)
    bgGfx.lineBetween(caretX - 7, 0, caretX, -6)
    bgGfx.lineBetween(caretX, -6, caretX + 7, 0)

    this.setAlpha(0)
    this.setY(cardY - 6)
    scene.add.existing(this)
    scene.tweens.add({
      targets: this,
      alpha: 1,
      y: cardY,
      duration: 140,
      ease: 'Cubic.easeOut'
    })
    SoundFX.whoosh(0.18)
  }

  /**
   * 绘制卷首矢量烽火 / 战阵微印
   */
  private drawBeaconEmblem(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    tier: EndlessBeaconTier
  ): void {
    if (tier === 0) {
      // 战役破关期：交叉双戈战阵意象
      g.lineStyle(1.6, InkColor.inkStrong, 0.9)
      g.lineBetween(cx - 8, cy + 8, cx + 8, cy - 8)
      g.lineBetween(cx + 8, cy + 8, cx - 8, cy - 8)
      g.fillStyle(InkColor.cinnabar, 0.92)
      g.fillCircle(cx, cy, 3)
      return
    }

    // 烽火台底座 + 冲天焰舌（随重数递增焰光层次）
    g.fillStyle(0xfdfbf7, 0.92)
    g.beginPath()
    g.moveTo(cx - 7, cy + 9)
    g.lineTo(cx - 5, cy + 3)
    g.lineTo(cx + 5, cy + 3)
    g.lineTo(cx + 7, cy + 9)
    g.closePath()
    g.fillPath()

    // 烽火焰苗
    g.fillStyle(0xf5d67b, 0.96)
    g.beginPath()
    g.moveTo(cx, cy - 10)
    g.lineTo(cx + 6, cy - 1)
    g.lineTo(cx + 3.5, cy + 3)
    g.lineTo(cx - 3.5, cy + 3)
    g.lineTo(cx - 6, cy - 1)
    g.closePath()
    g.fillPath()

    // 焰心
    g.fillStyle(0xfdfbf7, 0.95)
    g.fillCircle(cx, cy - 1, 2.2)

    // 顶部星点标示烽火重数（1~3 颗金珠）
    const dots = tier
    for (let i = 0; i < dots; i++) {
      const dx = (i - (dots - 1) / 2) * 5
      g.fillStyle(0xf5d67b, 1)
      g.fillCircle(cx + dx, cy - 12.5, 1.4)
    }
  }

  private addRuleRow(
    scene: Phaser.Scene,
    x: number,
    y: number,
    innerW: number,
    tagLabel: string,
    tagColor: number,
    content: string
  ): number {
    const tagW = 38
    const tagH = 19
    const tagGfx = scene.add.graphics()
    tagGfx.fillStyle(tagColor, 0.92)
    tagGfx.fillRoundedRect(x, y + 1, tagW, tagH, 3)
    const tagTxt = inkText(scene, Math.round(x + tagW / 2), Math.round(y + 1 + tagH / 2), tagLabel, {
      size: 12,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const bodyTxt = inkText(scene, x + tagW + 8, y + 1, content, {
      size: 12,
      color: InkText.ink,
      bold: true,
      originX: 0,
      originY: 0,
      wrapWidth: innerW - tagW - 8,
      lineSpacing: 4
    })

    this.add([tagGfx, tagTxt, bodyTxt])
    return y + Math.max(tagH + 2, Math.ceil(bodyTxt.height) + 2)
  }

  public close(): void {
    if (this.isClosing) return
    this.isClosing = true
    this.scene?.input?.keyboard?.off('keydown-ESC', this.onEscKey)
    this.dismissMask?.destroy()
    this.onCloseCallback?.()
    this.destroy()
  }
}
