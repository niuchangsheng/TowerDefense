import Phaser from 'phaser'
import { SaveManager } from '@/core/save/SaveManager'
import {
  InkColor,
  InkText,
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  inkToast
} from '@/ui/InkTheme'
import { SoundFX } from '@/effects/SoundFX'

type FeatureIconKind = 'heroes' | 'equipment' | 'augments' | 'mechanics'

/**
 * 标题场景（宋明水墨长卷典藏版）
 *
 * UED 核心设计：
 * 1. 全幅宋画留白构图：复用 GLSL 动态云雾 + 披麻皴法远山古松亭台，辅以柔雾、活水微澜、归雁与落英；
 * 2. 无框巨墨书法主标题：「三国 · [朱砂白文竖印: 五行] · 塔防」直接呼吸于宣纸天际，去繁复重框；
 * 3. 虎符朱砂出征令：紧凑鎏金朱漆主钮，动态呈现实录征战进度；
 * 4. 四枢极简宣纸名刺：专属程序化水墨矢量图标取代旧方块字，全量接入 inkText 高清超采样排版。
 */
export default class TitleScene extends Phaser.Scene {
  private isTransitioning: boolean = false
  private animTweens: Phaser.Tweens.Tween[] = []
  private shanshuiBg: ShanshuiShaderHandle | null = null
  private waterRippleGfx: Phaser.GameObjects.Graphics | null = null
  private waterPhase: number = 0
  private waterAccumMs: number = 0
  private onWaterUpdate?: (_time: number, delta: number) => void

  constructor() {
    super({ key: 'TitleScene' })
  }

  init(): void {
    SaveManager.getInstance().ensureSaveInitialized()
    this.isTransitioning = false
    this.animTweens = []
    this.waterPhase = 0
    this.waterAccumMs = 0
    if (this.input) this.input.enabled = true
  }

