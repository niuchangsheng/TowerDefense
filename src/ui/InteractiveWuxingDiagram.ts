import Phaser from 'phaser'
import { WuXing } from '@/types'
import { InkColor, InkText, inkText } from '@/ui/InkTheme'
import { SoundFX } from '@/effects/SoundFX'
import { WUXING_PALETTE, WuXingColorSet } from '@/data/mechanics'

export interface InteractiveWuxingDiagramOptions {
  radius?: number
  nodeRadius?: number
  initialElement?: WuXing | null
  onSelect?: (element: WuXing | null) => void
  showLabels?: boolean
}

interface NodeData {
  element: WuXing
  angleDeg: number
  x: number
  y: number
  char: string
  sealChar: string
  counterTag: string
  palette: WuXingColorSet
  container: Phaser.GameObjects.Container
  discGraphics: Phaser.GameObjects.Graphics
  haloGraphics: Phaser.GameObjects.Graphics
  charText: Phaser.GameObjects.Text
  badgeText: Phaser.GameObjects.Text
}

interface ArcData {
  from: WuXing
  to: WuXing
  name: string
  startDeg: number
  endDeg: number
  midDeg: number
  graphics: Phaser.GameObjects.Graphics
  labelBg: Phaser.GameObjects.Graphics
  labelObj: Phaser.GameObjects.Text
  hitZone: Phaser.GameObjects.Zone
  midX: number
  midY: number
  pillW: number
  pillH: number
  hovered: boolean
}

/**
 * 矢量可交互五行相生命脉阵图（宋明水墨星盘版）
 *
 * 1. 严格对应《三国五行塔防》五大基础状态：金·裂、水·湿、木·毒、火·灼、土·重；
 * 2. 顺时针完整呈现五大双向相生连锁，选中任一法印时自动高亮「生我 → 本行 → 我生」三元脉络；
 * 3. 采用宋明矿物设色（泥金/花青/石绿/朱砂/赭石），全量字号 >= 12px 且像素坐标整数对齐，零裁剪无遮挡。
 */
export class InteractiveWuxingDiagram extends Phaser.GameObjects.Container {
  private radius: number
  private nodeRadius: number
  private centerRadius: number
  private onSelectCallback?: (element: WuXing | null) => void
  private selectedElement: WuXing | null = null
  private centerHovered: boolean = false

