import Phaser from 'phaser'
import { InkColor, InkText, inkText } from './InkTheme'
import { AugmentManager } from '@/core/augment/AugmentManager'

/**
 * 军师军令令牌（二合一极简图标：有令抽策 · 无令览策）
 * - 就绪态（有待选锦囊）：朱砂脉动高亮 + 右上角墨金待选数，点击开启三选一；
 * - 平时态（蓄气中）：宣纸素印 + 外圈石绿蓄气弧，已得锦囊 > 0 时右下角轻标策数，点击直接查阅已修得锦囊。
 */
export class EnergyGaugeBar extends Phaser.GameObjects.Container {
  private augmentManager: AugmentManager
  private onOpenModalCallback: () => void
  private onViewStatusCallback?: () => void

  private iconGfx: Phaser.GameObjects.Graphics
  private glyphText: Phaser.GameObjects.Text
  private badgeBg: Phaser.GameObjects.Graphics
  private badgeText: Phaser.GameObjects.Text
  private pulseTween?: Phaser.Tweens.Tween
  private lastRenderSig: string = ''

  // 经典圭首修长长五边形令牌（宽 15 × 高 24.5，1:1.63 挺拔比例，告别矮胖屋顶感）
  private readonly pentagonPts: ReadonlyArray<readonly [number, number]> = [
    [0, -13.0],    // 圭顶尖
    [7.5, -8.2],   // 右折肩
    [7.5, 11.5],   // 右底角
    [-7.5, 11.5],  // 左底角
    [-7.5, -8.2]   // 左折肩
  ]

