import Phaser from 'phaser'
import { Hero, DeployedHero, Point, HeroStats } from '@/types'
import { InkColor, INK_WUXING } from '@/ui/InkTheme'
import { InkSilhouetteRenderer } from '@/rendering/InkSilhouetteRenderer'
import { ProceduralWarriorRig, WarriorArchetype } from '@/render'
import { getStatMultiplier } from '@/data/heroes/levelConfig'
import { EquipmentManager } from '@/core/equipment/EquipmentManager'
import { DamageCalculator } from '@/core/battle/DamageCalculator'

/**
 * 英雄渲染实体（水墨战阵将印风）
 * 彻底废弃写实大头像，采用专属水墨神将武姿立像（赵云白袍银枪、关羽青龙偃月刀、张飞丈八蛇矛），
 * 搭配八卦五行铜盘地台。
 */
export class HeroEntity extends Phaser.GameObjects.Container {
  private heroData: Hero
  private deployedData: DeployedHero
  private heroImage: Phaser.GameObjects.Image
  private warriorRig?: ProceduralWarriorRig
  private readonly rigFootOffsetY: number = 12
  private onSceneUpdate?: (_time: number, delta: number) => void
  private baseScaleX: number = 1
  private baseScaleY: number = 1
  private readonly baseImageX: number = 0
  private readonly baseImageY: number = 0
  private rangeIndicator: Phaser.GameObjects.Graphics
  private skillCooldownBar: Phaser.GameObjects.Graphics  // 技能蓄势外弧
  private skillCooldownOverlay: Phaser.GameObjects.Graphics
  private skillReadyIndicator: Phaser.GameObjects.Container  // 绝技就绪朱砂印点

  // 技能冷却状态（主动技能）
  private activeSkillCooldownPercent: number = 0
  // 局内索敌优先级（默认 first 先登：路径进度最靠前者）
  private targetPriority: 'first' | 'boss' | 'strongest' | 'closest' = 'first'
  // 局内临阵晋升阶位（0 ~ 3，消耗溢出军费强化本局战力）
  private fieldRank: number = 0
  private fieldRankPips?: Phaser.GameObjects.Graphics

  // 全身模型标志（战场网格模式下统一使用战术将印徽章，杜绝过大立绘遮挡上下行邻格与路径）
  private useFullbody: boolean = false

