import Phaser from 'phaser'
import { InkColor, inkText } from '../typography'

/**
 * 水墨人体经脉图元绘制器 (Meridian Figure Renderer)
 *
 * 仿宋代《天圣铜人腧穴针灸图经》古籍写意画风：
 * 绘制盘膝打坐武者剪影（束发玉冠、垂肩交领战袍、盘膝结印、足底蒲团）、
 * 丹田微晕、任督二脉暗纹与八卦底纹。
 */
export interface MeridianFigureOptions {
  paperFill?: number
  strokeColor?: number
  lineAlpha?: number
}

interface Pt2D {
  x: number
  y: number
}

/**
 * 对多段二次贝塞尔路径进行平滑采样，返回连续点列（用于柔和古画人体轮廓）
 */
function sampleSmoothChain(
  start: Pt2D,
  segments: Array<{ cx: number; cy: number; x: number; y: number }>,
  stepsPerSeg: number = 10
): Pt2D[] {
  const pts: Pt2D[] = [{ x: start.x, y: start.y }]
  let prev = start
  for (const seg of segments) {
    for (let s = 1; s <= stepsPerSeg; s++) {
      const t = s / stepsPerSeg
      const inv = 1 - t
      const x = inv * inv * prev.x + 2 * inv * t * seg.cx + t * t * seg.x
      const y = inv * inv * prev.y + 2 * inv * t * seg.cy + t * t * seg.y
      pts.push({ x, y })
    }
    prev = { x: seg.x, y: seg.y }
  }
  return pts
}

function drawSmoothShape(
  graphics: Phaser.GameObjects.Graphics,
  pts: Pt2D[],
  closed: boolean,
  fill?: { color: number; alpha: number },
  stroke?: { width: number; color: number; alpha: number }
): void {
  if (pts.length < 2 || typeof graphics.beginPath !== 'function') return
  if (fill && closed) {
    graphics.fillStyle(fill.color, fill.alpha)
    graphics.beginPath()
    graphics.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) {
      graphics.lineTo(pts[i].x, pts[i].y)
    }
    graphics.closePath()
    graphics.fillPath()
  }
  if (stroke) {
    graphics.lineStyle(stroke.width, stroke.color, stroke.alpha)
    graphics.beginPath()
    graphics.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) {
      graphics.lineTo(pts[i].x, pts[i].y)
    }
    if (closed) graphics.closePath()
    graphics.strokePath()
  }
}

/**
 * 绘制宋明古籍水墨盘坐武者经脉图（替代旧版几何方框拼接人像）
 */
