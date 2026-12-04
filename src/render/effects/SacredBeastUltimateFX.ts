import type Phaser from 'phaser'
import { WuXing } from '@/types'

/**
 * 四圣兽 + 麒麟 · 双 Lv.5 终极大招无遮挡法相演出管理器 (SacredBeastUltimateFX)
 *
 * 塔防零遮挡视觉架构（总长 0.78s）：
 * 1. 运行时亮度抠图（Luma-Key True Alpha）：首次触发时将黑底圣兽原画实时生成带真透明通道的缓存纹理
 *    (`beast_*_alpha`)，彻底移除旧版 304×174 实黑云团底衬，绝不在亮宣纸战场糊出一块黑洞；
 * 2. 底层法相投影（depth = 7，严格位于敌军 depth 10~14、亲卫 depth 12~13 与五虎 depth 15~16 之下）：
 *    半透圣兽虚影（224×126，峰值 alpha 0.68）自武将身后腾跃显现，行军路线、血条、状态印章与伤害飘字全程 100% 清晰可见；
 * 3. 脚下泥金五行气环（depth = 7，严格锚定脚下坐标无缩放漂移）+ 头顶精炼书法名号（580ms 轻盈消散）。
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
  textColor: string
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
    accentHex: 0x3b8a57,
    textColor: '#1f5936',
    motion: 'swoop'
  },
  zhuque: {
    key: 'zhuque',
    textureKey: 'beast_zhuque',
    wuXing: 'fire',
    sealLabel: '朱雀',
    heroName: '黄忠',
    poemLine1: '定军山巅落雕弓',
    poemLine2: '朱雀展翼焚九霄',
    accentHex: 0xc93b28,
    textColor: '#8e2418',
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
    accentHex: 0xc89b3c,
    textColor: '#6f4e10',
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
    accentHex: 0x347ca6,
    textColor: '#1d4f6e',
    motion: 'rise'
  },
  qilin: {
    key: 'qilin',
    textureKey: 'beast_qilin',
    wuXing: 'earth',
    sealLabel: '麒麟',
    heroName: '张飞',
    poemLine1: '长坂桥头雷霆吼',
    poemLine2: '麒麟踏岳碎山河',
    accentHex: 0xb57b28,
    textColor: '#6e4710',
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
  /** 施法武将世界坐标（提供时在武将身后底层浮现真透明圣兽虚影，绝不遮挡敌军与路径） */
  origin?: { x: number; y: number }
  /** 演出结束回调 */
  onComplete?: () => void
  /** 圣兽底层投影深度，默认 7（严格位于敌军 depth 10~14 与武将 depth 15~16 之下） */
  depth?: number
}

// 同场景同武将圣兽法相视觉演出节流（防止高倍速下短 CD 连续叠图干扰判读）
const lastUltimatePlayAt = new WeakMap<object, Map<string, number>>()

/**
 * 运行时将纯黑底圣兽 JPEG 抠为真透明通道纹理（Luma-Key + 椭圆软羽化，每头圣兽仅算 1 次并缓存）
 * 彻底淘汰暗色黑云衬底，让圣兽法相在亮色宣纸战场上如真水墨丹青虚影般自然浮现。
 */
