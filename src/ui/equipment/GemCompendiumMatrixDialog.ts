import Phaser from 'phaser'
import {
  getGemName,
  GEM_STAT_LABELS,
  GEM_STAT_RANGES
} from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { GemStatType, WuXing, WuXingGenerate, WuXingGeneratedBy } from '@/types'
import { WUXING_PALETTE } from '@/data/mechanics'
import { GEM_RARITY_LABELS } from '@/rendering/GemIconRenderer'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  inkText,
  createInkButton,
  createInkDialog
} from '@/ui/InkTheme'
import {
  EquipmentWorkshopHost,
  getGemAveragePercentile,
  showGemSynthesisPanel
} from './EquipmentWorkshopDialogs'

// 按真正五行顺生闭环排布：金 → 水 → 木 → 火 → 土（每行生下一行）
const MATRIX_WUXINGS: readonly WuXing[] = ['metal', 'water', 'wood', 'fire', 'earth']
const MATRIX_STATS: readonly GemStatType[] = [
  'attack',
  'attackSpeed',
  'attackRange',
  'critRate',
  'critDamage'
]

const TIGER_ARTIFACT_IDS = new Set([
  'artifact_qinglong',
  'artifact_shemao',
  'artifact_longdan',
  'artifact_sherigong',
  'artifact_zhanjin'
])

/**
 * 提炼 2 枚带语义标签的关键数值芯片（杜绝裸数字）
 */
function extractMatrixEffectChips(raw: string): string[] {
  const clean = raw.replace(/\s+/g, '')
  const matches = clean.match(
    /(?:伤害(?:提升至)?|额外造成|暴击[率伤]?|暴伤|爆炸[伤半][害径]|半径|范围|攻速|冷却|定身|冰封|破甲|易伤|增伤|减速|流血|真伤|持续|每秒附加|最大生命|削减)[^，。；、!！（）()]{0,3}[+-]?\d+(?:\.\d+)?[%s秒层倍码]?|\d+(?:\.\d+)?%[\u4e00-\u9fa5]{2,5}/g
  )
  if (!matches) return []
  const uniq: string[] = []
  for (const m of matches) {
    const s = m.trim()
    if (s.length >= 3 && s.length <= 12 && /[\u4e00-\u9fa5]/.test(s) && !uniq.includes(s)) {
      uniq.push(s)
      if (uniq.length >= 2) break
    }
  }
  return uniq
}

/**
 * 【灵石鉴 · 5×5 顺生矩阵与鉴石台】（V3 结构与交互级重塑）
 * - 左屏：按「金 → 水 → 木 → 火 → 土」真五行顺生闭环排布 5×5 藏石矩阵，满 3 颗自动点亮「升」角标，行列头皆可交互快切，底部配顺生流转带
 * - 右屏：深宣鉴石展台（实景灵石大图标 + 库藏最高品相）+ 五大基础词条相对满阶可视化刻度尺（标出库藏最佳值点位）+ 原位切换「2★同源 | 4★相生」神兵适配卡 + 一键直达三才升阶/灵石库
 */
export function showGemCompendiumMatrixDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  initialWuXing: WuXing = 'wood',
  initialLevel: 1 | 2 | 3 | 4 | 5 = 5
): void {
  const dialogW = 940
  const dialogH = 578
  const { overlay, panel } = createInkDialog(scene, dialogW, dialogH, {
    stroke: InkColor.ink,
    strokeWidth: 2
  })

  const closeAll = () => {
    overlay.destroy()
    panel.destroy()
  }

  let selectedWx: WuXing = initialWuXing
  let selectedLv: 1 | 2 | 3 | 4 | 5 = initialLevel
  let adaptTab: 'same' | 'gen' = 'same'

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const findTigerArtifactByWuXing = (wx: WuXing) =>
    artifacts.find(
      (a) => TIGER_ARTIFACT_IDS.has(a.id) && a.gemSocket?.requiredWuXing === wx
    )

  const renderMatrix = () => {
    dynamicGroup.removeAll(true)

    let collectedCells = 0
    let readySynthGroups = 0
    for (const wx of MATRIX_WUXINGS) {
      for (let lv = 1; lv <= 5; lv++) {
        const cnt = host.equipmentManager.getGemCountByWuXingAndLevel(wx, lv)
        if (cnt > 0) collectedCells++
        if (cnt >= 3 && lv < 5) readySynthGroups++
      }
    }

    // ===== 1. 顶部宋明方印卷首 =====
    const headY = 26
    const hG = scene.add.graphics()
    hG.fillStyle(InkColor.cinnabar, 0.96)
    hG.fillRoundedRect(22, headY - 13, 26, 26, 4)
    hG.lineStyle(0.9, 0xf8f3e6, 0.65)
    hG.strokeRoundedRect(24.5, headY - 10.5, 21, 21, 2.5)
    hG.lineStyle(1, InkColor.inkFaint, 0.25)
    hG.lineBetween(22, 46, dialogW - 22, 46)
    dynamicGroup.add(hG)

    dynamicGroup.add(
      inkText(scene, 35, headY, '鉴', {
        size: 14,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      inkText(scene, 56, headY, '灵石鉴 · 五行顺生藏石矩阵', {
        size: 18,
        variant: 'calligraphy',
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // 右侧状态胶囊 + ✕
    const headerPills = [
      ...(readySynthGroups > 0
        ? [
            {
              text: `可升阶 ${readySynthGroups} 组`,
              fill: 0xeaf0e3,
              border: 0x3b6b38,
              hex: '#2c5929'
            }
          ]
        : []),
      {
        text: `已收录 ${collectedCells} / 25 阶`,
        fill: 0xf4ecd8,
        border: 0xa0782f,
        hex: '#78520e'
      }
    ]
    let pillR = dialogW - 56
    for (let i = headerPills.length - 1; i >= 0; i--) {
      const p = headerPills[i]
      const pg = scene.add.graphics()
      const pt = inkText(scene, 0, headY, p.text, {
        size: 12,
        color: p.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const pw = Math.round(pt.width + 16)
      pt.setX(Math.round(pillR - pw / 2))
      pg.fillStyle(p.fill, 0.96)
      pg.fillRoundedRect(pillR - pw, headY - 11, pw, 22, 4)
      pg.lineStyle(1, p.border, 0.55)
      pg.strokeRoundedRect(pillR - pw, headY - 11, pw, 22, 4)
      dynamicGroup.add([pg, pt])
      pillR -= pw + 8
    }

    dynamicGroup.add(
      createInkButton(scene, dialogW - 34, headY, 26, 24, '✕', {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 13,
        stroke: InkColor.inkFaint,
        onClick: closeAll
      })
    )

    // ===== 2. 左屏：5×5 五行顺生藏石矩阵（x = 22..556, y = 56..528） =====
    const leftX = 22
    const leftW = 534
    const gridStartX = 82
    const gridStartY = 82
    const colW = 88
    const colGap = 6
    const rowH = 74
    const rowGap = 7

    const matrixBg = scene.add.graphics()
    matrixBg.fillStyle(0xf8f4ea, 0.96)
    matrixBg.fillRoundedRect(leftX, 54, leftW, 476, 6)
    matrixBg.lineStyle(1.1, InkColor.inkFaint, 0.42)
    matrixBg.strokeRoundedRect(leftX, 54, leftW, 476, 6)
    dynamicGroup.add(matrixBg)

    // 左上角顺生标识
    dynamicGroup.add(
      inkText(scene, 53, 68, '顺生↓', {
        size: 12,
        color: '#78520e',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    // 列头：Lv.1 ~ Lv.5（点击整列切阶）
    for (let lv = 1; lv <= 5; lv++) {
      const cx = gridStartX + (lv - 1) * (colW + colGap) + Math.round(colW / 2)
      const isLvActive = lv === selectedLv
      const shortRarity = ['凡', '良', '精', '珍', '神'][lv - 1]
      const lg = scene.add.graphics()
      lg.fillStyle(isLvActive ? InkColor.cinnabar : 0xf1ece0, 0.96)
      lg.fillRoundedRect(cx - 42, 58, 84, 20, 4)
      lg.lineStyle(0.9, isLvActive ? InkColor.cinnabar : InkColor.inkFaint, isLvActive ? 0.95 : 0.4)
      lg.strokeRoundedRect(cx - 42, 58, 84, 20, 4)
      dynamicGroup.add(lg)

      dynamicGroup.add(
        inkText(scene, cx, 68, `Lv.${lv}·${shortRarity}`, {
          size: 12,
          color: isLvActive ? '#fbf7ee' : '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      const hit = scene.add.zone(cx, 68, 84, 22).setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        selectedLv = lv as 1 | 2 | 3 | 4 | 5
        renderMatrix()
      })
      dynamicGroup.add(hit)
    }

    MATRIX_WUXINGS.forEach((wx, rIdx) => {
      const ry = gridStartY + rIdx * (rowH + rowGap)
      const pal = WUXING_PALETTE[wx]
      const isRowActive = wx === selectedWx

      // 行标（点击整行切五行）
      const rhG = scene.add.graphics()
      rhG.fillStyle(isRowActive ? pal.color : 0xfcf9f2, 0.98)
      rhG.fillRoundedRect(30, ry, 46, rowH, 5)
      rhG.lineStyle(1.2, pal.border, isRowActive ? 0.98 : 0.58)
      rhG.strokeRoundedRect(30, ry, 46, rowH, 5)
      if (!isRowActive) {
        rhG.fillStyle(pal.color, 0.92)
        rhG.fillRoundedRect(30, ry, 3.5, rowH, { tl: 5, bl: 5, tr: 0, br: 0 })
      }
      dynamicGroup.add(rhG)

      dynamicGroup.add(
        inkText(scene, 53, ry + Math.round(rowH / 2), pal.char, {
          size: 16,
          variant: 'calligraphy',
          color: isRowActive ? '#fbf7ee' : pal.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      const rHit = scene.add
        .zone(53, ry + Math.round(rowH / 2), 46, rowH)
        .setInteractive({ useHandCursor: true })
      rHit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        selectedWx = wx
        renderMatrix()
      })
      dynamicGroup.add(rHit)

      for (let lv = 1; lv <= 5; lv++) {
        const cx = gridStartX + (lv - 1) * (colW + colGap)
        const isSelected = wx === selectedWx && lv === selectedLv
        const ownedCount = host.equipmentManager.getGemCountByWuXingAndLevel(wx, lv)
        const owned = ownedCount > 0
        const canSynthCell = ownedCount >= 3 && lv < 5
        const gemName = getGemName({ id: '', wuXing: wx, level: lv })

        const cellG = scene.add.graphics()
        if (isSelected) {
          cellG.fillStyle(0xc9a342, 0.24)
          cellG.fillRoundedRect(cx - 2, ry - 2, colW + 4, rowH + 4, 7)
        }
        cellG.fillStyle(
          isSelected ? 0xfffdf8 : owned ? 0xfcf9f2 : 0xf2ede2,
          owned || isSelected ? 0.99 : 0.82
        )
        cellG.fillRoundedRect(cx, ry, colW, rowH, 5)
        cellG.lineStyle(
          isSelected ? 1.8 : 1,
          isSelected ? InkColor.cinnabar : owned ? pal.border : InkColor.inkFaint,
          isSelected ? 0.98 : owned ? 0.65 : 0.34
        )
        cellG.strokeRoundedRect(cx, ry, colW, rowH, 5)
        if (owned || isSelected) {
          cellG.fillStyle(isSelected ? InkColor.cinnabar : pal.color, 0.94)
          cellG.fillRoundedRect(cx, ry, colW, 3, { tl: 5, tr: 5, bl: 0, br: 0 })
        }
        dynamicGroup.add(cellG)

        const iconKey = `gem_icon_${wx}_${lv}`
        if (scene.textures.exists(iconKey)) {
          dynamicGroup.add(
            scene.add
              .image(cx + Math.round(colW / 2), ry + 27, iconKey)
              .setScale(0.6)
              .setAlpha(owned || isSelected ? 1 : 0.45)
          )
        }

        // 左上角拥有数 / 右上角「升」字角标
        if (owned) {
          dynamicGroup.add(
            inkText(scene, cx + 6, ry + 13, `×${ownedCount}`, {
              size: 12,
              color: pal.hex,
              bold: true,
              originX: 0,
              originY: 0.5
            })
          )
        }
        if (canSynthCell) {
          const upG = scene.add.graphics()
          upG.fillStyle(InkColor.cinnabar, 0.96)
          upG.fillRoundedRect(cx + colW - 22, ry + 5, 18, 16, 3)
          dynamicGroup.add(upG)
          dynamicGroup.add(
            inkText(scene, cx + colW - 13, ry + 13, '升', {
              size: 12,
              color: '#fbf7ee',
              bold: true,
              originX: 0.5,
              originY: 0.5
            })
          )
        }

        dynamicGroup.add(
          inkText(scene, cx + Math.round(colW / 2), ry + 58, gemName, {
            size: 12,
            color: isSelected ? InkText.cinnabar : owned ? '#1f1b16' : '#5e5546',
            bold: isSelected || owned,
            originX: 0.5,
            originY: 0.5
          })
        )

        const hit = scene.add
          .zone(cx + Math.round(colW / 2), ry + Math.round(rowH / 2), colW, rowH)
          .setInteractive({ useHandCursor: true })
        hit.on('pointerdown', () => {
          SoundFX.bowSnap(0.18)
          selectedWx = wx
          selectedLv = lv as 1 | 2 | 3 | 4 | 5
          renderMatrix()
        })
        dynamicGroup.add(hit)
      }
    })

    // 左侧底部：五行顺生流转带
    const cycY = 486
    const cycG = scene.add.graphics()
    cycG.fillStyle(0xfcf9f2, 0.98)
    cycG.fillRoundedRect(30, cycY, leftW - 16, 36, 5)
    cycG.lineStyle(1, InkColor.inkFaint, 0.35)
    cycG.strokeRoundedRect(30, cycY, leftW - 16, 36, 5)
    dynamicGroup.add(cycG)

    const genByWx = WuXingGeneratedBy[selectedWx]
    const genToWx = WuXingGenerate[selectedWx]
    dynamicGroup.add(
      inkText(scene, 42, cycY + 18, '顺生闭环', {
        size: 12,
        color: '#484236',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const nodeStartX = 114
    const nodeStep = 82
    MATRIX_WUXINGS.forEach((wx, idx) => {
      const nx = nodeStartX + idx * nodeStep
      const p = WUXING_PALETTE[wx]
      const isSel = wx === selectedWx
      const isRel = wx === genByWx || wx === genToWx
      const ng = scene.add.graphics()
      ng.fillStyle(isSel ? p.color : isRel ? p.fill : 0xf2ede2, 0.98)
      ng.fillRoundedRect(nx, cycY + 7, 56, 22, 4)
      ng.lineStyle(isSel || isRel ? 1.2 : 0.8, p.border, isSel || isRel ? 0.92 : 0.42)
      ng.strokeRoundedRect(nx, cycY + 7, 56, 22, 4)
      dynamicGroup.add(ng)

      const tag = isSel ? `${p.char}·选` : wx === genByWx ? `${p.char}生我` : wx === genToWx ? `我生${p.char}` : `${p.char}系`
      dynamicGroup.add(
        inkText(scene, nx + 28, cycY + 18, tag, {
          size: 12,
          color: isSel ? '#fbf7ee' : p.hex,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
      if (idx < 4) {
        dynamicGroup.add(
          inkText(scene, nx + 69, cycY + 18, '→', {
            size: 12,
            color: '#78520e',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
        )
      }
      const nHit = scene.add.zone(nx + 28, cycY + 18, 56, 24).setInteractive({ useHandCursor: true })
      nHit.on('pointerdown', () => {
        SoundFX.bowSnap(0.18)
        selectedWx = wx
        renderMatrix()
      })
      dynamicGroup.add(nHit)
    })

    // ===== 3. 右屏：深宣鉴石台与神兵适配（x = 568, w = 350, y = 54..530） =====
    const rx = 568
    const rw = 350
    const selPal = WUXING_PALETTE[selectedWx]
    const selGemName = getGemName({ id: '', wuXing: selectedWx, level: selectedLv })
    const ownedGemsInCell = host.equipmentManager.getGemsByWuXingAndLevel(selectedWx, selectedLv)
    const selOwnedCount = ownedGemsInCell.length
    const bestOwnedGem =
      selOwnedCount > 0
        ? [...ownedGemsInCell].sort(
            (a, b) => getGemAveragePercentile(b) - getGemAveragePercentile(a)
          )[0]
        : null
    const bestPct = bestOwnedGem ? Math.round(getGemAveragePercentile(bestOwnedGem) * 100) : 0
    const rarityFull = GEM_RARITY_LABELS[selectedLv] || `Lv.${selectedLv}`

    // --- 卡片 1：深宣实景灵石标本台（h = 84） ---
    const specY = 54
    const specH = 84
    const specG = scene.add.graphics()
    specG.fillStyle(0x181410, 0.98)
    specG.fillRoundedRect(rx, specY, rw, specH, 6)
    specG.lineStyle(1.4, selectedLv === 5 ? 0xd4af37 : selPal.border, 0.85)
    specG.strokeRoundedRect(rx, specY, rw, specH, 6)
    specG.fillStyle(selPal.color, 0.24)
    specG.fillCircle(rx + 46, specY + 42, 31)
    specG.lineStyle(1.2, selPal.glow, 0.85)
    specG.strokeCircle(rx + 46, specY + 42, 27)
    dynamicGroup.add(specG)

    const bigIconKey = `gem_icon_${selectedWx}_${selectedLv}`
    if (scene.textures.exists(bigIconKey)) {
      dynamicGroup.add(scene.add.image(rx + 46, specY + 42, bigIconKey).setScale(0.88))
    }

    dynamicGroup.add(
      inkText(scene, rx + 88, specY + 22, `Lv.${selectedLv} ${selGemName}`, {
        size: 17,
        variant: 'calligraphy',
        color: selectedLv === 5 ? '#f5dfa2' : '#fbf7ee',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    dynamicGroup.add(
      inkText(scene, rx + 88, specY + 44, `${selPal.char}系灵石 · ${rarityFull}`, {
        size: 12,
        color: '#d6cab4',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const statusStr =
      selOwnedCount > 0 ? `库藏 ×${selOwnedCount}  ｜  最高品相 ${bestPct}%` : '暂未收录此阶灵石'
    dynamicGroup.add(
      inkText(scene, rx + 88, specY + 65, statusStr, {
        size: 12,
        color: selOwnedCount > 0 ? '#a8e6a3' : '#b8ad98',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    // --- 卡片 2：五大词条 [Min ~ Max] 相对满阶刻度尺（h = 152） ---
    const rngY = specY + specH + 8
    const rngH = 152
    const rngG = scene.add.graphics()
    rngG.fillStyle(0xfcf9f2, 0.98)
    rngG.fillRoundedRect(rx, rngY, rw, rngH, 6)
    rngG.lineStyle(1.1, selPal.border, 0.58)
    rngG.strokeRoundedRect(rx, rngY, rw, rngH, 6)
    rngG.fillStyle(selPal.color, 0.94)
    rngG.fillRoundedRect(rx, rngY, 4, rngH, { tl: 6, bl: 6, tr: 0, br: 0 })
    dynamicGroup.add(rngG)

    dynamicGroup.add(
      inkText(scene, rx + 14, rngY + 17, '◆ 词条随机区间（相对 Lv.5 满阶刻度）', {
        size: 12,
        color: selPal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    if (selOwnedCount > 0) {
      dynamicGroup.add(
        inkText(scene, rx + rw - 12, rngY + 17, '◆ 标点=库藏最佳', {
          size: 12,
          color: InkText.cinnabar,
          bold: true,
          originX: 1,
          originY: 0.5
        })
      )
    }

    // 计算当前格库藏各属性最高值（若有）
    const bestStatInCell: Partial<Record<GemStatType, number>> = {}
    ownedGemsInCell.forEach((g) => {
      ;(g.affixes || []).forEach((af) => {
        const prev = bestStatInCell[af.stat] ?? -1
        if (af.value > prev) bestStatInCell[af.stat] = af.value
      })
    })

    MATRIX_STATS.forEach((stat, idx) => {
      const sy = rngY + 38 + idx * 23
      const rCur = GEM_STAT_RANGES[stat][selectedLv]
      const rMax5 = GEM_STAT_RANGES[stat][5].max

      dynamicGroup.add(
        inkText(scene, rx + 14, sy, GEM_STAT_LABELS[stat], {
          size: 12,
          color: '#1f1b16',
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      const trackX = rx + 76
      const trackW = 148
      const barG = scene.add.graphics()
      barG.fillStyle(0xe8e1d2, 0.96)
      barG.fillRoundedRect(trackX, sy - 4, trackW, 8, 4)

      const startFrac = Math.min(1, rCur.min / rMax5)
      const endFrac = Math.min(1, rCur.max / rMax5)
      const segX = trackX + Math.round(trackW * startFrac)
      const segW = Math.max(8, Math.round(trackW * (endFrac - startFrac)))
      barG.fillStyle(selectedLv === 5 ? InkColor.cinnabar : selPal.color, 0.88)
      barG.fillRoundedRect(segX, sy - 4, segW, 8, 4)

      const ownedBest = bestStatInCell[stat]
      if (ownedBest !== undefined) {
        const dotX = trackX + Math.round(trackW * Math.min(1, ownedBest / rMax5))
        barG.fillStyle(InkColor.cinnabar, 1)
        barG.fillCircle(dotX, sy, 4.5)
        barG.lineStyle(1.2, 0xfff8e1, 0.95)
        barG.strokeCircle(dotX, sy, 4.5)
      }
      dynamicGroup.add(barG)

      dynamicGroup.add(
        inkText(
          scene,
          rx + rw - 12,
          sy,
          `${(rCur.min * 100).toFixed(1)}%~${(rCur.max * 100).toFixed(1)}%`,
          {
            size: 12,
            color: selectedLv === 5 ? InkText.cinnabar : '#383228',
            bold: true,
            originX: 1,
            originY: 0.5
          }
        )
      )
    })

    // --- 卡片 3：双槽适配神兵共鸣卡（支持原位切换 2★同源 | 4★相生，加高防 3 行溢出） ---
    const adY = rngY + rngH + 8
    const adH = 182
    const sameArt = findTigerArtifactByWuXing(selectedWx)
    const genArt = findTigerArtifactByWuXing(genToWx)
    const genPal = WUXING_PALETTE[genToWx]

    const adG = scene.add.graphics()
    adG.fillStyle(0xfcf9f2, 0.98)
    adG.fillRoundedRect(rx, adY, rw, adH, 6)
    adG.lineStyle(1.1, adaptTab === 'same' ? selPal.border : genPal.border, 0.62)
    adG.strokeRoundedRect(rx, adY, rw, adH, 6)
    dynamicGroup.add(adG)

    const tabBtnW = 160
    const adTabs: Array<{ key: 'same' | 'gen'; label: string; col: number }> = [
      { key: 'same', label: `2★ 同源 · ${(sameArt?.name || '本命').slice(0, 4)}`, col: selPal.color },
      { key: 'gen', label: `4★ ${selPal.char}生${genPal.char} · ${(genArt?.name || '相生').slice(0, 4)}`, col: genPal.color }
    ]
    adTabs.forEach((t, idx) => {
      const act = adaptTab === t.key
      const bx = rx + 12 + idx * (tabBtnW + 6) + Math.round(tabBtnW / 2)
      dynamicGroup.add(
        createInkButton(scene, bx, adY + 20, tabBtnW, 24, t.label, {
          fill: act ? t.col : 0xf1ece0,
          hoverFill: act ? t.col : 0xfcf9f2,
          textColor: act ? '#fbf7ee' : '#383228',
          fontSize: 12,
          stroke: act ? t.col : InkColor.inkFaint,
          onClick: () => {
            SoundFX.bowSnap(0.18)
            adaptTab = t.key
            renderMatrix()
          }
        })
      )
    })

    const activeArt = adaptTab === 'same' ? sameArt : genArt
    const activePal = adaptTab === 'same' ? selPal : genPal
    const rawEff =
      adaptTab === 'same'
        ? sameArt?.exclusiveResonance?.sameLevelDescs?.[selectedLv] ||
          sameArt?.exclusiveResonance?.sameEffectDesc ||
          ''
        : genArt?.exclusiveResonance?.generatingLevelDescs?.[selectedLv] ||
          genArt?.exclusiveResonance?.generatingEffectDesc ||
          ''
    const cleanEff = rawEff
      .replace(/^Lv\.\d+\s*[^:：]+[:：]\s*/, '')
      .replace(/\n/g, ' ')
      .trim()

    // 神兵缩略图 + 名称 + 芯片
    const iconBoxG = scene.add.graphics()
    iconBoxG.fillStyle(0x26211b, 0.92)
    iconBoxG.fillRoundedRect(rx + 12, adY + 40, 40, 40, 5)
    iconBoxG.lineStyle(1, activePal.border, 0.78)
    iconBoxG.strokeRoundedRect(rx + 12, adY + 40, 40, 40, 5)
    dynamicGroup.add(iconBoxG)

    if (activeArt?.image && scene.textures.exists(activeArt.image)) {
      dynamicGroup.add(scene.add.image(rx + 32, adY + 60, activeArt.image).setDisplaySize(36, 36))
    }

    const heroName = activeArt?.exclusiveResonance?.heroName || '五虎上将'
    const heroId = activeArt?.exclusiveResonance?.heroId || ''
    dynamicGroup.add(
      inkText(scene, rx + 60, adY + 49, `《${activeArt?.name || '本命神兵'}》 · ${heroName}`, {
        size: 13,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const chips = extractMatrixEffectChips(cleanEff)
    let cxChip = rx + 60
    chips.forEach((lbl) => {
      const cg = scene.add.graphics()
      const ct = inkText(scene, 0, adY + 71, lbl, {
        size: 12,
        color: activePal.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const cw = Math.round(ct.width + 12)
      if (cxChip + cw > rx + rw - 12) {
        ct.destroy()
        cg.destroy()
        return
      }
      ct.setX(Math.round(cxChip + cw / 2))
      cg.fillStyle(activePal.fill, 0.95)
      cg.fillRoundedRect(cxChip, adY + 62, cw, 18, 3)
      dynamicGroup.add([cg, ct])
      cxChip += cw + 5
    })

    dynamicGroup.add(
      inkText(scene, rx + 12, adY + 86, cleanEff, {
        size: 12,
        color: '#26211b',
        wrapWidth: rw - 24,
        lineSpacing: 3,
        originX: 0,
        originY: 0
      })
    )

    if (activeArt) {
      dynamicGroup.add(
        createInkButton(scene, rx + 96, adY + adH - 18, 152, 24, '查看此神兵 ▸', {
          fill: 0xf6ece8,
          hoverFill: 0xfcf9f2,
          textColor: InkText.cinnabar,
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            const inst = host.equipmentManager
              .getOwnedEquipment()
              .find((e) => e.equipmentId === activeArt.id)
            if (inst) {
              SoundFX.bowSnap(0.22)
              closeAll()
              host.setCurrentTab('artifact')
              host.selectEquipment(inst)
            } else {
              host.showMessage(`尚未铸成《${activeArt.name}》，可前往【蒲元熔炉】查看`)
            }
          }
        })
      )
      dynamicGroup.add(
        createInkButton(scene, rx + rw - 96, adY + adH - 18, 152, 24, `前往${heroName} ▸`, {
          fill: 0xf1ece0,
          hoverFill: 0xfcf9f2,
          textColor: '#1f1b16',
          fontSize: 12,
          stroke: InkColor.inkFaint,
          onClick: () => {
            if (heroId) {
              SoundFX.bowSnap(0.22)
              closeAll()
              host.navigateToHero(heroId)
            }
          }
        })
      )
    }

    // --- 底部工坊直达行动按钮（联动真实库存） ---
    const ctaY = adY + adH + 24
    if (selOwnedCount >= 3 && selectedLv < 5) {
      dynamicGroup.add(
        createInkButton(
          scene,
          Math.round(rx + rw / 2),
          ctaY,
          rw,
          36,
          `◆ 库藏 ${selOwnedCount} 颗 · 直达三才升阶至 Lv.${selectedLv + 1} ▸`,
          {
            fill: InkColor.cinnabar,
            hoverFill: 0xb2362e,
            textColor: '#fbf7ee',
            fontSize: 13,
            stroke: InkColor.cinnabar,
            onClick: () => {
              SoundFX.stamp(0.28)
              closeAll()
              showGemSynthesisPanel(scene, host, selectedWx)
            }
          }
        )
      )
    } else if (bestOwnedGem) {
      dynamicGroup.add(
        createInkButton(
          scene,
          Math.round(rx + rw / 2),
          ctaY,
          rw,
          36,
          `前往灵石库检视此阶最佳灵石（品相 ${bestPct}%）▸`,
          {
            fill: InkColor.inkStrong,
            hoverFill: InkColor.ink,
            textColor: '#fbf7ee',
            fontSize: 12,
            stroke: InkColor.inkStrong,
            onClick: () => {
              SoundFX.bowSnap(0.22)
              closeAll()
              host.setCurrentTab('gem')
              host.selectGem(bestOwnedGem)
            }
          }
        )
      )
    } else {
      const tipG = scene.add.graphics()
      tipG.fillStyle(0xf4efe4, 0.96)
      tipG.fillRoundedRect(rx, ctaY - 18, rw, 36, 5)
      tipG.lineStyle(1, InkColor.inkFaint, 0.4)
      tipG.strokeRoundedRect(rx, ctaY - 18, rw, 36, 5)
      dynamicGroup.add(tipG)
      dynamicGroup.add(
        inkText(
          scene,
          Math.round(rx + rw / 2),
          ctaY,
          selectedLv > 1
            ? `来源：战役 / 无尽掉落，或由 3 颗 Lv.${selectedLv - 1} 三才升阶`
            : '来源：通关 15 波战役或无尽北伐掉落',
          { size: 12, color: '#484236', bold: true, originX: 0.5, originY: 0.5 }
        )
      )
    }

    // 底部关闭按钮
    dynamicGroup.add(
      createInkButton(scene, Math.round(dialogW / 2), dialogH - 22, 118, 28, '关闭灵石鉴', {
        fill: 0xf1ece0,
        hoverFill: 0xfcf9f2,
        textColor: '#1f1b16',
        fontSize: 13,
        stroke: InkColor.inkFaint,
        onClick: closeAll
      })
    )
  }

  renderMatrix()
}
