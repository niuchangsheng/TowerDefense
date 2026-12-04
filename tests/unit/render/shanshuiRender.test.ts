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
  playSkillInkBloom,
  resolveGeneratingOrder,
  playWeaponAttackFX,
  isRangedWeaponType,
  WuxingBaguaArray,
  drawThreeLevelBodyAura,
  ProceduralWarriorRig,
  getSacredBeastByWuXing,
  playSacredBeastUltimate,
  SACRED_BEAST_META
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
    fillCircle: vi.fn().mockReturnThis(),
    fillRect: vi.fn().mockReturnThis(),
    fillRoundedRect: vi.fn().mockReturnThis(),
    strokeRoundedRect: vi.fn().mockReturnThis(),
    strokeCircle: vi.fn().mockReturnThis(),
    strokeEllipse: vi.fn().mockReturnThis(),
    arc: vi.fn().mockReturnThis()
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

    // 测试双向相生顺序自动归正（先火后木 同样归正为 木催生火）
    expect(resolveGeneratingOrder('wood', 'fire')).toEqual({ catalyst: 'wood', amplified: 'fire' })
    expect(resolveGeneratingOrder('fire', 'wood')).toEqual({ catalyst: 'wood', amplified: 'fire' })
    expect(resolveGeneratingOrder('water', 'wood')).toEqual({ catalyst: 'water', amplified: 'wood' })
    expect(resolveGeneratingOrder('metal', 'earth')).toEqual({ catalyst: 'earth', amplified: 'metal' })
    expect(resolveGeneratingOrder('water', 'metal')).toEqual({ catalyst: 'metal', amplified: 'water' })

    // 测试五大相生对冲具象特效 + 单元素战法绽放均不抛错且正常绘制
    playDualInkReactionWash(mockScene, 520, 360, 'wood', 'fire', 1.1)
    playDualInkReactionWash(mockScene, 520, 360, 'water', 'wood', 1.0)
    playDualInkReactionWash(mockScene, 520, 360, 'fire', 'earth', 1.0)
    playDualInkReactionWash(mockScene, 520, 360, 'earth', 'metal', 1.0)
    playDualInkReactionWash(mockScene, 520, 360, 'metal', 'water', 1.0)
    playSkillInkBloom(mockScene, 300, 260, 'fire', 'normal')
    playSkillInkBloom(mockScene, 300, 260, 'wood', 'ultimate')
    expect(created.length).toBeGreaterThanOrEqual(10)
  })

  it('7. WeaponAttackVisual 区分近战(枪/刀/剑)与远程(弓箭)及脚下五行八卦大阵点亮', () => {
    expect(isRangedWeaponType('bow')).toBe(true)
    expect(isRangedWeaponType('spear')).toBe(false)
    expect(isRangedWeaponType('blade')).toBe(false)
    expect(isRangedWeaponType('sword')).toBe(false)

    const g = createMockGraphics()
    const mockScene: any = {
      add: { graphics: vi.fn(() => g) },
      tweens: {
        addCounter: vi.fn((cfg: any) => {
          cfg.onUpdate?.({ getValue: () => 0.5 })
          cfg.onUpdate?.({ getValue: () => 1.0 })
          cfg.onComplete?.()
          return { stop: vi.fn() }
        })
      },
      events: { once: vi.fn() }
    }

    const hitSpy = vi.fn()
    playWeaponAttackFX(mockScene, { x: 200, y: 300 }, { x: 280, y: 300 }, 'spear', 'water', { onHit: hitSpy })
    playWeaponAttackFX(mockScene, { x: 200, y: 300 }, { x: 280, y: 300 }, 'blade', 'wood', { onHit: hitSpy })
    playWeaponAttackFX(mockScene, { x: 200, y: 300 }, { x: 280, y: 300 }, 'sword', 'metal', { onHit: hitSpy })
    playWeaponAttackFX(mockScene, { x: 200, y: 300 }, { x: 520, y: 300 }, 'bow', 'fire', { enhanced: true, onHit: hitSpy })
    expect(hitSpy).toHaveBeenCalledTimes(4)

    const bagua = new WuxingBaguaArray(mockScene, 400, 360, 140)
    expect(bagua.lightNode('water')).toBe(false)
    expect(bagua.lightNode('wood')).toBe(false)
    expect(bagua.lightNode('fire')).toBe(false)
    expect(bagua.lightNode('earth')).toBe(false)
    expect(bagua.lightNode('metal')).toBe(true)
    expect(bagua.getLitCount()).toBe(5)
    bagua.update(16)
    bagua.resetNodes()
    expect(bagua.getLitCount()).toBe(0)
    bagua.destroy()
  })

  it('8. 宣纸矿物墨韵三阶包覆粒子、2D分层骨架人物与五圣兽终极大招全部正常运行', () => {
    const g = createMockGraphics()
    drawThreeLevelBodyAura(g, 500, 400, { wuXing: 'fire', level: 1, timeSec: 0.5 })
    drawThreeLevelBodyAura(g, 500, 400, { wuXing: 'wood', level: 2, timeSec: 1.2 })
    drawThreeLevelBodyAura(g, 500, 400, { wuXing: 'fire', level: 3, timeSec: 2.0, catalystWuXing: 'wood' })
    expect(g.strokeEllipse).toHaveBeenCalled()
    expect(g.strokePath).toHaveBeenCalled()

    const mockScene: any = {
      cameras: { main: { width: 1280, height: 720, shake: vi.fn() } },
      textures: { exists: vi.fn(() => true) },
      add: {
        graphics: vi.fn(() => createMockGraphics()),
        rectangle: vi.fn(() => ({ scene: {}, setDepth: vi.fn().mockReturnThis(), setScrollFactor: vi.fn().mockReturnThis(), destroy: vi.fn() })),
        image: vi.fn(() => ({ scene: {}, setDepth: vi.fn().mockReturnThis(), setScrollFactor: vi.fn().mockReturnThis(), setAlpha: vi.fn().mockReturnThis(), setScale: vi.fn().mockReturnThis(), setBlendMode: vi.fn().mockReturnThis(), destroy: vi.fn() })),
        container: vi.fn(() => ({ scene: {}, setDepth: vi.fn().mockReturnThis(), setScrollFactor: vi.fn().mockReturnThis(), add: vi.fn().mockReturnThis(), destroy: vi.fn() })),
        text: vi.fn(() => ({ setOrigin: vi.fn().mockReturnThis(), setWordWrapWidth: vi.fn().mockReturnThis() }))
      },
      tweens: {
        add: vi.fn((cfg: any) => {
          cfg.onComplete?.()
          return { stop: vi.fn() }
        })
      }
    }

    // 验证 2D 分层骨架人物全原型（含五大三国统帅独立建模）与四态动画
    for (const arch of [
      'guanyu',
      'zhaoyun',
      'zhangfei',
      'huangzhong',
      'machao',
      'lvbu',
      'boss_zhangjiao',
      'boss_caoren',
      'boss_zhangliao',
      'boss_dongzhuo',
      'elite',
      'minion',
      'minion_heavy',
      'minion_scout'
    ] as const) {
      const rig = new ProceduralWarriorRig(mockScene, 300, 360, arch)
      rig.setState('walk')
      rig.update(16)
      rig.triggerAttack()
      rig.update(200)
      rig.triggerHitFlash()
      rig.update(16)
      rig.destroy()
    }

    // 验证五行→五圣兽映射与终极大招演出
    expect(getSacredBeastByWuXing('wood')).toBe('qinglong')
    expect(getSacredBeastByWuXing('fire')).toBe('zhuque')
    expect(getSacredBeastByWuXing('metal')).toBe('baihu')
    expect(getSacredBeastByWuXing('water')).toBe('xuanwu')
    expect(getSacredBeastByWuXing('earth')).toBe('qilin')
    expect(Object.keys(SACRED_BEAST_META)).toHaveLength(5)
    expect(SACRED_BEAST_META.zhuque.heroName).toBe('黄忠')
    expect(SACRED_BEAST_META.qilin.heroName).toBe('张飞')

    mockScene.add.graphics.mockClear()
    const onDone = vi.fn()
    playSacredBeastUltimate(mockScene, 'qilin', { onComplete: onDone })
    expect(mockScene.add.image).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), 'beast_qilin')
    const createdImg = mockScene.add.image.mock.results[0].value
    // 圣兽法相必须投影在敌军(10)与武将(15)之下（默认 depth=7），且不再绘制遮屏黑底云团（仅 1 个脚下气环 graphics）
    expect(createdImg.setDepth).toHaveBeenCalledWith(7)
    expect(mockScene.add.graphics).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalled()
  })
})
