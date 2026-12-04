import Phaser from 'phaser'
import { WuXing } from '@/types'
import {
  InkColor,
  InkText,
  inkText,
  createInkButton,
  InkDepth,
  pushInkModal,
  popInkModal
} from '@/ui/InkTheme'
import { SoundFX } from '@/effects/SoundFX'
import {
  MechanicsTab,
  MECHANICS_TABS,
  ELEMENT_STATUS_LIST,
  DAMAGE_PIPELINE_CARDS,
  WUXING_PALETTE,
  getElementMechanicsDetail,
  ElementMechanicsDetail
} from '@/data/mechanics'
import { InteractiveWuxingDiagram } from '@/ui/InteractiveWuxingDiagram'

/**
 * 【乾坤经纬】底层机制速查弹窗
 * 可在战斗中直接呼出（自动拦截交互，查阅后一键闭卷返回），也可在独立场景复用。
 * 全量严格遵循 >= 12px 整数字号、高对比焦墨色板、自动折行与防碰撞约束。
 */
export class MechanicsModal extends Phaser.GameObjects.Container {
  private currentTab: MechanicsTab = 'wuxing'
  private selectedElement: WuXing | null = null
  private onCloseCallback?: () => void
  private onOpenSceneCallback?: () => void
  private tabButtons: Phaser.GameObjects.Container[] = []
  private contentContainer!: Phaser.GameObjects.Container
  private escHandler?: () => void
  private isClosing: boolean = false
  private modalTracked: boolean = false

  private readonly panelW = 1060
  private readonly panelH = 656
  private readonly contentW = 1012

