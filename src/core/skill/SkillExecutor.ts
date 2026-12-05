import { Scene } from 'phaser'
import { SkillConfig, SkillEffect, Point, WuXing } from '@/types'
import { EnemyEntity } from '@/entities/EnemyEntity'
import { HeroEntity } from '@/entities/HeroEntity'
import { SkillManager } from './SkillManager'
import { getSkill } from '@/data/skills'
import { InkColor, InkText, inkText, INK_FONT } from '@/ui/InkTheme'
import { playSacredBeastUltimate } from '@/render'
import { DamageCalculator } from '../battle/DamageCalculator'
import { ElementalReactionManager, HandleAttackOptions } from '../elemental/ElementalReactionManager'
import { EquipmentManager } from '../equipment/EquipmentManager'
import { CharacterAttackFX } from '@/effects/CharacterAttackFX'
import { SoundFX } from '@/effects/SoundFX'

/**
 * 技能效果执行结果
 */
export interface SkillExecutionResult {
  skillId: string
  skillName: string
  effectType: string
  damageDealt: number
  targetsHit: number
  killedEnemies: EnemyEntity[]
}

export interface SkillExecuteOptions {
  /** 技能伤害倍率修正（如《空城抚琴》+55% 即 1.55） */
  damageMultiplier?: number
  /** 技能覆盖范围倍率修正（如《空城抚琴》+55% 即 1.55） */
  rangeMultiplier?: number
  /** 是否忽略冷却检查与冷却触发（如《隆中三分》60% 零冷却协同释放） */
  ignoreCooldown?: boolean
  /** 针对每个命中目标构建完整的五行反应上下文（多搭档阵脉、天时、易伤、破壁效率） */
  buildReactionOptions?: (target: EnemyEntity) => HandleAttackOptions
}

/**
 * 技能执行器
 * 负责执行英雄主动/被动技能，按攻击力百分比加成计算伤害并联动五行反应与四阶神兵圣兽演出
 */
export class SkillExecutor {
  private scene: Scene
  private skillManager: SkillManager
  private enemyManager: any
  private attackFX: CharacterAttackFX

  constructor(scene: Scene, skillManager: SkillManager, enemyManager: any) {
    this.scene = scene
    this.skillManager = skillManager
    this.enemyManager = enemyManager
    this.attackFX = new CharacterAttackFX(scene)
  }

  /**
   * 执行技能
   * @param skillId 技能ID
   * @param casterPos 施法者位置
   * @param hero 施法英雄
   * @param targetPos 目标位置（可选）
   * @returns 执行结果
   */
  executeSkill(
    skillId: string,
    casterPos: Point,
    hero: HeroEntity,
    targetPos?: Point,
    options?: SkillExecuteOptions
  ): SkillExecutionResult | null {
    const skill = getSkill(skillId)
    if (!skill) {
      console.warn(`技能不存在: ${skillId}`)
      return null
    }

    // 检查冷却（协同零冷却触发可跳过）
    if (!options?.ignoreCooldown) {
      if (!this.skillManager.canUseSkill(skillId)) {
        return null
      }
      // 触发冷却
      this.skillManager.triggerCooldown(skillId)
    }

    // 极致去横幅：取消 420px 滑入大横幅轰炸，终极阶底层投影圣兽法相（零遮挡），普通阶仅保留紧凑刀气与名号
    let playedUltimate = false
    if (skill.type === 'active') {
      playedUltimate = this.playFourTierSkillPresentation(hero, casterPos, skill.name)
      SoundFX.gong(0.25)
    }

    const effectiveEffect: SkillEffect = {
      ...skill.effect,
      range: skill.effect.range
        ? Math.round(skill.effect.range * (options?.rangeMultiplier ?? 1))
        : skill.effect.range,
      attackMultiplier: (skill.effect.attackMultiplier ?? 1.0) * (options?.damageMultiplier ?? 1)
    }

    // 根据效果类型执行
    const result = this.executeEffect(skill, effectiveEffect, casterPos, hero, targetPos, options)

    // 播放技能特效（若刚播过终极圣兽名号，跳过同位叠字避免头顶重影）
    this.playSkillEffect(skill, casterPos, hero, targetPos, playedUltimate)

    return result
  }

