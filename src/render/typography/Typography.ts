import Phaser from 'phaser'
import { InkText, InkFontSize } from './InkPalette'

/**
 * 水墨排版系统 (Ink Typography Engine)
 *
 * 统一的楷体字体栈、高分屏 DPI 超采样分辨率、抗锯齿安全过滤与整数字号对齐。
 */

/** 楷体/古典书风字体栈（用于大标题、印章、武将/神兵名号等展示级字体） */
export const INK_FONT =
  '"STKaiti", "华文楷体", "KaiTi", "楷体", "SimKai", "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", "Microsoft YaHei", "PingFang SC", serif'

/** 清晰正文与数值字体栈（拉丁数字/小数点优先无衬线紧凑字形，中文无缝衔接高清黑体） */
export const INK_BODY_FONT =
  '"Inter", "Segoe UI", "Roboto", "Helvetica Neue", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", sans-serif'

/**
 * 水墨字体默认分辨率（DPI 超采样系数）
 * 根据设备像素比动态计算，基准保底 2x，高分屏最高 3x，杜绝 Scale.FIT 拉伸模糊
 */
export const INK_FONT_RESOLUTION =
  typeof window !== 'undefined' && window.devicePixelRatio
    ? Math.min(Math.max(Math.ceil(window.devicePixelRatio * 1.5), 2), 3)
    : 2

export interface InkTextOptions {
  size?: number
  color?: string
  bold?: boolean
  /** 字族变体：'calligraphy' 强制楷体；'body' 强制高清无衬线正文；省略时 >=15px 用楷体、<=14px 自动用高清正文 */
  variant?: 'calligraphy' | 'body'
  originX?: number
  originY?: number
  wrapWidth?: number
  lineSpacing?: number
  resolution?: number
  padding?: Phaser.Types.GameObjects.Text.TextPadding
  stroke?: string
  strokeThickness?: number
  shadow?: {
    x?: number
    y?: number
    color?: string
    blur?: number
    stroke?: boolean
    fill?: boolean
  }
}

