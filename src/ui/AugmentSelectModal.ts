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
  pushInkModal,
  popInkModal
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
    text: '#992b22',
    stroke: 0xa33229,
    badgeBg: 0xa33229,
    tint: 0xf4e8e3
  },
  相生连环策: {
    label: '【相生连环策】',
    text: '#336130',
    stroke: 0x3b6b38,
    badgeBg: 0x3b6b38,
    tint: 0xe7efe2
  },
  攻防逆转策: {
    label: '【攻防逆转策】',
    text: '#5c3f6b',
    stroke: 0x6b4c7a,
    badgeBg: 0x6b4c7a,
    tint: 0xede7f0
  },
  奇谋战法策: {
    label: '【奇谋战法策】',
    text: '#245270',
    stroke: 0x295b7a,
    badgeBg: 0x295b7a,
    tint: 0xe4edf1
  },
  观星借天策: {
    label: '【观星借天策】',
    text: '#825f12',
    stroke: 0x8f6b18,
    badgeBg: 0x8f6b18,
    tint: 0xf2ebd8
  },
  无尽精进策: {
    label: '【无尽精进策】',
    text: '#3f464d',
    stroke: 0x525a61,
    badgeBg: 0x525a61,
    tint: 0xebeae4
  }
}

export function getStratagemStyle(aug: Augment): StratagemStyleInfo {
  if (aug.repeatable) return STRATAGEM_STYLE_MAP['无尽精进策']
  if (aug.stratagemCategory && STRATAGEM_STYLE_MAP[aug.stratagemCategory]) {
    return STRATAGEM_STYLE_MAP[aug.stratagemCategory]
  }
  return STRATAGEM_STYLE_MAP['奇谋战法策']
}

/** 30 卷锦囊极简一句核心卖点（左栏名录与局内三选一共享，一扫即懂、绝不截断省略） */
export const AUGMENT_ONE_LINER: Record<string, string> = {
  aug_nourish_spread: '滋养扩圈+35% · 留毒直爆火',
  aug_wind_fire: '燎原炸后留火 · 无缝接熔岩',
  aug_molten_core: '熔岩定时挂土 · 无缝接淬刃',
  aug_sharp_edge: '淬刃+2飞刃 · 挂金接碎冰',
  aug_ice_shatter: '碎冰扩散水湿 · 瞬间接滋养',
  aug_iron_chain: '水湿敌军连索 · 暴击反应共伤',
  aug_bowang_fire: '火灼叠至8层 · 4层高温融甲',
  aug_five_cycle: '每类状态+15%易伤 · 至高+75%',
  aug_bagua_miracle: '破盾削夺三抗40% · 全面瓦解',
  aug_guanyu_yanyu: '3层毒爆真伤 · 回血100%反噬',
  aug_zhangfei_roar: '土重效率+50% · 破刚暴伤+35%',
  aug_zhaoyun_dragon: '敌越快越脆 · 我方攻速转攻击',
  aug_huangzhong_bow: '超距转穿甲暴伤 · 专克重甲',
  aug_machao_cavalry: '静止照样满额流血 · 斩杀加速',
  aug_seven_captures: '敌韧性刚毅100%反转我方暴击',
  aug_longzhong_plan: '放招60%邀相生搭档免费合击',
  aug_grass_boats: '引爆相生全军减CD 1.2s + 充能',
  aug_empty_city: '微降攻速 · 战法+55% & 附着+45%',
  aug_wooden_ox: '易策令+2 · 换牌叠加攻速攻击',
  aug_wuzhangyuan_star: '免疫天时负面 · 顺天红利+50%',
  aug_celestial_tome: '当前+预告双天时红利同存',
  aug_endless_wuxing_harmony: '天时轮转充能60% · 20s必附着',
  aug_endless_ink_rain: '攻速+30% 射程+40 · 阵脉+15%',
  aug_endless_sword_burst: '攻+30% 暴伤+35% · 裂重易伤+25%',
  aug_endless_iron_fortress: '城防上限+15回血 · 军费赏银+50%',
  aug_repeat_attack: '全军攻击力永久 +12%（可叠加）',
  aug_repeat_speed: '全军攻速永久 +15%（可叠加）',
  aug_repeat_heal: '恢复城防 +4 · 上限永久 +5',
  aug_repeat_cost: '击杀军费赏银 +25%（可叠加）',
  aug_repeat_reaction: '五行相生伤害 +35%（可叠加）'
}

