import Phaser from 'phaser'
import { WeatherType } from '@/types/militarySituation'
import { DynamicWeatherId } from '@/core/battle/WeatherSystem'
import { InkColor } from '@/ui/InkTheme'

export type AmbientWeatherMode = WeatherType | DynamicWeatherId | 'snow' | 'sand'

/**
 * 六大天时水墨天候环境渲染器（零外置素材，纯程序化宋画笔触与矿物粒子）
 * - 统一压在 depth <= 18，严禁遮挡顶部指令栏、浮笺与底栏；
 * - 覆盖六大古战场天时：晴空 / 梅雨细雨+地面水墨涟漪 / 寒潮飞雪 / 朔风飞白+枯叶 / 赤地斜晖+微星余烬 / 黄沙漫天。
 */
export class WeatherAmbientFX {
  private static FOG_TEXTURE_KEY = 'fx_weather_ink_mist_v2'
  private static RAIN_TEXTURE_KEY = 'fx_weather_slanted_rain_v2'
  private static WIND_TEXTURE_KEY = 'fx_weather_taper_wind_v2'
  private static SNOW_TEXTURE_KEY = 'fx_weather_snow_flake_v2'
  private static EMBER_TEXTURE_KEY = 'fx_weather_ember_spark_v2'
  private static LEAF_TEXTURE_KEY = 'fx_weather_autumn_leaf_v2'

