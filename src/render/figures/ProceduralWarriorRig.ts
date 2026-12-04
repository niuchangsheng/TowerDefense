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
  | 'boss_zhangjiao'
  | 'boss_caoren'
  | 'boss_zhangliao'
  | 'boss_dongzhuo'
  | 'elite'
  | 'minion'
  | 'minion_heavy'
  | 'minion_scout'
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
  weapon:
    | 'guandao'
    | 'spear'
    | 'snake'
    | 'bow'
    | 'sword'
    | 'halberd'
    | 'axe'
    | 'dao'
    | 'staff'
    | 'greatshield'
    | 'yueji'
    | 'mace'
  baseScale: number
  torsoWidthScale?: number
}

const ARCHETYPE_STYLES: Record<WarriorArchetype, ArchetypeStyle> = {
  guanyu:          { cape: 0x1f4d32, armor: 0x274231, trim: 0xc99732, skin: 0xc46a54, weapon: 'guandao',     baseScale: 1.0 },
  zhaoyun:         { cape: 0x2b5d85, armor: 0xd4dde4, trim: 0x5685a8, skin: 0xedd8c4, weapon: 'spear',       baseScale: 1.0 },
  zhangfei:        { cape: 0x9e261e, armor: 0x24201d, trim: 0xc99732, skin: 0x9c7862, weapon: 'snake',       baseScale: 1.04 },
  huangzhong:      { cape: 0x8c5a22, armor: 0x594228, trim: 0xd9a844, skin: 0xe6cdb4, weapon: 'bow',         baseScale: 0.98 },
  machao:          { cape: 0xd8e0e6, armor: 0x8c99a4, trim: 0xd9b24c, skin: 0xefdcca, weapon: 'sword',       baseScale: 1.0 },
  // 三国五大统帅 Boss 各自专属剪影、设色与兵器
  lvbu:            { cape: 0x9e1b18, armor: 0x1c1817, trim: 0xd9a438, skin: 0xe8ceb8, weapon: 'halberd',     baseScale: 1.22, torsoWidthScale: 1.04 },
  boss_zhangjiao:  { cape: 0xd9a834, armor: 0x3b5239, trim: 0xe8be48, skin: 0xe8d5bc, weapon: 'staff',       baseScale: 1.15, torsoWidthScale: 0.92 },
  boss_caoren:     { cape: 0x283f5e, armor: 0x26303b, trim: 0xcbd5df, skin: 0xdfc4a6, weapon: 'greatshield', baseScale: 1.18, torsoWidthScale: 1.18 },
  boss_zhangliao:  { cape: 0x1e567d, armor: 0x234763, trim: 0x8bc4e0, skin: 0xebd7c3, weapon: 'yueji',       baseScale: 1.14, torsoWidthScale: 0.96 },
  boss_dongzhuo:   { cape: 0x6b2218, armor: 0x472d1f, trim: 0xd99a32, skin: 0xd6b094, weapon: 'mace',        baseScale: 1.26, torsoWidthScale: 1.34 },
  elite:           { cape: 0x6e221c, armor: 0x2c2622, trim: 0xa67c37, skin: 0xd8be9e, weapon: 'axe',         baseScale: 0.95 },
  minion:          { cape: null,     armor: 0x4a4035, trim: 0xc49430, skin: 0xdfc5a8, weapon: 'dao',         baseScale: 0.8 },
  minion_heavy:    { cape: null,     armor: 0x2c343d, trim: 0x9aa6b2, skin: 0xd8be9e, weapon: 'axe',         baseScale: 0.88 },
  minion_scout:    { cape: 0x35647c, armor: 0x354954, trim: 0xd9a844, skin: 0xebd4ba, weapon: 'spear',       baseScale: 0.76 },
  troop_spearman:  { cape: null,     armor: 0x3b4852, trim: 0xb88b3a, skin: 0xe6cdb4, weapon: 'spear',       baseScale: 0.86 },
  troop_archer:    { cape: 0x4b5c47, armor: 0x454d3e, trim: 0xb88b3a, skin: 0xe6cdb4, weapon: 'bow',         baseScale: 0.84 },
  troop_cavalry:   { cape: 0x8c2a22, armor: 0x3a3d42, trim: 0xc99732, skin: 0xedd8c4, weapon: 'spear',       baseScale: 0.92 },
  troop_swordsman: { cape: null,     armor: 0x4c4239, trim: 0xc49430, skin: 0xe6cdb4, weapon: 'dao',         baseScale: 0.86 }
}