  /**
   * 执行技能效果
   */
  private executeEffect(
    skill: SkillConfig,
    effect: SkillEffect,
    casterPos: Point,
    hero: HeroEntity,
    targetPos?: Point,
    options?: SkillExecuteOptions
  ): SkillExecutionResult {
    const result: SkillExecutionResult = {
      skillId: skill.id,
      skillName: skill.name,
      effectType: effect.type,
      damageDealt: 0,
      targetsHit: 0,
      killedEnemies: []
    }

    switch (effect.type) {
      case 'damage':
        this.executeDamage(effect, casterPos, hero, result, options)
        break

      case 'damageArea':
        this.executeDamageArea(effect, casterPos, hero, result, options)
        break

      case 'buff':
        this.executeBuff(effect, hero)
        result.targetsHit = 1
        break

      case 'stun':
        this.executeStun(effect, casterPos, result)
        break

      case 'slow':
        this.executeSlow(effect, casterPos, result)
        break

      default:
        console.warn(`未实现的技能效果类型: ${effect.type}`)
    }

    return result
  }

  /**
   * 执行单体或多目标穿梭伤害（如赵云【惊鸿穿云】）
   */
  private executeDamage(
    effect: SkillEffect,
    casterPos: Point,
    hero: HeroEntity,
    result: SkillExecutionResult,
    options?: SkillExecuteOptions
  ): void {
    if (!effect.range) return

    const stats = hero.getEffectiveStats()
    const heroData = hero.getHeroData()
    const element: WuXing = effect.element || heroData.wuXing
    const multiplier = effect.attackMultiplier || 1.0
    const skillBaseAtk = Math.floor(stats.attack * multiplier)

    const maxTargets = effect.maxTargets || 1
    const candidateEnemies = this.enemyManager.getEnemiesInRange(casterPos, effect.range)
    if (!candidateEnemies || candidateEnemies.length === 0) return

    // 按距离升序选取最多 maxTargets 个目标
    const sortedEnemies = candidateEnemies.slice(0, maxTargets)

    let lastPos = casterPos

    for (const target of sortedEnemies) {
      const targetData = target.getEnemyData()
      if (!targetData.isActive || targetData.currentHealth <= 0) continue

      // 五行相克倍率
      const counterMultiplier = DamageCalculator.getCounterMultiplier(element, targetData.wuXing)
      const rawDamage = Math.max(1, Math.floor(skillBaseAtk * counterMultiplier))

      const dealt = target.takeDamage(rawDamage)
      result.damageDealt += dealt
      result.targetsHit++

      // 联动五行元素相生相克反应（透传完整多搭档阵脉/天时/易伤/破壁上下文）
      const rxOpts: HandleAttackOptions = options?.buildReactionOptions
        ? { ...options.buildReactionOptions(target), attackerHeroId: heroData.id }
        : { attackerHeroId: heroData.id }
      ElementalReactionManager.getInstance(this.scene, this.enemyManager).handleAttack(
        target,
        element,
        skillBaseAtk,
        rxOpts
      )

      // 附带减速状态（若配置）
      if (effect.slowRatio && effect.statusDuration) {
        target.applySlow(effect.slowRatio, effect.statusDuration)
      }

      // 穿梭打击特效轨迹
      this.playStrikeEffect(lastPos, { x: target.x, y: target.y }, heroData.name)
      lastPos = { x: target.x, y: target.y }

      this.attackFX.damageText({ x: target.x, y: target.y - 15 }, `【${effect.element ? '水云刺' : '绝技'}】${dealt}`, {
        color: '#00b0ff'
      })

      if (target.getEnemyData().currentHealth <= 0) {
        target.die()
        result.killedEnemies.push(target)
      }
    }
  }