export function drawInkMeridianBody(
  graphics: Phaser.GameObjects.Graphics,
  cx: number,
  options: MeridianFigureOptions = {}
): void {
  const {
    paperFill = 0xede4d1,
    strokeColor = InkColor.inkWash,
    lineAlpha = 0.62
  } = options

  // 1. 底部蒲团禅座水墨微晕（稳托盘膝武者）
  if (typeof graphics.fillEllipse === 'function') {
    graphics.fillStyle(InkColor.ink, 0.055)
    graphics.fillEllipse(cx, 430, 224, 34)
    graphics.fillStyle(0xdccfb6, 0.34)
    graphics.fillEllipse(cx, 424, 192, 24)
    if (typeof graphics.strokeEllipse === 'function') {
      graphics.lineStyle(1, strokeColor, lineAlpha * 0.38)
      graphics.strokeEllipse(cx, 424, 192, 24)
    }
  }

  // 2. 盘膝双腿与宽袍下摆（左足底翻起对应涌泉穴 cx-56, y=412）
  const lotusLegsPts = sampleSmoothChain(
    { x: cx - 54, y: 326 },
    [
      // 左大腿外展至左膝
      { cx: cx - 102, cy: 344, x: cx - 98, y: 382 },
      // 左膝收至左足底外缘
      { cx: cx - 96, cy: 416, x: cx - 52, y: 422 },
      // 盘坐底缘横贯至右足与右膝
      { cx: cx, cy: 430, x: cx + 58, y: 420 },
      { cx: cx + 102, cy: 412, x: cx + 98, y: 378 },
      // 右大腿回收到右腰胯
      { cx: cx + 96, cy: 342, x: cx + 54, y: 326 },
      // 腰胯闭合
      { cx: cx, cy: 334, x: cx - 54, y: 326 }
    ],
    10
  )
  drawSmoothShape(
    graphics,
    lotusLegsPts,
    true,
    { color: paperFill, alpha: 0.92 },
    { width: 1.7, color: strokeColor, alpha: lineAlpha }
  )

  // 左足底轮廓（涌泉穴所在，含细腻足弓折线）
  const leftSolePts = sampleSmoothChain(
    { x: cx - 80, y: 396 },
    [
      { cx: cx - 64, cy: 386, x: cx - 34, y: 396 },
      { cx: cx - 22, cy: 408, x: cx - 32, y: 422 },
      { cx: cx - 58, cy: 428, x: cx - 82, y: 418 },
      { cx: cx - 90, cy: 408, x: cx - 80, y: 396 }
    ],
    8
  )
  drawSmoothShape(
    graphics,
    leftSolePts,
    true,
    { color: 0xf6f0e2, alpha: 0.94 },
    { width: 1.3, color: strokeColor, alpha: lineAlpha * 0.85 }
  )

  // 右盘腿衣褶折线（写意衣纹）
  const rightFoldPts = sampleSmoothChain(
    { x: cx + 12, y: 386 },
    [
      { cx: cx + 48, cy: 376, x: cx + 82, y: 390 },
      { cx: cx + 68, cy: 408, x: cx + 22, y: 410 }
    ],
    8
  )
  drawSmoothShape(graphics, rightFoldPts, false, undefined, {
    width: 1.15,
    color: strokeColor,
    alpha: lineAlpha * 0.55
  })

  // 3. 左臂舒展宽袖与左掌（劳宫穴 cx-90, y=260）
  const leftArmPts = sampleSmoothChain(
    { x: cx - 44, y: 170 },
    [
      { cx: cx - 78, cy: 184, x: cx - 88, y: 222 },
      { cx: cx - 94, cy: 238, x: cx - 96, y: 254 },
      { cx: cx - 82, cy: 266, x: cx - 70, y: 252 },
      { cx: cx - 64, cy: 234, x: cx - 48, y: 214 },
      { cx: cx - 44, cy: 194, x: cx - 44, y: 170 }
    ],
    8
  )
  drawSmoothShape(
    graphics,
    leftArmPts,
    true,
    { color: paperFill, alpha: 0.88 },
    { width: 1.55, color: strokeColor, alpha: lineAlpha }
  )
  // 左掌圆润掌心（劳宫穴中心）
  graphics.fillStyle(0xf6f0e2, 0.95)
  graphics.fillCircle(cx - 90, 260, 12)
  graphics.lineStyle(1.4, strokeColor, lineAlpha * 0.9)
  graphics.strokeCircle(cx - 90, 260, 12)

  // 4. 右臂曲肘搭膝（肩井 cx+50, y=178，曲池 cx+90, y=236）
  const rightArmPts = sampleSmoothChain(
    { x: cx + 44, y: 170 },
    [
      { cx: cx + 80, cy: 184, x: cx + 96, y: 226 },
      { cx: cx + 102, cy: 248, x: cx + 82, y: 286 },
      { cx: cx + 68, cy: 294, x: cx + 58, y: 280 },
      { cx: cx + 70, cy: 250, x: cx + 68, y: 232 },
      { cx: cx + 62, cy: 214, x: cx + 46, y: 204 },
      { cx: cx + 44, cy: 188, x: cx + 44, y: 170 }
    ],
    8
  )
  drawSmoothShape(
    graphics,
    rightArmPts,
    true,
    { color: paperFill, alpha: 0.88 },
    { width: 1.55, color: strokeColor, alpha: lineAlpha }
  )
  graphics.fillStyle(0xf6f0e2, 0.95)
  graphics.fillCircle(cx + 68, 286, 10.5)
  graphics.lineStyle(1.3, strokeColor, lineAlpha * 0.85)
  graphics.strokeCircle(cx + 68, 286, 10.5)

  // 5. 躯干宽肩与汉服交领战袍轮廓（柔和肩线、收腰、下摆自然衔接）
  const torsoPts = sampleSmoothChain(
    { x: cx - 15, y: 152 },
    [
      // 左斜方肌与左肩
      { cx: cx - 44, cy: 158, x: cx - 54, y: 180 },
      // 左肋收腰至胯
      { cx: cx - 56, cy: 238, x: cx - 46, y: 288 },
      { cx: cx - 48, cy: 314, x: cx - 54, y: 334 },
      // 袍底微弧
      { cx: cx, cy: 344, x: cx + 54, y: 334 },
      // 右胯收腰至右肩
      { cx: cx + 48, cy: 314, x: cx + 46, y: 288 },
      { cx: cx + 56, cy: 238, x: cx + 54, y: 180 },
      { cx: cx + 44, cy: 158, x: cx + 15, y: 152 },
      // 颈底闭合
      { cx: cx, cy: 156, x: cx - 15, y: 152 }
    ],
    10
  )
  drawSmoothShape(
    graphics,
    torsoPts,
    true,
    { color: 0xf4ecdc, alpha: 0.94 },
    { width: 1.75, color: strokeColor, alpha: lineAlpha * 1.05 }
  )

  // 交领右衽领口与腰带水墨细笔
  graphics.lineStyle(1.15, strokeColor, lineAlpha * 0.55)
  graphics.lineBetween(cx - 17, 158, cx + 8, 206)
  graphics.lineBetween(cx + 17, 158, cx - 2, 194)
  // 束腰革带
  const sashPts = sampleSmoothChain(
    { x: cx - 46, y: 294 },
    [{ cx: cx, cy: 304, x: cx + 46, y: 294 }],
    8
  )
  drawSmoothShape(graphics, sashPts, false, undefined, {
    width: 1.4,
    color: 0x8f6b18,
    alpha: 0.52
  })

  // 6. 颈项、雕塑感面部与束发玉冠（百会穴 cx, y=94，玉枕穴 cx-28, y=134）
  graphics.fillStyle(0xf6f0e2, 0.96)
  graphics.fillRect(cx - 11, 142, 22, 16)
  graphics.lineStyle(1.2, strokeColor, lineAlpha * 0.7)
  graphics.lineBetween(cx - 11, 144, cx - 12, 156)
  graphics.lineBetween(cx + 11, 144, cx + 12, 156)

  // 束发发髻 + 横玉簪
  graphics.fillStyle(0x4a4033, 0.84)
  graphics.fillCircle(cx, 96, 11.5)
  graphics.lineStyle(1.2, 0xa0782f, 0.85)
  graphics.strokeCircle(cx, 96, 11.5)
  graphics.lineStyle(1.8, 0xa0782f, 0.88)
  graphics.lineBetween(cx - 19, 96, cx + 19, 96)

  // 柔和修长头颅轮廓（取代正圆雪人头）
  const headPts = sampleSmoothChain(
    { x: cx, y: 103 },
    [
      { cx: cx + 24, cy: 104, x: cx + 22, y: 128 },
      { cx: cx + 20, cy: 147, x: cx, y: 152 },
      { cx: cx - 20, cy: 147, x: cx - 22, y: 128 },
      { cx: cx - 24, cy: 104, x: cx, y: 103 }
    ],
    8
  )
  drawSmoothShape(
    graphics,
    headPts,
    true,
    { color: 0xf7f1e4, alpha: 0.97 },
    { width: 1.65, color: strokeColor, alpha: lineAlpha }
  )

  // 发际冠带与安详垂目禅意眉眼
  const hairlinePts = sampleSmoothChain(
    { x: cx - 20, y: 118 },
    [{ cx: cx, cy: 110, x: cx + 20, y: 118 }],
    6
  )
  drawSmoothShape(graphics, hairlinePts, false, undefined, {
    width: 1.4,
    color: strokeColor,
    alpha: lineAlpha * 0.78
  })
  // 双耳微弧
  graphics.lineStyle(1.2, strokeColor, lineAlpha * 0.65)
  graphics.strokeCircle(cx - 22, 130, 3.5)
  graphics.strokeCircle(cx + 22, 130, 3.5)
  // 眉目淡墨（闭目内视）
  graphics.lineStyle(1.1, strokeColor, lineAlpha * 0.52)
  graphics.lineBetween(cx - 11, 128, cx - 4, 129)
  graphics.lineBetween(cx + 4, 129, cx + 11, 128)
  graphics.lineBetween(cx - 4, 141, cx + 4, 141)

  // 7. 下丹田金晕 + 体内任督二脉中轴线（水墨暗脉导引）
  graphics.fillStyle(0xc9a342, 0.12)
  graphics.fillCircle(cx, 326, 24)
  graphics.fillStyle(InkColor.cinnabar, 0.08)
  graphics.fillCircle(cx, 326, 13)
  graphics.lineStyle(1.1, 0xa0782f, 0.34)
  graphics.strokeCircle(cx, 326, 20)

  // 中央任督中轴暗脉 + 胸腹两侧肾胃经暗纹
  graphics.lineStyle(1.2, InkColor.inkFaint, 0.36)
  graphics.lineBetween(cx, 104, cx, 366)
  graphics.lineStyle(0.9, InkColor.inkFaint, 0.18)
  graphics.lineBetween(cx - 18, 178, cx - 18, 330)
  graphics.lineBetween(cx + 18, 178, cx + 18, 330)
}

