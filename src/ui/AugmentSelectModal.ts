import Phaser from 'phaser'
import { Augment, StratagemCategory } from '@/types/augment'
import { AugmentManager } from '@/core/augment/AugmentManager'
import {
  InkColor,
  InkText,
  inkText,
  createInkButton,
  InkRadius,
  InkDepth,
  INK_FONT
} from './InkTheme'
import { SoundFX } from '@/effects/SoundFX'

export interface StratagemStyleInfo {
  label: string
  text: string
  stroke: number
  badgeBg: number
  tint: number
}

export const STRATAGEM_STYLE_MAP: Record<StratagemCategory | '无尽精进策', StratagemStyleInfo> = {
  五行异变策: {
    label: '【五行异变策】',
    text: '#9e2b25',
    stroke: 0x9e2b25,
    badgeBg: 0x9e2b25,
    tint: 0xf7efe9
  },
  相生连环策: {
    label: '【相生连环策】',
    text: '#235739',
    stroke: 0x2e6b47,
    badgeBg: 0x2e6b47,
    tint: 0xeef5f0
  },
  攻防逆转策: {
    label: '【攻防逆转策】',
    text: '#563082',
    stroke: 0x6b3fa0,
    badgeBg: 0x6b3fa0,
    tint: 0xf3eef8
  },
  奇谋战法策: {
    label: '【奇谋战法策】',
    text: '#1c496e',
    stroke: 0x255c8a,
    badgeBg: 0x255c8a,
    tint: 0xebf2f7
  },
  观星借天策: {
    label: '【观星借天策】',
    text: '#875714',
    stroke: 0xa06b1e,
    badgeBg: 0xa06b1e,
    tint: 0xf8f1e4
  },
  无尽精进策: {
    label: '【无尽精进策】',
    text: '#3f464d',
    stroke: 0x545b62,
    badgeBg: 0x545b62,
    tint: 0xf0efec
  }
}

export function getStratagemStyle(aug: Augment): StratagemStyleInfo {
  if (aug.repeatable) return STRATAGEM_STYLE_MAP['无尽精进策']
  if (aug.stratagemCategory && STRATAGEM_STYLE_MAP[aug.stratagemCategory]) {
    return STRATAGEM_STYLE_MAP[aug.stratagemCategory]
  }
  return STRATAGEM_STYLE_MAP['奇谋战法策']
}

/**
 * 军师锦囊三选一弹窗（无品质平权 · 三国典故五大策系 · 四大独立乘区归集）
 * 严格遵循 docs/Wuxing_System_Design.md 第七章设计规范：
 * - 废除白绿蓝紫金品质，按【五大策系】平权呈现
 * - 展示三国历史典故出处、底层规则改写前后质变、四独立乘区加成与看天选策指南
 * - 保底 1 张在场武将/五行契合卡 + 易策令换牌
 */
export class AugmentSelectModal extends Phaser.GameObjects.Container {
  private augmentManager: AugmentManager
  private currentOptions: Augment[] = []
  private cardContainers: Phaser.GameObjects.Container[] = []
  private bottomBarContainer?: Phaser.GameObjects.Container
  private onSelectCallback: (selected: Augment) => void
  private onCloseCallback?: () => void
  private onViewStatusCallback?: (onDone: () => void) => void
  private isViewingStatus: boolean = false
  private escKey?: Phaser.Input.Keyboard.Key

  private deployedHeroIds: string[]
  private deployedWuXing: any[]

  constructor(
    scene: Phaser.Scene,
    augmentManager: AugmentManager,
    deployedHeroIds: string[],
    deployedWuXing: any[],
    onSelect: (selected: Augment) => void,
    onClose?: () => void,
    onViewStatus?: (onDone: () => void) => void
  ) {
    const width = scene.cameras.main.width
    const height = scene.cameras.main.height

    super(scene, 0, 0)
    this.augmentManager = augmentManager
    this.deployedHeroIds = deployedHeroIds
    this.deployedWuXing = deployedWuXing
    this.onSelectCallback = onSelect
    this.onCloseCallback = onClose
    this.onViewStatusCallback = onViewStatus

    this.setDepth(InkDepth.popup)

    // 1. 半透明宣纸微晕遮罩（35% 极淡微透，战场局势清晰可见，彻底告别大黑块遮挡）
    const overlay = scene.add.rectangle(0, 0, width, height, 0x1a1815, 0.35)
    overlay.setOrigin(0, 0)
    overlay.setInteractive()
    this.add(overlay)

    // 2. 顶部标题长卷与右上角返回按钮
    this.createHeader(width)

    // 3. 抽取初始 3 张卡（保底 1 张契合卡 + 2 张纯随机）
    this.currentOptions = this.augmentManager.drawOptions(this.deployedHeroIds, this.deployedWuXing, 3)

    if (this.currentOptions.length === 0) {
      this.renderEmptyState(width, height)
    } else {
      this.renderCards(width, height)
      this.createBottomBar(width, height)
    }

    // 4. 监听 ESC 键直接返回（若正在上方查看已得锦囊，优先由锦囊总览关闭）
    if (scene.input.keyboard) {
      this.escKey = scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC)
      this.escKey.on('down', () => {
        if (this.isViewingStatus) return
        this.closeModal()
      })
    }

