import type Phaser from 'phaser'

/**
 * 路线 A · 零素材 2D 分层骨架程序化人物建模 (Procedural 2D Warrior Rig)
 *
 * 将每个武将/敌军拆分为 5 个独立可动层，以纯矢量工笔墨线 + 国画设色实时驱动：
 * 1. cape（飘动披风 / 战旗：正弦布料波浪）
 * 2. legs（双腿与战靴：武将稳扎马步，敌军行军迈步循环）
 * 3. torso（2.5 头身甲胄躯干：兽面肩甲、护心镜、鎏金束带、战裙甲片与呼吸微浮）
 * 4. head（特征冠冕/兜鍪/美髯/吕布双长雉鸡翎）
 * 5. weaponArm（真实持械挥斩/突刺/拉弓前臂）
 */

export type WarriorArchetype =
  | 'guanyu'
  | 'zhaoyun'
  | 'zhangfei'
  | 'huangzhong'
  | 'machao'
  | 'lvbu'
  | 'elite'
  | 'minion'
  | 'troop_spearman'
  | 'troop_archer'
  | 'troop_cavalry'
  | 'troop_swordsman'

export type WarriorAnimState = 'idle' | 'walk' | 'attack' | 'hit'

interface ArchetypeStyle {
  cape: number | null
  armor: number
  trim: number
  skin: number
  weapon: 'guandao' | 'spear' | 'snake' | 'bow' | 'sword' | 'halberd' | 'axe' | 'dao'
  baseScale: number
}

const ARCHETYPE_STYLES: Record<WarriorArchetype, ArchetypeStyle> = {
  guanyu:     { cape: 0x1f4d32, armor: 0x274231, trim: 0xc99732, skin: 0xc46a54, weapon: 'guandao',  baseScale: 1.0 },
  zhaoyun:    { cape: 0x2b5d85, armor: 0xd4dde4, trim: 0x5685a8, skin: 0xedd8c4, weapon: 'spear',    baseScale: 1.0 },
  zhangfei:   { cape: 0x9e261e, armor: 0x24201d, trim: 0xc99732, skin: 0x9c7862, weapon: 'snake',    baseScale: 1.04 },
  huangzhong: { cape: 0x8c5a22, armor: 0x594228, trim: 0xd9a844, skin: 0xe6cdb4, weapon: 'bow',      baseScale: 0.98 },
  machao:     { cape: 0xd8e0e6, armor: 0x8c99a4, trim: 0xd9b24c, skin: 0xefdcca, weapon: 'sword',    baseScale: 1.0 },
  lvbu:            { cape: 0x9e1b18, armor: 0x1c1817, trim: 0xd9a438, skin: 0xe8ceb8, weapon: 'halberd',  baseScale: 1.2 },
  elite:           { cape: 0x6e221c, armor: 0x2c2622, trim: 0xa67c37, skin: 0xd8be9e, weapon: 'axe',      baseScale: 0.95 },
  minion:          { cape: null,     armor: 0x4a4035, trim: 0xc49430, skin: 0xdfc5a8, weapon: 'dao',      baseScale: 0.8 },
  troop_spearman:  { cape: null,     armor: 0x3b4852, trim: 0xb88b3a, skin: 0xe6cdb4, weapon: 'spear',    baseScale: 0.86 },
  troop_archer:    { cape: 0x4b5c47, armor: 0x454d3e, trim: 0xb88b3a, skin: 0xe6cdb4, weapon: 'bow',      baseScale: 0.84 },
  troop_cavalry:   { cape: 0x8c2a22, armor: 0x3a3d42, trim: 0xc99732, skin: 0xedd8c4, weapon: 'spear',    baseScale: 0.92 },
  troop_swordsman: { cape: null,     armor: 0x4c4239, trim: 0xc49430, skin: 0xe6cdb4, weapon: 'dao',      baseScale: 0.86 }
}

export class ProceduralWarriorRig {
  private g: Phaser.GameObjects.Graphics | null = null
  private state: WarriorAnimState = 'idle'
  private elapsedSec = 0
  private attackProgress = 0
  private hitFlashSec = 0
  private facing = 1
  private style: ArchetypeStyle

  constructor(
    private scene: Phaser.Scene,
    public x: number,
    public y: number,
    public readonly archetype: WarriorArchetype,
    private scale = 0.42,
    depth = 14
  ) {
    this.style = ARCHETYPE_STYLES[archetype] ?? ARCHETYPE_STYLES.minion
    if (scene?.add?.graphics) {
      this.g = scene.add.graphics()
      this.g.setDepth(depth)
      this.redraw()
    }
  }

  public setPosition(x: number, y: number): void {
    this.x = Math.round(x)
    this.y = Math.round(y)
  }

  public setFacing(dir: 1 | -1): void {
    this.facing = dir
  }

