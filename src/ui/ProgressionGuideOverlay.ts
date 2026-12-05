import Phaser from 'phaser'
import { SaveManager } from '@/core/save/SaveManager'
import { getProgressionGuide, ProgressionGuideConfig } from '@/data/guides'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  drawCornerBrackets,
  inkText,
  createInkButton
} from '@/ui/InkTheme'

export interface GuideOverlayOptions {
  onClose?: () => void
  onAction?: (targetScene?: string) => void
  forceShow?: boolean
}

/**
 * 首次新功能解锁水墨引导弹窗（严格遵守 AGENTS.md §6 高清晰度水墨排版铁律）
 * - 自动校验 SaveManager.hasSeenGuide(guideId)，确保每个功能首次解锁只弹出一次并立即持久化
 * - 支持队列式顺序展示（如首通同时解锁新武将 + 首次获得神兵主材）
 */
export function showProgressionGuideIfUnseen(
  scene: Phaser.Scene,
  guideId: string,
  options?: GuideOverlayOptions
): boolean {
  const guide = getProgressionGuide(guideId)
  if (!guide) {
    options?.onClose?.()
    return false
  }

  const saveMgr = SaveManager.getInstance()
  if (!options?.forceShow && saveMgr.hasSeenGuide(guideId)) {
    options?.onClose?.()
    return false
  }

  // 弹出前即刻标记已阅并落盘，避免中途切场景重复弹窗
  saveMgr.markGuideSeen(guideId)
  renderProgressionGuideModal(scene, guide, options)
  return true
}

/**
 * 按顺序依次弹出多个未阅览的首次解锁引导（队列收口后执行 onAllDone）
 */
export function showProgressionGuideQueue(
  scene: Phaser.Scene,
  guideIds: string[],
  onAllDone?: () => void
): boolean {
  const saveMgr = SaveManager.getInstance()
  const unseen = Array.from(new Set(guideIds)).filter(
    id => Boolean(getProgressionGuide(id)) && !saveMgr.hasSeenGuide(id)
  )

  if (unseen.length === 0) {
    onAllDone?.()
    return false
  }

  const runNext = (idx: number) => {
    if (idx >= unseen.length || !scene.sys?.isActive?.()) {
      onAllDone?.()
      return
    }
    const id = unseen[idx]
    showProgressionGuideIfUnseen(scene, id, {
      onClose: () => runNext(idx + 1)
    })
  }

  runNext(0)
  return true
}

