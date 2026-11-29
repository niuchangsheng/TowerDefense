import Phaser from 'phaser'
import { TerrainType, TerrainArea } from '@/types'
import { TERRAIN_CONFIGS, getTerrainConfig } from '@/config/terrain.config'
import { InkColor, InkText, inkText } from '@/ui/InkTheme'

/**
 * 统一宋明浅绛水墨舆图调色板（山 / 河 / 林 / 泽共用同一套宣纸矿物设色与透气透明度）
 */
const TERRAIN_INK = {
  inkLine: 0x2c2721,      // 焦墨骨线
  inkWash: 0x3d3830,      // 淡墨晕底
  paperMist: 0xeae2d2,    // 澄心堂宣纸暖白云岚（与底纸自然相融，杜绝刺眼纯白）
  ochreWarm: 0x9c8462,    // 浅绛暖赭（山麓/沙洲过渡）
  sandShoal: 0xc9ba9c,    // 沙洲宣赭
  mountainFar: 0x4e5f5c,  // 远岫淡青灰
  mountainGreen: 0x4c7058,// 阳坡石绿
  mountainBlue: 0x355c6e, // 峰顶花青
  waterShallow: 0x3b6e85, // 浅水花青
  waterDeep: 0x284d5e,    // 深泓黛青
  waterRipple: 0x7ca5b8,  // 水纹霜青
  forestMoss: 0x4c6648,   // 林下淡苔
  forestTrunk: 0x3a3026,  // 树干焦赭墨
  forestDark: 0x2c4732,   // 松云阴层
  forestMid: 0x436647,    // 松云石绿中层
  forestLight: 0x62855f   // 松梢淡绿
} as const

/**
 * 水墨山水地形渲染器（宋代浅绛青绿山水与舆图统一风格）
 *
 * 山、河、林、泽严格共用一套笔法与透光层级（alpha 0.14~0.68，绝不压过前景 2D 武将与战局）：
 * - 山脉：连绵贝塞尔曲线山脊 + 浅绛暖赭山麓 + 石绿/花青晕染 + 顺势披麻皴 + 宣纸色腰岚 + 点苔孤松；
 * - 河流：横竖同质，浅水/深泓双层花青晕染 + 暖赭沙洲卵石 + 马远《水图》水波 + 断续墨线岸畔芦苇；
 * - 森林：无框淡苔暖赭坡底 + 疏密错落半透明三层松云与清雅墨竹 + 宣纸轻霭，透光柔和不堵底；
 * - 沼泽：无框有机墨青浅滩晕染 + 淡墨水纹与枯芦；
 * - 鉴藏小印：统一 12px 整数像素对齐古朱砂印「嶺 / 川 / 林 / 澤」。
 */
interface RiverFlowTrack {
  isVertical: boolean
  x: number
  y: number
  width: number
  height: number
  bankA: Array<{ x: number; y: number }>
  bankB: Array<{ x: number; y: number }>
}