  private scene: Phaser.Scene
  private currentMode: string = 'clear'
  private emitters: Phaser.GameObjects.Particles.ParticleEmitter[] = []
  private ambientOverlay: Phaser.GameObjects.Graphics | null = null
  private ambientTween: Phaser.Tweens.Tween | null = null
  private rippleTimer: Phaser.Time.TimerEvent | null = null

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.ensureTextures()
  }

  private ensureTextures(): void {
    // 1. 柔雾羽化团（6层渐变叠墨，彻底去除硬圆圈阶梯感）
    if (!this.scene.textures.exists(WeatherAmbientFX.FOG_TEXTURE_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 })
      const steps = 6
      for (let i = 0; i < steps; i++) {
        const r = 36 - i * 4.5
        const a = 0.08 + i * 0.045
        g.fillStyle(0xffffff, a)
        g.fillCircle(36, 36, r)
      }
      g.generateTexture(WeatherAmbientFX.FOG_TEXTURE_KEY, 72, 72)
      g.destroy()
    }

    // 2. 真正斜切的羽化细墨雨丝（14×22 预旋转斜角，告别垂直长条斜着平移）
    if (!this.scene.textures.exists(WeatherAmbientFX.RAIN_TEXTURE_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 })
      g.lineStyle(1.4, 0xffffff, 0.35)
      g.lineBetween(10, 1, 3, 19)
      g.lineStyle(1.1, 0xffffff, 0.92)
      g.lineBetween(9, 4, 4, 17)
      g.generateTexture(WeatherAmbientFX.RAIN_TEXTURE_KEY, 14, 22)
      g.destroy()
    }

    // 3. 两头尖细的飞白枯笔风线（40×6 书法笔锋）
    if (!this.scene.textures.exists(WeatherAmbientFX.WIND_TEXTURE_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 })
      g.fillStyle(0xffffff, 0.88)
      g.beginPath()
      g.moveTo(0, 3)
      g.lineTo(14, 1.5)
      g.lineTo(28, 2.1)
      g.lineTo(40, 3)
      g.lineTo(28, 3.9)
      g.lineTo(14, 4.5)
      g.closePath()
      g.fillPath()
      g.generateTexture(WeatherAmbientFX.WIND_TEXTURE_KEY, 40, 6)
      g.destroy()
    }

    // 4. 六瓣轻盈霜雪冰晶
    if (!this.scene.textures.exists(WeatherAmbientFX.SNOW_TEXTURE_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 })
      g.fillStyle(0xffffff, 0.4)
      g.fillCircle(6, 6, 4.5)
      g.fillStyle(0xffffff, 0.95)
      g.fillCircle(6, 6, 2.2)
      g.lineStyle(1, 0xffffff, 0.78)
      g.lineBetween(2, 6, 10, 6)
      g.lineBetween(6, 2, 6, 10)
      g.generateTexture(WeatherAmbientFX.SNOW_TEXTURE_KEY, 12, 12)
      g.destroy()
    }

    // 5. 微缩赤金余烬星火
    if (!this.scene.textures.exists(WeatherAmbientFX.EMBER_TEXTURE_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 })
      g.fillStyle(0xffffff, 0.32)
      g.fillCircle(5, 5, 4.2)
      g.fillStyle(0xffffff, 0.95)
      g.fillCircle(5, 5, 1.8)
      g.generateTexture(WeatherAmbientFX.EMBER_TEXTURE_KEY, 10, 10)
      g.destroy()
    }

    // 6. 写意秋风枯叶
    if (!this.scene.textures.exists(WeatherAmbientFX.LEAF_TEXTURE_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 })
      g.fillStyle(0xffffff, 0.9)
      g.beginPath()
      g.moveTo(1, 5)
      g.lineTo(5, 1.5)
      g.lineTo(11, 5)
      g.lineTo(5, 8.5)
      g.closePath()
      g.fillPath()
      g.generateTexture(WeatherAmbientFX.LEAF_TEXTURE_KEY, 12, 10)
      g.destroy()
    }
  }

  private resolveMode(weather: AmbientWeatherMode): 'clear' | 'rain' | 'snow' | 'wind' | 'sun' | 'sand' | 'fog' {
    switch (weather) {
      case 'wood_rain':
      case 'rain':
        return 'rain'
      case 'water_snow':
      case 'snow':
        return 'snow'
      case 'metal_wind':
      case 'wind':
        return 'wind'
      case 'fire_drought':
      case 'sun':
        return 'sun'
      case 'earth_sand':
      case 'sand':
        return 'sand'
      case 'fog':
        return 'fog'
      case 'clear':
      default:
        return 'clear'
    }
  }

  /**
   * 切换水墨天候环境（原生支持六大 DynamicWeatherId 与旧 WeatherType）
   */
  setWeather(weather: AmbientWeatherMode): void {
    const mode = this.resolveMode(weather)
    if (this.currentMode === mode) return
    this.clearCurrent()
    this.currentMode = mode

    const width = this.scene.cameras.main.width
    const height = this.scene.cameras.main.height

    switch (mode) {
      case 'rain':
        this.createRainWeather(width, height)
        break
      case 'snow':
        this.createSnowWeather(width, height)
        break
      case 'wind':
        this.createWindWeather(width, height)
        break
      case 'sun':
        this.createSunWeather(width, height)
        break
      case 'sand':
        this.createSandWeather(width, height)
        break
      case 'fog':
        this.createFogWeather(width, height)
        break
      case 'clear':
      default:
        break
    }
  }

  /**
   * 梅雨瘴林：斜切细墨雨丝 + 地面偶发极淡水墨涟漪圈（压在 HUD 下方 depth=18）
   */
  private createRainWeather(width: number, height: number): void {
    const rainEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.RAIN_TEXTURE_KEY, {
      x: { min: -40, max: width + 180 },
      y: -18,
      speedX: { min: -165, max: -115 },
      speedY: { min: 430, max: 560 },
      scale: { start: 0.9, end: 1.05 },
      alpha: { start: 0.36, end: 0.1 },
      tint: [0x4c6878, 0x5c7566, InkColor.ink],
      lifespan: 1250,
      frequency: 36,
      maxParticles: 85
    })
    rainEmitter.setDepth(18)
    this.emitters.push(rainEmitter)

    // 地面水墨微涟漪（宋画细雨点水意境）
    this.rippleTimer = this.scene.time.addEvent({
      delay: 320,
      loop: true,
      callback: () => {
        if (!this.scene?.add) return
        const rx = Phaser.Math.Between(80, width - 80)
        const ry = Phaser.Math.Between(90, height - 110)
        const g = this.scene.add.graphics()
        g.setDepth(4)
        g.lineStyle(1.0, 0x537282, 0.32)
        g.strokeEllipse(0, 0, 14, 5.5)
        g.setPosition(rx, ry)
        g.setScale(0.35)
        this.scene.tweens.add({
          targets: g,
          scaleX: 1.5,
          scaleY: 1.5,
          alpha: 0,
          duration: 620,
          ease: 'Sine.easeOut',
          onComplete: () => g.destroy()
        })
      }
    })
  }

  /**
   * 寒潮暴雪：玄冬霜雪飘落 + 微寒花青淡岚
   */
  private createSnowWeather(width: number, height: number): void {
    this.ambientOverlay = this.scene.add.graphics()
    this.ambientOverlay.fillStyle(0x527a96, 0.045)
    this.ambientOverlay.fillRect(0, 0, width, height)
    this.ambientOverlay.setDepth(3)

    const snowEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.SNOW_TEXTURE_KEY, {
      x: { min: -40, max: width + 140 },
      y: -12,
      speedX: { min: -55, max: -18 },
      speedY: { min: 48, max: 96 },
      scale: { min: 0.55, max: 1.15 },
      alpha: { start: 0.72, end: 0.12 },
      rotate: { min: 0, max: 360 },
      tint: [0xfdfbf7, 0xdcebf5, 0xb8d4e6],
      lifespan: 7600,
      frequency: 75,
      maxParticles: 70
    })
    snowEmitter.setDepth(18)
    this.emitters.push(snowEmitter)
  }

  /**
   * 朔风凛冽：两头尖细的枯笔飞白风线 + 偶飘秋风枯叶
   */
  private createWindWeather(width: number, height: number): void {
    const windEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.WIND_TEXTURE_KEY, {
      x: width + 30,
      y: { min: 64, max: height - 110 },
      speedX: { min: -420, max: -260 },
      speedY: { min: 8, max: 28 },
      scale: { start: 0.85, end: 1.35 },
      alpha: { start: 0.28, end: 0.03 },
      tint: [InkColor.ink, 0x7a7060],
      lifespan: 2100,
      frequency: 210,
      maxParticles: 18
    })
    windEmitter.setDepth(17)
    this.emitters.push(windEmitter)

    const leafEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.LEAF_TEXTURE_KEY, {
      x: width + 20,
      y: { min: 50, max: height - 140 },
      speedX: { min: -230, max: -130 },
      speedY: { min: 22, max: 58 },
      scale: { min: 0.55, max: 0.9 },
      rotate: { min: 0, max: 360 },
      alpha: { start: 0.65, end: 0.08 },
      tint: [0x9c6e3b, 0xb88644, 0x805434],
      lifespan: 4600,
      frequency: 520,
      maxParticles: 12
    })
    leafEmitter.setDepth(18)
    this.emitters.push(leafEmitter)
  }

  /**
   * 赤地焚风：左上斜照琥珀暖阳晕染 + 缓慢升腾的极微余烬星火（告别平涂橙膜）
   */
  private createSunWeather(width: number, height: number): void {
    this.ambientOverlay = this.scene.add.graphics()
    // 柔光多层斜照暖晕（源自左上，右下自然留白呼吸）
    this.ambientOverlay.fillStyle(0xd9842b, 0.045)
    this.ambientOverlay.fillCircle(width * 0.14, height * 0.08, width * 0.42)
    this.ambientOverlay.fillStyle(0xe8a84a, 0.035)
    this.ambientOverlay.fillCircle(width * 0.1, height * 0.04, width * 0.24)
    this.ambientOverlay.setDepth(3)

    this.ambientTween = this.scene.tweens.add({
      targets: this.ambientOverlay,
      alpha: { from: 0.72, to: 1.0 },
      duration: 2800,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1
    })

    const emberEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.EMBER_TEXTURE_KEY, {
      x: { min: 40, max: width - 40 },
      y: { min: height - 160, max: height - 60 },
      speedX: { min: -24, max: 24 },
      speedY: { min: -46, max: -18 },
      scale: { start: 0.7, end: 0.15 },
      alpha: { start: 0.55, end: 0 },
      tint: [0xd96b27, 0xe8a838, 0xb53a28],
      lifespan: 3600,
      frequency: 260,
      maxParticles: 20
    })
    emberEmitter.setDepth(17)
    this.emitters.push(emberEmitter)
  }

  /**
   * 黄沙漫天：大漠暖赭流沙轻烟 + 细沙斜掠
   */
  private createSandWeather(width: number, height: number): void {
    this.ambientOverlay = this.scene.add.graphics()
    this.ambientOverlay.fillStyle(0xb58d52, 0.05)
    this.ambientOverlay.fillRect(0, 0, width, height)
    this.ambientOverlay.setDepth(3)

    const hazeEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.FOG_TEXTURE_KEY, {
      x: width + 60,
      y: { min: 50, max: height - 90 },
      speedX: { min: -110, max: -55 },
      speedY: { min: -4, max: 8 },
      scale: { start: 1.6, end: 3.1 },
      alpha: { start: 0, end: 0.13, ease: 'Sine.easeInOut' },
      tint: [0xb89660, 0xa88248, 0xc7aa78],
      lifespan: 5200,
      frequency: 280,
      maxParticles: 24
    })
    hazeEmitter.setDepth(4)
    this.emitters.push(hazeEmitter)

    const gritEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.WIND_TEXTURE_KEY, {
      x: width + 24,
      y: { min: 60, max: height - 100 },
      speedX: { min: -360, max: -220 },
      speedY: { min: 6, max: 24 },
      scale: { start: 0.45, end: 0.8 },
      alpha: { start: 0.3, end: 0.04 },
      tint: [0x9e773e, 0xba9558],
      lifespan: 1900,
      frequency: 170,
      maxParticles: 22
    })
    gritEmitter.setDepth(17)
    this.emitters.push(gritEmitter)
  }

  /**
   * 浓雾锁江：羽化淡墨烟岚徐徐漂移
   */
  private createFogWeather(width: number, height: number): void {
    const fogEmitter = this.scene.add.particles(0, 0, WeatherAmbientFX.FOG_TEXTURE_KEY, {
      x: { min: -60, max: width + 60 },
      y: { min: 45, max: height - 100 },
      speedX: { min: 10, max: 24 },
      speedY: { min: -2, max: 2 },
      scale: { start: 1.8, end: 3.2 },
      alpha: { start: 0, end: 0.13, ease: 'Sine.easeInOut' },
      tint: [InkColor.ink, 0x6a6458, 0x948d7e],
      lifespan: 6000,
      frequency: 280,
      maxParticles: 26
    })
    fogEmitter.setDepth(4)
    this.emitters.push(fogEmitter)
  }

  private clearCurrent(): void {
    if (this.rippleTimer) {
      this.rippleTimer.remove(false)
      this.rippleTimer = null
    }
    for (const em of this.emitters) {
      em.destroy()
    }
    this.emitters = []
    if (this.ambientTween) {
      this.ambientTween.stop()
      this.ambientTween = null
    }
    if (this.ambientOverlay) {
      this.ambientOverlay.destroy()
      this.ambientOverlay = null
    }
  }

  destroy(): void {
    this.clearCurrent()
  }
}