export function getAugmentOneLiner(aug: Augment): string {
  return (
    AUGMENT_ONE_LINER[aug.id] ||
    (aug.mechanismTitle || aug.subtitle || '专属奇谋质变').replace(/[【】]/g, '')
  )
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
  private escHandler?: () => void
  private isClosing: boolean = false
  private modalTracked: boolean = false

  private deployedHeroIds: string[]
  private deployedWuXing: any[]

  constructor(
    scene: Phaser.Scene,
    augmentManager: AugmentManager,
    deployedHeroIds: string[],
    deployedWuXing: any[],
    onSelect: (selected: Augment) => void,
    onClose?: () => void,
    options?: { backdropAlpha?: number }
  ) {
    const width = scene.cameras.main.width
    const height = scene.cameras.main.height

    super(scene, 0, 0)
    this.augmentManager = augmentManager
    this.deployedHeroIds = deployedHeroIds
    this.deployedWuXing = deployedWuXing
    this.onSelectCallback = onSelect
    this.onCloseCallback = onClose

    pushInkModal()
    this.modalTracked = true
    this.setDepth(InkDepth.popup)

    // 1. 半透明水墨遮罩（战局内默认 0.52 兼顾观战与聚焦，并阻断点击透传）
    const overlay = scene.add.rectangle(0, 0, width, height, 0x1a1815, options?.backdropAlpha ?? 0.52)
    overlay.setOrigin(0, 0)
    overlay.setInteractive()
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
    })
    overlay.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
    })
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

    // 4. 监听 ESC 键直接返回（使用 keydown-ESC 与全局弹窗/暂停键统一）
    if (scene.input.keyboard) {
      this.escHandler = () => {
        this.closeModal()
      }
      scene.input.keyboard.on('keydown-ESC', this.escHandler)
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
    const cx = Math.round(width / 2)
    const headerY = 76

    // 宋墨鎏金题额牌，确保在深色战场或浅色宣纸图鉴上均清晰醒目且不与底层标题重叠
    const plaqueW = 348
    const plaqueH = 42
    const plaqueG = this.scene.add.graphics()
    plaqueG.fillStyle(0x211c16, 0.92)
    plaqueG.fillRoundedRect(cx - plaqueW / 2, headerY - plaqueH / 2, plaqueW, plaqueH, 6)
    plaqueG.lineStyle(1.4, 0xc9a342, 0.78)
    plaqueG.strokeRoundedRect(cx - plaqueW / 2, headerY - plaqueH / 2, plaqueW, plaqueH, 6)
    plaqueG.lineStyle(0.8, 0xf6eedc, 0.25)
    plaqueG.strokeRoundedRect(cx - plaqueW / 2 + 3, headerY - plaqueH / 2 + 3, plaqueW - 6, plaqueH - 6, 4)

    const title = inkText(this.scene, cx, headerY, '◆ 运筹帷幄 · 军师定计 ◆', {
      size: 20,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    // 右上角圆印关闭按钮与第 3 张卡牌右缘（cx + 506）对齐，远离底层页面返回按钮
    const closeX = Math.min(width - 44, Math.round(cx + 490))
    const closeBtn = this.createCloseIconButton(closeX, headerY)

    this.add([plaqueG, title, closeBtn])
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
    const cardY = Math.round(height / 2 - 42)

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

    // 1. 宣纸立轴底板与双线古墨边框（完全不透明 1.0，杜绝底层图鉴透字）
    const bg = scene.add.graphics()
    const drawCardFrame = (hover: boolean) => {
      bg.clear()
      bg.fillStyle(hover ? 0xfdfaf3 : style.tint, 1.0)
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, InkRadius.md)
      bg.lineStyle(hover ? 2.5 : 1.8, hover ? 0xd4af37 : style.stroke, 1.0)
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, InkRadius.md)

      bg.lineStyle(1, style.stroke, hover ? 0.45 : 0.28)
      bg.strokeRoundedRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 4)

      // 顶部朱砂天杆细饰
      bg.fillStyle(style.badgeBg, 1.0)
      bg.fillRoundedRect(-w / 2 + 16, -h / 2 + 16, w - 32, 26, 3)
    }
    drawCardFrame(false)
    c.add(bg)

    // 第一层：策系朱印与大字策名 + 四字词头（清洗英文枚举括号，增加超宽自动微缩保护）
    const cleanCat = style.label.replace(/[【】]/g, '')
    const cleanDim = (aug.targetDimension || '奇谋')
      .replace(/\s*\([a-zA-Z0-9_\s]+\)/g, '')
      .trim()
    const catLabel = inkText(
      scene,
      0,
      -h / 2 + 29,
      `${cleanCat} · ${cleanDim}`,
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
      variant: 'calligraphy',
      color: '#1f1b16',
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

    // 第二层：中央留白画心（顶部一句核心卖点高显横幅 + 清晰分界 + 精简规则正文，局内 1 秒秒读）
    const ruleY = 24
    const ruleH = 172
    const ruleBox = scene.add.rectangle(0, ruleY, w - 32, ruleH, 0xfcf9f2, 1.0)
    ruleBox.setStrokeStyle(1, style.stroke, 0.45)
    c.add(ruleBox)

    const pitchTop = ruleY - ruleH / 2
    const pitchBand = scene.add.graphics()
    pitchBand.fillStyle(style.tint, 1.0)
    pitchBand.fillRect(-w / 2 + 17, pitchTop + 1, w - 34, 30)
    pitchBand.lineStyle(1, style.stroke, 0.25)
    pitchBand.lineBetween(-w / 2 + 24, pitchTop + 31, w / 2 - 24, pitchTop + 31)
    const pitchText = inkText(scene, 0, pitchTop + 16, getAugmentOneLiner(aug), {
      size: 13,
      color: style.text,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    if (pitchText.width > w - 48) {
      pitchText.setScale((w - 48) / pitchText.width)
    }
    c.add([pitchBand, pitchText])

    const conciseEffect = (aug.ruleAfter || aug.description || '')
      .replace(/^改写后：\s*/, '')
      .replace(/（归入【[^】]+】[^）]*）/g, '')
      .replace(/（严格归入[^）]*）/g, '')
      .trim()

    const descWrapW = w - 54
    const descCenterY = pitchTop + 32 + (ruleH - 32) / 2
    const maxDescH = ruleH - 44
    const descText = inkText(scene, -w / 2 + 27, descCenterY, conciseEffect, {
      size: 13,
      bold: false,
      color: '#1f1b16',
      wrapWidth: descWrapW,
      lineSpacing: 4,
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
    const bucketBox = scene.add.rectangle(0, footerY, w - 32, 32, 0xf6f0e2, 0.98)
    bucketBox.setStrokeStyle(1, 0xa0782f, 0.5)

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
      color: '#78520e',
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

    // 置于卡牌正下方 (y = 556)，与底部五虎手卷 Dock (y >= 640) 保持 84px 安全净空，杜绝重叠
    const rerollBtn = createInkButton(
      this.scene,
      width / 2,
      Math.round(height / 2 + 196),
      hasWoodenOx ? 268 : 224,
      38,
      `◆ 易策换牌（余 ${count}）${oxBonusNote} ◆`,
      {
        fill: canReroll ? InkColor.paperDeep : 0xd8d1c2,
        hoverFill: canReroll ? InkColor.paper : 0xd8d1c2,
        textColor: canReroll ? InkText.strong : '#484236',
        fontSize: 13,
        stroke: canReroll ? 0xa0782f : 0x7c7464,
        disabled: !canReroll,
        onClick: () => this.handleReroll()
      }
    )

    this.bottomBarContainer.add(rerollBtn)
  }

  private handleReroll(): void {
    if (this.isClosing) return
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
    if (this.isClosing) return
    this.isClosing = true
    for (const c of this.cardContainers) {
      c.disableInteractive()
    }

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
    if (this.isClosing) return
    this.isClosing = true
    for (const c of this.cardContainers) {
      c.disableInteractive()
    }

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
