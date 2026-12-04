import Phaser from 'phaser'
import { Point } from '@/types'
import { GRID } from '@/config/constants'
import { InkColor, InkText, inkText } from '@/ui/InkTheme'
import { TerrainManager } from './TerrainManager'

/**
 * 水墨古代官道与涉水木栈道渲染器
 * 
 * 视觉升华重点：
 * 1. 彻底摒弃生硬格子感、铜钱/齿轮状转角与铁轨式竖线！
 * 2. 官道全线自然连贯：温雅夯土古道为底、铺筑错落自然的青石散板与碎卵石、道旁点缀细碎荒草。
 * 3. 涉水木栈道：当路径横穿河流时，水面上架起朱柱深棕木栈道——石桥台过渡、水下桥桩立柱与泛波、
 *    横铺密实木条板、两舷寻杖护栏与朱漆结纽，极具真实古战场水陆交错之势。
 * 4. 行军意图流线：沿道路中轴舒缓起伏的书法飞羽箭头（微光呼吸动效，指引明确而素雅）。
 * 5. 起点敌寨与终点大营：
 *    - 起点【黄巾前哨】：尖木鹿砦拒马、熊熊烈焰烽火燎炉（摇曳火苗与升腾火星）、苍天黄旗迎风展动、古木铭牌「敵營」。
 *    - 终点【大汉辕门】：朱漆高门跨梁、交叉金铜戟槊、大汉朱砂金边「帥」字燕尾大旗、军中重炮战鼓、朱砂印「大營」。
 */
export class PathRenderer {
  private scene: Phaser.Scene
  private path: Point[]
  private isAnimated: boolean
  private terrainManager?: TerrainManager

  private pathGraphics: Phaser.GameObjects.Graphics
  private bridgeGraphics: Phaser.GameObjects.Graphics
  private chevronGraphics: Phaser.GameObjects.Graphics
  private outpostContainer: Phaser.GameObjects.Container
  private baseDamageFxContainer: Phaser.GameObjects.Container | null = null
  private baseDamageLevel: number = 0
  private activeTweens: Phaser.Tweens.Tween[] = []
  private chevronNodes: Array<{ x: number; y: number; dir: number }> = []
  private chevronPhase: number = 0
  private chevronAccumMs: number = 0
  private onChevronUpdate?: (_time: number, delta: number) => void

  constructor(
    scene: Phaser.Scene,
    path: Point[],
    animated: boolean = true,
    terrainManager?: TerrainManager
  ) {
    this.scene = scene
    this.path = path
    this.isAnimated = animated
    this.terrainManager = terrainManager

    this.pathGraphics = scene.add.graphics().setDepth(3)
    this.bridgeGraphics = scene.add.graphics().setDepth(4)
    this.chevronGraphics = scene.add.graphics().setDepth(5)
    this.outpostContainer = scene.add.container(0, 0).setDepth(6)
  }

  /**
   * 渲染全景行军古道
   */
  renderStaticPath(): void {
    this.clearAll()

    if (!this.path || this.path.length < 2) return

    // 1. 逐段分析路基与河流木桥（内拐角处回缩半路宽，杜绝半透明叠色重影）
    for (let i = 0; i < this.path.length - 1; i++) {
      const p0 = this.path[i]
      const p1 = this.path[i + 1]
      const trimStart = i > 0
      const trimEnd = i < this.path.length - 2
      this.renderPathSegment(p0, p1, trimStart, trimEnd)
    }

    // 2. 渲染转弯处无缝圆润夯土道口
    for (let i = 1; i < this.path.length - 1; i++) {
      this.drawCornerJunction(this.path[i - 1], this.path[i], this.path[i + 1])
    }

    // 3. 渲染行军意图流线
    this.renderMarchingChevrons()

    // 4. 渲染起点敌营与终点汉军辕门
    this.renderOutposts()
  }

  /**
   * 渲染单段路径（区分陆地官道与河流栈道；拐角端回缩半路宽以无缝衔接转角）
   */
  private renderPathSegment(
    p0: Point,
    p1: Point,
    trimStart: boolean = false,
    trimEnd: boolean = false
  ): void {
    const isHorizontal = p0.y === p1.y
    const isVertical = p0.x === p1.x
    const segDist = this.calculateDistance(p0, p1)
    if (segDist <= 0) return

    const roadWidth = 36
    const halfW = roadWidth / 2
    const dx = (p1.x - p0.x) / segDist
    const dy = (p1.y - p0.y) / segDist

    const effP0: Point = trimStart && segDist > halfW * 2
      ? { x: p0.x + dx * halfW, y: p0.y + dy * halfW }
      : p0
    const effP1: Point = trimEnd && segDist > halfW * 2
      ? { x: p1.x - dx * halfW, y: p1.y - dy * halfW }
      : p1

    // 检测是否有河流穿过该路段
    const riverInterval = this.detectRiverCrossing(effP0, effP1)

    if (riverInterval) {
      // 拆分为：陆道1 -> 浅绛木栈桥 -> 陆道2
      const [t0, t1] = riverInterval

      if (t0 > 0.04) {
        const pSub1 = this.interpolate(effP0, effP1, t0)
        this.drawLandRoad(effP0, pSub1, isHorizontal, isVertical, roadWidth)
      }

      const pBr0 = this.interpolate(effP0, effP1, t0)
      const pBr1 = this.interpolate(effP0, effP1, t1)
      this.drawWoodenBridge(pBr0, pBr1, isHorizontal, isVertical, roadWidth)

      if (t1 < 0.96) {
        const pSub2 = this.interpolate(effP0, effP1, t1)
        this.drawLandRoad(pSub2, effP1, isHorizontal, isVertical, roadWidth)
      }
    } else {
      // 全段皆为陆路官道
      this.drawLandRoad(effP0, effP1, isHorizontal, isVertical, roadWidth)
    }
  }

