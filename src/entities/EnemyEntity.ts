import Phaser from 'phaser'
import { Enemy, Point, WuXing } from '@/types'
import { EnemyStatusSnapshot } from '@/types/elemental'
import { DamageCalculator } from '@/core/battle/DamageCalculator'
import {
  InkColor,
  INK_WUXING,
  inkText,
  drawStatusCountdownSeal,
  drawTorsoStatusMotifs
} from '@/ui/InkTheme'
import { drawThreeLevelBodyAura, ProceduralWarriorRig, WarriorArchetype } from '@/render'
import { CharacterAttackFX } from '@/effects/CharacterAttackFX'
import { InkSilhouetteRenderer } from '@/rendering/InkSilhouetteRenderer'

/**
 * 敌人渲染实体（水墨战阵兵人风）
 * 彻底废弃单一圈圈字，采用水墨黄巾小兵/首领剪影与灵动的五行灵魄微芒。
 * 行军时自适应水平翻转朝向，并伴随步态微颠簸动效。
 *
 * 【10 槽独立全共存状态机】：
 * - 5 大基础状态（裂/毒/湿/灼/重）+ 独立破甲槽 + 5 大相生持久态（定身/冰封/熔岩等）全部独立计时与结算，绝不互相覆写或打断；
 * - 刷新 DoT 绝不重置 500ms 跳字周期，且强度取 max；
 * - 脱离硬控后触发免控保护窗（普通/精英 1.8s，统帅 Boss 3.5s；破命门瘫痪可穿透霸体），杜绝五虎永冻死锁；
 * - 所有防御/韧性/刚毅削减经派生汇总并严格夹紧在 60% 上限（敌军抗性保底 ≥ 40%）。
 */
export class EnemyEntity extends Phaser.GameObjects.Container {
  /** 普通/精英脱离硬控后的短暂免控保护窗（防止五虎齐聚永冻） */
  public static readonly NORMAL_CC_IMMUNITY_MS = 1800
  /** 统帅 Boss 脱离硬控后的霸体免疫窗（破命门瘫痪与铁壁崩碎可穿透） */
  public static readonly BOSS_CC_IMMUNITY_MS = 3500
  /** 移速软控最高叠加封顶比例 */
  public static readonly MAX_SLOW_PERCENT = 0.65

  private enemyData: Enemy
  private healthBar: Phaser.GameObjects.Graphics
  private warriorSprite: Phaser.GameObjects.Image
  private warriorRig?: ProceduralWarriorRig
  private rigFootOffsetY: number = 10
  private lastRigUpdateMs: number = 0
  private wispSprite: Phaser.GameObjects.Image
  private badgeRadius: number
  private lastX: number

  // ==================== 10 槽独立状态机（帧驱动，零定时器互删覆盖） ====================
  private bleedSlot = {
    remainingMs: 0,
    totalMs: 0,
    defenseReduction: 0,
    bleedDmgPerStep: 0,
    stationaryAccMs: 0,
    stationaryFullRate: false
  }
  private armorBreakSlot = {
    remainingMs: 0,
    totalMs: 0,
    defenseReduction: 0
  }
  private poisonSlot = {
    remainingMs: 0,
    totalMs: 0,
    layers: 0,
    percentPerSec: 0,
    tickAccMs: 0,
    healingReduction: 0
  }
  private burnSlot = {
    remainingMs: 0,
    totalMs: 0,
    damagePerSec: 0,
    tickAccMs: 0
  }
  private slowEntries: Array<{ percent: number; remainingMs: number }> = []
  private heavySlot = {
    remainingMs: 0,
    totalMs: 0,
    tenacityReduction: 0,
    fortitudeReduction: 0
  }
  private magmaSlot = {
    remainingMs: 0,
    totalMs: 0,
    tenacityReduction: 0,
    fortitudeReduction: 0,
    dotDamagePerSec: 0,
    tickAccMs: 0
  }
  private bleedAccumulatedDist: number = 0
  private stunRemainingMs: number = 0
  private freezeRemainingMs: number = 0
  private ccImmunityRemainingMs: number = 0
  private statusClockMs: number = 0
  private lastDotTextMs: Record<string, number> = {}
  private freezeOverlay?: Phaser.GameObjects.Graphics
  private onBurnDeathCallback?: (enemy: EnemyEntity) => void
  private activeStatusMarks: Map<string, Phaser.GameObjects.Text> = new Map()
  private statusMarkTimings: Map<string, { startMs: number; durationMs: number; colorHex: number }> = new Map()
  private sealCountdownGfx?: Phaser.GameObjects.Graphics
  private torsoStatusGfx?: Phaser.GameObjects.Graphics
  private aegisOrbitGfx?: Phaser.GameObjects.Graphics
  private aegisOrbitPhase: number = 0
  private vampiricTimer?: Phaser.Time.TimerEvent
  private elementalMarkTimer?: Phaser.Time.TimerEvent
  private elementalMarkTimers: Map<string, Phaser.Time.TimerEvent> = new Map()

  constructor(scene: Phaser.Scene, enemy: Enemy) {
    super(scene, enemy.position.x, enemy.position.y)

    this.enemyData = enemy
    this.lastX = enemy.position.x

    InkSilhouetteRenderer.init(scene)

    const isBoss = enemy.type === 'boss'
    const isElite = enemy.type === 'elite'

    this.badgeRadius = isBoss ? 26 : 18

    // 1. 敌军水墨兵人剪影
    const textureKey = isBoss ? 'ink_enemy_boss' : isElite ? 'ink_enemy_elite' : 'ink_enemy_scout'
    this.warriorSprite = scene.add.image(0, -2, textureKey)
    const scale = isBoss ? 0.68 : isElite ? 0.72 : 0.68
    this.warriorSprite.setScale(scale)
    this.add(this.warriorSprite)

    // 1.1 路线 A：2D 五层程序化骨架（鲜明剪影层级：轻锐/常规/重甲小兵 0.27 < 精英 0.36 < 五虎上将 0.43 < 五大专属统帅 Boss 0.62）
    if (typeof scene?.add?.graphics === 'function') {
      let archetype: WarriorArchetype = 'minion'
      if (isBoss) {
        archetype = EnemyEntity.resolveBossArchetype(enemy)
      } else if (isElite) {
        archetype = 'elite'
      } else if (enemy.speed >= 60) {
        archetype = 'minion_scout'
      } else if (enemy.defense >= 0.30 || enemy.tenacity >= 0.25) {
        archetype = 'minion_heavy'
      }
      this.rigFootOffsetY = isBoss ? 22 : isElite ? 13 : 11
      const rigScale = isBoss ? 0.62 : isElite ? 0.36 : 0.27
      this.warriorRig = new ProceduralWarriorRig(
        scene,
        Math.round(enemy.position.x),
        Math.round(enemy.position.y + this.rigFootOffsetY),
        archetype,
        rigScale,
        isBoss ? 14 : 11
      )
      this.warriorRig.setState('walk')
      this.lastRigUpdateMs = scene?.time?.now ?? 0
      this.warriorSprite.setVisible(false)
    }

    // 贴地水墨影 + 五行矿物底环（0.3s 直观辨识敌军五行属性 + 精英/Boss 五行本命+朱砂泥金地纹）
    const footG = scene.add.graphics()
    const footY = isBoss ? 17 : isElite ? 11 : 9
    const wxColor = INK_WUXING[enemy.wuXing]?.border ?? InkColor.inkFaint
    if (typeof footG.fillEllipse === 'function') {
      footG.fillStyle(0x1c1814, isBoss ? 0.26 : 0.14)
      footG.fillEllipse(0, footY, isBoss ? 56 : isElite ? 30 : 22, isBoss ? 18 : isElite ? 10 : 7)
      if (!isBoss && !isElite && typeof footG.strokeEllipse === 'function') {
        footG.lineStyle(1.15, wxColor, 0.62)
        footG.strokeEllipse(0, footY, 22, 7.2)
      } else if (isElite && typeof footG.strokeEllipse === 'function') {
        footG.lineStyle(1.2, wxColor, 0.78)
        footG.strokeEllipse(0, footY, 28, 9.5)
        footG.lineStyle(1.4, InkColor.cinnabar, 0.68)
        footG.strokeEllipse(0, footY, 34, 11.5)
      } else if (isBoss && typeof footG.strokeEllipse === 'function') {
        footG.fillStyle(wxColor, 0.14)
        footG.fillEllipse(0, footY, 58, 19)
        footG.lineStyle(2.0, wxColor, 0.90)
        footG.strokeEllipse(0, footY, 60, 20)
        footG.lineStyle(1.4, 0xd4af37, 0.86)
        footG.strokeEllipse(0, footY, 69, 23.5)
      }
    }
    if (typeof this.addAt === 'function') {
      this.addAt(footG, 0)
    } else {
      this.add(footG)
    }

    // 2. 五行微芒灵魄（已由 2D 骨架与三阶矿物包覆粒子接管，隐藏旧版悬浮精灵球避免风格割裂）
    const wispKey = `ink_wisp_${enemy.wuXing}`
    this.wispSprite = scene.add.image(13, -15, wispKey)
    this.wispSprite.setScale(0.85)
    this.wispSprite.setVisible(false)
    this.add(this.wispSprite)

    // 3. 行军步态微颤动效
    scene.tweens.add({
      targets: this.warriorSprite,
      y: -4,
      duration: 220,
      yoyo: true,
      repeat: -1,
      ease: 'Quad.easeInOut'
    })

    // 4. 创建躯干水墨状态图元层、Boss 环绕铁壁符盾层、头顶篆刻印章倒计时环层、血条与五行铁壁护盾格
    this.torsoStatusGfx = scene.add.graphics()
    this.add(this.torsoStatusGfx)
    if (isBoss && (enemy.maxAegisGrids ?? 0) > 0) {
      this.aegisOrbitGfx = scene.add.graphics()
      this.add(this.aegisOrbitGfx)
    }
    this.sealCountdownGfx = scene.add.graphics()
    this.add(this.sealCountdownGfx)

    this.healthBar = scene.add.graphics()
    this.add(this.healthBar)
    this.updateHealthBar()

    // 5. 渲染水墨词缀印记并初始化词缀被动（高波次精英/首领）
    if (enemy.affixes && enemy.affixes.length > 0) {
      enemy.affixes.forEach(affix => {
        this.setStatusMark(`affix_${affix.id}`, affix.label, `#${affix.color.toString(16).padStart(6, '0')}`)
      })

      // 吸元词缀 / 张角苍天妖道：每 3 秒汲取地气自愈 5% 最大生命（受【木·毒】50% 禁疗压制）
      if (enemy.affixes.some(a => a.id === 'vampiric')) {
        this.vampiricTimer = scene.time.addEvent({
          delay: 3000,
          loop: true,
          callback: () => {
            if (this.enemyData.isActive && this.enemyData.currentHealth > 0) {
              const healMult = Math.max(0, 1 - this.getHealingReductionRatio())
              const heal = Math.floor(this.enemyData.maxHealth * 0.05 * healMult)
              if (heal > 0) {
                this.enemyData.currentHealth = Math.min(this.enemyData.maxHealth, this.enemyData.currentHealth + heal)
                this.updateHealthBar()
              }
            }
          }
        })
      }
    }

    // 设置深度
    this.setDepth(10)

    // 添加到场景
    if (scene?.add?.existing) {
      scene.add.existing(this)
    }
  }