  constructor(scene: Phaser.Scene, hero: Hero, deployed: DeployedHero) {
    super(scene, deployed.position.x, deployed.position.y)

    this.heroData = hero
    this.deployedData = deployed
    this.useFullbody = false

    InkSilhouetteRenderer.init(scene)

    const wuxing = INK_WUXING[hero.wuXing]

    // 1. 贴地水墨五行阵盘站台（扩大视觉气势：外圈五行矿物金石阵环 + 四方八卦微刻度 + 专属神兵器灵金环）
    const tokenBg = scene.add.graphics()
    const resonance = EquipmentManager.getInstance().getHeroResonance(hero.id, hero.name, hero.star)
    if (typeof tokenBg.fillEllipse === 'function') {
      tokenBg.fillStyle(0x1c1814, 0.20)
      tokenBg.fillEllipse(0, 10, 36, 13)
      tokenBg.fillStyle(wuxing.border, 0.16)
      tokenBg.fillEllipse(0, 10, 32, 11)
      if (typeof tokenBg.strokeEllipse === 'function') {
        tokenBg.lineStyle(1.7, wuxing.border, 0.86)
        tokenBg.strokeEllipse(0, 10, 34, 12)
        // 四向方位点刻，强化“阵眼将星”辨识度
        tokenBg.fillStyle(wuxing.border, 0.92)
        tokenBg.fillCircle(-17, 10, 1.8)
        tokenBg.fillCircle(17, 10, 1.8)
        // 第10章 §2：② 专属神兵常驻器灵金环 + ③ 同源/相生双色护体灵魄
        if (resonance.isExclusive) {
          tokenBg.lineStyle(1.6, 0xd4af37, 0.92)
          tokenBg.strokeEllipse(0, 10, 41, 14.5)
        }
      }
    }
    this.add(tokenBg)

    if (resonance.hasResonance) {
      const orbG = scene.add.graphics()
      const sameColor = wuxing.border
      const genColor = resonance.generatingGem ? INK_WUXING[resonance.generatingGem.wuXing].border : 0xc89b3c
      orbG.fillStyle(sameColor, 0.95)
      orbG.fillCircle(-20, -2, 3.0)
      orbG.fillStyle(genColor, 0.95)
      orbG.fillCircle(20, -2, 3.0)
      this.add(orbG)
      scene.tweens.add({
        targets: orbG,
        angle: 360,
        duration: 3600,
        repeat: -1
      })
    }

    // 2. 英雄水墨武姿剪影（备用层）
    const imageKey = this.getHeroImageKey(hero.id)
    this.heroImage = scene.add.image(this.baseImageX, this.baseImageY, imageKey)
    this.heroImage.setDisplaySize(28, 28)
    this.baseScaleX = this.heroImage.scaleX
    this.baseScaleY = this.heroImage.scaleY
    this.add(this.heroImage)

    // 2.1 路线 A：2D 五层程序化骨架小人（拉开剪影层级：五虎上将 0.43 > 精英 0.36 > 小兵 0.27）
    const archetype = this.resolveWarriorArchetype(hero.id)
    if (archetype && typeof scene?.add?.graphics === 'function') {
      this.warriorRig = new ProceduralWarriorRig(
        scene,
        Math.round(deployed.position.x),
        Math.round(deployed.position.y + this.rigFootOffsetY),
        archetype,
        0.43,
        16
      )
      this.heroImage.setVisible(false)
      this.onSceneUpdate = (_time: number, delta: number) => {
        if (!this.active || !this.warriorRig) return
        this.warriorRig.update(Math.min(60, Math.max(8, delta)))
      }
      scene.events?.on('update', this.onSceneUpdate)
    }

    // 3. 脚底前端五行微印点 + 临阵升阶鎏金星点容器
    const wxDot = scene.add.graphics()
    wxDot.fillStyle(wuxing.border, 0.96)
    wxDot.fillCircle(0, 15.5, 3.2)
    wxDot.lineStyle(1.0, 0xf8f4ea, 0.9)
    wxDot.strokeCircle(0, 15.5, 3.2)
    this.add(wxDot)

    this.fieldRankPips = scene.add.graphics()
    this.add(this.fieldRankPips)

    // 4. 创建范围指示器
    this.rangeIndicator = scene.add.graphics()
    this.addAt(this.rangeIndicator, 0)
    this.hideRangeIndicator()

    // 5. 技能蓄气圆弧与遮罩
    this.skillCooldownBar = scene.add.graphics()
    this.add(this.skillCooldownBar)

    this.skillCooldownOverlay = scene.add.graphics()
    this.add(this.skillCooldownOverlay)

    // 6. 绝技就绪鎏金四芒星印（告别现代 App 小红点，呈武侠气满将发之韵）
    const readyG = scene.add.graphics()
    readyG.fillStyle(0xe5bc54, 0.32)
    readyG.fillCircle(0, 0, 6.2)
    readyG.fillStyle(0xf7dd8a, 0.96)
    readyG.beginPath()
    readyG.moveTo(0, -5.8)
    readyG.lineTo(1.8, -1.8)
    readyG.lineTo(5.8, 0)
    readyG.lineTo(1.8, 1.8)
    readyG.lineTo(0, 5.8)
    readyG.lineTo(-1.8, 1.8)
    readyG.lineTo(-5.8, 0)
    readyG.lineTo(-1.8, -1.8)
    readyG.closePath()
    readyG.fillPath()
    readyG.fillStyle(InkColor.cinnabar, 0.92)
    readyG.fillCircle(0, 0, 1.6)
    this.skillReadyIndicator = scene.add.container(13, -14, [readyG])
    this.skillReadyIndicator.setAlpha(0)
    this.add(this.skillReadyIndicator)
    if (scene?.tweens?.add) {
      scene.tweens.add({
        targets: this.skillReadyIndicator,
        scaleX: { from: 0.86, to: 1.14 },
        scaleY: { from: 0.86, to: 1.14 },
        duration: 760,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      })
    }

    // 设置深度
    this.setDepth(15)
    scene.add.existing(this)

    const hit = { w: 36, h: 38 }
    this.setSize(hit.w, hit.h)
    this.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-hit.w / 2, -hit.h / 2, hit.w, hit.h),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true
    })
  }

  /**
   * 判断是否使用全身模型
   */
  private shouldUseFullbody(heroId: string): boolean {
    // 目前只有赵云有全身模型
    const fullbodyHeroes = ['hero_zhaoyun']
    return fullbodyHeroes.includes(heroId) && this.scene.textures.exists(`fullbody_${heroId.replace('hero_', '')}_stand`)
  }

  /**
   * 获取英雄图片key
   */
  private getHeroImageKey(heroId: string): string {
    const silhouetteMap: Record<string, string> = {
      'hero_guanyu': 'ink_hero_guanyu',
      'hero_zhangfei': 'ink_hero_zhangfei',
      'hero_zhaoyun': 'ink_hero_zhaoyun',
      'hero_huangzhong': 'ink_hero_huangzhong',
      'hero_machao': 'ink_hero_machao'
    }

    const key = silhouetteMap[heroId]
    if (key && this.scene.textures.exists(key)) {
      return key
    }

    if (this.scene.textures.exists('ink_hero_generic')) {
      return 'ink_hero_generic'
    }

    return 'hero_placeholder'
  }

  /**
   * 映射武将 ID 到 2D 分层骨架原型
   */
  private resolveWarriorArchetype(heroId: string): WarriorArchetype | null {
    const map: Record<string, WarriorArchetype> = {
      hero_guanyu: 'guanyu',
      hero_zhaoyun: 'zhaoyun',
      hero_zhangfei: 'zhangfei',
      hero_huangzhong: 'huangzhong',
      hero_machao: 'machao'
    }
    return map[heroId] ?? null
  }

  /**
   * 同步容器位移到 2D 分层骨架（支持波间布阵拖拽实时跟随）
   */
  setPosition(x?: number, y?: number, z?: number, w?: number): this {
    super.setPosition(x, y, z, w)
    if (this.warriorRig) {
      this.warriorRig.setPosition(this.x, this.y + this.rigFootOffsetY)
    }
    return this
  }

  /**
   * 更新攻击动画（冷兵器前冲突刺与神将气魄震荡）
   * 必须基于不可变的 baseScale 与 baseImage 坐标进行补间，杜绝超高攻速下补间重叠导致的指数级形变
   */
  playAttackAnimation(): void {
    if (this.warriorRig) {
      this.warriorRig.triggerAttack()
      return
    }
    this.scene.tweens.killTweensOf(this.heroImage)
    this.heroImage.setPosition(this.baseImageX, this.baseImageY)
    this.heroImage.setScale(this.baseScaleX, this.baseScaleY)

    this.scene.tweens.add({
      targets: this.heroImage,
      x: this.baseImageX + 6,
      scaleX: this.baseScaleX * 1.08,
      scaleY: this.baseScaleY * 1.08,
      duration: 65,
      yoyo: true,
      ease: 'Power2.easeOut',
      onComplete: () => {
        if (this.heroImage && this.heroImage.active) {
          this.heroImage.setPosition(this.baseImageX, this.baseImageY)
          this.heroImage.setScale(this.baseScaleX, this.baseScaleY)
        }
      }
    })
  }

  /**
   * 重置武将至基准变换（波次开始/状态恢复保险机制）
   */
  resetToBaseTransform(): void {
    this.scene.tweens.killTweensOf(this)
    this.scene.tweens.killTweensOf(this.heroImage)
    this.setPosition(this.deployedData.position.x, this.deployedData.position.y)
    this.heroImage.setPosition(this.baseImageX, this.baseImageY)
    this.heroImage.setScale(this.baseScaleX, this.baseScaleY)
  }

  /**
   * 显示范围指示器（淡墨圈）
   */
  showRangeIndicator(): void {
    this.rangeIndicator.clear()
    this.rangeIndicator.lineStyle(2, InkColor.ink, 0.35)
    this.rangeIndicator.fillStyle(InkColor.ink, 0.06)
    const range = this.getEffectiveStats().attackRange
    this.rangeIndicator.fillCircle(0, 0, range)
    this.rangeIndicator.strokeCircle(0, 0, range)
  }

  /**
   * 隐藏范围指示器
   */
  hideRangeIndicator(): void {
    this.rangeIndicator.clear()
  }

  /**
   * 获取英雄数据
   */
  getHeroData(): Hero {
    return this.heroData
  }

  /**
   * 获取部署数据
   */
  getDeployedData(): DeployedHero {
    return this.deployedData
  }

  /**
   * 更新部署数据
   */
  updateDeployedData(data: Partial<DeployedHero>): void {
    this.deployedData = { ...this.deployedData, ...data }
    if (data.position) {
      this.setPosition(data.position.x, data.position.y)
    }
  }

  /**
   * 更新冷却时间
   */
  updateCooldown(currentCooldown: number): void {
    this.deployedData.currentCooldown = currentCooldown
  }

  /**
   * 沿脚下透视椭圆绘制气韵弧线（贴合 2.5D 站位，告别胸口平面圆环）
   */
  private strokeFootArc(
    g: Phaser.GameObjects.Graphics,
    rx: number,
    ry: number,
    cy: number,
    ratio: number
  ): void {
    const steps = Math.max(4, Math.round(28 * ratio))
    const startA = -Math.PI / 2
    const sweep = Math.PI * 2 * ratio
    g.beginPath()
    for (let i = 0; i <= steps; i++) {
      const a = startA + (sweep * i) / steps
      const px = Math.cos(a) * rx
      const py = cy + Math.sin(a) * ry
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.strokePath()
  }

  /**
   * 更新技能冷却显示
   * @param cooldownPercent 冷却百分比（0-1，1表示就绪）
   */
  updateSkillCooldownDisplay(cooldownPercent: number): void {
    this.activeSkillCooldownPercent = cooldownPercent

    this.skillCooldownBar.clear()
    this.skillCooldownOverlay.clear()

    const clamped = Math.max(0, Math.min(1, cooldownPercent))
    if (clamped >= 1) {
      // 绝技就绪：脚下透视鎏金+朱砂双气韵阵环 + 肩侧四芒星芒
      this.skillCooldownBar.lineStyle(2.0, 0xd9ad43, 0.92)
      this.strokeFootArc(this.skillCooldownBar, 19.5, 7.6, 9, 1)
      this.skillCooldownBar.lineStyle(1.1, InkColor.cinnabar, 0.72)
      this.strokeFootArc(this.skillCooldownBar, 22.5, 8.8, 9, 1)
      this.skillReadyIndicator.setAlpha(1)
    } else {
      // 蓄气中：脚下顺时针淡墨蓄气透视弧
      this.skillReadyIndicator.setAlpha(0)
      if (clamped > 0.02) {
        this.skillCooldownBar.lineStyle(1.5, InkColor.ink, 0.45)
        this.strokeFootArc(this.skillCooldownBar, 18.5, 7.2, 9, clamped)
      }
    }
  }

  /**
   * 获取/设置局内索敌优先级（先登/擒王/强敌/最近）
   */
  public getTargetPriority(): 'first' | 'boss' | 'strongest' | 'closest' {
    return this.targetPriority
  }

  public setTargetPriority(mode: 'first' | 'boss' | 'strongest' | 'closest'): void {
    this.targetPriority = mode
  }

  /**
   * 局内临阵晋升阶位（0 ~ 3 阶，消耗局内溢出军费提升本局攻击力与攻速，纳入局内攻击/攻速加成区）
   */
  public getFieldRank(): number {
    return this.fieldRank
  }

  public getFieldRankAttackBonus(): number {
    return this.fieldRank * 0.18
  }

  public getFieldRankSpeedBonus(): number {
    return this.fieldRank * 0.10
  }

  public upgradeFieldRank(): boolean {
    if (this.fieldRank >= 3) return false
    this.fieldRank += 1
    this.redrawFieldRankPips()
    // 晋升金环爆发微反馈
    if (this.scene?.add?.graphics && this.scene?.tweens) {
      const burst = this.scene.add.graphics()
      burst.setDepth(22)
      burst.lineStyle(2.2, 0xd4af37, 0.92)
      burst.strokeEllipse(this.x, this.y + 10, 42, 16)
      this.scene.tweens.add({
        targets: burst,
        alpha: 0,
        scaleX: 1.5,
        scaleY: 1.5,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          if (burst.scene) burst.destroy()
        }
      })
    }
    return true
  }

  private redrawFieldRankPips(): void {
    if (!this.fieldRankPips || !this.fieldRankPips.scene) return
    this.fieldRankPips.clear()
    if (this.fieldRank <= 0) return
    const spacing = 7.5
    const startX = -((this.fieldRank - 1) * spacing) / 2
    for (let i = 0; i < this.fieldRank; i++) {
      const px = startX + i * spacing
      const py = 20.5
      this.fieldRankPips.fillStyle(0xd4af37, 0.96)
      this.fieldRankPips.fillCircle(px, py, 2.4)
      this.fieldRankPips.lineStyle(0.9, 0x261d14, 0.85)
      this.fieldRankPips.strokeCircle(px, py, 2.4)
    }
  }

  /**
   * 更新上次攻击时间
   */
  updateLastAttackTime(time: number): void {
    this.deployedData.lastAttackTime = time
  }

  /**
   * 获取英雄五维有效属性（包含武道十境、制式兵械、专属神兵词条、已解锁槽位灵石与被动技能加成，严格执行局外总增益 <= +50% 铁律）
   */
  getEffectiveStats(): HeroStats {
    const levelMult = getStatMultiplier(this.heroData.level)
    const levelBonusRatio = Math.max(0, levelMult - 1)

    const eqBonuses = EquipmentManager.getInstance().getHeroEquipmentStatBonuses(
      this.heroData.id,
      this.heroData.star
    )
    const weaponFlatRatio =
      this.heroData.baseStats.attack > 0
        ? eqBonuses.attackFlat / this.heroData.baseStats.attack
        : 0

    // 铁律：全局局外数值总增益上限 <= +50%（武道十境 + 兵械/神兵洗练 + 宝石累加严格截断于 <= +50%）
    const totalOutAttackBonus = DamageCalculator.clampOutOfBattleBonus(
      levelBonusRatio + eqBonuses.attackPercent + weaponFlatRatio
    )
    const totalOutSpeedBonus = DamageCalculator.clampOutOfBattleBonus(eqBonuses.attackSpeedPercent)

    const attack = Math.floor(this.heroData.baseStats.attack * (1 + totalOutAttackBonus))
    let attackSpeed = this.heroData.baseStats.attackSpeed * (1 + totalOutSpeedBonus)
    const attackRange = Math.round(
      this.heroData.baseStats.attackRange + Math.min(48, eqBonuses.attackRangeFlat)
    )
    const critRate = Math.min(1.0, (this.heroData.baseStats.critRate ?? 0.15) + eqBonuses.critRateBonus)
    const critDamage = (this.heroData.baseStats.critDamage ?? 0.50) + eqBonuses.critDamageBonus

    // 应用局内被动技能加成
    const passiveSkillId = this.heroData.passiveSkillId
    if (passiveSkillId === 'skill_passive_zhaoyun') {
      // 龙胆：攻速+15%
      attackSpeed = attackSpeed * 1.15
    } else if (passiveSkillId === 'skill_passive_machao') {
      // 西凉骠骑：攻速+15%
      attackSpeed = attackSpeed * 1.15
    }

    return {
      attack,
      attackSpeed,
      attackRange,
      critRate,
      critDamage
    }
  }

  destroy(fromScene?: boolean): void {
    if (this.onSceneUpdate && this.scene?.events) {
      this.scene.events.off('update', this.onSceneUpdate)
      this.onSceneUpdate = undefined
    }
    if (this.warriorRig) {
      this.warriorRig.destroy()
      this.warriorRig = undefined
    }
    super.destroy(fromScene)
  }
}
