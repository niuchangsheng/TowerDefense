import Phaser from 'phaser'
import { WuXing, Rarity, WuXingNames } from '@/types'

/**
 * 水墨宣纸风设计系统
 *
 * 统一的调色板、字体栈、间距/字号/圆角/深度常量，以及
 * 宣纸背景、面板、文字、分节标题、墨线、按钮等绘制助手。
 *
 * 纯常量 + 纯函数（无类），可被任意场景复用。
 * 约定：所有文字一律经 inkText() 创建，保证楷体字体栈不丢失。
 */

// 统一从展示引擎层 (src/render) 导入与导出
import {
  InkColor,
  InkText,
  InkFontSize,
  InkRadius,
  InkSpacing,
  InkDepth,
  cssColor,
  inkText
} from '@/render/typography'
import { drawCornerBrackets } from '@/render/items'
import {
  createShanshuiShaderBackground,
  drawShanshuiAccents,
  ShanshuiPreset,
  ShanshuiShaderHandle
} from '@/render/background'

export * from '@/render/typography'
export * from '@/render/items'
export * from '@/render/figures'
export * from '@/render/effects'
export * from '@/render/background'

// ===== 绘制助手 =====

export interface PaperBackgroundOptions {
  /** 视觉浓度预设：title 最浓郁、scroll 适中、battle 最克制不抢战局前景 */
  preset?: ShanshuiPreset
  /** 皴法山峦与古松构图随机种子 */
  seed?: number
  /** 是否启用古松、亭台、孤舟前景点缀（默认开启） */
  includeAccents?: boolean
}

/**
 * 宣纸背景：澄心堂宣纸底色 + 实时 GLSL 水墨山水 Shader + 程序化披麻皴法古松亭台
 */
export function drawPaperBackground(
  scene: Phaser.Scene,
  options: PaperBackgroundOptions = {}
): ShanshuiShaderHandle | null {
  const { preset = 'scroll', seed = 2026, includeAccents = true } = options
  scene.cameras.main.setBackgroundColor(cssColor(InkColor.paper))

  const w = scene.cameras.main.width
  const h = scene.cameras.main.height

  // 1. WebGL 环境挂载 60fps 纯 GLSL 动态水墨山水背景 (Leonxlnx/shanshui 路线)
  const shaderHandle = createShanshuiShaderBackground(scene, { preset, depth: 0 })

  // 2. 四隅宣纸纤维自然微晕
  const g = scene.add.graphics()
  g.setDepth(0)
  const cornerBlots = [
    { x: w * 0.05, y: h * 0.08, r: 110 },
    { x: w * 0.95, y: h * 0.92, r: 130 },
    { x: w * 0.92, y: h * 0.08, r: 90 },
    { x: w * 0.08, y: h * 0.92, r: 100 }
  ]
  for (const blot of cornerBlots) {
    g.fillStyle(InkColor.ink, 0.014)
    g.fillCircle(blot.x, blot.y, blot.r)
  }

  // 3. 叠加程序化披麻皴法山峦 + 古松 / 飞檐凉亭 / 乌篷孤舟 (shan-shui-inf 路线)
  // 若已启用 WebGL Shader，降低静态山体浓度以免重叠过重；若降级至 Canvas2D 则完整撑起山水画卷
  const intensity =
    preset === 'battle'
      ? (shaderHandle ? 0.35 : 0.55)
      : preset === 'title'
        ? (shaderHandle ? 0.72 : 1.0)
        : (shaderHandle ? 0.52 : 0.8)

  drawShanshuiAccents(scene, {
    seed,
    intensity,
    includeMountains: true,
    includeAccents,
    depth: 0
  })

  return shaderHandle
}

export interface InkPanelOptions {
  fill?: number
  alpha?: number
  stroke?: number
  strokeWidth?: number
  radius?: number
}

/**
 * 圆角古籍面板容器（外实内虚双墨框 + 四角回纹抱角）。
 * 注意：容器锚点 = 面板左上角 (x, y)，子对象坐标均相对面板左上角。
 */