function ensureAlphaBeastTexture(scene: Phaser.Scene, sourceKey: string): { key: string; isAlphaCutout: boolean } {
  const alphaKey = `${sourceKey}_alpha`
  const textures = scene.textures as any
  if (
    !textures ||
    typeof textures.exists !== 'function' ||
    typeof textures.get !== 'function' ||
    typeof textures.createCanvas !== 'function'
  ) {
    return { key: sourceKey, isAlphaCutout: false }
  }
  if (textures.exists(alphaKey)) {
    return { key: alphaKey, isAlphaCutout: true }
  }
  if (!textures.exists(sourceKey)) {
    return { key: sourceKey, isAlphaCutout: false }
  }

  try {
    const tex = textures.get(sourceKey)
    const srcImg = tex?.getSourceImage?.() as HTMLImageElement | HTMLCanvasElement | undefined
    if (!srcImg || !(srcImg.width > 0 && srcImg.height > 0)) {
      return { key: sourceKey, isAlphaCutout: false }
    }

    const outW = 320
    const outH = 180
    const canvasTex = textures.createCanvas(alphaKey, outW, outH)
    const ctx = canvasTex?.getContext?.() as CanvasRenderingContext2D | null
    if (!ctx) {
      return { key: sourceKey, isAlphaCutout: false }
    }

    ctx.clearRect(0, 0, outW, outH)
    ctx.drawImage(srcImg, 0, 0, outW, outH)
    const imgData = ctx.getImageData(0, 0, outW, outH)
    const d = imgData.data

    for (let y = 0; y < outH; y++) {
      const ny = (y / outH - 0.5) * 2
      const ny2 = ny * ny
      for (let x = 0; x < outW; x++) {
        const idx = (y * outW + x) * 4
        const r = d[idx]
        const g = d[idx + 1]
        const b = d[idx + 2]

        const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b)
        const minC = r < g ? (r < b ? r : b) : (g < b ? g : b)
        const chroma = maxC - minC
        const signal = maxC + chroma * 0.48

        if (signal <= 18) {
          d[idx + 3] = 0
          continue
        }

        const t = Math.min(1, (signal - 18) / 72)
        let alpha = t * t * (3 - 2 * t)

        // 外缘柔边椭圆羽化，消除矩形画框边界感
        const nx = (x / outW - 0.5) * 2
        const r2 = nx * nx + ny2
        if (r2 > 0.68) {
          const edgeFade = Math.max(0, 1 - (r2 - 0.68) / 0.34)
          alpha *= edgeFade * edgeFade
        }

        // 在亮宣纸上略压暗极高白点，使白虎/龙鳞线条更凝实立体
        d[idx] = Math.round(r * 0.90)
        d[idx + 1] = Math.round(g * 0.90)
        d[idx + 2] = Math.round(b * 0.90)
        d[idx + 3] = Math.round(alpha * 255)
      }
    }

    ctx.putImageData(imgData, 0, 0)
    canvasTex.refresh()
    return { key: alphaKey, isAlphaCutout: true }
  } catch {
    return { key: sourceKey, isAlphaCutout: false }
  }
}

