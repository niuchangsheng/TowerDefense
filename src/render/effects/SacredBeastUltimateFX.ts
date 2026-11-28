import type Phaser from 'phaser'
import { WuXing } from '@/types'
import { InkColor, InkText, inkText } from '../typography'

/**
 * 四圣兽 + 麒麟 · 双 Lv.5 终极大招演出管理器 (SacredBeastUltimateFX)
 *
 * 三拍电影级节拍（总长 1.45s）：
 * 1. 0.00 ~ 0.25s：战场压上 75% 浓墨微暗聚焦幕布 + 侧边水墨诗号卷轴切入；
 * 2. 0.20 ~ 1.15s：高精度水墨泥金圣兽原画以 SCREEN 混合模式无缝消黑边降临，
 *    叠加专属入场动势（腾掠/展翅/扑杀/覆海/重蹄踏地）+ 55ms 顿帧 + 微震屏；
 * 3. 1.15 ~ 1.45s：暗幕如墨雾散去，无缝回归正常战斗。
 */

export type SacredBeastKey = 'qinglong' | 'zhuque' | 'baihu' | 'xuanwu' | 'qilin'

export interface SacredBeastMeta {
  key: SacredBeastKey
  textureKey: string
  wuXing: WuXing
  sealLabel: string
  heroName: string
  poemLine1: string
  poemLine2: string
  accentHex: number
  motion: 'swoop' | 'expand' | 'pounce' | 'rise' | 'stomp'
}

export const SACRED_BEAST_META: Record<SacredBeastKey, SacredBeastMeta> = {
  qinglong: {
    key: 'qinglong',
    textureKey: 'beast_qinglong',
    wuXing: 'wood',
    sealLabel: '青龙',
    heroName: '关羽',
    poemLine1: '千里单骑斩华雄',
    poemLine2: '青龙偃月镇河山',
    accentHex: 0x4fb85a,
    motion: 'swoop'
  },
  zhuque: {
    key: 'zhuque',
    textureKey: 'beast_zhuque',
    wuXing: 'fire',
    sealLabel: '朱雀',
    heroName: '张飞',
    poemLine1: '长坂桥头雷霆吼',
    poemLine2: '朱雀展翼焚九霄',
    accentHex: 0xe03e24,
    motion: 'expand'
  },
  baihu: {
    key: 'baihu',
    textureKey: 'beast_baihu',
    wuXing: 'metal',
    sealLabel: '白虎',
    heroName: '马超',
    poemLine1: '锦马银枪踏西凉',
    poemLine2: '白虎啸月裂苍穹',
    accentHex: 0xf5d26b,
    motion: 'pounce'
  },
  xuanwu: {
    key: 'xuanwu',
    textureKey: 'beast_xuanwu',
    wuXing: 'water',
    sealLabel: '玄武',
    heroName: '赵云',
    poemLine1: '七进七出龙胆寒',
    poemLine2: '玄武覆海镇玄冰',
    accentHex: 0x3ca2e6,
    motion: 'rise'
  },
  qilin: {
    key: 'qilin',
    textureKey: 'beast_qilin',
    wuXing: 'earth',
    sealLabel: '麒麟',
    heroName: '黄忠',
    poemLine1: '定军山巅落雕弓',
    poemLine2: '麒麟踏云碎山河',
    accentHex: 0xe69b2e,
    motion: 'stomp'
  }
}

/** 五行属性映射到对应圣兽 */
export function getSacredBeastByWuXing(wuXing: WuXing): SacredBeastKey {
  switch (wuXing) {
    case 'wood': return 'qinglong'
    case 'fire': return 'zhuque'
    case 'metal': return 'baihu'
    case 'water': return 'xuanwu'
    case 'earth': return 'qilin'
  }
}

export interface PlayUltimateOptions {
  /** 覆盖默认诗号/武将名 */
  heroName?: string
  /** 演出结束回调 */
  onComplete?: () => void
  /** 渲染基础深度，默认 48 */
  depth?: number
}

/**
 * 在战斗场景中播放四圣兽 + 麒麟双 Lv.5 终极大招演出
 */