export function createPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  options: InkPanelOptions = {}
): Phaser.GameObjects.Container {
  const {
    fill = InkColor.paperPanel,
    alpha = 1,
    stroke = InkColor.ink,
    strokeWidth = 1,
    radius = InkRadius.md
  } = options

  const panel = scene.add.container(Math.round(x), Math.round(y))
  const bg = scene.add.graphics()
  bg.fillStyle(fill, alpha)
  bg.fillRoundedRect(0, 0, w, h, radius)
  if (strokeWidth > 0) {
    bg.lineStyle(strokeWidth, stroke, 0.78)
    bg.strokeRoundedRect(0, 0, w, h, radius)
    if (w >= 80 && h >= 48) {
      bg.lineStyle(1, InkColor.inkFaint, 0.28)
      bg.strokeRoundedRect(3.5, 3.5, w - 7, h - 7, Math.max(2, radius - 2))
      drawCornerBrackets(bg, 4, 4, w - 8, h - 8, 8, stroke, 0.45)
    }
  }
  panel.add(bg)
  return panel
}

/**
 * 水平墨线（中锋浓淡自然过渡）。
 * parent 为容器时加入容器（x, y 为容器局部坐标）；为 null 时画进场景。
 */
export function inkRule(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container | null,
  x: number,
  y: number,
  width: number,
  alpha: number = 0.5
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics()
  g.lineStyle(1, InkColor.ink, alpha)
  g.lineBetween(x, y, x + width, y)
  if (parent) parent.add(g)
  return g
}

/**
 * 分节标题：朱砂小竖印 + 粗体标签 + 其右侧一条淡墨细线。
 * parent 为容器时加入容器（x, y 为容器局部坐标）；为 null 时画进场景。
 * 返回占用高度（24）。
 */
export function sectionHeader(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container | null,
  x: number,
  y: number,
  label: string,
  width: number
): number {
  const mark = scene.add.graphics()
  mark.fillStyle(InkColor.cinnabar, 0.85)
  mark.fillRect(x, y + 6, 3, 12)
  if (parent) parent.add(mark)

  const labelObj = inkText(scene, x + 9, y + 12, label, {
    size: InkFontSize.md,
    color: InkText.strong,
    bold: true
  })
  if (parent) parent.add(labelObj)
  inkRule(
    scene,
    parent,
    x + labelObj.width + 20,
    y + 12,
    Math.max(0, width - labelObj.width - 20),
    0.28
  )
  return 24
}

export interface InkButtonOptions {
  fill?: number
  hoverFill?: number
  pressedFill?: number
  textColor?: string
  hoverTextColor?: string
  fontSize?: number
  stroke?: number
  disabled?: boolean
  onClick?: () => void
  debounceMs?: number
}

/**
 * 页面头部横幅：左侧大标题 + 金石朱印 + 副标，下方一条双层古墨线。
 * 供所有页面场景复用。
 */
export function renderPageHeader(
  scene: Phaser.Scene,
  title: string,
  subtitle?: string
): void {
  const L = InkSpacing.xl // 32，页边距

  const titleObj = inkText(scene, L, 38, title, {
    size: InkFontSize.title,
    color: InkText.strong,
    bold: true
  })

  // 古典朱砂闲章
  const sealX = Math.round(L + titleObj.width + 18)
  const sealG = scene.add.graphics()
  sealG.fillStyle(InkColor.cinnabar, 0.92)
  sealG.fillRoundedRect(sealX - 8, 30, 16, 16, 2)
  sealG.lineStyle(1, 0xf8f4ea, 0.65)
  sealG.strokeRect(sealX - 6, 32, 12, 12)

  if (subtitle) {
    const cleanSub = subtitle.replace(/^[·\s]+/, '')
    inkText(scene, sealX + 16, 38, cleanSub, {
      size: 15,
      color: InkText.wash
    })
  }

  const ruleW = scene.cameras.main.width - L * 2
  inkRule(scene, null, L, 66, ruleW, 0.35)
  const subRule = scene.add.graphics()
  subRule.lineStyle(0.8, 0xa0782f, 0.22)
  subRule.lineBetween(L, 69, L + ruleW * 0.45, 69)
}

/**
 * 页面右上角返回按钮（中心 1200,38，96×32，depth=20 保证不被常规页头/背景遮挡且低于模态遮罩）。
 */
export function createPageBackButton(
  scene: Phaser.Scene,
  onClick: () => void
): Phaser.GameObjects.Container {
  const btn = createInkButton(scene, 1200, 38, 96, 32, '返回', {
    fill: InkColor.paperPanel,
    hoverFill: InkColor.paperDeep,
    textColor: InkText.ink,
    fontSize: 15,
    stroke: InkColor.ink,
    onClick
  })
  btn.setDepth(20)
  return btn
}