  /**
   * 执行大范围五行伤害（如关羽【青龙偃月斩】、张飞【当阳断桥喝】）
   */
  private executeDamageArea(
    effect: SkillEffect,
    centerPos: Point,
    hero: HeroEntity,
    result: SkillExecutionResult,
    options?: SkillExecuteOptions
  ): void {
    if (!effect.range) return

    const stats = hero.getEffectiveStats()
    const heroData = hero.getHeroData()
    const element: WuXing = effect.element || heroData.wuXing
    const multiplier = effect.attackMultiplier || 1.0
    const skillBaseAtk = Math.floor(stats.attack * multiplier)

    const enemies = this.enemyManager.getEnemiesInRange(centerPos, effect.range)
    if (!enemies || enemies.length === 0) return

    const totalPathLen = this.enemyManager.pathFinder?.getTotalLength() || 1200

    for (const enemy of enemies) {
      const targetData = enemy.getEnemyData()
      if (!targetData.isActive || targetData.currentHealth <= 0) continue

      // 五行相克倍率
      const counterMultiplier = DamageCalculator.getCounterMultiplier(element, targetData.wuXing)
      const rawDamage = Math.max(1, Math.floor(skillBaseAtk * counterMultiplier))

      const dealt = enemy.takeDamage(rawDamage)
      result.damageDealt += dealt
      result.targetsHit++

      // 击退判定（如张飞怒吼）
      if (effect.knockbackDistance && effect.knockbackDistance > 0) {
        if (enemy.getEnemyData().pathProgress !== undefined) {
          enemy.getEnemyData().pathProgress = Math.max(
            0,
            enemy.getEnemyData().pathProgress - (effect.knockbackDistance / totalPathLen)
          )
          const newPos = this.enemyManager.pathFinder?.getPosition(enemy.getEnemyData().pathProgress)
          if (newPos) {
            enemy.updatePosition(newPos)
          }
        }
        enemy.hitShake(8)
      }

      // 眩晕判定
      if (effect.stunDuration && effect.stunDuration > 0) {
        enemy.applyStun(effect.stunDuration)
      }

      // 联动五行元素相生相克反应（透传完整多搭档阵脉/天时/易伤/破壁上下文）
      const rxOpts: HandleAttackOptions = options?.buildReactionOptions
        ? { ...options.buildReactionOptions(enemy), attackerHeroId: heroData.id }
        : { attackerHeroId: heroData.id }
      ElementalReactionManager.getInstance(this.scene, this.enemyManager).handleAttack(
        enemy,
        element,
        skillBaseAtk,
        rxOpts
      )

      const textColor = element === 'wood' ? '#2e7d32' : (element === 'fire' ? '#e65100' : '#d50000')
      this.attackFX.damageText({ x: enemy.x, y: enemy.y - 12 }, dealt, { color: textColor })

      if (enemy.getEnemyData().currentHealth <= 0) {
        enemy.die()
        result.killedEnemies.push(enemy)
      }
    }
  }

  /**
   * 执行增益效果
   */
  private executeBuff(effect: SkillEffect, _hero: HeroEntity): void {
    console.log(`[SkillExecutor] 增益效果激活: ${effect.value}%`)
  }

  /**
   * 执行纯眩晕效果
   */
  private executeStun(effect: SkillEffect, centerPos: Point, result: SkillExecutionResult): void {
    if (!effect.range || !effect.duration) return

    const enemies = this.enemyManager.getEnemiesInRange(centerPos, effect.range)
    if (!enemies) return

    for (const enemy of enemies) {
      enemy.applyStun(effect.duration)
      result.targetsHit++
    }
  }

  /**
   * 执行纯减速效果
   */
  private executeSlow(effect: SkillEffect, centerPos: Point, result: SkillExecutionResult): void {
    if (!effect.range || !effect.duration || !effect.value) return

    const enemies = this.enemyManager.getEnemiesInRange(centerPos, effect.range)
    if (!enemies) return

    const slowPercent = effect.value / 100

    for (const enemy of enemies) {
      enemy.applySlow(slowPercent, effect.duration)
      result.targetsHit++
    }
  }

  /**
   * 播放技能特效
   */
  private playSkillEffect(
    skill: SkillConfig,
    casterPos: Point,
    hero: HeroEntity,
    targetPos?: Point,
    suppressTitle: boolean = false
  ): void {
    const effect = skill.effect
    const effectPos = targetPos || casterPos
    const heroId = hero.getHeroData().id

    // 水墨气浪音效
    SoundFX.whoosh(0.2)

    switch (effect.type) {
      case 'damageArea': {
        const color = effect.element === 'wood' ? 0x2e7d32 : (effect.element === 'fire' ? 0xe65100 : 0x8e24aa)
        this.playAreaEffect(effectPos, effect.range || 100, color, skill.name, heroId, suppressTitle)
        break
      }

      case 'damage': {
        // 多目标或单体突刺特效
        this.playStrikeEffect(casterPos, targetPos, skill.name)
        break
      }

      case 'buff':
        this.playBuffEffect(casterPos, skill.name)
        break

      default:
        console.log(`[SkillExecutor] 播放技能通用特效: ${skill.name}`)
    }
  }