/**
 * 在战斗场景中播放四圣兽 + 麒麟终极大招零遮挡底层法相演出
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

  // 底层投影深度默认 7（位于道路/地形之上、敌军 10~14 与武将 15~16 之下），彻底零遮挡！
  const spiritDepth = options.depth ?? 7
  const w = Math.round(scene.cameras?.main?.width || 1280)
  const h = Math.round(scene.cameras?.main?.height || 720)
  const rawX = Math.round(options.origin?.x ?? w / 2)
  const rawY = Math.round(options.origin?.y ?? h / 2)
  const cx = Math.round(Math.max(130, Math.min(w - 130, rawX)))
  const cy = Math.round(Math.max(105, Math.min(h - 135, rawY - 24)))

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

  // 1. 施法武将脚下泥金 + 本命矿物色双环气浪（depth = 7，严格锚定武将脚下，零缩放漂移、零遮挡）
  if (typeof scene.add.graphics === 'function') {
    const halo = scene.add.graphics()
    halo.setDepth(spiritDepth)
    halo.setPosition?.(rawX, rawY + 8)
    if (typeof halo.strokeEllipse === 'function') {
      halo.lineStyle(2.2, 0xc89b3c, 0.90)
      halo.strokeEllipse(0, 0, 56, 20)
      halo.lineStyle(1.6, meta.accentHex, 0.84)
      halo.strokeEllipse(0, 0, 76, 27)
      halo.lineStyle(1.0, 0xf7ecd2, 0.65)
      halo.strokeEllipse(0, 0, 38, 14)
    }
    cleanupTargets.push(halo)

    scene.tweens.add({
      targets: halo,
      alpha: 0,
      scaleX: 1.55,
      scaleY: 1.45,
      duration: 500,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (halo.scene) halo.destroy()
      }
    })
  }

  // 2. 真透明圣兽法相虚影（无任何黑底云团！depth = 7 处于武将与敌军身后，通透显形）
  if (scene.textures?.exists(meta.textureKey) && typeof scene.add.image === 'function') {
    const { key: renderKey, isAlphaCutout } = ensureAlphaBeastTexture(scene, meta.textureKey)

    let startOffX = 0
    let startOffY = 12
    if (meta.motion === 'swoop') { startOffX = -18; startOffY = 8 }
    else if (meta.motion === 'pounce') { startOffX = 18; startOffY = -8 }
    else if (meta.motion === 'rise') { startOffX = 0; startOffY = 18 }
    else if (meta.motion === 'stomp') { startOffX = 0; startOffY = -14 }

    const beastImg = scene.add.image(cx + startOffX, cy + startOffY, renderKey)
    beastImg.setDepth(spiritDepth)
    beastImg.setAlpha(0)
    if (typeof beastImg.setDisplaySize === 'function') {
      beastImg.setDisplaySize(224, 126)
    } else if (typeof beastImg.setScale === 'function') {
      beastImg.setScale(0.26)
    }
    if (!isAlphaCutout) {
      beastImg.setBlendMode(3)
    }
    cleanupTargets.push(beastImg)

    const targetScaleX = beastImg.scaleX || 0.26
    const targetScaleY = beastImg.scaleY || 0.26
    beastImg.setScale(targetScaleX * 0.84, targetScaleY * 0.84)

    scene.tweens.add({
      targets: beastImg,
      x: cx,
      y: cy,
      scaleX: targetScaleX,
      scaleY: targetScaleY,
      alpha: isAlphaCutout ? 0.70 : 0.55,
      duration: 170,
      ease: 'Back.easeOut',
      onComplete: () => {
        scene.cameras?.main?.shake?.(90, 0.0022)
        if (!beastImg.scene) {
          forceCleanup()
          return
        }
        scene.tweens.add({
          targets: beastImg,
          y: cy - 10,
          alpha: 0,
          scaleX: targetScaleX * 1.04,
          scaleY: targetScaleY * 1.04,
          delay: 260,
          duration: 280,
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

  // 3. 武将头顶精炼书法法相名号（13px 宣纸描边轻盈上浮，无遮屏横幅）
  if (typeof scene.add.text === 'function') {
    const caption = `${meta.sealLabel}法相 · ${options.heroName || meta.heroName}`
    const titleObj = scene.add.text(rawX, rawY - 38, caption, {
      fontFamily: '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif',
      fontSize: '13px',
      fontStyle: 'bold',
      color: meta.textColor,
      stroke: '#faf4e8',
      strokeThickness: 3
    })
    titleObj.setOrigin?.(0.5, 0.5)
    titleObj.setDepth?.(32)
    titleObj.setAlpha?.(0)
    cleanupTargets.push(titleObj as any)

    scene.tweens.add({
      targets: titleObj,
      alpha: 0.96,
      y: rawY - 46,
      duration: 160,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (!(titleObj as any).scene) return
        scene.tweens.add({
          targets: titleObj,
          alpha: 0,
          y: rawY - 58,
          delay: 220,
          duration: 240,
          ease: 'Quad.easeIn',
          onComplete: () => {
            if ((titleObj as any).scene) titleObj.destroy?.()
          }
        })
      }
    })
  }

  // 硬兜底定时器：无论倍速/切场/异常，900ms 后强制清理所有临时对象
  scene.time?.delayedCall?.(900, forceCleanup)
}