  /**
   * 为三国五大统帅 Boss 精准分配独立 2D 分层骨架原型（彻底消除张角/曹仁/张辽/董卓共用吕布建模）
   */
  public static resolveBossArchetype(enemy: Pick<Enemy, 'id' | 'wuXing'>): WarriorArchetype {
    const byId: Record<string, WarriorArchetype> = {
      enemy_boss_zhangjiao: 'boss_zhangjiao',
      enemy_boss_caoren: 'boss_caoren',
      enemy_boss_zhangliao: 'boss_zhangliao',
      enemy_boss_water: 'boss_zhangliao',
      enemy_boss_dongzhuo: 'boss_dongzhuo',
      enemy_boss_lvbu: 'lvbu'
    }
    if (enemy.id && byId[enemy.id]) {
      return byId[enemy.id]
    }
    switch (enemy.wuXing) {
      case 'wood': return 'boss_zhangjiao'
      case 'metal': return 'boss_caoren'
      case 'water': return 'boss_zhangliao'
      case 'earth': return 'boss_dongzhuo'
      case 'fire':
      default:
        return 'lvbu'
    }
  }

  /**
   * 更新位置并自适应朝向（若处于【金·裂】流血状态，随移动结算无视防御流血真伤）
   */
  updatePosition(position: Point): void {
    const dx = position.x - this.lastX
    const dy = position.y - this.y
    const stepDist = Math.hypot(dx, dy)

    if (dx < -0.4) {
      this.warriorSprite.setFlipX(true)
      this.warriorRig?.setFacing(-1)
      this.wispSprite.setX(-13)
    } else if (dx > 0.4) {
      this.warriorSprite.setFlipX(false)
      this.warriorRig?.setFacing(1)
      this.wispSprite.setX(13)
    }
    this.lastX = position.x

    this.setPosition(position.x, position.y)
    this.enemyData.position = position

    if (this.warriorRig) {
      const nowMs = this.scene?.time?.now ?? (this.lastRigUpdateMs + 16)
      const dt = Math.min(50, Math.max(8, nowMs - this.lastRigUpdateMs))
      this.lastRigUpdateMs = nowMs
      this.warriorRig.setPosition(position.x, position.y + this.rigFootOffsetY)
      this.warriorRig.setState(this.isStunnedOrFrozen() ? 'idle' : 'walk')
      this.warriorRig.update(dt)
    }

    // 实时刷新头顶篆刻印章 2.5s 倒计时外环、Boss 环绕铁壁符盾与躯干水墨状态图元
    this.refreshStatusVisuals()
    if (this.aegisOrbitGfx) {
      this.aegisOrbitPhase += 0.06
      this.drawBossAegisOrbit()
    }

    // 【金·裂】移动流血真伤结算（每移动 28px 触发一次无视防御割裂流血）
    if (
      this.bleedSlot.remainingMs > 0 &&
      this.bleedSlot.bleedDmgPerStep > 0 &&
      stepDist > 0 &&
      this.enemyData.isActive &&
      this.enemyData.currentHealth > 0
    ) {
      this.bleedAccumulatedDist += stepDist
      if (this.bleedAccumulatedDist >= 28) {
        this.bleedAccumulatedDist = 0
        const bleedDmg = Math.max(2, Math.floor(this.bleedSlot.bleedDmgPerStep))
        this.takeTrueDamage(bleedDmg)
        this.emitThrottledDotText('bleed', bleedDmg, '#d4af37')
        if (this.enemyData.currentHealth <= 0) {
          this.die()
        }
      }
    }
  }

  /**
   * 更新血条与 Boss 五行铁壁格
   * 【极简宋明水墨哲学】：
   * - 普通敌军彻底废除血条！生命削减直接通过兵人水墨剪影的淡化消散（褪墨）表达；
   * - 仅精英怪与关底首领拥有 2px 极细淡墨枯笔血线与朱砂金纹破壁格，确保战场高远空灵无遮挡。
   */
  private updateHealthBar(): void {
    if (!this.healthBar || !this.healthBar.active) return
    this.healthBar.clear()

    const isBossOrElite = this.enemyData.type === 'boss' || this.enemyData.type === 'elite'
    const healthPercent = Math.max(0, this.enemyData.currentHealth / this.enemyData.maxHealth)

    // 普通怪：满血不画血条保持留白；受伤后在脚下/头顶显露 1.8px 极细朱墨血线 + 轻度褪墨，提升残血可读性
    if (!isBossOrElite) {
      if (this.warriorSprite) {
        this.warriorSprite.setAlpha(0.45 + 0.55 * healthPercent)
      }
      this.warriorRig?.setOpacity(0.58 + 0.42 * healthPercent)
      if (healthPercent < 0.995 && healthPercent > 0) {
        const mw = 22
        const my = -24
        this.healthBar.fillStyle(InkColor.ink, 0.24)
        this.healthBar.fillRect(-mw / 2, my, mw, 2)
        const mc = healthPercent > 0.45 ? 0x627c4b : 0xa33228
        this.healthBar.fillStyle(mc, 0.92)
        this.healthBar.fillRect(-mw / 2, my, mw * healthPercent, 2)
      }
      return
    }

    // 精英与首领：清晰纤细墨线血条（Boss 移高避开 0.62 骨架头冠）
    const width = this.enemyData.type === 'boss' ? 56 : 34
    const height = this.enemyData.type === 'boss' ? 3 : 2.2
    const yOffset = this.enemyData.type === 'boss' ? -(this.badgeRadius + 28) : -(this.badgeRadius + 10)

    // 枯笔底衬
    this.healthBar.fillStyle(InkColor.ink, 0.28)
    this.healthBar.fillRect(-width / 2, yOffset, width, height)

    // 生命墨线
    const healthColor = healthPercent > 0.5 ? 0x5f7a4a : healthPercent > 0.25 ? 0xa0782f : 0x9e2b25
    this.healthBar.fillStyle(healthColor, 0.96)
    this.healthBar.fillRect(-width / 2, yOffset, width * healthPercent, height)

    // 渲染 Boss【五行铁壁】护盾格（位于血线下方 4px，鎏金金纹玄铁简）
    const maxGrids = this.enemyData.maxAegisGrids ?? 0
    const curGrids = this.enemyData.currentAegisGrids ?? 0
    if (maxGrids > 0) {
      const aegisY = yOffset + height + 2.5
      const gap = 2
      const gridW = (width - gap * (maxGrids - 1)) / maxGrids
      for (let i = 0; i < maxGrids; i++) {
        const gx = -width / 2 + i * (gridW + gap)
        this.healthBar.fillStyle(InkColor.ink, 0.24)
        this.healthBar.fillRect(gx, aegisY, gridW, 3)
        const fillRatio = Math.max(0, Math.min(1, curGrids - i))
        if (fillRatio > 0) {
          this.healthBar.fillStyle(0xe2a830, 0.98)
          this.healthBar.fillRect(gx, aegisY, gridW * fillRatio, 3)
        }
      }
      this.drawBossAegisOrbit()
    }
  }