/**
 * 居中墨块消息提示：外实内金丝墨底 + 宣纸字，1.4 秒后自动淡出销毁。
 * 返回容器（调用方可提前手动销毁）。
 */
export function inkToast(
  scene: Phaser.Scene,
  content: string,
  y: number = 626
): Phaser.GameObjects.Container {
  const toast = scene.add.container(Math.round(scene.cameras.main.width / 2), Math.round(y))
  toast.setDepth(InkDepth.toast)

  const text = inkText(scene, 0, 0, content, {
    size: 14,
    color: InkText.paper,
    bold: true,
    originX: 0.5
  })
  const padX = 16
  const padY = 7
  const w = Math.round(text.width + padX * 2)
  const h = Math.round(text.height + padY * 2)
  const bg = scene.add.graphics()
  bg.fillStyle(InkColor.inkStrong, 0.92)
  bg.fillRoundedRect(-w / 2, -h / 2, w, h, InkRadius.sm)
  bg.lineStyle(1, 0xa0782f, 0.65)
  bg.strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 2)
  toast.add([bg, text])

  scene.time.delayedCall(1400, () => toast.destroy())
  return toast
}

// ===== 全局模态栈（用于拦截底层滚轮滚动、快捷键穿透与 ESC 闭锁） =====
let activeInkModalCount = 0

export function pushInkModal(): void {
  activeInkModalCount += 1
}

export function popInkModal(): void {
  activeInkModalCount = Math.max(0, activeInkModalCount - 1)
}

export function hasActiveInkModal(): boolean {
  return activeInkModalCount > 0
}

export function resetInkModalCount(): void {
  activeInkModalCount = 0
}

export interface InkDialogOptions {
  fill?: number
  stroke?: number
  strokeWidth?: number
  radius?: number
  /** 弹窗统一关闭回调（供 ESC / 点击遮罩自动触发） */
  onClose?: () => void
  /** 是否允许按 ESC 关闭（需提供 onClose，默认 true） */
  closeOnEsc?: boolean
  /** 是否允许点击遮罩关闭（需提供 onClose，默认 false 防止误触丢失编辑态） */
  closeOnBackdrop?: boolean
  /** 遮罩透明度（默认 0.38） */
  overlayAlpha?: number
}

export interface InkDialog {
  /** 淡墨遮罩（可交互，用于拦截点击；关闭时记得 destroy） */
  overlay: Phaser.GameObjects.Rectangle
  /** 居中面板容器，锚点为左上角（局部坐标从 0,0 起） */
  panel: Phaser.GameObjects.Container
}

/**
 * 模态对话框：淡墨遮罩 + 居中圆角面板。
 * 自动接入全局模态栈（overlay 销毁时自动出栈），支持 ESC 与遮罩关闭。
 */
export function createInkDialog(
  scene: Phaser.Scene,
  w: number,
  h: number,
  options: InkDialogOptions = {}
): InkDialog {
  const width = scene.cameras.main.width
  const height = scene.cameras.main.height
  const {
    onClose,
    closeOnEsc = true,
    closeOnBackdrop = false,
    overlayAlpha = 0.38
  } = options

  pushInkModal()
  let popped = false
  const releaseModal = () => {
    if (popped) return
    popped = true
    popInkModal()
  }

  const overlay = scene.add.rectangle(width / 2, height / 2, width, height, InkColor.ink, overlayAlpha)
  overlay.setInteractive()
  overlay.setDepth(InkDepth.overlay)

  const panel = createPanel(scene, (width - w) / 2, (height - h) / 2, w, h, options)
  panel.setDepth(InkDepth.popup)

  overlay.on('pointerdown', (pointer: Phaser.Input.Pointer, _x: number, _y: number, event?: Phaser.Types.Input.EventData) => {
    event?.stopPropagation?.()
    if (!closeOnBackdrop || !onClose) return
    // 双保险边界守卫：若落点仍在弹窗面板矩形内，绝不误触发蒙层关闭
    const px = pointer?.worldX ?? pointer?.x
    const py = pointer?.worldY ?? pointer?.y
    if (
      typeof px === 'number' &&
      typeof py === 'number' &&
      typeof panel.x === 'number' &&
      typeof panel.y === 'number' &&
      px >= panel.x &&
      px <= panel.x + w &&
      py >= panel.y &&
      py <= panel.y + h
    ) {
      return
    }
    onClose()
  })
  overlay.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, event?: Phaser.Types.Input.EventData) => {
    event?.stopPropagation?.()
  })

  // 底层渲染实体拦截垫（Rectangle 进入 camera.renderList，确保在 Phaser 容器深度排序中稳定高于 overlay）
  const panelGuard = scene.add
    .rectangle(Math.round(w / 2), Math.round(h / 2), w, h, 0x000000, 0.001)
    .setInteractive()
  panelGuard.on(
    'pointerdown',
    (_p: Phaser.Input.Pointer, _x: number, _y: number, event?: Phaser.Types.Input.EventData) => {
      event?.stopPropagation?.()
    }
  )
  panelGuard.on(
    'pointerup',
    (_p: Phaser.Input.Pointer, _x: number, _y: number, event?: Phaser.Types.Input.EventData) => {
      event?.stopPropagation?.()
    }
  )
  panel.add(panelGuard)

  let escHandler: (() => void) | undefined
  if (closeOnEsc && onClose && scene.input?.keyboard) {
    escHandler = () => {
      onClose()
    }
    scene.input.keyboard.on('keydown-ESC', escHandler)
  }

  overlay.once('destroy', () => {
    releaseModal()
    if (escHandler && scene.input?.keyboard) {
      scene.input.keyboard.off('keydown-ESC', escHandler)
    }
  })

  return { overlay, panel }
}

