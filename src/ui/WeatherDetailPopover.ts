import Phaser from 'phaser'
import {
  DynamicWeatherConfig,
  DynamicWeatherId,
  WeatherSystem
} from '@/core/battle/WeatherSystem'
import { WuXing, WuXingNames } from '@/types'
import {
  InkColor,
  InkText,
  INK_WUXING,
  inkText
} from './InkTheme'
import { SoundFX } from '@/effects/SoundFX'

export type WeatherIconKey = DynamicWeatherId | 'clear' | 'sun' | 'rain' | 'wind' | 'fog'

/**
 * 绘制六大古战场天时专属水墨矢量图标（晴空 / 朔风 / 梅雨 / 暴雪 / 焚风 / 黄沙）
 * 同时复用于顶部司天匾图标与司天观星浮笺详情卡。
 */
export function drawWeatherVectorIcon(
  g: Phaser.GameObjects.Graphics,
  key: WeatherIconKey,
  isColoredBg: boolean,
  hasDualWeather: boolean = false,
  cx: number = 0,
  cy: number = 0,
  scale: number = 1
): void {
  const fg = isColoredBg ? 0xfdfbf7 : InkColor.inkStrong
  const accent = isColoredBg ? 0xf5d67b : 0xa0782f
  const s = scale
  const x = (dx: number) => cx + dx * s
  const y = (dy: number) => cy + dy * s

  if (key === 'fire_drought' || key === 'sun') {
    // 赤地焚风 / 烈日：赤金太阳 + 八方光芒
    g.fillStyle(accent, 0.96)
    g.fillCircle(x(0), y(0), 4.4 * s)
    g.lineStyle(1.4 * s, fg, 0.94)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      g.lineBetween(
        x(Math.cos(a) * 6.4),
        y(Math.sin(a) * 6.4),
        x(Math.cos(a) * 9.4),
        y(Math.sin(a) * 9.4)
      )
    }
  } else if (key === 'wood_rain' || key === 'rain') {
    // 梅雨瘴林 / 骤雨：云冠 + 三道斜雨丝
    g.fillStyle(fg, 0.88)
    g.fillCircle(x(-3.5), y(-3.5), 3.5 * s)
    g.fillCircle(x(1.4), y(-4.4), 4.1 * s)
    g.fillCircle(x(5.0), y(-3.0), 2.9 * s)
    g.lineStyle(1.45 * s, accent, 0.96)
    g.lineBetween(x(-4.0), y(1.8), x(-6.0), y(7.4))
    g.lineBetween(x(0.5), y(1.8), x(-1.5), y(7.4))
    g.lineBetween(x(5.0), y(1.8), x(3.0), y(7.4))
  } else if (key === 'water_snow') {
    // 寒潮暴雪：六瓣玄冬冰晶雪花
    g.lineStyle(1.35 * s, fg, 0.94)
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3
      const dx = Math.cos(a) * 8.4
      const dy = Math.sin(a) * 8.4
      g.lineBetween(x(-dx), y(-dy), x(dx), y(dy))
    }
    g.lineStyle(1.15 * s, accent, 0.94)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const bx = Math.cos(a) * 5.2
      const by = Math.sin(a) * 5.2
      const leftA = a + Math.PI * 0.72
      const rightA = a - Math.PI * 0.72
      g.lineBetween(x(bx), y(by), x(bx + Math.cos(leftA) * 2.6), y(by + Math.sin(leftA) * 2.6))
      g.lineBetween(x(bx), y(by), x(bx + Math.cos(rightA) * 2.6), y(by + Math.sin(rightA) * 2.6))
    }
    g.fillStyle(accent, 0.98)
    g.fillCircle(x(0), y(0), 1.8 * s)
  } else if (key === 'metal_wind' || key === 'wind') {
    // 朔风凛冽 / 狂风：三道灵动流风卷尾
    g.lineStyle(1.5 * s, fg, 0.92)
    g.lineBetween(x(-8.8), y(-4.4), x(4.8), y(-4.4))
    g.lineBetween(x(-6.8), y(0), x(8.0), y(0))
    g.lineBetween(x(-8.8), y(4.4), x(3.0), y(4.4))
    g.lineStyle(1.25 * s, accent, 0.94)
    g.strokeCircle(x(5.8), y(-6.1), 1.8 * s)
    g.strokeCircle(x(4.8), y(6.1), 1.8 * s)
  } else if (key === 'earth_sand' || key === 'fog') {
    // 黄沙漫天 / 浓雾：三层错落飞沙轻岚带 + 沙粒
    g.lineStyle(1.7 * s, fg, 0.86)
    g.lineBetween(x(-8.4), y(-4.8), x(5.6), y(-4.8))
    g.lineStyle(1.7 * s, accent, 0.92)
    g.lineBetween(x(-5.4), y(0), x(8.2), y(0))
    g.lineStyle(1.7 * s, fg, 0.76)
    g.lineBetween(x(-7.8), y(4.8), x(4.6), y(4.8))
    g.fillStyle(accent, 0.95)
    g.fillCircle(x(8.2), y(-4.8), 1.15 * s)
    g.fillCircle(x(-8.2), y(0), 1.15 * s)
    g.fillCircle(x(7.4), y(4.8), 1.15 * s)
  } else {
    // 晴空朗日：素雅金阳玉环
    g.lineStyle(1.5 * s, accent, 0.96)
    g.strokeCircle(x(0), y(0), 5.4 * s)
    g.fillStyle(fg, 0.86)
    g.fillCircle(x(0), y(0), 2.1 * s)
    g.lineStyle(1.2 * s, fg, 0.74)
    g.lineBetween(x(0), y(-8.8), x(0), y(-7.0))
    g.lineBetween(x(0), y(7.0), x(0), y(8.8))
    g.lineBetween(x(-8.8), y(0), x(-7.0), y(0))
    g.lineBetween(x(7.0), y(0), x(8.8), y(0))
  }

  // 双天时角标金点
  if (hasDualWeather) {
    g.fillStyle(0xf5d67b, 1)
    g.fillCircle(x(10.8), y(-8.4), 2.3 * s)
  }
}