  /**
   * 渲染 Boss 身周环绕的鎏金玄铁护体符片（直观映射当前剩余【五行铁壁】格数）
   */
  private drawBossAegisOrbit(): void {
    const g = this.aegisOrbitGfx
    if (!g || !g.scene) return
    g.clear()

    const curGrids = this.enemyData.currentAegisGrids ?? 0
    const count = Math.ceil(curGrids)
    if (count <= 0) return

    const rx = 31
    const ry = 13
    const cy = -8
    // 铁壁连环淡淡金气轨道
    g.lineStyle(1.1, 0xd4af37, 0.36)
    if (typeof g.strokeEllipse === 'function') {
      g.strokeEllipse(0, cy, rx * 2, ry * 2)
    }

    for (let i = 0; i < count; i++) {
      const angle = this.aegisOrbitPhase + (i / count) * Math.PI * 2
      const sx = Math.cos(angle) * rx
      const sy = cy + Math.sin(angle) * ry
      const depthAlpha = 0.62 + 0.36 * ((Math.sin(angle) + 1) * 0.5)
      // 六角玄铁泥金符盾
      g.fillStyle(0x2d2318, depthAlpha)
      g.fillRoundedRect(sx - 4.5, sy - 6, 9, 12, 2)
      g.lineStyle(1.3, 0xe8b944, depthAlpha)
      g.strokeRoundedRect(sx - 4.5, sy - 6, 9, 12, 2)
      g.fillStyle(0xf5d678, depthAlpha)
      g.fillCircle(sx, sy, 1.8)
    }
  }

  /**
   * 更新生命值
   */
  updateHealth(currentHealth: number): void {
    const tookHit = currentHealth < this.enemyData.currentHealth
    this.enemyData.currentHealth = currentHealth
    if (tookHit) {
      this.warriorRig?.triggerHitFlash(0.12)
    }
    this.updateHealthBar()
  }

  /**
   * 承受无视防御与铁壁减免的真实伤害（如【金·裂】流血、【金生水·碎冰】）
   */
  takeTrueDamage(damage: number): number {
    const actualDamage = Math.min(Math.max(1, Math.floor(damage)), this.enemyData.currentHealth)
    this.enemyData.currentHealth -= actualDamage
    this.checkBossPhase2Awakening()
    this.updateHealthBar()
    return actualDamage
  }

  /**
   * 受到伤害
   * @param damage 传入伤害值
   * @param isElementalReaction 是否为五行相生连锁反应触发的伤害
   * @param skipBrokenVulnerability 调用方（如四乘区计算器/相生反应）已计入破壁 +50% 易伤时传 true，避免重复乘算
   */
  takeDamage(
    damage: number,
    isElementalReaction: boolean = false,
    skipBrokenVulnerability: boolean = false
  ): number {
    let finalDamage = damage
    const now = this.scene?.time?.now ?? Date.now()

    // 1. Boss【五行铁壁】机制：铁壁存在期间，非相生反应伤害减免 60%；铁壁击穿瘫痪期间易伤 +50%
    const curAegis = this.enemyData.currentAegisGrids ?? 0
    const isBrokenVulnerable = Boolean(this.enemyData.shieldBrokenUntil && now < this.enemyData.shieldBrokenUntil)

    if (curAegis > 0 && !isElementalReaction) {
      finalDamage = Math.max(1, Math.floor(finalDamage * 0.40))
    } else if (isBrokenVulnerable && !skipBrokenVulnerability) {
      finalDamage = Math.floor(finalDamage * 1.50)
    }

    // 2. 兼容无尽精英【铁壁】词缀
    const hasIronclad = this.enemyData.affixes?.some(a => a.id === 'ironclad')
    if (hasIronclad && (this.enemyData.maxAegisGrids ?? 0) === 0) {
      if (isBrokenVulnerable) {
        if (!skipBrokenVulnerability) {
          finalDamage = Math.floor(finalDamage * 1.5)
        }
      } else {
        if (isElementalReaction) {
          this.breakIroncladShield()
        } else {
          finalDamage = Math.floor(finalDamage * 0.5)
        }
      }
    }

    const actualDamage = Math.min(finalDamage, this.enemyData.currentHealth)
    this.enemyData.currentHealth -= actualDamage
    this.checkBossPhase2Awakening()
    this.updateHealthBar()

    // 3. 雷怒词缀：生命值低于 35% 时进入雷怒暴走，大幅提速且免控
    const hasBerserk = this.enemyData.affixes?.some(a => a.id === 'berserk')
    if (hasBerserk && !this.enemyData.isBerserk && this.enemyData.currentHealth <= this.enemyData.maxHealth * 0.35) {
      this.enemyData.isBerserk = true
      this.enemyData.speed *= 1.4
      this.freezeRemainingMs = 0
      this.stunRemainingMs = 0
      this.removeStatusMark('freeze')
      this.removeStatusMark('stun')
      const fx = new CharacterAttackFX(this.scene)
      fx.damageText({ x: this.x, y: this.y - 20 }, '【雷怒暴走】', { color: '#ff1744' })
    }

    // 4. 受伤受击白闪与骨架微挤压反馈（替代整屏顿帧，保持 1X~5X 打击脆爽）
    this.warriorRig?.triggerHitFlash(0.11)
    if (this.scene?.tweens && this.warriorSprite) {
      this.scene.tweens.add({
        targets: this.warriorSprite,
        alpha: 0.45,
        duration: 80,
        yoyo: true
      })
    }

    return actualDamage
  }

  /**
   * 检查 Boss 半血二阶段狂暴（重铸五行铁壁）
   */
  private checkBossPhase2Awakening(): void {
    if (
      this.enemyData.type === 'boss' &&
      !this.enemyData.phase2Awakened &&
      this.enemyData.currentHealth > 0 &&
      this.enemyData.currentHealth <= this.enemyData.maxHealth * 0.5 &&
      (this.enemyData.maxAegisGrids ?? 0) > 0
    ) {
      this.enemyData.phase2Awakened = true
      this.enemyData.currentAegisGrids = this.enemyData.maxAegisGrids
      this.enemyData.lastAegisReactionType = undefined
      this.enemyData.shieldBrokenUntil = 0
      this.updateHealthBar()
      if (this.scene) {
        const fx = new CharacterAttackFX(this.scene)
        fx.inkCrackShockwave({ x: this.x, y: this.y }, true)
        fx.damageText({ x: this.x, y: this.y - 28 }, '【半血狂暴·重铸铁壁】', { color: '#ff9100' })
      }
    }
  }

