import Phaser from 'phaser'
import { TroopConfig, DeployedTroop, Point } from '@/types'
import { InkColor } from '@/ui/InkTheme'
import { InkSilhouetteRenderer } from '@/rendering/InkSilhouetteRenderer'
import { ProceduralWarriorRig, WarriorArchetype } from '@/render'

/**
 * 兵种渲染实体（水墨战阵兵人风）
 * 彻底废弃单字方块，采用生动的冷兵器甲士水墨剪影（枪兵/弓手/骑兵/刀兵）。
 * 攻击时根据攻击风格（刺击/挥砍/挽弓）播放真实冷兵器打击动作。
 */
export class TroopEntity extends Phaser.GameObjects.Container {
  private troopData: TroopConfig
  private deployedData: DeployedTroop
  private warriorSprite: Phaser.GameObjects.Image
  private warriorRig?: ProceduralWarriorRig
  private readonly rigFootOffsetY: number = 11
  private onSceneUpdate?: (_time: number, delta: number) => void
  private readonly baseSpriteX: number = 0
  private readonly baseSpriteY: number = -2
  private readonly baseSpriteScale: number = 0.50
  private rangeIndicator: Phaser.GameObjects.Graphics
  private hoverCueGfx: Phaser.GameObjects.Graphics
  private chargeBuffUntilMs: number = 0