/**
 * 水墨风古籍牌匾按钮。(x, y) 为按钮中心。
 * 保持子元素索引约定：index 0 = bg (Rectangle)，index 1 = text (Text)，index 2 = 抱角细线层。
 */
export function createInkButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  options: InkButtonOptions = {}
): Phaser.GameObjects.Container {
  const {
    fill = InkColor.paperPanel,
    hoverFill = InkColor.paperDeep,
    pressedFill,
    textColor = InkText.ink,
    hoverTextColor,
    fontSize = InkFontSize.md,
    stroke,
    disabled = false,
    onClick,
    debounceMs = 250
  } = options

  const btn = scene.add.container(Math.round(x), Math.round(y))

  const bg = scene.add.rectangle(0, 0, w, h, fill)
  const borderCol = stroke !== undefined ? stroke : InkColor.inkFaint
  bg.setStrokeStyle(1.2, borderCol, disabled ? 0.35 : (stroke !== undefined ? 0.88 : 0.45))
  if (!disabled) {
    bg.setInteractive({ useHandCursor: true })
  }

  const text = inkText(scene, 0, 0, label, {
    size: fontSize,
    color: textColor,
    bold: true,
    originX: 0.5
  })
  if (disabled) {
    btn.setAlpha(0.72)
  }

  // 古风内嵌折角与丝线层（置于索引 2，不影响 getAt(0)/getAt(1)）
  const trim = scene.add.graphics()
  if (w >= 52 && h >= 22) {
    const isDarkFill = fill === InkColor.cinnabar || fill === InkColor.inkStrong || fill < 0x999999
    const innerCol = isDarkFill ? 0xf6f0e4 : borderCol
    const innerAlpha = isDarkFill ? 0.38 : 0.32
    drawCornerBrackets(trim, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 4, innerCol, innerAlpha)
  }

  btn.add([bg, text, trim])

  if (!disabled) {
    let lastClickTime = 0
    let isPointerDownInside = false
    const effectivePressedFill = pressedFill ?? hoverFill

    bg.on('pointerover', () => {
      bg.setFillStyle(hoverFill)
      if (hoverTextColor) text.setColor(hoverTextColor)
    })
    bg.on('pointerout', () => {
      isPointerDownInside = false
      bg.setFillStyle(fill)
      btn.setScale(1)
      if (hoverTextColor) text.setColor(textColor)
    })
    bg.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event?: Phaser.Types.Input.EventData) => {
      event?.stopPropagation?.()
      isPointerDownInside = true
      bg.setFillStyle(effectivePressedFill)
      btn.setScale(0.98)
    })
    bg.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, event?: Phaser.Types.Input.EventData) => {
      event?.stopPropagation?.()
      const wasDown = isPointerDownInside
      isPointerDownInside = false
      btn.setScale(1)
      bg.setFillStyle(hoverFill)
      if (!wasDown) return

      const now = Date.now()
      if (now - lastClickTime < debounceMs) {
        return
      }
      lastClickTime = now

      try {
        onClick?.()
      } catch (err) {
        console.error('[InkButton] 点击执行异常:', err)
      }
    })
  }

  return btn
}
