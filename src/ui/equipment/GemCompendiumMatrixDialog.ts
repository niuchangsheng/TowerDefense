import Phaser from 'phaser'
import {
  getGemName,
  GEM_STAT_LABELS,
  GEM_STAT_RANGES
} from '@/data/equipment/gems'
import { artifacts } from '@/data/equipment'
import { GemStatType, WuXing, WuXingGenerate } from '@/types'
import { GEM_RARITY_LABELS } from '@/rendering/GemIconRenderer'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  INK_WUXING,
  inkText,
  createInkButton,
  createInkDialog
} from '@/ui/InkTheme'
import { EquipmentWorkshopHost } from './EquipmentWorkshopDialogs'

const MATRIX_WUXINGS: readonly WuXing[] = ['metal', 'wood', 'water', 'fire', 'earth']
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
 * 【灵石鉴 · 5×5 五行品阶矩阵与神兵适配总览】弹窗
 */
export function showGemCompendiumMatrixDialog(
  scene: Phaser.Scene,
  host: EquipmentWorkshopHost,
  initialWuXing: WuXing = 'wood',
  initialLevel: 1 | 2 | 3 | 4 | 5 = 5
): void {
  const dialogW = 860
  const dialogH = 590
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

  const dynamicGroup = scene.add.container(0, 0)
  panel.add(dynamicGroup)

  const findTigerArtifactByWuXing = (wx: WuXing) =>
    artifacts.find(
      a => TIGER_ARTIFACT_IDS.has(a.id) && a.gemSocket?.requiredWuXing === wx
    )

  const renderMatrix = () => {
    dynamicGroup.removeAll(true)

    // 1. 顶部标题与副标题
    dynamicGroup.add(
      inkText(scene, dialogW / 2, 22, '灵石鉴 · 5×5 五行灵石矩阵与神兵适配总览', {
        size: 18,
        color: InkText.cinnabar,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )

    dynamicGroup.add(
      inkText(
        scene,
        dialogW / 2,
        44,
        '点击任意灵石格透视该品阶 2 条随机基础属性 [Min ~ Max] 区间，并查看该属性灵石的【2★同源 / 4★相生】适配本命神兵',
        {
          size: 12,
          color: InkText.wash,
          originX: 0.5,
          originY: 0.5
        }
      )
    )

    // 2. 5×5 五行品阶矩阵（左起：五行行标 56px + 5列×146px）
    const gridStartX = 88
    const gridStartY = 82
    const colW = 144
    const colGap = 6
    const rowH = 48
    const rowGap = 5

    // 列头：Lv.1 碎晶 ~ Lv.5 仙玉
    for (let lv = 1; lv <= 5; lv++) {
      const cx = gridStartX + (lv - 1) * (colW + colGap) + Math.round(colW / 2)
      const isLvActive = lv === selectedLv
      const rarityName = GEM_RARITY_LABELS[lv] || `Lv.${lv}`
      dynamicGroup.add(
        inkText(scene, cx, 66, `Lv.${lv} · ${rarityName}`, {
          size: 12,
          color: isLvActive ? InkText.cinnabar : InkText.strong,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    }

    MATRIX_WUXINGS.forEach((wx, rIdx) => {
      const ry = gridStartY + rIdx * (rowH + rowGap)
      const wxStyle = INK_WUXING[wx]
      const isRowActive = wx === selectedWx

      // 左侧五行印章行头
      const rowHeaderBg = scene.add.rectangle(
        52,
        ry + Math.round(rowH / 2),
        52,
        rowH,
        isRowActive ? wxStyle.border : wxStyle.fill,
        0.95
      )
      rowHeaderBg.setStrokeStyle(1.5, isRowActive ? InkColor.cinnabar : wxStyle.border)
      dynamicGroup.add(rowHeaderBg)

      dynamicGroup.add(
        inkText(scene, 52, ry + Math.round(rowH / 2), `${wxStyle.label}系`, {
          size: 13,
          color: isRowActive ? '#f4efe6' : wxStyle.text,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )

      for (let lv = 1; lv <= 5; lv++) {
        const cx = gridStartX + (lv - 1) * (colW + colGap)
        const isSelected = wx === selectedWx && lv === selectedLv
        const ownedCount = host.equipmentManager.getGemCountByWuXingAndLevel(wx, lv)
        const gemName = getGemName({ id: '', wuXing: wx, level: lv })

        const cellBg = scene.add.rectangle(
          cx + Math.round(colW / 2),
          ry + Math.round(rowH / 2),
          colW,
          rowH,
          isSelected ? InkColor.paperDeep : wxStyle.fill,
          ownedCount > 0 || isSelected ? 0.96 : 0.68
        )
        cellBg.setStrokeStyle(
          isSelected ? 2 : 1,
          isSelected ? InkColor.cinnabar : ownedCount > 0 ? wxStyle.border : InkColor.inkFaint
        )
        cellBg.setInteractive({ useHandCursor: true })
        cellBg.on('pointerdown', () => {
          SoundFX.bowSnap(0.2)
          selectedWx = wx
          selectedLv = lv as 1 | 2 | 3 | 4 | 5
          renderMatrix()
        })
        dynamicGroup.add(cellBg)

        const iconKey = `gem_icon_${wx}_${lv}`
        if (scene.textures.exists(iconKey)) {
          dynamicGroup.add(
            scene.add
              .image(cx + 20, ry + Math.round(rowH / 2), iconKey)
              .setScale(0.55)
          )
        }

        dynamicGroup.add(
          inkText(scene, cx + 38, ry + 16, gemName, {
            size: 12,
            color: isSelected || lv === 5 ? InkText.cinnabar : InkText.strong,
            bold: true,
            originX: 0,
            originY: 0.5
          })
        )

        const countText = ownedCount > 0 ? `库藏 ×${ownedCount}` : '未获取'
        dynamicGroup.add(
          inkText(scene, cx + 38, ry + 34, countText, {
            size: 12,
            color: ownedCount > 0 ? wxStyle.text : InkText.faint,
            bold: ownedCount > 0,
            originX: 0,
            originY: 0.5
          })
        )
      }
    })

    // 3. 中部：当前选中品阶 [Min ~ Max] 2词条属性区间透视条
    const selWxStyle = INK_WUXING[selectedWx]
    const selGemName = getGemName({ id: '', wuXing: selectedWx, level: selectedLv })
    const rangeBoxY = 352
    const rangeBoxH = 74

    const rangeBg = scene.add.rectangle(
      dialogW / 2,
      rangeBoxY + Math.round(rangeBoxH / 2),
      dialogW - 48,
      rangeBoxH,
      InkColor.paperDeep,
      0.92
    )
    rangeBg.setStrokeStyle(1.5, selWxStyle.border)
    dynamicGroup.add(rangeBg)

    dynamicGroup.add(
      inkText(
        scene,
        38,
        rangeBoxY + 18,
        `◆ 【${selWxStyle.label}系 · ${selGemName} (Lv.${selectedLv})】随机双词条 [Min ~ Max] 上下限区间`,
        {
          size: 13,
          color: InkText.cinnabar,
          bold: true,
          originX: 0,
          originY: 0.5
        }
      )
    )

    dynamicGroup.add(
      inkText(
        scene,
        dialogW - 38,
        rangeBoxY + 18,
        '固定 2 条随机属性 · 三合一主石 100% 继承词条类型',
        {
          size: 12,
          color: InkText.wash,
          originX: 1,
          originY: 0.5
        }
      )
    )

    const statSlotW = 156
    const statStartX = 38
    MATRIX_STATS.forEach((stat, sIdx) => {
      const sx = statStartX + sIdx * (statSlotW + 4)
      const rangeCfg = GEM_STAT_RANGES[stat][selectedLv]
      const chipBg = scene.add.rectangle(
        sx + Math.round(statSlotW / 2),
        rangeBoxY + 50,
        statSlotW,
        32,
        InkColor.paper,
        0.9
      )
      chipBg.setStrokeStyle(1, selWxStyle.border, 0.55)
      const rangeStr = `${GEM_STAT_LABELS[stat]} +${(rangeCfg.min * 100).toFixed(1)}%~${(rangeCfg.max * 100).toFixed(1)}%`
      const chipTxt = inkText(scene, sx + Math.round(statSlotW / 2), rangeBoxY + 50, rangeStr, {
        size: 12,
        color: InkText.strong,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      dynamicGroup.add([chipBg, chipTxt])
    })

    // 4. 底部：该属性灵石的【2★同源适配神兵】与【4★相生适配神兵】一键跳转
    const adaptY = 436
    const adaptH = 104
    const cardW = 398
    const cardGap = 16
    const leftCardX = 24
    const rightCardX = leftCardX + cardW + cardGap

    const sameArtifact = findTigerArtifactByWuXing(selectedWx)
    const genTargetWx = WuXingGenerate[selectedWx]
    const genTargetStyle = INK_WUXING[genTargetWx]
    const genArtifact = findTigerArtifactByWuXing(genTargetWx)

    const adaptCards = [
      {
        x: leftCardX,
        badge: `2★ 同源适配神兵（${selWxStyle.label}系同源槽）`,
        artifact: sameArtifact,
        wxStyle: selWxStyle,
        effectTitle: sameArtifact?.exclusiveResonance?.sameEffectTitle || '【同源强化】',
        effectSummary:
          sameArtifact?.exclusiveResonance?.sameLevelDescs?.[selectedLv] ||
          sameArtifact?.exclusiveResonance?.sameEffectDesc ||
          ''
      },
      {
        x: rightCardX,
        badge: `4★ 相生适配神兵（${selWxStyle.label}生${genTargetStyle.label}相生槽）`,
        artifact: genArtifact,
        wxStyle: genTargetStyle,
        effectTitle: genArtifact?.exclusiveResonance?.generatingEffectTitle || '【相生质变】',
        effectSummary:
          genArtifact?.exclusiveResonance?.generatingLevelDescs?.[selectedLv] ||
          genArtifact?.exclusiveResonance?.generatingEffectDesc ||
          ''
      }
    ]

    adaptCards.forEach(ac => {
      const cBg = scene.add.rectangle(
        ac.x + Math.round(cardW / 2),
        adaptY + Math.round(adaptH / 2),
        cardW,
        adaptH,
        ac.wxStyle.fill,
        0.92
      )
      cBg.setStrokeStyle(1.5, ac.wxStyle.border)
      dynamicGroup.add(cBg)

      const artName = ac.artifact?.name || '本命神兵'
      const heroName = ac.artifact?.exclusiveResonance?.heroName || '五虎上将'
      const heroId = ac.artifact?.exclusiveResonance?.heroId || ''

      dynamicGroup.add(
        inkText(scene, ac.x + 12, adaptY + 18, ac.badge, {
          size: 12,
          color: ac.wxStyle.text,
          bold: true,
          originX: 0,
          originY: 0.5
        })
      )

      dynamicGroup.add(
        inkText(
          scene,
          ac.x + 12,
          adaptY + 40,
          `《${artName}》 · ${heroName}专属  ${ac.effectTitle}`,
          {
            size: 14,
            color: InkText.strong,
            bold: true,
            originX: 0,
            originY: 0.5
          }
        )
      )

      const cleanSummary = ac.effectSummary.replace(/\n/g, ' ').trim()
      const displaySummary =
        cleanSummary.length > 56 ? `${cleanSummary.slice(0, 55)}…` : cleanSummary
      dynamicGroup.add(
        inkText(
          scene,
          ac.x + 12,
          adaptY + 56,
          displaySummary,
          {
            size: 12,
            color: InkText.ink,
            wrapWidth: cardW - 24,
            lineSpacing: 2,
            originX: 0,
            originY: 0
          }
        )
      )

      // 右上角一键跳转神兵与武将
      if (ac.artifact) {
        const jumpArtBtn = createInkButton(
          scene,
          ac.x + cardW - 134,
          adaptY + 22,
          82,
          24,
          '查看神兵 →',
          {
            fill: InkColor.paper,
            hoverFill: InkColor.paperDeep,
            textColor: InkText.cinnabar,
            fontSize: 12,
            stroke: InkColor.cinnabar,
            onClick: () => {
              const inst = host.equipmentManager
                .getOwnedEquipment()
                .find(e => e.equipmentId === ac.artifact!.id)
              if (inst) {
                SoundFX.bowSnap(0.25)
                closeAll()
                host.setCurrentTab('artifact')
                host.selectEquipment(inst)
              } else {
                host.showMessage(`尚未铸成《${ac.artifact!.name}》，可前往【蒲元铸剑】查看`)
              }
            }
          }
        )

        const jumpHeroBtn = createInkButton(
          scene,
          ac.x + cardW - 46,
          adaptY + 22,
          76,
          24,
          `前往${heroName}`,
          {
            fill: InkColor.paperDeep,
            hoverFill: InkColor.paper,
            textColor: InkText.ink,
            fontSize: 12,
            stroke: InkColor.inkFaint,
            onClick: () => {
              if (heroId) {
                SoundFX.bowSnap(0.25)
                closeAll()
                host.navigateToHero(heroId)
              }
            }
          }
        )
        dynamicGroup.add([jumpArtBtn, jumpHeroBtn])
      }
    })

    // 底部关闭按钮
    dynamicGroup.add(
      createInkButton(scene, dialogW / 2, dialogH - 24, 108, 28, '关闭图鉴', {
        fill: InkColor.paperDeep,
        hoverFill: InkColor.paper,
        textColor: InkText.ink,
        fontSize: 13,
        onClick: closeAll
      })
    )
  }

  renderMatrix()
}
