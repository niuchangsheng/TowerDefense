import Phaser from 'phaser'
import { SaveManager } from '@/core/save/SaveManager'
import { ProgressionManager } from '@/core/progression/ProgressionManager'
import { getHeroConfig } from '@/data/heroes'
import {
  getAllChapters,
  getChapterLevels,
  getBattlefieldMapMeta
} from '@/data/levels'
import { LevelConfig, WuXing } from '@/types'
import {
  InkColor,
  InkText,
  INK_FONT,
  INK_WUXING,
  drawPaperBackground,
  inkText,
  createPageBackButton,
  hasActiveInkModal
} from '@/ui/InkTheme'
import { drawCunfaMountains, drawInkPineTree, drawInkPavilion, drawInkBoat } from '@/render/background/ProceduralCunfaPainter'
import { SoundFX } from '@/effects/SoundFX'

/**
 * 出师征战 · 水墨丹青五轴画屏场景
 *
 * 水墨美学要点：
 * 1. 全幅山水烟岚背景：远山泼墨重峦、山巅古烽燧与狼烟、左上苍松斜枝、远天归雁、流岚云气与水墨飞白微粒；
 * 2. 宋明立轴装裱形制：天杆挂绳、绫锦天头地脚、紫檀轴杆、鎏金玉轴头与朱红垂穗；
 * 3. 画心写意古战场意境：每卷独属五行山水剪影（巨鹿苍林/樊城怒涛/合淝赤焰/郿坞崇垒/虎牢双峰）与浓淡墨晕；
 * 4. 金石篆刻印章与书法题跋：去除现代 Emoji 与胶囊框，改用手钤金石方印、朱文批注与唯一地脚破关印记；
 * 5. 虎符朱印帅令台：底部居中双线金框虎符大印按钮，已破关接续上次折戟波次，未破关自首波起征。
 */
export default class LevelSelectScene extends Phaser.Scene {
  private saveManager: SaveManager
  private completedLevels: string[] = []
  private selectedLevelId: string = ''
  private isTransitioning: boolean = false
  private animTweens: Phaser.Tweens.Tween[] = []

  private scrollsContainer!: Phaser.GameObjects.Container
  private bottomBarContainer!: Phaser.GameObjects.Container

  constructor() {
    super({ key: 'LevelSelectScene' })
    this.saveManager = SaveManager.getInstance()
  }

  init(): void {
    this.isTransitioning = false
    this.animTweens = []
    if (this.input) this.input.enabled = true
  }

  create(): void {
    this.isTransitioning = false
    if (this.input) this.input.enabled = true

    const returnToTitle = () => {
      if (this.isTransitioning) return
      this.isTransitioning = true
      SoundFX.stamp(0.4)
      this.time.delayedCall(600, () => {
        if (this.scene.isActive()) {
          this.isTransitioning = false
          if (this.input) this.input.enabled = true
        }
      })
      try {
        this.scene.start('TitleScene')
      } catch (err) {
        console.error('[LevelSelectScene] 返回主页异常:', err)
        this.isTransitioning = false
        if (this.input) this.input.enabled = true
      }
    }

    const onEscBack = () => {
      if (!hasActiveInkModal()) {
        returnToTitle()
      }
    }
    this.input?.keyboard?.on('keydown-ESC', onEscBack)

    this.events.once('shutdown', () => {
      this.input?.keyboard?.off('keydown-ESC', onEscBack)
      this.clearAllTweens()
      this.isTransitioning = false
    })

    SoundFX.unlock()
    this.loadProgress()

    const width = this.cameras.main.width
    const height = this.cameras.main.height

    // 1. 宣纸基底与宋明披麻皴法水墨山水远景（告别旧版生硬折线三角山与圆点松）
    drawPaperBackground(this, { preset: 'scroll', includeAccents: false })
    this.drawInkLandscapeBackdrop(width, height)
    this.createDriftingMist(width, height)
    this.createFloatingInkMotes(width, height)

    // 2. 古典匾额卷首顶栏与右上角返回按钮
    this.renderClassicalHeader(width)
    createPageBackButton(this, returnToTitle)

    this.scrollsContainer = this.add.container(0, 0)
    this.scrollsContainer.setDepth(10)
    this.bottomBarContainer = this.add.container(0, 0)
    this.bottomBarContainer.setDepth(12)

    this.initDefaultSelection()
    this.renderAll()
  }

  private clearAllTweens(): void {
    for (const tw of this.animTweens) {
      if (tw && tw.isPlaying()) tw.stop()
    }
    this.animTweens = []
  }

  // ==========================================
  // 1. 全幅水墨山水背景与古典匾额顶栏
  // ==========================================