  public setState(state: WarriorAnimState): void {
    this.state = state
    if (state === 'attack') this.attackProgress = 0
    if (state === 'hit') this.hitFlashSec = 0.16
  }

  public triggerAttack(): void {
    this.state = 'attack'
    this.attackProgress = 0
  }

  public triggerHitFlash(durationSec = 0.14): void {
    this.hitFlashSec = durationSec
  }

  public update(deltaMs: number): void {
    const dt = deltaMs * 0.001
    this.elapsedSec += dt
    if (this.hitFlashSec > 0) this.hitFlashSec = Math.max(0, this.hitFlashSec - dt)
    if (this.state === 'attack') {
      this.attackProgress += dt / 0.42
      if (this.attackProgress >= 1) {
        this.attackProgress = 0
        this.state = 'idle'
      }
    }
    this.redraw()
  }

  public redraw(): void {
    if (!this.g || !this.g.scene) return
    const g = this.g
    g.clear()

    const s = this.scale * this.style.baseScale
    const f = this.facing
    const t = this.elapsedSec
    const breath = Math.sin(t * 3.2) * 2.2
    const walkCycle = this.state === 'walk' ? t * 8.5 : 0
    const walkBob = this.state === 'walk' ? Math.abs(Math.sin(walkCycle)) * 5 : 0
    const isFlash = this.hitFlashSec > 0

    let atkLunge = 0
    let armLift = 0
    if (this.state === 'attack') {
      const p = Math.min(1, this.attackProgress)
      if (this.style.weapon === 'spear' || this.style.weapon === 'snake' || this.style.weapon === 'halberd') {
        const thrust = p < 0.25 ? -0.35 * (p / 0.25) : (p < 0.55 ? -0.35 + 1.35 * ((p - 0.25) / 0.3) : Math.max(0, 1 - (p - 0.55) / 0.45))
        atkLunge = thrust * 20
        armLift = thrust * 14
      } else if (this.style.weapon !== 'bow') {
        const swing = p < 0.3 ? -(p / 0.3) : (p < 0.6 ? -1 + 2.2 * ((p - 0.3) / 0.3) : 1.2 * Math.max(0, 1 - (p - 0.6) / 0.4))
        atkLunge = Math.max(0, swing) * 14
        armLift = swing * 24
      }
    }

    const ox = Math.round(this.x + atkLunge * s * f)
    const oy = Math.round(this.y - walkBob * s)
    const px = (lx: number): number => ox + lx * s * f
    const py = (ly: number): number => oy + ly * s

    // 地面淡墨投影
    g.fillStyle(0x26201a, 0.2)
    g.fillEllipse(ox, this.y + 4 * s, 74 * s, 20 * s)

    // Layer 1: 飘动披风
    if (this.style.cape !== null) {
      const wave = Math.sin(t * 4.2) * 8
      g.fillStyle(this.style.cape, 0.96)
      g.fillTriangle(px(-12), py(-92 + breath), px(-52 + wave), py(-10), px(-8), py(-14))
      g.lineStyle(Math.max(1.1, 2.0 * s), 0x1a1714, 0.85)
      g.lineBetween(px(-12), py(-92 + breath), px(-52 + wave), py(-10))
      g.lineStyle(Math.max(1, 1.8 * s), this.style.trim, 0.9)
      g.lineBetween(px(-50 + wave), py(-11), px(-10), py(-14))
    }

    // Layer 2: 双腿迈步与战靴
    const legSwing = this.state === 'walk' ? Math.sin(walkCycle) * 13 : 0
    g.lineStyle(Math.max(2, 10 * s), 0x1e1a17, 1)
    g.lineBetween(px(-10), py(-42), px(-10 - legSwing), py(-6))
    g.lineBetween(px(10), py(-42), px(10 + legSwing), py(-6))

    // Layer 3: 分层甲胄躯干（战裙 + 胸甲 + 鎏金束带 + 护心镜 + 兽面肩甲）
    g.fillStyle(isFlash ? 0xffffff : this.style.armor, 1)
    g.fillRoundedRect(
      Math.min(px(-22), px(22)),
      py(-98 + breath),
      Math.abs(44 * s),
      Math.abs(68 * s),
      Math.max(2, 6 * s)
    )
    g.lineStyle(Math.max(1, 1.8 * s), 0x1a1714, 0.9)
    g.strokeRoundedRect(
      Math.min(px(-22), px(22)),
      py(-98 + breath),
      Math.abs(44 * s),
      Math.abs(68 * s),
      Math.max(2, 6 * s)
    )
    // 鎏金腰带 & 护心镜 & 左右肩甲（焦墨提边增强工笔清晰度）
    g.fillStyle(this.style.trim, 1)
    g.fillRect(Math.min(px(-21), px(21)), py(-60 + breath), Math.abs(42 * s), Math.max(2, 6 * s))
    g.fillCircle(px(0), py(-78 + breath), Math.max(2, 8.5 * s))
    g.fillEllipse(px(-23), py(-92 + breath), Math.max(3, 18 * s), Math.max(2, 13 * s))
    g.fillEllipse(px(23), py(-92 + breath), Math.max(3, 18 * s), Math.max(2, 13 * s))
    g.lineStyle(Math.max(1.1, 2.2 * s), 0x1a1714, 0.88)
    g.strokeEllipse(px(-23), py(-92 + breath), Math.max(3, 18 * s), Math.max(2, 13 * s))
    g.strokeEllipse(px(23), py(-92 + breath), Math.max(3, 18 * s), Math.max(2, 13 * s))

    // Layer 4: 特征头部（冠冕 / 长髯 / 吕布双长雉鸡翎）
    const hy = -116 + breath
    g.fillStyle(isFlash ? 0xffffff : this.style.skin, 1)
    g.fillCircle(px(0), py(hy), Math.max(3, 16 * s))
    g.lineStyle(Math.max(1, 1.8 * s), 0x1a1714, 0.9)
    g.strokeCircle(px(0), py(hy), Math.max(3, 16 * s))

    if (this.archetype === 'guanyu') {
      g.fillStyle(0x1f4d32, 1)
      g.fillRoundedRect(Math.min(px(-17), px(17)), py(hy - 18), Math.abs(34 * s), Math.abs(12 * s), Math.max(1, 4 * s))
      g.lineStyle(Math.max(1.2, 3 * s), 0x141210, 0.95)
      const bw = Math.sin(t * 3.5) * 3
      g.lineBetween(px(-3), py(hy + 10), px(-2 + bw), py(hy + 42))
      g.lineBetween(px(4), py(hy + 10), px(6 + bw), py(hy + 44))
    } else if (this.archetype === 'lvbu') {
      // 束发紫金冠 + 两条随风大摆长雉鸡翎
      g.fillStyle(0xd9a438, 1)
      g.fillRoundedRect(Math.min(px(-10), px(10)), py(hy - 28), Math.abs(20 * s), Math.abs(14 * s), Math.max(1, 3 * s))
      const fw = Math.sin(t * 4.5) * 10
      g.lineStyle(Math.max(1.2, 2.8 * s), 0xa8241e, 0.95)
      g.lineBetween(px(-2), py(hy - 26), px(-58 + fw), py(hy - 56))
      g.lineBetween(px(-58 + fw), py(hy - 56), px(-78 + fw), py(hy - 18))
      g.lineBetween(px(3), py(hy - 26), px(-40 + fw), py(hy - 72))
    } else if (this.archetype === 'zhaoyun') {
      g.fillStyle(0xcbd5e1, 1)
      g.fillCircle(px(0), py(hy - 8), Math.max(2, 14 * s))
      g.lineStyle(Math.max(1.2, 3.2 * s), 0xffffff, 0.95)
      g.lineBetween(px(0), py(hy - 20), px(-26 + Math.sin(t * 5) * 4), py(hy - 22))
    } else if (this.archetype === 'huangzhong') {
      g.fillStyle(0xc99732, 1)
      g.fillCircle(px(0), py(hy - 8), Math.max(2, 14 * s))
      g.lineStyle(Math.max(1.2, 2.6 * s), 0xf0ece2, 0.95)
      g.lineBetween(px(-2), py(hy + 10), px(0), py(hy + 32))
    } else {
      g.fillStyle(this.style.trim, 1)
      g.fillRect(Math.min(px(-16), px(16)), py(hy - 12), Math.abs(32 * s), Math.max(2, 5 * s))
    }

    // Layer 5: 持械前臂与兵器
    const handX = px(28 + atkLunge * 0.4)
    const handY = py(-72 + breath + armLift)
    g.lineStyle(Math.max(1.5, 6 * s), 0x1a1714, 1)
    g.lineBetween(px(14), py(-82 + breath), handX, handY)

    if (this.style.weapon === 'bow') {
      g.lineStyle(Math.max(1.2, 3.2 * s), 0x6e441e, 1)
      g.strokeEllipse(handX + 8 * s * f, handY, Math.max(4, 22 * s), Math.max(8, 66 * s))
    } else {
      const tipX = handX + 38 * s * f
      const tipY = handY - 56 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.2, 3.2 * s), 0x4a3220, 1)
      g.lineBetween(handX - 18 * s * f, handY + 28 * s, tipX, tipY)
      g.fillStyle(0xe8eef2, 0.96)
      g.fillTriangle(tipX + 12 * s * f, tipY - 16 * s, tipX - 6 * s * f, tipY - 4 * s, tipX + 6 * s * f, tipY + 6 * s)
    }
  }

  public destroy(): void {
    if (this.g && this.g.scene) {
      this.g.destroy()
    }
    this.g = null
  }
}