/**
 * 绘制八卦太极水墨暗纹
 */
export function drawBaguaWatermark(
  graphics: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  rInner: number = 102,
  rOuter: number = 138
): void {
  graphics.lineStyle(1, InkColor.inkFaint, 0.24)
  graphics.strokeCircle(cx, cy, rOuter)
  graphics.strokeCircle(cx, cy, rInner)
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4
    graphics.lineBetween(
      cx + Math.cos(ang) * rInner,
      cy + Math.sin(ang) * rInner,
      cx + Math.cos(ang) * rOuter,
      cy + Math.sin(ang) * rOuter
    )
  }
}

/**
 * 绘制微缩沙盒木人桩傀儡
 */
export function drawPracticeDummy(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  x: number,
  y: number,
  options: { label?: string; width?: number; height?: number } = {}
): void {
  const { label = '木人\n机关', width = 36, height = 52 } = options
  const dummyTarget = scene.add.rectangle(x, y, width, height, 0x6d4c41, 1)
  dummyTarget.setStrokeStyle(1.5, 0xffca28, 0.9)
  const dummyLabel = inkText(scene, x, y, label, {
    size: 11,
    color: '#fff8e1',
    originX: 0.5,
    originY: 0.5
  })
  container.add([dummyTarget, dummyLabel])
}