  private nodes: Map<WuXing, NodeData> = new Map()
  private arcs: ArcData[] = []
  private centerContainer!: Phaser.GameObjects.Container
  private centerBg!: Phaser.GameObjects.Graphics
  private centerTitle!: Phaser.GameObjects.Text
  private centerSub!: Phaser.GameObjects.Text
  private pulseTween?: Phaser.Tweens.Tween

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: InteractiveWuxingDiagramOptions = {}
  ) {
    super(scene, Math.round(x), Math.round(y))
    this.radius = Math.round(options.radius ?? 122)
    this.nodeRadius = Math.round(options.nodeRadius ?? 26)
    this.centerRadius = Math.round(Math.max(44, this.radius * 0.4))
    this.onSelectCallback = options.onSelect
    this.selectedElement = options.initialElement ?? null

    this.createBackground()
    this.createArcs()
    this.createNodes()
    this.createCenter()

    if (this.selectedElement) {
      this.applySelection(this.selectedElement, false)
    }

    scene.add.existing(this)
  }

  /**
   * 绘制古典星盘暗纹底盘（外周刻度环 + 相生轨道 + 内圈虚环）
   */
  private createBackground(): void {
    const bg = this.scene.add.graphics()
    const outerR = this.radius + this.nodeRadius + 10

    // 外圈星盘细线与淡宣底晕
    bg.fillStyle(InkColor.paperDeep, 0.22)
    bg.fillCircle(0, 0, outerR)
    bg.lineStyle(1.1, InkColor.inkFaint, 0.32)
    bg.strokeCircle(0, 0, outerR)
    bg.lineStyle(0.8, 0xa0782f, 0.25)
    bg.strokeCircle(0, 0, outerR - 3)

    // 10 道星盘干支刻度线（节点间与节点位均衡排布）
    bg.lineStyle(1.0, InkColor.inkFaint, 0.26)
    for (let i = 0; i < 10; i++) {
      const rad = Phaser.Math.DegToRad(270 + i * 36)
      const r0 = outerR - (i % 2 === 0 ? 7 : 4)
      const r1 = outerR
      bg.lineBetween(
        Math.cos(rad) * r0,
        Math.sin(rad) * r0,
        Math.cos(rad) * r1,
        Math.sin(rad) * r1
      )
    }

    // 相生主环淡墨轨线
    bg.lineStyle(1.2, 0x9b8a6d, 0.34)
    bg.strokeCircle(0, 0, this.radius)

    // 内圈虚线星轨
    const innerR = Math.round(this.radius * 0.56)
    bg.lineStyle(1.0, InkColor.inkFaint, 0.24)
    const dashCount = 20
    const step = (Math.PI * 2) / dashCount
    for (let i = 0; i < dashCount; i++) {
      const a0 = i * step + 0.06
      const a1 = (i + 1) * step - 0.1
      bg.beginPath()
      bg.arc(0, 0, innerR, a0, a1, false)
      bg.strokePath()
    }

    this.add(bg)
  }

  /**
   * 创建五大顺时针相生圆弧与自适应字牌
   * 顺序：金(270°) -> 水(342°) -> 木(54°/414°) -> 火(126°) -> 土(198°) -> 金(270°)
   */
  private createArcs(): void {
    const arcConfigs: Array<{
      from: WuXing
      to: WuXing
      name: string
      startDeg: number
      endDeg: number
    }> = [
      { from: 'metal', to: 'water', name: '寒芒·碎冰', startDeg: 270, endDeg: 342 },
      { from: 'water', to: 'wood',  name: '滋养·蔓延', startDeg: 342, endDeg: 414 },
      { from: 'wood',  to: 'fire',  name: '燎原·焚尽', startDeg: 54,  endDeg: 126 },
      { from: 'fire',  to: 'earth', name: '熔岩·焦土', startDeg: 126, endDeg: 198 },
      { from: 'earth', to: 'metal', name: '淬刃·锋芒', startDeg: 198, endDeg: 270 }
    ]

    const arcLabelR = Math.round(this.radius * 0.98)

    arcConfigs.forEach((cfg) => {
      const g = this.scene.add.graphics()
      this.add(g)

      const midDeg = (cfg.startDeg + cfg.endDeg) / 2
      const midRad = Phaser.Math.DegToRad(midDeg)
      const midX = Math.round(Math.cos(midRad) * arcLabelR)
      const midY = Math.round(Math.sin(midRad) * arcLabelR)

      const labelBg = this.scene.add.graphics()
      const labelObj = inkText(this.scene, midX, midY, cfg.name, {
        size: 12,
        color: InkText.wash,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const pillW = Math.round(Math.max(64, labelObj.width + 14))
      const pillH = Math.round(Math.max(20, labelObj.height + 6))

      const hitZone = this.scene.add
        .zone(midX, midY, pillW + 4, pillH + 4)
        .setInteractive({ useHandCursor: true })

      const arcData: ArcData = {
        from: cfg.from,
        to: cfg.to,
        name: cfg.name,
        startDeg: cfg.startDeg,
        endDeg: cfg.endDeg,
        midDeg,
        graphics: g,
        labelBg,
        labelObj,
        hitZone,
        midX,
        midY,
        pillW,
        pillH,
        hovered: false
      }

      hitZone.on('pointerover', () => {
        arcData.hovered = true
        this.renderArcs()
      })
      hitZone.on('pointerout', () => {
        arcData.hovered = false
        this.renderArcs()
      })
      hitZone.on('pointerdown', () => {
        SoundFX.stamp(0.35)
        // 点击相生标签：若当前已选中起点行则跃迁至终点行，否则切入起点行
        const target = this.selectedElement === cfg.from ? cfg.to : cfg.from
        this.selectElement(target, true)
      })

      this.add([labelBg, labelObj, hitZone])
      this.arcs.push(arcData)
    })

    this.renderArcs()
  }

  /**
   * 绘制/重绘五大相生弧线、切向箭头与自适应字牌
   */
  private renderArcs(): void {
    // 根据节点半径动态计算安全起止退让角，确保箭尖紧贴法印边缘而不侵入圆盘
    const padAngleDeg = Phaser.Math.RadToDeg(
      Math.asin(Math.min(0.6, (this.nodeRadius + 7) / this.radius))
    )

    this.arcs.forEach((arc) => {
      const g = arc.graphics
      g.clear()

      const isOutgoing = this.selectedElement !== null && arc.from === this.selectedElement
      const isIncoming = this.selectedElement !== null && arc.to === this.selectedElement
      const isRelated = isOutgoing || isIncoming
      const isUnfocused = this.selectedElement !== null && !isRelated

      const fromPal = WUXING_PALETTE[arc.from]
      const toPal = WUXING_PALETTE[arc.to]
      const accentPal = isOutgoing ? fromPal : toPal

      const lineWidth = isRelated ? 3.2 : arc.hovered ? 2.4 : 1.8
      const strokeColor = isRelated || arc.hovered ? accentPal.border : 0x8b7e68
      const alpha = isUnfocused && !arc.hovered ? 0.2 : isRelated ? 0.96 : arc.hovered ? 0.9 : 0.72

      // 高亮时绘制底层柔晕
      if (isRelated) {
        g.lineStyle(6.5, accentPal.glow, 0.22)
        const sRadGlow = Phaser.Math.DegToRad(arc.startDeg + padAngleDeg)
        const eRadGlow = Phaser.Math.DegToRad(arc.endDeg - padAngleDeg)
        g.beginPath()
        g.arc(0, 0, this.radius, sRadGlow, eRadGlow, false)
        g.strokePath()
      }

      const startRad = Phaser.Math.DegToRad(arc.startDeg + padAngleDeg)
      const endRad = Phaser.Math.DegToRad(arc.endDeg - padAngleDeg)

      g.lineStyle(lineWidth, strokeColor, alpha)
      g.beginPath()
      g.arc(0, 0, this.radius, startRad, endRad, false)
      g.strokePath()

      // 顺时针切向箭尖
      const arrowX = Math.cos(endRad) * this.radius
      const arrowY = Math.sin(endRad) * this.radius
      const tanAngle = endRad + Math.PI / 2
      const arrowLen = isRelated ? 9 : 7

      g.fillStyle(strokeColor, alpha)
      g.fillTriangle(
        arrowX,
        arrowY,
        arrowX - Math.cos(tanAngle - 0.44) * arrowLen,
        arrowY - Math.sin(tanAngle - 0.44) * arrowLen,
        arrowX - Math.cos(tanAngle + 0.44) * arrowLen,
        arrowY - Math.sin(tanAngle + 0.44) * arrowLen
      )

      // 自适应字牌底衬
      const rx = Math.round(arc.midX - arc.pillW / 2)
      const ry = Math.round(arc.midY - arc.pillH / 2)
      arc.labelBg.clear()

      if (isRelated) {
        arc.labelBg.fillStyle(0xfcf9f2, 0.99)
        arc.labelBg.fillRoundedRect(rx, ry, arc.pillW, arc.pillH, 4)
        arc.labelBg.lineStyle(1.5, accentPal.border, 0.96)
        arc.labelBg.strokeRoundedRect(rx, ry, arc.pillW, arc.pillH, 4)
        arc.labelObj.setColor(accentPal.hex)
        arc.labelObj.setAlpha(1)
      } else if (arc.hovered) {
        arc.labelBg.fillStyle(0xfffdf8, 0.98)
        arc.labelBg.fillRoundedRect(rx, ry, arc.pillW, arc.pillH, 4)
        arc.labelBg.lineStyle(1.3, accentPal.border, 0.9)
        arc.labelBg.strokeRoundedRect(rx, ry, arc.pillW, arc.pillH, 4)
        arc.labelObj.setColor(accentPal.hex)
        arc.labelObj.setAlpha(1)
      } else {
        arc.labelBg.fillStyle(0xfcf9f2, isUnfocused ? 0.65 : 0.95)
        arc.labelBg.fillRoundedRect(rx, ry, arc.pillW, arc.pillH, 4)
        arc.labelBg.lineStyle(1.0, 0x9c8e78, isUnfocused ? 0.3 : 0.65)
        arc.labelBg.strokeRoundedRect(rx, ry, arc.pillW, arc.pillH, 4)
        arc.labelObj.setColor('#2b2620')
        arc.labelObj.setAlpha(isUnfocused ? 0.36 : 0.95)
      }
    })
  }

  /**
   * 判断某元素是否为当前选中元素的相生邻邦（生我 / 我生）
   */
  private isPartnerOfSelected(elem: WuXing): boolean {
    if (!this.selectedElement || elem === this.selectedElement) return false
    return this.arcs.some(
      (a) =>
        (a.from === this.selectedElement && a.to === elem) ||
        (a.to === this.selectedElement && a.from === elem)
    )
  }

  /**
   * 创建五大五行法印节点（金·裂、水·湿、木·毒、火·灼、土·重）
   */
  private createNodes(): void {
    const elementDefs: Array<{
      element: WuXing
      angleDeg: number
      char: string
      sealChar: string
      counterTag: string
    }> = [
      { element: 'metal', angleDeg: 270, char: '金', sealChar: '裂', counterTag: '专克防御' },
      { element: 'water', angleDeg: 342, char: '水', sealChar: '湿', counterTag: '专克移速' },
      { element: 'wood',  angleDeg: 54,  char: '木', sealChar: '毒', counterTag: '专克生命' },
      { element: 'fire',  angleDeg: 126, char: '火', sealChar: '灼', counterTag: '极攻爆燃' },
      { element: 'earth', angleDeg: 198, char: '土', sealChar: '重', counterTag: '专克反暴' }
    ]

    const mainFontSize = this.nodeRadius >= 25 ? 18 : 16
    const charOffsetY = this.nodeRadius >= 25 ? -7 : -6
    const badgeOffsetY = this.nodeRadius >= 25 ? 11 : 9

    elementDefs.forEach((def) => {
      const rad = Phaser.Math.DegToRad(def.angleDeg)
      const x = Math.round(Math.cos(rad) * this.radius)
      const y = Math.round(Math.sin(rad) * this.radius)

      const pal = WUXING_PALETTE[def.element]
      const container = this.scene.add.container(x, y)

      const haloGraphics = this.scene.add.graphics()
      const discGraphics = this.scene.add.graphics()
      container.add([haloGraphics, discGraphics])

      const charText = inkText(this.scene, 0, charOffsetY, def.char, {
        size: mainFontSize,
        variant: 'calligraphy',
        color: pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const badgeText = inkText(this.scene, 0, badgeOffsetY, `·${def.sealChar}·`, {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      container.add([charText, badgeText])

      discGraphics.setInteractive(
        new Phaser.Geom.Circle(0, 0, this.nodeRadius + 4),
        Phaser.Geom.Circle.Contains
      )

      discGraphics.on('pointerover', () => {
        this.scene.input.setDefaultCursor('pointer')
        this.scene.tweens.killTweensOf(container)
        this.scene.tweens.add({
          targets: container,
          scale: 1.08,
          duration: 120,
          ease: 'Cubic.easeOut'
        })
      })

      discGraphics.on('pointerout', () => {
        this.scene.input.setDefaultCursor('default')
        this.scene.tweens.killTweensOf(container)
        this.scene.tweens.add({
          targets: container,
          scale: 1.0,
          duration: 120,
          ease: 'Cubic.easeOut'
        })
      })

      discGraphics.on('pointerdown', () => {
        SoundFX.stamp(0.4)
        if (this.selectedElement === def.element) {
          this.selectElement(null, true)
        } else {
          this.selectElement(def.element, true)
        }
      })

      this.nodes.set(def.element, {
        element: def.element,
        angleDeg: def.angleDeg,
        x,
        y,
        char: def.char,
        sealChar: def.sealChar,
        counterTag: def.counterTag,
        palette: pal,
        container,
        discGraphics,
        haloGraphics,
        charText,
        badgeText
      })

      this.add(container)
    })

    this.renderNodes()
  }

  /**
   * 绘制节点常态 / 邻邦态 / 选中实印态
   */
  private renderNodes(): void {
    this.nodes.forEach((node) => {
      const isSelected = this.selectedElement === node.element
      const isPartner = this.isPartnerOfSelected(node.element)
      const isUnfocused = this.selectedElement !== null && !isSelected && !isPartner
      const pal = node.palette

      // 1. 外圈光晕 / 邻邦呼应环
      node.haloGraphics.clear()
      node.haloGraphics.setScale(1)
      node.haloGraphics.setAlpha(1)
      if (isSelected) {
        node.haloGraphics.fillStyle(pal.glow, 0.24)
        node.haloGraphics.fillCircle(0, 0, this.nodeRadius + 8)
        node.haloGraphics.lineStyle(2.2, pal.border, 0.9)
        node.haloGraphics.strokeCircle(0, 0, this.nodeRadius + 6)
      } else if (isPartner) {
        node.haloGraphics.lineStyle(1.4, pal.border, 0.55)
        node.haloGraphics.strokeCircle(0, 0, this.nodeRadius + 4)
      }

      // 2. 法印主体圆盘（选中化为浓墨实印白文，常态为雅致宣底矿物双环）
      node.discGraphics.clear()
      if (isSelected) {
        node.discGraphics.fillStyle(pal.color, 0.98)
        node.discGraphics.fillCircle(0, 0, this.nodeRadius)
        node.discGraphics.lineStyle(2.2, pal.border, 1.0)
        node.discGraphics.strokeCircle(0, 0, this.nodeRadius)
        node.discGraphics.lineStyle(1.0, 0xf8f3e6, 0.72)
        node.discGraphics.strokeCircle(0, 0, this.nodeRadius - 3)

        node.charText.setColor('#fbf7ee')
        node.badgeText.setColor('#f4ebd8')
        node.charText.setAlpha(1)
        node.badgeText.setAlpha(0.95)
      } else {
        const bgAlpha = isUnfocused ? 0.55 : 0.96
        const ringAlpha = isUnfocused ? 0.35 : isPartner ? 0.95 : 0.85

        node.discGraphics.fillStyle(pal.lightBg, bgAlpha)
        node.discGraphics.fillCircle(0, 0, this.nodeRadius)
        node.discGraphics.lineStyle(isPartner ? 2.4 : 1.8, pal.border, ringAlpha)
        node.discGraphics.strokeCircle(0, 0, this.nodeRadius)
        node.discGraphics.lineStyle(0.9, 0xfdfaf2, isUnfocused ? 0.25 : 0.75)
        node.discGraphics.strokeCircle(0, 0, this.nodeRadius - 2.5)

        node.charText.setColor(pal.hex)
        node.badgeText.setColor(pal.hex)
        const textAlpha = isUnfocused ? 0.42 : 1.0
        node.charText.setAlpha(textAlpha)
        node.badgeText.setAlpha(isUnfocused ? 0.36 : 0.92)
      }
    })
  }

  /**
   * 创建中枢太极印台（全字号 >= 12px，悬停可直观提示还原全览）
   */
  private createCenter(): void {
    this.centerContainer = this.scene.add.container(0, 0)
    this.centerBg = this.scene.add.graphics()

    this.centerTitle = inkText(this.scene, 0, -10, '五行相生', {
      size: 15,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    this.centerSub = inkText(this.scene, 0, 11, '点印观脉', {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    this.centerContainer.add([this.centerBg, this.centerTitle, this.centerSub])
    this.drawCenterBg()

    this.centerBg.setInteractive(
      new Phaser.Geom.Circle(0, 0, this.centerRadius),
      Phaser.Geom.Circle.Contains
    )

    this.centerBg.on('pointerover', () => {
      if (this.selectedElement !== null) {
        this.scene.input.setDefaultCursor('pointer')
        this.centerHovered = true
        this.updateCenterContent()
      }
    })

    this.centerBg.on('pointerout', () => {
      this.scene.input.setDefaultCursor('default')
      if (this.centerHovered) {
        this.centerHovered = false
        this.updateCenterContent()
      }
    })

    this.centerBg.on('pointerdown', () => {
      if (this.selectedElement !== null) {
        SoundFX.stamp(0.3)
        this.centerHovered = false
        this.selectElement(null, true)
      }
    })

    this.add(this.centerContainer)
  }

  private drawCenterBg(): void {
    const r = this.centerRadius
    const g = this.centerBg
    g.clear()

    const selPal = this.selectedElement ? WUXING_PALETTE[this.selectedElement] : null
    const fill = this.centerHovered && selPal ? 0xf5efe1 : InkColor.paperPanel
    const outerStroke = selPal ? selPal.border : 0x8f7d62

    g.fillStyle(fill, 0.96)
    g.fillCircle(0, 0, r)
    g.lineStyle(selPal ? 1.8 : 1.4, outerStroke, selPal ? 0.85 : 0.62)
    g.strokeCircle(0, 0, r)
    g.lineStyle(0.9, 0xa0782f, 0.35)
    g.strokeCircle(0, 0, r - 3.5)

    // 四象微刻度
    g.lineStyle(1.0, outerStroke, 0.35)
    const tick = 4
    g.lineBetween(0, -r + 4, 0, -r + 4 + tick)
    g.lineBetween(0, r - 4, 0, r - 4 - tick)
    g.lineBetween(-r + 4, 0, -r + 4 + tick, 0)
    g.lineBetween(r - 4, 0, r - 4 - tick, 0)
  }

  private updateCenterContent(): void {
    this.drawCenterBg()
    if (this.selectedElement) {
      const node = this.nodes.get(this.selectedElement)!
      this.centerTitle.setText(`${node.char} · ${node.sealChar}`)
      this.centerTitle.setColor(node.palette.hex)
      if (this.centerHovered) {
        this.centerSub.setText('还原全览')
        this.centerSub.setColor(InkText.cinnabar)
      } else {
        this.centerSub.setText(node.counterTag)
        this.centerSub.setColor(InkText.wash)
      }
    } else {
      this.centerTitle.setText('五行相生')
      this.centerTitle.setColor(InkText.strong)
      this.centerSub.setText('点印观脉')
      this.centerSub.setColor(InkText.faint)
    }
  }

  /**
   * 应用选中态并刷新组件视图
   */
  private applySelection(element: WuXing | null, triggerCallback = true): void {
    this.selectedElement = element
    if (element === null) {
      this.centerHovered = false
    }

    if (this.pulseTween) {
      this.pulseTween.stop()
      this.pulseTween = undefined
    }

    this.renderArcs()
    this.renderNodes()
    this.updateCenterContent()

    if (element) {
      const node = this.nodes.get(element)!
      this.pulseTween = this.scene.tweens.add({
        targets: node.haloGraphics,
        alpha: { from: 0.6, to: 1.0 },
        scaleX: { from: 0.97, to: 1.05 },
        scaleY: { from: 0.97, to: 1.05 },
        duration: 820,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      })
    }

    if (triggerCallback && this.onSelectCallback) {
      this.onSelectCallback(element)
    }
  }

  public selectElement(element: WuXing | null, triggerCallback = true): void {
    this.applySelection(element, triggerCallback)
  }

  public getSelectedElement(): WuXing | null {
    return this.selectedElement
  }

  public destroy(fromScene?: boolean): void {
    if (this.scene?.input) {
      this.scene.input.setDefaultCursor('default')
    }
    if (this.pulseTween) {
      this.pulseTween.stop()
      this.pulseTween = undefined
    }
    if (this.scene?.tweens) {
      this.nodes.forEach((node) => {
        this.scene.tweens.killTweensOf(node.container)
        this.scene.tweens.killTweensOf(node.haloGraphics)
      })
    }
    super.destroy(fromScene)
  }
}