    scene.add.existing(this)

    // 入场动效
    this.setAlpha(0)
    scene.tweens.add({
      targets: this,
      alpha: 1,
      duration: 240,
      ease: 'Sine.easeOut'
    })

    SoundFX.thud(0.3)
  }

  private createHeader(width: number): void {
    const pickedCount = this.augmentManager.getActiveAugments().length
    const title = inkText(this.scene, width / 2, 44, '◆ 运筹帷幄 · 军师定计 ◆', {
      size: 24,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5
    })
    title.setStroke('#1c1915', 3.5)

    const subtitle = inkText(
      this.scene,
      width / 2,
      74,
      pickedCount > 0 && this.onViewStatusCallback
        ? `点击画策即定  ·  已修得 ${pickedCount}/5 策（点击览策）`
        : `点击画策即定  ·  已修得 ${pickedCount}/5 策`,
      {
        size: 13,
        color: '#e8dbbe',
        originX: 0.5
      }
    )

    if (pickedCount > 0 && this.onViewStatusCallback) {
      subtitle.setInteractive({ useHandCursor: true })
      subtitle.on('pointerover', () => subtitle.setColor('#fff4d6'))
      subtitle.on('pointerout', () => subtitle.setColor('#e8dbbe'))
      subtitle.on('pointerup', () => {
        if (this.isViewingStatus) return
        this.isViewingStatus = true
        this.onViewStatusCallback?.(() => {
          this.isViewingStatus = false
        })
      })
    }

    const closeBtn = this.createCloseIconButton(width - 44, 46)

    this.add([title, subtitle, closeBtn])
  }

  /**
   * 右上角极简宣纸圆印关闭图标（常态纯矢量 × 印，悬停朱砂高亮并轻浮「暂存返回」提示）
   */
  private createCloseIconButton(x: number, y: number): Phaser.GameObjects.Container {
    const cx = Math.round(x)
    const cy = Math.round(y)
    const btn = this.scene.add.container(cx, cy)

    const bgGfx = this.scene.add.graphics()
    const iconGfx = this.scene.add.graphics()

    const drawState = (hovered: boolean): void => {
      bgGfx.clear()
      iconGfx.clear()

      // 贴底微影
      bgGfx.fillStyle(0x18130e, 0.22)
      bgGfx.fillCircle(1, 2, 17)

      // 宣纸圆印底
      bgGfx.fillStyle(hovered ? 0xfdfbf7 : InkColor.paperPanel, 0.95)
      bgGfx.fillCircle(0, 0, 17)
      bgGfx.lineStyle(hovered ? 1.6 : 1.3, hovered ? InkColor.cinnabar : InkColor.ink, hovered ? 0.95 : 0.72)
      bgGfx.strokeCircle(0, 0, 17)
      bgGfx.lineStyle(0.9, hovered ? InkColor.cinnabar : InkColor.inkFaint, 0.28)
      bgGfx.strokeCircle(0, 0, 13.5)

      // 矢量水墨关闭「×」交叉笔触
      const strokeCol = hovered ? InkColor.cinnabar : InkColor.inkStrong
      iconGfx.lineStyle(2.2, strokeCol, 0.95)
      iconGfx.lineBetween(-5.5, -5.5, 5.5, 5.5)
      iconGfx.lineBetween(5.5, -5.5, -5.5, 5.5)
      iconGfx.fillStyle(strokeCol, 0.95)
      iconGfx.fillCircle(-5.5, -5.5, 1.0)
      iconGfx.fillCircle(5.5, 5.5, 1.0)
      iconGfx.fillCircle(5.5, -5.5, 1.0)
      iconGfx.fillCircle(-5.5, 5.5, 1.0)
    }

    drawState(false)

    // 悬停轻提示胶囊（常态隐藏，悬停时在左侧轻盈浮现「暂存返回」）
    const tipContainer = this.scene.add.container(-25, 0)
    tipContainer.setAlpha(0)
    const tipTxt = inkText(this.scene, -8, 0, '暂存返回', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    const tipW = Math.round(tipTxt.width + 16)
    const tipBg = this.scene.add.graphics()
    tipBg.fillStyle(InkColor.paperPanel, 0.95)
    tipBg.fillRoundedRect(-tipW, -11, tipW, 22, 4)
    tipBg.lineStyle(1, InkColor.ink, 0.45)
    tipBg.strokeRoundedRect(-tipW, -11, tipW, 22, 4)
    tipContainer.add([tipBg, tipTxt])

    const hit = this.scene.add.rectangle(0, 0, 38, 38, 0x000000, 0)
    hit.setInteractive({ useHandCursor: true })
    hit.on('pointerover', () => {
      drawState(true)
      btn.setScale(1.05)
      this.scene.tweens.killTweensOf(tipContainer)
      this.scene.tweens.add({ targets: tipContainer, alpha: 1, duration: 120 })
    })
    hit.on('pointerout', () => {
      drawState(false)
      btn.setScale(1)
      this.scene.tweens.killTweensOf(tipContainer)
      this.scene.tweens.add({ targets: tipContainer, alpha: 0, duration: 100 })
    })
    hit.on('pointerup', () => this.closeModal())

    btn.add([tipContainer, bgGfx, iconGfx, hit])
    return btn
  }

  private renderEmptyState(width: number, height: number): void {
    const cx = width / 2
    const cy = height / 2

    const box = this.scene.add.graphics()
    box.fillStyle(InkColor.paperPanel, 0.96)
    box.fillRoundedRect(cx - 220, cy - 90, 440, 180, InkRadius.md)
    box.lineStyle(2, InkColor.ink, 0.75)
    box.strokeRoundedRect(cx - 220, cy - 90, 440, 180, InkRadius.md)
    this.add(box)

    const t1 = inkText(this.scene, cx, cy - 40, '【军略已臻化境】', {
      size: 22,
      color: InkText.strong,
      bold: true,
      originX: 0.5
    })

    const t2 = inkText(this.scene, cx, cy - 5, '所有天命妙计皆已修得，三军用命，气吞万里！', {
      size: 14,
      color: InkText.faint,
      originX: 0.5
    })

    const returnBtn = createInkButton(this.scene, cx, cy + 45, 150, 40, '返回迎敌', {
      fill: InkColor.cinnabar,
      hoverFill: 0xb53a32,
      textColor: '#ffffff',
      fontSize: 15,
      onClick: () => this.closeModal()
    })

    this.add([t1, t2, returnBtn])
  }

  private renderCards(width: number, height: number): void {
    for (const c of this.cardContainers) {
      c.destroy()
    }
    this.cardContainers = []

    const cardW = 316
    const cardH = 380
    const spacing = 32
    const totalW = this.currentOptions.length * cardW + (this.currentOptions.length - 1) * spacing
    const startX = (width - totalW) / 2 + cardW / 2
    const cardY = height / 2 - 6

    this.currentOptions.forEach((aug, index) => {
      const cx = startX + index * (cardW + spacing)
      const card = this.createSingleCard(cx, cardY, cardW, cardH, aug)
      this.cardContainers.push(card)
      this.add(card)

      card.setY(cardY + 28)
      card.setAlpha(0)
      this.scene.tweens.add({
        targets: card,
        y: cardY,
        alpha: 1,
        duration: 300,
        delay: index * 70,
        ease: 'Cubic.easeOut'
      })
    })
  }

  private createSingleCard(
    x: number,
    y: number,
    w: number,
    h: number,
    aug: Augment
  ): Phaser.GameObjects.Container {
    const scene = this.scene
    const c = scene.add.container(Math.round(x), Math.round(y))
    const style = getStratagemStyle(aug)

    // 1. 宣纸立轴底板与双线古墨边框（极简三层结构，点击整卡即选）
    const bg = scene.add.graphics()
    const drawCardFrame = (hover: boolean) => {
      bg.clear()
      bg.fillStyle(hover ? 0xfbf8f1 : style.tint, 0.98)
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, InkRadius.md)
      bg.lineStyle(hover ? 2.5 : 1.8, hover ? 0xd4af37 : style.stroke, 0.95)
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, InkRadius.md)

      bg.lineStyle(1, style.stroke, hover ? 0.45 : 0.25)
      bg.strokeRoundedRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 4)

      // 顶部朱砂天杆细饰
      bg.fillStyle(style.badgeBg, 0.92)
      bg.fillRoundedRect(-w / 2 + 16, -h / 2 + 16, w - 32, 26, 3)
    }
    drawCardFrame(false)
    c.add(bg)

    // 第一层：策系朱印与大字策名 + 四字词头（增加超宽自动微缩保护）
    const cleanCat = style.label.replace(/[【】]/g, '')
    const catLabel = inkText(
      scene,
      0,
      -h / 2 + 29,
      `${cleanCat} · ${aug.targetDimension || '奇谋'}`,
      {
        size: 12,
        color: '#fdfbf7',
        bold: true,
        originX: 0.5
      }
    )
    if (catLabel.width > w - 44) {
      catLabel.setScale((w - 44) / catLabel.width)
    }

    const displayName = aug.name.startsWith('《') ? aug.name : `《${aug.name}》`
    const nameText = inkText(scene, 0, -h / 2 + 74, displayName, {
      size: 24,
      color: InkText.strong,
      bold: true,
      originX: 0.5
    })
    if (nameText.width > w - 36) {
      nameText.setScale((w - 36) / nameText.width)
    }

    const mechStr = (aug.mechanismTitle || aug.subtitle || '军师奇谋').replace(/[【】]/g, '')
    const mechText = inkText(scene, 0, -h / 2 + 108, `· ${mechStr} ·`, {
      size: 13,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5
    })
    if (mechText.width > w - 36) {
      mechText.setScale((w - 36) / mechText.width)
    }
    c.add([catLabel, nameText, mechText])

    // 第二层：中央留白画心（动态字号与高度保护，杜绝长文案上下溢出撞到标题或底栏）
    const ruleY = 24
    const ruleH = 172
    const ruleBox = scene.add.rectangle(0, ruleY, w - 32, ruleH, 0xfdfaf2, 0.9)
    ruleBox.setStrokeStyle(1, style.stroke, 0.35)
    c.add(ruleBox)

    const conciseEffect = (aug.ruleAfter || aug.description || '')
      .replace(/^改写后：\s*/, '')
      .replace(/（归入【[^】]+】[^）]*）/g, '')
      .replace(/（严格归入[^）]*）/g, '')
      .trim()

    const descWrapW = w - 54
    const maxDescH = ruleH - 18
    const descText = inkText(scene, -w / 2 + 27, ruleY, conciseEffect, {
      size: 14,
      bold: true,
      color: '#1e1b18',
      wrapWidth: descWrapW,
      lineSpacing: 5,
      originX: 0,
      originY: 0.5
    })
    if (descText.height > maxDescH) {
      descText.setFontSize(12)
      descText.setLineSpacing(3)
      descText.setWordWrapWidth(descWrapW, true)
      if (descText.height > maxDescH) {
        const s = maxDescH / descText.height
        descText.setScale(s)
      }
    }
    c.add(descText)

    // 第三层：地脚朱砂「定策」金石印章 + 左对齐精炼数值题跋（严防与红印重叠）
    const bucketSummary = this.buildBucketSummary(aug)
    const footerY = h / 2 - 36
    const bucketBox = scene.add.rectangle(0, footerY, w - 32, 32, 0xf6efe0, 0.95)
    bucketBox.setStrokeStyle(1, 0xa0782f, 0.45)

    const sealBox = scene.add.rectangle(-w / 2 + 42, footerY, 44, 22, InkColor.cinnabar)
    const sealTxt = inkText(scene, -w / 2 + 42, footerY, '定策', {
      size: 12,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const bucketLeftX = -w / 2 + 72
    const maxBucketW = w - 96
    const bucketText = inkText(scene, bucketLeftX, footerY, bucketSummary, {
      size: 12,
      color: '#8a5a14',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    if (bucketText.width > maxBucketW) {
      bucketText.setScale(maxBucketW / bucketText.width)
    }
    c.add([bucketBox, sealBox, sealTxt, bucketText])

    c.setSize(w, h)
    c.setInteractive({ useHandCursor: true })

    c.on('pointerover', () => {
      drawCardFrame(true)
      scene.tweens.add({
        targets: c,
        scaleX: 1.03,
        scaleY: 1.03,
        duration: 150,
        ease: 'Quad.easeOut'
      })
    })

    c.on('pointerout', () => {
      drawCardFrame(false)
      scene.tweens.add({
        targets: c,
        scaleX: 1.0,
        scaleY: 1.0,
        duration: 150,
        ease: 'Quad.easeOut'
      })
    })

    c.on('pointerdown', () => {
      this.handlePickAugment(aug)
    })

    return c
  }

  private buildBucketSummary(aug: Augment): string {
    const ef = aug.effects
    const items: string[] = []
    if (ef.attackPercentBonus) items.push(`攻击 +${Math.round(ef.attackPercentBonus * 100)}%`)
    if (ef.damageIncreaseBonus) items.push(`增伤 +${Math.round(ef.damageIncreaseBonus * 100)}%`)
    if (ef.reactionDamageMultiplier) items.push(`相生 +${Math.round(ef.reactionDamageMultiplier * 100)}%`)
    if (ef.vulnerabilityBonus) items.push(`易伤 +${Math.round(ef.vulnerabilityBonus * 100)}%`)
    if (ef.critRateBonus) items.push(`暴率 +${Math.round(ef.critRateBonus * 100)}%`)
    if (ef.critDamageBonus) items.push(`暴伤 +${Math.round(ef.critDamageBonus * 100)}%`)
    if (ef.attackSpeedBonus) items.push(`攻速 +${Math.round(ef.attackSpeedBonus * 100)}%`)
    if (ef.attackRangeBonus) items.push(`射程 +${ef.attackRangeBonus}`)
    if (ef.costGainBonus) items.push(`军费 +${Math.round(ef.costGainBonus * 100)}%`)
    if (ef.baseMaxHealthBonus) items.push(`帅营 +${ef.baseMaxHealthBonus}`)
    return items.slice(0, 2).join(' · ') || (aug.mechanismTitle || '专属机制质变').replace(/[【】]/g, '')
  }

  private createBottomBar(width: number, height: number): void {
    this.bottomBarContainer?.destroy()
    this.bottomBarContainer = this.scene.add.container(0, 0)
    this.add(this.bottomBarContainer)

    const count = this.augmentManager.getRerollCount()
    const canReroll = count > 0
    const hasWoodenOx = this.augmentManager.hasSpecialAugment('aug_wooden_ox')
    const oxBonusNote = hasWoodenOx ? ' · 木牛+3%' : ''

    const rerollBtn = createInkButton(
      this.scene,
      width / 2,
      height - 44,
      hasWoodenOx ? 256 : 216,
      36,
      `◆ 易策换牌（余 ${count}）${oxBonusNote} ◆`,
      {
        fill: canReroll ? InkColor.paperDeep : 0x666666,
        hoverFill: canReroll ? InkColor.paper : 0x666666,
        textColor: canReroll ? InkText.strong : '#cccccc',
        fontSize: 13,
        stroke: canReroll ? 0xa0782f : 0x444444,
        onClick: () => this.handleReroll()
      }
    )

    this.bottomBarContainer.add(rerollBtn)
  }

  private handleReroll(): void {
    if (this.augmentManager.getRerollCount() <= 0) return

    const newOptions = this.augmentManager.reroll(this.deployedHeroIds, this.deployedWuXing)
    if (newOptions) {
      this.currentOptions = newOptions
      const width = this.scene.cameras.main.width
      const height = this.scene.cameras.main.height

      this.renderCards(width, height)
      this.createBottomBar(width, height)

      SoundFX.thud(0.3)
    }
  }

  private handlePickAugment(aug: Augment): void {
    this.augmentManager.selectAugment(aug)
    SoundFX.bowSnap(0.6)

    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleY: 0.95,
      duration: 200,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.destroy()
        this.onSelectCallback(aug)
      }
    })
  }

  public closeModal(): void {
    SoundFX.thud(0.3)
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleY: 0.95,
      duration: 180,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.destroy()
        if (this.onCloseCallback) {
          this.onCloseCallback()
        }
      }
    })
  }

  destroy(fromScene?: boolean): void {
    if (this.escKey) {
      this.escKey.removeAllListeners()
    }
    super.destroy(fromScene)
  }
}