  /**
   * 播放范围水墨刀气/震波瞬闪（锚定本地坐标原点防缩放漂移，严禁绘制覆盖全射程的大圆盘）
   */
  private playAreaEffect(
    pos: Point,
    _range: number,
    color: number,
    skillName: string,
    heroId?: string,
    suppressTitle: boolean = false
  ): void {
    const rx = Math.round(pos.x)
    const ry = Math.round(pos.y)
    const graphics = this.scene.add.graphics()
    graphics.setDepth(24)
    graphics.setPosition?.(rx, ry)
    const compactR = 42

    if (heroId === 'hero_guanyu') {
      // 关羽青龙紧凑刀弧（纯外锋细墨弧，无实心大圆）
      graphics.lineStyle(2.6, color, 0.78)
      graphics.beginPath()
      graphics.arc(0, 0, compactR, -Math.PI * 0.7, Math.PI * 0.25, false)
      graphics.strokePath()
    } else {
      // 紧凑贴地水墨震波椭圆（仅 42px，绝不画全射程大圆圈）
      graphics.lineStyle(2.0, color, 0.72)
      if (typeof graphics.strokeEllipse === 'function') {
        graphics.strokeEllipse(0, 8, compactR * 2, compactR * 0.72)
      }
    }

    const targets: any[] = [graphics]
    let text: Phaser.GameObjects.Text | null = null
    if (!suppressTitle) {
      // 轻量战法书法名号（紧凑 14px 宣纸描边）
      text = this.scene.add.text(rx, ry - 34, `【${skillName}】`, {
        fontFamily: INK_FONT,
        fontSize: '14px',
        color: `#${color.toString(16).padStart(6, '0')}`,
        stroke: '#faf4e8',
        strokeThickness: 2.5,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(32)
      targets.push(text)
    }

    this.scene.tweens.add({
      targets,
      alpha: 0,
      scale: 1.12,
      duration: 400,
      ease: 'Sine.easeOut',
      onComplete: () => {
        graphics.destroy()
        text?.destroy()
      }
    })
  }

  /**
   * 播放打击穿刺特效（精简花青银芒一闪）
   */
  private playStrikeEffect(from: Point, to: Point | undefined, _skillName: string): void {
    if (!to) return

    const graphics = this.scene.add.graphics()
    graphics.setDepth(28)
    graphics.lineStyle(2.0, 0x387ca8, 0.82)
    graphics.lineBetween(Math.round(from.x), Math.round(from.y), Math.round(to.x), Math.round(to.y))

    this.scene.tweens.add({
      targets: graphics,
      alpha: 0,
      duration: 200,
      onComplete: () => {
        graphics.destroy()
      }
    })
  }

  /**
   * 播放增益特效
   */
  private playBuffEffect(pos: Point, skillName: string): void {
    const text = this.scene.add.text(pos.x, pos.y - 60, `【${skillName}】`, {
      fontFamily: INK_FONT,
      fontSize: '15px',
      color: '#4caf50',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(150)

    this.scene.tweens.add({
      targets: text,
      y: pos.y - 85,
      alpha: 0,
      duration: 1000,
      onComplete: () => text.destroy()
    })
  }

  /**
   * 显示绝技释放水墨横幅动效（终极阶就地叠加泥金双框与「圣兽」朱印强化，不另起遮屏弹窗）
   */
  private showBaojiImage(heroId: string, skillName: string, isUltimate: boolean = false): void {
    const baojiKey = this.getBaojiImageKey(heroId)
    if (!baojiKey || !this.scene.textures.exists(baojiKey)) return

    const width = this.scene.cameras.main.width
    const bannerY = 102
    const bannerW = isUltimate ? 420 : 380
    const bannerH = 50

    const banner = this.scene.add.container(width + bannerW / 2, bannerY)
    banner.setDepth(180)

    const bg = this.scene.add.graphics()
    bg.fillStyle(InkColor.paperPanel, 0.94)
    bg.fillRoundedRect(-bannerW / 2, -bannerH / 2, bannerW, bannerH, 4)
    bg.lineStyle(isUltimate ? 2.2 : 1.5, isUltimate ? 0xc89b3c : 0xa0782f, 0.95)
    bg.strokeRoundedRect(-bannerW / 2, -bannerH / 2, bannerW, bannerH, 4)

    bg.lineStyle(1, isUltimate ? 0x9e2b25 : InkColor.ink, isUltimate ? 0.45 : 0.25)
    bg.lineBetween(-bannerW / 2 + 10, -bannerH / 2 + 4, bannerW / 2 - 10, -bannerH / 2 + 4)
    bg.lineBetween(-bannerW / 2 + 10, bannerH / 2 - 4, bannerW / 2 - 10, bannerH / 2 - 4)

    const avatar = this.scene.add.image(-bannerW / 2 + 34, 0, baojiKey)
    avatar.setDisplaySize(42, 42)

    const ring = this.scene.add.graphics()
    ring.lineStyle(2, isUltimate ? 0xc89b3c : 0xa0782f, 0.95)
    ring.strokeCircle(-bannerW / 2 + 34, 0, 21)

    const seal = this.scene.add.rectangle(bannerW / 2 - 34, 0, 38, 20, InkColor.cinnabar)
    seal.setStrokeStyle(1, isUltimate ? 0xc89b3c : 0x6e1b15)
    const sealText = inkText(this.scene, bannerW / 2 - 34, 0, isUltimate ? '圣兽' : '绝技', {
      size: 12,
      color: '#ffffff',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    const titleText = inkText(this.scene, -8, 0, isUltimate ? `「圣兽 · ${skillName}」` : `「${skillName}」`, {
      size: 17,
      color: isUltimate ? InkText.cinnabar : InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    banner.add([bg, avatar, ring, seal, sealText, titleText])

    this.scene.tweens.add({
      targets: banner,
      x: width / 2,
      duration: 250,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.scene.time.delayedCall(450, () => {
          this.scene.tweens.add({
            targets: banner,
            x: -bannerW,
            alpha: 0,
            duration: 200,
            ease: 'Power2.easeIn',
            onComplete: () => banner.destroy()
          })
        })
      }
    })
  }

  /**
   * 第10章 §2：我军武将四阶技能发动视效递进
   * ① 原始技能 -> ② 专属神兵八卦起手阵 -> ③ 同源+相生双色流光 -> ④ 双Lv.5终极大招（0.35s战场微暗聚焦 + 名将诗号Cut-in + 五行圣兽法相）
   */
  private playFourTierSkillPresentation(hero: HeroEntity, casterPos: Point, _skillName: string): boolean {
    if (!this.scene || !this.scene.add || !this.scene.tweens) return false
    const heroData = hero.getHeroData()
    const resonance = EquipmentManager.getInstance().getHeroResonance(heroData.id, heroData.name, heroData.star)

    // Tier 2: 专属神兵八卦起手阵（锚定脚下原点、depth=7 贴地扩散，零缩放漂移零遮挡）
    if (resonance.isExclusive) {
      const bagua = this.scene.add.graphics()
      bagua.setDepth(7)
      bagua.setPosition?.(Math.round(casterPos.x), Math.round(casterPos.y + 8))
      bagua.lineStyle(1.8, 0xc89b3c, 0.82)
      if (typeof bagua.strokeEllipse === 'function') {
        bagua.strokeEllipse(0, 0, 52, 20)
      }
      this.scene.tweens.add({
        targets: bagua,
        scaleX: 1.35,
        scaleY: 1.3,
        alpha: 0,
        duration: 400,
        onComplete: () => bagua.destroy()
      })
    }

    // Tier 4: 双 Lv.5 终极大招或 5★ 专属本命神将（depth=7 无黑底真透明圣兽底层虚影，彻底零遮挡敌军与战局）
    const isUltimateTier =
      resonance.hasDualLv5Ultimate || ((heroData.star ?? 1) >= 5 && resonance.isExclusive)
    if (!isUltimateTier) return false

    playSacredBeastUltimate(this.scene, heroData.wuXing, {
      heroName: heroData.name,
      origin: casterPos,
      depth: 7
    })
    return true
  }

  /**
   * 根据英雄ID获取暴击图key
   */
  private getBaojiImageKey(heroId: string): string | null {
    const baojiKeyMap: Record<string, string> = {
      'hero_guanyu': 'baoji_guanyu',
      'hero_zhangfei': 'baoji_zhangfei',
      'hero_zhaoyun': 'baoji_zhaoyun',
      'hero_lvbu': 'baoji_lvbu',
      'hero_zhouyu': 'baoji_zhouyu',
      'hero_caocao': 'baoji_caocao',
      'hero_zhugeliang': 'baoji_zhugeliang',
      'hero_diaochan': 'baoji_diaochan'
    }
    return baojiKeyMap[heroId] || null
  }
}