export function playSacredBeastUltimate(
  scene: Phaser.Scene,
  beastOrWuXing: SacredBeastKey | WuXing,
  options: PlayUltimateOptions = {}
): void {
  if (!scene?.add || typeof scene.add.rectangle !== 'function' || !scene?.tweens) {
    options.onComplete?.()
    return
  }

  const key: SacredBeastKey =
    beastOrWuXing in SACRED_BEAST_META
      ? (beastOrWuXing as SacredBeastKey)
      : getSacredBeastByWuXing(beastOrWuXing as WuXing)
  const meta = SACRED_BEAST_META[key]
  const depth = options.depth ?? 48
  const w = Math.round(scene.cameras?.main?.width || 1280)
  const h = Math.round(scene.cameras?.main?.height || 720)
  const cx = Math.round(w / 2)
  const cy = Math.round(h / 2)

  // 1. 浓墨压暗聚焦幕布 (75% 暗墨，让圣兽原画以 SCREEN 叠透如大片般通透)
  const dimCurtain = scene.add.rectangle(cx, cy, w, h, 0x0a0908, 0)
  dimCurtain.setDepth(depth)
  dimCurtain.setScrollFactor(0)

  scene.tweens.add({
    targets: dimCurtain,
    alpha: 0.74,
    duration: 200,
    ease: 'Quad.easeOut',
    onComplete: () => {
      scene.tweens.add({
        targets: dimCurtain,
        alpha: 0,
        delay: 920,
        duration: 320,
        ease: 'Quad.easeIn',
        onComplete: () => {
          if (dimCurtain.scene) dimCurtain.destroy()
          options.onComplete?.()
        }
      })
    }
  })

  // 2. 高精度水墨泥金圣兽法相原画（使用 SCREEN 混合模式消除纯黑底）
  if (scene.textures?.exists(meta.textureKey) && typeof scene.add.image === 'function') {
    const startX = meta.motion === 'swoop' || meta.motion === 'pounce' ? cx - 120 : cx + 30
    const startY = meta.motion === 'rise' ? cy + 90 : (meta.motion === 'stomp' ? cy - 85 : cy)
    const beastImg = scene.add.image(startX, startY, meta.textureKey)
    beastImg.setDepth(depth + 1)
    beastImg.setScrollFactor(0)
    beastImg.setAlpha(0)
    beastImg.setScale(0.76)
    // Phaser.BlendModes.SCREEN = 3，避免 Node 单测导入 Phaser 值依赖
    beastImg.setBlendMode(3)

    scene.tweens.add({
      targets: beastImg,
      x: cx + 40,
      y: cy,
      scale: 0.96,
      alpha: 1,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        // 触发镜头轻微震屏
        scene.cameras?.main?.shake?.(220, 0.008)
        scene.tweens.add({
          targets: beastImg,
          alpha: 0,
          scale: 1.04,
          delay: 720,
          duration: 320,
          ease: 'Quad.easeIn',
          onComplete: () => {
            if (beastImg.scene) beastImg.destroy()
          }
        })
      }
    })
  }

  // 3. 侧边名将诗号水墨卷轴切入
  if (typeof scene.add.container === 'function') {
    const scrollContainer = scene.add.container(-120, cy)
    scrollContainer.setDepth(depth + 2)
    scrollContainer.setScrollFactor(0)

    const bg = scene.add.graphics()
    bg.fillStyle(InkColor.paper, 0.95)
    bg.fillRoundedRect(-54, -120, 108, 240, 6)
    bg.lineStyle(2, 0xa0782f, 0.95)
    bg.strokeRoundedRect(-54, -120, 108, 240, 6)

    // 朱砂圣兽印章
    bg.fillStyle(InkColor.cinnabar, 0.96)
    bg.fillRoundedRect(-20, -104, 40, 22, 3)

    const sealTxt = inkText(scene, 0, -93, meta.sealLabel, {
      size: 13,
      color: InkText.paper,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const poem1 = inkText(scene, -16, 10, meta.poemLine1.split('').join('\n'), {
      size: 16,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const poem2 = inkText(scene, 18, 10, meta.poemLine2.split('').join('\n'), {
      size: 16,
      color: InkText.cinnabar,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    scrollContainer.add([bg, sealTxt, poem1, poem2])

    scene.tweens.add({
      targets: scrollContainer,
      x: 84,
      duration: 240,
      ease: 'Back.easeOut',
      onComplete: () => {
        scene.tweens.add({
          targets: scrollContainer,
          x: -110,
          alpha: 0,
          delay: 820,
          duration: 280,
          ease: 'Quad.easeIn',
          onComplete: () => {
            if (scrollContainer.scene) scrollContainer.destroy()
          }
        })
      }
    })
  }
}