  constructor(scene: Phaser.Scene, troop: TroopConfig, deployed: DeployedTroop) {
    super(scene, deployed.position.x, deployed.position.y)

    this.troopData = troop
    this.deployedData = deployed

    InkSilhouetteRenderer.init(scene)

    // 1. 地面水墨亲卫营阵环（含各营识别色环，区别于敌军小兵且层次克制在五虎主将之下）
    const roleColorMap: Record<string, number> = {
      spearman: 0x2c5368,
      swordsman: 0x785527,
      archer: 0x346342,
      cavalry: 0x8e2d24
    }
    const ringCol = roleColorMap[troop.type] ?? InkColor.ink
    const baseG = scene.add.graphics()
    baseG.fillStyle(0x1c1814, 0.16)
    baseG.fillEllipse(0, 10, 26, 8)
    baseG.fillStyle(ringCol, 0.12)
    baseG.fillEllipse(0, 10, 24, 7)
    baseG.lineStyle(1.3, ringCol, 0.65)
    baseG.strokeEllipse(0, 10, 24, 7)
    this.add(baseG)

    // 2. 兵人剪影（紧凑适配 40px 格子）
    const textureKey = this.getTroopTextureKey(troop.type)
    this.warriorSprite = scene.add.image(this.baseSpriteX, this.baseSpriteY, textureKey)
    this.warriorSprite.setScale(this.baseSpriteScale)
    this.add(this.warriorSprite)

    // 2.1 统一路线 A：我方亲卫营 2D 骨架（0.30 略高于普通敌兵 0.27、明显低于五虎主将 0.43）
    if (typeof scene?.add?.graphics === 'function') {
      const archetype = this.resolveTroopArchetype(troop.type)
      this.warriorRig = new ProceduralWarriorRig(
        scene,
        Math.round(deployed.position.x),
        Math.round(deployed.position.y + this.rigFootOffsetY),
        archetype,
        0.30,
        13
      )
      this.warriorSprite.setVisible(false)
      this.onSceneUpdate = (_time: number, delta: number) => {
        if (!this.active || !this.warriorRig) return
        this.warriorRig.update(Math.min(60, Math.max(8, delta)))
      }
      scene.events?.on('update', this.onSceneUpdate)
    }

    // 3. 范围指示器与骑兵战中驰援悬停微光环
    this.rangeIndicator = scene.add.graphics()
    this.addAt(this.rangeIndicator, 0)
    this.hideRangeIndicator()

    this.hoverCueGfx = scene.add.graphics()
    this.addAt(this.hoverCueGfx, 1)

    this.setDepth(12)
    scene.add.existing(this)

    this.setSize(36, 38)
    this.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-18, -19, 36, 38),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true
    })
  }

  private getTroopTextureKey(type: string): string {
    const map: Record<string, string> = {
      spearman: 'ink_troop_spearman',
      archer: 'ink_troop_archer',
      cavalry: 'ink_troop_cavalry',
      swordsman: 'ink_troop_swordsman'
    }
    return map[type] || 'ink_troop_spearman'
  }

  /**
   * 显示攻击范围（淡墨圈）
   */
  showRangeIndicator(): void {
    this.rangeIndicator.clear()
    this.rangeIndicator.lineStyle(2, InkColor.ink, 0.35)
    this.rangeIndicator.fillStyle(InkColor.ink, 0.06)
    this.rangeIndicator.fillCircle(0, 0, this.troopData.attackRange)
    this.rangeIndicator.strokeCircle(0, 0, this.troopData.attackRange)
  }

  /**
   * 隐藏攻击范围
   */
  hideRangeIndicator(): void {
    this.rangeIndicator.clear()
  }

  /**
   * 骑兵交火期悬停驰援提示环（直观告知玩家：可随时拖移驰援换位）
   */
  setCombatHoverCue(active: boolean): void {
    if (!this.hoverCueGfx || !this.hoverCueGfx.scene) return
    this.hoverCueGfx.clear()
    if (!active) return
    this.hoverCueGfx.lineStyle(1.6, 0xc89b3c, 0.92)
    this.hoverCueGfx.strokeEllipse(0, 10, 32, 10.5)
    this.hoverCueGfx.lineStyle(1.1, InkColor.cinnabar, 0.72)
    this.hoverCueGfx.strokeEllipse(0, 10, 38, 13)
  }

  private resolveTroopArchetype(type: string): WarriorArchetype {
    const map: Record<string, WarriorArchetype> = {
      spearman: 'troop_spearman',
      archer: 'troop_archer',
      cavalry: 'troop_cavalry',
      swordsman: 'troop_swordsman'
    }
    return map[type] ?? 'troop_spearman'
  }

  setPosition(x?: number, y?: number, z?: number, w?: number): this {
    super.setPosition(x, y, z, w)
    if (this.warriorRig) {
      this.warriorRig.setPosition(this.x, this.y + this.rigFootOffsetY)
    }
    return this
  }

  /**
   * 真实冷兵器动作攻击动画：枪尖突刺 / 挽弓回弹 / 铁骑前突 / 弧刀挥砍
   * 必须在播放前中断旧动画并复位基准坐标，防止极端攻速下位移和形变累积
   */
  playAttackAnimation(): void {
    if (this.warriorRig) {
      this.warriorRig.triggerAttack()
      return
    }
    const style = this.troopData.attackStyle

    this.scene.tweens.killTweensOf(this.warriorSprite)
    this.warriorSprite.setPosition(this.baseSpriteX, this.baseSpriteY)
    this.warriorSprite.setScale(this.baseSpriteScale)
    this.warriorSprite.setAngle(0)

    if (style === 'thrust') {
      // 枪尖向前猛力刺出后迅速收回
      this.scene.tweens.add({
        targets: this.warriorSprite,
        x: this.baseSpriteX + 8,
        duration: 65,
        yoyo: true,
        ease: 'Quad.easeOut',
        onComplete: () => {
          if (this.warriorSprite && this.warriorSprite.active) {
            this.warriorSprite.setPosition(this.baseSpriteX, this.baseSpriteY)
          }
        }
      })
    } else if (style === 'bow') {
      // 弓手放箭后座力后退再复位
      this.scene.tweens.add({
        targets: this.warriorSprite,
        x: this.baseSpriteX - 4,
        duration: 55,
        yoyo: true,
        ease: 'Quad.easeIn',
        onComplete: () => {
          if (this.warriorSprite && this.warriorSprite.active) {
            this.warriorSprite.setPosition(this.baseSpriteX, this.baseSpriteY)
          }
        }
      })
    } else if (style === 'slash') {
      // 刀兵向前弧线斩击
      this.scene.tweens.add({
        targets: this.warriorSprite,
        angle: 12,
        x: this.baseSpriteX + 5,
        duration: 65,
        yoyo: true,
        ease: 'Power2.easeOut',
        onComplete: () => {
          if (this.warriorSprite && this.warriorSprite.active) {
            this.warriorSprite.setPosition(this.baseSpriteX, this.baseSpriteY)
            this.warriorSprite.setAngle(0)
          }
        }
      })
    } else {
      this.scene.tweens.add({
        targets: this.warriorSprite,
        scaleX: this.baseSpriteScale * 1.1,
        scaleY: this.baseSpriteScale * 1.1,
        duration: 70,
        yoyo: true,
        onComplete: () => {
          if (this.warriorSprite && this.warriorSprite.active) {
            this.warriorSprite.setScale(this.baseSpriteScale)
          }
        }
      })
    }
  }

  /**
   * 重置兵种至基准变换（波次开始/状态恢复保险机制）
   */
  resetToBaseTransform(): void {
    this.scene.tweens.killTweensOf(this)
    this.scene.tweens.killTweensOf(this.warriorSprite)
    this.setPosition(this.deployedData.position.x, this.deployedData.position.y)
    this.warriorSprite.setPosition(this.baseSpriteX, this.baseSpriteY)
    this.warriorSprite.setScale(this.baseSpriteScale)
    this.warriorSprite.setAngle(0)
  }

  /**
   * 获取兵种配置
   */
  getTroopData(): TroopConfig {
    return this.troopData
  }

  /**
   * 获取部署数据
   */
  getDeployedData(): DeployedTroop {
    return this.deployedData
  }

  /**
   * 触发骑兵【机动冲锋】强化（战中驰援换位后 3s 攻速 +45%，伴随朱砂金环视觉反馈）
   */
  public triggerChargeBuff(nowMs: number, durationMs: number = 3000): void {
    this.chargeBuffUntilMs = nowMs + durationMs
    if (this.scene?.add?.graphics && this.scene?.tweens) {
      const g = this.scene.add.graphics()
      g.setDepth(19)
      g.setPosition(Math.round(this.x), Math.round(this.y + 8))
      g.lineStyle(2.0, 0x9e2b25, 0.9)
      g.strokeEllipse(0, 0, 34, 12)
      g.lineStyle(1.2, 0xd4af37, 0.85)
      g.strokeEllipse(0, 0, 42, 15)
      this.scene.tweens.add({
        targets: g,
        alpha: 0,
        scaleX: 1.5,
        scaleY: 1.4,
        duration: 380,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          if (g.scene) g.destroy()
        }
      })
    }
  }

  public isChargeBuffActive(nowMs: number): boolean {
    return nowMs > 0 && nowMs < this.chargeBuffUntilMs
  }

  /**
   * 更新上次攻击时间
   */
  updateLastAttackTime(time: number): void {
    this.deployedData.lastAttackTime = time
  }

  /**
   * 更新位置（拖拽重定位落点）
   */
  updatePosition(position: Point): void {
    this.deployedData.position = { x: position.x, y: position.y }
    this.setPosition(position.x, position.y)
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
