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
  private skyGeeseGfx: Phaser.GameObjects.Graphics | null = null
  private skyGeesePhase: number = 0
  private onGeeseUpdate?: (_time: number, delta: number) => void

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

    // 宋画长卷边角轻雅润色（远空墨雁 + 留白边隅淡霭枯苇，低对比绝不抢夺战局焦点）
    this.renderScrollMarginAccents(areas)
    if (typeof this.scene?.add?.graphics === 'function') {
      this.startSkyGeeseAnimation()
    }

    if (this.riverTracks.length > 0 && typeof this.scene?.add?.graphics === 'function') {
      this.startRiverFlowAnimation()
    }
  }

  /**
   * 绘制战术可布阵校场角标（自动避让江河水域并沿河岸拆分，绝不让界桩与格点压在青绿河道之上）
   */
  renderDeployableZones(
    areas: Array<{ x: number; y: number; width: number; height: number }>,
    terrainAreas?: TerrainArea[]
  ): void {
    if (!areas || areas.length === 0 || typeof this.scene?.add?.graphics !== 'function') return
    const g = this.scene.add.graphics()
    g.setDepth(2)

    const rivers = (terrainAreas ?? []).filter(t => t.type === 'river').map(t => t.area)
    const clippedAreas = this.clipZonesAroundRivers(areas, rivers)

    const isInsideRiver = (px: number, py: number): boolean => {
      for (const rv of rivers) {
        if (px >= rv.x - 4 && px <= rv.x + rv.width + 4 && py >= rv.y - 4 && py <= rv.y + rv.height + 4) {
          return true
        }
      }
      return false
    }

    for (const r of clippedAreas) {
      if (r.width < 32 || r.height < 32) continue

      // 极淡暖青石演武场底色（与宣纸微差，自然托出“可落子”空间感）
      g.fillStyle(0xb9ad94, 0.12)
      g.fillRoundedRect(r.x + 2, r.y + 2, r.width - 4, r.height - 4, 6)

      // 极轻内部虚点矩阵（暗示 40px 落子格位，严格跳过河道）
      g.fillStyle(0x6d614e, 0.17)
      const startX = Math.ceil((r.x + 20) / 40) * 40 - 20
      const startY = Math.ceil((r.y + 20) / 40) * 40 - 20
      for (let gx = startX; gx < r.x + r.width - 8; gx += 40) {
        for (let gy = startY; gy < r.y + r.height - 8; gy += 40) {
          if (gx < r.x + 8 || gy < r.y + 8 || isInsideRiver(gx, gy)) continue
          g.fillCircle(gx, gy, 1.25)
        }
      }

      // 四角宋代画卷界尺角标（L 形焦墨折角）
      const corner = Math.min(11, Math.floor(Math.min(r.width, r.height) * 0.25))
      g.lineStyle(1.35, 0x625544, 0.40)
      // 左上
      g.lineBetween(r.x + 2, r.y + 2 + corner, r.x + 2, r.y + 2)
      g.lineBetween(r.x + 2, r.y + 2, r.x + 2 + corner, r.y + 2)
      // 右上
      g.lineBetween(r.x + r.width - 2 - corner, r.y + 2, r.x + r.width - 2, r.y + 2)
      g.lineBetween(r.x + r.width - 2, r.y + 2, r.x + r.width - 2, r.y + 2 + corner)
      // 左下
      g.lineBetween(r.x + 2, r.y + r.height - 2 - corner, r.x + 2, r.y + r.height - 2)
      g.lineBetween(r.x + 2, r.y + r.height - 2, r.x + 2 + corner, r.y + r.height - 2)
      // 右下
      g.lineBetween(r.x + r.width - 2 - corner, r.y + r.height - 2, r.x + r.width - 2, r.y + r.height - 2)
      g.lineBetween(r.x + r.width - 2, r.y + r.height - 2, r.x + r.width - 2, r.y + r.height - 2 - corner)
    }

    this.terrainGroup.add(g)
  }

  /**
   * 按河道矩形裁剪校场矩形（沿河岸拆分为两岸独立校场，保留 6px 岸线呼吸留白）
   */
  private clipZonesAroundRivers(
    areas: Array<{ x: number; y: number; width: number; height: number }>,
    rivers: Array<{ x: number; y: number; width: number; height: number }>
  ): Array<{ x: number; y: number; width: number; height: number }> {
    if (rivers.length === 0) return areas
    let current = areas.map(a => ({ ...a }))
    const margin = 6

    for (const rv of rivers) {
      const rx0 = rv.x - margin
      const rx1 = rv.x + rv.width + margin
      const ry0 = rv.y - margin
      const ry1 = rv.y + rv.height + margin
      const isVerticalRiver = rv.height >= rv.width
      const next: Array<{ x: number; y: number; width: number; height: number }> = []

      for (const a of current) {
        const ax0 = a.x
        const ax1 = a.x + a.width
        const ay0 = a.y
        const ay1 = a.y + a.height
        const intersects = ax0 < rx1 && ax1 > rx0 && ay0 < ry1 && ay1 > ry0
        if (!intersects) {
          next.push(a)
          continue
        }
        if (isVerticalRiver) {
          if (rx0 - ax0 >= 36) {
            next.push({ x: ax0, y: ay0, width: rx0 - ax0, height: a.height })
          }
          if (ax1 - rx1 >= 36) {
            next.push({ x: rx1, y: ay0, width: ax1 - rx1, height: a.height })
          }
        } else {
          if (ry0 - ay0 >= 36) {
            next.push({ x: ax0, y: ay0, width: a.width, height: ry0 - ay0 })
          }
          if (ay1 - ry1 >= 36) {
            next.push({ x: ax0, y: ry1, width: a.width, height: ay1 - ry1 })
          }
        }
      }
      current = next
    }
    return current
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
   * 山地：宋代浅绛青绿连绵群峦（自然起伏主副峰 + 披麻皴 + 宣纸渐消云岚 + 崖松亭影，彻底去平底截断与白椭圆）
   */
  private drawMountains(
    g: Phaser.GameObjects.Graphics,
    area: TerrainArea,
    rand: () => number
  ): void {
    const { x, y, width, height } = area.area
    const baseY = y + height

    // 0. 山麓暖赭浅绛柔晕（三层递减扩展，让山脚如水墨晕散入宣纸）
    g.fillStyle(TERRAIN_INK.ochreWarm, 0.09)
    g.fillEllipse(x + width * 0.5, baseY - height * 0.08, width * 1.18, height * 0.44)
    g.fillStyle(TERRAIN_INK.ochreWarm, 0.13)
    g.fillEllipse(x + width * 0.48, baseY - height * 0.14, width * 0.96, height * 0.30)

    // 1. 远岫层（极淡青灰远山，高低错落、非对称自然起伏）
    g.fillStyle(TERRAIN_INK.mountainFar, 0.17)
    g.beginPath()
    g.moveTo(x - 18, baseY - 2)
    this.drawBezier(g, x - 18, baseY - 2, x + width * 0.08, y + height * 0.48, x + width * 0.19, y + height * 0.22, x + width * 0.33, y + height * 0.30)
    this.drawBezier(g, x + width * 0.33, y + height * 0.30, x + width * 0.46, y + height * 0.38, x + width * 0.59, y + height * 0.10, x + width * 0.74, y + height * 0.24)
    this.drawBezier(g, x + width * 0.74, y + height * 0.24, x + width * 0.88, y + height * 0.38, x + width + 6, y + height * 0.74, x + width + 20, baseY - 2)
    g.closePath()
    g.fillPath()

    // 2. 中景非对称连绵四峰（前疏后密，石绿阳坡 + 黛青阴坡 + 披麻皴法）
    const peaks = [
      { leftX: x - 10, apexX: x + width * 0.19, apexY: y + height * 0.32, rightX: x + width * 0.42, baseOffset: -3 },
      { leftX: x + width * 0.16, apexX: x + width * 0.47, apexY: y + height * 0.05, rightX: x + width * 0.78, baseOffset: 0 },
      { leftX: x + width * 0.48, apexX: x + width * 0.73, apexY: y + height * 0.20, rightX: x + width * 0.98, baseOffset: -2 },
      { leftX: x + width * 0.70, apexX: x + width * 0.89, apexY: y + height * 0.42, rightX: x + width + 14, baseOffset: -5 }
    ]

    for (let idx = 0; idx < peaks.length; idx++) {
      const pk = peaks[idx]
      const pkBaseY = baseY + pk.baseOffset
      const spanL = pk.apexX - pk.leftX
      const spanR = pk.rightX - pk.apexX
      const peakH = Math.max(24, pkBaseY - pk.apexY)
      const isMain = idx === 1

      // 2.1 山体主墨形（底边微拱下沉，避免僵直水平切线）
      g.fillStyle(TERRAIN_INK.inkWash, isMain ? 0.26 : 0.20)
      g.beginPath()
      g.moveTo(pk.leftX, pkBaseY)
      this.drawBezier(g, pk.leftX, pkBaseY, pk.leftX + spanL * 0.32, pkBaseY - peakH * 0.36, pk.apexX - spanL * 0.28, pk.apexY + peakH * 0.12, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX + spanR * 0.24, pk.apexY + peakH * 0.09, pk.rightX - spanR * 0.32, pkBaseY - peakH * 0.32, pk.rightX, pkBaseY)
      this.drawBezier(g, pk.rightX, pkBaseY, pk.apexX + spanR * 0.35, pkBaseY + 5, pk.apexX - spanL * 0.35, pkBaseY + 5, pk.leftX, pkBaseY, 6)
      g.closePath()
      g.fillPath()

      // 2.2 阳坡（左侧）：温润石绿矿物晕染
      g.fillStyle(TERRAIN_INK.mountainGreen, isMain ? 0.34 : 0.26)
      g.beginPath()
      g.moveTo(pk.leftX + spanL * 0.08, pkBaseY)
      this.drawBezier(g, pk.leftX + spanL * 0.08, pkBaseY, pk.leftX + spanL * 0.38, pkBaseY - peakH * 0.42, pk.apexX - spanL * 0.22, pk.apexY + peakH * 0.10, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX - spanL * 0.04, pk.apexY + peakH * 0.40, pk.apexX - spanL * 0.20, pkBaseY - peakH * 0.14, pk.apexX - spanL * 0.12, pkBaseY)
      g.closePath()
      g.fillPath()

      // 2.3 峰头染花青（宋画石青点顶）
      g.fillStyle(TERRAIN_INK.mountainBlue, isMain ? 0.30 : 0.22)
      g.beginPath()
      g.moveTo(pk.apexX - spanL * 0.28, pk.apexY + peakH * 0.30)
      this.drawBezier(g, pk.apexX - spanL * 0.28, pk.apexY + peakH * 0.30, pk.apexX - spanL * 0.11, pk.apexY + peakH * 0.05, pk.apexX - 3, pk.apexY, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX + spanR * 0.15, pk.apexY + peakH * 0.06, pk.apexX + spanR * 0.26, pk.apexY + peakH * 0.22, pk.apexX + spanR * 0.30, pk.apexY + peakH * 0.32)
      g.closePath()
      g.fillPath()

      // 2.4 焦墨折带山脊骨线（起笔重、收笔淡）
      g.lineStyle(isMain ? 1.6 : 1.25, TERRAIN_INK.inkLine, isMain ? 0.52 : 0.38)
      g.beginPath()
      g.moveTo(pk.leftX + spanL * 0.12, pkBaseY - peakH * 0.16)
      this.drawBezier(g, pk.leftX + spanL * 0.12, pkBaseY - peakH * 0.16, pk.leftX + spanL * 0.42, pkBaseY - peakH * 0.46, pk.apexX - spanL * 0.24, pk.apexY + peakH * 0.06, pk.apexX, pk.apexY)
      this.drawBezier(g, pk.apexX, pk.apexY, pk.apexX + spanR * 0.24, pk.apexY + peakH * 0.08, pk.rightX - spanR * 0.36, pkBaseY - peakH * 0.38, pk.rightX - spanR * 0.12, pkBaseY - peakH * 0.16)
      g.strokePath()

      // 2.5 顺势披麻皴长笔（阴坡明暗肌理，模拟董源/巨然山石笔意）
      const strokeCount = isMain ? 6 : 4
      for (let s = 1; s <= strokeCount; s++) {
        const t = s / (strokeCount + 1)
        const sx = pk.apexX + spanR * (t * 0.50) - 4
        const sy = pk.apexY + peakH * (0.12 + t * 0.32)
        g.lineStyle(s % 2 === 0 ? 0.9 : 1.15, TERRAIN_INK.inkLine, 0.24 + (1 - t) * 0.16)
        g.beginPath()
        g.moveTo(sx, sy)
        this.drawBezier(g, sx, sy, sx + 4, sy + 10, sx + 9, sy + 18, sx + 12, Math.min(pkBaseY - 6, sy + 28), 5)
        g.strokePath()
      }

      // 2.6 山脊米点皴点苔（疏密聚散）
      g.fillStyle(TERRAIN_INK.forestDark, 0.46)
      for (let d = 0; d < 5; d++) {
        const dx = pk.apexX - spanL * 0.20 + rand() * (spanL * 0.36)
        const dy = pk.apexY + peakH * (0.14 + rand() * 0.30)
        g.fillEllipse(dx, dy, 4.8 + rand() * 2, 2.2)
      }
    }

    // 3. 羽化山脚微霭（多层极薄渐变云带替代硬白椭圆，自然消除底边接缝）
    for (let m = 0; m < 5; m++) {
      const mx = x + width * (0.12 + m * 0.19) + (rand() - 0.5) * 18
      const my = baseY - 2 + (m % 2 === 0 ? -4 : 1)
      g.fillStyle(TERRAIN_INK.paperMist, 0.22)
      g.fillEllipse(mx, my, width * 0.34, 18)
      g.fillStyle(TERRAIN_INK.paperMist, 0.36)
      g.fillEllipse(mx, my + 3, width * 0.24, 10)
    }

    // 4. 崖畔迎客苍松 + 东肩微缩飞檐古亭剪影
    this.drawInkPine(g, peaks[0].apexX - 4, peaks[0].apexY + 20, 20, -6)
    this.drawInkPine(g, peaks[2].apexX + 12, peaks[2].apexY + 22, 16, 5)
    // 主峰东肩飞檐亭影（增添宋画山水游目骋怀之趣）
    const pavX = Math.round(peaks[1].apexX + (peaks[1].rightX - peaks[1].apexX) * 0.34)
    const pavY = Math.round(peaks[1].apexY + (baseY - peaks[1].apexY) * 0.34)
    g.lineStyle(1.1, TERRAIN_INK.inkLine, 0.52)
    g.lineBetween(pavX - 4, pavY, pavX - 4, pavY - 7)
    g.lineBetween(pavX + 4, pavY, pavX + 4, pavY - 7)
    g.fillStyle(TERRAIN_INK.inkLine, 0.58)
    g.beginPath()
    g.moveTo(pavX - 9, pavY - 7)
    g.lineTo(pavX, pavY - 13)
    g.lineTo(pavX + 9, pavY - 7)
    g.closePath()
    g.fillPath()

    // 5. 钤盖古朱砂小印「嶺」
    this.drawMiniSeal(x + width - 16, y + 18, '嶺')
  }

  /**
   * 河流：沧浪清溪 · 碧水连波（横竖同质 + 河头河尾羽化入雾消隐，彻底消除悬空一刀切）
   */
  private drawRiver(
    g: Phaser.GameObjects.Graphics,
    area: TerrainArea,
    rand: () => number
  ): void {
    const { x, y, width, height } = area.area
    const isVertical = height >= width
    const steps = 18

    if (isVertical) {
      const dy = height / steps
      const leftBank: { x: number; y: number }[] = []
      const rightBank: { x: number; y: number }[] = []

      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const cy = y + i * dy
        // 两端如不在画幅边缘则自然微收宽，如溪流隐入山岚
        const pinchTop = y > 8 && t < 0.14 ? (1 - t / 0.14) * 14 : 0
        const pinchBot = y + height < 712 && t > 0.86 ? ((t - 0.86) / 0.14) * 14 : 0
        const pinch = pinchTop + pinchBot
        const wobble1 = Math.sin((cy - y) / 48) * 11 + Math.cos((cy - y) / 86) * 4
        const wobble2 = Math.sin((cy - y) / 52 + 1.1) * 10 + Math.cos((cy - y) / 92) * 5
        leftBank.push({ x: x + 8 + wobble1 + pinch, y: cy })
        rightBank.push({ x: x + width - 8 + wobble2 - pinch, y: cy })
      }

      // 0. 岸畔浅滩暖赭过渡晕（柔和衔接宣纸草地）
      g.fillStyle(TERRAIN_INK.ochreWarm, 0.16)
      g.beginPath()
      g.moveTo(leftBank[0].x - 9, leftBank[0].y)
      for (let i = 1; i < leftBank.length; i++) g.lineTo(leftBank[i].x - 9, leftBank[i].y)
      for (let i = rightBank.length - 1; i >= 0; i--) g.lineTo(rightBank[i].x + 9, rightBank[i].y)
      g.closePath()
      g.fillPath()

      // 1. 清溪花青水体底层
      g.fillStyle(TERRAIN_INK.waterShallow, 0.32)
      g.beginPath()
      g.moveTo(leftBank[0].x, leftBank[0].y)
      for (let i = 1; i < leftBank.length; i++) g.lineTo(leftBank[i].x, leftBank[i].y)
      for (let i = rightBank.length - 1; i >= 0; i--) g.lineTo(rightBank[i].x, rightBank[i].y)
      g.closePath()
      g.fillPath()

      // 2. 中泓深流黛青
      g.fillStyle(TERRAIN_INK.waterDeep, 0.24)
      g.beginPath()
      for (let i = 0; i < leftBank.length; i++) {
        const lx = leftBank[i].x + (rightBank[i].x - leftBank[i].x) * 0.28
        if (i === 0) g.moveTo(lx, leftBank[i].y)
        else g.lineTo(lx, leftBank[i].y)
      }
      for (let i = rightBank.length - 1; i >= 0; i--) {
        const rx = leftBank[i].x + (rightBank[i].x - leftBank[i].x) * 0.72
        g.lineTo(rx, rightBank[i].y)
      }
      g.closePath()
      g.fillPath()

      // 3. 岸边浅渚沙嘴 + 鹅卵石点缀
      const shoalY1 = y + height * 0.28
      g.fillStyle(TERRAIN_INK.sandShoal, 0.56)
      g.beginPath()
      g.moveTo(x + 4, shoalY1 - 22)
      this.drawBezier(g, x + 4, shoalY1 - 22, x + width * 0.32, shoalY1 - 8, x + width * 0.32, shoalY1 + 10, x + 4, shoalY1 + 24)
      g.closePath()
      g.fillPath()
      g.fillStyle(TERRAIN_INK.inkWash, 0.42)
      g.fillEllipse(x + width * 0.17, shoalY1 - 2, 4.6, 2.8)
      g.fillEllipse(x + width * 0.24, shoalY1 + 5, 3.2, 2.0)

      const shoalY2 = y + height * 0.74
      g.fillStyle(TERRAIN_INK.sandShoal, 0.56)
      g.beginPath()
      g.moveTo(x + width - 4, shoalY2 - 24)
      this.drawBezier(g, x + width - 4, shoalY2 - 24, x + width * 0.66, shoalY2 - 8, x + width * 0.68, shoalY2 + 12, x + width - 4, shoalY2 + 26)
      g.closePath()
      g.fillPath()
      g.fillStyle(TERRAIN_INK.inkWash, 0.42)
      g.fillEllipse(x + width * 0.79, shoalY2, 4.6, 2.8)
      g.fillEllipse(x + width * 0.74, shoalY2 + 8, 3.2, 2.0)

      // 岸边错落小苔石
      for (let k = 2; k < steps - 2; k += 3) {
        const useLeft = k % 2 === 0
        const bx = useLeft ? leftBank[k].x - 3 : rightBank[k].x + 3
        const by = leftBank[k].y + (rand() - 0.5) * 10
        g.fillStyle(TERRAIN_INK.inkWash, 0.30)
        g.fillEllipse(bx, by, 7 + rand() * 4, 4 + rand() * 2)
        g.fillStyle(TERRAIN_INK.forestMoss, 0.34)
        g.fillEllipse(bx - 1, by - 1, 4.5, 2.2)
      }

      // 4. 马远《水图》流动波纹
      g.lineStyle(1.2, TERRAIN_INK.waterRipple, 0.48)
      for (let i = 1; i < steps - 1; i++) {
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
      g.lineStyle(1.2, TERRAIN_INK.forestDark, 0.60)
      this.drawReedTest(g, x + width * 0.20, shoalY1 - 4)
      this.drawReedTest(g, x + width * 0.16, shoalY1 + 9)
      this.drawReedTest(g, x + width * 0.76, shoalY2 - 6)
      this.drawReedTest(g, x + width * 0.80, shoalY2 + 10)

      // 6. 岸边断续墨线（中段清健、两端淡隐）
      for (let i = 1; i < leftBank.length - 1; i++) {
        const t = i / steps
        const endFade = Math.min(1, t / 0.16, (1 - t) / 0.16)
        g.lineStyle(1.2, TERRAIN_INK.inkLine, 0.34 * endFade)
        g.lineBetween(leftBank[i - 1].x, leftBank[i - 1].y, leftBank[i].x, leftBank[i].y)
        g.lineBetween(rightBank[i - 1].x, rightBank[i - 1].y, rightBank[i].x, rightBank[i].y)
      }

      // 7. 河头河尾自然收细入岸（告别生硬高白雪球盖片；全高河流直接贯通画卷南北边界）
      this.riverTracks.push({ isVertical: true, x, y, width, height, bankA: leftBank, bankB: rightBank })
    } else {
      // 横向河流（同样支持左右端点自然入雾消隐）
      const dx = width / steps
      const topBank: { x: number; y: number }[] = []
      const bottomBank: { x: number; y: number }[] = []

      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const cx = x + i * dx
        const pinchL = x > 8 && t < 0.14 ? (1 - t / 0.14) * 12 : 0
        const pinchR = x + width < 1272 && t > 0.86 ? ((t - 0.86) / 0.14) * 12 : 0
        const pinch = pinchL + pinchR
        const wobble1 = Math.sin((cx - x) / 48) * 9 + Math.cos((cx - x) / 86) * 3.5
        const wobble2 = Math.sin((cx - x) / 52 + 1.1) * 8 + Math.cos((cx - x) / 92) * 4
        topBank.push({ x: cx, y: y + 8 + wobble1 + pinch })
        bottomBank.push({ x: cx, y: y + height - 8 + wobble2 - pinch })
      }

      g.fillStyle(TERRAIN_INK.ochreWarm, 0.16)
      g.beginPath()
      g.moveTo(topBank[0].x, topBank[0].y - 7)
      for (let i = 1; i < topBank.length; i++) g.lineTo(topBank[i].x, topBank[i].y - 7)
      for (let i = bottomBank.length - 1; i >= 0; i--) g.lineTo(bottomBank[i].x, bottomBank[i].y + 7)
      g.closePath()
      g.fillPath()

      g.fillStyle(TERRAIN_INK.waterShallow, 0.32)
      g.beginPath()
      g.moveTo(topBank[0].x, topBank[0].y)
      for (let i = 1; i < topBank.length; i++) g.lineTo(topBank[i].x, topBank[i].y)
      for (let i = bottomBank.length - 1; i >= 0; i--) g.lineTo(bottomBank[i].x, bottomBank[i].y)
      g.closePath()
      g.fillPath()

      g.fillStyle(TERRAIN_INK.waterDeep, 0.24)
      g.beginPath()
      for (let i = 0; i < topBank.length; i++) {
        const ty = topBank[i].y + (bottomBank[i].y - topBank[i].y) * 0.28
        if (i === 0) g.moveTo(topBank[i].x, ty)
        else g.lineTo(topBank[i].x, ty)
      }
      for (let i = bottomBank.length - 1; i >= 0; i--) {
        const by = topBank[i].y + (bottomBank[i].y - topBank[i].y) * 0.72
        g.lineTo(bottomBank[i].x, by)
      }
      g.closePath()
      g.fillPath()

      const shoalX = x + width * 0.34
      g.fillStyle(TERRAIN_INK.sandShoal, 0.54)
      g.fillEllipse(shoalX, y + 13, 38, 11)
      g.lineStyle(1.2, TERRAIN_INK.forestDark, 0.60)
      this.drawReedTest(g, shoalX - 4, y + 14)
      this.drawReedTest(g, shoalX + 6, y + 12)

      g.lineStyle(1.2, TERRAIN_INK.waterRipple, 0.48)
      for (let i = 1; i < steps - 1; i++) {
        const cx = x + i * dx + dx * 0.5
        const midY = (topBank[i].y + bottomBank[i].y) * 0.5
        g.beginPath()
        g.moveTo(cx - dx * 0.38, midY)
        this.drawBezier(g, cx - dx * 0.38, midY, cx - dx * 0.12, midY - 3, cx + dx * 0.14, midY + 3, cx + dx * 0.38, midY)
        g.strokePath()
      }

      for (let i = 1; i < topBank.length - 1; i++) {
        const t = i / steps
        const endFade = Math.min(1, t / 0.16, (1 - t) / 0.16)
        g.lineStyle(1.2, TERRAIN_INK.inkLine, 0.34 * endFade)
        g.lineBetween(topBank[i - 1].x, topBank[i - 1].y, topBank[i].x, topBank[i].y)
        g.lineBetween(bottomBank[i - 1].x, bottomBank[i - 1].y, bottomBank[i].x, bottomBank[i].y)
      }

      this.riverTracks.push({ isVertical: false, x, y, width, height, bankA: topBank, bankB: bottomBank })
    }

    // 古朱砂小印「川」
    this.drawMiniSeal(x + 16, y + 20, '川')
  }

  /**
   * 写意水墨苍松（宋画横点层叠枝干 + 错落松针群 + 树根苔石，彻底告别单调圆饼棒棒糖）
   */
  private drawInkPine(
    g: Phaser.GameObjects.Graphics,
    baseX: number,
    baseY: number,
    treeH: number,
    leanX: number
  ): void {
    const midX = baseX + leanX * 0.45
    const midY = baseY - treeH * 0.48
    const topX = baseX + leanX
    const topY = baseY - treeH * 0.92

    // 脚下林荫墨影与苔石
    g.fillStyle(TERRAIN_INK.inkWash, 0.18)
    g.fillEllipse(baseX + 2, baseY + 1.5, Math.max(20, treeH * 0.72), 6)
    g.fillStyle(TERRAIN_INK.inkLine, 0.28)
    g.fillEllipse(baseX - 6, baseY, 7, 3.5)

    // 虬曲焦赭主干（底部略粗、顶部渐细）
    g.lineStyle(2.8, TERRAIN_INK.forestTrunk, 0.78)
    g.beginPath()
    g.moveTo(baseX, baseY)
    this.drawBezier(g, baseX, baseY, baseX + leanX * 0.18, baseY - treeH * 0.24, midX - leanX * 0.12, midY + 4, midX, midY, 5)
    g.strokePath()

    g.lineStyle(1.9, TERRAIN_INK.forestTrunk, 0.74)
    g.beginPath()
    g.moveTo(midX, midY)
    this.drawBezier(g, midX, midY, midX + leanX * 0.35, midY - treeH * 0.20, topX - leanX * 0.12, topY + 6, topX, topY, 5)
    g.strokePath()

    // 左右斜出枝桠
    const branchL = { x: midX - treeH * 0.36, y: midY - treeH * 0.12 }
    const branchR = { x: midX + treeH * 0.34, y: midY - treeH * 0.24 }
    g.lineStyle(1.4, TERRAIN_INK.forestTrunk, 0.66)
    g.lineBetween(midX, midY, branchL.x, branchL.y)
    g.lineBetween(midX + leanX * 0.2, midY - treeH * 0.12, branchR.x, branchR.y)

    // 分层松针冠群（顶冠 + 左右侧枝冠，扁平舒展、虚实相间）
    const drawCanopyCluster = (cx: number, cy: number, cw: number) => {
      g.fillStyle(TERRAIN_INK.forestDark, 0.56)
      g.fillEllipse(cx + 2, cy + 2.5, cw, cw * 0.36)
      g.fillStyle(TERRAIN_INK.forestMid, 0.62)
      g.fillEllipse(cx - 1.5, cy - 1.5, cw * 1.04, cw * 0.38)
      g.fillStyle(TERRAIN_INK.forestLight, 0.52)
      g.fillEllipse(cx - 2, cy - 4.5, cw * 0.66, cw * 0.24)
      // 横点苔针细节
      g.fillStyle(TERRAIN_INK.inkLine, 0.42)
      g.fillEllipse(cx - cw * 0.36, cy + 1.5, 4.2, 1.8)
      g.fillEllipse(cx + cw * 0.34, cy + 0.5, 4.2, 1.8)
      g.fillEllipse(cx, cy - 5.5, 3.6, 1.6)
    }

    const crownW = Math.max(22, treeH * 0.96)
    drawCanopyCluster(branchL.x, branchL.y - 2, crownW * 0.72)
    drawCanopyCluster(branchR.x, branchR.y - 2, crownW * 0.68)
    drawCanopyCluster(topX, topY, crownW)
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
   * 宋画长卷边角留白润色：在无主地形覆盖的左下/右下静隅添淡赭轻霭与稀疏墨苇/苔石，增强古画整幅呼吸感
   */
  private renderScrollMarginAccents(areas: TerrainArea[]): void {
    if (typeof this.scene?.add?.graphics !== 'function') return
    const nonGrass = areas.filter(a => a.type !== 'grass')
    const hasFeatureNear = (cx: number, cy: number, radius: number): boolean => {
      for (const a of nonGrass) {
        const ax = a.area.x + a.area.width / 2
        const ay = a.area.y + a.area.height / 2
        if (Math.hypot(ax - cx, ay - cy) < radius) return true
      }
      return false
    }

    const g = this.scene.add.graphics()
    g.setDepth(1)

    // 右下静隅（卷一/卷三等常为空白）：添一缕远岚、三两苔石与稀疏芦荻
    if (!hasFeatureNear(1145, 595, 130)) {
      g.fillStyle(TERRAIN_INK.ochreWarm, 0.08)
      g.fillEllipse(1156, 616, 170, 54)
      g.fillStyle(TERRAIN_INK.forestMoss, 0.11)
      g.fillEllipse(1176, 608, 118, 34)
      g.fillStyle(TERRAIN_INK.inkWash, 0.22)
      g.fillEllipse(1122, 622, 13, 6)
      g.fillEllipse(1140, 628, 9, 4.5)
      g.fillEllipse(1204, 616, 11, 5)
      g.lineStyle(1.1, TERRAIN_INK.forestDark, 0.42)
      this.drawReedTest(g, 1188, 614)
      this.drawReedTest(g, 1212, 606)
      this.drawReedTest(g, 1134, 618)
    }

    // 左下静隅（避让左下锦囊遗物栏，落在 x=120..220, y=585..640）：若无森林则添轻霭与孤石幽草
    if (!hasFeatureNear(145, 565, 135)) {
      g.fillStyle(TERRAIN_INK.ochreWarm, 0.07)
      g.fillEllipse(158, 610, 148, 46)
      g.fillStyle(TERRAIN_INK.inkWash, 0.20)
      g.fillEllipse(136, 614, 11, 5)
      g.fillEllipse(178, 620, 8, 4)
      g.lineStyle(1.05, TERRAIN_INK.forestDark, 0.38)
      this.drawReedTest(g, 146, 612)
      this.drawReedTest(g, 192, 616)
    }

    this.terrainGroup.add(g)
  }

  /**
   * 远空孤雁慢掠（3 只极淡焦墨人字鸿雁自西向东悠然飞渡，赋予宋画长卷生机而零干扰战局）
   */
  private startSkyGeeseAnimation(): void {
    this.stopSkyGeeseAnimation()
    this.skyGeeseGfx = this.scene.add.graphics()
    this.skyGeeseGfx.setDepth(1.5)
    this.skyGeesePhase = 0.18
    this.drawSkyGeeseFrame()

    this.onGeeseUpdate = (_time: number, delta: number) => {
      if (!this.skyGeeseGfx || !this.skyGeeseGfx.scene) return
      const dt = Math.min(60, Math.max(8, delta))
      this.skyGeesePhase = (this.skyGeesePhase + dt * 0.000018) % 1
      this.drawSkyGeeseFrame()
    }
    this.scene.events?.on('update', this.onGeeseUpdate)
  }

  private stopSkyGeeseAnimation(): void {
    if (this.onGeeseUpdate && this.scene?.events) {
      this.scene.events.off('update', this.onGeeseUpdate)
      this.onGeeseUpdate = undefined
    }
    if (this.skyGeeseGfx && this.skyGeeseGfx.scene) {
      this.skyGeeseGfx.destroy()
    }
    this.skyGeeseGfx = null
  }

  private drawSkyGeeseFrame(): void {
    const g = this.skyGeeseGfx
    if (!g || !g.scene) return
    g.clear()

    const baseX = -60 + this.skyGeesePhase * 1400
    const baseY = 92 + Math.sin(this.skyGeesePhase * Math.PI * 2) * 14
    const birds = [
      { dx: 0, dy: 0, s: 1.0, phaseOff: 0 },
      { dx: -19, dy: -8, s: 0.85, phaseOff: 1.3 },
      { dx: -34, dy: 6, s: 0.78, phaseOff: 2.6 }
    ]

    for (const b of birds) {
      const bx = baseX + b.dx
      const by = baseY + b.dy
      if (bx < 40 || bx > 1240) continue
      const edgeAlpha = Math.min(1, (bx - 40) / 100, (1240 - bx) / 100)
      const flap = Math.sin(this.skyGeesePhase * 180 + b.phaseOff) * 2.2 * b.s
      const span = 6.5 * b.s

      g.lineStyle(1.15 * b.s, TERRAIN_INK.inkLine, 0.30 * edgeAlpha)
      g.beginPath()
      g.moveTo(bx - span, by - 1.5 * b.s + flap)
      g.lineTo(bx - span * 0.35, by - 3.2 * b.s + flap * 0.4)
      g.lineTo(bx, by)
      g.lineTo(bx + span * 0.35, by - 3.0 * b.s + flap * 0.4)
      g.lineTo(bx + span, by - 1.2 * b.s + flap)
      g.strokePath()
    }
  }

  /**
   * 清除所有地形与动态流水（安全防护：场景 shutdown 时 Phaser 可能已先行销毁 terrainGroup.children）
   */
  clear(): void {
    this.stopRiverFlowAnimation()
    this.stopSkyGeeseAnimation()
    this.riverTracks = []
    if (this.terrainGroup && (this.terrainGroup as any).children) {
      this.terrainGroup.clear(true, true)
    }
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
