import Phaser from 'phaser'
import { Augment, StratagemCategory } from '@/types/augment'
import { WuXing } from '@/types/wuxing.types'
import { AugmentManager } from '@/core/augment/AugmentManager'
import {
  AugmentTacticalContext,
  AugmentTacticalEvaluation,
  TacticalDimensionAdvice,
  evaluateAugmentOptions,
  buildBattleIntelSummary
} from '@/core/augment/AugmentTacticalAdvisor'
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

export interface AugmentSelectModalOptions {
  backdropAlpha?: number
  tacticalContext?: AugmentTacticalContext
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

interface DimensionRowPalette {
  bg: number
  border: number
  borderAlpha: number
  borderWidth: number
  accent: number
  titleColor: string
  valueColor: string
  badgeBg: number
  badgeText: string
}

function getDimensionPalette(dim: TacticalDimensionAdvice): DimensionRowPalette {
  if (dim.key === 'roster') {
    if (dim.matchLevel === 'strong') {
      return {
        bg: 0xe6f1e4,
        border: 0x2f6b3c,
        borderAlpha: 0.92,
        borderWidth: 1.3,
        accent: 0x2f6b3c,
        titleColor: '#22522d',
        valueColor: '#183b20',
        badgeBg: 0x2f6b3c,
        badgeText: '#fdfbf7'
      }
    }
    if (dim.matchLevel === 'partial') {
      return {
        bg: 0xf7efdc,
        border: 0xa07524,
        borderAlpha: 0.78,
        borderWidth: 1.1,
        accent: 0x9c6e1c,
        titleColor: '#6e4d0e',
        valueColor: '#332714',
        badgeBg: 0x8f6618,
        badgeText: '#fdfbf7'
      }
    }
    if (dim.matchLevel === 'universal') {
      return {
        bg: 0xf3f1e8,
        border: 0x6b7862,
        borderAlpha: 0.45,
        borderWidth: 1,
        accent: 0x55734a,
        titleColor: '#354d2d',
        valueColor: '#242921',
        badgeBg: 0xe1ebd8,
        badgeText: '#264d24'
      }
    }
    return {
      bg: 0xf4efe3,
      border: 0x8c8270,
      borderAlpha: 0.36,
      borderWidth: 1,
      accent: 0x8c8270,
      titleColor: '#484236',
      valueColor: '#3a352a',
      badgeBg: 0xe6dfd0,
      badgeText: '#484236'
    }
  }

  if (dim.key === 'weather') {
    if (dim.matchLevel === 'strong') {
      return {
        bg: 0xe2eef6,
        border: 0x1f5c87,
        borderAlpha: 0.92,
        borderWidth: 1.3,
        accent: 0x1f5c87,
        titleColor: '#164669',
        valueColor: '#0f3047',
        badgeBg: 0x1f5c87,
        badgeText: '#fdfbf7'
      }
    }
    if (dim.matchLevel === 'upcoming' || dim.matchLevel === 'partial') {
      return {
        bg: 0xf6eedb,
        border: 0x9c7222,
        borderAlpha: 0.72,
        borderWidth: 1.1,
        accent: 0x9c7222,
        titleColor: '#6e4d0e',
        valueColor: '#2e2516',
        badgeBg: 0xede0be,
        badgeText: '#6b490c'
      }
    }
    if (dim.matchLevel === 'universal') {
      return {
        bg: 0xf3f0e6,
        border: 0x6a7882,
        borderAlpha: 0.42,
        borderWidth: 1,
        accent: 0x466982,
        titleColor: '#2b495e',
        valueColor: '#242b30',
        badgeBg: 0xe1eaef,
        badgeText: '#214863'
      }
    }
    return {
      bg: 0xf4efe3,
      border: 0x8c8270,
      borderAlpha: 0.36,
      borderWidth: 1,
      accent: 0x5b7282,
      titleColor: '#484236',
      valueColor: '#29333b',
      badgeBg: 0xe6dfd0,
      badgeText: '#484236'
    }
  }

  // counter (专克强敌)
  if (dim.matchLevel === 'strong') {
    return {
      bg: 0xf8e7e4,
      border: 0xa33229,
      borderAlpha: 0.92,
      borderWidth: 1.3,
      accent: 0xa33229,
      titleColor: '#82221b',
      valueColor: '#4d1511',
      badgeBg: 0xa33229,
      badgeText: '#fdfbf7'
    }
  }
  if (dim.matchLevel === 'upcoming' || dim.matchLevel === 'partial') {
    return {
      bg: 0xf7ecdf,
      border: 0xa66624,
      borderAlpha: 0.74,
      borderWidth: 1.1,
      accent: 0xa66624,
      titleColor: '#753f0e',
      valueColor: '#362112',
      badgeBg: 0xf0dbc4,
      badgeText: '#753b0b'
    }
  }
  if (dim.matchLevel === 'universal') {
    return {
      bg: 0xf4efe6,
      border: 0x8f6b5f,
      borderAlpha: 0.42,
      borderWidth: 1,
      accent: 0x8c473e,
      titleColor: '#692d26',
      valueColor: '#2e2321',
      badgeBg: 0xf0e1dd,
      badgeText: '#7a251e'
    }
  }
  return {
    bg: 0xf4efe3,
    border: 0x8c8270,
    borderAlpha: 0.36,
    borderWidth: 1,
    accent: 0x8c554c,
    titleColor: '#484236',
    valueColor: '#362924',
    badgeBg: 0xe6dfd0,
    badgeText: '#484236'
  }
}

/**
 * 军师锦囊三选一弹窗（无品质平权 · 三国典故五大策系 · 谋略三鉴实时契合高亮）
 * 严格遵循 docs/Wuxing_System_Design.md 第七章设计规范：
 * - 顶部【战局情报条】浓缩呈现当前阵容阵脉、当前/预告天时与即将来袭统帅弱点
 * - 每张锦囊卡内置【谋略三鉴】：突出展示「契合阵容 / 最佳天时 / 专克强敌」及实时战局契合徽章
 * - 对当前战局契合度最高者授予「军师首推 / 军师荐策」金边朱印，大幅降低挑选决策成本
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
  private deployedWuXing: WuXing[]
  private tacticalContext: AugmentTacticalContext
  private hasIntelBar: boolean = false

  constructor(
    scene: Phaser.Scene,
    augmentManager: AugmentManager,
    deployedHeroIds: string[],
    deployedWuXing: WuXing[],
    onSelect: (selected: Augment) => void,
    onClose?: () => void,
    options?: AugmentSelectModalOptions
  ) {
    const width = scene.cameras.main.width
    const height = scene.cameras.main.height

    super(scene, 0, 0)
    this.augmentManager = augmentManager
    this.deployedHeroIds = deployedHeroIds
    this.deployedWuXing = deployedWuXing
    this.tacticalContext = options?.tacticalContext ?? {
      deployedHeroIds,
      deployedWuXing,
      activeAugmentIds: augmentManager.getActiveAugments().map((a) => a.id)
    }
    this.onSelectCallback = onSelect
    this.onCloseCallback = onClose

    pushInkModal()
    this.modalTracked = true
    this.setDepth(InkDepth.popup)

    // 1. 半透明水墨遮罩（战局内默认 0.56 兼顾观战与聚焦，并阻断点击透传）
    const overlay = scene.add.rectangle(0, 0, width, height, 0x1a1815, options?.backdropAlpha ?? 0.56)
    overlay.setOrigin(0, 0)
    overlay.setInteractive()
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
    })
    overlay.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
    })
    this.add(overlay)

    // 2. 顶部标题长卷、右上角返回按钮与当前战局情报条
    this.createHeader(width)
    this.createBattleIntelStrip(width)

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
    const headerY = 40

    // 宋墨鎏金题额牌，确保在深色战场或浅色宣纸图鉴上均清晰醒目且不与底层标题重叠
    const plaqueW = 348
    const plaqueH = 38
    const plaqueG = this.scene.add.graphics()
    plaqueG.fillStyle(0x211c16, 0.94)
    plaqueG.fillRoundedRect(cx - plaqueW / 2, headerY - plaqueH / 2, plaqueW, plaqueH, 6)
    plaqueG.lineStyle(1.4, 0xc9a342, 0.82)
    plaqueG.strokeRoundedRect(cx - plaqueW / 2, headerY - plaqueH / 2, plaqueW, plaqueH, 6)
    plaqueG.lineStyle(0.8, 0xf6eedc, 0.25)
    plaqueG.strokeRoundedRect(cx - plaqueW / 2 + 3, headerY - plaqueH / 2 + 3, plaqueW - 6, plaqueH - 6, 4)

    const title = inkText(this.scene, cx, headerY, '◆ 运筹帷幄 · 军师定计 ◆', {
      size: 19,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    // 右上角圆印关闭按钮与第 3 张卡牌右缘（cx + 518）对齐
    const closeX = Math.min(width - 42, Math.round(cx + 501))
    const closeBtn = this.createCloseIconButton(closeX, headerY)

    this.add([plaqueG, title, closeBtn])
  }

  /**
   * 顶部战局情报横带：一行速览【在阵阵容】【当前→预告天时】【即将交锋统帅弱点】
   * 与下方三张锦囊卡（总宽 1036px）严格左右齐边，方便横向对照决策
   */
  private createBattleIntelStrip(width: number): void {
    const summary = buildBattleIntelSummary(this.tacticalContext)
    if (!summary) {
      this.hasIntelBar = false
      return
    }
    this.hasIntelBar = true

    const cx = Math.round(width / 2)
    const barW = 1036
    const barH = 30
    const barY = 82
    const leftX = Math.round(cx - barW / 2)

    const strip = this.scene.add.container(0, 0)
    const bg = this.scene.add.graphics()
    bg.fillStyle(0x211c16, 0.9)
    bg.fillRoundedRect(leftX, barY - barH / 2, barW, barH, 5)
    bg.lineStyle(1.1, 0xc9a342, 0.52)
    bg.strokeRoundedRect(leftX, barY - barH / 2, barW, barH, 5)
    strip.add(bg)

    let contentStartX = leftX + 12
    if (summary.isSimulation) {
      const simW = 42
      const simBg = this.scene.add.graphics()
      simBg.fillStyle(0x8f6b18, 0.96)
      simBg.fillRoundedRect(contentStartX, barY - 9, simW, 18, 3)
      const simTxt = inkText(this.scene, Math.round(contentStartX + simW / 2), barY, '演练', {
        size: 12,
        color: '#fdfbf7',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      strip.add([simBg, simTxt])
      contentStartX += simW + 10
    }

    const usableW = leftX + barW - 12 - contentStartX
    const colWidths = [
      Math.floor(usableW * 0.34),
      Math.floor(usableW * 0.32),
      usableW - Math.floor(usableW * 0.34) - Math.floor(usableW * 0.32)
    ]

    const segments = [
      { dotColor: 0x62b073, textColor: '#e9f5e6', text: summary.rosterText },
      { dotColor: 0x6bb0db, textColor: '#f7ead0', text: summary.weatherText },
      { dotColor: 0xe36b62, textColor: '#fae0db', text: summary.enemyText }
    ]

    let cursorX = contentStartX
    segments.forEach((seg, idx) => {
      const cw = colWidths[idx]
      if (idx > 0) {
        bg.lineStyle(1, 0xc9a342, 0.32)
        bg.lineBetween(cursorX, barY - 8, cursorX, barY + 8)
      }

      const padLeft = idx === 0 ? 4 : 12
      const dotX = cursorX + padLeft + 4
      bg.fillStyle(seg.dotColor, 0.96)
      bg.fillCircle(dotX, barY, 3.5)

      const txtX = dotX + 10
      const maxW = Math.max(80, cw - padLeft - 22)
      const t = inkText(this.scene, txtX, barY, seg.text, {
        size: 12,
        color: seg.textColor,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      if (t.width > maxW) {
        t.setScale(maxW / t.width)
      }
      strip.add(t)

      cursorX += cw
    })

    this.add(strip)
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

      bgGfx.fillStyle(0x18130e, 0.22)
      bgGfx.fillCircle(1, 2, 17)

      bgGfx.fillStyle(hovered ? 0xfdfbf7 : InkColor.paperPanel, 0.95)
      bgGfx.fillCircle(0, 0, 17)
      bgGfx.lineStyle(hovered ? 1.6 : 1.3, hovered ? InkColor.cinnabar : InkColor.ink, hovered ? 0.95 : 0.72)
      bgGfx.strokeCircle(0, 0, 17)
      bgGfx.lineStyle(0.9, hovered ? InkColor.cinnabar : InkColor.inkFaint, 0.28)
      bgGfx.strokeCircle(0, 0, 13.5)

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

    const evaluations = evaluateAugmentOptions(this.currentOptions, this.tacticalContext)

    const cardW = 332
    const cardH = 456
    const spacing = 20
    const totalW = this.currentOptions.length * cardW + (this.currentOptions.length - 1) * spacing
    const startX = (width - totalW) / 2 + cardW / 2
    const cardY = this.hasIntelBar ? Math.round(height / 2 - 14) : Math.round(height / 2 - 24)

    this.currentOptions.forEach((aug, index) => {
      const cx = startX + index * (cardW + spacing)
      const evalInfo = evaluations[index]
      const card = this.createSingleCard(cx, cardY, cardW, cardH, aug, evalInfo)
      this.cardContainers.push(card)
      this.add(card)

      card.setY(cardY + 24)
      card.setAlpha(0)
      this.scene.tweens.add({
        targets: card,
        y: cardY,
        alpha: 1,
        duration: 280,
        delay: index * 65,
        ease: 'Cubic.easeOut'
      })
    })
  }

  private createSingleCard(
    x: number,
    y: number,
    w: number,
    h: number,
    aug: Augment,
    evalInfo: AugmentTacticalEvaluation
  ): Phaser.GameObjects.Container {
    const scene = this.scene
    const c = scene.add.container(Math.round(x), Math.round(y))
    const style = getStratagemStyle(aug)
    const isRec = evalInfo.isRecommended
    const innerW = w - 28 // 304px

    // 1. 宣纸立轴底板与双线古墨/鎏金边框（完全不透明 1.0，杜绝底层透字）
    const bg = scene.add.graphics()
    const drawCardFrame = (hover: boolean) => {
      bg.clear()

      // 军师首推卡牌增加柔和鎏金外晕，聚焦视线
      if (isRec) {
        bg.fillStyle(0xd4af37, hover ? 0.28 : 0.18)
        bg.fillRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, InkRadius.md + 3)
      }

      bg.fillStyle(hover ? 0xfdfaf3 : style.tint, 1.0)
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, InkRadius.md)

      const outerColor = hover ? 0xd4af37 : isRec ? 0xc49328 : style.stroke
      const outerWidth = hover ? 2.6 : isRec ? 2.4 : 1.8
      bg.lineStyle(outerWidth, outerColor, 1.0)
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, InkRadius.md)

      bg.lineStyle(1, isRec ? 0xc49328 : style.stroke, hover ? 0.5 : isRec ? 0.42 : 0.26)
      bg.strokeRoundedRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 4)

      // 顶部策系天杆细饰
      bg.fillStyle(style.badgeBg, 1.0)
      bg.fillRoundedRect(-innerW / 2, -h / 2 + 14, innerW, 24, 3)
    }
    drawCardFrame(false)
    c.add(bg)

    // 军师首推顶部骑边鎏金朱印（严格位于卡片顶缘 y = -h/2，与下方天杆保持净空）
    if (isRec && evalInfo.recommendBadgeText) {
      const recTxt = inkText(scene, 0, -h / 2, evalInfo.recommendBadgeText, {
        size: 12,
        color: '#fffaf0',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const recW = Math.round(recTxt.width + 18)
      const recH = 22
      const recCenterX = Math.round(w / 2 - 14 - recW / 2)
      recTxt.setX(recCenterX)

      const recBg = scene.add.graphics()
      const isStrongRec = evalInfo.strongMatchCount >= 2
      recBg.fillStyle(isStrongRec ? InkColor.cinnabar : 0x8f6b18, 1.0)
      recBg.fillRoundedRect(recCenterX - recW / 2, -h / 2 - recH / 2, recW, recH, 4)
      recBg.lineStyle(1.2, 0xf7e1a0, 0.92)
      recBg.strokeRoundedRect(recCenterX - recW / 2, -h / 2 - recH / 2, recW, recH, 4)
      c.add([recBg, recTxt])
    }

    // 第一层：策系朱印与大字策名 + 核心词头
    const cleanCat = style.label.replace(/[【】]/g, '')
    const cleanDim = (aug.targetDimension || '奇谋')
      .replace(/\s*\([a-zA-Z0-9_\s]+\)/g, '')
      .trim()
    const catLabel = inkText(scene, 0, -h / 2 + 26, `${cleanCat} · ${cleanDim}`, {
      size: 12,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    if (catLabel.width > innerW - 12) {
      catLabel.setScale((innerW - 12) / catLabel.width)
    }

    const displayName = aug.name.startsWith('《') ? aug.name : `《${aug.name}》`
    const nameText = inkText(scene, 0, -h / 2 + 58, displayName, {
      size: 22,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    if (nameText.width > innerW) {
      nameText.setScale(innerW / nameText.width)
    }

    const mechStr = (aug.mechanismTitle || aug.subtitle || '军师奇谋').replace(/[【】]/g, '')
    const mechText = inkText(scene, 0, -h / 2 + 84, `· ${mechStr} ·`, {
      size: 13,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    if (mechText.width > innerW) {
      mechText.setScale(innerW / mechText.width)
    }
    c.add([catLabel, nameText, mechText])

    // 第二层：核心效果留白画心（顶部一句核心卖点横幅 + 精炼规则正文）
    const ruleTop = -h / 2 + 98 // -130
    const ruleH = 138
    const ruleCenterY = ruleTop + ruleH / 2 // -61
    const ruleBox = scene.add.rectangle(0, ruleCenterY, innerW, ruleH, 0xfcf9f2, 1.0)
    ruleBox.setStrokeStyle(1, style.stroke, 0.45)
    c.add(ruleBox)

    const pitchH = 28
    const pitchBand = scene.add.graphics()
    pitchBand.fillStyle(style.tint, 1.0)
    pitchBand.fillRect(-innerW / 2 + 1, ruleTop + 1, innerW - 2, pitchH)
    pitchBand.lineStyle(1, style.stroke, 0.25)
    pitchBand.lineBetween(-innerW / 2 + 8, ruleTop + pitchH + 1, innerW / 2 - 8, ruleTop + pitchH + 1)

    const pitchText = inkText(scene, 0, Math.round(ruleTop + pitchH / 2 + 1), getAugmentOneLiner(aug), {
      size: 13,
      color: style.text,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    if (pitchText.width > innerW - 14) {
      pitchText.setScale((innerW - 14) / pitchText.width)
    }
    c.add([pitchBand, pitchText])

    const conciseEffect = (aug.ruleAfter || aug.description || '')
      .replace(/^改写后：\s*/, '')
      .replace(/（归入【[^】]+】[^）]*）/g, '')
      .replace(/（严格归入[^）]*）/g, '')
      .trim()

    const descWrapW = innerW - 22
    const descAreaTop = ruleTop + pitchH + 2
    const descAreaH = ruleH - pitchH - 2 // 108px
    const descCenterY = Math.round(descAreaTop + descAreaH / 2)
    const maxDescH = descAreaH - 12 // 96px

    const descText = inkText(scene, -innerW / 2 + 11, descCenterY, conciseEffect, {
      size: 13,
      bold: false,
      color: '#1f1b16',
      wrapWidth: descWrapW,
      lineSpacing: 3,
      originX: 0,
      originY: 0.5
    })
    if (descText.height > maxDescH) {
      descText.setFontSize(12)
      descText.setLineSpacing(2)
      descText.updateText()
      if (descText.height > maxDescH) {
        descText.setScale(maxDescH / descText.height)
      }
    }
    c.add(descText)

    // 第三层：【谋略三鉴】契合阵容 / 最佳天时 / 专克强敌（含实时战局匹配高亮胶囊）
    const tacticalStartY = ruleTop + ruleH + 8 // +16
    const rowH = 48
    const rowGap = 6
    const dimensions: TacticalDimensionAdvice[] = [
      evalInfo.roster,
      evalInfo.weather,
      evalInfo.counter
    ]

    dimensions.forEach((dim, idx) => {
      const ry = tacticalStartY + idx * (rowH + rowGap)
      this.renderTacticalDimensionRow(c, innerW, ry, rowH, dim)
    })

    // 第四层：地脚朱砂「定策」金石印章 + 左对齐精炼数值题跋
    const bucketSummary = this.buildBucketSummary(aug)
    const footerY = h / 2 - 30 // +198
    const bucketBox = scene.add.rectangle(0, footerY, innerW, 32, 0xf6f0e2, 0.98)
    bucketBox.setStrokeStyle(1, 0xa0782f, 0.5)

    const sealX = Math.round(-innerW / 2 + 28)
    const sealBox = scene.add.rectangle(sealX, footerY, 44, 22, InkColor.cinnabar)
    const sealTxt = inkText(scene, sealX, footerY, '定策', {
      size: 12,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const bucketLeftX = Math.round(-innerW / 2 + 58)
    const maxBucketW = innerW - 68
    const bucketText = inkText(scene, bucketLeftX, footerY, bucketSummary, {
      size: 12,
      color: InkText.goldDark,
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
        scaleX: 1.025,
        scaleY: 1.025,
        duration: 140,
        ease: 'Quad.easeOut'
      })
    })

    c.on('pointerout', () => {
      drawCardFrame(false)
      scene.tweens.add({
        targets: c,
        scaleX: 1.0,
        scaleY: 1.0,
        duration: 140,
        ease: 'Quad.easeOut'
      })
    })

    c.on('pointerdown', () => {
      this.handlePickAugment(aug)
    })

    return c
  }

  /**
   * 渲染单条【谋略三鉴】速查行（契合阵容 / 最佳天时 / 专克强敌）
   * - 左侧色条 + 柔和宣纸底色 + 右上角高对比匹配状态徽章 + 下行具体目标结论
   */
  private renderTacticalDimensionRow(
    parent: Phaser.GameObjects.Container,
    innerW: number,
    topY: number,
    rowH: number,
    dim: TacticalDimensionAdvice
  ): void {
    const scene = this.scene
    const leftX = Math.round(-innerW / 2)
    const rightX = Math.round(innerW / 2)
    const palette = getDimensionPalette(dim)

    const g = scene.add.graphics()
    g.fillStyle(palette.bg, 1.0)
    g.fillRoundedRect(leftX, topY, innerW, rowH, 4)
    g.lineStyle(palette.borderWidth, palette.border, palette.borderAlpha)
    g.strokeRoundedRect(leftX, topY, innerW, rowH, 4)
    g.fillStyle(palette.accent, 0.96)
    g.fillRoundedRect(leftX, topY, 3.5, rowH, { tl: 4, bl: 4, tr: 0, br: 0 })
    parent.add(g)

    // 第一行：维度标签 + 右侧实时契合状态胶囊
    const line1Y = Math.round(topY + 14)
    const labelTxt = inkText(scene, leftX + 11, line1Y, `◆ ${dim.label}`, {
      size: 12,
      color: palette.titleColor,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    parent.add(labelTxt)

    if (dim.badgeText) {
      const badgeTxt = inkText(scene, 0, line1Y, dim.badgeText, {
        size: 12,
        color: palette.badgeText,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const maxBadgeW = innerW - 108
      if (badgeTxt.width > maxBadgeW - 14) {
        badgeTxt.setScale((maxBadgeW - 14) / badgeTxt.width)
      }
      const badgeW = Math.round(badgeTxt.displayWidth + 12)
      const badgeH = 18
      const badgeRight = rightX - 8
      const badgeLeft = badgeRight - badgeW
      badgeTxt.setX(Math.round(badgeLeft + badgeW / 2))

      const badgeG = scene.add.graphics()
      badgeG.fillStyle(palette.badgeBg, 0.98)
      badgeG.fillRoundedRect(badgeLeft, Math.round(line1Y - badgeH / 2), badgeW, badgeH, 3)
      parent.add([badgeG, badgeTxt])
    }

    // 第二行：具体契合武将/天时/强敌精炼结论（单行自适应防溢出）
    const line2Y = Math.round(topY + 34)
    const valueTxt = inkText(scene, leftX + 11, line2Y, dim.summary, {
      size: 12,
      color: palette.valueColor,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const maxValW = innerW - 20
    if (valueTxt.width > maxValW) {
      valueTxt.setScale(maxValW / valueTxt.width)
    }
    parent.add(valueTxt)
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

    // 置于卡牌正下方 (y = 608)，与底部五虎手卷 Dock (y >= 640) 保持安全净空，杜绝重叠
    const rerollY = Math.min(Math.round(height - 112), Math.round(height / 2 + 248))
    const rerollBtn = createInkButton(
      this.scene,
      width / 2,
      rerollY,
      hasWoodenOx ? 268 : 224,
      36,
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