  /**
   * 五行相生反应削减 Boss【五行铁壁】护盾格
   * - 任意五行相生反应命中：削减 1 格
   * - 命中 Boss【命脉弱点相生】：削减 2 格并附加 3s 瘫痪
   * - 百战一重烽火【八门重锁】（Wave 16+）：连续使用同一种相生反应破盾效率减半
   * - 全部铁壁格击碎瞬间：触发 1.5s 眩晕 + 5s 易伤 +50%
   */
  damageBossAegis(
    reactionType: string,
    breakBonusRatio: number = 0
  ): { brokenGrids: number; shatteredAll: boolean; hitWeakness: boolean } {
    const curGrids = this.enemyData.currentAegisGrids ?? 0
    if (curGrids <= 0) {
      return { brokenGrids: 0, shatteredAll: false, hitWeakness: false }
    }

    const hitWeakness = Boolean(this.enemyData.weaknessReactions?.includes(reactionType))
    const baseBreak = hitWeakness ? 2 : 1
    const isConsecutiveSame =
      Boolean(this.enemyData.octagonalLockActive) &&
      Boolean(reactionType) &&
      this.enemyData.lastAegisReactionType === reactionType
    const lockMultiplier = isConsecutiveSame ? 0.5 : 1.0
    const rawBreak = baseBreak * (1 + breakBonusRatio) * lockMultiplier
    const totalBreak = Math.max(0.5, Math.round(rawBreak * 2) / 2)
    const actualBroken = Math.min(curGrids, totalBreak)

    if (reactionType) {
      this.enemyData.lastAegisReactionType = reactionType
    }

    this.enemyData.currentAegisGrids = Math.max(0, Number((curGrids - actualBroken).toFixed(2)))
    const shatteredAll = this.enemyData.currentAegisGrids === 0

    if (isConsecutiveSame && this.scene) {
      const fx = new CharacterAttackFX(this.scene)
      fx.damageText({ x: this.x, y: this.y - 34 }, '【八门同锁·破盾减半】', { color: '#b0bec5' })
    }

    if (hitWeakness) {
      const now = this.scene?.time?.now ?? Date.now()
      this.enemyData.aegisParalyzedUntil = now + 3000
      this.applyStun(3000, { bypassImmunity: true })
      if (this.scene) {
        const fx = new CharacterAttackFX(this.scene)
        fx.inkCrackShockwave({ x: this.x, y: this.y }, true)
        fx.damageText({ x: this.x, y: this.y - 24 }, '【破命门·瘫痪】', { color: '#ff3d00' })
      }
    }

    if (shatteredAll) {
      const now = this.scene?.time?.now ?? Date.now()
      this.enemyData.shieldBrokenUntil = now + 5000
      this.enemyData.lastAegisReactionType = undefined
      this.applyStun(1500, { bypassImmunity: true })
      this.hitShake(8)
      this.scene?.cameras?.main?.shake?.(140, 0.0045)
      if (this.scene) {
        const fx = new CharacterAttackFX(this.scene)
        fx.inkCrackShockwave({ x: this.x, y: this.y }, true)
        fx.damageText({ x: this.x, y: this.y - 24 }, '【铁壁崩碎·易伤50%】', { color: '#ffd54f' })
      }
    }

    this.updateHealthBar()
    return { brokenGrids: actualBroken, shatteredAll, hitWeakness }
  }

  /**
   * 击碎铁壁护盾（由五行相生连锁命中时触发）
   */
  breakIroncladShield(reactionType: string = ''): { brokenGrids: number; shatteredAll: boolean; hitWeakness: boolean } {
    if ((this.enemyData.currentAegisGrids ?? 0) > 0) {
      return this.damageBossAegis(reactionType)
    }
    if (!this.enemyData.affixes?.some(a => a.id === 'ironclad')) {
      return { brokenGrids: 0, shatteredAll: false, hitWeakness: false }
    }
    const now = this.scene?.time?.now ?? Date.now()
    this.enemyData.shieldBrokenUntil = now + 6000
    this.hitShake(6)
    if (this.scene) {
      const fx = new CharacterAttackFX(this.scene)
      fx.damageText({ x: this.x, y: this.y - 20 }, '【铁壁破碎】', { color: '#ffd54f' })
    }
    return { brokenGrids: 1, shatteredAll: true, hitWeakness: false }
  }

  /**
   * 受击抖动（打击感反馈）
   */
  hitShake(strength = 4): void {
    const sprite = this.warriorSprite
    if (!sprite || !sprite.active) return
    const baseX = sprite.x

    this.scene.tweens.add({
      targets: sprite,
      x: baseX + strength,
      duration: 35,
      yoyo: true,
      repeat: 2,
      onComplete: () => {
        if (sprite.active) sprite.setX(baseX)
      }
    })
  }