  private drawInkLandscapeBackdrop(width: number, height: number): void {
    const g = this.add.graphics()
    g.setDepth(1)

    // 1. 三层程序化 FBM 披麻皴法重峦（远岫淡墨 → 中峰青灰 → 近岸浓墨）
    drawCunfaMountains(g, width, height, {
      seed: 3101,
      baseY: height - 210,
      amplitude: 112,
      frequency: 0.0028,
      fillAlpha: 0.042,
      strokeAlpha: 0.14,
      cunfaLength: 24
    })
    const midRidge = drawCunfaMountains(g, width, height, {
      seed: 4207,
      baseY: height - 132,
      amplitude: 84,
      frequency: 0.0036,
      fillAlpha: 0.072,
      strokeAlpha: 0.22,
      cunfaLength: 20
    })
    drawCunfaMountains(g, width, height, {
      seed: 5309,
      baseY: height - 54,
      amplitude: 46,
      frequency: 0.0044,
      fillAlpha: 0.105,
      strokeAlpha: 0.28,
      cunfaLength: 14
    })

    // 2. 右远山古烽燧与袅袅狼烟 + 左侧飞檐凉亭
    const beaconIdx = Math.min(midRidge.length - 4, Math.floor(midRidge.length * 0.86))
    const [bx, by] = midRidge[beaconIdx] ?? [width * 0.85, height - 175]
    g.fillStyle(InkColor.ink, 0.24)
    g.fillRect(bx - 7, by - 14, 14, 14)
    g.fillRect(bx - 7, by - 18, 3.5, 4)
    g.fillRect(bx - 1.5, by - 18, 3.5, 4)
    g.fillRect(bx + 3.5, by - 18, 3.5, 4)
    // 柔婉狼烟
    g.lineStyle(1.4, InkColor.ink, 0.12)
    g.beginPath()
    g.moveTo(bx, by - 18)
    g.lineTo(bx + 5, by - 36)
    g.lineTo(bx - 3, by - 56)
    g.lineTo(bx + 7, by - 78)
    g.strokePath()

    const pavIdx = Math.max(3, Math.floor(midRidge.length * 0.11))
    const [px, py] = midRidge[pavIdx] ?? [140, height - 165]
    drawInkPavilion(g, px, py + 2, 0.82, 0.24)

    // 3. 左右苍劲迎客古松 + 远江乌篷孤舟
    drawInkPineTree(g, 56, height - 48, 1.25, 701, 0.28)
    drawInkPineTree(g, 112, height - 38, 0.86, 709, 0.20)
    drawInkPineTree(g, width - 58, height - 44, 1.18, 811, 0.26)
    drawInkBoat(g, width * 0.82, height - 30, 0.24)

    // 4. 右上远天笔锋归雁
    const birds = [
      { x: width - 196, y: 58, s: 1.0 },
      { x: width - 160, y: 44, s: 0.82 },
      { x: width - 128, y: 66, s: 0.68 }
    ]
    for (const b of birds) {
      g.lineStyle(1.5, InkColor.ink, 0.26)
      g.beginPath()
      g.moveTo(b.x - 9 * b.s, b.y + 3 * b.s)
      g.lineTo(b.x - 2 * b.s, b.y - 2 * b.s)
      g.lineTo(b.x, b.y + 0.5 * b.s)
      g.lineTo(b.x + 2 * b.s, b.y - 2 * b.s)
      g.lineTo(b.x + 9 * b.s, b.y + 3 * b.s)
      g.strokePath()
    }
  }

  private createDriftingMist(width: number, height: number): void {
    const mistConfigs = [
      { x: width * 0.25, y: height - 125, w: 340, h: 24, alpha: 0.04, dur: 11000 },
      { x: width * 0.72, y: height - 170, w: 380, h: 28, alpha: 0.035, dur: 13500 }
    ]
    for (const cfg of mistConfigs) {
      const m = this.add.graphics()
      m.setDepth(2)
      m.fillStyle(InkColor.ink, cfg.alpha)
      m.fillEllipse(cfg.x, cfg.y, cfg.w, cfg.h)
      const tw = this.tweens.add({
        targets: m,
        x: { from: -28, to: 28 },
        alpha: { from: cfg.alpha * 0.7, to: cfg.alpha * 1.3 },
        duration: cfg.dur,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1
      })
      this.animTweens.push(tw)
    }
  }

  private createFloatingInkMotes(width: number, height: number): void {
    for (let i = 0; i < 10; i++) {
      const mote = this.add.graphics()
      mote.setDepth(2)
      const isRed = i % 4 === 0
      mote.fillStyle(isRed ? InkColor.cinnabar : InkColor.ink, isRed ? 0.18 : 0.12)
      mote.fillEllipse(0, 0, 5, 2.5)
      mote.setPosition(Phaser.Math.Between(80, width - 80), Phaser.Math.Between(60, height - 80))
      mote.setAngle(Phaser.Math.Between(-30, 30))

      const tw = this.tweens.add({
        targets: mote,
        x: mote.x + Phaser.Math.Between(35, 80),
        y: mote.y + Phaser.Math.Between(20, 50),
        alpha: { from: 0.15, to: 0.02 },
        duration: Phaser.Math.Between(5500, 9000),
        repeat: -1,
        yoyo: true,
        ease: 'Sine.easeInOut'
      })
      this.animTweens.push(tw)
    }
  }

