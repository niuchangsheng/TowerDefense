import { describe, it, expect, vi } from 'vitest'
import {
  SHANSHUI_FRAGMENT_SHADER,
  SHANSHUI_SHADER_KEY,
  createShanshuiShaderBackground,
  createSeededRandom,
  drawCunfaMountains,
  drawInkPineTree,
  drawInkPavilion,
  drawInkBoat,
  drawShanshuiAccents,
  playInkWashSplatter,
  playDualInkReactionWash,
  playSkillInkBloom
} from '@/render'

function createMockGraphics() {
  const calls: string[] = []
  const g: any = {
    scene: {},
    setDepth: vi.fn().mockReturnThis(),
    clear: vi.fn(() => calls.push('clear')),
    destroy: vi.fn(() => {
      g.scene = null
    }),
    fillStyle: vi.fn().mockReturnThis(),
    lineStyle: vi.fn().mockReturnThis(),
    beginPath: vi.fn().mockReturnThis(),
    moveTo: vi.fn((x: number, y: number) => {
      expect(Number.isFinite(x)).toBe(true)
      expect(Number.isFinite(y)).toBe(true)
      return g
    }),
    lineTo: vi.fn((x: number, y: number) => {
      expect(Number.isFinite(x)).toBe(true)
      expect(Number.isFinite(y)).toBe(true)
      return g
    }),
    closePath: vi.fn().mockReturnThis(),
    fillPath: vi.fn().mockReturnThis(),
    strokePath: vi.fn().mockReturnThis(),
    lineBetween: vi.fn((x1: number, y1: number, x2: number, y2: number) => {
      expect(Number.isFinite(x1)).toBe(true)
      expect(Number.isFinite(y1)).toBe(true)
      expect(Number.isFinite(x2)).toBe(true)
      expect(Number.isFinite(y2)).toBe(true)
      return g
    }),
    fillEllipse: vi.fn().mockReturnThis(),
    fillTriangle: vi.fn().mockReturnThis(),
    fillCircle: vi.fn().mockReturnThis()
  }
  return g
}

describe('水墨展示引擎三大核心模块 (Shanshui Shader + Cunfa + InkWash Splatter)', () => {
  it('1. SHANSHUI_FRAGMENT_SHADER 包含必需的 GLSL uniform 与主函数', () => {
    expect(SHANSHUI_SHADER_KEY).toBe('wuxing_shanshui_ink_bg')
    expect(SHANSHUI_FRAGMENT_SHADER).toContain('uniform float time;')
    expect(SHANSHUI_FRAGMENT_SHADER).toContain('uniform vec2 resolution;')
    expect(SHANSHUI_FRAGMENT_SHADER).toContain('uniform float uMist;')
    expect(SHANSHUI_FRAGMENT_SHADER).toContain('uniform float uInk;')
    expect(SHANSHUI_FRAGMENT_SHADER).toContain('uniform float uWater;')
    expect(SHANSHUI_FRAGMENT_SHADER).toContain('gl_FragColor')
  })

  it('2. 非 WebGL 环境下 createShanshuiShaderBackground 安全降级返回 null 不抛异常', () => {
    const mockCanvasScene: any = {
      game: { renderer: { type: 1 } }, // Canvas2D
      cameras: { main: { width: 1280, height: 720 } },
      add: {}
    }
    const handle = createShanshuiShaderBackground(mockCanvasScene, { preset: 'battle' })
    expect(handle).toBeNull()
  })

  it('3. 确定性伪随机 createSeededRandom 相同种子产生一致序列', () => {
    const r1 = createSeededRandom(2026)
    const r2 = createSeededRandom(2026)
    for (let i = 0; i < 10; i++) {
      expect(r1()).toBe(r2())
    }
  })

  it('4. ProceduralCunfaPainter 皴法山峦、古松、凉亭与孤舟绘制无 NaN 坐标', () => {
    const g = createMockGraphics()
    const pts = drawCunfaMountains(g, 1280, 720, {
      seed: 2026,
      baseY: 600,
      amplitude: 90,
      frequency: 0.003,
      fillAlpha: 0.05,
      strokeAlpha: 0.15
    })
    expect(pts.length).toBeGreaterThan(20)
    expect(g.fillPath).toHaveBeenCalled()
    expect(g.strokePath).toHaveBeenCalled()
    expect(g.lineBetween).toHaveBeenCalled()

    drawInkPineTree(g, 120.7, 540.3, 1.0, 101, 0.25)
    drawInkPavilion(g, 980.2, 520.9, 0.9, 0.25)
    drawInkBoat(g, 820.4, 690.1, 0.28)
    expect(g.fillEllipse).toHaveBeenCalled()
    expect(g.fillTriangle).toHaveBeenCalled()
    expect(g.fillCircle).toHaveBeenCalled()
  })

  it('5. drawShanshuiAccents 能为场景一键生成水墨山松图层', () => {
    const g = createMockGraphics()
    const mockScene: any = {
      cameras: { main: { width: 1280, height: 720 } },
      add: { graphics: vi.fn(() => g) }
    }
    const res = drawShanshuiAccents(mockScene, { seed: 42, intensity: 0.8 })
    expect(res).toBe(g)
    expect(g.setDepth).toHaveBeenCalledWith(0)
  })

  it('6. InkWashSplatterFX 单色晕染、相生双色对冲与战法绽放正常执行且不泄漏', () => {
    const created: any[] = []
    let onUpdateFn: ((tw: any) => void) | null = null
    let onCompleteFn: (() => void) | null = null

    const mockScene: any = {
      add: {
        graphics: vi.fn(() => {
          const g = createMockGraphics()
          created.push(g)
          return g
        })
      },
      tweens: {
        addCounter: vi.fn((cfg: any) => {
          onUpdateFn = cfg.onUpdate
          onCompleteFn = cfg.onComplete
          return { stop: vi.fn() }
        })
      },
      events: { once: vi.fn() }
    }

    const g1 = playInkWashSplatter(mockScene, 400, 300, { maxRadius: 50, durationMs: 500 })
    expect(g1).toBeTruthy()
    expect(mockScene.tweens.addCounter).toHaveBeenCalledTimes(1)

    // 模拟动画推进至水痕边阶段与完成销毁
    onUpdateFn?.({ getValue: () => 0.65 })
    expect(g1?.strokePath).toHaveBeenCalled()
    onCompleteFn?.()
    expect(g1?.destroy).toHaveBeenCalled()

    // 测试双色相生对冲晕染（生成 2 团叠加墨晕）与战法绽放
    playDualInkReactionWash(mockScene, 520, 360, 'earth', 'metal', 1.1)
    playSkillInkBloom(mockScene, 300, 260, 'wood', 'ultimate')
    expect(created.length).toBe(4)
  })
})
