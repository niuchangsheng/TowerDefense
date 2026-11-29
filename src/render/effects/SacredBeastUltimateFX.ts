import type Phaser from 'phaser'
import { WuXing } from '@/types'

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
  /** 施法武将世界坐标（提供时在武将身周局部浮现圣兽虚影，绝不遮挡全屏） */
  origin?: { x: number; y: number }
  /** 演出结束回调 */
  onComplete?: () => void
  /** 渲染基础深度，默认 34 */
  depth?: number
}

/**
 * 在战斗场景中播放四圣兽 + 麒麟终极大招局部法相增强演出
 * （取消全屏黑幕与重复卷轴，在施法武将身周浮现半透明圣兽虚影 + 泥金气环，绝不遮挡战局）
 */
export function playSacredBeastUltimate(
  scene: Phaser.Scene,
  beastOrWuXing: SacredBeastKey | WuXing,
  options: PlayUltimateOptions = {}
): void {
  if (!scene?.add || !scene?.tweens) {
    options.onComplete?.()
    return
  }

  const key: SacredBeastKey =
    beastOrWuXing in SACRED_BEAST_META
      ? (beastOrWuXing as SacredBeastKey)
      : getSacredBeastByWuXing(beastOrWuXing as WuXing)
  const meta = SACRED_BEAST_META[key]
  const depth = options.depth ?? 34
  const w = Math.round(scene.cameras?.main?.width || 1280)
  const h = Math.round(scene.cameras?.main?.height || 720)
  const cx = Math.round(options.origin?.x ?? w / 2)
  const cy = Math.round(options.origin?.y ?? h / 2)

  // 1. 施法武将脚下泥金 + 本命矿物色扩环脉冲（局部增强，零黑幕遮挡）
  if (typeof scene.add.graphics === 'function') {
    const halo = scene.add.graphics()
    halo.setDepth(depth)
    if (typeof halo.strokeEllipse === 'function') {
      halo.lineStyle(2.2, 0xc89b3c, 0.85)
      halo.strokeEllipse(cx, cy + 8, 52, 20)
      halo.lineStyle(1.6, meta.accentHex, 0.72)
      halo.strokeEllipse(cx, cy + 8, 66, 25)
    }

    scene.tweens.add({
      targets: halo,
      alpha: 0,
      scaleX: 1.45,
      scaleY: 1.35,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (halo.scene) halo.destroy()
      }
    })
  }

  // 2. 武将头顶局部半透明圣兽法相虚影（约 190px 宽，SCREEN 混合模式自然消黑边，0.76s 轻盈散去）
  if (scene.textures?.exists(meta.textureKey) && typeof scene.add.image === 'function') {
    const beastImg = scene.add.image(cx, cy - 22, meta.textureKey)
    beastImg.setDepth(depth + 1)
    beastImg.setAlpha(0)
    if (typeof beastImg.setDisplaySize === 'function') {
      beastImg.setDisplaySize(190, 108)
    } else if (typeof beastImg.setScale === 'function') {
      beastImg.setScale(0.22)
    }
    // Phaser.BlendModes.SCREEN = 3，避免 Node 单测导入 Phaser 值依赖
    beastImg.setBlendMode(3)

    const targetScaleX = beastImg.scaleX || 0.22
    const targetScaleY = beastImg.scaleY || 0.22
    beastImg.setScale(targetScaleX * 0.78, targetScaleY * 0.78)

    scene.tweens.add({
      targets: beastImg,
      y: cy - 42,
      scaleX: targetScaleX,
      scaleY: targetScaleY,
      alpha: 0.78,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        scene.cameras?.main?.shake?.(120, 0.003)
        scene.tweens.add({
          targets: beastImg,
          y: cy - 58,
          alpha: 0,
          scaleX: targetScaleX * 1.08,
          scaleY: targetScaleY * 1.08,
          delay: 260,
          duration: 280,
          ease: 'Quad.easeIn',
          onComplete: () => {
            if (beastImg.scene) beastImg.destroy()
            options.onComplete?.()
          }
        })
      }
    })
  } else {
    options.onComplete?.()
  }
}