interface ParsedWeatherEffects {
  favored?: string
  hazard?: string
  neutral?: string
}

function parseWeatherDescription(desc: string): ParsedWeatherEffects {
  const m = desc.match(/【顺天】([^；;]+)[；;]?\s*【天险】(.+)/)
  if (m) {
    return {
      favored: m[1].trim().replace(/[。.]$/, ''),
      hazard: m[2].trim().replace(/[。.]$/, '')
    }
  }
  return { neutral: desc.trim() }
}

/**
 * 司天观星浮笺（点击顶部天时图标后优雅展开的非阻断水墨详卡）
 *
 * 相比旧版一闪而过、单行超长截断的 Toast：
 * - 结构化拆分「顺势/逆势五行」「顺天增益」「天险挑战」「谋略建言」「下段天时预告」；
 * - 全自动根据换行高度测量面板尺寸，杜绝文字重叠与裁剪；
 * - 顶部指针直指天时图标，点击卡外空白处或再次点击图标即轻盈合卷，不打断战局视野。
 */
export class WeatherDetailPopover extends Phaser.GameObjects.Container {
  private dismissMask: Phaser.GameObjects.Rectangle
  private onCloseCallback?: () => void
  private onEscKey: () => void
  private isClosing: boolean = false

  constructor(
    scene: Phaser.Scene,
    weatherSystem: WeatherSystem,
    currentWave: number,
    anchorX: number,
    onClose?: () => void
  ) {
    const viewW = scene.cameras.main.width
    const viewH = scene.cameras.main.height
    const cardW = 428
    const cardX = Math.max(12, Math.min(viewW - cardW - 12, Math.round(viewW / 2 - cardW / 2)))
    const cardY = 46

    super(scene, cardX, cardY)
    this.onCloseCallback = onClose
    this.setDepth(52)

    // 1. 透明卡外点击收起层（不压暗画面，不阻断战场观感）
    this.dismissMask = scene.add.rectangle(0, 0, viewW, viewH, 0x000000, 0.001)
    this.dismissMask.setOrigin(0, 0)
    this.dismissMask.setDepth(50)
    this.dismissMask.setInteractive()
    this.dismissMask.on('pointerdown', () => this.close())
    this.onEscKey = () => this.close()
    scene.input.keyboard?.on('keydown-ESC', this.onEscKey)

    // 2. 底层背景层（先占位，待全部排版测高完成后一次性精准绘制）
    const bgGfx = scene.add.graphics()
    this.add(bgGfx)

    const cur = weatherSystem.getCurrentWeather()
    const sec = weatherSystem.getCurrentSecondaryWeather()
    const safeWave = Math.max(1, currentWave)
    const segIdx = weatherSystem.getSegmentIndex(safeWave)
    const segStart = segIdx * 5 + 1
    const segEnd = segStart + 4
    const next = weatherSystem.getNextSegmentWeather(safeWave)
    const nextStart = (segIdx + 1) * 5 + 1
    const nextEnd = nextStart + 4

    const padX = 16
    const innerW = cardW - padX * 2
    let cursorY = 14

    // === 区块 1：卷首（大天时矢量徽标 + 名称 + 波次段标签 + 副标题 + 关闭叉） ===
    const emblemSize = 36
    const emblemCx = padX + emblemSize / 2
    const emblemCy = cursorY + emblemSize / 2
    const emblemGfx = scene.add.graphics()
    const accentColor = cur.element ? (INK_WUXING[cur.element]?.border ?? InkColor.cinnabar) : InkColor.inkFaint
    emblemGfx.fillStyle(cur.element ? accentColor : InkColor.paperDeep, cur.element ? 0.94 : 0.96)
    emblemGfx.fillRoundedRect(padX, cursorY, emblemSize, emblemSize, 6)
    emblemGfx.lineStyle(1.2, InkColor.ink, cur.element ? 0.55 : 0.45)
    emblemGfx.strokeRoundedRect(padX, cursorY, emblemSize, emblemSize, 6)
    drawWeatherVectorIcon(emblemGfx, cur.id, Boolean(cur.element), Boolean(sec), emblemCx, emblemCy, 1.15)
    this.add(emblemGfx)

    const titleX = padX + emblemSize + 12
    const titleText = inkText(scene, titleX, cursorY + 10, cur.name, {
      size: 17,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.add(titleText)

    // 波次周期胶囊标签
    const waveSpanLabel = `第 ${segStart}~${segEnd} 波`
    const wavePillX = Math.round(titleX + titleText.width + 10)
    const wavePillTxt = inkText(scene, wavePillX + 7, cursorY + 10, waveSpanLabel, {
      size: 12,
      color: InkText.wash,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const wavePillW = Math.round(wavePillTxt.width + 14)
    const wavePillBg = scene.add.graphics()
    wavePillBg.fillStyle(InkColor.paperDeep, 0.9)
    wavePillBg.fillRoundedRect(wavePillX, cursorY + 1, wavePillW, 18, 3)
    wavePillBg.lineStyle(1, InkColor.inkFaint, 0.4)
    wavePillBg.strokeRoundedRect(wavePillX, cursorY + 1, wavePillW, 18, 3)
    this.add([wavePillBg, wavePillTxt])

    // 副标题
    const subText = inkText(scene, titleX, cursorY + 29, cur.subtitle, {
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

    // === 区块 2：五行顺逆亲和条 ===
    const affH = 26
    const affGfx = scene.add.graphics()
    affGfx.fillStyle(InkColor.paperDeep, 0.65)
    affGfx.fillRoundedRect(padX, cursorY, innerW, affH, 4)
    affGfx.lineStyle(1, InkColor.ink, 0.14)
    affGfx.strokeRoundedRect(padX, cursorY, innerW, affH, 4)
    this.add(affGfx)

    const affMidY = Math.round(cursorY + affH / 2)
    if (cur.favoredElements.length > 0 || cur.disfavoredElements.length > 0) {
      let ax = padX + 10
      const favLabel = inkText(scene, ax, affMidY, `顺势 +${Math.round(cur.favoredDamageBonus * 100)}%`, {
        size: 12,
        color: '#3f6333',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      this.add(favLabel)
      ax += Math.round(favLabel.width + 8)
      ax = this.addWuXingPills(scene, ax, affMidY, cur.favoredElements)

      // 右侧逆势五行
      const disStartX = Math.max(ax + 18, Math.round(padX + innerW * 0.52))
      const sepGfx = scene.add.graphics()
      sepGfx.lineStyle(1, InkColor.ink, 0.16)
      sepGfx.lineBetween(disStartX - 10, cursorY + 5, disStartX - 10, cursorY + affH - 5)
      this.add(sepGfx)

      const disLabel = inkText(scene, disStartX, affMidY, `逆势 ${Math.round(cur.disfavoredDamagePenalty * 100)}%`, {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      this.add(disLabel)
      this.addWuXingPills(scene, Math.round(disStartX + disLabel.width + 8), affMidY, cur.disfavoredElements)
    } else {
      const neutralLabel = inkText(
        scene,
        Math.round(cardW / 2),
        affMidY,
        '全五行均衡 · 敌我属性与元素效果皆为 100% 基准',
        {
          size: 12,
          color: InkText.wash,
          bold: true,
          originX: 0.5,
          originY: 0.5
        }
      )
      this.add(neutralLabel)
    }

    cursorY += affH + 10

    // === 区块 3：结构化顺天 / 天险要点 ===
    const parsed = parseWeatherDescription(cur.description)
    if (parsed.favored) {
      cursorY = this.addEffectRow(scene, padX, cursorY, innerW, '顺天', 0x4b6e3f, parsed.favored)
      cursorY += 7
    }
    if (parsed.hazard) {
      cursorY = this.addEffectRow(scene, padX, cursorY, innerW, '天险', 0xa3322a, parsed.hazard)
      cursorY += 9
    }
    if (parsed.neutral) {
      cursorY = this.addEffectRow(scene, padX, cursorY, innerW, '中正', 0x8f6b2d, parsed.neutral)
      cursorY += 9
    }

    // === 区块 4（可选）：无尽二重烽火 伴生双象 ===
    if (sec) {
      cursorY = this.addSecondaryWeatherBlock(scene, padX, cursorY, innerW, sec)
      cursorY += 9
    }

    // === 区块 5：谋略建言暖底条 ===
    if (cur.tacticalGuide) {
      const tipText = inkText(scene, padX + 12, cursorY + 7, `谋略：${cur.tacticalGuide}`, {
        size: 12,
        color: InkText.wash,
        bold: true,
        originX: 0,
        originY: 0,
        wrapWidth: innerW - 20,
        lineSpacing: 4
      })
      const tipBoxH = Math.max(26, Math.ceil(tipText.height) + 14)
      const tipBg = scene.add.graphics()
      tipBg.fillStyle(0xebe2cf, 0.78)
      tipBg.fillRoundedRect(padX, cursorY, innerW, tipBoxH, 4)
      tipBg.fillStyle(0xa0782f, 0.92)
      tipBg.fillRoundedRect(padX, cursorY, 3, tipBoxH, 1.5)
      this.add([tipBg, tipText])
      cursorY += tipBoxH + 10
    }

    // === 区块 6：下段天时预告栏 ===
    const divGfx = scene.add.graphics()
    divGfx.lineStyle(1, InkColor.ink, 0.14)
    divGfx.lineBetween(padX, cursorY, cardW - padX, cursorY)
    this.add(divGfx)
    cursorY += 8

    const footerH = 26
    const footerMidY = Math.round(cursorY + footerH / 2)
    const nextPrefix = inkText(scene, padX, footerMidY, `下段预告 · 第 ${nextStart}~${nextEnd} 波`, {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.add(nextPrefix)

    // 右对齐预告详情：微缩图标 + 名称 + 统帅/五行短签
    const nextMeta = next.element
      ? `${WuXingNames[next.element]} · ${next.vanguardBossName}`
      : '终局决战'
    const nextMetaTxt = inkText(scene, cardW - padX, footerMidY, nextMeta, {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    const nextNameX = Math.round(cardW - padX - nextMetaTxt.width - 8)
    const nextNameTxt = inkText(scene, nextNameX, footerMidY, next.name, {
      size: 13,
      color: InkText.strong,
      bold: true,
      originX: 1,
      originY: 0.5
    })

    const miniSize = 20
    const miniCx = Math.round(nextNameX - nextNameTxt.width - miniSize / 2 - 6)
    const miniBg = scene.add.graphics()
    const nextAccent = next.element ? (INK_WUXING[next.element]?.border ?? InkColor.inkFaint) : InkColor.paperDeep
    miniBg.fillStyle(nextAccent, next.element ? 0.9 : 0.95)
    miniBg.fillRoundedRect(miniCx - miniSize / 2, footerMidY - miniSize / 2, miniSize, miniSize, 4)
    miniBg.lineStyle(1, InkColor.ink, 0.4)
    miniBg.strokeRoundedRect(miniCx - miniSize / 2, footerMidY - miniSize / 2, miniSize, miniSize, 4)
    drawWeatherVectorIcon(miniBg, next.id, Boolean(next.element), false, miniCx, footerMidY, 0.72)
    this.add([miniBg, nextNameTxt, nextMetaTxt])

    cursorY += footerH + 10

    // === 最终精准绘制浮笺底板、外框、投影与顶部指角 ===
    const cardH = Math.round(cursorY)
    const caretX = Math.max(24, Math.min(cardW - 24, Math.round(anchorX - cardX)))

    // 卡内拦截点击穿透（点卡片本身不关闭）
    const cardHit = scene.add.rectangle(cardW / 2, cardH / 2, cardW, cardH, 0x000000, 0)
    cardHit.setInteractive()
    this.addAt(cardHit, 0)

    // 柔和宣纸浮笺投影
    bgGfx.fillStyle(0x18130e, 0.18)
    bgGfx.fillRoundedRect(2, 4, cardW, cardH, 6)

    // 宣纸主体底色
    bgGfx.fillStyle(InkColor.paper, 0.98)
    bgGfx.fillRoundedRect(0, 0, cardW, cardH, 6)

    // 外实内虚水墨双边
    bgGfx.lineStyle(1.4, InkColor.ink, 0.68)
    bgGfx.strokeRoundedRect(0, 0, cardW, cardH, 6)
    bgGfx.lineStyle(1, accentColor, 0.28)
    bgGfx.strokeRoundedRect(3.5, 3.5, cardW - 7, cardH - 7, 4)

    // 顶部指向天时图标的无缝三角指角（覆盖顶边接缝后仅描两腰）
    bgGfx.fillStyle(InkColor.paper, 0.99)
    bgGfx.fillTriangle(caretX - 7, 1.8, caretX, -6, caretX + 7, 1.8)
    bgGfx.lineStyle(1.35, InkColor.ink, 0.68)
    bgGfx.lineBetween(caretX - 7, 0, caretX, -6)
    bgGfx.lineBetween(caretX, -6, caretX + 7, 0)

    // 轻盈展开入场动效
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

  private addWuXingPills(
    scene: Phaser.Scene,
    startX: number,
    midY: number,
    elements: WuXing[]
  ): number {
    let x = startX
    const pillW = 22
    const pillH = 18
    for (const el of elements) {
      const style = INK_WUXING[el]
      const g = scene.add.graphics()
      g.fillStyle(style.fill, 0.96)
      g.fillRoundedRect(x, Math.round(midY - pillH / 2), pillW, pillH, 3)
      g.lineStyle(1, style.border, 0.88)
      g.strokeRoundedRect(x, Math.round(midY - pillH / 2), pillW, pillH, 3)
      const t = inkText(scene, Math.round(x + pillW / 2), midY, style.label, {
        size: 12,
        color: style.text,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      this.add([g, t])
      x += pillW + 5
    }
    return x
  }

  private addEffectRow(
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

  private addSecondaryWeatherBlock(
    scene: Phaser.Scene,
    x: number,
    y: number,
    innerW: number,
    sec: DynamicWeatherConfig
  ): number {
    const title = inkText(scene, x + 10, y + 7, `伴生双象 · ${sec.name}（${sec.subtitle}）`, {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0
    })
    const body = inkText(scene, x + 10, y + 25, sec.description, {
      size: 12,
      color: InkText.wash,
      bold: true,
      originX: 0,
      originY: 0,
      wrapWidth: innerW - 20,
      lineSpacing: 3
    })
    const boxH = Math.ceil(25 + body.height + 8)
    const g = scene.add.graphics()
    g.fillStyle(0xf5ece4, 0.85)
    g.fillRoundedRect(x, y, innerW, boxH, 4)
    g.lineStyle(1, InkColor.cinnabar, 0.35)
    g.strokeRoundedRect(x, y, innerW, boxH, 4)
    this.add([g, title, body])
    return y + boxH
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