/** 禁行首标点（避头：含直角引号与间隔号） */
const CJK_NO_LINE_START = /^[，。！？、；：）》】”’」』·%.,!?;:)\]]$/
/** 禁行尾开括号/引号（避尾：含直角开引号） */
const CJK_NO_LINE_END = /^[（《【“‘「『(\[]$/

/**
 * 中英混排自动换行算法（CJK + 避头尾规则）
 *
 * 解决 Phaser 默认 `advancedWordWrap` 遇到中文空格（如“叠满 3 层”）时提前整段断行的痛点：
 * - 连续英文/数字/百分比/符号（如 `+35%`、`120px`、`1.5s`、`Defense`）保持不可拆分；
 * - 汉字按字流式填满行宽，不留突兀半行空白；
 * - 自动遵守中文避头尾（行首不出现 `，。！？）】》` 等闭标点，行尾不滞留孤立开括号）。
 */
export function wrapCjkText(
  rawText: string,
  maxWidth: number,
  measure: (str: string) => number
): string {
  if (!rawText || maxWidth <= 0) return rawText

  const paragraphs = rawText.split('\n')
  const wrappedParagraphs = paragraphs.map((para) => {
    if (!para) return ''

    // 分词：英文/数字/符号词团、单个空格、或单个汉字/标点
    const tokens = para.match(/[A-Za-z0-9_.+%-]+|\s|./gu) || []
    const lines: string[] = []
    let currentLine = ''

    for (const token of tokens) {
      if (currentLine === '' && /^\s+$/.test(token)) {
        continue
      }
      const candidate = currentLine + token
      if (currentLine === '' || measure(candidate) <= maxWidth) {
        currentLine = candidate
        continue
      }

      // 避头：行首禁出现闭标点，容许其贴合于当前行尾
      if (CJK_NO_LINE_START.test(token)) {
        lines.push((currentLine + token).trimEnd())
        currentLine = ''
        continue
      }

      // 避尾：当前行尾若为孤立开括号/引号，将其推入下一行与后文同行
      if (currentLine.length > 1 && CJK_NO_LINE_END.test(currentLine.slice(-1))) {
        const movedOpen = currentLine.slice(-1)
        lines.push(currentLine.slice(0, -1).trimEnd())
        currentLine = /^\s+$/.test(token) ? movedOpen : movedOpen + token
        continue
      }

      lines.push(currentLine.trimEnd())
      currentLine = /^\s+$/.test(token) ? '' : token
    }

    if (currentLine.trimEnd().length > 0) {
      lines.push(currentLine.trimEnd())
    }
    return lines.join('\n')
  })

  return wrappedParagraphs.join('\n')
}

function createCjkWordWrapCallback(
  maxWidth: number
): (text: string, textObject: Phaser.GameObjects.Text) => string {
  return (text: string, textObject: Phaser.GameObjects.Text): string => {
    const ctx = textObject?.context
    if (!ctx || typeof ctx.measureText !== 'function') {
      return text
    }
    return wrapCjkText(text, maxWidth, (str) => ctx.measureText(str).width)
  }
}

/**
 * 水墨风文字工厂（自动套用楷体栈、高分辨率超采样与字重增强）。
 * 默认 origin (0, 0.5)。
 */
export function inkText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  content: string,
  options: InkTextOptions = {}
): Phaser.GameObjects.Text {
  const {
    size = InkFontSize.md,
    color = InkText.ink,
    bold,
    variant,
    originX = 0,
    originY = 0.5,
    wrapWidth,
    lineSpacing,
    resolution,
    padding,
    stroke,
    strokeThickness,
    shadow
  } = options

  // 1. 强制整数字号，避免浮点字号（如 11.5px/13.5px）导致 Canvas 2D 亚像素网格失真与模糊
  const roundedSize = Math.max(1, Math.round(size))

  // 2. 超采样策略：小字号 (<=14px) 汉字笔画密集复杂，给予保底 3x 超采样；常规字号保底 2x
  const effectiveResolution =
    resolution ??
    (roundedSize <= 14 ? Math.max(INK_FONT_RESOLUTION, 3) : INK_FONT_RESOLUTION)

  // 3. 字重加固：<=14px 未显式指定 bold 时默认启用加粗，确保缩放下笔画清晰饱满
  const isBold = bold !== undefined ? bold : roundedSize <= 14

  // 4. 双字族清晰度分级：>=15px 标题/名号用楷体保留水墨书韵，<=14px 正文/数值自动切入高清无衬线正文栈
  const effectiveFontFamily =
    variant === 'calligraphy'
      ? INK_FONT
      : variant === 'body'
        ? INK_BODY_FONT
        : roundedSize <= 14
          ? INK_BODY_FONT
          : INK_FONT

  const textStyle: Phaser.Types.GameObjects.Text.TextStyle = {
    fontFamily: effectiveFontFamily,
    fontSize: `${roundedSize}px`,
    color,
    fontStyle: isBold ? 'bold' : 'normal',
    resolution: effectiveResolution,
    padding: padding ?? { left: 2, right: 2, top: 1, bottom: 1 }
  }
  if (lineSpacing !== undefined) {
    textStyle.lineSpacing = lineSpacing
  }

  // 4. 中英混排流式换行（避头尾规则，杜绝汉字空格处提前断行）
  if (wrapWidth !== undefined) {
    textStyle.wordWrap = {
      width: wrapWidth,
      callback: createCjkWordWrapCallback(wrapWidth)
    }
  }

  // 严禁将 undefined 的 stroke/strokeThickness 传入 Phaser TextStyle，
  // 否则 Phaser 的 GetAdvancedValue 返回 undefined，导致 (undefined / 2) = NaN，
  // 进而造成 linePositionY = NaN，文字在 Canvas 2D 上完全不可见！
  if (stroke !== undefined) {
    textStyle.stroke = stroke
  }
  if (strokeThickness !== undefined) {
    textStyle.strokeThickness = strokeThickness
  }

  const text = scene.add.text(Math.round(x), Math.round(y), content, textStyle)
  text.setOrigin(originX, originY)
  if (shadow) {
    text.setShadow(
      shadow.x ?? 0,
      shadow.y ?? 0,
      shadow.color ?? '#000000',
      shadow.blur ?? 0,
      shadow.stroke ?? false,
      shadow.fill ?? true
    )
  }
  return text
}
