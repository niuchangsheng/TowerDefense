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

// 同场景同武将圣兽法相视觉演出节流（防止高倍速下短 CD 连续叠图挡路）
const lastUltimatePlayAt = new WeakMap<object, Map<string, number>>()

/**
 * 在战斗场景中播放四圣兽 + 麒麟终极大招局部法相增强演出
 *
 * 视觉技术关键：
 * 1. 局部柔边深墨云团衬底 + SCREEN 混合 268×152 泥金圣兽法相，确保黑底原画在亮宣纸上璀璨显现而不占满战局；
 * 2. 脚下气环以 setPosition(rawX, rawY+8) 为缩放锚点，杜绝 Graphics(0,0) 缩放漂移；
 * 3. 单一硬兜底 delayedCall(1150) 销毁机制 + 4.5s 同将视觉节流，100% 杜绝高倍速下残影卡屏。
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

  // 实战 4.5s 同将演出节流（仅在有真实 scene.time.now 时启用，不影响单元测试）
  const nowMs = scene.time?.now
  if (typeof nowMs === 'number' && nowMs > 0) {
    let sceneMap = lastUltimatePlayAt.get(scene)
    if (!sceneMap) {
      sceneMap = new Map()
      lastUltimatePlayAt.set(scene, sceneMap)
    }
    const throttleKey = `${key}_${options.heroName || meta.heroName}`
    const prev = sceneMap.get(throttleKey) ?? -99999
    if (nowMs - prev < 4500) {
      options.onComplete?.()
      return
    }
    sceneMap.set(throttleKey, nowMs)
  }

  const depth = options.depth ?? 34
  const w = Math.round(scene.cameras?.main?.width || 1280)
  const h = Math.round(scene.cameras?.main?.height || 720)
  const rawX = Math.round(options.origin?.x ?? w / 2)
  const rawY = Math.round(options.origin?.y ?? h / 2)
  // 圣兽法相浮于武将上方偏中，夹紧在安全视区内
  const cx = Math.round(Math.max(170, Math.min(w - 170, rawX)))
  const cy = Math.round(Math.max(125, Math.min(h - 150, rawY - 46)))

  const cleanupTargets: Array<{ scene?: unknown; destroy?: () => void }> = []
  let finished = false
  const forceCleanup = () => {
    for (const obj of cleanupTargets) {
      if (obj && obj.scene && typeof obj.destroy === 'function') {
        obj.destroy()
      }
    }
    cleanupTargets.length = 0
    if (!finished) {
      finished = true
      options.onComplete?.()
    }
  }

  // 1. 施法武将脚下泥金 + 本命矿物色双环气浪（严格锚定在武将脚下坐标，零偏移！）
  if (typeof scene.add.graphics === 'function') {
    const halo = scene.add.graphics()
    halo.setDepth(depth)
    halo.setPosition?.(rawX, rawY + 8)
    if (typeof halo.strokeEllipse === 'function') {
      halo.lineStyle(2.4, 0xd4af37, 0.92)
      halo.strokeEllipse(0, 0, 54, 20)
      halo.lineStyle(1.6, meta.accentHex, 0.85)
      halo.strokeEllipse(0, 0, 74, 26)
      halo.lineStyle(1.1, 0xfaf0d7, 0.62)
      halo.strokeEllipse(0, 0, 38, 14)
    }
    cleanupTargets.push(halo)

    scene.tweens.add({
      targets: halo,
      alpha: 0,
      scaleX: 1.55,
      scaleY: 1.45,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (halo.scene) halo.destroy()
      }
    })
  }

  // 2. 紧凑柔边深墨云涡衬底（恰到好处托起 268×152 圣兽泥金主体，绝不盖住整片路径）
  let inkBackdrop: Phaser.GameObjects.Graphics | null = null
  if (typeof scene.add.graphics === 'function') {
    inkBackdrop = scene.add.graphics()
    inkBackdrop.setDepth(depth + 1)
    inkBackdrop.setPosition?.(cx, cy)
    if (typeof inkBackdrop.fillEllipse === 'function') {
      inkBackdrop.fillStyle(0x181410, 0.22)
      inkBackdrop.fillEllipse(0, 0, 304, 174)
      inkBackdrop.fillStyle(0x120e0b, 0.48)
      inkBackdrop.fillEllipse(-16, 4, 266, 150)
      inkBackdrop.fillEllipse(18, -4, 260, 148)
      inkBackdrop.fillStyle(0x090807, 0.86)
      inkBackdrop.fillEllipse(0, 0, 236, 132)
      if (typeof inkBackdrop.strokeEllipse === 'function') {
        inkBackdrop.lineStyle(1.4, meta.accentHex, 0.56)
        inkBackdrop.strokeEllipse(0, 0, 262, 148)
        inkBackdrop.lineStyle(0.9, 0xd4af37, 0.45)
        inkBackdrop.strokeEllipse(0, 0, 276, 158)
      }
    }
    inkBackdrop.setAlpha?.(0)
    cleanupTargets.push(inkBackdrop)

    scene.tweens.add({
      targets: inkBackdrop,
      alpha: 0.96,
      duration: 180,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (!inkBackdrop || !inkBackdrop.scene) return
        scene.tweens.add({
          targets: inkBackdrop,
          alpha: 0,
          delay: 340,
          duration: 280,
          ease: 'Quad.easeIn',
          onComplete: () => {
            if (inkBackdrop && inkBackdrop.scene) inkBackdrop.destroy()
          }
        })
      }
    })
  }

  // 3. 紧贴云团下方精炼诗号题识
  if (typeof scene.add.text === 'function') {
    const caption = `${meta.sealLabel}法相 · ${options.heroName || meta.heroName}`
    const titleObj = scene.add.text(cx, cy + 72, caption, {
      fontFamily: '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif',
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#f8ebd0',
      stroke: '#16110d',
      strokeThickness: 3
    })
    titleObj.setOrigin?.(0.5, 0.5)
    titleObj.setDepth?.(depth + 3)
    titleObj.setAlpha?.(0)
    cleanupTargets.push(titleObj as any)

    scene.tweens.add({
      targets: titleObj,
      alpha: 0.96,
      y: cy + 66,
      duration: 190,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (!(titleObj as any).scene) return
        scene.tweens.add({
          targets: titleObj,
          alpha: 0,
          y: cy + 58,
          delay: 320,
          duration: 260,
          ease: 'Quad.easeIn',
          onComplete: () => {
            if ((titleObj as any).scene) titleObj.destroy?.()
          }
        })
      }
    })
  }

  // 4. 高清圣兽泥金法相（268×152，SCREEN 叠透在深墨云团之上）
  if (scene.textures?.exists(meta.textureKey) && typeof scene.add.image === 'function') {
    let startOffX = 0
    let startOffY = 14
    if (meta.motion === 'swoop') { startOffX = -22; startOffY = 10 }
    else if (meta.motion === 'pounce') { startOffX = 20; startOffY = -10 }
    else if (meta.motion === 'rise') { startOffX = 0; startOffY = 22 }
    else if (meta.motion === 'stomp') { startOffX = 0; startOffY = -18 }

    const beastImg = scene.add.image(cx + startOffX, cy + startOffY, meta.textureKey)
    beastImg.setDepth(depth + 2)
    beastImg.setAlpha(0)
    if (typeof beastImg.setDisplaySize === 'function') {
      beastImg.setDisplaySize(268, 152)
    } else if (typeof beastImg.setScale === 'function') {
      beastImg.setScale(0.32)
    }
    // Phaser.BlendModes.SCREEN = 3
    beastImg.setBlendMode(3)
    cleanupTargets.push(beastImg)

    const targetScaleX = beastImg.scaleX || 0.32
    const targetScaleY = beastImg.scaleY || 0.32
    beastImg.setScale(targetScaleX * 0.80, targetScaleY * 0.80)

    scene.tweens.add({
      targets: beastImg,
      x: cx,
      y: cy,
      scaleX: targetScaleX,
      scaleY: targetScaleY,
      alpha: 0.98,
      duration: 190,
      ease: 'Back.easeOut',
      onComplete: () => {
        scene.cameras?.main?.shake?.(110, 0.0032)
        if (!beastImg.scene) {
          forceCleanup()
          return
        }
        scene.tweens.add({
          targets: beastImg,
          y: cy - 12,
          alpha: 0,
          scaleX: targetScaleX * 1.06,
          scaleY: targetScaleY * 1.06,
          delay: 320,
          duration: 260,
          ease: 'Quad.easeIn',
          onComplete: () => {
            forceCleanup()
          }
        })
      }
    })
  } else {
    forceCleanup()
  }

  // 硬兜底定时器：无论倍速/切场/异常，1150ms 后强制清理所有临时对象
  scene.time?.delayedCall?.(1150, forceCleanup)
}