export class TerrainRenderer {
  private scene: Phaser.Scene
  private tileSize: number = 256
  private terrainGroup: Phaser.GameObjects.Group
  private riverTracks: RiverFlowTrack[] = []
  private riverFlowGfx: Phaser.GameObjects.Graphics | null = null
  private riverFlowPhase: number = 0
  private onRiverUpdate?: (_time: number, delta: number) => void

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.terrainGroup = scene.add.group()
    scene.events?.once('shutdown', () => this.clear())
  }

  /**
   * 渲染地形区域
   */
  renderTerrainAreas(areas: TerrainArea[], _mapWidth: number, _mapHeight: number): void {
    this.clear()

    areas.forEach(area => {
      this.renderArea(area)
    })

    if (this.riverTracks.length > 0 && typeof this.scene?.add?.graphics === 'function') {
      this.startRiverFlowAnimation()
    }
  }

  /**
   * 渲染单个地形区域
   */
  private renderArea(area: TerrainArea): void {
    // 平原草地直接由宣纸底色承担
    if (area.type === 'grass') {
      return
    }

    this.drawInkTerrainArea(area)
  }

  /**
   * 水墨程序绘制地形区域
   */
  private drawInkTerrainArea(area: TerrainArea): void {
    const g = this.scene.add.graphics()
    g.setDepth(1)

    const rand = this.makeRand(area.area.x * 7919 + area.area.y * 104729 + area.area.width * 31)

    switch (area.type) {
      case 'mountain':
        this.drawMountains(g, area, rand)
        break
      case 'river':
        this.drawRiver(g, area, rand)
        break
      case 'forest':
        this.drawForest(g, area, rand)
        break
      case 'swamp':
        this.drawSwamp(g, area, rand)
        break
      default:
        this.drawGenericWash(g, area)
        break
    }

    this.terrainGroup.add(g)
  }

  /**
   * 山地：宋代浅绛青绿连绵群峦（圆润贝塞尔山脊 + 披麻皴 + 宣纸色流岚，彻底摒弃生硬几何尖三角）
   */
  private drawMountains(
    g: Phaser.GameObjects.Graphics,
    area: TerrainArea,
    rand: () => number
  ): void {
    const { x, y, width, height } = area.area
    const baseY = y + height

    // 0. 山麓暖赭浅绛底晕（让山体自然融出宣纸，无硬底边）
    g.fillStyle(TERRAIN_INK.ochreWarm, 0.14)
    g.fillEllipse(x + width * 0.5, baseY - height * 0.14, width * 1.04, height * 0.34)

    // 1. 远岫层（极淡青灰远山，舒缓起伏）
    g.fillStyle(TERRAIN_INK.mountainFar, 0.16)
    g.beginPath()
    g.moveTo(x - 14, baseY)
    this.drawBezier(g, x - 14, baseY, x + width * 0.12, y + height * 0.34, x + width * 0.24, y + height * 0.18, x + width * 0.38, y + height * 0.24)
    this.drawBezier(g, x + width * 0.38, y + height * 0.24, x + width * 0.52, y + height * 0.30, x + width * 0.64, y + height * 0.14, x + width * 0.80, y + height * 0.26)
    this.drawBezier(g, x + width * 0.80, y + height * 0.26, x + width * 0.92, y + height * 0.38, x + width + 8, y + height * 0.72, x + width + 16, baseY)
    g.closePath()
    g.fillPath()

    // 2. 中景连绵三峰（柔润贝塞尔峰峦：西峰、主峰、东峰，石绿阳坡 + 花青峰顶 + 淡墨披麻皴）
    const peaks = [
      { leftX: x - 6, apexX: x + width * 0.24, apexY: y + height * 0.26, rightX: x + width * 0.52 },
      { leftX: x + width * 0.18, apexX: x + width * 0.52, apexY: y + height * 0.08, rightX: x + width * 0.86 },
      { leftX: x + width * 0.52, apexX: x + width * 0.78, apexY: y + height * 0.30, rightX: x + width + 10 }
    ]

    for (const pk of peaks) {
      const spanL = pk.apexX - pk.leftX
      const spanR = pk.rightX - pk.apexX
      const peakH = baseY - pk.apexY

      // 2.1 山体浅绛墨底
      g.fillStyle(TERRAIN_INK.inkWash, 0.20)
      g.beginPath()
      g.moveTo(pk.leftX, baseY)
      this.drawBezier(g, pk.leftX, baseY, pk.leftX + spanL * 0.38, baseY - peakH * 0.42, pk.apexX - spanL * 0.26, pk.apexY + peakH * 0.06, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX + spanR * 0.28, pk.apexY + peakH * 0.08, pk.rightX - spanR * 0.34, baseY - peakH * 0.36, pk.rightX, baseY)
      g.closePath()
      g.fillPath()

      // 2.2 阳坡（左侧）：温润石绿矿物晕染
      g.fillStyle(TERRAIN_INK.mountainGreen, 0.28)
      g.beginPath()
      g.moveTo(pk.leftX + spanL * 0.08, baseY)
      this.drawBezier(g, pk.leftX + spanL * 0.08, baseY, pk.leftX + spanL * 0.42, baseY - peakH * 0.44, pk.apexX - spanL * 0.22, pk.apexY + peakH * 0.08, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX - spanL * 0.06, pk.apexY + peakH * 0.42, pk.apexX - spanL * 0.22, baseY - peakH * 0.16, pk.apexX - spanL * 0.14, baseY)
      g.closePath()
      g.fillPath()

      // 2.3 峰头抹花青（清雅不过度）
      g.fillStyle(TERRAIN_INK.mountainBlue, 0.24)
      g.beginPath()
      g.moveTo(pk.apexX - spanL * 0.26, pk.apexY + peakH * 0.28)
      this.drawBezier(g, pk.apexX - spanL * 0.26, pk.apexY + peakH * 0.28, pk.apexX - spanL * 0.10, pk.apexY + peakH * 0.05, pk.apexX - 4, pk.apexY, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX + spanR * 0.14, pk.apexY + peakH * 0.06, pk.apexX + spanR * 0.24, pk.apexY + peakH * 0.22, pk.apexX + spanR * 0.28, pk.apexY + peakH * 0.30)
      g.closePath()
      g.fillPath()

      // 2.4 山脊骨线（淡焦墨柔和勾勒，收尾渐淡）
      g.lineStyle(1.3, TERRAIN_INK.inkLine, 0.38)
      g.beginPath()
      g.moveTo(pk.leftX + spanL * 0.12, baseY - peakH * 0.14)
      this.drawBezier(g, pk.leftX + spanL * 0.12, baseY - peakH * 0.14, pk.leftX + spanL * 0.45, baseY - peakH * 0.48, pk.apexX - spanL * 0.24, pk.apexY + peakH * 0.05, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX + spanR * 0.26, pk.apexY + peakH * 0.08, pk.rightX - spanR * 0.38, baseY - peakH * 0.40, pk.rightX - spanR * 0.12, baseY - peakH * 0.16)
      g.strokePath()

      // 2.5 披麻皴曲线（顺山势柔和下垂的细长墨笔，与 ProceduralCunfaPainter 笔意同源）
      g.lineStyle(1.0, TERRAIN_INK.inkLine, 0.28)
      for (let s = 1; s <= 4; s++) {
        const t = s / 5
        const sx = pk.apexX + spanR * (t * 0.46)
        const sy = pk.apexY + peakH * (0.14 + t * 0.28)
        g.beginPath()
        g.moveTo(sx, sy)
        this.drawBezier(g, sx, sy, sx + 5, sy + 9, sx + 10, sy + 16, sx + 13, Math.min(baseY - 4, sy + 24), 5)
        g.strokePath()
      }

      // 2.6 山脊点苔（米点皴意象，与森林同源笔触）
      g.fillStyle(TERRAIN_INK.forestDark, 0.42)
      for (let d = 0; d < 4; d++) {
        const dx = pk.apexX - spanL * 0.18 + rand() * (spanL * 0.34)
        const dy = pk.apexY + peakH * (0.18 + rand() * 0.26)
        g.fillEllipse(dx, dy, 4.2, 2.2)
      }
    }

    // 3. 宣纸暖色腰岚（与底纸同色系柔和遮罩，绝无生硬亮白块）
    g.fillStyle(TERRAIN_INK.paperMist, 0.56)
    g.fillEllipse(x + width * 0.32, baseY - height * 0.28, width * 0.30, 15)
    g.fillEllipse(x + width * 0.68, baseY - height * 0.30, width * 0.30, 15)
    g.fillStyle(TERRAIN_INK.paperMist, 0.46)
    g.fillEllipse(x + width * 0.50, baseY - 7, width * 0.58, 12)

    // 4. 西峰崖畔写意小苍松（与森林同款三层松云，透光统一）
    this.drawInkPine(g, peaks[0].apexX - 8, peaks[0].apexY + 18, 16, -5)

    // 5. 钤盖古朱砂小印「嶺」
    this.drawMiniSeal(x + width - 16, y + 18, '嶺')
  }

  /**
   * 河流：沧浪清溪 · 碧水连波（横竖同质：浅水花青 + 深泓黛青 + 暖赭沙洲 + 马远水波 + 断续墨岸芦荻）
   */
  private drawRiver(
    g: Phaser.GameObjects.Graphics,
    area: TerrainArea,
    _rand: () => number
  ): void {
    const { x, y, width, height } = area.area
    const isVertical = height >= width
    const steps = 16

    if (isVertical) {
      const dy = height / steps
      const leftBank: { x: number; y: number }[] = []
      const rightBank: { x: number; y: number }[] = []

      for (let i = 0; i <= steps; i++) {
        const cy = y + i * dy
        const wobble1 = Math.sin((cy - y) / 48) * 11 + Math.cos((cy - y) / 86) * 4
        const wobble2 = Math.sin((cy - y) / 52 + 1.1) * 10 + Math.cos((cy - y) / 92) * 5
        leftBank.push({ x: x + 8 + wobble1, y: cy })
        rightBank.push({ x: x + width - 8 + wobble2, y: cy })
      }

      // 0. 岸畔浅滩暖赭过渡晕（柔和衔接宣纸草地，消除硬切边）
      g.fillStyle(TERRAIN_INK.ochreWarm, 0.14)
      g.beginPath()
      g.moveTo(leftBank[0].x - 7, leftBank[0].y)
      for (let i = 1; i < leftBank.length; i++) g.lineTo(leftBank[i].x - 7, leftBank[i].y)
      for (let i = rightBank.length - 1; i >= 0; i--) g.lineTo(rightBank[i].x + 7, rightBank[i].y)
      g.closePath()
      g.fillPath()

      // 1. 清溪花青水体底层（轻透水墨感）
      g.fillStyle(TERRAIN_INK.waterShallow, 0.28)
      g.beginPath()
      g.moveTo(leftBank[0].x, leftBank[0].y)
      for (let i = 1; i < leftBank.length; i++) g.lineTo(leftBank[i].x, leftBank[i].y)
      for (let i = rightBank.length - 1; i >= 0; i--) g.lineTo(rightBank[i].x, rightBank[i].y)
      g.closePath()
      g.fillPath()

      // 2. 中泓深流黛青（柔和加深中心水道）
      g.fillStyle(TERRAIN_INK.waterDeep, 0.20)
      g.beginPath()
      g.moveTo(x + width * 0.34, y)
      for (let i = 1; i < leftBank.length; i++) {
        const cy = y + i * dy
        const wobble = Math.sin((cy - y) / 48) * 8
        g.lineTo(x + width * 0.34 + wobble, cy)
      }
      for (let i = rightBank.length - 1; i >= 0; i--) {
        const cy = y + i * dy
        const wobble = Math.sin((cy - y) / 48) * 8
        g.lineTo(x + width * 0.68 + wobble, cy)
      }
      g.closePath()
      g.fillPath()

      // 3. 岸边浅渚沙嘴（宣赭柔晕 + 淡墨卵石）
      const shoalY1 = y + height * 0.26
      g.fillStyle(TERRAIN_INK.sandShoal, 0.52)
      g.beginPath()
      g.moveTo(x + 4, shoalY1 - 20)
      this.drawBezier(g, x + 4, shoalY1 - 20, x + width * 0.30, shoalY1 - 7, x + width * 0.30, shoalY1 + 9, x + 4, shoalY1 + 22)
      g.closePath()
      g.fillPath()
      g.fillStyle(TERRAIN_INK.inkWash, 0.36)
      g.fillEllipse(x + width * 0.18, shoalY1, 3.6, 2.2)
      g.fillEllipse(x + width * 0.23, shoalY1 + 5, 2.8, 1.8)

      const shoalY2 = y + height * 0.74
      g.fillStyle(TERRAIN_INK.sandShoal, 0.52)
      g.beginPath()
      g.moveTo(x + width - 4, shoalY2 - 22)
      this.drawBezier(g, x + width - 4, shoalY2 - 22, x + width * 0.68, shoalY2 - 7, x + width * 0.70, shoalY2 + 11, x + width - 4, shoalY2 + 24)
      g.closePath()
      g.fillPath()
      g.fillStyle(TERRAIN_INK.inkWash, 0.36)
      g.fillEllipse(x + width * 0.78, shoalY2, 3.6, 2.2)

      // 4. 马远《水图》流动波纹（霜青柔波）
      g.lineStyle(1.2, TERRAIN_INK.waterRipple, 0.48)
      for (let i = 0; i < steps; i++) {
        const cy = y + i * dy + dy * 0.5
        const lx = leftBank[i].x + 12
        const rx = rightBank[i].x - 12
        if (rx > lx + 14) {
          g.beginPath()
          g.moveTo(lx, cy)
          this.drawBezier(g, lx, cy, lx + (rx - lx) * 0.35, cy - 3.5, lx + (rx - lx) * 0.65, cy + 3.5, rx, cy + 0.5)
          g.strokePath()
        }
      }

      // 5. 渚头淡石绿水草芦荻
      g.lineStyle(1.1, TERRAIN_INK.forestDark, 0.55)
      this.drawReedTest(g, x + width * 0.21, shoalY1 - 4)
      this.drawReedTest(g, x + width * 0.17, shoalY1 + 8)
      this.drawReedTest(g, x + width * 0.75, shoalY2 - 6)
      this.drawReedTest(g, x + width * 0.79, shoalY2 + 10)

      // 6. 岸边淡墨勾线
      g.lineStyle(1.1, TERRAIN_INK.inkLine, 0.28)
      g.beginPath()
      g.moveTo(leftBank[0].x, leftBank[0].y)
      for (let i = 1; i < leftBank.length; i++) g.lineTo(leftBank[i].x, leftBank[i].y)
      g.strokePath()
      g.beginPath()
      g.moveTo(rightBank[0].x, rightBank[0].y)
      for (let i = 1; i < rightBank.length; i++) g.lineTo(rightBank[i].x, rightBank[i].y)
      g.strokePath()

      this.riverTracks.push({ isVertical: true, x, y, width, height, bankA: leftBank, bankB: rightBank })
    } else {
      // 横向河流（与竖向河流完全一致的双层花青 + 岸畔浅滩 + 沙洲 + 曲波 + 墨岸芦苇）
      const dx = width / steps
      const topBank: { x: number; y: number }[] = []
      const bottomBank: { x: number; y: number }[] = []

      for (let i = 0; i <= steps; i++) {
        const cx = x + i * dx
        const wobble1 = Math.sin((cx - x) / 48) * 9 + Math.cos((cx - x) / 86) * 3.5
        const wobble2 = Math.sin((cx - x) / 52 + 1.1) * 8 + Math.cos((cx - x) / 92) * 4
        topBank.push({ x: cx, y: y + 8 + wobble1 })
        bottomBank.push({ x: cx, y: y + height - 8 + wobble2 })
      }

      // 0. 岸畔浅滩过渡晕
      g.fillStyle(TERRAIN_INK.ochreWarm, 0.14)
      g.beginPath()
      g.moveTo(topBank[0].x, topBank[0].y - 6)
      for (let i = 1; i < topBank.length; i++) g.lineTo(topBank[i].x, topBank[i].y - 6)
      for (let i = bottomBank.length - 1; i >= 0; i--) g.lineTo(bottomBank[i].x, bottomBank[i].y + 6)
      g.closePath()
      g.fillPath()

      // 1. 浅水花青底层
      g.fillStyle(TERRAIN_INK.waterShallow, 0.28)
      g.beginPath()
      g.moveTo(topBank[0].x, topBank[0].y)
      for (let i = 1; i < topBank.length; i++) g.lineTo(topBank[i].x, topBank[i].y)
      for (let i = bottomBank.length - 1; i >= 0; i--) g.lineTo(bottomBank[i].x, bottomBank[i].y)
      g.closePath()
      g.fillPath()

      // 2. 中泓深流黛青
      g.fillStyle(TERRAIN_INK.waterDeep, 0.20)
      g.beginPath()
      g.moveTo(x, y + height * 0.34)
      for (let i = 1; i < topBank.length; i++) {
        const cx = x + i * dx
        const wobble = Math.sin((cx - x) / 48) * 6
        g.lineTo(cx, y + height * 0.34 + wobble)
      }
      for (let i = bottomBank.length - 1; i >= 0; i--) {
        const cx = x + i * dx
        const wobble = Math.sin((cx - x) / 48) * 6
        g.lineTo(cx, y + height * 0.68 + wobble)
      }
      g.closePath()
      g.fillPath()

      // 3. 岸边沙洲 + 芦苇
      const shoalX = x + width * 0.32
      g.fillStyle(TERRAIN_INK.sandShoal, 0.50)
      g.fillEllipse(shoalX, y + 12, 34, 10)
      g.lineStyle(1.1, TERRAIN_INK.forestDark, 0.55)
      this.drawReedTest(g, shoalX - 4, y + 14)
      this.drawReedTest(g, shoalX + 6, y + 12)

      // 4. 霜青柔波
      g.lineStyle(1.2, TERRAIN_INK.waterRipple, 0.48)
      for (let i = 0; i < steps; i++) {
        const cx = x + i * dx + dx * 0.5
        const midY = (topBank[i].y + bottomBank[i].y) * 0.5
        g.beginPath()
        g.moveTo(cx - dx * 0.38, midY)
        this.drawBezier(g, cx - dx * 0.38, midY, cx - dx * 0.12, midY - 3, cx + dx * 0.14, midY + 3, cx + dx * 0.38, midY)
        g.strokePath()
      }

      // 5. 岸边淡墨勾线
      g.lineStyle(1.1, TERRAIN_INK.inkLine, 0.28)
      g.beginPath()
      g.moveTo(topBank[0].x, topBank[0].y)
      for (let i = 1; i < topBank.length; i++) g.lineTo(topBank[i].x, topBank[i].y)
      g.strokePath()
      g.beginPath()
      g.moveTo(bottomBank[0].x, bottomBank[0].y)
      for (let i = 1; i < bottomBank.length; i++) g.lineTo(bottomBank[i].x, bottomBank[i].y)
      g.strokePath()

      this.riverTracks.push({ isVertical: false, x, y, width, height, bankA: topBank, bankB: bottomBank })
    }

    // 古朱砂小印「川」
    this.drawMiniSeal(x + 16, y + 20, '川')
  }

  /**
   * 写意水墨苍松（山崖与森林共用同一套三层半透明松云笔法，保持全图画风完全统一）
   */
  private drawInkPine(
    g: Phaser.GameObjects.Graphics,
    baseX: number,
    baseY: number,
    treeH: number,
    leanX: number
  ): void {
    const topX = baseX + leanX
    const topY = baseY - treeH * 0.86

    // 脚下淡墨影
    g.fillStyle(TERRAIN_INK.inkWash, 0.14)
    g.fillEllipse(baseX, baseY + 1, 14, 4.5)

    // 虬曲焦赭松干
    g.lineStyle(2.2, TERRAIN_INK.forestTrunk, 0.72)
    g.beginPath()
    g.moveTo(baseX, baseY)
    this.drawBezier(
      g,
      baseX, baseY,
      baseX + leanX * 0.25, baseY - treeH * 0.32,
      baseX + leanX * 0.85, baseY - treeH * 0.62,
      topX, topY,
      6
    )
    g.strokePath()

    // 三层轻透松云叠盖（alpha 0.46~0.62，透出宣纸质感，绝非厚重黑球）
    const crownW = Math.max(18, treeH * 0.92)
    g.fillStyle(TERRAIN_INK.forestDark, 0.56)
    g.fillEllipse(topX + 2, topY + 2.5, crownW, crownW * 0.42)
    g.fillStyle(TERRAIN_INK.forestMid, 0.58)
    g.fillEllipse(topX - 1.5, topY - 2, crownW * 1.06, crownW * 0.44)
    g.fillStyle(TERRAIN_INK.forestLight, 0.50)
    g.fillEllipse(topX - 2, topY - 5, crownW * 0.68, crownW * 0.28)

    // 疏朗点苔松针（米点法）
    g.fillStyle(TERRAIN_INK.inkLine, 0.42)
    g.fillEllipse(topX - crownW * 0.34, topY + 3, 3.2, 1.8)
    g.fillEllipse(topX + crownW * 0.32, topY + 2, 3.2, 1.8)
  }

  /**
   * 绘制芦苇
   */
  private drawReedTest(g: Phaser.GameObjects.Graphics, rx: number, ry: number): void {
    g.beginPath()
    g.moveTo(rx, ry)
    g.lineTo(rx - 3.5, ry - 11)
    g.moveTo(rx + 2, ry)
    g.lineTo(rx + 1, ry - 14)
    g.moveTo(rx + 4, ry)
    g.lineTo(rx + 6.5, ry - 9)
    g.strokePath()
  }

  /**
   * 森林：万壑古松 · 幽篁修竹（疏密聚散 + 轻透石绿松云 + 宣纸轻霭，与山河完全同源）
   */
  private drawForest(
    g: Phaser.GameObjects.Graphics,
    area: TerrainArea,
    rand: () => number
  ): void {
    const { x, y, width, height } = area.area

    // 1. 林下淡苔 + 暖赭坡地交融底晕（无方框，与山麓/河滩同款柔晕）
    g.fillStyle(TERRAIN_INK.ochreWarm, 0.12)
    g.fillEllipse(x + width * 0.50, y + height * 0.58, width * 0.96, height * 0.72)
    g.fillStyle(TERRAIN_INK.forestMoss, 0.16)
    for (let p = 0; p < 4; p++) {
      const cx = x + width * (0.22 + p * 0.19) + (rand() - 0.5) * 14
      const cy = y + height * 0.54 + (rand() - 0.5) * 18
      g.fillEllipse(cx, cy, width * 0.26 + rand() * 14, height * 0.34 + rand() * 10)
    }

    // 2. 疏密错落的松林与墨竹（降低网格排列感，按 y 序从后往前绘制）
    const treeCols = Math.max(2, Math.floor(width / 54))
    const treeRows = Math.max(2, Math.floor(height / 48))
    const trees: Array<{ bx: number; by: number; h: number; lean: number; isBamboo: boolean }> = []

    for (let r = 0; r < treeRows; r++) {
      for (let c = 0; c < treeCols; c++) {
        // 留白约 15% 形成自然林间空隙
        if (rand() < 0.14 && treeCols * treeRows > 4) continue
        const bx = x + 18 + (c + 0.5) * ((width - 36) / treeCols) + (rand() - 0.5) * 18
        const by = y + 24 + (r + 0.5) * ((height - 38) / treeRows) + (rand() - 0.5) * 14
        trees.push({
          bx,
          by,
          h: 22 + rand() * 11,
          lean: (rand() - 0.5) * 9,
          isBamboo: rand() < 0.26
        })
      }
    }
    trees.sort((a, b) => a.by - b.by)

    for (const tr of trees) {
      if (!tr.isBamboo) {
        this.drawInkPine(g, tr.bx, tr.by, tr.h, tr.lean)
      } else {
        // 幽篁修竹（清雅瘦劲，轻透不过黑）
        g.lineStyle(1.3, TERRAIN_INK.forestDark, 0.65)
        g.beginPath()
        g.moveTo(tr.bx, tr.by)
        g.lineTo(tr.bx + 1.5, tr.by - tr.h * 0.5)
        g.lineTo(tr.bx + 0.5, tr.by - tr.h * 0.92)
        g.strokePath()

        g.fillStyle(TERRAIN_INK.inkLine, 0.55)
        g.fillRect(tr.bx - 1.2, tr.by - tr.h * 0.45, 3.5, 1.1)
        g.fillRect(tr.bx - 1.2, tr.by - tr.h * 0.74, 3.5, 1.1)

        g.fillStyle(TERRAIN_INK.forestMid, 0.62)
        const leafY = tr.by - tr.h * 0.88
        g.fillTriangle(tr.bx + 1, leafY, tr.bx - 7.5, leafY - 3.5, tr.bx - 4.5, leafY - 1.5)
        g.fillTriangle(tr.bx + 1, leafY, tr.bx + 8.5, leafY - 3, tr.bx + 5.5, leafY - 1)
        g.fillTriangle(tr.bx + 1, leafY - 2.5, tr.bx, leafY - 9, tr.bx + 2, leafY - 7)
      }
    }

    // 3. 宣纸暖色林下轻霭（与山岚同色系，自然融纸）
    const mistY = y + height * 0.76
    g.fillStyle(TERRAIN_INK.paperMist, 0.48)
    g.fillEllipse(x + width * 0.36, mistY, width * 0.46, 12)
    g.fillEllipse(x + width * 0.68, mistY + 3, width * 0.42, 11)

    // 古朱砂小印「林」
    this.drawMiniSeal(x + width - 16, y + 18, '林')
  }

  /**
   * 沼泽：有机无框墨青浅滩晕染 + 淡墨水纹与枯芦（彻底移除旧版圆角矩形硬框）
   */
  private drawSwamp(
    g: Phaser.GameObjects.Graphics,
    area: TerrainArea,
    _rand: () => number
  ): void {
    const { x, y, width, height } = area.area

    g.fillStyle(TERRAIN_INK.ochreWarm, 0.16)
    g.fillEllipse(x + width * 0.50, y + height * 0.52, width * 0.94, height * 0.80)

    g.fillStyle(TERRAIN_INK.mountainFar, 0.24)
    g.fillEllipse(x + width * 0.40, y + height * 0.44, width * 0.46, height * 0.34)
    g.fillEllipse(x + width * 0.68, y + height * 0.64, width * 0.40, height * 0.30)

    g.lineStyle(1.1, TERRAIN_INK.waterRipple, 0.40)
    g.strokeEllipse(x + width * 0.42, y + height * 0.45, width * 0.26, height * 0.14)
    g.strokeEllipse(x + width * 0.66, y + height * 0.64, width * 0.22, height * 0.12)

    g.lineStyle(1.1, TERRAIN_INK.forestTrunk, 0.52)
    this.drawReedTest(g, x + width * 0.26, y + height * 0.56)
    this.drawReedTest(g, x + width * 0.76, y + height * 0.48)

    this.drawMiniSeal(x + 16, y + 18, '澤')
  }

  /**
   * 其余地形兜底
   */
  private drawGenericWash(g: Phaser.GameObjects.Graphics, area: TerrainArea): void {
    const { x, y, width, height } = area.area
    const config = getTerrainConfig(area.type)

    g.fillStyle(config.color, 0.14)
    g.fillEllipse(x + width * 0.5, y + height * 0.5, width * 0.92, height * 0.82)
  }

  /**
   * 地形鉴藏印（宋画留白原则：战场地形已具象清晰，常态不额外盖散落红方印，避免视觉琐碎）
   */
  private drawMiniSeal(_x: number, _y: number, _char: string): void {
    // intentionally blank to keep battlefield clean and uncluttered
  }

  /**
   * 确定性伪随机（LCG）
   */
  private makeRand(seed: number): () => number {
    let s = seed >>> 0 || 1
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 4294967296
    }
  }

  /**
   * 渲染地形网格（调试）
   */
  renderDebugGrid(mapWidth: number, mapHeight: number): void {
    for (let row = 0; row <= mapHeight; row++) {
      const line = this.scene.add.line(
        0, row * this.tileSize,
        0, 0,
        mapWidth * this.tileSize, 0,
        InkColor.inkFaint
      )
      line.setAlpha(0.3)
      line.setDepth(100)
      this.terrainGroup.add(line)
    }

    for (let col = 0; col <= mapWidth; col++) {
      const line = this.scene.add.line(
        col * this.tileSize, 0,
        0, 0,
        0, mapHeight * this.tileSize,
        InkColor.inkFaint
      )
      line.setAlpha(0.3)
      line.setDepth(100)
      this.terrainGroup.add(line)
    }
  }

  /**
   * 高亮特定地形区域
   */
  highlightTerrainArea(x: number, y: number, _terrainType: TerrainType): Phaser.GameObjects.Rectangle {
    const highlight = this.scene.add.rectangle(
      x + this.tileSize / 2,
      y + this.tileSize / 2,
      this.tileSize,
      this.tileSize,
      InkColor.cinnabar,
      0.12
    )

    highlight.setStrokeStyle(2, InkColor.cinnabar)
    highlight.setDepth(1)
    return highlight
  }

  /**
   * 启动河流动态流动波纹层（位于河床 depth 1 之上、道路木栈道 depth 3~4 之下）
   */
  private startRiverFlowAnimation(): void {
    this.stopRiverFlowAnimation()
    this.riverFlowGfx = this.scene.add.graphics()
    this.riverFlowGfx.setDepth(2)
    this.drawRiverFlowFrame()

    this.onRiverUpdate = (_time: number, delta: number) => {
      if (!this.riverFlowGfx || !this.riverFlowGfx.scene) return
      this.riverFlowPhase = (this.riverFlowPhase + Math.min(60, Math.max(8, delta)) * 0.00018) % 1
      this.drawRiverFlowFrame()
    }
    this.scene.events?.on('update', this.onRiverUpdate)
  }

  private stopRiverFlowAnimation(): void {
    if (this.onRiverUpdate && this.scene?.events) {
      this.scene.events.off('update', this.onRiverUpdate)
      this.onRiverUpdate = undefined
    }
    if (this.riverFlowGfx && this.riverFlowGfx.scene) {
      this.riverFlowGfx.destroy()
    }
    this.riverFlowGfx = null
  }

  /**
   * 绘制单帧顺流霜青柔波与宣纸微光流线（首尾平滑淡入淡出）
   */
  private drawRiverFlowFrame(): void {
    const g = this.riverFlowGfx
    if (!g || !g.scene) return
    g.clear()

    const phase = this.riverFlowPhase
    const sampleBank = (bank: Array<{ x: number; y: number }>, t: number): { x: number; y: number } => {
      const clamped = Math.max(0, Math.min(1, t))
      const idxF = clamped * (bank.length - 1)
      const i0 = Math.floor(idxF)
      const i1 = Math.min(bank.length - 1, i0 + 1)
      const f = idxF - i0
      return {
        x: bank[i0].x + (bank[i1].x - bank[i0].x) * f,
        y: bank[i0].y + (bank[i1].y - bank[i0].y) * f
      }
    }

    for (const track of this.riverTracks) {
      const rippleCount = 10
      for (let i = 0; i < rippleCount; i++) {
        const t = (i / rippleCount + phase) % 1
        // 两端渐隐，杜绝河头河尾突兀跳现
        const edgeFade = Math.sin(t * Math.PI)
        const pA = sampleBank(track.bankA, t)
        const pB = sampleBank(track.bankB, t)

        if (track.isVertical) {
          const span = pB.x - pA.x
          if (span < 20) continue
          const lx = pA.x + span * 0.16
          const rx = pB.x - span * 0.16
          const cy = pA.y
          const sway = Math.sin(t * Math.PI * 6 + phase * Math.PI * 2) * 2.5

          // 霜青流水波
          g.lineStyle(1.3, TERRAIN_INK.waterRipple, 0.45 * edgeFade)
          g.beginPath()
          g.moveTo(lx, cy)
          this.drawBezier(g, lx, cy, lx + (rx - lx) * 0.35, cy - 3 + sway, lx + (rx - lx) * 0.65, cy + 3 - sway, rx, cy, 5)
          g.strokePath()

          // 宣纸微光细流丝（居中顺流而下）
          const mx = (pA.x + pB.x) * 0.5 + (i % 2 === 0 ? -span * 0.12 : span * 0.12)
          g.lineStyle(1.1, TERRAIN_INK.paperMist, 0.36 * edgeFade)
          g.lineBetween(mx, cy - 7, mx + sway * 0.6, cy + 9)
        } else {
          const span = pB.y - pA.y
          if (span < 18) continue
          const cx = pA.x
          const ty = pA.y + span * 0.22
          const by = pB.y - span * 0.22
          const my = (ty + by) * 0.5 + (i % 2 === 0 ? -span * 0.14 : span * 0.14)
          const sway = Math.sin(t * Math.PI * 6 + phase * Math.PI * 2) * 2.2

          g.lineStyle(1.3, TERRAIN_INK.waterRipple, 0.45 * edgeFade)
          g.beginPath()
          g.moveTo(cx - 12, my)
          this.drawBezier(g, cx - 12, my, cx - 4, my - 2.5 + sway, cx + 4, my + 2.5 - sway, cx + 12, my, 5)
          g.strokePath()

          g.lineStyle(1.1, TERRAIN_INK.paperMist, 0.36 * edgeFade)
          g.lineBetween(cx - 8, (pA.y + pB.y) * 0.5, cx + 10, (pA.y + pB.y) * 0.5 + sway * 0.4)
        }
      }
    }
  }

  /**
   * 清除所有地形与动态流水
   */
  clear(): void {
    this.stopRiverFlowAnimation()
    this.riverTracks = []
    this.terrainGroup.clear(true, true)
  }

  /**
   * 获取地形组
   */
  getTerrainGroup(): Phaser.GameObjects.Group {
    return this.terrainGroup
  }

  /**
   * 设置tile尺寸
   */
  setTileSize(size: number): void {
    this.tileSize = size
  }

  /**
   * 获取tile尺寸
   */
  getTileSize(): number {
    return this.tileSize
  }

  /**
   * 辅助绘制三次贝塞尔曲线段（采样转为折线点，兼容 Phaser Graphics）
   */
  private drawBezier(
    g: Phaser.GameObjects.Graphics,
    p0x: number,
    p0y: number,
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    p1x: number,
    p1y: number,
    steps: number = 8
  ): void {
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const inv = 1 - t
      const cx = inv * inv * inv * p0x + 3 * inv * inv * t * cp1x + 3 * inv * t * t * cp2x + t * t * t * p1x
      const cy = inv * inv * inv * p0y + 3 * inv * inv * t * cp1y + 3 * inv * t * t * cp2y + t * t * t * p1y
      g.lineTo(cx, cy)
    }
  }
}