  /**
   * 检测两点间是否有河流穿过，返回跨河比例区间 [t0, t1]
   */
  private detectRiverCrossing(p0: Point, p1: Point): [number, number] | null {
    if (!this.terrainManager) return null

    const dist = this.calculateDistance(p0, p1)
    const step = 6
    const count = Math.ceil(dist / step)

    let firstRiverT = -1
    let lastRiverT = -1

    for (let s = 0; s <= count; s++) {
      const t = s / count
      const testPt = this.interpolate(p0, p1, t)
      if (this.terrainManager.getTerrainAt(testPt) === 'river') {
        if (firstRiverT < 0) firstRiverT = t
        lastRiverT = t
      }
    }

    if (firstRiverT >= 0 && lastRiverT >= firstRiverT) {
      // 左右向外延伸 16px 确保木栈道稳稳架设在岸上石台
      const padT = 16 / dist
      const t0 = Math.max(0, firstRiverT - padT)
      const t1 = Math.min(1, lastRiverT + padT)
      return [t0, t1]
    }

    return null
  }

  /**
   * 绘制夯土青石古驿道（强化图底分离：外缘暖赭路肩 + 压实古道底色 + 车辙印 + 错落青石板 + 道旁碎草）
   */
  private drawLandRoad(
    p0: Point,
    p1: Point,
    isHorizontal: boolean,
    _isVertical: boolean,
    width: number
  ): void {
    const g = this.pathGraphics
    const halfW = width / 2

    const minX = Math.min(p0.x, p1.x)
    const maxX = Math.max(p0.x, p1.x)
    const minY = Math.min(p0.y, p1.y)
    const maxY = Math.max(p0.y, p1.y)

    const rectX = isHorizontal ? minX : p0.x - halfW
    const rectY = isHorizontal ? p0.y - halfW : minY
    const rectW = isHorizontal ? maxX - minX : width
    const rectH = isHorizontal ? width : maxY - minY
    const length = isHorizontal ? rectW : rectH

    // 0. 路肩外缘淡赭泥晕（把古驿道与宣纸留白自然托出层次）
    g.fillStyle(0xb59f7e, 0.24)
    if (isHorizontal) {
      g.fillRect(rectX, rectY - 4, rectW, rectH + 8)
    } else {
      g.fillRect(rectX - 4, rectY, rectW + 8, rectH)
    }

    // 1. 夯土古道主体（提高对比度至 0.68，一眼区分可部署平地与敌军行军道）
    g.fillStyle(0xcab798, 0.68)
    g.fillRect(rectX, rectY, rectW, rectH)

    // 1.5 内侧踏实淡砂行军心道 + 细微双车辙印
    g.fillStyle(0xdcd0bb, 0.42)
    if (isHorizontal) {
      g.fillRect(rectX, rectY + 7, rectW, rectH - 14)
      g.lineStyle(1.0, 0x8f7a5e, 0.26)
      g.lineBetween(rectX, rectY + 11, rectX + rectW, rectY + 11)
      g.lineBetween(rectX, rectY + rectH - 11, rectX + rectW, rectY + rectH - 11)
    } else {
      g.fillRect(rectX + 7, rectY, rectW - 14, rectH)
      g.lineStyle(1.0, 0x8f7a5e, 0.26)
      g.lineBetween(rectX + 11, rectY, rectX + 11, rectY + rectH)
      g.lineBetween(rectX + rectW - 11, rectY, rectX + rectW - 11, rectY + rectH)
    }

    // 2. 确定性散落青石板与路旁碎石荒草（打破塑料平涂感，疏密克制）
    let seed = Math.round(rectX * 13 + rectY * 37 + length * 7) >>> 0
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }

    const stoneStep = 34
    for (let offset = 16; offset < length - 14; offset += stoneStep) {
      const jitter = (nextRand() - 0.5) * 10
      const cross = (nextRand() - 0.5) * 14
      const sw = 10 + nextRand() * 8
      const sh = 6 + nextRand() * 4
      const sx = isHorizontal ? rectX + offset + jitter - sw / 2 : rectX + halfW + cross - sw / 2
      const sy = isHorizontal ? rectY + halfW + cross - sh / 2 : rectY + offset + jitter - sh / 2
      g.fillStyle(nextRand() > 0.5 ? 0xb4a48b : 0xa5967e, 0.34)
      g.fillRoundedRect(sx, sy, sw, sh, 2)
      g.lineStyle(0.8, 0x625543, 0.24)
      g.strokeRoundedRect(sx, sy, sw, sh, 2)

      // 路沿点缀细碎墨草与小砾石（每 2 步抽样，极轻雅）
      if (nextRand() < 0.55) {
        const side = nextRand() > 0.5 ? 1 : -1
        const gx = isHorizontal
          ? rectX + offset + jitter
          : rectX + halfW + side * (halfW + 5 + nextRand() * 4)
        const gy = isHorizontal
          ? rectY + halfW + side * (halfW + 5 + nextRand() * 4)
          : rectY + offset + jitter
        g.lineStyle(1.0, 0x4c6244, 0.42)
        g.beginPath()
        g.moveTo(gx, gy)
        g.lineTo(gx - 2.5, gy - 5)
        g.moveTo(gx, gy)
        g.lineTo(gx + 1.5, gy - 6)
        g.moveTo(gx + 1, gy)
        g.lineTo(gx + 4, gy - 4)
        g.strokePath()
      }
    }