  constructor(
    scene: Phaser.Scene,
    initialTab: MechanicsTab = 'wuxing',
    onClose?: () => void,
    onOpenScene?: () => void
  ) {
    const width = scene.cameras.main.width
    const height = scene.cameras.main.height

    super(scene, 0, 0)
    this.currentTab = initialTab === 'damage' ? 'damage' : 'wuxing'
    this.onCloseCallback = onClose
    this.onOpenSceneCallback = onOpenScene
    pushInkModal()
    this.modalTracked = true
    this.setDepth(InkDepth.popup + 14)

    // 1. 半透明水墨宣纸遮罩（拦截点击透传）
    const overlay = scene.add.rectangle(0, 0, width, height, 0x141210, 0.78)
    overlay.setOrigin(0, 0)
    overlay.setInteractive()
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      this.close()
    })
    overlay.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
    })
    this.add(overlay)

    // 2. 卷轴面板底衬
    const panelX = width / 2
    const panelY = height / 2
    const panelTop = panelY - this.panelH / 2
    const panelBottom = panelY + this.panelH / 2

    const panelBg = scene.add.rectangle(panelX, panelY, this.panelW, this.panelH, InkColor.paper, 0.99)
    panelBg.setStrokeStyle(2.5, InkColor.inkStrong)
    panelBg.setInteractive()
    this.add(panelBg)

    // 宣纸双线框与四角回纹
    const innerBorder = scene.add.rectangle(panelX, panelY, this.panelW - 14, this.panelH - 14)
    innerBorder.setStrokeStyle(1, InkColor.inkFaint, 0.35)
    this.add(innerBorder)

    // 四角折角装饰
    const cornersG = scene.add.graphics()
    cornersG.lineStyle(1.5, InkColor.ink, 0.6)
    const bx = panelX - this.panelW / 2 + 7
    const by = panelY - this.panelH / 2 + 7
    const bw = this.panelW - 14
    const bh = this.panelH - 14
    const clen = 12
    // TL
    cornersG.moveTo(bx + clen, by).lineTo(bx, by).lineTo(bx, by + clen)
    // TR
    cornersG.moveTo(bx + bw - clen, by).lineTo(bx + bw, by).lineTo(bx + bw, by + clen)
    // BL
    cornersG.moveTo(bx, by + bh - clen).lineTo(bx, by + bh).lineTo(bx + clen, by + bh)
    // BR
    cornersG.moveTo(bx + bw, by + bh - clen).lineTo(bx + bw, by).lineTo(bx + bw - clen, by + bh)
    cornersG.strokePath()
    this.add(cornersG)

    // 3. 卷首标题
    this.createHeader(panelX, panelTop + 32)

    // 4. 双选项卡 Tab
    this.createTabs(panelX, panelTop + 72)

    // 5. 内容区域容器
    this.contentContainer = scene.add.container(panelX, panelTop + 104)
    this.add(this.contentContainer)

    // 6. 渲染初始标签内容
    this.renderCurrentTabContent()

    // 7. 底部控制栏
    this.createFooter(panelX, panelBottom - 26)

    // 8. ESC 快捷键监听
    if (scene.input.keyboard) {
      this.escHandler = () => this.close()
      scene.input.keyboard.on('keydown-ESC', this.escHandler)
    }

    scene.add.existing(this)

    // 入场动效
    this.setAlpha(0)
    scene.tweens.add({
      targets: this,
      alpha: 1,
      duration: 160,
      ease: 'Sine.easeOut'
    })
    SoundFX.whoosh(0.2)
  }

  /**
   * 卷首标题
   */
  private createHeader(x: number, y: number): void {
    const seal = this.scene.add.rectangle(x - 230, y, 24, 24, InkColor.cinnabar)
    const sealTxt = inkText(this.scene, x - 230, y, '理', {
      size: 13,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const titleTxt = inkText(this.scene, x - 208, y, '乾坤经纬 · 战法真诠', {
      size: 21,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const subTxt = inkText(this.scene, Math.round(x - 208 + titleTxt.width + 16), y + 1, '相生连锁 · 四乘区算法 · 面板映射', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    this.add([seal, sealTxt, titleTxt, subTxt])
  }

  /**
   * 水墨 Tab 切换器（【五行相生】与【乾坤算法】）
   */
  private createTabs(x: number, y: number): void {
    const tabW = 360
    const gap = 24
    const totalW = tabW * MECHANICS_TABS.length + gap * (MECHANICS_TABS.length - 1)
    const startX = x - totalW / 2 + tabW / 2

    MECHANICS_TABS.forEach((tabDef, index) => {
      const tabX = startX + index * (tabW + gap)
      const container = this.scene.add.container(tabX, y)

      const bg = this.scene.add.graphics()
      container.add(bg)

      const renderTab = () => {
        bg.clear()
        const isSelected = this.currentTab === tabDef.key
        const fillColor = isSelected ? InkColor.paperDeep : InkColor.paperPanel
        const strokeColor = isSelected ? InkColor.cinnabar : InkColor.ink

        bg.fillStyle(fillColor, 0.95)
        bg.fillRoundedRect(-tabW / 2, -16, tabW, 32, 4)

        bg.lineStyle(isSelected ? 1.8 : 1.1, strokeColor, isSelected ? 0.9 : 0.45)
        bg.strokeRoundedRect(-tabW / 2, -16, tabW, 32, 4)

        // 徽标小方印
        bg.fillStyle(isSelected ? InkColor.cinnabar : InkColor.ink, isSelected ? 0.95 : 0.35)
        bg.fillRoundedRect(-tabW / 2 + 8, -9, 18, 18, 2)
      }

      renderTab()

      const sealChar = inkText(this.scene, -tabW / 2 + 17, 0, tabDef.seal, {
        size: 12,
        color: '#ffffff',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const titleTxt = inkText(this.scene, -tabW / 2 + 34, 0, tabDef.title, {
        size: 14,
        color: this.currentTab === tabDef.key ? InkText.cinnabar : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const shortSub = tabDef.key === 'wuxing' ? '五大状态 · 双向相生' : '四独立乘区 · 抗暴护甲'
      const subTxt = inkText(this.scene, tabW / 2 - 12, 0, shortSub, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 1,
        originY: 0.5
      })

      container.add([sealChar, titleTxt, subTxt])

      // 交互
      const hitArea = new Phaser.Geom.Rectangle(-tabW / 2, -16, tabW, 32)
      bg.setInteractive({ hitArea, hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true })
      bg.on('pointerover', () => {
        if (this.currentTab !== tabDef.key) {
          bg.lineStyle(1.4, InkColor.cinnabar, 0.7)
          bg.strokeRoundedRect(-tabW / 2, -16, tabW, 32, 4)
        }
      })
      bg.on('pointerout', () => {
        if (this.currentTab !== tabDef.key) {
          renderTab()
        }
      })
      bg.on('pointerdown', () => {
        if (this.currentTab === tabDef.key) return
        SoundFX.stamp(0.3)
        this.currentTab = tabDef.key
        this.selectedElement = null
        this.refreshTabs()
        this.renderCurrentTabContent()
      })

      this.tabButtons.push(container)
      this.add(container)
    })
  }

  private refreshTabs(): void {
    const tabW = 360
    this.tabButtons.forEach((btn, index) => {
      const tabDef = MECHANICS_TABS[index]
      if (!tabDef) return
      const bg = btn.getAt(0) as Phaser.GameObjects.Graphics
      const titleTxt = btn.getAt(2) as Phaser.GameObjects.Text
      const isSelected = this.currentTab === tabDef.key

      bg.clear()
      const fillColor = isSelected ? InkColor.paperDeep : InkColor.paperPanel
      const strokeColor = isSelected ? InkColor.cinnabar : InkColor.ink

      bg.fillStyle(fillColor, 0.95)
      bg.fillRoundedRect(-tabW / 2, -16, tabW, 32, 4)

      bg.lineStyle(isSelected ? 1.8 : 1.1, strokeColor, isSelected ? 0.9 : 0.45)
      bg.strokeRoundedRect(-tabW / 2, -16, tabW, 32, 4)

      bg.fillStyle(isSelected ? InkColor.cinnabar : InkColor.ink, isSelected ? 0.95 : 0.35)
      bg.fillRoundedRect(-tabW / 2 + 8, -9, 18, 18, 2)

      titleTxt.setColor(isSelected ? InkText.cinnabar : InkText.strong)
    })
  }

  private renderCurrentTabContent(): void {
    this.contentContainer.removeAll(true)

    if (this.currentTab === 'wuxing') {
      this.renderWuxingContent()
    } else {
      this.renderDamageContent()
    }
  }

  /**
   * 绘制可交互五行相生命脉图面板（矢量水墨 + 可点击五行印）
   */
  private createInteractiveDiagramCard(
    x: number,
    y: number,
    w: number,
    h: number,
    onSelect: (elem: WuXing | null) => void
  ): { container: Phaser.GameObjects.Container; diagram: InteractiveWuxingDiagram } {
    const container = this.scene.add.container(x, y)

    const bg = this.scene.add.graphics()
    bg.fillStyle(InkColor.paperPanel, 0.96)
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 6)
    bg.lineStyle(1.8, 0x8d5b28, 0.8)
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 6)
    bg.lineStyle(1.0, 0xd4af37, 0.5)
    bg.strokeRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 5)
    container.add(bg)

    const title = inkText(this.scene, 0, -h / 2 + 18, '【五行相生命脉图】', {
      size: 14,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const sub = inkText(this.scene, 0, -h / 2 + 37, '点击法印 · 联动状态与相生', {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add([title, sub])

    const diagram = new InteractiveWuxingDiagram(this.scene, 0, 12, {
      radius: 108,
      nodeRadius: 22,
      initialElement: this.selectedElement,
      onSelect
    })
    container.add(diagram)

    const footNoteBg = this.scene.add.rectangle(0, h / 2 - 22, w - 12, 34, InkColor.paperDeep, 0.92)
    footNoteBg.setStrokeStyle(1, 0xa0782f, 0.35)
    const footNote = inkText(
      this.scene,
      0,
      h / 2 - 22,
      '2.5s附着 · 1.5s ICD\n160px阵脉 +35% · 相生不抹除',
      {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 0.5,
        originY: 0.5,
        lineSpacing: 2
      }
    )
    footNote.setAlign('center')
    container.add([footNoteBg, footNote])

    return { container, diagram }
  }

  // ==================== 1. 五行相生（生克合一完整版） ====================
  private renderWuxingContent(): void {
    const cardW = this.contentW
    const startY = 4

    // 导读小注
    const hintBg = this.scene.add.rectangle(0, startY + 13, cardW, 26, InkColor.paperPanel, 0.6)
    hintBg.setStrokeStyle(1, InkColor.inkFaint, 0.3)
    const hint = inkText(
      this.scene,
      0,
      startY + 13,
      '◆ 五大基础状态 2.5s 附着 · 双向相生连锁 1.5s ICD · 160px 阵脉威力 +35% · 相生绝不抹除底层状态 ◆',
      { size: 12, color: InkText.faint, bold: true, originX: 0.5, originY: 0.5 }
    )
    this.contentContainer.add([hintBg, hint])

    // 右栏容器（左图宽 284，右卡宽 712，间距 16）
    const rightContainer = this.scene.add.container(150, startY + 34)
    this.contentContainer.add(rightContainer)

    const rightCardW = 712
    let diagramInstance: InteractiveWuxingDiagram

    const renderRight = () => {
      rightContainer.removeAll(true)

      if (!this.selectedElement) {
        // 全览模式：5 个【五行生克一体综合卡片】
        const itemH = 76
        const gap = 8
        let currentY = 0

        ELEMENT_STATUS_LIST.forEach((item) => {
          const pal = WUXING_PALETTE[item.element]
          const detail = getElementMechanicsDetail(item.element)
          const card = this.scene.add.container(0, currentY + itemH / 2)

          const bg = this.scene.add.graphics()
          const drawRow = (hovered: boolean) => {
            bg.clear()
            bg.fillStyle(hovered ? 0xfffdf8 : pal.fill, 0.96)
            bg.fillRoundedRect(-rightCardW / 2, -itemH / 2, rightCardW, itemH, 5)
            bg.lineStyle(hovered ? 2 : 1.5, hovered ? InkColor.cinnabar : pal.border, 0.92)
            bg.strokeRoundedRect(-rightCardW / 2, -itemH / 2, rightCardW, itemH, 5)
            bg.fillStyle(pal.color, 0.95)
            bg.fillRoundedRect(-rightCardW / 2 + 12, -20, 40, 40, 4)
          }
          drawRow(false)
          card.add(bg)

          const sealTxt = inkText(this.scene, -rightCardW / 2 + 32, 0, item.char, {
            size: 20,
            color: '#ffffff',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })

          const title = inkText(this.scene, -rightCardW / 2 + 62, -18, item.name, {
            size: 14,
            color: pal.hex,
            bold: true,
            originX: 0,
            originY: 0.5
          })

          const targetTag = inkText(this.scene, Math.round(-rightCardW / 2 + 62 + title.width + 12), -18, `【专克：${item.targetStat}】`, {
            size: 12,
            color: InkText.cinnabar,
            bold: true,
            originX: 0,
            originY: 0.5
          })

          const durationTag = inkText(this.scene, rightCardW / 2 - 14, -18, `附着: ${item.duration}`, {
            size: 12,
            color: InkText.faint,
            bold: true,
            originX: 1,
            originY: 0.5
          })

          const summary = inkText(this.scene, -rightCardW / 2 + 62, 3, item.summary, {
            size: 12,
            color: InkText.ink,
            bold: true,
            originX: 0,
            originY: 0.5
          })

          const rxBadge1 = inkText(this.scene, -rightCardW / 2 + 62, 23, `【生我】${detail.generatedBy.relationLabel} · ${detail.generatedBy.reaction.name}`, {
            size: 12,
            color: WUXING_PALETTE[detail.generatedBy.partnerElement].hex,
            bold: true,
            originX: 0,
            originY: 0.5
          })

          const rxBadge2 = inkText(this.scene, -rightCardW / 2 + 382, 23, `【我生】${detail.generates.relationLabel} · ${detail.generates.reaction.name}`, {
            size: 12,
            color: WUXING_PALETTE[detail.generates.partnerElement].hex,
            bold: true,
            originX: 0,
            originY: 0.5
          })

          const hitArea = new Phaser.Geom.Rectangle(-rightCardW / 2, -itemH / 2, rightCardW, itemH)
          bg.setInteractive({ hitArea, hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true })
          bg.on('pointerover', () => drawRow(true))
          bg.on('pointerout', () => drawRow(false))
          bg.on('pointerdown', () => {
            diagramInstance.selectElement(item.element, true)
          })

          card.add([sealTxt, title, targetTag, durationTag, summary, rxBadge1, rxBadge2])
          rightContainer.add(card)

          currentY += itemH + gap
        })
      } else {
        // 聚焦单个五行状态与相生信息
        const detail = getElementMechanicsDetail(this.selectedElement)
        this.renderSingleElementDetail(rightContainer, detail, rightCardW, diagramInstance)
      }
    }

    // 左栏：五行相生图
    const { container: diagramPanel, diagram } = this.createInteractiveDiagramCard(
      -364,
      startY + 240,
      284,
      412,
      (elem) => {
        this.selectedElement = elem
        renderRight()
      }
    )
    diagramInstance = diagram
    this.contentContainer.add(diagramPanel)

    renderRight()
  }

  /**
   * 渲染选定单个五行时的右侧专属详解（基础状态 + 双向相生连锁，全量 >= 12px）
   */
  private renderSingleElementDetail(
    parent: Phaser.GameObjects.Container,
    detail: ElementMechanicsDetail,
    cardW: number,
    diagram: InteractiveWuxingDiagram
  ): void {
    const pal = WUXING_PALETTE[detail.element]

    // 1. 基础状态卡片 (y: 66, h: 132)
    const card1 = this.scene.add.container(0, 66)
    const bg1 = this.scene.add.graphics()
    bg1.fillStyle(pal.fill, 0.98)
    bg1.fillRoundedRect(-cardW / 2, -66, cardW, 132, 5)
    bg1.lineStyle(1.8, pal.border, 0.95)
    bg1.strokeRoundedRect(-cardW / 2, -66, cardW, 132, 5)

    bg1.fillStyle(pal.color, 0.95)
    bg1.fillRoundedRect(-cardW / 2 + 14, -54, 42, 42, 4)
    card1.add(bg1)

    const sealChar = inkText(this.scene, -cardW / 2 + 35, -33, detail.status.char, {
      size: 20,
      color: '#ffffff',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const title1 = inkText(this.scene, -cardW / 2 + 66, -42, detail.status.name, {
      size: 15,
      color: pal.hex,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const targetBadge = inkText(this.scene, Math.round(-cardW / 2 + 66 + title1.width + 12), -42, `【专克：${detail.status.targetStat}】`, {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const durTag = inkText(
      this.scene,
      cardW / 2 - 14,
      -42,
      `附着：${detail.status.duration}`,
      { size: 12, color: InkText.faint, bold: true, originX: 1, originY: 0.5 }
    )

    const summary1 = inkText(this.scene, -cardW / 2 + 66, -22, `核心：${detail.status.summary}`, {
      size: 12,
      color: InkText.strong,
      bold: true,
      wrapWidth: cardW - 82,
      originX: 0,
      originY: 0.5
    })

    const detailsStr = detail.status.details.slice(0, 2).join(' ｜ ')
    const details1 = inkText(this.scene, -cardW / 2 + 14, -2, detailsStr, {
      size: 12,
      color: InkText.wash,
      bold: true,
      wrapWidth: cardW - 28,
      lineSpacing: 2,
      originX: 0,
      originY: 0
    })

    const ruleText = inkText(this.scene, -cardW / 2 + 14, 38, `● 机制铁律：${detail.status.rules.join('  ● ')}`, {
      size: 12,
      color: InkText.goldDark,
      bold: true,
      wrapWidth: cardW - 28,
      originX: 0,
      originY: 0
    })

    card1.add([sealChar, title1, targetBadge, durTag, summary1, details1, ruleText])
    parent.add(card1)

    // 2. 对应相生状态卡片（生我 & 我生） (y: 222, h: 164)
    const card2 = this.scene.add.container(0, 222)
    const bg2 = this.scene.add.graphics()
    bg2.fillStyle(InkColor.paperPanel, 0.95)
    bg2.fillRoundedRect(-cardW / 2, -82, cardW, 164, 5)
    bg2.lineStyle(1.4, 0xa0782f, 0.75)
    bg2.strokeRoundedRect(-cardW / 2, -82, cardW, 164, 5)
    card2.add(bg2)

    const title2 = inkText(
      this.scene,
      -cardW / 2 + 14,
      -68,
      '【对应双向相生化学连锁】',
      { size: 13, color: InkText.goldDark, bold: true, originX: 0, originY: 0.5 }
    )
    const sub2 = inkText(
      this.scene,
      cardW / 2 - 14,
      -68,
      '双向无序等效 · 1.5s ICD · 相生不抹除',
      { size: 12, color: InkText.faint, bold: true, originX: 1, originY: 0.5 }
    )
    card2.add([title2, sub2])

    const halfW = (cardW - 36) / 2
    const fromPal = WUXING_PALETTE[detail.generatedBy.partnerElement]
    const toPal = WUXING_PALETTE[detail.generates.partnerElement]

    const subConfigs = [
      {
        x: -cardW / 2 + 12 + halfW / 2,
        title: `【生我】${detail.generatedBy.relationLabel} · ${detail.generatedBy.reaction.name}`,
        combo: `触发：【${fromPal.name}】 + 【${pal.name}】`,
        pal: fromPal,
        rx: detail.generatedBy.reaction
      },
      {
        x: cardW / 2 - 12 - halfW / 2,
        title: `【我生】${detail.generates.relationLabel} · ${detail.generates.reaction.name}`,
        combo: `触发：【${pal.name}】 + 【${toPal.name}】`,
        pal: toPal,
        rx: detail.generates.reaction
      }
    ]

    subConfigs.forEach((cfg) => {
      const subBg = this.scene.add.graphics()
      subBg.fillStyle(cfg.pal.fill, 0.98)
      subBg.fillRoundedRect(cfg.x - halfW / 2, -52, halfW, 124, 4)
      subBg.lineStyle(1.3, cfg.pal.border, 0.85)
      subBg.strokeRoundedRect(cfg.x - halfW / 2, -52, halfW, 124, 4)

      const sTitle = inkText(this.scene, cfg.x - halfW / 2 + 10, -38, cfg.title, {
        size: 12,
        color: cfg.rx.textColor,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const sPartner = inkText(this.scene, cfg.x - halfW / 2 + 10, -20, `${cfg.combo} · ${cfg.rx.type}`, {
        size: 12,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const sSummary = inkText(this.scene, cfg.x - halfW / 2 + 10, -6, cfg.rx.summary, {
        size: 12,
        color: InkText.ink,
        bold: true,
        wrapWidth: halfW - 20,
        lineSpacing: 2,
        originX: 0,
        originY: 0
      })

      const sIcd = inkText(this.scene, cfg.x - halfW / 2 + 10, 58, `内置冷却：${cfg.rx.icd}`, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      card2.add([subBg, sTitle, sPartner, sSummary, sIcd])
    })

    parent.add(card2)

    // 3. 底部规则要点 (y: 334, h: 46)
    const card3 = this.scene.add.container(0, 334)
    const bg3 = this.scene.add.graphics()
    bg3.fillStyle(InkColor.paperPanel, 0.92)
    bg3.fillRoundedRect(-cardW / 2, -23, cardW, 46, 4)
    bg3.lineStyle(1.1, InkColor.ink, 0.35)
    bg3.strokeRoundedRect(-cardW / 2, -23, cardW, 46, 4)
    card3.add(bg3)

    const rule1 = inkText(
      this.scene,
      -cardW / 2 + 12,
      -10,
      '◆ 160px 阵脉：相生双将 ≤ 160px 连线，锁搭档、衰减少 30%、反应威力 +35%',
      { size: 12, color: InkText.wash, bold: true, originX: 0, originY: 0.5 }
    )
    const rule2 = inkText(
      this.scene,
      -cardW / 2 + 12,
      10,
      '◆ 共鸣取优：取双将最高攻击力为主基数 + 另一将 25% 协同，杜绝低攻抢尾刀',
      { size: 12, color: InkText.wash, bold: true, originX: 0, originY: 0.5 }
    )
    card3.add([rule1, rule2])
    parent.add(card3)

    // 4. 底部快捷操作栏 (y: 382, h: 28)
    const bar = this.scene.add.container(0, 382)
    const allBtn = createInkButton(this.scene, -cardW / 2 + 48, 0, 94, 26, '◆ 查看全部', {
      fill: InkColor.paperDeep,
      hoverFill: InkColor.paper,
      textColor: InkText.strong,
      fontSize: 12,
      stroke: InkColor.ink,
      onClick: () => {
        SoundFX.stamp(0.3)
        diagram.selectElement(null, true)
      }
    })
    bar.add(allBtn)

    const elements: Array<{ key: WuXing; label: string; seal: string }> = [
      { key: 'metal', label: '金', seal: '裂' },
      { key: 'water', label: '水', seal: '湿' },
      { key: 'wood',  label: '木', seal: '毒' },
      { key: 'fire',  label: '火', seal: '灼' },
      { key: 'earth', label: '土', seal: '重' }
    ]

    const pillW = 110
    const pillGap = 10
    elements.forEach((el, idx) => {
      const btnX = -cardW / 2 + 112 + idx * (pillW + pillGap) + pillW / 2
      const elPal = WUXING_PALETTE[el.key]
      const isSel = el.key === detail.element

      const pill = createInkButton(this.scene, btnX, 0, pillW, 26, `${el.label} · ${el.seal}`, {
        fill: isSel ? elPal.border : elPal.fill,
        hoverFill: isSel ? elPal.border : InkColor.paper,
        textColor: isSel ? '#ffffff' : elPal.hex,
        fontSize: 12,
        stroke: elPal.border,
        onClick: () => {
          diagram.selectElement(el.key, true)
        }
      })
      bar.add(pill)
    })

    parent.add(bar)
  }

  // ==================== 2. 乾坤算法（流水线卡片矩阵：清晰端到端结算，全量 >= 12px） ====================
  private renderDamageContent(): void {
    const cardW = this.contentW
    const startY = 4

    // 1. 顶部总公式流水线横幅
    const formulaContainer = this.scene.add.container(0, startY + 16)
    const formulaBg = this.scene.add.graphics()
    formulaBg.fillStyle(InkColor.paperPanel, 0.98)
    formulaBg.fillRoundedRect(-cardW / 2, -16, cardW, 32, 4)
    formulaBg.lineStyle(1.5, InkColor.cinnabar, 0.85)
    formulaBg.strokeRoundedRect(-cardW / 2, -16, cardW, 32, 4)

    const fTitle = inkText(this.scene, -cardW / 2 + 12, 0, '【总公式】', {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const formulaTxt = inkText(
      this.scene,
      -cardW / 2 + 80,
      0,
      '最终伤害 = ①基础基数 × ②攻击区 × ③增伤区 × ④易伤区 × ⑤暴击对抗 × ⑥护甲折算',
      {
        size: 12,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      }
    )

    const fNotice = inkText(this.scene, cardW / 2 - 12, 0, '真伤跳过护甲', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 1,
      originY: 0.5
    })

    formulaContainer.add([formulaBg, fTitle, formulaTxt, fNotice])
    this.contentContainer.add(formulaContainer)

    // 2. 中层：6 大结算因子卡片（3 列 × 2 行 工整流水线网格，宽 330px × 高 128px）
    const gridY = startY + 40
    const gapX = 11
    const gapY = 10
    const colW = Math.floor((cardW - gapX * 2) / 3)
    const cellH = 128

    DAMAGE_PIPELINE_CARDS.forEach((card, idx) => {
      const col = idx % 3
      const row = Math.floor(idx / 3)
      const cx = -cardW / 2 + colW / 2 + col * (colW + gapX)
      const cy = gridY + cellH / 2 + row * (cellH + gapY)
      const cell = this.scene.add.container(cx, cy)

      const bg = this.scene.add.graphics()
      bg.fillStyle(InkColor.paperPanel, 0.96)
      bg.fillRoundedRect(-colW / 2, -cellH / 2, colW, cellH, 4)
      bg.lineStyle(1.4, card.color, 0.85)
      bg.strokeRoundedRect(-colW / 2, -cellH / 2, colW, cellH, 4)
      cell.add(bg)

      // 标头行（避免 title 与 panelLabel 碰撞：高对比沉金替换刺眼亮橙）
      const safeTitleCol = card.textColor.toLowerCase() === '#d97706' ? InkText.goldDark : card.textColor
      const badge = this.scene.add.graphics()
      badge.fillStyle(card.color, 0.95)
      badge.fillRoundedRect(-colW / 2 + 8, -cellH / 2 + 7, 56, 20, 3)
      cell.add(badge)

      const badgeTxt = inkText(this.scene, -colW / 2 + 36, -cellH / 2 + 17, card.stepBadge.replace(/\s+/g, ''), {
        size: 12,
        color: '#ffffff',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const titleTxt = inkText(this.scene, -colW / 2 + 70, -cellH / 2 + 17, card.title, {
        size: 12,
        color: safeTitleCol,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      // 公式槽（带 wrapWidth / 宽适防溢）
      const fBox = this.scene.add.graphics()
      fBox.fillStyle(InkColor.paperDeep, 0.9)
      fBox.fillRoundedRect(-colW / 2 + 8, -cellH / 2 + 32, colW - 16, 22, 3)
      cell.add(fBox)

      const formTxt = inkText(this.scene, -colW / 2 + 12, -cellH / 2 + 43, card.formula, {
        size: 12,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      if (formTxt.width > colW - 24) {
        formTxt.setScale((colW - 24) / formTxt.width)
      }

      // 结算要点（双行自动换行 + 防越界）
      const p1 = inkText(this.scene, -colW / 2 + 10, -cellH / 2 + 60, card.points[0], {
        size: 12,
        color: InkText.ink,
        bold: true,
        wrapWidth: colW - 20,
        lineSpacing: 1,
        originX: 0,
        originY: 0
      })
      const p2Y = Math.min(cellH / 2 - 22, Math.round(-cellH / 2 + 60 + p1.height + 4))
      const p2 = inkText(this.scene, -colW / 2 + 10, p2Y, card.points[1], {
        size: 12,
        color: InkText.wash,
        bold: true,
        wrapWidth: colW - 20,
        lineSpacing: 1,
        originX: 0,
        originY: 0
      })

      cell.add([badgeTxt, titleTxt, formTxt, p1, p2])
      this.contentContainer.add(cell)
    })

    // 3. 实战数值推演横向展示框
    const exampleY = gridY + cellH * 2 + gapY + 10
    const exH = 52
    const exContainer = this.scene.add.container(0, exampleY + exH / 2)

    const exBg = this.scene.add.graphics()
    exBg.fillStyle(InkColor.paperPanel, 0.96)
    exBg.fillRoundedRect(-cardW / 2, -exH / 2, cardW, exH, 4)
    exBg.lineStyle(1.3, 0x9e2b25, 0.75)
    exBg.strokeRoundedRect(-cardW / 2, -exH / 2, cardW, exH, 4)
    exContainer.add(exBg)

    const exBadge = this.scene.add.graphics()
    exBadge.fillStyle(0x9e2b25, 0.95)
    exBadge.fillRoundedRect(-cardW / 2 + 8, -exH / 2 + 8, 76, 36, 3)
    exContainer.add(exBadge)

    const exBadgeTxt = inkText(this.scene, -cardW / 2 + 46, 0, '实战演练\n数值推导', {
      size: 12,
      color: '#ffffff',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    exBadgeTxt.setAlign('center')

    const exLine1 = inkText(
      this.scene,
      -cardW / 2 + 94,
      -11,
      '关羽战法：180(基数) × 1.20(攻+20%) × 1.35(增+35%) × 1.50(易+50%) × 1.50(暴+50%) = 656 原始伤',
      {
        size: 12,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      }
    )

    const exLine2 = inkText(
      this.scene,
      -cardW / 2 + 94,
      11,
      '护甲结算：未破甲(减33.3%) → 437伤 ｜ 金·裂破甲35%(减24.5%) → 495伤 ｜ 真伤(0%减免) → 656直穿',
      {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 0,
        originY: 0.5
      }
    )

    exContainer.add([exBadgeTxt, exLine1, exLine2])
    this.contentContainer.add(exContainer)

    // 4. 底栏：两大核心数值铁律
    const rulesY = exampleY + exH + 22
    const rulesContainer = this.scene.add.container(0, rulesY)
    const ruleBoxW = Math.floor((cardW - 12) / 2)
    const ruleH = 30

    const r1Bg = this.scene.add.graphics()
    r1Bg.fillStyle(InkColor.paperPanel, 0.95)
    r1Bg.fillRoundedRect(-cardW / 2, -ruleH / 2, ruleBoxW, ruleH, 3)
    r1Bg.lineStyle(1.1, InkColor.cinnabar, 0.75)
    r1Bg.strokeRoundedRect(-cardW / 2, -ruleH / 2, ruleBoxW, ruleH, 3)

    const r1Txt = inkText(this.scene, -cardW / 2 + 12, 0, '◆ 铁律 ① 局外总增益封顶 ≤ +50%（保下限定上限）', {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    rulesContainer.add([r1Bg, r1Txt])

    const r2Bg = this.scene.add.graphics()
    r2Bg.fillStyle(InkColor.paperPanel, 0.95)
    r2Bg.fillRoundedRect(-cardW / 2 + ruleBoxW + 12, -ruleH / 2, ruleBoxW, ruleH, 3)
    r2Bg.lineStyle(1.1, InkColor.ink, 0.75)
    r2Bg.strokeRoundedRect(-cardW / 2 + ruleBoxW + 12, -ruleH / 2, ruleBoxW, ruleH, 3)

    const r2Txt = inkText(this.scene, -cardW / 2 + ruleBoxW + 24, 0, '◆ 铁律 ② 敌军防御/韧性/刚毅保底 ≥ 40%（严禁木桩）', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    rulesContainer.add([r2Bg, r2Txt])

    this.contentContainer.add(rulesContainer)
  }

  /**
   * 底部控制栏
   */
  private createFooter(x: number, y: number): void {
    const closeBtn = createInkButton(this.scene, x, y, 128, 32, '闭卷归阵', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb53a32,
      textColor: '#fdfbf7',
      fontSize: 13,
      onClick: () => this.close()
    })
    this.add(closeBtn)

    if (this.onOpenSceneCallback) {
      const openSceneBtn = createInkButton(this.scene, x - 134, y, 108, 32, '全卷图鉴', {
        fill: InkColor.paperDeep,
        hoverFill: InkColor.paper,
        textColor: InkText.ink,
        fontSize: 12,
        stroke: InkColor.ink,
        onClick: () => {
          this.close()
          this.onOpenSceneCallback?.()
        }
      })
      this.add(openSceneBtn)
    }
  }

  /**
   * 关闭弹窗
   */
  public close(): void {
    if (this.isClosing) return
    this.isClosing = true
    SoundFX.whoosh(0.18)
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      duration: 140,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.destroy()
        this.onCloseCallback?.()
      }
    })
  }

  public destroy(fromScene?: boolean): void {
    if (this.modalTracked) {
      this.modalTracked = false
      popInkModal()
    }
    if (this.escHandler && this.scene?.input?.keyboard) {
      this.scene.input.keyboard.off('keydown-ESC', this.escHandler)
      this.escHandler = undefined
    }
    super.destroy(fromScene)
  }
}