export class ProceduralWarriorRig {
  private g: Phaser.GameObjects.Graphics | null = null
  private state: WarriorAnimState = 'idle'
  private elapsedSec = 0
  private attackProgress = 0
  private hitFlashSec = 0
  private hitRecoilSec = 0
  private opacity = 1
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
    this.hitRecoilSec = 0.12
  }

  public setOpacity(alpha: number): void {
    this.opacity = Math.max(0.25, Math.min(1, alpha))
  }

  public update(deltaMs: number): void {
    const dt = deltaMs * 0.001
    this.elapsedSec += dt
    if (this.hitFlashSec > 0) this.hitFlashSec = Math.max(0, this.hitFlashSec - dt)
    if (this.hitRecoilSec > 0) this.hitRecoilSec = Math.max(0, this.hitRecoilSec - dt)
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
    const a = this.opacity
    const breath = Math.sin(t * 3.2) * 2.2
    const strideFreq =
      this.archetype === 'minion_scout'
        ? 12.2
        : this.archetype === 'boss_zhangliao'
          ? 11.2
          : this.archetype === 'boss_dongzhuo'
            ? 5.4
            : this.archetype === 'minion_heavy' || this.archetype === 'boss_caoren'
              ? 6.4
              : 8.5
    const walkCycle = this.state === 'walk' ? t * strideFreq : 0
    const walkBob =
      this.state === 'walk'
        ? Math.abs(Math.sin(walkCycle)) *
          (this.archetype === 'minion_scout' || this.archetype === 'boss_zhangliao' ? 6.5 : this.archetype === 'boss_dongzhuo' ? 3.5 : 5)
        : 0
    const isFlash = this.hitFlashSec > 0
    const recoilT = this.hitRecoilSec > 0 ? this.hitRecoilSec / 0.12 : 0
    const recoilShift = recoilT > 0 ? -Math.sin(recoilT * Math.PI) * 9 : 0
    const squashX = 1 + recoilT * 0.14
    const squashY = 1 - recoilT * 0.10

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

    const ox = Math.round(this.x + (atkLunge + recoilShift) * s * f)
    const oy = Math.round(this.y - walkBob * s)
    const px = (lx: number): number => ox + lx * s * squashX * f
    const py = (ly: number): number => oy + ly * s * squashY

    // 地面淡墨投影
    g.fillStyle(0x26201a, 0.22 * a)
    g.fillEllipse(ox, this.y + 4 * s, 74 * s, 20 * s)

    // Layer 1: 飘动披风
    if (this.style.cape !== null) {
      const wave = Math.sin(t * 4.2) * 8
      g.fillStyle(isFlash ? 0xfaf6ee : this.style.cape, 0.96 * a)
      g.fillTriangle(px(-12), py(-92 + breath), px(-54 + wave), py(-10), px(-8), py(-14))
      g.lineStyle(Math.max(1.1, 2.0 * s), 0x1a1714, 0.85 * a)
      g.lineBetween(px(-12), py(-92 + breath), px(-54 + wave), py(-10))
      g.lineStyle(Math.max(1, 1.8 * s), this.style.trim, 0.9 * a)
      g.lineBetween(px(-52 + wave), py(-11), px(-10), py(-14))
    }

    // Layer 2: 双腿迈步与战靴
    const legSwing = this.state === 'walk' ? Math.sin(walkCycle) * 13 : 0
    g.lineStyle(Math.max(2.2, 10.5 * s), 0x1e1a17, a)
    g.lineBetween(px(-10), py(-42), px(-10 - legSwing), py(-6))
    g.lineBetween(px(10), py(-42), px(10 + legSwing), py(-6))

    // Layer 3: 分层甲胄躯干（按体型缩放区分魁梧巨魁董卓/重盾曹仁/修长道魁张角/轻捷张辽）
    const tw = this.style.torsoWidthScale ?? 1.0
    const halfBody = 22 * tw
    g.fillStyle(isFlash ? 0xffffff : this.style.armor, a)
    g.fillRoundedRect(
      Math.min(px(-halfBody), px(halfBody)),
      py(-98 + breath),
      Math.abs(halfBody * 2 * s * squashX),
      Math.abs(68 * s * squashY),
      Math.max(2, 6 * s)
    )
    g.lineStyle(Math.max(1.1, 2.0 * s), 0x1a1714, 0.92 * a)
    g.strokeRoundedRect(
      Math.min(px(-halfBody), px(halfBody)),
      py(-98 + breath),
      Math.abs(halfBody * 2 * s * squashX),
      Math.abs(68 * s * squashY),
      Math.max(2, 6 * s)
    )

    // 张角专属宽摆道袍下裙 + 身后漂浮太平青玉灵符
    if (this.archetype === 'boss_zhangjiao') {
      g.fillStyle(isFlash ? 0xffffff : 0x2e4530, 0.95 * a)
      g.fillTriangle(px(-28), py(-14), px(28), py(-14), px(0), py(-68 + breath))
      g.lineStyle(Math.max(1.0, 1.8 * s), 0xe8be48, 0.86 * a)
      g.lineBetween(px(-26), py(-15), px(26), py(-15))
      // 飘浮道符（左右微浮）
      const floatA = Math.sin(t * 4.0) * 6
      const floatB = Math.cos(t * 3.6) * 6
      g.fillStyle(0xf2cf66, 0.92 * a)
      g.fillRect(px(-42), py(-110 + floatA), Math.max(3, 8 * s), Math.max(5, 16 * s))
      g.fillRect(px(-36), py(-76 + floatB), Math.max(3, 7 * s), Math.max(5, 14 * s))
      g.lineStyle(1, 0xa8241e, 0.85 * a)
      g.lineBetween(px(-38), py(-107 + floatA), px(-38), py(-97 + floatA))
    }

    // 鎏金腰带 & 护心镜 & 左右肩甲（董卓配厚重西凉狼裘毛领）
    g.fillStyle(isFlash ? 0xffffff : this.style.trim, a)
    g.fillRect(Math.min(px(-(halfBody - 1)), px(halfBody - 1)), py(-60 + breath), Math.abs((halfBody * 2 - 2) * s * squashX), Math.max(2, 6 * s))
    g.fillCircle(px(0), py(-78 + breath), Math.max(2.2, (this.archetype === 'boss_dongzhuo' ? 10.5 : 8.5) * s))
    if (this.archetype === 'boss_dongzhuo') {
      // 厚实西凉狼裘大毛领（一眼认出董卓暴师巨魁）
      g.fillStyle(isFlash ? 0xffffff : 0x7c6650, 0.96 * a)
      g.fillEllipse(px(0), py(-94 + breath), Math.max(8, 76 * s), Math.max(5, 24 * s))
      g.lineStyle(Math.max(1.2, 2.2 * s), 0x291e17, 0.88 * a)
      g.strokeEllipse(px(0), py(-94 + breath), Math.max(8, 76 * s), Math.max(5, 24 * s))
    } else {
      const shOff = halfBody + 1
      g.fillEllipse(px(-shOff), py(-92 + breath), Math.max(3, 19 * s), Math.max(2, 14 * s))
      g.fillEllipse(px(shOff), py(-92 + breath), Math.max(3, 19 * s), Math.max(2, 14 * s))
      g.lineStyle(Math.max(1.1, 2.2 * s), 0x1a1714, 0.88 * a)
      g.strokeEllipse(px(-shOff), py(-92 + breath), Math.max(3, 19 * s), Math.max(2, 14 * s))
      g.strokeEllipse(px(shOff), py(-92 + breath), Math.max(3, 19 * s), Math.max(2, 14 * s))
    }

    // Layer 4: 特征头部（五虎各自专属冠冕/长髯/翎羽 + 吕布双长雉鸡翎）
    const hy = -116 + breath
    g.fillStyle(isFlash ? 0xffffff : this.style.skin, a)
    g.fillCircle(px(0), py(hy), Math.max(3, 16 * s))
    g.lineStyle(Math.max(1.1, 1.9 * s), 0x1a1714, 0.92 * a)
    g.strokeCircle(px(0), py(hy), Math.max(3, 16 * s))

    if (this.archetype === 'guanyu') {
      // 绿缎武圣巾 + 飘逸长美髯
      g.fillStyle(0x1f4d32, a)
      g.fillRoundedRect(Math.min(px(-17), px(17)), py(hy - 18), Math.abs(34 * s), Math.abs(12 * s), Math.max(1, 4 * s))
      g.lineStyle(Math.max(1.2, 3.2 * s), 0x141210, 0.96 * a)
      const bw = Math.sin(t * 3.5) * 3
      g.lineBetween(px(-3), py(hy + 10), px(-2 + bw), py(hy + 44))
      g.lineBetween(px(4), py(hy + 10), px(6 + bw), py(hy + 46))
    } else if (this.archetype === 'zhangfei') {
      // 燕颔虎须 + 鎏金赤红战盔顶缨
      g.fillStyle(0x2c241f, a)
      g.fillCircle(px(0), py(hy - 9), Math.max(2.5, 15 * s))
      g.fillStyle(0xb52b22, a)
      g.fillTriangle(px(-6), py(hy - 20), px(0), py(hy - 36), px(7), py(hy - 20))
      g.lineStyle(Math.max(1.4, 3.6 * s), 0x141210, 0.96 * a)
      g.lineBetween(px(-9), py(hy + 6), px(-13), py(hy + 22))
      g.lineBetween(px(0), py(hy + 9), px(0), py(hy + 26))
      g.lineBetween(px(9), py(hy + 6), px(13), py(hy + 22))
    } else if (this.archetype === 'machao') {
      // 狮盔兽面银甲 + 锦马鎏金额饰与白翎
      g.fillStyle(0xc9d4de, a)
      g.fillCircle(px(0), py(hy - 9), Math.max(2.5, 15 * s))
      g.fillStyle(0xd9b24c, a)
      g.fillTriangle(px(-8), py(hy - 14), px(0), py(hy - 27), px(8), py(hy - 14))
      g.lineStyle(Math.max(1.2, 2.8 * s), 0xf8fafc, 0.96 * a)
      g.lineBetween(px(0), py(hy - 25), px(-24 + Math.sin(t * 5.2) * 5), py(hy - 32))
    } else if (this.archetype === 'lvbu') {
      // 吕布：束发紫金冠 + 两条随风大摆长雉鸡翎
      g.fillStyle(0xd9a438, a)
      g.fillRoundedRect(Math.min(px(-11), px(11)), py(hy - 30), Math.abs(22 * s), Math.abs(15 * s), Math.max(1, 3 * s))
      const fw = Math.sin(t * 4.5) * 11
      g.lineStyle(Math.max(1.4, 3.2 * s), 0xa8241e, 0.96 * a)
      g.lineBetween(px(-2), py(hy - 28), px(-62 + fw), py(hy - 58))
      g.lineBetween(px(-62 + fw), py(hy - 58), px(-84 + fw), py(hy - 16))
      g.lineBetween(px(3), py(hy - 28), px(-44 + fw), py(hy - 76))
    } else if (this.archetype === 'boss_zhangjiao') {
      // 张角：苍天黄巾高耸九梁道冠 + 飘逸雪白长道须 + 黄巾双飘带
      g.fillStyle(0xe5b73b, a)
      g.fillRect(Math.min(px(-17), px(17)), py(hy - 16), Math.abs(34 * s), Math.max(2.5, 7 * s))
      g.fillRoundedRect(Math.min(px(-11), px(11)), py(hy - 36), Math.abs(22 * s), Math.abs(22 * s), Math.max(2, 4 * s))
      g.fillStyle(0x4cb874, a)
      g.fillCircle(px(0), py(hy - 26), Math.max(2, 4.8 * s))
      const rbW = Math.sin(t * 5) * 7
      g.lineStyle(Math.max(1.3, 2.8 * s), 0xe5b73b, 0.94 * a)
      g.lineBetween(px(-15), py(hy - 12), px(-38), py(hy - 4 + rbW))
      g.lineStyle(Math.max(1.3, 3.2 * s), 0xf4f0e6, 0.96 * a)
      g.lineBetween(px(-4), py(hy + 10), px(-6), py(hy + 42))
      g.lineBetween(px(4), py(hy + 10), px(6), py(hy + 44))
    } else if (this.archetype === 'boss_caoren') {
      // 曹仁：魏武玄铁重兜鍪 + 双侧铁翼护耳 + 苍白直立战缨
      g.fillStyle(0x232d38, a)
      g.fillCircle(px(0), py(hy - 9), Math.max(3, 17 * s))
      g.fillStyle(0xc8d2dc, a)
      g.fillRect(Math.min(px(-16), px(16)), py(hy - 10), Math.abs(32 * s), Math.max(2.5, 5.5 * s))
      g.fillTriangle(px(-14), py(hy - 12), px(-25), py(hy - 28), px(-8), py(hy - 18))
      g.fillTriangle(px(14), py(hy - 12), px(25), py(hy - 28), px(8), py(hy - 18))
      g.lineStyle(Math.max(1.5, 3.5 * s), 0xeef3f7, 0.95 * a)
      g.lineBetween(px(0), py(hy - 24), px(-4), py(hy - 44))
    } else if (this.archetype === 'boss_zhangliao') {
      // 张辽：逍遥津寒霜锐盔 + 双道疾风后掠青银鹰翎
      g.fillStyle(0x1f4968, a)
      g.fillCircle(px(0), py(hy - 9), Math.max(2.5, 15.5 * s))
      g.fillStyle(0x9bd0eb, a)
      g.fillTriangle(px(-9), py(hy - 14), px(0), py(hy - 30), px(9), py(hy - 14))
      const windL = Math.sin(t * 9.5) * 8
      g.lineStyle(Math.max(1.4, 3.2 * s), 0x8bc4e0, 0.96 * a)
      g.lineBetween(px(-4), py(hy - 22), px(-46), py(hy - 34 + windL))
      g.lineStyle(Math.max(1.2, 2.5 * s), 0xe6f4fb, 0.92 * a)
      g.lineBetween(px(-8), py(hy - 16), px(-40), py(hy - 18 + windL * 0.8))
    } else if (this.archetype === 'boss_dongzhuo') {
      // 董卓：相国鎏金虎头冠 + 宽阔虬髯黑须
      g.fillStyle(0xd99a32, a)
      g.fillRoundedRect(Math.min(px(-16), px(16)), py(hy - 26), Math.abs(32 * s), Math.abs(16 * s), Math.max(2, 4 * s))
      g.fillStyle(0x9e1b18, a)
      g.fillCircle(px(0), py(hy - 18), Math.max(2.2, 5.2 * s))
      g.fillStyle(0x1b1613, 0.95 * a)
      g.fillEllipse(px(0), py(hy + 15), Math.max(5, 34 * s), Math.max(4, 20 * s))
    } else if (this.archetype === 'zhaoyun') {
      // 亮银战盔 + 飞扬白缨
      g.fillStyle(0xcbd5e1, a)
      g.fillCircle(px(0), py(hy - 8), Math.max(2, 14 * s))
      g.lineStyle(Math.max(1.2, 3.2 * s), 0xffffff, 0.96 * a)
      g.lineBetween(px(0), py(hy - 20), px(-28 + Math.sin(t * 5) * 4), py(hy - 22))
    } else if (this.archetype === 'huangzhong') {
      // 鎏金老将盔 + 银白长须
      g.fillStyle(0xc99732, a)
      g.fillCircle(px(0), py(hy - 8), Math.max(2, 14 * s))
      g.lineStyle(Math.max(1.2, 2.8 * s), 0xf0ece2, 0.96 * a)
      g.lineBetween(px(-3), py(hy + 10), px(-1), py(hy + 34))
      g.lineBetween(px(3), py(hy + 10), px(5), py(hy + 32))
    } else if (this.archetype === 'elite') {
      // 渠帅角盔
      g.fillStyle(0x3a2e26, a)
      g.fillCircle(px(0), py(hy - 8), Math.max(2, 14 * s))
      g.lineStyle(Math.max(1.2, 2.6 * s), 0xc89b3c, 0.95 * a)
      g.lineBetween(px(-10), py(hy - 14), px(-18), py(hy - 28))
      g.lineBetween(px(10), py(hy - 14), px(18), py(hy - 28))
    } else if (this.archetype === 'minion_heavy') {
      // 玄铁圆顶重甲盔 + 眉心铁护额
      g.fillStyle(0x283038, a)
      g.fillCircle(px(0), py(hy - 8), Math.max(2.4, 15.5 * s))
      g.fillStyle(0x9aa6b2, a)
      g.fillRect(Math.min(px(-15), px(15)), py(hy - 9), Math.abs(30 * s), Math.max(2, 4.5 * s))
    } else if (this.archetype === 'minion_scout') {
      // 轻锐斥候：黄巾抹额 + 脑后疾风青色长飘带
      g.fillStyle(this.style.trim, a)
      g.fillRect(Math.min(px(-16), px(16)), py(hy - 12), Math.abs(32 * s), Math.max(2, 5 * s))
      const tailWave = Math.sin(t * 11) * 7
      g.lineStyle(Math.max(1.3, 3.0 * s), 0x3b6e85, 0.94 * a)
      g.lineBetween(px(-14), py(hy - 10), px(-36), py(hy - 16 + tailWave))
      g.lineBetween(px(-14), py(hy - 6), px(-32), py(hy - 2 + tailWave * 0.7))
    } else {
      // 黄巾抹额
      g.fillStyle(this.style.trim, a)
      g.fillRect(Math.min(px(-16), px(16)), py(hy - 12), Math.abs(32 * s), Math.max(2, 5.5 * s))
    }

    // 重甲敌军前侧玄铁包边大方盾（0.3 秒一眼识别高甲/坚韧目标）
    if (this.archetype === 'minion_heavy') {
      const shW = Math.max(4, 22 * s)
      const shH = Math.max(6, 44 * s)
      const shX = Math.min(px(10), px(10 + 22))
      const shY = py(-90 + breath)
      g.fillStyle(isFlash ? 0xffffff : 0x35404b, 0.96 * a)
      g.fillRoundedRect(shX, shY, shW, shH, Math.max(2, 4 * s))
      g.lineStyle(Math.max(1.2, 2.4 * s), 0xc89b3c, 0.92 * a)
      g.strokeRoundedRect(shX, shY, shW, shH, Math.max(2, 4 * s))
      g.fillStyle(0xc89b3c, 0.95 * a)
      g.fillCircle(shX + shW / 2, shY + shH / 2, Math.max(1.6, 4.2 * s))
    } else if (this.archetype === 'boss_caoren') {
      // 曹仁专属【八门金锁】超阔玄铁塔盾（遮护大半躯干，鎏金八门锁纹，一眼认出 60% 重甲统帅）
      const shW = Math.max(7, 34 * s)
      const shH = Math.max(12, 64 * s)
      const shX = Math.min(px(8), px(8 + 34))
      const shY = py(-96 + breath)
      g.fillStyle(isFlash ? 0xffffff : 0x222c38, 0.98 * a)
      g.fillRoundedRect(shX, shY, shW, shH, Math.max(3, 6 * s))
      g.lineStyle(Math.max(1.5, 3.0 * s), 0xd4af37, 0.96 * a)
      g.strokeRoundedRect(shX, shY, shW, shH, Math.max(3, 6 * s))
      g.lineStyle(Math.max(1, 1.8 * s), 0x8da0b2, 0.85 * a)
      g.strokeRoundedRect(shX + 3 * s, shY + 4 * s, shW - 6 * s, shH - 8 * s, Math.max(2, 3 * s))
      g.fillStyle(0xd4af37, 0.98 * a)
      g.fillCircle(shX + shW / 2, shY + shH / 2, Math.max(2.4, 6.2 * s))
    }

    // Layer 5: 特征持械前臂与专属名将/统帅兵器剪影
    const handX = px(28 + atkLunge * 0.4)
    const handY = py(-72 + breath + armLift)
    g.lineStyle(Math.max(1.5, 6 * s), 0x1a1714, a)
    g.lineBetween(px(14), py(-82 + breath), handX, handY)

    if (this.style.weapon === 'staff') {
      // 张角【九节太平天师杖】：苍木曲杖 + 发光青玉太极灵珠 + 垂挂黄巾符纸
      const tipX = handX + 26 * s * f
      const tipY = handY - 68 * s + armLift * s * 0.4
      g.lineStyle(Math.max(1.6, 4.2 * s), 0x5c4223, a)
      g.lineBetween(handX - 10 * s * f, handY + 46 * s, tipX, tipY)
      g.fillStyle(0x4ad682, 0.32 * a)
      g.fillCircle(tipX, tipY - 6 * s, Math.max(4, 15 * s))
      g.fillStyle(0x63f09c, 0.96 * a)
      g.fillCircle(tipX, tipY - 6 * s, Math.max(2.5, 8.5 * s))
      g.lineStyle(Math.max(1.1, 2.0 * s), 0xe8be48, 0.95 * a)
      g.strokeCircle(tipX, tipY - 6 * s, Math.max(3, 11 * s))
      // 杖头飘扬黄符
      const fWave = Math.sin(t * 6) * 5
      g.fillStyle(0xf2cf66, 0.94 * a)
      g.fillRect(tipX + (f > 0 ? 5 : -13) * s, tipY + 4 * s + fWave * s * 0.4, Math.max(3, 8 * s), Math.max(6, 20 * s))
    } else if (this.style.weapon === 'greatshield') {
      // 曹仁右手魏武重阔剑（高举于玄铁塔盾后侧）
      const tipX = handX + 36 * s * f
      const tipY = handY - 48 * s + armLift * s * 0.5
      g.lineStyle(Math.max(1.5, 4.4 * s), 0xdce4ec, 0.96 * a)
      g.lineBetween(handX, handY, tipX, tipY)
      g.lineStyle(Math.max(1.4, 3.6 * s), 0xd4af37, 0.96 * a)
      g.lineBetween(handX - 8 * s * f, handY - 4 * s, handX + 10 * s * f, handY + 5 * s)
    } else if (this.style.weapon === 'yueji') {
      // 张辽【黄龙钩镰月戟】：寒霜流光弧月刃 + 青蓝飞缨
      const tipX = handX + 46 * s * f
      const tipY = handY - 56 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.4, 3.6 * s), 0x243b4d, a)
      g.lineBetween(handX - 24 * s * f, handY + 26 * s, tipX, tipY)
      g.fillStyle(0xc9ecfc, 0.98 * a)
      g.fillTriangle(tipX + 22 * s * f, tipY - 18 * s, tipX - 6 * s * f, tipY - 6 * s, tipX + 8 * s * f, tipY + 14 * s)
      g.lineStyle(Math.max(1.2, 2.4 * s), 0x3b8ec4, 0.95 * a)
      g.lineBetween(tipX - 4 * s * f, tipY - 5 * s, tipX + 22 * s * f, tipY - 18 * s)
      g.fillStyle(0x47a4d6, 0.95 * a)
      g.fillCircle(tipX - 5 * s * f, tipY + 4 * s, Math.max(2, 6 * s))
    } else if (this.style.weapon === 'mace') {
      // 董卓【西凉狼牙重锏/巨锤】：粗重玄铜柄 + 巨型狼牙钉头球锤
      const tipX = handX + 38 * s * f
      const tipY = handY - 50 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.8, 5.2 * s), 0x3a2518, a)
      g.lineBetween(handX - 18 * s * f, handY + 24 * s, tipX, tipY)
      g.fillStyle(0x523b2a, 0.98 * a)
      g.fillCircle(tipX, tipY, Math.max(4, 14 * s))
      g.lineStyle(Math.max(1.2, 2.4 * s), 0xd99a32, 0.96 * a)
      g.strokeCircle(tipX, tipY, Math.max(4, 14 * s))
      // 四向狼牙铁刺
      g.fillStyle(0xe8c468, 0.96 * a)
      g.fillTriangle(tipX, tipY - 22 * s, tipX - 4 * s, tipY - 12 * s, tipX + 4 * s, tipY - 12 * s)
      g.fillTriangle(tipX + 20 * s * f, tipY, tipX + 11 * s * f, tipY - 4 * s, tipX + 11 * s * f, tipY + 4 * s)
      g.fillTriangle(tipX - 20 * s * f, tipY, tipX - 11 * s * f, tipY - 4 * s, tipX - 11 * s * f, tipY + 4 * s)
    } else if (this.style.weapon === 'bow') {
      // 宝雕反曲长弓 + 搭弦赤羽箭
      g.lineStyle(Math.max(1.4, 3.4 * s), 0x6e441e, a)
      g.strokeEllipse(handX + 8 * s * f, handY, Math.max(4, 24 * s), Math.max(8, 70 * s))
      g.lineStyle(Math.max(1, 1.8 * s), 0xe69530, 0.9 * a)
      g.lineBetween(handX - 6 * s * f, handY, handX + 34 * s * f, handY - 6 * s)
    } else if (this.style.weapon === 'guandao') {
      // 青龙偃月大刀（弯月厚背阔刃）
      const tipX = handX + 42 * s * f
      const tipY = handY - 58 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.4, 3.6 * s), 0x3a2a1a, a)
      g.lineBetween(handX - 20 * s * f, handY + 30 * s, tipX, tipY)
      g.fillStyle(0xd9e6e0, 0.98 * a)
      g.fillTriangle(tipX + 20 * s * f, tipY - 22 * s, tipX - 6 * s * f, tipY - 8 * s, tipX + 12 * s * f, tipY + 14 * s)
      g.lineStyle(Math.max(1, 2.0 * s), 0x1f4d32, 0.9 * a)
      g.lineBetween(tipX - 5 * s * f, tipY - 8 * s, tipX + 20 * s * f, tipY - 22 * s)
    } else if (this.style.weapon === 'halberd') {
      // 方天画戟（双月牙戟刃 + 红缨）
      const tipX = handX + 44 * s * f
      const tipY = handY - 64 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.4, 3.6 * s), 0x2b201a, a)
      g.lineBetween(handX - 22 * s * f, handY + 32 * s, tipX, tipY)
      g.fillStyle(0xeef2f6, 0.98 * a)
      g.fillTriangle(tipX + 16 * s * f, tipY - 24 * s, tipX - 5 * s * f, tipY - 4 * s, tipX + 7 * s * f, tipY + 6 * s)
      g.fillTriangle(tipX - 10 * s * f, tipY - 12 * s, tipX - 20 * s * f, tipY + 4 * s, tipX - 2 * s * f, tipY + 6 * s)
      g.fillStyle(0xa8241e, 0.95 * a)
      g.fillCircle(tipX - 4 * s * f, tipY + 4 * s, Math.max(2, 6 * s))
    } else if (this.style.weapon === 'snake') {
      // 丈八蛇矛（曲折蛇形矛锋）
      const tipX = handX + 42 * s * f
      const tipY = handY - 58 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.4, 3.4 * s), 0x3b281c, a)
      g.lineBetween(handX - 20 * s * f, handY + 30 * s, tipX, tipY)
      g.lineStyle(Math.max(1.6, 3.8 * s), 0xe6edf2, 0.98 * a)
      g.lineBetween(tipX, tipY, tipX + 10 * s * f, tipY - 10 * s)
      g.lineBetween(tipX + 10 * s * f, tipY - 10 * s, tipX + 4 * s * f, tipY - 20 * s)
      g.lineBetween(tipX + 4 * s * f, tipY - 20 * s, tipX + 16 * s * f, tipY - 30 * s)
    } else if (this.style.weapon === 'axe') {
      // 渠帅重战斧
      const tipX = handX + 34 * s * f
      const tipY = handY - 46 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.4, 3.6 * s), 0x463020, a)
      g.lineBetween(handX - 16 * s * f, handY + 24 * s, tipX, tipY)
      g.fillStyle(0xd8dfe6, 0.96 * a)
      g.fillRoundedRect(tipX - 10 * s, tipY - 12 * s, 20 * s, 18 * s, 3)
    } else {
      const tipX = handX + 38 * s * f
      const tipY = handY - 56 * s + armLift * s * 0.6
      g.lineStyle(Math.max(1.2, 3.2 * s), 0x4a3220, a)
      g.lineBetween(handX - 18 * s * f, handY + 28 * s, tipX, tipY)
      g.fillStyle(0xe8eef2, 0.96 * a)
      g.fillTriangle(tipX + 13 * s * f, tipY - 18 * s, tipX - 6 * s * f, tipY - 4 * s, tipX + 6 * s * f, tipY + 6 * s)
    }
  }

  public destroy(): void {
    if (this.g && this.g.scene) {
      this.g.destroy()
    }
    this.g = null
  }
}