  private readonly innerPentagonPts: ReadonlyArray<readonly [number, number]> = [
    [0, -10.6],
    [5.4, -6.9],
    [5.4, 9.4],
    [-5.4, 9.4],
    [-5.4, -6.9]
  ]

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    augmentManager: AugmentManager,
    onOpenModal: () => void,
    onViewStatus?: () => void
  ) {
    super(scene, Math.round(x), Math.round(y))
    this.augmentManager = augmentManager
    this.onOpenModalCallback = onOpenModal
    this.onViewStatusCallback = onViewStatus

    this.iconGfx = scene.add.graphics()
    this.add(this.iconGfx)

    // 牌心楷体「令」字正印（3x 超采样锐利字形，替换粗糙折线）
    this.glyphText = inkText(scene, 0, 2, '令', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.add(this.glyphText)

    this.badgeBg = scene.add.graphics()
    this.add(this.badgeBg)

    this.badgeText = inkText(scene, 9, -10, '', {
      size: 12,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    this.badgeText.setVisible(false)
    this.add(this.badgeText)

    // 点击交互：有待选军令则拆策三选一，无待选则查阅已得锦囊
    this.setSize(34, 30)
    this.setInteractive({ useHandCursor: true })
    this.on('pointerover', () => {
      if (!this.pulseTween) this.setScale(1.07)
    })
    this.on('pointerout', () => {
      if (!this.pulseTween) this.setScale(1)
    })
    this.on('pointerdown', () => {
      if (this.augmentManager.getReadyCount() > 0) {
        this.onOpenModalCallback()
      } else {
        this.onViewStatusCallback?.()
      }
    })

    this.updateProgress()

    this.setDepth(26)
    scene.add.existing(this)
  }

  private drawPolygonPath(
    g: Phaser.GameObjects.Graphics,
    pts: ReadonlyArray<readonly [number, number]>,
    offsetX: number = 0,
    offsetY: number = 0
  ): void {
    g.beginPath()
    g.moveTo(pts[0][0] + offsetX, pts[0][1] + offsetY)
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i][0] + offsetX, pts[i][1] + offsetY)
    }
    g.closePath()
  }

  /**
   * 沿长五边形外缘顺时针绘制石绿蓄气进度边
   */
  private drawPentagonProgress(progress: number): void {
    const pts = this.pentagonPts
    const segLens: number[] = []
    let totalLen = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      segLens.push(len)
      totalLen += len
    }

    let remaining = totalLen * Math.max(0, Math.min(1, progress))
    const g = this.iconGfx
    g.lineStyle(2.1, 0x3b7a42, 0.96)
    g.beginPath()
    g.moveTo(pts[0][0], pts[0][1])

    for (let i = 0; i < pts.length && remaining > 0; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const len = segLens[i]
      if (remaining >= len) {
        g.lineTo(b[0], b[1])
        remaining -= len
      } else {
        const t = remaining / len
        g.lineTo(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        remaining = 0
      }
    }
    g.strokePath()
  }

  /**
   * 绘制正宗古风圭首长五边形军令令牌（修长木/朱漆牌身 + 立体侧阴 + 顶端系孔 + 牌心楷书「令」 + 底部短穗）
   */
  private drawTokenIcon(isReady: boolean, progress: number): void {
    const g = this.iconGfx
    const fillCol = isReady ? 0xa82720 : 0xdec99e
    const shadeCol = isReady ? 0x821a14 : 0xc4aa77
    const edgeCol = isReady ? 0xe3b84c : 0x3b2b1a
    const innerCol = isReady ? 0xf7de8a : 0x8f6626
    const tasselCol = isReady ? 0xe3b84c : 0xa62b24

    // 1. 底部微缩丝穗（先绘于牌身下方，露出 2.5px 俏皮短穗）
    g.fillStyle(tasselCol, 0.94)
    g.fillCircle(0, 12.1, 1.2)
    g.lineStyle(1.1, tasselCol, 0.9)
    g.lineBetween(0, 12.1, -1.6, 14.3)
    g.lineBetween(0, 12.1, 0, 14.5)
    g.lineBetween(0, 12.1, 1.6, 14.3)

    // 2. 贴底微影
    g.fillStyle(0x18130e, 0.18)
    this.drawPolygonPath(g, this.pentagonPts, 1.0, 1.4)
    g.fillPath()

    // 3. 修长长五边形令牌本体
    g.fillStyle(fillCol, 0.98)
    this.drawPolygonPath(g, this.pentagonPts)
    g.fillPath()

    // 4. 右侧立体斜切木/漆阴面（增强实物厚重感）
    g.fillStyle(shadeCol, 0.42)
    g.beginPath()
    g.moveTo(2.4, -11.4)
    g.lineTo(7.5, -8.2)
    g.lineTo(7.5, 11.5)
    g.lineTo(2.4, 11.5)
    g.closePath()
    g.fillPath()

    // 5. 外沿古铜/鎏金描边
    g.lineStyle(isReady ? 1.8 : 1.35, edgeCol, 0.96)
    this.drawPolygonPath(g, this.pentagonPts)
    g.strokePath()

    // 6. 蓄气态沿长五边形五边顺时针描出石绿进度
    if (!isReady && progress > 0.02) {
      this.drawPentagonProgress(progress)
    }

    // 7. 牌面微缩内刻金边框
    g.lineStyle(0.85, innerCol, 0.62)
    this.drawPolygonPath(g, this.innerPentagonPts)
    g.strokePath()

    // 8. 圭首顶端系绳穿孔
    g.fillStyle(InkColor.paperPanel, 0.98)
    g.fillCircle(0, -8.6, 1.3)
    g.lineStyle(0.9, innerCol, 0.95)
    g.strokeCircle(0, -8.6, 1.3)

    // 9. 更新牌心正楷「令」字色彩
    this.glyphText.setColor(isReady ? '#fdf5dc' : InkText.strong)
  }

  /**
   * 刷新长五边形军令令牌蓄气边与就绪角标（已得策印已独立展示在左上战功录侧遗物栏）
   */
  public updateProgress(): void {
    const readyCount = this.augmentManager.getReadyCount()
    const progress = Math.max(0, Math.min(1, this.augmentManager.getEnergyProgress()))
    const sig = `${readyCount}:${Math.round(progress * 60)}`
    if (sig === this.lastRenderSig) return
    this.lastRenderSig = sig

    this.iconGfx.clear()
    this.badgeBg.clear()

    if (readyCount > 0) {
      // 就绪态：朱砂鎏金长五边形令牌 + 脉动 + 右上墨金待选数自适应胶囊角标（兼容两位数）
      this.drawTokenIcon(true, 1)

      const countStr = `${readyCount}`
      const pillW = countStr.length >= 2 ? Math.max(18, countStr.length * 8 + 6) : 14
      const pillH = 14
      const bx = 9
      const by = -10
      this.badgeBg.fillStyle(0x26211c, 0.96)
      this.badgeBg.fillRoundedRect(bx - pillW / 2, by - pillH / 2, pillW, pillH, 7)
      this.badgeBg.lineStyle(1, 0xe3b84c, 0.96)
      this.badgeBg.strokeRoundedRect(bx - pillW / 2, by - pillH / 2, pillW, pillH, 7)
      this.badgeText.setPosition(bx, by)
      this.badgeText.setColor('#fdfbf7')
      this.badgeText.setText(countStr)
      this.badgeText.setVisible(true)

      if (!this.pulseTween) {
        this.pulseTween = this.scene.tweens.add({
          targets: this,
          scaleX: 1.07,
          scaleY: 1.07,
          duration: 500,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        })
      }
    } else {
      // 蓄气态：古木长五边形令牌 + 沿边石绿蓄气进度（无多余角标）
      if (this.pulseTween) {
        this.pulseTween.stop()
        this.pulseTween = undefined
        this.setScale(1)
      }

      this.drawTokenIcon(false, progress)
      this.badgeText.setVisible(false)
    }
  }

  destroy(fromScene?: boolean): void {
    if (this.pulseTween) {
      this.pulseTween.stop()
    }
    super.destroy(fromScene)
  }
}