  private renderClassicalHeader(width: number): void {
    const header = this.add.container(Math.round(width / 2), 40)
    header.setDepth(10)

    const titleTxt = inkText(this, 0, -4, '出 师 征 战', {
      size: 30,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const subTxt = inkText(this, 0, 22, '五 卷 古 战 场', {
      size: 12,
      color: InkText.wash,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    // 根据标题实测宽度动态摆放朱砂小闲章，杜绝压住「战」字
    const sealX = Math.round(titleTxt.width / 2 + 22)
    const sealY = -5
    const subHalfW = Math.round(subTxt.width / 2)
    const diamondX = Math.max(76, subHalfW + 18)

    const g = this.add.graphics()
    // 笔锋飞白双横线（底部细线置于副标之下，绝不横切文字）
    g.lineStyle(1.5, InkColor.ink, 0.35)
    g.lineBetween(-320, 22, -(diamondX + 14), 22)
    g.lineBetween(diamondX + 14, 22, 320, 22)
    g.lineStyle(1, InkColor.inkFaint, 0.2)
    g.lineBetween(-260, 32, 260, 32)

    // 中央菱形墨印点缀
    g.fillStyle(InkColor.cinnabar, 0.85)
    g.fillPoints(
      [
        new Phaser.Geom.Point(-diamondX - 5, 22),
        new Phaser.Geom.Point(-diamondX, 17),
        new Phaser.Geom.Point(-diamondX + 5, 22),
        new Phaser.Geom.Point(-diamondX, 27)
      ],
      true
    )
    g.fillPoints(
      [
        new Phaser.Geom.Point(diamondX - 5, 22),
        new Phaser.Geom.Point(diamondX, 17),
        new Phaser.Geom.Point(diamondX + 5, 22),
        new Phaser.Geom.Point(diamondX, 27)
      ],
      true
    )

    // 右侧朱砂小闲章「兵」
    g.fillStyle(InkColor.cinnabar, 0.92)
    g.fillRoundedRect(sealX - 11, sealY - 11, 22, 22, 2)
    g.lineStyle(1, 0xf6f0e4, 0.7)
    g.strokeRect(sealX - 9, sealY - 9, 18, 18)

    const sealTxt = inkText(this, sealX, sealY, '兵', {
      size: 12,
      variant: 'calligraphy',
      color: '#f8f4ea',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    header.add([g, titleTxt, sealTxt, subTxt])

    // 左上角：观星每日首胜双倍 + 无尽解锁态铭牌（与右上角 1200,38 返回钮左右对称，避开遮挡）
    const remFirstWin = this.saveManager.getDailyFirstWinRemaining()
    const endlessReady = this.saveManager.isEndlessUnlocked()
    const badgeW = 212
    const badgeH = 42
    const badgeX = 32
    const badgeY = 17
    const badgeContainer = this.add.container(badgeX, badgeY)
    badgeContainer.setDepth(12)

    const bG = this.add.graphics()
    bG.fillStyle(remFirstWin > 0 ? 0xf6ecd8 : 0xefe9db, 0.96)
    bG.fillRoundedRect(0, 0, badgeW, badgeH, 5)
    bG.lineStyle(1.3, remFirstWin > 0 ? 0xa0782f : InkColor.inkFaint, 0.82)
    bG.strokeRoundedRect(0, 0, badgeW, badgeH, 5)
    bG.lineStyle(0.9, remFirstWin > 0 ? 0xa0782f : InkColor.inkFaint, 0.28)
    bG.strokeRoundedRect(3, 3, badgeW - 6, badgeH - 6, 3)
    bG.fillStyle(remFirstWin > 0 ? 0xa0782f : InkColor.cinnabar, 0.82)
    bG.fillRect(7, 8, 3, badgeH - 16)

    const textCenterX = Math.round(badgeW / 2) + 3
    const firstWinTxt = inkText(this, textCenterX, 13, `观星首胜双倍 · 余 ${remFirstWin}/2 次`, {
      size: 12,
      color: remFirstWin > 0 ? '#78520e' : InkText.faint,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const endlessTxt = inkText(
      this,
      textCenterX,
      29,
      endlessReady ? '百战无尽 · 已解封' : '破关卷五解封 · 百战无尽',
      {
        size: 12,
        color: endlessReady ? InkText.cinnabar : InkText.faint,
        bold: true,
        originX: 0.5,
        originY: 0.5
      }
    )
    badgeContainer.add([bG, firstWinTxt, endlessTxt])
  }

  // ==========================================
  // 2. 存档进度读取与默认选卷
  // ==========================================

  private loadProgress(): void {
    const completedSet = new Set<string>()
    try {
      const save = this.saveManager.getCurrentSave()
      if (save && Array.isArray(save.levelProgress)) {
        for (const l of save.levelProgress) {
          if (l && (l.isCompleted || (l.highestWave && l.highestWave >= 15))) {
            completedSet.add(l.levelId)
          }
        }
      }
    } catch (err) {
      console.warn('[LevelSelectScene] 读取通关进度异常，使用空进度兜底:', err)
    }
    this.completedLevels = Array.from(completedSet)
  }

  private getAllScrollLevels(): LevelConfig[] {
    const chapters = getAllChapters()
    const firstChapter = chapters[0]
    if (!firstChapter) return []
    return getChapterLevels(firstChapter.id)
  }

  private initDefaultSelection(): void {
    const levels = this.getAllScrollLevels()
    if (levels.length === 0) return

    if (
      this.selectedLevelId &&
      levels.some(l => l.id === this.selectedLevelId) &&
      this.saveManager.isLevelUnlocked(this.selectedLevelId)
    ) {
      return
    }

    const firstPending = levels.find(
      l => this.saveManager.isLevelUnlocked(l.id) && !this.completedLevels.includes(l.id)
    )
    this.selectedLevelId = firstPending ? firstPending.id : levels[0].id
  }

  private renderAll(): void {
    const levels = this.getAllScrollLevels()
    this.renderFiveScrolls(levels)
    this.renderBottomCommandBar(levels)
  }

  // ==========================================
  // 3. 中央五轴宋明立轴画屏（五幅水墨丹青挂轴）
  // ==========================================

  private renderFiveScrolls(levels: LevelConfig[]): void {
    this.scrollsContainer.removeAll(true)
    if (levels.length === 0) return

    const canvasW = this.cameras.main.width
    const scrollW = 216
    const scrollH = 466
    const gap = 24
    const totalW = levels.length * scrollW + (levels.length - 1) * gap
    const startX = (canvasW - totalW) / 2 + scrollW / 2
    const baseCenterY = 334

    for (let i = 0; i < levels.length; i++) {
      const level = levels[i]
      const isSelected = level.id === this.selectedLevelId
      const savedWave = this.saveManager.getMapHighestWave(level.id)
      const isCompleted = this.completedLevels.includes(level.id) || savedWave >= 15
      const mapBestWave = Math.max(isCompleted ? 15 : 0, savedWave)
      const cx = startX + i * (scrollW + gap)
      const cy = isSelected ? baseCenterY - 10 : baseCenterY

      this.createHangingScrollCard(
        cx,
        cy,
        scrollW,
        scrollH,
        i,
        level,
        isSelected,
        isCompleted,
        mapBestWave,
        levels
      )
    }
  }

  private createHangingScrollCard(
    cx: number,
    cy: number,
    w: number,
    h: number,
    index: number,
    level: LevelConfig,
    isSelected: boolean,
    isCompleted: boolean,
    mapBestWave: number,
    allLevels: LevelConfig[]
  ): void {
    const meta = getBattlefieldMapMeta(level.id)
    const wx: WuXing = meta?.bossWuXing || 'wood'
    const wxStyle = INK_WUXING[wx]

    const container = this.add.container(cx, cy)
    this.scrollsContainer.add(container)

    const g = this.add.graphics()
    container.add(g)

    const drawScrollFrame = (hover: boolean) => {
      g.clear()

      // 1. 宣纸挂轴背面柔和墨影
      g.fillStyle(InkColor.inkStrong, isSelected ? 0.16 : 0.07)
      g.fillRoundedRect(-w / 2 + 5, -h / 2 + 8, w, h, 3)

      // 2. 顶部丝绦挂绳与铜钩（立轴悬挂感）
      const cordAlpha = isSelected ? 0.85 : 0.45
      g.lineStyle(1.5, isSelected ? InkColor.cinnabar : InkColor.inkWash, cordAlpha)
      g.beginPath()
      g.moveTo(-28, -h / 2 - 4)
      g.lineTo(0, -h / 2 - 18)
      g.lineTo(28, -h / 2 - 4)
      g.strokePath()
      g.fillStyle(isSelected ? 0xc59b27 : 0x8a734c, 0.95)
      g.fillCircle(0, -h / 2 - 18, 3)

      // 3. 天杆（上木杆）与地轴（下粗轴 + 鎏金玉轴头）
      const rodColor = isSelected ? 0x3b1e0e : 0x2f241f
      const jadeCapColor = isSelected ? 0xc59b27 : 0x8c734b
      // 天杆
      g.fillStyle(rodColor, 1)
      g.fillRoundedRect(-w / 2 - 7, -h / 2 - 4, w + 14, 8, 3)
      g.fillStyle(jadeCapColor, 1)
      g.fillRect(-w / 2 - 10, -h / 2 - 3, 4, 6)
      g.fillRect(w / 2 + 6, -h / 2 - 3, 4, 6)

      // 地轴（比天杆更厚重）
      g.fillStyle(rodColor, 1)
      g.fillRoundedRect(-w / 2 - 9, h / 2 - 6, w + 18, 12, 4)
      g.fillStyle(jadeCapColor, 1)
      g.fillRoundedRect(-w / 2 - 14, h / 2 - 5, 6, 10, 2)
      g.fillRoundedRect(w / 2 + 8, h / 2 - 5, 6, 10, 2)

      // 地轴中央垂挂朱砂丝穗
      g.lineStyle(1.8, InkColor.cinnabar, isSelected ? 0.9 : 0.55)
      g.lineBetween(0, h / 2 + 6, 0, h / 2 + 18)
      g.fillStyle(InkColor.cinnabar, isSelected ? 0.9 : 0.6)
      g.fillCircle(0, h / 2 + 12, 2.5)

      // 4. 绫锦裱边底色（天头与地脚深宣色，中间画心澄心堂宣纸色）
      const silkBorderFill = isSelected ? 0xe5dac3 : 0xd8ccb4
      g.fillStyle(silkBorderFill, 0.98)
      g.fillRect(-w / 2, -h / 2 + 4, w, h - 8)

      // 中央画心宣纸
      const heartTop = -h / 2 + 46
      const heartH = h - 100
      const heartFill = isSelected
        ? 0xf7f2e6
        : hover
        ? 0xeee5d3
        : 0xe9dfc9
      g.fillStyle(heartFill, 0.98)
      g.fillRect(-w / 2 + 8, heartTop, w - 16, heartH)

      // 天头双惊燕带（立轴传统垂带装饰）
      g.fillStyle(isSelected ? InkColor.cinnabar : InkColor.inkWash, isSelected ? 0.35 : 0.18)
      g.fillRect(-w / 2 + 34, -h / 2 + 4, 5, 36)
      g.fillRect(w / 2 - 39, -h / 2 + 4, 5, 36)

      // 5. 画心水墨写意古战场意象（五行主题山水笔触）
      this.drawScrollBattlefieldInkArt(g, w, h, wx, isSelected)

      // 6. 主帅背后的水墨晕染圆团（烘托书法大字）
      g.fillStyle(wxStyle.border, isSelected ? 0.10 : 0.05)
      g.fillCircle(0, -14, 44)
      g.fillStyle(InkColor.ink, isSelected ? 0.05 : 0.025)
      g.fillCircle(6, -10, 32)

      // 7. 挂轴外框、画心内框与古典四角回纹抱角
      const outerStroke = isSelected
        ? InkColor.cinnabar
        : hover
        ? wxStyle.border
        : InkColor.inkWash
      g.lineStyle(isSelected ? 2.2 : 1.2, outerStroke, isSelected ? 0.95 : 0.7)
      g.strokeRect(-w / 2, -h / 2 + 4, w, h - 8)

      const innerStroke = isSelected ? wxStyle.border : InkColor.inkFaint
      g.lineStyle(1, innerStroke, isSelected ? 0.65 : 0.4)
      g.strokeRect(-w / 2 + 8, heartTop, w - 16, heartH)

      this.drawClassicalCornerBrackets(
        g,
        -w / 2 + 11,
        heartTop + 3,
        w - 22,
        heartH - 6,
        8,
        isSelected ? InkColor.cinnabar : wxStyle.border,
        isSelected ? 0.85 : 0.45
      )

      // 8. 画心内部水墨飞白分隔线（两头渐细）
      this.drawBrushDivider(g, 0, -74, w - 44, isSelected ? 0.4 : 0.25)
      this.drawBrushDivider(g, 0, 62, w - 44, isSelected ? 0.4 : 0.25)
    }

    drawScrollFrame(false)

    // --- 锚点 1：天头竹简卷号 + 金石篆刻五行方印 + 书法战卷名 ---
    const scrollNumLabels = ['卷一', '卷二', '卷三', '卷四', '卷五']
    const scrollNum = scrollNumLabels[index] || `卷${index + 1}`

    // 左上角竖式小竹签卷号
    const volRibbon = this.add.graphics()
    volRibbon.fillStyle(isSelected ? InkColor.cinnabar : InkColor.inkWash, isSelected ? 0.92 : 0.75)
    volRibbon.fillRoundedRect(-w / 2 + 14, -h / 2 + 12, 22, 44, 2)
    volRibbon.lineStyle(1, 0xf6f0e4, 0.55)
    volRibbon.strokeRect(-w / 2 + 16, -h / 2 + 14, 18, 40)
    const volTxt = inkText(this, -w / 2 + 25, -h / 2 + 34, `${scrollNum[0]}\n${scrollNum[1]}`, {
      size: 13,
      variant: 'calligraphy',
      color: '#f8f4ea',
      bold: true,
      lineSpacing: 2,
      originX: 0.5,
      originY: 0.5
    })
    volTxt.setAlign('center')
    container.add([volRibbon, volTxt])

    // 五行金石篆刻印章（方中带圆刀痕印）
    const sealY = -164
    const sealG = this.add.graphics()
    // 印泥微晕
    sealG.fillStyle(wxStyle.border, 0.16)
    sealG.fillRoundedRect(-23, sealY - 23, 48, 48, 5)
    // 印底
    sealG.fillStyle(wxStyle.fill, 0.96)
    sealG.fillRoundedRect(-23, sealY - 23, 46, 46, 4)
    // 双线金石印边
    sealG.lineStyle(2, wxStyle.border, 0.95)
    sealG.strokeRoundedRect(-23, sealY - 23, 46, 46, 4)
    sealG.lineStyle(1, wxStyle.border, 0.45)
    sealG.strokeRect(-19, sealY - 19, 38, 38)
    // 篆刻残角刀痕
    sealG.lineStyle(1.5, InkColor.paperPanel, 0.85)
    sealG.lineBetween(-23, sealY - 14, -18, sealY - 14)
    sealG.lineBetween(18, sealY + 15, 23, sealY + 15)

    const sealChar = inkText(this, 0, sealY, wxStyle.label, {
      size: 24,
      color: wxStyle.text,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add([sealG, sealChar])

    // 战场大名与副题
    const cityTitle = meta ? meta.shortLabel : level.name
    const subTitle = meta ? meta.scrollTitle.replace(/^卷[一二三四五]·?/, '') : ''

    const cityTxt = inkText(this, 0, -114, cityTitle, {
      size: 24,
      color: isSelected ? InkText.strong : InkText.ink,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const subTxt = inkText(this, 0, -90, `· ${subTitle} ·`, {
      size: 13,
      color: InkText.wash,
      originX: 0.5,
      originY: 0.5
    })
    container.add([cityTxt, subTxt])

    // --- 锚点 2：镇守主帅（浓墨书法） & 古籍朱批破盾弱点 ---
    const bossTitleStr = meta ? `镇守 · ${meta.bossTitle}` : '守关主帅'
    const bossNameStr = meta ? meta.bossName : '统帅'
    const weakClean = meta ? meta.weaknessReactionName.replace(/[【】]/g, '') : '五行相生'

    const bossRoleTxt = inkText(this, 0, -50, bossTitleStr, {
      size: 13,
      color: InkText.wash,
      originX: 0.5,
      originY: 0.5
    })
    const bossNameTxt = inkText(this, 0, -15, bossNameStr, {
      size: 30,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    // 古籍朱砂双竖线批注条（替代现代胶囊框）
    const weakG = this.add.graphics()
    const weakY = 34
    const weakW = w - 42
    weakG.fillStyle(InkColor.cinnabar, isSelected ? 0.11 : 0.07)
    weakG.fillRect(-weakW / 2, weakY - 13, weakW, 26)
    weakG.lineStyle(2, InkColor.cinnabar, 0.75)
    weakG.lineBetween(-weakW / 2, weakY - 13, -weakW / 2, weakY + 13)
    weakG.lineBetween(weakW / 2, weakY - 13, weakW / 2, weakY + 13)
    weakG.lineStyle(0.8, InkColor.cinnabar, 0.35)
    weakG.lineBetween(-weakW / 2, weakY - 13, weakW / 2, weakY - 13)
    weakG.lineBetween(-weakW / 2, weakY + 13, weakW / 2, weakY + 13)

    const weakTxt = inkText(this, 0, weakY, `破壁 · ${weakClean}`, {
      size: 13,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add([bossRoleTxt, bossNameTxt, weakG, weakTxt])

    // --- 锚点 3：宿命神兵 & 将魂题跋 ---
    const dropHeader = inkText(this, 0, 88, '─ 宿 命 神 兵 ─', {
      size: 12,
      color: InkText.wash,
      originX: 0.5,
      originY: 0.5
    })

    const heroWeaponStr = meta
      ? `${meta.targetHeroName} · ${meta.exclusiveWeaponName}`
      : '五虎专属神兵'
    const matSoulStr = meta
      ? `${meta.divineMaterialName} · ${meta.soulStoneName.replace(/[【】]/g, '')}`
      : '神兵主材 · 将魂'

    const heroWeaponTxt = inkText(this, 0, 118, heroWeaponStr, {
      size: 15,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const matSoulTxt = inkText(this, 0, 146, matSoulStr, {
      size: 13,
      color: InkText.wash,
      originX: 0.5,
      originY: 0.5
    })
    container.add([dropHeader, heroWeaponTxt, matSoulTxt])

    // --- 锚点 4：地脚唯一破关/解锁/无尽篆刻钤印（严格顺序解封 + 首通新将预告） ---
    const isUnlocked = this.saveManager.isLevelUnlocked(level.id)
    const endlessUnlocked = this.saveManager.isEndlessUnlocked()
    const heroUnlockInfo = ProgressionManager.getHeroUnlockedByLevel(level.id)
    const pendingHeroUnlock =
      heroUnlockInfo && !this.saveManager.isHeroUnlocked(heroUnlockInfo.heroId)
        ? getHeroConfig(heroUnlockInfo.heroId)
        : undefined

    if (!isUnlocked) {
      container.setAlpha(0.76)
      const lockSeal = this.add.graphics()
      lockSeal.fillStyle(0x3a352a, 0.94)
      lockSeal.fillRoundedRect(w / 2 - 38, -h / 2 + 12, 24, 24, 3)
      lockSeal.lineStyle(1, 0xf6f0e4, 0.7)
      lockSeal.strokeRect(w / 2 - 36, -h / 2 + 14, 20, 20)
      const lockChar = inkText(this, w / 2 - 26, -h / 2 + 24, '封', {
        size: 12,
        variant: 'calligraphy',
        color: '#f8f4ea',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      container.add([lockSeal, lockChar])
    }

    const resumeWave = Math.max(16, mapBestWave)
    const footerY = h / 2 - 26
    const footerW = w - 24
    const footerH = 28
    const footerG = this.add.graphics()

    if (!isUnlocked) {
      footerG.fillStyle(0xe5dfd0, 0.95)
      footerG.fillRoundedRect(-footerW / 2, footerY - footerH / 2, footerW, footerH, 2)
      footerG.lineStyle(1, InkColor.inkFaint, 0.7)
      footerG.strokeRect(-footerW / 2, footerY - footerH / 2, footerW, footerH)
    } else if (isCompleted) {
      // 已破关：朱砂横匾金石印章（阴刻白文）
      footerG.fillStyle(InkColor.cinnabar, isSelected ? 0.94 : 0.84)
      footerG.fillRoundedRect(-footerW / 2, footerY - footerH / 2, footerW, footerH, 2)
      footerG.lineStyle(1, 0xf6f0e4, 0.65)
      footerG.strokeRect(-footerW / 2 + 2.5, footerY - footerH / 2 + 2.5, footerW - 5, footerH - 5)
    } else if (pendingHeroUnlock) {
      footerG.fillStyle(0x78520e, isSelected ? 0.94 : 0.85)
      footerG.fillRoundedRect(-footerW / 2, footerY - footerH / 2, footerW, footerH, 2)
      footerG.lineStyle(1, 0xf5dfa2, 0.75)
      footerG.strokeRect(-footerW / 2 + 2, footerY - footerH / 2 + 2, footerW - 4, footerH - 4)
    } else {
      // 未破关：宣纸墨框题签
      footerG.fillStyle(InkColor.paperDeep, 0.9)
      footerG.fillRoundedRect(-footerW / 2, footerY - footerH / 2, footerW, footerH, 2)
      footerG.lineStyle(isSelected ? 1.4 : 1, isSelected ? InkColor.inkStrong : InkColor.inkFaint, 0.7)
      footerG.strokeRect(-footerW / 2, footerY - footerH / 2, footerW, footerH)
    }

    const statusStr = !isUnlocked
      ? '未解封 · 需先破前卷'
      : isCompleted
        ? endlessUnlocked
          ? `已破关 · 无尽第 ${resumeWave} 波`
          : '已破关 · 可复刷主材将魂'
        : pendingHeroUnlock
          ? `首通解锁 · 虎将${pendingHeroUnlock.name}`
          : level.id === 'chapter1_level5'
            ? '首通解封 · 百战无尽'
            : '未破关 · 自第 1 波起'

    const footerTxt = inkText(this, 0, footerY, statusStr, {
      size: 12,
      color: !isUnlocked ? InkText.faint : isCompleted || pendingHeroUnlock ? '#f8f4ea' : InkText.ink,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add([footerG, footerTxt])

    // 交互区域
    const hitArea = this.add.rectangle(0, 0, w, h, 0xffffff, 0.001)
    hitArea.setInteractive({ useHandCursor: true })
    container.add(hitArea)

    hitArea.on('pointerover', () => {
      if (!isSelected) {
        drawScrollFrame(true)
      }
    })
    hitArea.on('pointerout', () => {
      if (!isSelected) {
        drawScrollFrame(false)
      }
    })
    hitArea.on('pointerdown', () => {
      if (this.selectedLevelId !== level.id) {
        SoundFX.stamp(0.25)
        this.selectedLevelId = level.id
        this.renderFiveScrolls(allLevels)
        this.renderBottomCommandBar(allLevels)
      }
    })
  }

  /**
   * 在画心底部绘制每卷专属的五行古战场写意水墨剪影
   */
  private drawScrollBattlefieldInkArt(
    g: Phaser.GameObjects.Graphics,
    w: number,
    h: number,
    wx: WuXing,
    isSelected: boolean
  ): void {
    const baseAlpha = isSelected ? 0.11 : 0.06
    const inkColor = INK_WUXING[wx].border
    const bottomY = h / 2 - 48

    // 远山基底
    g.fillStyle(inkColor, baseAlpha)
    g.beginPath()
    g.moveTo(-w / 2 + 8, bottomY)
    g.lineTo(-w / 2 + 48, bottomY - 46)
    g.lineTo(-w / 2 + 102, bottomY - 22)
    g.lineTo(w / 2 - 46, bottomY - 58)
    g.lineTo(w / 2 - 8, bottomY - 24)
    g.lineTo(w / 2 - 8, bottomY)
    g.closePath()
    g.fillPath()

    // 按五行绘制意境剪影细部
    g.lineStyle(1.4, inkColor, baseAlpha * 1.6)
    if (wx === 'wood') {
      // 巨鹿：苍林古树与斜枝
      g.beginPath()
      g.moveTo(-w / 2 + 32, bottomY)
      g.lineTo(-w / 2 + 38, bottomY - 42)
      g.lineTo(-w / 2 + 56, bottomY - 56)
      g.strokePath()
    } else if (wx === 'water') {
      // 樊城：襄江叠浪水纹
      for (let i = 0; i < 3; i++) {
        const wy = bottomY - 10 - i * 8
        g.lineBetween(-w / 2 + 22 + i * 12, wy, w / 2 - 24 - i * 10, wy)
      }
    } else if (wx === 'fire') {
      // 合淝：断桥烽火升腾纹
      g.beginPath()
      g.moveTo(-20, bottomY)
      g.lineTo(-8, bottomY - 38)
      g.lineTo(6, bottomY - 18)
      g.lineTo(18, bottomY - 48)
      g.strokePath()
    } else if (wx === 'earth') {
      // 郿坞：崇垣城堞剪影
      g.fillStyle(inkColor, baseAlpha * 1.2)
      g.fillRect(w / 2 - 58, bottomY - 68, 28, 22)
      g.fillRect(w / 2 - 58, bottomY - 73, 6, 5)
      g.fillRect(w / 2 - 47, bottomY - 73, 6, 5)
      g.fillRect(w / 2 - 36, bottomY - 73, 6, 5)
    } else if (wx === 'metal') {
      // 虎牢：险关双峰与画戟寒芒
      g.beginPath()
      g.moveTo(w / 2 - 42, bottomY - 12)
      g.lineTo(w / 2 - 34, bottomY - 68)
      g.strokePath()
    }
  }

  /**
   * 绘制古典四角回纹抱角
   */
  private drawClassicalCornerBrackets(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    len: number,
    color: number,
    alpha: number
  ): void {
    g.lineStyle(1.4, color, alpha)
    // 左上
    g.beginPath()
    g.moveTo(x, y + len)
    g.lineTo(x, y)
    g.lineTo(x + len, y)
    g.strokePath()
    // 右上
    g.beginPath()
    g.moveTo(x + w - len, y)
    g.lineTo(x + w, y)
    g.lineTo(x + w, y + len)
    g.strokePath()
    // 左下
    g.beginPath()
    g.moveTo(x, y + h - len)
    g.lineTo(x, y + h)
    g.lineTo(x + len, y + h)
    g.strokePath()
    // 右下
    g.beginPath()
    g.moveTo(x + w - len, y + h)
    g.lineTo(x + w, y + h)
    g.lineTo(x + w, y + h - len)
    g.strokePath()
  }

  /**
   * 绘制毛笔中锋横线（中间实、两端微虚）
   */
  private drawBrushDivider(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    y: number,
    width: number,
    alpha: number
  ): void {
    g.lineStyle(1, InkColor.inkFaint, alpha * 0.5)
    g.lineBetween(cx - width / 2, y, cx + width / 2, y)
    g.lineStyle(1.5, InkColor.ink, alpha)
    g.lineBetween(cx - width * 0.3, y, cx + width * 0.3, y)
    g.fillStyle(InkColor.ink, alpha)
    g.fillCircle(cx, y, 1.8)
  }

  // ==========================================
  // 4. 底部居中「虎符朱印帅令台」出征令按钮
  // ==========================================

  private renderBottomCommandBar(levels: LevelConfig[]): void {
    this.bottomBarContainer.removeAll(true)

    const selectedLevel = levels.find(l => l.id === this.selectedLevelId) || levels[0]
    if (!selectedLevel) return

    const canvasW = this.cameras.main.width
    const centerX = canvasW / 2
    const btnY = 634
    const btnW = 380
    const btnH = 54

    const savedWave = this.saveManager.getMapHighestWave(selectedLevel.id)
    const isUnlocked = this.saveManager.isLevelUnlocked(selectedLevel.id)
    const isCompleted = this.completedLevels.includes(selectedLevel.id) || savedWave >= 15
    const endlessUnlocked = this.saveManager.isEndlessUnlocked()
    const canEnterEndless = isCompleted && endlessUnlocked
    const resumeWave = canEnterEndless ? Math.max(16, savedWave) : 1
    const meta = getBattlefieldMapMeta(selectedLevel.id)
    const shortName = meta ? meta.shortLabel : selectedLevel.name

    const btnContainer = this.add.container(
      canEnterEndless ? Math.round(centerX - 96) : Math.round(centerX),
      btnY
    )
    this.bottomBarContainer.add(btnContainer)

    const bg = this.add.graphics()
    const drawCommandSeal = (hover: boolean) => {
      bg.clear()
      const fillColor = !isUnlocked
        ? 0x5c5549
        : hover
          ? 0xb53a32
          : InkColor.cinnabar
      const goldColor = !isUnlocked ? 0x9c9281 : hover ? 0xd4af37 : 0xa0782f

      // 印泥微晕阴影
      bg.fillStyle(InkColor.inkStrong, 0.18)
      bg.fillRoundedRect(-btnW / 2 + 3, -btnH / 2 + 4, btnW, btnH, 5)

      // 朱砂帅令基底
      bg.fillStyle(fillColor, 1)
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)

      // 外层鎏金框
      bg.lineStyle(2, goldColor, 1)
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 5)

      // 内层宣纸金丝框
      bg.lineStyle(1, 0xdfd4bc, hover ? 0.75 : 0.45)
      bg.strokeRoundedRect(-btnW / 2 + 4, -btnH / 2 + 4, btnW - 8, btnH - 8, 3)

      // 四角祥云抱角
      this.drawClassicalCornerBrackets(
        bg,
        -btnW / 2 + 6,
        -btnH / 2 + 6,
        btnW - 12,
        btnH - 12,
        7,
        goldColor,
        0.95
      )

      // 左右虎符铜铆钉
      bg.fillStyle(goldColor, 0.95)
      bg.fillCircle(-btnW / 2 + 16, 0, 3)
      bg.fillCircle(btnW / 2 - 16, 0, 3)
    }

    drawCommandSeal(false)
    btnContainer.add(bg)

    const heroUnlockInfo = ProgressionManager.getHeroUnlockedByLevel(selectedLevel.id)
    const pendingHero =
      heroUnlockInfo && !this.saveManager.isHeroUnlocked(heroUnlockInfo.heroId)
        ? getHeroConfig(heroUnlockInfo.heroId)
        : undefined

    const mainLabel = !isUnlocked
      ? `◆  卷 轴 未 启 · ${shortName}  ◆`
      : canEnterEndless
        ? `◆  再 战 烽 火 · ${shortName}  ◆`
        : isCompleted
          ? `◆  重 征 复 刷 · ${shortName}  ◆`
          : `◆  点 将 出 征 · ${shortName}  ◆`

    const subLabel = !isUnlocked
      ? '· 请先破关前一卷古战场后解封此卷 ·'
      : canEnterEndless
        ? `· 百战无尽已解封 · 自第 ${resumeWave} 波起征高阶灵石 ·`
        : isCompleted
          ? '· 本卷已破关 · 复刷必掉宿命主材与将魂（破卷五开无尽） ·'
          : pendingHero
            ? `· 首通必掉双倍主材，并解锁五虎上将【${pendingHero.name}】 ·`
            : selectedLevel.id === 'chapter1_level5'
              ? '· 击败吕布破关卷五，正式解封【百战无尽 · 三重烽火】 ·'
              : '· 自第 1 波起征 · 破关 15 波迎战守关统帅 ·'

    const mainTxt = inkText(this, 0, -7, mainLabel, {
      size: 20,
      color: '#fdfbf7',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const subTxt = inkText(this, 0, 13, subLabel, {
      size: 13,
      color: '#fff8ea',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    btnContainer.add([mainTxt, subTxt])

    btnContainer.setSize(btnW, btnH)
    if (isUnlocked) {
      btnContainer.setInteractive({ useHandCursor: true })

      btnContainer.on('pointerover', () => {
        drawCommandSeal(true)
        this.tweens.add({
          targets: btnContainer,
          scaleX: 1.025,
          scaleY: 1.025,
          duration: 140,
          ease: 'Sine.easeOut'
        })
        SoundFX.whoosh(0.16)
      })

      btnContainer.on('pointerout', () => {
        drawCommandSeal(false)
        this.tweens.add({
          targets: btnContainer,
          scaleX: 1,
          scaleY: 1,
          duration: 160,
          ease: 'Sine.easeOut'
        })
      })

      btnContainer.on('pointerdown', () => {
        SoundFX.gong(0.35)
        SoundFX.stamp(0.5)
        this.startLevel(selectedLevel.id, resumeWave)
      })
    }

    // 若百战无尽已解封且本卷已破关，右侧并排提供「复刷战役（第1波）」辅钮，兼顾刷主材与冲无尽
    if (canEnterEndless) {
      const sideW = 176
      const sideX = Math.round(centerX + btnW / 2 - 96 + 14 + sideW / 2)
      const sideBtn = this.add.container(sideX, btnY)
      const sG = this.add.graphics()
      const drawSide = (hover: boolean) => {
        sG.clear()
        sG.fillStyle(hover ? 0xfcf9f2 : 0xf1ece0, 0.98)
        sG.fillRoundedRect(-sideW / 2, -btnH / 2, sideW, btnH, 5)
        sG.lineStyle(1.6, hover ? InkColor.cinnabar : InkColor.inkStrong, 0.85)
        sG.strokeRoundedRect(-sideW / 2, -btnH / 2, sideW, btnH, 5)
      }
      drawSide(false)
      sideBtn.add([
        sG,
        inkText(this, 0, -7, '复刷战役 · 第1波', {
          size: 14,
          color: '#1f1b16',
          bold: true,
          originX: 0.5,
          originY: 0.5
        }),
        inkText(this, 0, 12, '稳刷主材与传记试炼', {
          size: 12,
          color: '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      ])
      sideBtn.setSize(sideW, btnH)
      sideBtn.setInteractive({ useHandCursor: true })
      sideBtn.on('pointerover', () => drawSide(true))
      sideBtn.on('pointerout', () => drawSide(false))
      sideBtn.on('pointerdown', () => {
        SoundFX.stamp(0.35)
        this.startLevel(selectedLevel.id, 1)
      })
      this.bottomBarContainer.add(sideBtn)
    }
  }

  /**
   * 开始关卡出征（未破关从第 1 波起，已破关从上次折戟的无尽波次起）
   */
  private startLevel(levelId: string, startWave?: number): void {
    if (this.isTransitioning) return
    this.isTransitioning = true
    this.time.delayedCall(600, () => {
      if (this.scene.isActive()) {
        this.isTransitioning = false
        if (this.input) this.input.enabled = true
      }
    })
    console.log(`[五轴选卷] 出征关卡: ${levelId}, 起始波次: ${startWave ?? 1}`)
    try {
      this.scene.start('BattleScene', { levelId, startWave })
    } catch (err) {
      console.error('[LevelSelectScene] 出征关卡异常:', err)
      this.isTransitioning = false
      if (this.input) this.input.enabled = true
    }
  }
}