function renderProgressionGuideModal(
  scene: Phaser.Scene,
  guide: ProgressionGuideConfig,
  options?: GuideOverlayOptions
): void {
  SoundFX.stamp(0.28)

  const camW = scene.cameras.main.width
  const camH = scene.cameras.main.height
  const modalW = 640
  const bulletCount = guide.bullets.length
  const modalH = 224 + bulletCount * 66
  const left = Math.round((camW - modalW) / 2)
  const top = Math.round((camH - modalH) / 2)

  const container = scene.add.container(0, 0)
  container.setDepth(9600)
  container.setScrollFactor(0)

  // 半透明墨幕遮罩（拦截底层穿透点击）
  const backdrop = scene.add
    .rectangle(Math.round(camW / 2), Math.round(camH / 2), camW, camH, 0x120f0b, 0.62)
    .setInteractive()
  container.add(backdrop)

  // 宣纸卷轴主体
  const bg = scene.add.graphics()
  bg.fillStyle(0x14100c, 0.28)
  bg.fillRoundedRect(left + 6, top + 8, modalW, modalH, 8)

  bg.fillStyle(0xfbf7ee, 0.99)
  bg.fillRoundedRect(left, top, modalW, modalH, 8)
  bg.lineStyle(2, guide.accentColor, 0.88)
  bg.strokeRoundedRect(left, top, modalW, modalH, 8)
  bg.lineStyle(1, InkColor.inkFaint, 0.45)
  bg.strokeRoundedRect(left + 6, top + 6, modalW - 12, modalH - 12, 5)

  // 顶部主题彩眉
  bg.fillStyle(guide.accentColor, 0.96)
  bg.fillRoundedRect(left, top, modalW, 6, { tl: 8, tr: 8, bl: 0, br: 0 })

  // 顶部标题带微暖纸底
  bg.fillStyle(0xf3ece0, 0.92)
  bg.fillRoundedRect(left + 12, top + 14, modalW - 24, 72, 5)

  // 左侧篆刻方印
  const sealX = left + 26
  const sealY = top + 28
  bg.fillStyle(guide.accentColor, 1)
  bg.fillRoundedRect(sealX, sealY, 44, 44, 4)
  bg.lineStyle(1.4, 0xf5dfa2, 0.92)
  bg.strokeRoundedRect(sealX + 3, sealY + 3, 38, 38, 2)

  container.add(bg)

  // 四角宋明书卷折角
  const corners = scene.add.graphics()
  drawCornerBrackets(corners, left + 10, top + 10, modalW - 20, modalH - 20, 12, guide.accentColor)
  container.add(corners)

  // 印章篆字
  container.add(
    inkText(scene, sealX + 22, sealY + 22, guide.sealChar, {
      size: 22,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
  )

  // 分类标签 + 主标题 + 副题
  container.add(
    inkText(scene, sealX + 58, top + 28, `◆ ${guide.categoryTag}`, {
      size: 12,
      color: guide.accentHex,
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  container.add(
    inkText(scene, sealX + 58, top + 49, guide.title, {
      size: 19,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
  )
  container.add(
    inkText(scene, sealX + 58, top + 72, guide.subtitle, {
      size: 12,
      color: '#3a352a',
      bold: true,
      wrapWidth: modalW - 110,
      originX: 0,
      originY: 0.5
    })
  )

  // 核心要点卡片
  let curY = top + 98
  const cardW = modalW - 36
  const cardX = left + 18
  for (const b of guide.bullets) {
    const cardH = 58
    const cG = scene.add.graphics()
    cG.fillStyle(0xf5efe2, 0.96)
    cG.fillRoundedRect(cardX, curY, cardW, cardH, 5)
    cG.lineStyle(1, guide.accentColor, 0.34)
    cG.strokeRoundedRect(cardX, curY, cardW, cardH, 5)
    cG.fillStyle(guide.accentColor, 0.92)
    cG.fillRoundedRect(cardX, curY, 4, cardH, { tl: 5, bl: 5, tr: 0, br: 0 })
    container.add(cG)

    container.add(
      inkText(scene, cardX + 14, curY + 15, b.label, {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    container.add(
      inkText(scene, cardX + 14, curY + 28, b.text, {
        size: 12,
        color: '#383228',
        bold: true,
        wrapWidth: cardW - 26,
        lineSpacing: 2,
        originX: 0,
        originY: 0
      })
    )
    curY += cardH + 8
  }

  // 底部策士建言条
  const tipH = 38
  const tipG = scene.add.graphics()
  tipG.fillStyle(0xefe6d4, 0.95)
  tipG.fillRoundedRect(cardX, curY + 2, cardW, tipH, 4)
  tipG.lineStyle(1, 0xa0782f, 0.45)
  tipG.strokeRoundedRect(cardX, curY + 2, cardW, tipH, 4)
  container.add(tipG)

  container.add(
    inkText(scene, cardX + 12, curY + 21, `锦囊提点：${guide.tip}`, {
      size: 12,
      color: '#484236',
      bold: true,
      wrapWidth: cardW - 24,
      originX: 0,
      originY: 0.5
    })
  )

  const escKey = scene.input?.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC)
  let closed = false
  const closeOverlay = (triggerCallback: boolean = true) => {
    if (closed) return
    closed = true
    if (escKey) {
      escKey.off('down', onEsc)
    }
    container.destroy(true)
    if (triggerCallback) {
      options?.onClose?.()
    }
  }
  const onEsc = () => {
    SoundFX.bowSnap(0.18)
    closeOverlay(true)
  }
  escKey?.on('down', onEsc)

  // 底部按钮区
  const btnY = top + modalH - 34
  const showQuickJump =
    Boolean(guide.actionLabel && guide.actionTargetScene) &&
    scene.scene.key !== guide.actionTargetScene

  if (showQuickJump && guide.actionLabel) {
    const confirmW = 196
    const actionW = 216
    const gap = 18
    const center = left + Math.round(modalW / 2)
    const confirmX = Math.round(center - gap / 2 - confirmW / 2)
    const actionX = Math.round(center + gap / 2 + actionW / 2)

    container.add(
      createInkButton(scene, confirmX, btnY, confirmW, 36, guide.confirmLabel, {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 13,
        stroke: InkColor.inkFaint,
        onClick: () => {
          SoundFX.bowSnap(0.22)
          closeOverlay(true)
        }
      })
    )

    container.add(
      createInkButton(scene, actionX, btnY, actionW, 36, guide.actionLabel, {
        fill: guide.accentColor,
        hoverFill: InkColor.cinnabar,
        textColor: '#fbf7ee',
        fontSize: 13,
        stroke: guide.accentColor,
        onClick: () => {
          SoundFX.stamp(0.32)
          closeOverlay(false)
          if (options?.onAction) {
            options.onAction(guide.actionTargetScene)
          } else if (guide.actionTargetScene) {
            scene.scene.start(guide.actionTargetScene)
          }
        }
      })
    )
  } else {
    container.add(
      createInkButton(scene, left + Math.round(modalW / 2), btnY, 224, 38, guide.confirmLabel, {
        fill: guide.accentColor,
        hoverFill: InkColor.cinnabar,
        textColor: '#fbf7ee',
        fontSize: 14,
        stroke: guide.accentColor,
        onClick: () => {
          SoundFX.stamp(0.28)
          closeOverlay(true)
        }
      })
    )
  }

  // 右上角极简关闭印钮
  const closeBtn = inkText(scene, left + modalW - 22, top + 24, '×', {
    size: 18,
    color: InkText.faint,
    bold: true,
    originX: 0.5,
    originY: 0.5
  })
    .setInteractive({ useHandCursor: true })
    .on('pointerdown', () => {
      SoundFX.bowSnap(0.18)
      closeOverlay(true)
    })
  container.add(closeBtn)

  // 柔和宣纸浮现动效
  container.setAlpha(0)
  scene.tweens?.add({
    targets: container,
    alpha: 1,
    duration: 180,
    ease: 'Cubic.easeOut'
  })
}