  create(): void {
    SoundFX.unlock()

    this.events.once('shutdown', () => {
      if (this.onWaterUpdate) {
        this.events.off('update', this.onWaterUpdate)
        this.onWaterUpdate = undefined
      }
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
      this.clearAllTweens()
      this.isTransitioning = false
    })

    const width = this.cameras.main.width
    const height = this.cameras.main.height

    // 1. 宣纸底色 + 60fps GLSL 动态水墨云雾 + 真披麻皴法远山/苍松/飞檐孤亭/远舟
    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'title',
      seed: 2026,
      includeAccents: true
    })

    // 2. 宋画动态氛围（柔岚流云、活水微澜、归雁、远山轻烟、落英与宣纸收口暗晕）
    this.createScrollAtmosphere(width, height)
    this.createScrollVignette(width, height)

    // 3. 画心无框巨墨书法主标题（「三国」 + 「五行」朱砂白文竖印 + 「塔防」 + 典雅副题）
    this.createMasterTitle(width)

    // 4. 核心主令钮（朱砂鎏金虎符「出师征战」，动态读取实录进度）
    this.createHeroBattleButton(width)

    // 5. 四枢宣纸名刺（专属水墨矢量图标：聚贤武将 / 神兵灵石 / 天命锦囊 / 乾坤经纬）
    this.createFeatureCards(width)

    // 6. 底部极简水墨落款与右上角静雅音效开关
    this.createFooterInscription(width, height)
    this.createAudioToggle(width)
  }

  private createAudioToggle(width: number): void {
    const btnW = 40
    const btnH = 36
    const btn = this.add.container(Math.round(width - 48), 38)
    btn.setDepth(12)

    const bgGfx = this.add.graphics()
    const iconGfx = this.add.graphics()
    const hitZone = this.add
      .zone(0, 0, btnW, btnH)
      .setInteractive({ useHandCursor: true })

    let isHovered = false
    let isPressedInside = false

    const redraw = () => {
      const muted = SoundFX.isMuted()
      const fill = muted
        ? isHovered
          ? 0xe3dac6
          : 0xeae3d3
        : isHovered
          ? InkColor.paperDeep
          : InkColor.paperPanel
      const borderCol = muted ? InkColor.cinnabar : InkColor.inkFaint
      const borderAlpha = muted ? 0.88 : isHovered ? 0.92 : 0.72

      bgGfx.clear()
      bgGfx.fillStyle(fill, 0.96)
      bgGfx.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 4)
      bgGfx.lineStyle(muted ? 1.3 : 1.2, borderCol, borderAlpha)
      bgGfx.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 4)
      drawCornerBrackets(
        bgGfx,
        -btnW / 2 + 3,
        -btnH / 2 + 3,
        btnW - 6,
        btnH - 6,
        4,
        borderCol,
        muted ? 0.42 : 0.34
      )

      iconGfx.clear()
      const col = muted ? InkColor.inkFaint : InkColor.inkStrong
      // 喇叭主体（矩形音腔 + 梯形扩音筒）
      iconGfx.fillStyle(col, 0.94)
      iconGfx.fillRoundedRect(-10, -3.5, 4.5, 7, 1)
      iconGfx.beginPath()
      iconGfx.moveTo(-6, -3.5)
      iconGfx.lineTo(1, -8.5)
      iconGfx.lineTo(1, 8.5)
      iconGfx.lineTo(-6, 3.5)
      iconGfx.closePath()
      iconGfx.fillPath()

      if (muted) {
        // 静音态：朱砂交叉叉号
        iconGfx.lineStyle(2, InkColor.cinnabar, 0.96)
        iconGfx.lineBetween(4, -3.8, 10.5, 3.8)
        iconGfx.lineBetween(10.5, -3.8, 4, 3.8)
      } else {
        // 开启态：双层水墨声波弧线
        iconGfx.lineStyle(1.6, col, 0.88)
        iconGfx.beginPath()
        iconGfx.arc(2.2, 0, 4.5, -Math.PI * 0.35, Math.PI * 0.35, false)
        iconGfx.strokePath()
        iconGfx.beginPath()
        iconGfx.arc(2.2, 0, 8, -Math.PI * 0.38, Math.PI * 0.38, false)
        iconGfx.strokePath()
      }
    }

    hitZone.on('pointerover', () => {
      isHovered = true
      redraw()
    })
    hitZone.on('pointerout', () => {
      isHovered = false
      isPressedInside = false
      btn.setScale(1)
      redraw()
    })
    hitZone.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      isPressedInside = true
      btn.setScale(0.95)
    })
    hitZone.on('pointerup', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, ev?: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.()
      const wasDown = isPressedInside
      isPressedInside = false
      btn.setScale(1)
      if (!wasDown) return
      const muted = SoundFX.toggleMuted()
      redraw()
      if (!muted) SoundFX.bowSnap(0.22)
      inkToast(this, muted ? '已静音' : '已开启音效', 648)
    })

    redraw()
    btn.add([bgGfx, iconGfx, hitZone])
  }

  // ==================== 1. 宋画动态山水氛围 ====================

  private createScrollAtmosphere(width: number, height: number): void {
    // A. 多层羽化淡墨流岚（柔和穿行于山腰，告别硬边大灰椭圆）
    this.createFeatheredMist(width, height)

    // B. 底部江面活水微澜（丝滑慢流动画）
    this.createLivingRiverRipples(width, height)

    // C. 远天三雁（柔美舒展弧翼，徐徐滑翔）
    this.createGracefulBirds(width * 0.78, 92, 1.0)
    this.createGracefulBirds(width * 0.835, 74, 0.78)
    this.createGracefulBirds(width * 0.885, 108, 0.62)

    // D. 远峰孤亭侧一缕淡烟（轻袅慢升）
    this.createDistantIncenseSmoke(Math.round(width * 0.83), height - 156)

    // E. 疏朗水墨/朱砂落英（克制 8 瓣，不抢画心文字）
    this.createFallingPetals(width, height)
  }

  private createFeatheredMist(width: number, height: number): void {
    const texKey = 'title_feathered_mist_v2'
    if (!this.textures.exists(texKey)) {
      const g = this.make.graphics({ x: 0, y: 0 })
      const layers = 7
      for (let i = 0; i < layers; i++) {
        const rx = 180 - i * 20
        const ry = 28 - i * 3
        g.fillStyle(InkColor.paper, 0.09 + i * 0.03)
        g.fillEllipse(180, 30, rx * 2, ry * 2)
      }
      g.generateTexture(texKey, 360, 60)
      g.destroy()
    }

    const specs = [
      { x: width * 0.24, y: height - 178, scaleX: 1.55, scaleY: 1.05, alpha: 0.55, dx: 56, dur: 19000 },
      { x: width * 0.72, y: height - 134, scaleX: 1.75, scaleY: 1.15, alpha: 0.48, dx: -64, dur: 23000 },
      { x: width * 0.48, y: height - 92, scaleX: 1.35, scaleY: 0.9, alpha: 0.42, dx: 44, dur: 17000 }
    ]

    for (const sp of specs) {
      const img = this.add.image(Math.round(sp.x), Math.round(sp.y), texKey)
      img.setDepth(2)
      img.setScale(sp.scaleX, sp.scaleY)
      img.setAlpha(sp.alpha)

      const tw = this.tweens.add({
        targets: img,
        x: Math.round(sp.x + sp.dx),
        alpha: { from: sp.alpha * 0.75, to: sp.alpha * 1.15 },
        duration: sp.dur,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1
      })
      this.animTweens.push(tw)
    }
  }

  private createLivingRiverRipples(width: number, height: number): void {
    this.waterRippleGfx = this.add.graphics()
    this.waterRippleGfx.setDepth(2)

    const bands = [
      { y: height - 46, x: 96, len: 165, phase: 0.0, alpha: 0.11 },
      { y: height - 36, x: 340, len: 210, phase: 1.4, alpha: 0.09 },
      { y: height - 26, x: 640, len: 185, phase: 2.7, alpha: 0.1 },
      { y: height - 40, x: width - 310, len: 175, phase: 3.9, alpha: 0.09 },
      { y: height - 18, x: width - 460, len: 145, phase: 5.1, alpha: 0.08 }
    ]

    const drawRipples = (phase: number): void => {
      const g = this.waterRippleGfx
      if (!g || !g.active) return
      g.clear()
      for (const b of bands) {
        const drift = Math.sin(phase + b.phase) * 18
        const a = b.alpha * (0.7 + 0.3 * Math.cos(phase * 0.8 + b.phase))
        g.lineStyle(1.1, InkColor.ink, a)
        g.beginPath()
        const sx = b.x + drift
        const segments = 6
        for (let s = 0; s <= segments; s++) {
          const t = s / segments
          const px = sx + b.len * t
          const py = b.y + Math.sin(t * Math.PI * 2 + phase + b.phase) * 1.5
          if (s === 0) g.moveTo(px, py)
          else g.lineTo(px, py)
        }
        g.strokePath()
      }
    }

    drawRipples(0)
    this.onWaterUpdate = (_time: number, delta: number) => {
      this.waterAccumMs += delta
      if (this.waterAccumMs < 55) return
      this.waterPhase += this.waterAccumMs * 0.0014
      this.waterAccumMs = 0
      drawRipples(this.waterPhase)
    }
    this.events.on('update', this.onWaterUpdate)
  }

  private createGracefulBirds(x: number, y: number, scale: number): void {
    const bird = this.add.graphics({ x: Math.round(x), y: Math.round(y) })
    bird.setDepth(3)
    bird.lineStyle(1.5 * scale, InkColor.ink, 0.34)
    bird.beginPath()
    bird.moveTo(-10 * scale, 2 * scale)
    bird.lineTo(-4.5 * scale, -3.2 * scale)
    bird.lineTo(0, 0.5 * scale)
    bird.lineTo(4.5 * scale, -3.2 * scale)
    bird.lineTo(10 * scale, 2 * scale)
    bird.strokePath()

    const tw = this.tweens.add({
      targets: bird,
      x: Math.round(x - 18 * scale),
      y: Math.round(y - 7 * scale),
      duration: 4200 + Math.round(scale * 1100),
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1
    })
    this.animTweens.push(tw)
  }

  private createDistantIncenseSmoke(x: number, y: number): void {
    const smoke = this.add.graphics({ x, y })
    smoke.setDepth(2)
    smoke.lineStyle(1.2, InkColor.ink, 0.11)
    smoke.beginPath()
    smoke.moveTo(0, 0)
    smoke.lineTo(4, -18)
    smoke.lineTo(-3, -38)
    smoke.lineTo(6, -58)
    smoke.strokePath()

    const tw = this.tweens.add({
      targets: smoke,
      alpha: { from: 0.45, to: 1.0 },
      x: x + 4,
      duration: 3800,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1
    })
    this.animTweens.push(tw)
  }

  private createFallingPetals(width: number, height: number): void {
    const count = 8
    for (let i = 0; i < count; i++) {
      const petal = this.add.graphics()
      petal.setDepth(4)
      const isCinnabar = i % 3 === 0
      const color = isCinnabar ? InkColor.cinnabar : InkColor.ink
      const baseAlpha = isCinnabar ? 0.32 : 0.22

      petal.fillStyle(color, baseAlpha)
      petal.fillEllipse(0, 0, 5.2, 2.3)

      const startX = Math.round(((i + 0.5) / count) * width * 0.9)
      const startY = Math.round(((i * 97) % Math.floor(height * 0.55)))
      petal.setPosition(startX, startY)
      petal.setRotation((i * 0.9) % Math.PI)

      const tw = this.tweens.add({
        targets: petal,
        x: startX + 160 + (i % 4) * 35,
        y: startY + 150 + (i % 3) * 45,
        rotation: petal.rotation + Math.PI * 1.4,
        alpha: { from: baseAlpha, to: 0.04 },
        duration: 10500 + (i % 4) * 2200,
        ease: 'Linear',
        repeat: -1,
        delay: i * 650,
        onRepeat: () => {
          petal.setPosition(
            Math.round(Math.random() * width * 0.8),
            Math.round(-8 + Math.random() * height * 0.35)
          )
          petal.setAlpha(baseAlpha)
        }
      })
      this.animTweens.push(tw)
    }
  }

  private createScrollVignette(width: number, height: number): void {
    const vg = this.add.graphics()
    vg.setDepth(5)
    const layers = [
      { thick: 38, alpha: 0.028 },
      { thick: 18, alpha: 0.042 },
      { thick: 7, alpha: 0.058 }
    ]
    for (const l of layers) {
      vg.fillStyle(0x2a231c, l.alpha)
      vg.fillRect(0, 0, width, l.thick)
      vg.fillRect(0, height - l.thick, width, l.thick)
      vg.fillRect(0, l.thick, l.thick, height - l.thick * 2)
      vg.fillRect(width - l.thick, l.thick, l.thick, height - l.thick * 2)
    }
  }

  // ==================== 2. 画心无框巨墨书法主标题 ====================

  private createMasterTitle(width: number): void {
    const centerX = Math.round(width / 2)
    const titleY = 176

    const titleGroup = this.add.container(centerX, titleY)
    titleGroup.setDepth(10)

    // 极淡无边宣纸透气晕（零矩形边框，让巨墨书法在云岚天际中自然浮显）
    const glowG = this.add.graphics()
    glowG.fillStyle(InkColor.paper, 0.34)
    glowG.fillEllipse(0, 4, 560, 172)
    glowG.fillStyle(InkColor.paper, 0.24)
    glowG.fillEllipse(0, 4, 420, 126)
    titleGroup.add(glowG)

    // 左侧大墨书法「三国」（全量经由 inkText 享高分屏超采样）
    const leftX = -124
    const wordY = -10
    const leftShadow = inkText(this, leftX + 2, wordY + 2, '三国', {
      size: 72,
      color: '#5a5347',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    leftShadow.setAlpha(0.24)
    const leftMain = inkText(this, leftX, wordY, '三国', {
      size: 72,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    // 中轴古典朱砂白文竖印「五行」（可点击落印清响）
    const wuxingSeal = this.createClassicalSeal(0, -10, '五', '行')

    // 右侧大墨书法「塔防」（彻底取代旧版英文 TD 拼接怪塔）
    const rightX = 124
    const rightShadow = inkText(this, rightX + 2, wordY + 2, '塔防', {
      size: 72,
      color: '#5a5347',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    rightShadow.setAlpha(0.24)
    const rightMain = inkText(this, rightX, wordY, '塔防', {
      size: 72,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    titleGroup.add([leftShadow, leftMain, wuxingSeal, rightShadow, rightMain])

    // 书法下方中锋淡墨眉线与雅致题句（按实测字宽对称延展，杜绝跨平台字体触碰）
    const mottoY = 52
    const motto = inkText(this, 0, mottoY, '乾坤五行 · 阵破千军 · 奇策定鼎', {
      size: 14,
      color: InkText.wash,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const halfMotto = Math.round(motto.width / 2)
    const ruleG = this.add.graphics()
    ruleG.lineStyle(1, InkColor.ink, 0.24)
    ruleG.lineBetween(-(halfMotto + 74), mottoY, -(halfMotto + 18), mottoY)
    ruleG.lineBetween(halfMotto + 18, mottoY, halfMotto + 74, mottoY)
    ruleG.fillStyle(InkColor.cinnabar, 0.82)
    ruleG.fillCircle(-(halfMotto + 12), mottoY, 2.2)
    ruleG.fillCircle(halfMotto + 12, mottoY, 2.2)
    titleGroup.add([ruleG, motto])

    // 静雅入场（落墨即定，不做持续晃动）
    titleGroup.setAlpha(0)
    titleGroup.setY(titleY + 10)
    this.tweens.add({
      targets: titleGroup,
      alpha: 1,
      y: titleY,
      duration: 420,
      ease: 'Cubic.easeOut'
    })
  }

  /**
   * 古典朱砂白文竖印（篆刻崩角质感 + 悬停微浮 + 点击落印声）
   */
  private createClassicalSeal(
    x: number,
    y: number,
    charTop: string,
    charBottom: string
  ): Phaser.GameObjects.Container {
    const seal = this.add.container(Math.round(x), Math.round(y))
    const w = 38
    const h = 62

    const sg = this.add.graphics()
    // 印泥吃纸微晕
    sg.fillStyle(InkColor.cinnabar, 0.16)
    sg.fillRoundedRect(-w / 2 + 2, -h / 2 + 2, w, h, 4)

    // 朱砂印面
    sg.fillStyle(InkColor.cinnabar, 0.94)
    sg.fillRoundedRect(-w / 2, -h / 2, w, h, 3)

    // 外实内细双线框
    sg.lineStyle(1.3, 0x6e1d18, 0.9)
    sg.strokeRoundedRect(-w / 2, -h / 2, w, h, 3)
    sg.lineStyle(0.95, 0xf6f0e4, 0.68)
    sg.strokeRect(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7)

    // 金石残角刻痕
    sg.lineStyle(1.4, InkColor.paper, 0.88)
    sg.lineBetween(-w / 2 + 1, -h / 2 + 8, -w / 2 + 4, -h / 2 + 8)
    sg.lineBetween(w / 2 - 4, h / 2 - 6, w / 2 - 1, h / 2 - 6)
    seal.add(sg)

    const textTop = inkText(this, 0, -14, charTop, {
      size: 19,
      color: '#faf6ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const textBottom = inkText(this, 0, 14, charBottom, {
      size: 19,
      color: '#faf6ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    seal.add([textTop, textBottom])

    seal.setAngle(-3.5)
    seal.setSize(w, h)
    seal.setInteractive({ useHandCursor: true })
    seal.on('pointerover', () => {
      this.tweens.add({
        targets: seal,
        scaleX: 1.07,
        scaleY: 1.07,
        angle: -1.5,
        duration: 160,
        ease: 'Sine.easeOut'
      })
    })
    seal.on('pointerout', () => {
      this.tweens.add({
        targets: seal,
        scaleX: 1,
        scaleY: 1,
        angle: -3.5,
        duration: 180,
        ease: 'Sine.easeOut'
      })
    })
    seal.on('pointerdown', () => {
      SoundFX.stamp(0.45)
    })

    return seal
  }

  // ==================== 3. 主作战指令（虎符朱砂令） ====================

  private createHeroBattleButton(width: number): void {
    const btnX = Math.round(width / 2)
    const btnY = 336
    const btnW = 316
    const btnH = 60

    const container = this.add.container(btnX, btnY)
    container.setDepth(10)

    const bg = this.add.graphics()
    const drawBtnBg = (hover: boolean) => {
      bg.clear()
      const fillCol = hover ? 0xb53931 : InkColor.cinnabar
      const goldCol = hover ? 0xe5bd57 : 0xc89b3c

      // 柔和贴地投影
      bg.fillStyle(0x1c1410, hover ? 0.28 : 0.2)
      bg.fillRoundedRect(-btnW / 2 + 2, -btnH / 2 + 4, btnW, btnH, 6)

      // 朱砂漆底
      bg.fillStyle(fillCol, 0.98)
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 6)

      // 鎏金外框 + 宣白内丝框
      bg.lineStyle(1.8, goldCol, 0.98)
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 6)
      bg.lineStyle(0.95, 0xf6ebd4, hover ? 0.72 : 0.44)
      bg.strokeRoundedRect(-btnW / 2 + 4, -btnH / 2 + 4, btnW - 8, btnH - 8, 4)

      // 左右鎏金菱形虎符钉
      bg.fillStyle(goldCol, 0.94)
      for (const sx of [-btnW / 2 + 18, btnW / 2 - 18]) {
        bg.beginPath()
        bg.moveTo(sx, -3.5)
        bg.lineTo(sx + 3.5, 0)
        bg.lineTo(sx, 3.5)
        bg.lineTo(sx - 3.5, 0)
        bg.closePath()
        bg.fillPath()
      }
    }

    drawBtnBg(false)
    container.add(bg)

    // 动态读取当前玩家战绩，让主按钮自带归属感
    const saveMgr = SaveManager.getInstance()
    const saveData = saveMgr.ensureSaveInitialized()
    const endlessRec = saveMgr.getEndlessRecord()
    const clearedCount = Array.isArray(saveData.levelProgress)
      ? saveData.levelProgress.filter(l => l && l.isCompleted).length
      : 0

    let subCaption = '十五波破关 · 百战无尽北伐'
    if (endlessRec.highestWave >= 16) {
      subCaption = `续写北伐 · 无尽最高第 ${endlessRec.highestWave} 波`
    } else if (clearedCount > 0) {
      subCaption = `已破 ${clearedCount} 卷 · 十五波破关与无尽北伐`
    }

    const mainTitle = inkText(this, 0, -9, '出 师 征 战', {
      size: 22,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const subTitle = inkText(this, 0, 14, subCaption, {
      size: 12,
      color: '#f8ecd4',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add([mainTitle, subTitle])

    // 淡金外圈极轻呼吸感
    const pulseG = this.add.graphics()
    pulseG.lineStyle(1.3, 0xc89b3c, 0.34)
    pulseG.strokeRoundedRect(-btnW / 2 - 3, -btnH / 2 - 3, btnW + 6, btnH + 6, 8)
    container.add(pulseG)
    container.sendToBack(pulseG)

    const pulseTw = this.tweens.add({
      targets: pulseG,
      alpha: { from: 0.18, to: 0.58 },
      scaleX: 1.015,
      scaleY: 1.03,
      duration: 2100,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1
    })
    this.animTweens.push(pulseTw)

    container.setSize(btnW, btnH)
    container.setInteractive({ useHandCursor: true })
    container.on('pointerover', () => {
      drawBtnBg(true)
      this.tweens.add({
        targets: container,
        y: btnY - 2,
        scaleX: 1.025,
        scaleY: 1.025,
        duration: 140,
        ease: 'Sine.easeOut'
      })
      SoundFX.whoosh(0.16)
    })
    container.on('pointerout', () => {
      drawBtnBg(false)
      this.tweens.add({
        targets: container,
        y: btnY,
        scaleX: 1,
        scaleY: 1,
        duration: 160,
        ease: 'Sine.easeOut'
      })
    })
    container.on('pointerdown', () => {
      SoundFX.gong(0.38)
      SoundFX.stamp(0.55)
      this.onStartGame()
    })
  }

  // ==================== 4. 四枢极简宣纸名刺 ====================

  private createFeatureCards(width: number): void {
    const centerX = Math.round(width / 2)
    const cardW = 172
    const gap = 16
    const totalW = cardW * 4 + gap * 3 // 736px
    const startX = Math.round(centerX - totalW / 2 + cardW / 2)
    const rowY = 462

    const specs: Array<{
      icon: FeatureIconKind
      title: string
      desc: string
      tintFill: number
      accentHex: number
      sceneKey: string
    }> = [
      {
        icon: 'heroes',
        title: '聚贤武将',
        desc: '将星命盘 · 演武',
        tintFill: 0xf4e8e4,
        accentHex: InkColor.cinnabar,
        sceneKey: 'HeroListScene'
      },
      {
        icon: 'equipment',
        title: '神兵灵石',
        desc: '三才共鸣 · 淬炼',
        tintFill: 0xf2eadb,
        accentHex: 0x9c6b2f,
        sceneKey: 'EquipmentScene'
      },
      {
        icon: 'augments',
        title: '天命锦囊',
        desc: '三十典故 · 奇谋',
        tintFill: 0xe9efe6,
        accentHex: 0x4b6e3f,
        sceneKey: 'AugmentCompendiumScene'
      },
      {
        icon: 'mechanics',
        title: '乾坤经纬',
        desc: '五行相生 · 算理',
        tintFill: 0xe6edf2,
        accentHex: 0x2f5a7a,
        sceneKey: 'MechanicsScene'
      }
    ]

    specs.forEach((spec, idx) => {
      const cx = startX + idx * (cardW + gap)
      const card = this.createFeatureCard(
        cx,
        rowY,
        cardW,
        spec.icon,
        spec.title,
        spec.desc,
        spec.tintFill,
        spec.accentHex,
        () => this.transitionTo(spec.sceneKey)
      )

      // 轻盈阶梯入场
      card.setAlpha(0)
      card.setY(rowY + 12)
      this.tweens.add({
        targets: card,
        alpha: 1,
        y: rowY,
        duration: 320,
        delay: 120 + idx * 55,
        ease: 'Cubic.easeOut'
      })
    })
  }

  private createFeatureCard(
    x: number,
    y: number,
    cardW: number,
    iconKind: FeatureIconKind,
    title: string,
    desc: string,
    tintFill: number,
    accentHex: number,
    onClick: () => void
  ): Phaser.GameObjects.Container {
    const cardH = 68
    const container = this.add.container(Math.round(x), Math.round(y))
    container.setDepth(10)

    const bg = this.add.graphics()
    const iconCx = -cardW / 2 + 27

    const renderCard = (hover: boolean): void => {
      bg.clear()

      // 柔和贴底微影
      bg.fillStyle(0x1a1510, hover ? 0.16 : 0.09)
      bg.fillRoundedRect(-cardW / 2 + 1.5, -cardH / 2 + 2.5, cardW, cardH, 6)

      // 宣纸名刺主底（单线简洁墨框，告别厚重双线回纹盒子）
      bg.fillStyle(hover ? 0xfdfbf7 : InkColor.paperPanel, hover ? 0.98 : 0.91)
      bg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 6)

      // 左侧 2.5px 矿彩侧眉
      bg.fillStyle(accentHex, hover ? 0.95 : 0.72)
      bg.fillRoundedRect(-cardW / 2, -cardH / 2, 2.8, cardH, { tl: 6, tr: 0, bl: 6, br: 0 })

      bg.lineStyle(hover ? 1.4 : 1.0, hover ? accentHex : InkColor.ink, hover ? 0.88 : 0.42)
      bg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 6)

      // 左侧 34×34 素雅圆徽底
      bg.fillStyle(tintFill, hover ? 1 : 0.92)
      bg.fillCircle(iconCx, 0, 16)
      bg.lineStyle(1, accentHex, hover ? 0.75 : 0.42)
      bg.strokeCircle(iconCx, 0, 16)

      // 专属程序化水墨矢量图标
      this.drawFeatureIcon(bg, iconKind, iconCx, 0, accentHex)
    }

    renderCard(false)
    container.add(bg)

    const textLeft = -cardW / 2 + 52
    const titleText = inkText(this, textLeft, -10, title, {
      size: 15,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const descText = inkText(this, textLeft, 12, desc, {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    container.add([titleText, descText])

    container.setSize(cardW, cardH)
    container.setInteractive({ useHandCursor: true })
    container.on('pointerover', () => {
      renderCard(true)
      titleText.setColor(InkText.cinnabar)
      this.tweens.add({
        targets: container,
        y: y - 3,
        duration: 140,
        ease: 'Sine.easeOut'
      })
      SoundFX.bowSnap(0.16)
    })
    container.on('pointerout', () => {
      renderCard(false)
      titleText.setColor(InkText.strong)
      this.tweens.add({
        targets: container,
        y,
        duration: 160,
        ease: 'Sine.easeOut'
      })
    })
    container.on('pointerdown', () => {
      SoundFX.stamp(0.42)
      onClick()
    })

    return container
  }

  /**
   * 绘制四枢专属程序化水墨矢量图标（武将战盔 / 神兵剑石 / 天命锦囊 / 五行八卦环）
   */
  private drawFeatureIcon(
    g: Phaser.GameObjects.Graphics,
    kind: FeatureIconKind,
    cx: number,
    cy: number,
    accent: number
  ): void {
    const ink = InkColor.inkStrong

    if (kind === 'heroes') {
      // 聚贤武将：古风战盔 + 顶缨
      g.fillStyle(accent, 0.92)
      g.beginPath()
      g.moveTo(cx, cy - 10)
      g.lineTo(cx + 3.5, cy - 5.5)
      g.lineTo(cx - 3.5, cy - 5.5)
      g.closePath()
      g.fillPath()

      g.fillStyle(ink, 0.86)
      g.beginPath()
      g.moveTo(cx - 7.5, cy + 4)
      g.lineTo(cx - 6.5, cy - 2.5)
      g.lineTo(cx, cy - 6)
      g.lineTo(cx + 6.5, cy - 2.5)
      g.lineTo(cx + 7.5, cy + 4)
      g.lineTo(cx + 3, cy + 7.5)
      g.lineTo(cx - 3, cy + 7.5)
      g.closePath()
      g.fillPath()

      // 护额金眉与面甲留白
      g.lineStyle(1.2, 0xf6ecd4, 0.92)
      g.lineBetween(cx - 5, cy + 0.5, cx + 5, cy + 0.5)
      g.lineBetween(cx, cy + 0.5, cx, cy + 6)
    } else if (kind === 'equipment') {
      // 神兵灵石：斜锋长剑 + 菱形灵石
      g.lineStyle(2.0, ink, 0.9)
      g.lineBetween(cx - 7, cy + 7, cx + 7, cy - 7)
      g.lineStyle(1.4, accent, 0.95)
      g.lineBetween(cx - 5.5, cy + 1.5, cx - 1.5, cy + 5.5)
      g.fillStyle(accent, 0.95)
      g.beginPath()
      g.moveTo(cx + 5.5, cy + 1)
      g.lineTo(cx + 9.2, cy + 4.8)
      g.lineTo(cx + 5.5, cy + 8.6)
      g.lineTo(cx + 1.8, cy + 4.8)
      g.closePath()
      g.fillPath()
      g.fillStyle(0xfdfbf7, 0.9)
      g.fillCircle(cx + 5.5, cy + 4.8, 1.3)
    } else if (kind === 'augments') {
      // 天命锦囊：束口古风锦囊袋 + 朱红结
      g.fillStyle(accent, 0.9)
      g.beginPath()
      g.moveTo(cx - 3.2, cy - 4)
      g.lineTo(cx - 5, cy - 8.2)
      g.lineTo(cx, cy - 6.8)
      g.lineTo(cx + 5, cy - 8.2)
      g.lineTo(cx + 3.2, cy - 4)
      g.closePath()
      g.fillPath()

      g.fillStyle(accent, 0.85)
      g.fillEllipse(cx, cy + 2.5, 13.5, 11.5)
      g.lineStyle(1.2, ink, 0.85)
      g.strokeEllipse(cx, cy + 2.5, 13.5, 11.5)

      // 束口金绳
      g.lineStyle(1.6, 0xe3b84c, 0.96)
      g.lineBetween(cx - 4.2, cy - 3.5, cx + 4.2, cy - 3.5)
      // 囊心淡金回纹点
      g.fillStyle(0xfdfbf7, 0.9)
      g.fillCircle(cx, cy + 2.5, 1.8)
    } else {
      // 乾坤经纬：五行相生环与五节点
      g.lineStyle(1.3, accent, 0.88)
      g.strokeCircle(cx, cy, 7.6)
      const dotCols = [0x8b9298, 0x5f7a4a, 0x3f5f7a, 0xb85242, 0xb08a52]
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5
        g.fillStyle(dotCols[i], 0.96)
        g.fillCircle(cx + Math.cos(a) * 7.6, cy + Math.sin(a) * 7.6, 2.0)
      }
      g.fillStyle(ink, 0.78)
      g.fillCircle(cx, cy, 2.0)
    }
  }

  // ==================== 5. 底部极简水墨落款 ====================

  private createFooterInscription(width: number, height: number): void {
    const centerX = Math.round(width / 2)
    const y = height - 34

    const txt = inkText(this, centerX, y, '水墨宣纸 · 五行相生 · 肉鸽策略塔防', {
      size: 12,
      color: InkText.faint,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    txt.setDepth(10)

    const halfW = Math.round(txt.width / 2)
    const g = this.add.graphics()
    g.setDepth(10)
    g.lineStyle(1, InkColor.ink, 0.18)
    g.lineBetween(centerX - halfW - 34, y, centerX - halfW - 10, y)
    g.lineBetween(centerX + halfW + 10, y, centerX + halfW + 34, y)
  }

  // ==================== 6. 场景调度与清理 ====================

  private clearAllTweens(): void {
    for (const tw of this.animTweens) {
      if (tw && tw.isPlaying()) {
        tw.stop()
      }
    }
    this.animTweens = []
    this.tweens.killAll()
  }

  private transitionTo(sceneKey: string, data?: Record<string, any>): void {
    if (this.isTransitioning) return
    this.isTransitioning = true

    this.time.delayedCall(600, () => {
      if (this.scene.isActive()) {
        this.isTransitioning = false
        if (this.input) this.input.enabled = true
      }
    })

    this.clearAllTweens()
    try {
      this.scene.start(sceneKey, data)
    } catch (err) {
      console.error(`[TitleScene] 跳转场景 ${sceneKey} 发生异常:`, err)
      this.isTransitioning = false
      if (this.input) this.input.enabled = true
    }
  }

  private onStartGame(): void {
    this.transitionTo('LevelSelectScene')
  }
}