  /**
   * 死亡
   */
  die(): void {
    if (!this.enemyData.isActive) return
    this.enemyData.isActive = false

    // 死疫词缀处理：死亡时向周围扩散墨毒
    if (this.enemyData.affixes?.some(a => a.id === 'plague')) {
      const fx = new CharacterAttackFX(this.scene)
      fx.damageText({ x: this.x, y: this.y - 20 }, '【死疫扩散】', { color: '#ba68c8' })
    }

    // 如果处于灼烧状态，触发红莲殉爆回调
    if (this.burnSlot.remainingMs > 0 && this.onBurnDeathCallback) {
      try {
        this.onBurnDeathCallback(this)
      } catch (e) {
        console.warn('Burn death callback error:', e)
      }
    }

    // 清理所有状态定时器与印章
    this.clearAllTimers()

    // 播放「墨散归纸」水墨消散特效（普通怪化作轻墨烟；精英/Boss 叠加焦墨裂纹震波 + 35ms 极短顿帧）
    const fx = new CharacterAttackFX(this.scene)
    fx.inkDissolve({ x: this.x, y: this.y })
    if (this.enemyData.type === 'boss' || this.enemyData.type === 'elite') {
      fx.inkCrackShockwave({ x: this.x, y: this.y }, this.enemyData.type === 'boss')
    }

    // 死亡消融动画
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scale: 0.3,
      duration: 220,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.destroy()
      }
    })
  }

  /**
   * 获取敌人数据
   */
  getEnemyData(): Enemy {
    return this.enemyData
  }

  /**
   * 更新路径进度
   */
  updatePathProgress(progress: number): void {
    this.enemyData.pathProgress = progress
  }

  /**
   * 刷新头顶状态篆刻印章水平排列（带 2.5s 实时倒计时外环）与躯干水墨状态图元
   */
  private updateStatusMarksLayout(): void {
    const marks = Array.from(this.activeStatusMarks.values())
    const count = marks.length
    if (count > 0) {
      const spacing = 22
      const startX = -((count - 1) * spacing) / 2
      const markY = -(this.badgeRadius + 16)

      marks.forEach((mark, idx) => {
        mark.setPosition(Math.round(startX + idx * spacing), Math.round(markY))
      })
    }
    this.refreshStatusVisuals()
  }

  /**
   * 刷新敌军状态四层水墨反馈（纯粹意象墨韵：脚底水纹、躯干墨痕/滴血、青藤、余烬、六棱冰雕，无文字污染）
   */
  public refreshStatusVisuals(): void {
    if (this.sealCountdownGfx && this.sealCountdownGfx.active) {
      this.sealCountdownGfx.clear()
    }

    if (this.torsoStatusGfx && this.torsoStatusGfx.active) {
      const now = this.scene?.time?.now ?? this.statusClockMs
      const bleedOn = this.isArmorBroken()
      const wetOn = this.isSlowed()
      const heavyOn = this.heavySlot.remainingMs > 0
      const burnOn = this.burnSlot.remainingMs > 0
      const poisonL = this.getPoisonLayers()
      const rootedOn = this.stunRemainingMs > 0
      const frozenOn = this.freezeRemainingMs > 0
      const magmaOn = this.magmaSlot.remainingMs > 0

      drawTorsoStatusMotifs(
        this.torsoStatusGfx,
        {
          bleed: bleedOn,
          wet: wetOn,
          heavy: heavyOn,
          burn: burnOn,
          poisonLayers: poisonL,
          rooted: rootedOn,
          frozen: frozenOn,
          magma: magmaOn
        },
        now * 0.008
      )

      // 宣纸矿物墨韵化 · 三阶身周包覆粒子（Lv.1 脚下旋涡 / Lv.2 半身光流 / Lv.3 相生双螺旋冲天）
      const activeElements: WuXing[] = []
      if (poisonL > 0) activeElements.push('wood')
      if (burnOn) activeElements.push('fire')
      if (heavyOn) activeElements.push('earth')
      if (bleedOn) activeElements.push('metal')
      if (wetOn) activeElements.push('water')

      let auraWuXing: WuXing | null = activeElements[0] ?? null
      let catalystWuXing: WuXing | undefined
      let auraLevel: 1 | 2 | 3 = 1

      if (frozenOn) {
        auraWuXing = 'water'
        catalystWuXing = 'metal'
        auraLevel = 3
      } else if (rootedOn) {
        auraWuXing = 'wood'
        catalystWuXing = 'water'
        auraLevel = 3
      } else if (magmaOn) {
        auraWuXing = 'earth'
        catalystWuXing = 'fire'
        auraLevel = 3
      } else if (activeElements.length >= 2) {
        auraWuXing = activeElements[activeElements.length - 1]
        catalystWuXing = activeElements[0]
        auraLevel = 3
      } else if (poisonL >= 2 || (burnOn && this.enemyData.type !== 'normal')) {
        auraLevel = 2
      }

      if (auraWuXing) {
        drawThreeLevelBodyAura(this.torsoStatusGfx, 0, Math.round(this.badgeRadius * 0.55), {
          wuXing: auraWuXing,
          level: auraLevel,
          timeSec: now * 0.001,
          baseRadius: this.badgeRadius,
          catalystWuXing
        })
      }
    }
  }

  /**
   * 记录状态倒计时元数据（意象化呈现，抑制头顶文字标签遮挡）
   */
  private setStatusMark(key: string, content: string, color: string, durationMs: number = 0): void {
    const parsedHex = parseInt(color.replace('#', ''), 16)
    const colorHex = Number.isNaN(parsedHex) ? 0xd97706 : parsedHex
    this.statusMarkTimings.set(key, {
      startMs: this.scene?.time?.now ?? Date.now(),
      durationMs,
      colorHex
    })

    let mark = this.activeStatusMarks.get(key)
    if (!mark || !mark.active) {
      mark = inkText(this.scene, 0, -(this.badgeRadius + 16), content, {
        size: 12,
        color,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      mark.setVisible(false) // 意象墨韵：常态隐藏文字，由躯干水墨图案传达
      this.add(mark)
      this.activeStatusMarks.set(key, mark)
    } else {
      mark.setText(content)
      mark.setColor(color)
      mark.setVisible(false)
    }
    this.updateStatusMarksLayout()
  }

  /**
   * 移除指定状态小印章
   */
  private removeStatusMark(key: string): void {
    const mark = this.activeStatusMarks.get(key)
    if (mark && mark.active) {
      mark.destroy()
    }
    this.activeStatusMarks.delete(key)
    this.statusMarkTimings.delete(key)
    this.updateStatusMarksLayout()
  }

  /**
   * 设置头部显性五行元素附着印记（默认持续 2500ms = 2.5s，支持多元素并存显示）
   */
  setElementalMark(wuXing: string, label: string, color: string, duration: number = 2500): void {
    const markKey = `elemental_mark_${wuXing}`
    this.setStatusMark(markKey, label, color, duration)

    const prevTimer = this.elementalMarkTimers.get(wuXing)
    if (prevTimer) {
      prevTimer.destroy()
    }
    if (this.scene?.time) {
      const timer = this.scene.time.delayedCall(duration, () => {
        this.removeStatusMark(markKey)
        this.elementalMarkTimers.delete(wuXing)
      })
      this.elementalMarkTimers.set(wuXing, timer)
    }
  }

  /**
   * 清理显性五行印记（可指定单个五行或全部清理）
   */
  clearElementalMark(wuXing?: string): void {
    if (wuXing) {
      const timer = this.elementalMarkTimers.get(wuXing)
      if (timer) {
        timer.destroy()
        this.elementalMarkTimers.delete(wuXing)
      }
      this.removeStatusMark(`elemental_mark_${wuXing}`)
      return
    }
    if (this.elementalMarkTimer) {
      this.elementalMarkTimer.destroy()
      this.elementalMarkTimer = undefined
    }
    this.elementalMarkTimers.forEach(t => t.destroy())
    this.elementalMarkTimers.clear()
    for (const key of Array.from(this.activeStatusMarks.keys())) {
      if (key.startsWith('elemental_mark')) {
        this.removeStatusMark(key)
      }
    }
  }

  // ==================== 10 槽独立全共存状态机与安全阀实现 ====================

  /**
   * 节流飘字辅助（避免五虎全状态同跳时画布飘字过载，每类 DoT 至少间隔 450ms 飘一次字）
   */
  private emitThrottledDotText(slotKey: string, amount: number, color: string): void {
    if (!this.scene || amount <= 0) return
    const last = this.lastDotTextMs[slotKey] ?? -9999
    if (this.statusClockMs - last < 450) return
    this.lastDotTextMs[slotKey] = this.statusClockMs
    const fx = new CharacterAttackFX(this.scene)
    fx.damageText({ x: this.x, y: this.y }, amount, { color })
  }

  /**
   * 每帧统一推进全部 10 个独立状态槽（由 EnemyManager.update 驱动，即使处于冰封/定身静止态也正常运转）
   * 1. 绝不因刷新重置 DoT 500ms 跳字钟；
   * 2. 任一状态到期仅清理自身槽位，绝不误杀其他共存状态；
   * 3. 静止态【金·裂】按 50% 保底（《潼关割袍》100%）周期跳流血真伤；
   * 4. 脱离硬控后进入免控保护窗（普通/精英 1.8s，Boss 3.5s），彻底杜绝五虎永冻死锁。
   */
  public updateStatuses(deltaMs: number): void {
    if (!this.enemyData.isActive || this.enemyData.currentHealth <= 0 || deltaMs <= 0) return

    this.statusClockMs += deltaMs
    const wasHardCC = this.isStunnedOrFrozen()

    // 1. 【金·裂】独立槽：静止保底流血 + 独立倒计时
    if (this.bleedSlot.remainingMs > 0) {
      const activeDt = Math.min(deltaMs, this.bleedSlot.remainingMs)
      if (this.isStunnedOrFrozen() && this.bleedSlot.bleedDmgPerStep > 0) {
        this.bleedSlot.stationaryAccMs += activeDt
        while (
          this.bleedSlot.stationaryAccMs >= 1000 &&
          this.enemyData.isActive &&
          this.enemyData.currentHealth > 0
        ) {
          this.bleedSlot.stationaryAccMs -= 1000
          const rate = this.bleedSlot.stationaryFullRate ? 1.0 : 0.5
          const dmg = Math.max(2, Math.floor(this.bleedSlot.bleedDmgPerStep * rate))
          this.takeTrueDamage(dmg)
          this.emitThrottledDotText('bleed', dmg, '#d4af37')
          if (this.enemyData.currentHealth <= 0) {
            this.die()
            return
          }
        }
      }
      this.bleedSlot.remainingMs = Math.max(0, this.bleedSlot.remainingMs - deltaMs)
      if (this.bleedSlot.remainingMs === 0) {
        this.bleedSlot.totalMs = 0
        this.bleedSlot.defenseReduction = 0
        this.bleedSlot.bleedDmgPerStep = 0
        this.bleedSlot.stationaryAccMs = 0
        this.bleedSlot.stationaryFullRate = false
        this.removeStatusMark('bleed')
      }
    }

    // 2. 独立破甲槽（与金·裂完全隔离，到期绝不误杀金·裂破甲）
    if (this.armorBreakSlot.remainingMs > 0) {
      this.armorBreakSlot.remainingMs = Math.max(0, this.armorBreakSlot.remainingMs - deltaMs)
      if (this.armorBreakSlot.remainingMs === 0) {
        this.armorBreakSlot.totalMs = 0
        this.armorBreakSlot.defenseReduction = 0
        this.removeStatusMark('armor_break')
      }
    }

    // 3. 【木·毒】独立槽：保留 500ms 跳字累加器，刷新绝不饿死毒伤
    if (this.poisonSlot.remainingMs > 0) {
      const activeDt = Math.min(deltaMs, this.poisonSlot.remainingMs)
      this.poisonSlot.tickAccMs += activeDt
      while (
        this.poisonSlot.tickAccMs >= 500 &&
        this.enemyData.isActive &&
        this.enemyData.currentHealth > 0
      ) {
        this.poisonSlot.tickAccMs -= 500
        const singleDmg = Math.max(
          3,
          Math.floor(this.enemyData.maxHealth * (this.poisonSlot.percentPerSec * 0.5) * this.poisonSlot.layers)
        )
        const actualDmg = this.takeDamage(singleDmg)
        this.emitThrottledDotText('poison', actualDmg, '#2e7d32')
        if (this.enemyData.currentHealth <= 0) {
          this.die()
          return
        }
      }
      this.poisonSlot.remainingMs = Math.max(0, this.poisonSlot.remainingMs - deltaMs)
      if (this.poisonSlot.remainingMs === 0) {
        this.poisonSlot.totalMs = 0
        this.poisonSlot.layers = 0
        this.poisonSlot.percentPerSec = 0
        this.poisonSlot.tickAccMs = 0
        this.poisonSlot.healingReduction = 0
        this.removeStatusMark('poison')
      }
    }

    // 4. 【火·灼】独立槽：保留 500ms 跳字累加器，高伤不被低伤覆盖
    if (this.burnSlot.remainingMs > 0) {
      const activeDt = Math.min(deltaMs, this.burnSlot.remainingMs)
      this.burnSlot.tickAccMs += activeDt
      while (
        this.burnSlot.tickAccMs >= 500 &&
        this.enemyData.isActive &&
        this.enemyData.currentHealth > 0
      ) {
        this.burnSlot.tickAccMs -= 500
        const tickDmg = Math.max(2, Math.floor(this.burnSlot.damagePerSec * 0.5))
        const actualDmg = this.takeDamage(tickDmg)
        this.emitThrottledDotText('burn', actualDmg, '#ff1744')
        if (this.enemyData.currentHealth <= 0) {
          this.die()
          return
        }
      }
      this.burnSlot.remainingMs = Math.max(0, this.burnSlot.remainingMs - deltaMs)
      if (this.burnSlot.remainingMs === 0) {
        this.burnSlot.totalMs = 0
        this.burnSlot.damagePerSec = 0
        this.burnSlot.tickAccMs = 0
        this.onBurnDeathCallback = undefined
        this.removeStatusMark('burn')
      }
    }

    // 5. 【火生土·熔岩焦土】独立反应槽：持续削韧刚 + 独立地火 DoT（与土·重完全隔离）
    if (this.magmaSlot.remainingMs > 0) {
      const activeDt = Math.min(deltaMs, this.magmaSlot.remainingMs)
      if (this.magmaSlot.dotDamagePerSec > 0) {
        this.magmaSlot.tickAccMs += activeDt
        while (
          this.magmaSlot.tickAccMs >= 500 &&
          this.enemyData.isActive &&
          this.enemyData.currentHealth > 0
        ) {
          this.magmaSlot.tickAccMs -= 500
          const magmaTickDmg = Math.max(2, Math.floor(this.magmaSlot.dotDamagePerSec * 0.5))
          const actualDmg = this.takeDamage(magmaTickDmg, true)
          this.emitThrottledDotText('magma', actualDmg, '#e65100')
          if (this.enemyData.currentHealth <= 0) {
            this.die()
            return
          }
        }
      }
      this.magmaSlot.remainingMs = Math.max(0, this.magmaSlot.remainingMs - deltaMs)
      if (this.magmaSlot.remainingMs === 0) {
        this.magmaSlot.totalMs = 0
        this.magmaSlot.tenacityReduction = 0
        this.magmaSlot.fortitudeReduction = 0
        this.magmaSlot.dotDamagePerSec = 0
        this.magmaSlot.tickAccMs = 0
        this.removeStatusMark('magma')
      }
    }

    // 6. 【土·重】独立基础槽：削韧破刚 + 暴击内震（与熔岩槽完全隔离）
    if (this.heavySlot.remainingMs > 0) {
      this.heavySlot.remainingMs = Math.max(0, this.heavySlot.remainingMs - deltaMs)
      if (this.heavySlot.remainingMs === 0) {
        this.heavySlot.totalMs = 0
        this.heavySlot.tenacityReduction = 0
        this.heavySlot.fortitudeReduction = 0
        this.removeStatusMark('heavy')
      }
    }

    // 7. 【水·湿】多来源减速条目各自独立计时（强减速到期后自动平滑回落为仍存活的常规减速）
    if (this.slowEntries.length > 0) {
      for (const entry of this.slowEntries) {
        entry.remainingMs -= deltaMs
      }
      this.slowEntries = this.slowEntries.filter(e => e.remainingMs > 0)
      if (this.slowEntries.length === 0) {
        this.removeStatusMark('slow')
      }
    }

    // 8. 硬控独立槽（定身 / 冰封）与脱离硬控后的免控保护窗（安全阀 1）
    if (!wasHardCC && this.ccImmunityRemainingMs > 0) {
      this.ccImmunityRemainingMs = Math.max(0, this.ccImmunityRemainingMs - deltaMs)
    }

    if (this.stunRemainingMs > 0) {
      this.stunRemainingMs = Math.max(0, this.stunRemainingMs - deltaMs)
      if (this.stunRemainingMs === 0) {
        this.removeStatusMark('stun')
      }
    }

    if (this.freezeRemainingMs > 0) {
      this.freezeRemainingMs = Math.max(0, this.freezeRemainingMs - deltaMs)
      if (this.freezeRemainingMs === 0) {
        this.removeStatusMark('freeze')
        if (this.enemyData.isActive && this.enemyData.currentHealth > 0) {
          this.applySlow(0.35, 2500)
        }
      }
    }

    const isHardCCNow = this.isStunnedOrFrozen()
    if (wasHardCC && !isHardCCNow && !this.enemyData.isBerserk) {
      this.ccImmunityRemainingMs =
        this.enemyData.type === 'boss'
          ? EnemyEntity.BOSS_CC_IMMUNITY_MS
          : EnemyEntity.NORMAL_CC_IMMUNITY_MS
    }

    // 9. 硬控静止期间仍维持骨架待机动画与状态视觉刷新
    if (isHardCCNow) {
      if (this.warriorRig) {
        this.warriorRig.setState('idle')
        this.warriorRig.update(Math.min(50, Math.max(8, deltaMs)))
      }
      this.refreshStatusVisuals()
      if (this.aegisOrbitGfx) {
        this.aegisOrbitPhase += 0.06
        this.drawBossAegisOrbit()
      }
    }
  }

  /**
   * 【金·裂】(bleed) 专克【防御】
   * 唯一具备破甲能力的基础状态（默认削减 35% 防御，保底 >= 初始值 40%）+ 移动/静止保底流血真伤
   */
  applyBleed(
    duration: number = 2500,
    defenseReduction: number = 0.35,
    bleedDmgPerStep: number = 12,
    stationaryFullRate: boolean = false
  ): void {
    const safeDur = Math.max(100, duration)
    this.bleedSlot.remainingMs = Math.max(this.bleedSlot.remainingMs, safeDur)
    this.bleedSlot.totalMs = Math.max(this.bleedSlot.totalMs, safeDur)
    this.bleedSlot.defenseReduction = Math.min(
      DamageCalculator.MAX_RESISTANCE_REDUCTION,
      Math.max(this.bleedSlot.defenseReduction, defenseReduction)
    )
    this.bleedSlot.bleedDmgPerStep = Math.max(this.bleedSlot.bleedDmgPerStep, bleedDmgPerStep)
    this.bleedSlot.stationaryFullRate = this.bleedSlot.stationaryFullRate || stationaryFullRate
    this.setStatusMark('bleed', '裂', '#ffd54f', this.bleedSlot.remainingMs)
  }

  /**
   * 独立破甲槽（用于《八门金锁》等外部破甲来源，与【金·裂】独立共存、到期绝不互相清零）
   */
  applyArmorBreak(duration: number = 2500, percent: number = 0.35): void {
    const safeDur = Math.max(100, duration)
    this.armorBreakSlot.remainingMs = Math.max(this.armorBreakSlot.remainingMs, safeDur)
    this.armorBreakSlot.totalMs = Math.max(this.armorBreakSlot.totalMs, safeDur)
    this.armorBreakSlot.defenseReduction = Math.min(
      DamageCalculator.MAX_RESISTANCE_REDUCTION,
      Math.max(this.armorBreakSlot.defenseReduction, percent)
    )
    this.setStatusMark('armor_break', '破', '#ffd54f', this.armorBreakSlot.remainingMs)
  }

  isArmorBroken(): boolean {
    return this.bleedSlot.remainingMs > 0 || this.armorBreakSlot.remainingMs > 0
  }

  /**
   * 派生汇总当前有效防御削减（金·裂 + 独立破甲槽加算，严格夹紧于 60% 上限以捍卫 40% 防御保底）
   */
  getDefenseReductionRatio(): number {
    const bleedRed = this.bleedSlot.remainingMs > 0 ? this.bleedSlot.defenseReduction : 0
    const breakRed = this.armorBreakSlot.remainingMs > 0 ? this.armorBreakSlot.defenseReduction : 0
    return Math.min(DamageCalculator.MAX_RESISTANCE_REDUCTION, bleedRed + breakRed)
  }

  /**
   * 【木·毒】(parasite) 专克【生命】
   * 每秒损失最大生命 2%（可叠至3层，最高 6%/s）+ 50% 禁疗压制；刷新不重置 500ms 跳字周期
   */
  applyPoison(duration: number = 2500, percentPerSec: number = 0.02): void {
    const safeDur = Math.max(100, duration)
    this.poisonSlot.layers = Math.min(3, this.poisonSlot.layers + 1)
    this.poisonSlot.remainingMs = Math.max(this.poisonSlot.remainingMs, safeDur)
    this.poisonSlot.totalMs = Math.max(this.poisonSlot.totalMs, safeDur)
    this.poisonSlot.percentPerSec = Math.max(this.poisonSlot.percentPerSec, percentPerSec)
    this.poisonSlot.healingReduction = Math.max(this.poisonSlot.healingReduction, 0.50)
    this.setStatusMark(
      'poison',
      this.poisonSlot.layers > 1 ? `毒${this.poisonSlot.layers}` : '毒',
      '#4caf50',
      this.poisonSlot.remainingMs
    )
  }

  getPoisonLayers(): number {
    return this.poisonSlot.remainingMs > 0 ? this.poisonSlot.layers : 0
  }

  getHealingReductionRatio(): number {
    return this.poisonSlot.remainingMs > 0 ? this.poisonSlot.healingReduction : 0
  }

  /**
   * 【土·重】(heavy) 专克【韧性 & 刚毅】
   * 大幅削减敌军反暴击率（韧性 -25%）与反暴击伤害（刚毅 -40%），受暴击时触发额外【负重内震】伤害
   * 铁律：严禁附带减速、眩晕控场或破甲！
   */
  applyHeavy(duration: number = 2500, tenacityReduction: number = 0.25, fortitudeReduction: number = 0.40): void {
    const safeDur = Math.max(100, duration)
    this.heavySlot.remainingMs = Math.max(this.heavySlot.remainingMs, safeDur)
    this.heavySlot.totalMs = Math.max(this.heavySlot.totalMs, safeDur)
    this.heavySlot.tenacityReduction = Math.min(
      DamageCalculator.MAX_RESISTANCE_REDUCTION,
      Math.max(this.heavySlot.tenacityReduction, tenacityReduction)
    )
    this.heavySlot.fortitudeReduction = Math.min(
      DamageCalculator.MAX_RESISTANCE_REDUCTION,
      Math.max(this.heavySlot.fortitudeReduction, fortitudeReduction)
    )
    this.setStatusMark('heavy', '重', '#a1887f', this.heavySlot.remainingMs)
  }

  /**
   * 火生土【熔岩·焦土】独立相生槽：削减 40% 韧性与 60% 刚毅（汇总受 60% 上限保护），不破甲、不减速
   */
  applyMagmaField(duration: number = 4000, tenacityReduction: number = 0.40, fortitudeReduction: number = 0.60): void {
    const safeDur = Math.max(100, duration)
    this.magmaSlot.remainingMs = Math.max(this.magmaSlot.remainingMs, safeDur)
    this.magmaSlot.totalMs = Math.max(this.magmaSlot.totalMs, safeDur)
    this.magmaSlot.tenacityReduction = Math.min(
      DamageCalculator.MAX_RESISTANCE_REDUCTION,
      Math.max(this.magmaSlot.tenacityReduction, tenacityReduction)
    )
    this.magmaSlot.fortitudeReduction = Math.min(
      DamageCalculator.MAX_RESISTANCE_REDUCTION,
      Math.max(this.magmaSlot.fortitudeReduction, fortitudeReduction)
    )
    this.setStatusMark('magma', '熔', '#ff9100', this.magmaSlot.remainingMs)
  }

  /**
   * 为【火生土·熔岩焦土】槽设置独立地火 DoT 强度（取 max，不重置跳字周期）
   */
  setMagmaDotDamage(damagePerSec: number): void {
    if (this.magmaSlot.remainingMs <= 0) return
    this.magmaSlot.dotDamagePerSec = Math.max(this.magmaSlot.dotDamagePerSec, Math.max(0, damagePerSec))
  }

  isHeavy(): boolean {
    return this.heavySlot.remainingMs > 0 || this.magmaSlot.remainingMs > 0
  }

  isInMagma(): boolean {
    return this.magmaSlot.remainingMs > 0
  }

  /**
   * 派生汇总有效韧性削减（土·重 + 熔岩焦土独立共存，汇总后夹紧于 60% 上限以保底 40%）
   */
  getTenacityReductionRatio(): number {
    const heavyRed = this.heavySlot.remainingMs > 0 ? this.heavySlot.tenacityReduction : 0
    const magmaRed = this.magmaSlot.remainingMs > 0 ? this.magmaSlot.tenacityReduction : 0
    return Math.min(DamageCalculator.MAX_RESISTANCE_REDUCTION, heavyRed + magmaRed)
  }

  /**
   * 派生汇总有效刚毅削减（土·重 + 熔岩焦土独立共存，汇总后夹紧于 60% 上限以保底 40%）
   */
  getFortitudeReductionRatio(): number {
    const heavyRed = this.heavySlot.remainingMs > 0 ? this.heavySlot.fortitudeReduction : 0
    const magmaRed = this.magmaSlot.remainingMs > 0 ? this.magmaSlot.fortitudeReduction : 0
    return Math.min(DamageCalculator.MAX_RESISTANCE_REDUCTION, heavyRed + magmaRed)
  }

  /**
   * 当处于【土·重】或【熔岩·焦土】的目标受到暴击时触发【负重内震】：
   * 安全阀 2：两者共存时取高阶生效（熔岩 30% / 土重 20%），单次暴击只结算一次内震，熔岩结束后自动平滑回落为土·重
   */
  triggerHeavyCritShock(critDamageDealt: number): number {
    if (!this.isHeavy() || !this.enemyData.isActive || this.enemyData.currentHealth <= 0) return 0
    const ratio = this.isInMagma() ? 0.30 : 0.20
    const shockDmg = Math.max(2, Math.floor(critDamageDealt * ratio))
    const dealt = this.takeDamage(shockDmg)
    if (this.scene) {
      const fx = new CharacterAttackFX(this.scene)
      fx.damageText({ x: this.x, y: this.y - 18 }, `【内震】${dealt}`, { color: '#d7ccc8' })
    }
    return dealt
  }

  /**
   * 应用金生水【寒芒·碎冰】绝对冰封独立硬控槽（取最长剩余时间，受免控保护窗制约防永冻）
   */
  applyFreeze(duration: number = 2500, options?: { bypassImmunity?: boolean }): boolean {
    if (this.enemyData.isBerserk) return false
    if (!options?.bypassImmunity && this.ccImmunityRemainingMs > 0 && !this.isStunnedOrFrozen()) {
      return false
    }
    const safeDur = Math.max(100, duration)
    this.freezeRemainingMs = Math.max(this.freezeRemainingMs, safeDur)
    this.setStatusMark('freeze', '冻', '#40c4ff', this.freezeRemainingMs)
    return true
  }

  /**
   * 【火·灼】(burn) 放大【攻击力】
   * 每 0.5s 结算一次高频火伤 DoT，阵亡时触发【余烬爆燃】；
   * 高伤绝不被低伤覆盖（Math.max），且刷新绝不重置 500ms 跳字周期
   */
  applyBurn(
    damagePerSec: number,
    duration: number = 2500,
    onDeathExplode?: (enemy: EnemyEntity) => void
  ): void {
    const safeDur = Math.max(100, duration)
    this.burnSlot.remainingMs = Math.max(this.burnSlot.remainingMs, safeDur)
    this.burnSlot.totalMs = Math.max(this.burnSlot.totalMs, safeDur)
    this.burnSlot.damagePerSec = Math.max(this.burnSlot.damagePerSec, Math.max(2, damagePerSec))
    if (onDeathExplode) {
      this.onBurnDeathCallback = onDeathExplode
    }
    this.setStatusMark('burn', '灼', '#ff5252', this.burnSlot.remainingMs)
  }

  /**
   * 应用硬控定身/眩晕独立槽（取最长剩余时间，短控绝不打断长控；受免控保护窗制约，破命门/破壁可穿透）
   */
  applyStun(duration: number, options?: { bypassImmunity?: boolean }): boolean {
    if (this.enemyData.isBerserk) return false
    if (!options?.bypassImmunity && this.ccImmunityRemainingMs > 0 && !this.isStunnedOrFrozen()) {
      return false
    }
    const safeDur = Math.max(100, duration)
    this.stunRemainingMs = Math.max(this.stunRemainingMs, safeDur)
    this.setStatusMark('stun', '定', '#9c6b2f', this.stunRemainingMs)
    return true
  }

  /**
   * 【水·湿】(wet) 专克【移动速度】
   * 支持多来源减速独立共存并自动按最高生效值派生（短时强减速到期后，未到期的常规减速无缝保留！）
   */
  applySlow(percent: number = 0.35, duration: number = 2500): void {
    // 容错防御：若历史调用误传 (durationMs, percent)，自动纠正而非清零已有减速
    let effPercent = percent
    let effDuration = duration
    if (effPercent > 1 && effDuration > 0 && effDuration <= 1) {
      effPercent = duration
      effDuration = percent
    }
    const clampedPct = Math.min(EnemyEntity.MAX_SLOW_PERCENT, Math.max(0.05, effPercent))
    const safeDur = Math.max(100, effDuration)

    const existingSame = this.slowEntries.find(e => Math.abs(e.percent - clampedPct) < 0.01)
    if (existingSame) {
      existingSame.remainingMs = Math.max(existingSame.remainingMs, safeDur)
    } else {
      this.slowEntries.push({ percent: clampedPct, remainingMs: safeDur })
    }

    const maxRemaining = this.slowEntries.reduce((m, e) => Math.max(m, e.remainingMs), safeDur)
    this.setStatusMark('slow', '湿', '#3f5f7a', maxRemaining)
  }

  /**
   * 检查是否处于减速状态
   */
  isSlowed(): boolean {
    return this.getSlowPercent() > 0
  }

  /**
   * 获取当前最高有效减速百分比（多减速源取最大值，封顶 65%）
   */
  getSlowPercent(): number {
    if (this.slowEntries.length === 0) return 0
    let maxPct = 0
    for (const entry of this.slowEntries) {
      if (entry.remainingMs > 0 && entry.percent > maxPct) {
        maxPct = entry.percent
      }
    }
    return Math.min(EnemyEntity.MAX_SLOW_PERCENT, maxPct)
  }

  /**
   * 是否处于眩晕/定身或冰冻硬控中
   */
  isStunnedOrFrozen(): boolean {
    return this.stunRemainingMs > 0 || this.freezeRemainingMs > 0
  }

  /**
   * 是否处于硬控免控保护窗中
   */
  isCCImmune(): boolean {
    return this.enemyData.isBerserk || this.ccImmunityRemainingMs > 0
  }

  getCCImmunityRemainingMs(): number {
    return this.ccImmunityRemainingMs
  }

  /**
   * 获取敌军 10 槽独立状态机实时快照
   */
  public getStatusSnapshot(): EnemyStatusSnapshot {
    const slowRemaining = this.slowEntries.reduce((m, e) => Math.max(m, e.remainingMs), 0)
    return {
      baseStatuses: {
        bleed: {
          active: this.bleedSlot.remainingMs > 0,
          remainingMs: this.bleedSlot.remainingMs,
          defenseReduction: this.bleedSlot.remainingMs > 0 ? this.bleedSlot.defenseReduction : 0,
          bleedDmgPerStep: this.bleedSlot.remainingMs > 0 ? this.bleedSlot.bleedDmgPerStep : 0,
          stationaryFullRate: this.bleedSlot.stationaryFullRate
        },
        armorBreak: {
          active: this.armorBreakSlot.remainingMs > 0,
          remainingMs: this.armorBreakSlot.remainingMs,
          defenseReduction: this.armorBreakSlot.remainingMs > 0 ? this.armorBreakSlot.defenseReduction : 0
        },
        parasite: {
          active: this.poisonSlot.remainingMs > 0,
          remainingMs: this.poisonSlot.remainingMs,
          layers: this.getPoisonLayers(),
          percentPerSec: this.poisonSlot.remainingMs > 0 ? this.poisonSlot.percentPerSec : 0,
          healingReduction: this.getHealingReductionRatio()
        },
        wet: {
          active: this.isSlowed(),
          remainingMs: slowRemaining,
          slowPercent: this.getSlowPercent()
        },
        burn: {
          active: this.burnSlot.remainingMs > 0,
          remainingMs: this.burnSlot.remainingMs,
          damagePerSec: this.burnSlot.remainingMs > 0 ? this.burnSlot.damagePerSec : 0
        },
        heavy: {
          active: this.heavySlot.remainingMs > 0,
          remainingMs: this.heavySlot.remainingMs,
          tenacityReduction: this.heavySlot.remainingMs > 0 ? this.heavySlot.tenacityReduction : 0,
          fortitudeReduction: this.heavySlot.remainingMs > 0 ? this.heavySlot.fortitudeReduction : 0
        }
      },
      reactionStatuses: {
        magma: {
          active: this.magmaSlot.remainingMs > 0,
          remainingMs: this.magmaSlot.remainingMs,
          tenacityReduction: this.magmaSlot.remainingMs > 0 ? this.magmaSlot.tenacityReduction : 0,
          fortitudeReduction: this.magmaSlot.remainingMs > 0 ? this.magmaSlot.fortitudeReduction : 0,
          dotDamagePerSec: this.magmaSlot.remainingMs > 0 ? this.magmaSlot.dotDamagePerSec : 0
        },
        stun: {
          active: this.stunRemainingMs > 0,
          remainingMs: this.stunRemainingMs
        },
        freeze: {
          active: this.freezeRemainingMs > 0,
          remainingMs: this.freezeRemainingMs
        }
      },
      derived: {
        defenseReductionRatio: this.getDefenseReductionRatio(),
        tenacityReductionRatio: this.getTenacityReductionRatio(),
        fortitudeReductionRatio: this.getFortitudeReductionRatio(),
        slowPercent: this.getSlowPercent(),
        isHardCC: this.isStunnedOrFrozen(),
        ccImmunityRemainingMs: this.ccImmunityRemainingMs
      }
    }
  }

  /**
   * 是否处于 Boss 铁壁击穿的 +50% 易伤状态
   */
  isVulnerabilityBroken(): boolean {
    const now = this.scene?.time?.now ?? Date.now()
    return Boolean(this.enemyData.shieldBrokenUntil && now < this.enemyData.shieldBrokenUntil)
  }

  /**
   * 计算当前有效移速（考虑冰冻、定身与【水·湿】减速）
   */
  getEffectiveSpeed(): number {
    if (this.isStunnedOrFrozen()) {
      // 雷怒狂暴状态下免疫硬控
      if (this.enemyData.isBerserk) return this.enemyData.speed
      return 0
    }
    return Math.max(0, this.enemyData.speed * (1 - this.getSlowPercent()))
  }

  private clearAllTimers(): void {
    if (this.elementalMarkTimer) {
      this.elementalMarkTimer.destroy()
      this.elementalMarkTimer = undefined
    }
    this.elementalMarkTimers.forEach(t => t.destroy())
    this.elementalMarkTimers.clear()
    if (this.vampiricTimer) {
      this.vampiricTimer.destroy()
      this.vampiricTimer = undefined
    }
    this.bleedSlot.remainingMs = 0
    this.armorBreakSlot.remainingMs = 0
    this.poisonSlot.remainingMs = 0
    this.poisonSlot.layers = 0
    this.burnSlot.remainingMs = 0
    this.onBurnDeathCallback = undefined
    this.heavySlot.remainingMs = 0
    this.magmaSlot.remainingMs = 0
    this.slowEntries = []
    this.stunRemainingMs = 0
    this.freezeRemainingMs = 0
    this.ccImmunityRemainingMs = 0
    if (this.freezeOverlay && this.freezeOverlay.active) {
      this.freezeOverlay.destroy()
      this.freezeOverlay = undefined
    }
    if (this.sealCountdownGfx && this.sealCountdownGfx.active) {
      this.sealCountdownGfx.clear()
    }
    if (this.torsoStatusGfx && this.torsoStatusGfx.active) {
      this.torsoStatusGfx.clear()
    }
    if (this.warriorRig) {
      this.warriorRig.destroy()
      this.warriorRig = undefined
    }
    this.activeStatusMarks.forEach(m => m.destroy())
    this.activeStatusMarks.clear()
    this.statusMarkTimings.clear()
  }

  destroy(fromScene?: boolean): void {
    this.clearAllTimers()
    super.destroy(fromScene)
  }
}
