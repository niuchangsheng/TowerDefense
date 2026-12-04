import Phaser from 'phaser'
import { Enemy, Point, WuXing } from '@/types'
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
 */
export class EnemyEntity extends Phaser.GameObjects.Container {
  private enemyData: Enemy
  private healthBar: Phaser.GameObjects.Graphics
  private warriorSprite: Phaser.GameObjects.Image
  private warriorRig?: ProceduralWarriorRig
  private rigFootOffsetY: number = 10
  private lastRigUpdateMs: number = 0
  private wispSprite: Phaser.GameObjects.Image
  private badgeRadius: number
  private lastX: number

  // 移动与五行基础状态 / 5级神兵共鸣状态
  private slowPercent: number = 0
  private armorBroken: boolean = false
  private defenseReductionRatio: number = 0
  private tenacityReductionRatio: number = 0
  private fortitudeReductionRatio: number = 0
  private heavyActive: boolean = false
  private magmaActive: boolean = false
  private bleedDamagePerMove: number = 0
  private bleedAccumulatedDist: number = 0
  private healingReductionRatio: number = 0
  private isFrozenState: boolean = false
  private freezeOverlay?: Phaser.GameObjects.Graphics
  private isStunnedState: boolean = false
  private poisonLayers: number = 0
  private poisonTimer?: Phaser.Time.TimerEvent
  private isBurning: boolean = false
  private burnTimer?: Phaser.Time.TimerEvent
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
  private heavyTimer?: Phaser.Time.TimerEvent
  private magmaTimer?: Phaser.Time.TimerEvent
  private bleedTimer?: Phaser.Time.TimerEvent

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
              const healMult = Math.max(0, 1 - this.healingReductionRatio)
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
    if (this.bleedDamagePerMove > 0 && stepDist > 0 && this.enemyData.isActive && this.enemyData.currentHealth > 0) {
      this.bleedAccumulatedDist += stepDist
      if (this.bleedAccumulatedDist >= 28) {
        this.bleedAccumulatedDist = 0
        const bleedDmg = Math.max(2, Math.floor(this.bleedDamagePerMove))
        this.takeTrueDamage(bleedDmg)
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
   */
  takeDamage(damage: number, isElementalReaction: boolean = false): number {
    let finalDamage = damage
    const now = this.scene?.time?.now ?? Date.now()

    // 1. Boss【五行铁壁】机制：铁壁存在期间，非相生反应伤害减免 60%；铁壁击穿瘫痪期间易伤 +50%
    const curAegis = this.enemyData.currentAegisGrids ?? 0
    const isBrokenVulnerable = Boolean(this.enemyData.shieldBrokenUntil && now < this.enemyData.shieldBrokenUntil)

    if (curAegis > 0 && !isElementalReaction) {
      finalDamage = Math.max(1, Math.floor(finalDamage * 0.40))
    } else if (isBrokenVulnerable) {
      finalDamage = Math.floor(finalDamage * 1.50)
    }

    // 2. 兼容无尽精英【铁壁】词缀
    const hasIronclad = this.enemyData.affixes?.some(a => a.id === 'ironclad')
    if (hasIronclad && (this.enemyData.maxAegisGrids ?? 0) === 0) {
      if (isBrokenVulnerable) {
        finalDamage = Math.floor(finalDamage * 1.5)
      } else {
        if (isElementalReaction) {
          this.breakIroncladShield()
        } else {
          finalDamage = Math.floor(finalDamage * 0.5)
        }
      }
    }

    // 3. 破甲易伤加成 35%（兼容旧调用）
    if (this.armorBroken) {
      finalDamage = Math.floor(finalDamage * 1.35)
    }

    const actualDamage = Math.min(finalDamage, this.enemyData.currentHealth)
    this.enemyData.currentHealth -= actualDamage
    this.checkBossPhase2Awakening()
    this.updateHealthBar()

    // 4. 雷怒词缀：生命值低于 35% 时进入雷怒暴走，大幅提速且免控
    const hasBerserk = this.enemyData.affixes?.some(a => a.id === 'berserk')
    if (hasBerserk && !this.enemyData.isBerserk && this.enemyData.currentHealth <= this.enemyData.maxHealth * 0.35) {
      this.enemyData.isBerserk = true
      this.enemyData.speed *= 1.4
      this.isFrozenState = false
      this.isStunnedState = false
      this.removeStatusMark('freeze')
      this.removeStatusMark('stun')
      const fx = new CharacterAttackFX(this.scene)
      fx.damageText({ x: this.x, y: this.y - 20 }, '【雷怒暴走】', { color: '#ff1744' })
    }

    // 5. 受伤受击白闪与骨架微挤压反馈（替代整屏顿帧，保持 1X~5X 打击脆爽）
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
      this.applyStun(3000)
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
      this.applyStun(1500)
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
    if (this.isBurning && this.onBurnDeathCallback) {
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
      const now = this.scene?.time?.now ?? 0
      drawTorsoStatusMotifs(
        this.torsoStatusGfx,
        {
          bleed: this.armorBroken,
          wet: this.slowPercent > 0,
          heavy: this.heavyActive,
          burn: this.isBurning,
          poisonLayers: this.poisonLayers,
          rooted: this.isStunnedState,
          frozen: this.isFrozenState,
          magma: this.magmaActive
        },
        now * 0.008
      )

      // 宣纸矿物墨韵化 · 三阶身周包覆粒子（Lv.1 脚下旋涡 / Lv.2 半身光流 / Lv.3 相生双螺旋冲天）
      const activeElements: WuXing[] = []
      if (this.poisonLayers > 0) activeElements.push('wood')
      if (this.isBurning) activeElements.push('fire')
      if (this.heavyActive) activeElements.push('earth')
      if (this.armorBroken) activeElements.push('metal')
      if (this.slowPercent > 0) activeElements.push('water')

      let auraWuXing: WuXing | null = activeElements[0] ?? null
      let catalystWuXing: WuXing | undefined
      let auraLevel: 1 | 2 | 3 = 1

      if (this.isFrozenState) {
        auraWuXing = 'water'
        catalystWuXing = 'metal'
        auraLevel = 3
      } else if (this.isStunnedState) {
        auraWuXing = 'wood'
        catalystWuXing = 'water'
        auraLevel = 3
      } else if (this.magmaActive) {
        auraWuXing = 'earth'
        catalystWuXing = 'fire'
        auraLevel = 3
      } else if (activeElements.length >= 2) {
        auraWuXing = activeElements[activeElements.length - 1]
        catalystWuXing = activeElements[0]
        auraLevel = 3
      } else if (this.poisonLayers >= 2 || (this.isBurning && this.enemyData.type !== 'normal')) {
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

  // ==================== 五大五行基础状态与 5 维克制实现 ====================

  /**
   * 【金·裂】(bleed) 专克【防御】
   * 唯一具备破甲能力的基础状态（默认削减 35% 防御，保底 >= 初始值 40%）+ 随敌军移动触发无视防御流血真伤
   */
  applyBleed(duration: number = 2500, defenseReduction: number = 0.35, bleedDmgPerStep: number = 12): void {
    this.armorBroken = true
    this.defenseReductionRatio = Math.min(0.60, Math.max(this.defenseReductionRatio, defenseReduction))
    this.bleedDamagePerMove = Math.max(this.bleedDamagePerMove, bleedDmgPerStep)
    this.setStatusMark('bleed', '裂', '#ffd54f', duration)

    if (this.bleedTimer) {
      this.bleedTimer.destroy()
    }
    if (this.scene?.time) {
      this.bleedTimer = this.scene.time.delayedCall(duration, () => {
        this.armorBroken = false
        this.defenseReductionRatio = 0
        this.bleedDamagePerMove = 0
        this.removeStatusMark('bleed')
        this.bleedTimer = undefined
      })
    }
  }

  /**
   * 应用金系【破甲】效果（兼容旧接口，指向防御削减）
   */
  applyArmorBreak(duration: number = 2500, percent: number = 0.35): void {
    this.armorBroken = true
    this.defenseReductionRatio = Math.min(0.60, Math.max(this.defenseReductionRatio, percent))
    this.setStatusMark('armor_break', '破', '#ffd54f', duration)

    if (this.scene?.time) {
      this.scene.time.delayedCall(duration, () => {
        this.armorBroken = false
        this.defenseReductionRatio = 0
        this.removeStatusMark('armor_break')
      })
    }
  }

  isArmorBroken(): boolean {
    return this.armorBroken || this.defenseReductionRatio > 0
  }

  getDefenseReductionRatio(): number {
    return Math.min(0.60, this.defenseReductionRatio)
  }

  /**
   * 【木·毒】(parasite) 专克【生命】
   * 每秒损失最大生命 2%（可叠至3层，最高 6%/s）+ 50% 禁疗压制
   */
  applyPoison(duration: number = 2500, percentPerSec: number = 0.02): void {
    this.poisonLayers = Math.min(3, this.poisonLayers + 1)
    this.healingReductionRatio = 0.50
    this.setStatusMark('poison', this.poisonLayers > 1 ? `毒${this.poisonLayers}` : '毒', '#4caf50', duration)

    if (this.poisonTimer) {
      this.poisonTimer.destroy()
    }

    if (!this.scene?.time) return

    const tickInterval = 500
    const ticks = Math.max(1, Math.floor(duration / tickInterval))
    let currentTick = 0

    this.poisonTimer = this.scene.time.addEvent({
      delay: tickInterval,
      repeat: ticks - 1,
      callback: () => {
        if (!this.active || this.enemyData.currentHealth <= 0) return
        currentTick++

        // 每 0.5s 结算半秒毒伤
        const singleDmg = Math.max(3, Math.floor(this.enemyData.maxHealth * (percentPerSec * 0.5) * this.poisonLayers))
        const actualDmg = this.takeDamage(singleDmg)

        const fx = new CharacterAttackFX(this.scene)
        fx.damageText({ x: this.x, y: this.y }, actualDmg, { color: '#2e7d32' })

        if (this.enemyData.currentHealth <= 0) {
          this.die()
        }

        if (currentTick >= ticks) {
          this.poisonLayers = 0
          this.healingReductionRatio = 0
          this.removeStatusMark('poison')
        }
      }
    })
  }

  getPoisonLayers(): number {
    return this.poisonLayers
  }

  /**
   * 【土·重】(heavy) 专克【韧性 & 刚毅】
   * 大幅削减敌军反暴击率（韧性 -25%）与反暴击伤害（刚毅 -40%），受暴击时触发额外【负重内震】伤害
   * 铁律：严禁附带减速、眩晕控场或破甲！
   */
  applyHeavy(duration: number = 2500, tenacityReduction: number = 0.25, fortitudeReduction: number = 0.40): void {
    this.heavyActive = true
    this.tenacityReductionRatio = Math.min(0.60, Math.max(this.tenacityReductionRatio, tenacityReduction))
    this.fortitudeReductionRatio = Math.min(0.60, Math.max(this.fortitudeReductionRatio, fortitudeReduction))
    this.setStatusMark('heavy', '重', '#a1887f', duration)

    if (this.heavyTimer) {
      this.heavyTimer.destroy()
    }
    if (this.scene?.time) {
      this.heavyTimer = this.scene.time.delayedCall(duration, () => {
        this.heavyActive = false
        if (!this.magmaActive) {
          this.tenacityReductionRatio = 0
          this.fortitudeReductionRatio = 0
        }
        this.removeStatusMark('heavy')
        this.heavyTimer = undefined
      })
    }
  }

  /**
   * 火生土【熔岩·焦土】区域状态：大幅削减 40% 韧性与 60% 刚毅（保底 40%），不破甲、不减速
   */
  applyMagmaField(duration: number = 4000, tenacityReduction: number = 0.40, fortitudeReduction: number = 0.60): void {
    this.magmaActive = true
    this.tenacityReductionRatio = Math.min(0.60, Math.max(this.tenacityReductionRatio, tenacityReduction))
    this.fortitudeReductionRatio = Math.min(0.60, Math.max(this.fortitudeReductionRatio, fortitudeReduction))
    this.setStatusMark('magma', '熔', '#ff9100', duration)

    if (this.magmaTimer) {
      this.magmaTimer.destroy()
    }
    if (this.scene?.time) {
      this.magmaTimer = this.scene.time.delayedCall(duration, () => {
        this.magmaActive = false
        this.tenacityReductionRatio = this.heavyActive ? 0.25 : 0
        this.fortitudeReductionRatio = this.heavyActive ? 0.40 : 0
        this.removeStatusMark('magma')
        this.magmaTimer = undefined
      })
    }
  }

  isHeavy(): boolean {
    return this.heavyActive || this.magmaActive
  }

  isInMagma(): boolean {
    return this.magmaActive
  }

  getTenacityReductionRatio(): number {
    return Math.min(0.60, this.tenacityReductionRatio)
  }

  getFortitudeReductionRatio(): number {
    return Math.min(0.60, this.fortitudeReductionRatio)
  }

  /**
   * 当处于【土·重】或【熔岩·焦土】的目标受到暴击时，触发额外 20%【负重内震】伤害
   */
  triggerHeavyCritShock(critDamageDealt: number): number {
    if (!this.isHeavy() || !this.enemyData.isActive || this.enemyData.currentHealth <= 0) return 0
    const shockDmg = Math.max(2, Math.floor(critDamageDealt * 0.20))
    const dealt = this.takeDamage(shockDmg)
    if (this.scene) {
      const fx = new CharacterAttackFX(this.scene)
      fx.damageText({ x: this.x, y: this.y - 18 }, `【内震】${dealt}`, { color: '#d7ccc8' })
    }
    return dealt
  }

  /**
   * 应用金生水【寒芒·碎冰】绝对冰封硬控效果（持续 2.5s = 2500ms）
   */
  applyFreeze(duration: number = 2500): void {
    this.isFrozenState = true
    this.setStatusMark('freeze', '冻', '#40c4ff', duration)

    if (this.scene?.time) {
      this.scene.time.delayedCall(duration, () => {
        this.isFrozenState = false
        this.removeStatusMark('freeze')
        if (this.active && this.enemyData.currentHealth > 0) {
          this.applySlow(0.35, 2500)
        }
      })
    }
  }

  /**
   * 【火·灼】(burn) 放大【攻击力】
   * 每 0.5s 结算一次高频火伤 DoT，阵亡时触发【余烬爆燃】
   */
  applyBurn(
    damagePerSec: number,
    duration: number = 2500,
    onDeathExplode?: (enemy: EnemyEntity) => void
  ): void {
    this.isBurning = true
    if (onDeathExplode) {
      this.onBurnDeathCallback = onDeathExplode
    }
    this.setStatusMark('burn', '灼', '#ff5252', duration)

    if (this.burnTimer) {
      this.burnTimer.destroy()
    }

    if (!this.scene?.time) return

    const tickInterval = 500
    const ticks = Math.max(1, Math.floor(duration / tickInterval))
    let currentTick = 0

    this.burnTimer = this.scene.time.addEvent({
      delay: tickInterval,
      repeat: ticks - 1,
      callback: () => {
        if (!this.active || this.enemyData.currentHealth <= 0) return
        currentTick++

        const tickDmg = Math.max(2, Math.floor(damagePerSec * 0.5))
        const actualDmg = this.takeDamage(tickDmg)
        const fx = new CharacterAttackFX(this.scene)
        fx.damageText({ x: this.x, y: this.y }, actualDmg, { color: '#ff1744' })

        if (this.enemyData.currentHealth <= 0) {
          this.die()
        }

        if (currentTick >= ticks) {
          this.isBurning = false
          this.removeStatusMark('burn')
        }
      }
    })
  }

  /**
   * 应用硬控定身/眩晕效果（仅由相生反应如水生木藤蔓定身、或 Boss 破盾触发）
   */
  applyStun(duration: number): void {
    this.isStunnedState = true
    this.setStatusMark('stun', '定', '#9c6b2f', duration)

    if (this.scene?.time) {
      this.scene.time.delayedCall(duration, () => {
        this.isStunnedState = false
        this.removeStatusMark('stun')
      })
    }
  }

  /**
   * 【水·湿】(wet) 专克【移动速度】
   * 唯一具备减速软控能力的基础状态（默认减速 35%，持续 2.5s = 2500ms）
   */
  applySlow(percent: number = 0.35, duration: number = 2500): void {
    this.slowPercent = Math.max(this.slowPercent, percent)
    this.setStatusMark('slow', '湿', '#3f5f7a', duration)

    if (this.scene?.time) {
      this.scene.time.delayedCall(duration, () => {
        this.slowPercent = 0
        this.removeStatusMark('slow')
      })
    }
  }

  /**
   * 检查是否处于减速状态
   */
  isSlowed(): boolean {
    return this.slowPercent > 0
  }

  /**
   * 获取减速百分比
   */
  getSlowPercent(): number {
    return this.slowPercent
  }

  /**
   * 是否处于眩晕/定身或冰冻硬控中
   */
  isStunnedOrFrozen(): boolean {
    return this.isStunnedState || this.isFrozenState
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
    return Math.max(0, this.enemyData.speed * (1 - this.slowPercent))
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
    if (this.poisonTimer) {
      this.poisonTimer.destroy()
      this.poisonTimer = undefined
    }
    if (this.burnTimer) {
      this.burnTimer.destroy()
      this.burnTimer = undefined
    }
    if (this.heavyTimer) {
      this.heavyTimer.destroy()
      this.heavyTimer = undefined
    }
    if (this.magmaTimer) {
      this.magmaTimer.destroy()
      this.magmaTimer = undefined
    }
    if (this.bleedTimer) {
      this.bleedTimer.destroy()
      this.bleedTimer = undefined
    }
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