    // 3. 官道两侧焦墨干笔路沿线（比旧版更清健，形成明确战场通道）
    g.lineStyle(1.4, 0x5d4f3d, 0.46)
    if (isHorizontal) {
      g.beginPath()
      g.moveTo(rectX, rectY)
      g.lineTo(rectX + rectW, rectY)
      g.moveTo(rectX, rectY + rectH)
      g.lineTo(rectX + rectW, rectY + rectH)
      g.strokePath()
    } else {
      g.beginPath()
      g.moveTo(rectX, rectY)
      g.lineTo(rectX, rectY + rectH)
      g.moveTo(rectX + rectW, rectY)
      g.lineTo(rectX + rectW, rectY + rectH)
      g.strokePath()
    }
  }

  /**
   * 绘制浅绛水墨跨河木栈桥（淡染杉木、素雅石台、轻逸单线扶手，与宋画山水官道气韵合一）
   */
  private drawWoodenBridge(
    p0: Point,
    p1: Point,
    isHorizontal: boolean,
    _isVertical: boolean,
    width: number
  ): void {
    const g = this.bridgeGraphics
    const halfW = width / 2

    const minX = Math.min(p0.x, p1.x)
    const maxX = Math.max(p0.x, p1.x)
    const minY = Math.min(p0.y, p1.y)
    const maxY = Math.max(p0.y, p1.y)

    const rectX = isHorizontal ? minX : p0.x - halfW
    const rectY = isHorizontal ? p0.y - halfW : minY
    const rectW = isHorizontal ? maxX - minX : width
    const rectH = isHorizontal ? width : maxY - minY

    // 1. 桥下水中柔和墨影与水桩涟漪
    const pilingDist = 34
    if (isHorizontal) {
      g.fillStyle(0x2d3b42, 0.14)
      g.fillRect(rectX + 8, rectY + 4, rectW - 16, rectH + 3)

      for (let px = rectX + 18; px <= rectX + rectW - 18; px += pilingDist) {
        g.lineStyle(1.0, 0x5d8294, 0.42)
        g.strokeEllipse(px, rectY - 2, 10, 3.5)
        g.strokeEllipse(px, rectY + rectH + 2, 10, 3.5)
        g.fillStyle(0x5c4a38, 0.72)
        g.fillRect(px - 2.5, rectY - 4, 5, 6)
        g.fillRect(px - 2.5, rectY + rectH - 2, 5, 6)
      }
    } else {
      g.fillStyle(0x2d3b42, 0.14)
      g.fillRect(rectX + 4, rectY + 8, rectW + 3, rectH - 16)

      for (let py = rectY + 18; py <= rectY + rectH - 18; py += pilingDist) {
        g.lineStyle(1.0, 0x5d8294, 0.42)
        g.strokeEllipse(rectX - 2, py, 3.5, 10)
        g.strokeEllipse(rectX + rectW + 2, py, 3.5, 10)
        g.fillStyle(0x5c4a38, 0.72)
        g.fillRect(rectX - 4, py - 2.5, 6, 5)
        g.fillRect(rectX + rectW - 2, py - 2.5, 6, 5)
      }
    }

    // 2. 两岸素雅青石桥台（浅绛青灰，柔和过渡官道）
    g.fillStyle(0x9a9181, 0.76)
    g.lineStyle(1.0, 0x4f473b, 0.55)
    if (isHorizontal) {
      g.fillRoundedRect(rectX, rectY - 1.5, 9, rectH + 3, 2)
      g.strokeRoundedRect(rectX, rectY - 1.5, 9, rectH + 3, 2)
      g.fillRoundedRect(rectX + rectW - 9, rectY - 1.5, 9, rectH + 3, 2)
      g.strokeRoundedRect(rectX + rectW - 9, rectY - 1.5, 9, rectH + 3, 2)
    } else {
      g.fillRoundedRect(rectX - 1.5, rectY, rectW + 3, 9, 2)
      g.strokeRoundedRect(rectX - 1.5, rectY, rectW + 3, 9, 2)
      g.fillRoundedRect(rectX - 1.5, rectY + rectH - 9, rectW + 3, 9, 2)
      g.strokeRoundedRect(rectX - 1.5, rectY + rectH - 9, rectW + 3, 9, 2)
    }

    // 3. 浅绛淡染杉木桥板（温润淡赭、极细墨缝，去除生硬黑铁钉）
    const plankWidth = 7
    let plankIdx = 0
    if (isHorizontal) {
      for (let bx = rectX + 9; bx < rectX + rectW - 9; bx += plankWidth) {
        const w = Math.min(plankWidth - 1, rectX + rectW - 9 - bx)
        const pCol = plankIdx % 2 === 0 ? 0xcab492 : 0xc0a783
        g.fillStyle(pCol, 0.84)
        g.fillRect(bx, rectY + 1.5, w, rectH - 3)
        g.fillStyle(0x5b4936, 0.32)
        g.fillRect(bx + w, rectY + 1.5, 1, rectH - 3)
        plankIdx++
      }
    } else {
      for (let by = rectY + 9; by < rectY + rectH - 9; by += plankWidth) {
        const h = Math.min(plankWidth - 1, rectY + rectH - 9 - by)
        const pCol = plankIdx % 2 === 0 ? 0xcab492 : 0xc0a783
        g.fillStyle(pCol, 0.84)
        g.fillRect(rectX + 1.5, by, rectW - 3, h)
        g.fillStyle(0x5b4936, 0.32)
        g.fillRect(rectX + 1.5, by + h, rectW - 3, 1)
        plankIdx++
      }
    }

    // 4. 轻逸单线寻杖扶手 + 仅于桥头点缀微缩朱漆柱头（克制留白）
    g.lineStyle(1.6, 0x5d4935, 0.78)
    if (isHorizontal) {
      g.lineBetween(rectX + 6, rectY + 0.5, rectX + rectW - 6, rectY + 0.5)
      g.lineBetween(rectX + 6, rectY + rectH - 0.5, rectX + rectW - 6, rectY + rectH - 0.5)
      for (const endX of [rectX + 8, rectX + rectW - 8]) {
        g.fillStyle(0x4b3826, 0.85)
        g.fillRect(endX - 1.5, rectY - 3, 3, 5)
        g.fillRect(endX - 1.5, rectY + rectH - 2, 3, 5)
        g.fillStyle(0xa63c32, 0.82)
        g.fillCircle(endX, rectY - 3, 1.8)
        g.fillCircle(endX, rectY + rectH + 3, 1.8)
      }
    } else {
      g.lineBetween(rectX + 0.5, rectY + 6, rectX + 0.5, rectY + rectH - 6)
      g.lineBetween(rectX + rectW - 0.5, rectY + 6, rectX + rectW - 0.5, rectY + rectH - 6)
      for (const endY of [rectY + 8, rectY + rectH - 8]) {
        g.fillStyle(0x4b3826, 0.85)
        g.fillRect(rectX - 3, endY - 1.5, 5, 3)
        g.fillRect(rectX + rectW - 2, endY - 1.5, 5, 3)
        g.fillStyle(0xa63c32, 0.82)
        g.fillCircle(rectX - 3, endY, 1.8)
        g.fillCircle(rectX + rectW + 3, endY, 1.8)
      }
    }
  }

  /**
   * 转弯处无缝圆润夯土道口（大圆角有机转弯 + 青石道口压石 + 路肩泥晕）
   */
  private drawCornerJunction(pPrev: Point, pCorner: Point, pNext: Point): void {
    const g = this.pathGraphics
    const halfW = 18
    const size = 36
    const x = pCorner.x - halfW
    const y = pCorner.y - halfW

    const inDx = Math.sign(pCorner.x - pPrev.x)
    const inDy = Math.sign(pCorner.y - pPrev.y)
    const outDx = Math.sign(pNext.x - pCorner.x)
    const outDy = Math.sign(pNext.y - pCorner.y)

    const openLeft = inDx > 0 || outDx < 0
    const openRight = inDx < 0 || outDx > 0
    const openTop = inDy > 0 || outDy < 0
    const openBottom = inDy < 0 || outDy > 0

    const outerRadius = 15
    const radii = {
      tl: !openLeft && !openTop ? outerRadius : 0,
      tr: !openRight && !openTop ? outerRadius : 0,
      br: !openRight && !openBottom ? outerRadius : 0,
      bl: !openLeft && !openBottom ? outerRadius : 0
    }

    // 路肩外晕（仅向非连通外侧外扩 4px，杜绝与直道半透明路肩重影接缝）
    const shL = openLeft ? 0 : 4
    const shR = openRight ? 0 : 4
    const shT = openTop ? 0 : 4
    const shB = openBottom ? 0 : 4
    g.fillStyle(0xb59f7e, 0.24)
    g.fillRoundedRect(x - shL, y - shT, size + shL + shR, size + shT + shB, {
      tl: radii.tl > 0 ? outerRadius + 3 : 0,
      tr: radii.tr > 0 ? outerRadius + 3 : 0,
      br: radii.br > 0 ? outerRadius + 3 : 0,
      bl: radii.bl > 0 ? outerRadius + 3 : 0
    })

    // 夯土主块
    g.fillStyle(0xcab798, 0.68)
    g.fillRoundedRect(x, y, size, size, radii)

    // 心道踏实浅砂
    g.fillStyle(0xdcd0bb, 0.42)
    g.fillRoundedRect(x + 7, y + 7, size - 14, size - 14, {
      tl: radii.tl > 0 ? 8 : 0,
      tr: radii.tr > 0 ? 8 : 0,
      br: radii.br > 0 ? 8 : 0,
      bl: radii.bl > 0 ? 8 : 0
    })

    // 道口青石铺装
    g.fillStyle(0xa8987f, 0.36)
    g.fillRoundedRect(pCorner.x - 6, pCorner.y - 4, 12, 8, 2)

    // 焦墨圆润外沿线
    g.lineStyle(1.4, 0x5d4f3d, 0.46)
    if (!openTop) g.lineBetween(x + radii.tl, y, x + size - radii.tr, y)
    if (!openBottom) g.lineBetween(x + radii.bl, y + size, x + size - radii.br, y + size)
    if (!openLeft) g.lineBetween(x, y + radii.tl, x, y + size - radii.bl)
    if (!openRight) g.lineBetween(x + size, y + radii.tr, x + size, y + size - radii.br)

    // 补全外角圆弧描边，让弯道连贯丝滑
    if (radii.tl > 0) {
      g.beginPath()
      g.arc(x + radii.tl, y + radii.tl, radii.tl, Math.PI, Math.PI * 1.5, false)
      g.strokePath()
    }
    if (radii.tr > 0) {
      g.beginPath()
      g.arc(x + size - radii.tr, y + radii.tr, radii.tr, -Math.PI * 0.5, 0, false)
      g.strokePath()
    }
    if (radii.br > 0) {
      g.beginPath()
      g.arc(x + size - radii.br, y + size - radii.br, radii.br, 0, Math.PI * 0.5, false)
      g.strokePath()
    }
    if (radii.bl > 0) {
      g.beginPath()
      g.arc(x + radii.bl, y + size - radii.bl, radii.bl, Math.PI * 0.5, Math.PI, false)
      g.strokePath()
    }
  }

  /**
   * 渲染动态行军流线（自动避让跨河木桥！以轻盈流光赭墨羽纹替代生硬大黑箭头）
   */
  private renderMarchingChevrons(): void {
    this.chevronNodes = []
    const chevronDist = 118

    for (let i = 0; i < this.path.length - 1; i++) {
      const p0 = this.path[i]
      const p1 = this.path[i + 1]
      const dist = this.calculateDistance(p0, p1)
      const count = Math.floor(dist / chevronDist)
      const dir = Math.atan2(p1.y - p0.y, p1.x - p0.x)
      const riverInterval = this.detectRiverCrossing(p0, p1)

      for (let j = 1; j <= count; j++) {
        const ratio = j / (count + 1)
        // 自动避让跨河木桥区间，绝不在木桥桥面上盖箭头
        if (riverInterval && ratio >= riverInterval[0] - 0.04 && ratio <= riverInterval[1] + 0.04) {
          continue
        }
        const pos = this.interpolate(p0, p1, ratio)
        this.chevronNodes.push({ x: pos.x, y: pos.y, dir })
      }
    }

    this.drawChevronsFrame(0)

    if (this.isAnimated && this.scene?.events) {
      this.onChevronUpdate = (_time: number, delta: number) => {
        this.chevronAccumMs += delta
        if (this.chevronAccumMs < 50) return
        this.chevronPhase += this.chevronAccumMs * 0.0032
        this.chevronAccumMs = 0
        this.drawChevronsFrame(this.chevronPhase)
      }
      this.scene.events.on('update', this.onChevronUpdate)
      this.scene.events.once('shutdown', () => {
        if (this.onChevronUpdate) {
          this.scene?.events?.off('update', this.onChevronUpdate)
          this.onChevronUpdate = undefined
        }
      })
    }
  }

  private drawChevronsFrame(phase: number): void {
    const g = this.chevronGraphics
    if (!g || !g.active) return
    g.clear()
    this.chevronNodes.forEach((node, idx) => {
      const wave = 0.5 + 0.5 * Math.sin(phase - idx * 0.72)
      const alpha = 0.14 + 0.34 * wave
      this.drawBrushChevron(g, node.x, node.y, node.dir, alpha)
    })
  }

  /**
   * 绘制精致双羽飞白行军纹（宋画毛笔轻提双折箭纹，柔和指引流向且告别机械符号感）
   */
  private drawBrushChevron(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    dir: number,
    alpha: number = 0.38
  ): void {
    const cos = Math.cos(dir)
    const sin = Math.sin(dir)
    const size = 6.2

    // 前羽主锋（焦赭实笔）
    const tipX = x + cos * 5.2
    const tipY = y + sin * 5.2
    const backLX = x - cos * (size * 0.65) - sin * (size * 0.72)
    const backLY = y - sin * (size * 0.65) + cos * (size * 0.72)
    const backRX = x - cos * (size * 0.65) + sin * (size * 0.72)
    const backRY = y - sin * (size * 0.65) - cos * (size * 0.72)

    g.lineStyle(1.7, 0x5c442c, alpha)
    g.beginPath()
    g.moveTo(backLX, backLY)
    g.lineTo(tipX, tipY)
    g.lineTo(backRX, backRY)
    g.strokePath()

    // 后羽飞白轻影（间隔 6.5px 呼应流动势能）
    const bx = x - cos * 6.5
    const by = y - sin * 6.5
    const bTipX = bx + cos * 3.8
    const bTipY = by + sin * 3.8
    const bLX = bx - cos * (size * 0.5) - sin * (size * 0.55)
    const bLY = by - sin * (size * 0.5) + cos * (size * 0.55)
    const bRX = bx - cos * (size * 0.5) + sin * (size * 0.55)
    const bRY = by - sin * (size * 0.5) - cos * (size * 0.55)

    g.lineStyle(1.15, 0x7c5c3b, alpha * 0.56)
    g.beginPath()
    g.moveTo(bLX, bLY)
    g.lineTo(bTipX, bTipY)
    g.lineTo(bRX, bRY)
    g.strokePath()
  }

  /**
   * 渲染起点【黄巾前哨营寨】与终点【大汉三军辕门】
   */
  private renderOutposts(): void {
    const startPt = this.path[0]
    const endPt = this.path[this.path.length - 1]

    const startX = Math.max(28, startPt.x)
    const startY = startPt.y
    this.createYellowTurbanOutpost(startX, startY)

    const endX = Math.min(1254, endPt.x)
    const endY = endPt.y
    this.createHanCommandGate(endX, endY)
  }

  /**
   * 创建起点：古战场敌军前哨营寨（木栅鹿砦 + 重檐焦墨箭楼 + 摇曳烽火燎炉 + 赭黄燕尾战旗）
   */
  private createYellowTurbanOutpost(x: number, y: number): void {
    const outpost = this.scene.add.container(Math.round(x), Math.round(y))

    const towerG = this.scene.add.graphics()
    // 贴地浓墨土台与投射影
    towerG.fillStyle(0x282018, 0.22)
    towerG.fillEllipse(2, 16, 62, 18)
    towerG.fillStyle(0x8e785a, 0.45)
    towerG.fillEllipse(0, 12, 54, 14)

    // 两侧尖木鹿砦拒马
    towerG.lineStyle(2.0, 0x3b2f23, 0.86)
    towerG.lineBetween(-22, 14, -14, -2)
    towerG.lineBetween(-16, 14, -24, 0)
    towerG.lineBetween(16, 14, 24, 0)
    towerG.lineBetween(22, 14, 14, -2)

    // 箭楼木石基座 + 上层木构瞭望台
    towerG.fillStyle(0x46392c, 0.96)
    towerG.fillRect(-16, -8, 32, 22)
    towerG.lineStyle(1.1, 0x1e1812, 0.82)
    towerG.strokeRect(-16, -8, 32, 22)
    towerG.fillStyle(0x2e251d, 0.96)
    towerG.fillRect(-19, -15, 38, 7)
    towerG.fillStyle(0x1f1914, 0.96)
    towerG.beginPath()
    towerG.moveTo(-24, -15)
    towerG.lineTo(-14, -26)
    towerG.lineTo(14, -26)
    towerG.lineTo(24, -15)
    towerG.closePath()
    towerG.fillPath()
    towerG.lineStyle(1.5, 0x7d6546, 0.85)
    towerG.lineBetween(-15, -26, 15, -26)
    towerG.fillStyle(0x191410, 0.92)
    towerG.fillRoundedRect(-6, 0, 12, 14, { tl: 6, tr: 6, bl: 0, br: 0 })

    // 营门左侧铁制烽火燎炉
    towerG.fillStyle(0x28211b, 0.95)
    towerG.fillRect(-23, 2, 7, 10)
    towerG.fillStyle(0x3a2e25, 0.95)
    towerG.fillRect(-25, 0, 11, 3)

    // 跃动烽火微焰
    const flameG = this.scene.add.graphics()
    flameG.fillStyle(0xc84820, 0.85)
    flameG.fillTriangle(-24, 0, -19.5, -11, -15, 0)
    flameG.fillStyle(0xf0b24a, 0.92)
    flameG.fillTriangle(-22, 0, -19.5, -7, -17, 0)
    const flameTween = this.scene.tweens.add({
      targets: flameG,
      scaleY: { from: 0.84, to: 1.18 },
      alpha: { from: 0.78, to: 1.0 },
      duration: 380,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    })
    this.activeTweens.push(flameTween)

    // 赭黄燕尾战旗 + 墨字「敵」
    const flagG = this.scene.add.graphics()
    flagG.lineStyle(2.2, 0x261f18, 0.95)
    flagG.lineBetween(13, -18, 13, -54)
    flagG.fillStyle(0xc89b3c, 0.96)
    flagG.beginPath()
    flagG.moveTo(13, -54)
    flagG.lineTo(39, -47)
    flagG.lineTo(30, -39)
    flagG.lineTo(40, -31)
    flagG.lineTo(13, -31)
    flagG.closePath()
    flagG.fillPath()
    flagG.lineStyle(1.1, 0x3b2b18, 0.78)
    flagG.strokePath()

    const enemyFlagChar = inkText(this.scene, 24, -42, '敵', {
      size: 12,
      color: '#2b1e10',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const flagTween = this.scene.tweens.add({
      targets: [flagG, enemyFlagChar],
      scaleX: { from: 0.92, to: 1.05 },
      duration: 760,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    })
    this.activeTweens.push(flagTween)

    outpost.add([towerG, flameG, flagG, enemyFlagChar])
    this.outpostContainer.add(outpost)
  }

  /**
   * 创建终点：大汉重檐朱漆辕门与「帥」字大旗（含石磉、战鼓与血量受损烽烟容器）
   */
  private createHanCommandGate(x: number, y: number): void {
    const gate = this.scene.add.container(Math.round(x), Math.round(y))

    const gateG = this.scene.add.graphics()
    // 贴地宽阔青石营坪与墨影
    gateG.fillStyle(0x1f1914, 0.22)
    gateG.fillEllipse(-2, 16, 66, 18)
    gateG.fillStyle(0x9b8e78, 0.48)
    gateG.fillEllipse(0, 13, 56, 14)

    // 辕门侧旁军鼓剪影
    gateG.fillStyle(0x4a231c, 0.92)
    gateG.fillCircle(-20, 8, 6)
    gateG.fillStyle(0xe8d9b8, 0.92)
    gateG.fillCircle(-20, 8, 4.2)
    gateG.lineStyle(1.2, 0x261c16, 0.85)
    gateG.lineBetween(-23, 12, -25, 16)
    gateG.lineBetween(-17, 12, -15, 16)

    // 朱漆双柱与青石柱础
    gateG.fillStyle(0x7d231d, 0.96)
    gateG.fillRect(-15, -22, 6, 36)
    gateG.fillRect(9, -22, 6, 36)
    gateG.fillStyle(0x3a342e, 0.95)
    gateG.fillRect(-17, 11, 10, 5)
    gateG.fillRect(7, 11, 10, 5)
    gateG.fillStyle(0x5c1915, 0.96)
    gateG.fillRect(-16, -15, 32, 5)
    gateG.fillStyle(0xd4af37, 0.92)
    gateG.fillRect(-6, -15, 12, 4)

    // 重檐朱漆庑殿顶
    gateG.fillStyle(0x521612, 0.96)
    gateG.beginPath()
    gateG.moveTo(-25, -18)
    gateG.lineTo(-17, -27)
    gateG.lineTo(17, -27)
    gateG.lineTo(25, -18)
    gateG.closePath()
    gateG.fillPath()

    gateG.fillStyle(0x3c1210, 0.98)
    gateG.beginPath()
    gateG.moveTo(-19, -26)
    gateG.lineTo(-10, -34)
    gateG.lineTo(10, -34)
    gateG.lineTo(19, -26)
    gateG.closePath()
    gateG.fillPath()

    gateG.lineStyle(1.4, 0xd4af37, 0.9)
    gateG.lineBetween(-23, -19, 23, -19)
    gateG.lineBetween(-10, -34, 10, -34)

    // 朱砂金边「帥」字燕尾大旗
    const bannerG = this.scene.add.graphics()
    bannerG.lineStyle(2.2, 0x26201a, 0.95)
    bannerG.lineBetween(-13, -22, -13, -60)
    bannerG.fillStyle(0xd4af37, 0.96)
    bannerG.fillTriangle(-13, -65, -15.5, -59, -10.5, -59)

    bannerG.fillStyle(0x9e2b25, 0.96)
    bannerG.beginPath()
    bannerG.moveTo(-13, -59)
    bannerG.lineTo(-42, -51)
    bannerG.lineTo(-33, -42)
    bannerG.lineTo(-43, -33)
    bannerG.lineTo(-13, -33)
    bannerG.closePath()
    bannerG.fillPath()
    bannerG.lineStyle(1.3, 0xd4af37, 0.92)
    bannerG.strokePath()

    const shuaiText = inkText(this.scene, -26, -46, '帥', {
      size: 13,
      color: '#faf4e8',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const bannerTween = this.scene.tweens.add({
      targets: [bannerG, shuaiText],
      scaleX: { from: 0.92, to: 1.06 },
      duration: 840,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    })
    this.activeTweens.push(bannerTween)

    // 血量受损动态烽烟/火星容器
    this.baseDamageFxContainer = this.scene.add.container(0, -18)
    this.baseDamageLevel = 0

    gate.add([gateG, bannerG, shuaiText, this.baseDamageFxContainer])
    this.outpostContainer.add(gate)
  }

  /**
   * 同步更新大汉帅营受损态视觉反馈（血量 <=60% 起浓烟，<=30% 起告急烈焰）
   */
  public setBaseHealthRatio(ratio: number): void {
    const clamped = Math.max(0, Math.min(1, ratio))
    const nextLevel = clamped <= 0.3 ? 2 : clamped <= 0.6 ? 1 : 0
    if (nextLevel === this.baseDamageLevel) return
    this.baseDamageLevel = nextLevel

    if (!this.baseDamageFxContainer || !this.baseDamageFxContainer.scene) return
    this.baseDamageFxContainer.removeAll(true)
    if (nextLevel === 0) return

    const smokeCount = nextLevel === 2 ? 3 : 2
    for (let i = 0; i < smokeCount; i++) {
      const smoke = this.scene.add.graphics()
      smoke.fillStyle(0x2d2722, nextLevel === 2 ? 0.36 : 0.24)
      smoke.fillCircle(0, 0, 7 + i * 2)
      smoke.setPosition(-6 + i * 7, -4)
      this.baseDamageFxContainer.add(smoke)
      const tw = this.scene.tweens.add({
        targets: smoke,
        y: { from: -2, to: -36 - i * 8 },
        x: { from: -6 + i * 7, to: -14 + i * 5 },
        scale: { from: 0.65, to: 1.75 },
        alpha: { from: 0.42, to: 0 },
        duration: 1500 + i * 320,
        delay: i * 380,
        repeat: -1,
        ease: 'Sine.easeOut'
      })
      this.activeTweens.push(tw)
    }

    if (nextLevel === 2) {
      const fire = this.scene.add.graphics()
      fire.fillStyle(0xc93a24, 0.88)
      fire.fillTriangle(-8, 4, 0, -14, 8, 4)
      fire.fillStyle(0xf5c04e, 0.94)
      fire.fillTriangle(-4, 4, 0, -8, 4, 4)
      this.baseDamageFxContainer.add(fire)
      const ftw = this.scene.tweens.add({
        targets: fire,
        scaleY: { from: 0.82, to: 1.24 },
        alpha: { from: 0.78, to: 1.0 },
        duration: 280,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      })
      this.activeTweens.push(ftw)
    }
  }

  /**
   * 高亮当前正在通行的路径段
   */
  highlightSegment(index: number): void {
    if (index < 0 || index >= this.path.length - 1) return

    const start = this.path[index]
    const end = this.path[index + 1]

    const highlightGraphics = this.scene.add.graphics()
    highlightGraphics.lineStyle(6, InkColor.cinnabar, 0.6)

    highlightGraphics.beginPath()
    highlightGraphics.moveTo(start.x, start.y)
    highlightGraphics.lineTo(end.x, end.y)
    highlightGraphics.strokePath()
    highlightGraphics.setDepth(8)

    this.scene.time.delayedCall(500, () => {
      highlightGraphics.destroy()
    })
  }

  /**
   * 隐藏路径
   */
  hidePath(): void {
    this.pathGraphics.clear()
    this.bridgeGraphics.clear()
    this.chevronGraphics.clear()
    this.outpostContainer.removeAll(true)
    this.baseDamageFxContainer = null
    this.baseDamageLevel = 0
  }

  /**
   * 清除所有渲染与缓动
   */
  private clearAll(): void {
    if (this.onChevronUpdate) {
      this.scene?.events?.off('update', this.onChevronUpdate)
      this.onChevronUpdate = undefined
    }
    this.chevronNodes = []
    this.activeTweens.forEach(t => t.stop())
    this.activeTweens = []

    this.pathGraphics.clear()
    this.bridgeGraphics.clear()
    this.chevronGraphics.clear()
    this.outpostContainer.removeAll(true)
    this.baseDamageFxContainer = null
    this.baseDamageLevel = 0
  }

  /**
   * 销毁清理
   */
  destroy(): void {
    this.clearAll()
    this.pathGraphics.destroy()
    this.bridgeGraphics.destroy()
    this.chevronGraphics.destroy()
    this.outpostContainer.destroy()
  }

  /**
   * 线性插值
   */
  private interpolate(p0: Point, p1: Point, t: number): Point {
    return {
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t
    }
  }

  /**
   * 计算两点间欧氏距离
   */
  private calculateDistance(p1: Point, p2: Point): number {
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    return Math.sqrt(dx * dx + dy * dy)
  }
}
