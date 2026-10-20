import Phaser from 'phaser'
import { EquipmentManager, EquipmentInstance } from '@/core/equipment/EquipmentManager'
import {
  getGemName,
  getAffixPercentile,
  getGemQualityRating,
  GEM_STAT_LABELS
} from '@/data/equipment/gems'
import {
  RarityNames,
  Rarity,
  Gem,
  GemAffix,
  GemStatType,
  WuXing,
  getAllowedGemWuXing
} from '@/types'
import { SaveManager } from '@/core/save/SaveManager'
import { GemIconRenderer, GEM_RARITY_LABELS } from '@/rendering/GemIconRenderer'
import { SoundFX } from '@/effects/SoundFX'
import {
  InkColor,
  InkText,
  INK_WUXING,
  INK_RARITY,
  drawPaperBackground,
  createPanel,
  inkText,
  sectionHeader,
  createInkButton,
  renderPageHeader,
  createPageBackButton,
  inkToast,
  createExclusiveBadge,
  drawCornerBrackets,
  getGemAffixQualityTag,
  drawAffixPercentileBar
} from '@/ui/InkTheme'
import {
  EquipmentWorkshopHost,
  showArtifactReforgeChoiceDialog,
  showGemStatRangesDialog,
  showReforgeChoiceDialog,
  showGemSynthesizeAffixSelectDialog,
  showGemSynthesisPanel,
  showPuyuanForgeDialog,
  showGemCompendiumMatrixDialog
} from '@/ui/equipment'

export interface EquipmentSceneInitData {
  returnScene?: string
  returnHeroId?: string
  tab?: 'artifact' | 'weapon' | 'gem'
  targetHeroId?: string
  openForge?: boolean
  openSynthesis?: boolean
  gemWuXing?: WuXing
}

/**
 * 【神兵宝甲】场景（极简水墨工坊）
 */
export default class EquipmentScene extends Phaser.Scene {
  private static readonly LEFT_X = 32
  private static readonly LEFT_W = 336
  private static readonly EQUIP_COLS = 2
  private static readonly EQUIP_W = 162
  private static readonly EQUIP_H = 76
  private static readonly EQUIP_GAP = 12
  private static readonly GEM_COLS = 3
  private static readonly GEM_W = 104
  private static readonly GEM_H = 78
  private static readonly GEM_GAP = 12
  private static readonly PANEL_X = 392
  private static readonly PANEL_Y = 80
  private static readonly PANEL_W = 856
  private static readonly PANEL_H = 616
  private static readonly PAD = 28
  private static readonly CONTENT_W = 800

  private equipmentManager: EquipmentManager
  private detailPanel: Phaser.GameObjects.Container | null = null
  private headerResourceContainer: Phaser.GameObjects.Container | null = null

  private returnScene: string = 'TitleScene'
  private returnHeroId?: string
  private targetHeroId?: string
  private pendingOpenForge: boolean = false
  private pendingOpenSynthesis: boolean = false

  private currentTab: 'artifact' | 'weapon' | 'gem' = 'artifact'
  private gemWuXingFilter: WuXing | 'all' = 'all'
  private previewGemLevel: 1 | 2 | 3 | 4 | 5 = 5
  private tabButtons: Phaser.GameObjects.Container[] = []
  private listContainer!: Phaser.GameObjects.Container
  private scrollY = 0
  private maxScrollY = 0

  private selectedEquipInstanceId: string | null = null
  private selectedGemId: string | null = null

  constructor() {
    super({ key: 'EquipmentScene' })
    this.equipmentManager = EquipmentManager.getInstance()
  }

  init(data?: EquipmentSceneInitData): void {
    this.returnScene = data?.returnScene || 'TitleScene'
    this.returnHeroId = data?.returnHeroId
    this.targetHeroId = data?.targetHeroId
    this.pendingOpenForge = Boolean(data?.openForge)
    this.pendingOpenSynthesis = Boolean(data?.openSynthesis)
    this.currentTab = data?.tab || 'artifact'
    this.gemWuXingFilter = data?.gemWuXing || 'all'
    this.previewGemLevel = 5
  }

  create(): void {
    SaveManager.getInstance().ensureSaveInitialized()
    drawPaperBackground(this)
    renderPageHeader(this, '神兵宝甲', '· 铸剑炼石坊')
    GemIconRenderer.init(this)

    this.renderHeaderResources()
    this.renderLeftColumn()
    this.createDetailPanel()

    createPageBackButton(this, () => {
      try {
        this.autoSave()
      } catch (e) {
        console.warn('Equipment autoSave failed:', e)
      }
      if (this.returnScene === 'HeroListScene') {
        this.scene.start('HeroListScene', { heroId: this.returnHeroId })
      } else {
        this.scene.start(this.returnScene || 'TitleScene')
      }
    })

    if (this.currentTab === 'gem') {
      let gems = this.equipmentManager.getOwnedGems()
      if (this.gemWuXingFilter !== 'all') {
        gems = gems.filter(g => g.wuXing === this.gemWuXingFilter)
      }
      gems.sort((a, b) => b.level - a.level || a.wuXing.localeCompare(b.wuXing))
      const firstGem = gems[0] || this.equipmentManager.getOwnedGems()[0]
      if (firstGem) this.selectGem(firstGem)
    } else if (this.currentTab === 'weapon') {
      const firstWeapon = this.equipmentManager.getOwnedEquipment().find(e => e.type === 'weapon')
      if (firstWeapon) this.selectEquipment(firstWeapon)
    } else {
      const allEquip = this.equipmentManager.getOwnedEquipment()
      const targetArtifact = this.targetHeroId
        ? allEquip.find(
            e =>
              e.type === 'artifact' &&
              this.equipmentManager.isExclusiveForHero(e.instanceId, this.targetHeroId!)
          )
        : undefined
      const preferred =
        targetArtifact ||
        allEquip.find(e => e.equipmentId === 'artifact_qinglong') ||
        allEquip.find(e => e.type === 'artifact') ||
        allEquip[0]
      if (preferred) this.selectEquipment(preferred)
    }

    if (this.pendingOpenForge) {
      this.pendingOpenForge = false
      this.showPuyuanForgeDialog()
    } else if (this.pendingOpenSynthesis) {
      this.pendingOpenSynthesis = false
      this.showGemSynthesisPanel()
    }
  }

  private getWorkshopHost(): EquipmentWorkshopHost {
    return {
      equipmentManager: this.equipmentManager,
      showMessage: msg => this.showMessage(msg),
      renderHeaderResources: () => this.renderHeaderResources(),
      updateDetailPanel: equip => this.updateDetailPanel(equip),
      selectEquipment: equip => this.selectEquipment(equip),
      selectGem: gem => this.selectGem(gem),
      setCurrentTab: tab => {
        this.currentTab = tab
      },
      navigateToHero: heroId => {
        this.autoSave()
        this.scene.start('HeroListScene', { heroId })
      }
    }
  }

  private renderHeaderResources(): void {
    if (this.headerResourceContainer) this.headerResourceContainer.destroy()
    this.headerResourceContainer = this.add.container(0, 0)

    const iron = this.equipmentManager.getRefinedIron()
    const matCount = this.equipmentManager.getTotalDivineMaterialsCount()
    const dust = this.equipmentManager.getSpiritDust()

    const resText = inkText(
      this,
      836,
      40,
      `玄铁 ${iron}   ·   神材 ${matCount}/5   ·   灵砂 ${dust}`,
      { size: 13, color: InkText.wash, originX: 1, originY: 0.5 }
    )
    const matrixBtn = createInkButton(this, 898, 40, 96, 32, '灵石图鉴', {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.ink,
      fontSize: 13,
      stroke: InkColor.ink,
      onClick: () => this.showGemCompendiumMatrixDialog()
    })
    const synthBtn = createInkButton(this, 1004, 40, 96, 32, '灵石升阶', {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.cinnabar,
      fontSize: 13,
      stroke: InkColor.cinnabar,
      onClick: () => this.showGemSynthesisPanel()
    })
    const forgeBtn = createInkButton(this, 1110, 40, 96, 32, '蒲元铸剑', {
      fill: InkColor.paperPanel,
      hoverFill: InkColor.paperDeep,
      textColor: InkText.cinnabar,
      fontSize: 13,
      stroke: InkColor.cinnabar,
      onClick: () => this.showPuyuanForgeDialog()
    })
    this.headerResourceContainer.add([resText, matrixBtn, synthBtn, forgeBtn])
  }

  // ==================== 左栏列表 ====================

  private renderLeftColumn(): void {
    const L = EquipmentScene.LEFT_X
    this.renderTabs(L, 84)
    this.listContainer = this.add.container(0, 124)

    const maskGfx = this.make.graphics({})
    maskGfx.fillStyle(0xffffff)
    maskGfx.fillRect(L - 4, 124, EquipmentScene.LEFT_W + 8, 572)
    this.listContainer.setMask(maskGfx.createGeometryMask())

    this.refreshListContent()

    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _go: any, _dx: number, dy: number) => {
      if (pointer.x >= L && pointer.x <= L + EquipmentScene.LEFT_W && pointer.y >= 120) {
        this.scrollY = Phaser.Math.Clamp(this.scrollY - dy * 0.5, -this.maxScrollY, 0)
        this.listContainer.y = 124 + Math.round(this.scrollY)
      }
    })
  }

  private renderTabs(startX: number, y: number): void {
    this.tabButtons.forEach(b => b.destroy())
    this.tabButtons = []

    const allEquip = this.equipmentManager.getOwnedEquipment()
    const artifactCount = allEquip.filter(e => e.type === 'artifact').length
    const weaponCount = allEquip.filter(e => e.type === 'weapon').length
    const gemCount = this.equipmentManager.getOwnedGems().length

    const tabs: { key: 'artifact' | 'weapon' | 'gem'; label: string }[] = [
      { key: 'artifact', label: `神兵 ${artifactCount}` },
      { key: 'weapon', label: `兵械 ${weaponCount}` },
      { key: 'gem', label: `灵石 ${gemCount}` }
    ]

    const tabW = 106
    const tabGap = 9
    tabs.forEach((t, i) => {
      const tx = startX + i * (tabW + tabGap) + tabW / 2
      const active = this.currentTab === t.key
      const btn = createInkButton(this, tx, y + 14, tabW, 28, t.label, {
        fill: active ? InkColor.paperDeep : InkColor.paperPanel,
        hoverFill: InkColor.paperDeep,
        stroke: active ? InkColor.cinnabar : InkColor.inkFaint,
        textColor: active ? InkText.cinnabar : InkText.ink,
        fontSize: 13,
        onClick: () => {
          if (this.currentTab !== t.key) {
            this.currentTab = t.key
            SoundFX.bowSnap(0.2)
            this.refreshListContent()
            if (t.key === 'gem') {
              const firstGem = this.equipmentManager.getOwnedGems()[0]
              if (firstGem) this.selectGem(firstGem)
              else this.clearDetailDynamic()
            } else {
              const firstEq = this.equipmentManager.getOwnedEquipment().find(e => e.type === t.key)
              if (firstEq) this.selectEquipment(firstEq)
              else this.clearDetailDynamic()
            }
          }
        }
      })
      this.tabButtons.push(btn)
    })
  }

  private refreshListContent(): void {
    this.renderHeaderResources()
    this.renderTabs(EquipmentScene.LEFT_X, 84)
    this.listContainer.removeAll(true)
    this.scrollY = 0
    this.listContainer.y = 124

    const L = EquipmentScene.LEFT_X
    let cursorY = 4
    const allEquip = this.equipmentManager.getOwnedEquipment()

    if (this.currentTab === 'artifact' || this.currentTab === 'weapon') {
      const filtered = allEquip.filter(e => e.type === this.currentTab)
      filtered.sort((a, b) => {
        const da = this.equipmentManager.getEquipmentDetail(a.instanceId) as any
        const db = this.equipmentManager.getEquipmentDetail(b.instanceId) as any
        const exA = this.getExclusiveHeroName(da) ? 1 : 0
        const exB = this.getExclusiveHeroName(db) ? 1 : 0
        if (exA !== exB) return exB - exA
        return Number(b.isEquipped) - Number(a.isEquipped)
      })

      filtered.forEach((equip, index) => {
        const col = index % EquipmentScene.EQUIP_COLS
        const row = Math.floor(index / EquipmentScene.EQUIP_COLS)
        const cx = L + col * (EquipmentScene.EQUIP_W + EquipmentScene.EQUIP_GAP)
        const cy = cursorY + row * (EquipmentScene.EQUIP_H + EquipmentScene.EQUIP_GAP)
        this.listContainer.add(this.createEquipmentCard(equip, cx, cy))
      })

      const rows = Math.max(1, Math.ceil(filtered.length / EquipmentScene.EQUIP_COLS))
      cursorY += rows * (EquipmentScene.EQUIP_H + EquipmentScene.EQUIP_GAP) + 10

      if (this.currentTab === 'weapon') {
        const salvageBtn = createInkButton(
          this,
          L + EquipmentScene.LEFT_W / 2,
          cursorY + 18,
          EquipmentScene.LEFT_W,
          36,
          '一键熔炼闲置兵械',
          {
            fill: InkColor.paperDeep,
            hoverFill: InkColor.paper,
            textColor: InkText.cinnabar,
            fontSize: 14,
            stroke: InkColor.cinnabar,
            onClick: () => {
              const res = this.equipmentManager.salvageAllIdleGenericWeapons()
              this.showMessage(res.message)
              if (res.count > 0) {
                SoundFX.thud(0.4)
                this.refreshListContent()
                const remain = this.equipmentManager
                  .getOwnedEquipment()
                  .filter(e => e.type === 'weapon')
                if (remain.length > 0) this.selectEquipment(remain[0])
                else this.clearDetailDynamic()
              }
            }
          }
        )
        this.listContainer.add(salvageBtn)
        cursorY += 46
      } else if (this.currentTab === 'artifact') {
        const tipBox = this.add.graphics()
        tipBox.fillStyle(InkColor.paperDeep, 0.78)
        tipBox.fillRoundedRect(L, cursorY, EquipmentScene.LEFT_W, 56, 6)
        tipBox.lineStyle(1, 0xa0782f, 0.45)
        tipBox.strokeRoundedRect(L, cursorY, EquipmentScene.LEFT_W, 56, 6)

        const tipTitle = inkText(this, L + 10, cursorY + 8, '💡 本命神兵获取途径', {
          size: 12,
          color: InkText.gold,
          bold: true,
          originY: 0
        })
        const tipDesc = inkText(
          this,
          L + 10,
          cursorY + 26,
          '击败战役第15波守关统帅必掉对应宿命主材，于顶部【蒲元铸剑】定向铸造（一生仅需1把）。',
          { size: 12, color: InkText.wash, originY: 0, wrapWidth: EquipmentScene.LEFT_W - 20 }
        )
        this.listContainer.add([tipBox, tipTitle, tipDesc])
        cursorY += 66
      }
    } else {
      const filterItems: { key: WuXing | 'all'; label: string }[] = [
        { key: 'all', label: '全' },
        { key: 'metal', label: '金' },
        { key: 'wood', label: '木' },
        { key: 'water', label: '水' },
        { key: 'fire', label: '火' },
        { key: 'earth', label: '土' }
      ]
      const pillW = 51
      const pillGap = 6
      filterItems.forEach((f, idx) => {
        const px = L + idx * (pillW + pillGap) + Math.round(pillW / 2)
        const active = this.gemWuXingFilter === f.key
        const pill = createInkButton(this, px, cursorY + 12, pillW, 24, f.label, {
          fill: active ? InkColor.paperDeep : InkColor.paperPanel,
          hoverFill: InkColor.paperDeep,
          stroke: active ? InkColor.cinnabar : InkColor.inkFaint,
          textColor: active ? InkText.cinnabar : InkText.ink,
          fontSize: 12,
          onClick: () => {
            this.gemWuXingFilter = f.key
            this.refreshListContent()
          }
        })
        this.listContainer.add(pill)
      })
      cursorY += 34

      let gems = this.equipmentManager.getOwnedGems()
      if (this.gemWuXingFilter !== 'all') {
        gems = gems.filter(g => g.wuXing === this.gemWuXingFilter)
      }
      gems.sort((a, b) => b.level - a.level || a.wuXing.localeCompare(b.wuXing))

      gems.forEach((gem, index) => {
        const col = index % EquipmentScene.GEM_COLS
        const row = Math.floor(index / EquipmentScene.GEM_COLS)
        const gx = L + col * (EquipmentScene.GEM_W + EquipmentScene.GEM_GAP)
        const gy = cursorY + row * (EquipmentScene.GEM_H + EquipmentScene.GEM_GAP)
        this.listContainer.add(this.createGemCard(gem, gx, gy))
      })

      const gemRows = Math.max(1, Math.ceil(gems.length / EquipmentScene.GEM_COLS))
      cursorY += gemRows * (EquipmentScene.GEM_H + EquipmentScene.GEM_GAP) + 10
    }

    this.maxScrollY = Math.max(0, cursorY - 560)
  }

  private getExclusiveHeroName(detail: any): string {
    if (!detail) return ''
    if (detail.exclusiveResonance?.heroName) return detail.exclusiveResonance.heroName
    if (Array.isArray(detail.exclusiveHeroes)) {
      const names = detail.exclusiveHeroes.filter((h: string) => !h.startsWith('hero_'))
      if (names.length > 0) return names.join('、')
    }
    return detail.exclusiveHero || ''
  }

  private createEquipmentCard(
    equip: EquipmentInstance,
    x: number,
    y: number
  ): Phaser.GameObjects.Container {
    const W = EquipmentScene.EQUIP_W
    const H = EquipmentScene.EQUIP_H
    const container = this.add.container(x + W / 2, y + H / 2)
    const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
    if (!detail) return container

    const rarityStyle = INK_RARITY[equip.rarity as Rarity] ?? INK_RARITY.common
    const isSelected = this.selectedEquipInstanceId === equip.instanceId
    const exclusiveName = this.getExclusiveHeroName(detail)
    const isExclusive = !!exclusiveName
    const topWuXing = detail.gemSocket?.requiredWuXing as WuXing | undefined
    const wxColor = topWuXing ? INK_WUXING[topWuXing].border : rarityStyle.border

    const bg = this.add.rectangle(
      0,
      0,
      W,
      H,
      isSelected ? InkColor.paperDeep : InkColor.paperPanel,
      0.96
    )
    bg.setStrokeStyle(isSelected ? 2 : 1, isSelected ? InkColor.cinnabar : wxColor)
    container.add(bg)

    const hasImage = Boolean(detail.image && this.textures.exists(detail.image))

    if (equip.type === 'artifact') {
      if (hasImage) {
        const thumbX = -W / 2 + 28
        const thumbBg = this.add.rectangle(thumbX, 0, 48, 48, InkColor.paperDeep, 0.75)
        thumbBg.setStrokeStyle(1, wxColor)
        const thumb = this.add.image(thumbX, 0, detail.image).setDisplaySize(44, 44)
        container.add([thumbBg, thumb])
      }

      const textX = hasImage ? -W / 2 + 58 : -W / 2 + 12
      container.add(
        inkText(this, textX, -14, detail.name, {
          size: 13,
          color: isSelected || isExclusive ? InkText.cinnabar : InkText.strong,
          bold: true
        })
      )
      if (exclusiveName) {
        container.add(
          inkText(this, textX, 12, `专属：${exclusiveName}`, { size: 12, color: InkText.wash })
        )
      }
    } else {
      container.add(
        inkText(this, -W / 2 + 12, -14, detail.name, {
          size: 14,
          color: isSelected ? InkText.cinnabar : InkText.strong,
          bold: true
        })
      )
      const subTag = RarityNames[equip.rarity as Rarity] || '凡品'
      container.add(inkText(this, -W / 2 + 12, 12, subTag, { size: 12, color: InkText.wash }))

      if (equip.isEquipped && equip.equippedHeroId) {
        const heroName = this.equipmentManager.getEquippedHeroName(equip.equippedHeroId)
        container.add(
          inkText(this, W / 2 - 10, 12, `${heroName}佩带`, {
            size: 12,
            color: InkText.cinnabar,
            bold: true,
            originX: 1
          })
        )
      }
    }

    container.setSize(W, H)
    container.setInteractive({ useHandCursor: true })
    container.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.selectEquipment(equip)
    })

    return container
  }

  private createGemCard(gem: Gem, x: number, y: number): Phaser.GameObjects.Container {
    const W = EquipmentScene.GEM_W
    const H = EquipmentScene.GEM_H
    const container = this.add.container(x + W / 2, y + H / 2)
    const wxStyle = INK_WUXING[gem.wuXing]
    const isSelected = this.selectedGemId === gem.id
    const socketLoc = this.equipmentManager.getGemSocketLocation(gem.id)

    const bg = this.add.rectangle(
      0,
      0,
      W,
      H,
      isSelected ? InkColor.paperDeep : wxStyle.fill,
      0.95
    )
    bg.setStrokeStyle(isSelected ? 2 : 1, isSelected ? InkColor.cinnabar : wxStyle.border)
    container.add(bg)

    const iconKey = `gem_icon_${gem.wuXing}_${gem.level}`
    if (this.textures.exists(iconKey)) {
      container.add(this.add.image(-W / 2 + 24, -6, iconKey).setScale(0.65))
    }

    container.add(
      inkText(this, -W / 2 + 44, -15, `${wxStyle.label} Lv.${gem.level}`, {
        size: 12,
        color: gem.level === 5 ? InkText.cinnabar : InkText.strong,
        bold: true
      })
    )
    container.add(inkText(this, -W / 2 + 44, 3, getGemName(gem), { size: 12, color: InkText.ink }))

    const statusStr = socketLoc ? `已嵌·${socketLoc.artifactName.slice(0, 2)}` : '闲置'
    container.add(
      inkText(this, 0, 23, statusStr, {
        size: 12,
        color: socketLoc ? InkText.cinnabar : InkText.wash,
        originX: 0.5
      })
    )

    container.setSize(W, H)
    container.setInteractive({ useHandCursor: true })
    container.on('pointerdown', () => {
      SoundFX.bowSnap(0.2)
      this.selectGem(gem)
    })

    return container
  }

  // ==================== 右栏详情面板 ====================

  private createDetailPanel(): void {
    this.detailPanel = createPanel(
      this,
      EquipmentScene.PANEL_X,
      EquipmentScene.PANEL_Y,
      EquipmentScene.PANEL_W,
      EquipmentScene.PANEL_H
    )
  }

  private clearDetailDynamic(): void {
    if (!this.detailPanel) return
    while (this.detailPanel.list.length > 1) {
      const child = this.detailPanel.list[this.detailPanel.list.length - 1] as any
      this.detailPanel.remove(child, true)
    }
  }

  private selectEquipment(equip: EquipmentInstance): void {
    const isSwitchingArtifact = this.selectedEquipInstanceId !== equip.instanceId
    this.selectedEquipInstanceId = equip.instanceId
    this.selectedGemId = null
    if (isSwitchingArtifact && equip.type === 'artifact') {
      const { sameGem, generatingGem } = this.equipmentManager.getArtifactSocketedGems(
        equip.instanceId
      )
      const defaultLv = sameGem?.level || generatingGem?.level || 5
      this.previewGemLevel = Math.max(1, Math.min(5, defaultLv)) as 1 | 2 | 3 | 4 | 5
    }
    this.refreshListContent()
    this.updateDetailPanel(equip)
  }

  private selectGem(gem: Gem): void {
    this.selectedGemId = gem.id
    this.selectedEquipInstanceId = null
    this.refreshListContent()
    this.showGemDetail(gem)
  }

  private updateDetailPanel(equip: EquipmentInstance): void {
    if (!this.detailPanel) return
    const detail = this.equipmentManager.getEquipmentDetail(equip.instanceId) as any
    if (!detail) return

    this.clearDetailDynamic()
    const pad = EquipmentScene.PAD
    const contentW = EquipmentScene.CONTENT_W
    let y = 24

    if (equip.type === 'artifact') {
      this.renderCleanArtifactBody(equip, detail, pad, contentW, y)
      return
    }

    const sealBox = this.add.rectangle(pad + 28, y + 26, 52, 52, InkColor.paperDeep, 0.92)
    sealBox.setStrokeStyle(1, InkColor.ink)
    this.detailPanel.add(sealBox)

    this.detailPanel.add(
      inkText(this, pad + 28, y + 26, '兵械', {
        size: 15,
        color: InkText.strong,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
    )
    this.detailPanel.add(
      inkText(this, pad + 68, y + 12, detail.name, { size: 22, color: InkText.strong, bold: true })
    )

    const bonusParts: string[] = []
    if (detail.bonuses) {
      if (detail.bonuses.attack) bonusParts.push(`攻击 +${detail.bonuses.attack}`)
      if (detail.bonuses.attackSpeed)
        bonusParts.push(`攻速 +${detail.bonuses.attackSpeed.toFixed(2)}`)
      if (detail.bonuses.attackRange) bonusParts.push(`范围 +${detail.bonuses.attackRange}`)
    }
    const subInfo = `${RarityNames[equip.rarity as Rarity]}    |    ${bonusParts.join('  ') || '无额外加成'}`
    this.detailPanel.add(inkText(this, pad + 68, y + 40, subInfo, { size: 13, color: InkText.wash }))

    const equippedName = equip.equippedHeroId
      ? this.equipmentManager.getEquippedHeroName(equip.equippedHeroId)
      : ''
    const statusStr = equip.isEquipped ? `当前佩带：${equippedName}` : '闲置（前往【武将】页佩带）'
    this.detailPanel.add(
      inkText(this, pad + contentW, y + 26, statusStr, {
        size: 13,
        color: equip.isEquipped ? InkText.cinnabar : InkText.faint,
        bold: equip.isEquipped,
        originX: 1
      })
    )

    y += 76
    this.renderCleanWeaponBody(equip, detail, pad, contentW, y)
  }

  private renderCleanWeaponBody(
    equip: EquipmentInstance,
    detail: any,
    pad: number,
    contentW: number,
    y: number
  ): void {
    if (!this.detailPanel) return

    sectionHeader(this, this.detailPanel, pad, y, '兵械说明与熔炼', contentW)
    y += 38

    this.detailPanel.add(
      inkText(
        this,
        pad,
        y + 8,
        detail.description || '三国行伍制式兵器，前期过渡使用，淘汰后可熔炼为【百炼玄铁】用于铸造本命神兵。',
        { size: 14, color: InkText.ink, originY: 0, wrapWidth: contentW }
      )
    )

    const rarityIronMap: Record<string, number> = { common: 15, rare: 30, epic: 50, legendary: 80 }
    const ironYield = rarityIronMap[equip.rarity] || 20

    const salvageBtn = createInkButton(
      this,
      pad + 110,
      y + 82,
      220,
      38,
      equip.isEquipped ? '已佩带（卸下后可熔炼）' : `熔炼为百炼玄铁 (+${ironYield})`,
      {
        fill: InkColor.paperDeep,
        hoverFill: InkColor.paper,
        textColor: equip.isEquipped ? InkText.faint : InkText.cinnabar,
        fontSize: 14,
        stroke: equip.isEquipped ? InkColor.inkFaint : InkColor.cinnabar,
        onClick: () => {
          const res = this.equipmentManager.salvageGenericWeapon(equip.instanceId)
          this.showMessage(res.message)
          if (res.success) {
            SoundFX.thud(0.4)
            const remain = this.equipmentManager
              .getOwnedEquipment()
              .filter(e => e.type === 'weapon')
            if (remain.length > 0) this.selectEquipment(remain[0])
            else {
              this.refreshListContent()
              this.clearDetailDynamic()
            }
          }
        }
      }
    )
    this.detailPanel.add(salvageBtn)
  }

  private highlightPreviewTierInDesc(raw: string, level: 1 | 2 | 3 | 4 | 5): string {
    const cleaned = raw
      .replace(/^🐉?\s*【[^】]+】\s*/, '')
      .replace(/([^\n])\s*([①②③④]|[1-4][.、](?!\d))/g, '$1\n$2')
      .trim()

    return cleaned.replace(
      /(\d+(?:\.\d+)?%?)(?:\/(\d+(?:\.\d+)?%?)){4}([a-zA-Z%秒道]*)/g,
      match => {
        const trailingUnitMatch = match.match(/([a-zA-Z秒道]+)$/)
        const trailingUnit = trailingUnitMatch ? trailingUnitMatch[1] : ''
        const core = trailingUnit ? match.slice(0, -trailingUnit.length) : match
        const parts = core.split('/')
        if (parts.length !== 5) return match
        const highlighted = parts.map((p, idx) =>
          idx === level - 1 ? `【${p}${trailingUnit}】` : p
        )
        return highlighted.join('/')
      }
    )
  }

  private renderCleanArtifactBody(
    equip: EquipmentInstance,
    detail: any,
    pad: number,
    contentW: number,
    startY: number
  ): void {
    if (!this.detailPanel) return

    let y = startY - 6
    const exclusiveName = this.getExclusiveHeroName(detail) || '通用'
    const resCfg = detail.exclusiveResonance
    const hasImage = Boolean(detail.image && this.textures.exists(detail.image))
    const reqWx: WuXing = detail.gemSocket?.requiredWuXing || 'wood'
    const allowedWx = getAllowedGemWuXing(reqWx)
    const sameWxStyle = INK_WUXING[allowedWx.same]
    const synWxStyle = INK_WUXING[allowedWx.generating]
    const { sameGem, generatingGem } = this.equipmentManager.getArtifactSocketedGems(
      equip.instanceId
    )
    const lv = this.previewGemLevel

    const formatUltimateDesc = (raw: string): string =>
      raw
        .replace(/^🐉?\s*【[^】]+】\s*/, '')
        .replace(/([^\n])\s*([①②③④]|[1-4][.、](?!\d))/g, '$1\n$2')
        .trim()

    // 1. 顶部【名兵画卷 · Hero Banner】
    const bannerH = 114
    const bannerBg = this.add.rectangle(
      pad + contentW / 2,
      y + bannerH / 2,
      contentW,
      bannerH,
      InkColor.paperDeep,
      0.65
    )
    bannerBg.setStrokeStyle(1, InkColor.inkFaint, 0.6)
    this.detailPanel.add(bannerBg)

    const frameSize = 94
    const frameX = pad + 10 + frameSize / 2
    const frameY = y + bannerH / 2
    const frameBg = this.add.rectangle(frameX, frameY, frameSize, frameSize, sameWxStyle.fill, 0.92)
    frameBg.setStrokeStyle(2, sameWxStyle.border, 0.95)
    this.detailPanel.add(frameBg)

    const frameGfx = this.add.graphics()
    frameGfx.lineStyle(1, sameWxStyle.border, 0.35)
    frameGfx.strokeCircle(frameX, frameY, 36)
    drawCornerBrackets(
      frameGfx,
      frameX - frameSize / 2 + 4,
      frameY - frameSize / 2 + 4,
      frameSize - 8,
      frameSize - 8,
      8,
      InkColor.cinnabar
    )
    this.detailPanel.add(frameGfx)

    if (hasImage && detail.image) {
      this.detailPanel.add(this.add.image(frameX, frameY, detail.image).setDisplaySize(78, 78))
    } else {
      this.detailPanel.add(
        inkText(this, frameX, frameY, detail.name?.[0] || '兵', {
          size: 28,
          color: InkText.cinnabar,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
      )
    }

    const wxSealBg = this.add.rectangle(
      frameX - frameSize / 2 + 13,
      frameY - frameSize / 2 + 13,
      20,
      20,
      sameWxStyle.border,
      1
    )
    const wxSealTxt = inkText(
      this,
      frameX - frameSize / 2 + 13,
      frameY - frameSize / 2 + 13,
      sameWxStyle.label,
      { size: 12, color: '#f4efe6', bold: true, originX: 0.5, originY: 0.5 }
    )
    this.detailPanel.add([wxSealBg, wxSealTxt])

    const textX = pad + 116
    const row1Y = y + 20
    const titleTxt = inkText(this, textX, row1Y, detail.name, {
      size: 22,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const ownerBadgeX = textX + titleTxt.width + 14
    const ownerBadge = createExclusiveBadge(this, ownerBadgeX + 52, row1Y, exclusiveName)
    this.detailPanel.add([titleTxt, ownerBadge])

    const heroId = resCfg?.heroId || detail.exclusiveHeroes?.[1]
    if (heroId) {
      const heroBtn = createInkButton(
        this,
        pad + contentW - 86,
        row1Y,
        152,
        26,
        `📜 前往${exclusiveName}页佩带 →`,
        {
          fill: InkColor.paper,
          hoverFill: InkColor.paperPanel,
          textColor: InkText.cinnabar,
          fontSize: 13,
          stroke: InkColor.cinnabar,
          onClick: () => {
            this.autoSave()
            this.scene.start('HeroListScene', { heroId })
          }
        }
      )
      this.detailPanel.add(heroBtn)
    }

    const skillBoxTop = y + 38
    const skillBoxW = contentW - 126
    const skillBoxH = 68
    const skillBoxX = textX + skillBoxW / 2
    const skillBoxY = skillBoxTop + skillBoxH / 2
    const skillBox = this.add.rectangle(skillBoxX, skillBoxY, skillBoxW, skillBoxH, InkColor.paper, 0.88)
    skillBox.setStrokeStyle(1, InkColor.inkFaint, 0.55)
    const skillLeftBar = this.add.rectangle(textX + 2, skillBoxY, 4, skillBoxH - 2, InkColor.cinnabar, 0.95)

    const skillName = resCfg?.hiddenSkillName || '《本命神兵技》'
    const skillDesc =
      resCfg?.evolvedSkillDesc || detail.description || '佩带后强化本命主动战法形态与威力'
    const sTitle = inkText(this, textX + 12, skillBoxTop + 6, `⚔️ 神兵技能 · ${skillName}`, {
      size: 13,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0
    })
    const sDesc = inkText(this, textX + 12, skillBoxTop + 26, skillDesc, {
      size: 13,
      color: InkText.ink,
      originX: 0,
      originY: 0,
      wrapWidth: skillBoxW - 24
    })
    this.detailPanel.add([skillBox, skillLeftBar, sTitle, sDesc])

    y += bannerH + 12

    // 2. 下方黄金分割双栏
    const bodyH = 452
    const leftW = 376
    const rightW = contentW - leftW - 16
    const rightX = pad + leftW + 16

    const leftPanelBg = this.add.rectangle(
      pad + leftW / 2,
      y + bodyH / 2,
      leftW,
      bodyH,
      InkColor.paperDeep,
      0.55
    )
    leftPanelBg.setStrokeStyle(1, InkColor.inkFaint, 0.7)
    const leftHeaderBg = this.add.rectangle(pad + leftW / 2, y + 18, leftW, 36, InkColor.paperDeep, 0.95)
    leftHeaderBg.setStrokeStyle(1, InkColor.inkFaint, 0.6)
    const leftHeaderTitle = inkText(this, pad + 14, y + 18, '⚒️ 五大基础属性洗练', {
      size: 14,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const ironCount = this.equipmentManager.getRefinedIron()
    const ironBadge = inkText(this, pad + leftW - 14, y + 18, `百炼玄铁：${ironCount}`, {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    this.detailPanel.add([leftPanelBg, leftHeaderBg, leftHeaderTitle, ironBadge])

    const statAffixes = this.equipmentManager.ensureArtifactStatAffixes(equip)
    const statRowH = 70
    const statGap = 9
    const statStartY = y + 46

    statAffixes.forEach((affix, idx) => {
      const ry = statStartY + idx * (statRowH + statGap)
      const pct = getAffixPercentile(affix)
      const isHigh = pct >= 0.8
      const isMid = pct >= 0.5 && pct < 0.8
      const qualityTag = getGemAffixQualityTag(pct)

      const cardW = leftW - 20
      const cardX = pad + 10
      const rowBg = this.add.rectangle(cardX + cardW / 2, ry + statRowH / 2, cardW, statRowH, InkColor.paper, 0.94)
      rowBg.setStrokeStyle(1, isHigh ? InkColor.cinnabar : InkColor.inkFaint, isHigh ? 0.9 : 0.6)
      const rowAccent = this.add.rectangle(cardX + 2, ry + statRowH / 2, 4, statRowH - 2, qualityTag.fill, 0.9)

      const valStr = `+${(affix.value * 100).toFixed(1)}%`
      const rangeStr = `${(affix.min * 100).toFixed(0)}%~${(affix.max * 100).toFixed(0)}%`

      const statNameTxt = inkText(this, cardX + 14, ry + 20, GEM_STAT_LABELS[affix.stat], {
        size: 14,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const statValTxt = inkText(this, cardX + 76, ry + 20, valStr, {
        size: 16,
        color: isHigh ? InkText.cinnabar : isMid ? '#8a5a18' : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const rangeTxt = inkText(this, cardX + 140, ry + 20, `${qualityTag.text} (${rangeStr})`, {
        size: 12,
        color: qualityTag.color,
        originX: 0,
        originY: 0.5
      })
      this.detailPanel!.add([rowBg, rowAccent, statNameTxt, statValTxt, rangeTxt])

      drawAffixPercentileBar(this, this.detailPanel!, cardX + 14, ry + 48, 228, 7, pct, qualityTag.fill)

      const reforgeBtn = createInkButton(
        this,
        cardX + cardW - 48,
        ry + statRowH / 2,
        82,
        32,
        '洗练 (10铁)',
        {
          fill: InkColor.paperDeep,
          hoverFill: InkColor.paperPanel,
          textColor: InkText.cinnabar,
          fontSize: 12,
          stroke: InkColor.cinnabar,
          onClick: () => {
            const res = this.equipmentManager.previewReforgeArtifactStat(equip.instanceId, idx)
            if (!res.success || !res.oldAffix || !res.newAffix) {
              this.showMessage(res.message)
              return
            }
            SoundFX.thud(0.35)
            this.renderHeaderResources()
            this.showArtifactReforgeChoiceDialog(equip, idx, res.oldAffix, res.newAffix)
          }
        }
      )
      this.detailPanel!.add(reforgeBtn)
    })

    // 3. 右栏上半：双槽灵石机制 + Lv.1~Lv.5 交互游标切换器
    const dualHeaderBg = this.add.rectangle(rightX + rightW / 2, y + 18, rightW, 36, InkColor.paperDeep, 0.95)
    dualHeaderBg.setStrokeStyle(1, InkColor.inkFaint, 0.6)
    const dualHeaderTitle = inkText(this, rightX + 12, y + 18, '☯️ 双槽灵石 · 阶位预览', {
      size: 14,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    this.detailPanel.add([dualHeaderBg, dualHeaderTitle])

    const lvBtnW = 38
    const lvBtnGap = 4
    const lvStartX = rightX + rightW - 8 - (5 * lvBtnW + 4 * lvBtnGap)
    for (let tier = 1; tier <= 5; tier++) {
      const isCurLv = tier === lv
      const bx = lvStartX + (tier - 1) * (lvBtnW + lvBtnGap) + Math.round(lvBtnW / 2)
      const lvBtn = createInkButton(this, bx, y + 18, lvBtnW, 24, `Lv.${tier}`, {
        fill: isCurLv ? InkColor.paper : InkColor.paperPanel,
        hoverFill: InkColor.paper,
        stroke: isCurLv ? InkColor.cinnabar : InkColor.inkFaint,
        textColor: isCurLv ? InkText.cinnabar : InkText.ink,
        fontSize: 12,
        onClick: () => {
          if (this.previewGemLevel !== tier) {
            this.previewGemLevel = tier as 1 | 2 | 3 | 4 | 5
            SoundFX.bowSnap(0.22)
            this.updateDetailPanel(equip)
          }
        }
      })
      this.detailPanel.add(lvBtn)
    }

    const slotCards = [
      {
        wxStyle: sameWxStyle,
        slotTag: '同源槽',
        reqTag: sameGem
          ? `【已嵌 Lv.${sameGem.level} · 当前预览 Lv.${lv}】`
          : `【当前预览 Lv.${lv} 生效档位 · ${sameWxStyle.label}系】`,
        title: resCfg?.sameEffectTitle || '【同源强化】',
        desc: this.highlightPreviewTierInDesc(
          resCfg?.sameEffectDesc || '强化本系基础元素状态持续与威力',
          lv
        )
      },
      {
        wxStyle: synWxStyle,
        slotTag: '相生槽',
        reqTag: generatingGem
          ? `【已嵌 Lv.${generatingGem.level} · 当前预览 Lv.${lv}】`
          : `【当前预览 Lv.${lv} 生效档位 · ${synWxStyle.label}生${sameWxStyle.label}】`,
        title: resCfg?.generatingEffectTitle || '【相生质变】',
        desc: this.highlightPreviewTierInDesc(
          resCfg?.generatingEffectDesc || '强化跨属性五行相生反应机制',
          lv
        )
      }
    ]

    const slotCardH = 116
    const slotGap = 8
    slotCards.forEach((sc, i) => {
      const cy = y + 44 + i * (slotCardH + slotGap)
      const cBg = this.add.rectangle(rightX + rightW / 2, cy + slotCardH / 2, rightW, slotCardH, sc.wxStyle.fill, 0.9)
      cBg.setStrokeStyle(1.5, sc.wxStyle.border, 0.85)
      const leftBar = this.add.rectangle(rightX + 3, cy + slotCardH / 2, 5, slotCardH - 2, sc.wxStyle.border, 0.95)
      const sealCircle = this.add.circle(rightX + 22, cy + 16, 11, sc.wxStyle.border, 0.92)
      const sealChar = inkText(this, rightX + 22, cy + 16, sc.wxStyle.label, {
        size: 12,
        color: '#f4efe6',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const tTitle = inkText(this, rightX + 38, cy + 16, `${sc.slotTag} · ${sc.title}`, {
        size: 14,
        color: sc.wxStyle.text,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const tReq = inkText(this, rightX + rightW - 10, cy + 16, sc.reqTag, {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const tDesc = inkText(this, rightX + 14, cy + 32, sc.desc, {
        size: 12,
        color: InkText.ink,
        originX: 0,
        originY: 0,
        lineSpacing: 3,
        wrapWidth: rightW - 26
      })
      this.detailPanel!.add([cBg, leftBar, sealCircle, sealChar, tTitle, tReq, tDesc])
    })

    // 4. 右栏下半：独立【终极大招】金朱宝匣（随 Lv.5 游标动态点亮）
    const ultY = y + 44 + 2 * (slotCardH + slotGap) + 4
    const ultH = bodyH - (ultY - y)
    const isLv5Active = lv === 5

    const ultBg = this.add.rectangle(
      rightX + rightW / 2,
      ultY + ultH / 2,
      rightW,
      ultH,
      isLv5Active ? InkColor.paperDeep : InkColor.paperPanel,
      isLv5Active ? 0.95 : 0.72
    )
    ultBg.setStrokeStyle(2, isLv5Active ? 0xc89b3c : InkColor.inkFaint, isLv5Active ? 0.95 : 0.65)

    const ultRibbon = this.add.rectangle(
      rightX + rightW / 2,
      ultY + 16,
      rightW - 4,
      30,
      isLv5Active ? InkColor.cinnabar : InkColor.paperDeep,
      0.92
    )
    const ultGfx = this.add.graphics()
    drawCornerBrackets(
      ultGfx,
      rightX + 4,
      ultY + 4,
      rightW - 8,
      ultH - 8,
      9,
      isLv5Active ? 0xd4a017 : InkColor.inkFaint
    )

    const ultName = resCfg?.ultimateName || resCfg?.hiddenSkillName || '《圣兽法相》'
    const ultTitle = inkText(this, rightX + 12, ultY + 16, `🐉 5★ 终极大招 · ${ultName}`, {
      size: 13,
      color: isLv5Active ? '#fff8e1' : InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const ultCondText = isLv5Active
      ? '【双 Lv.5 圣兽法相 · 预览已激活】'
      : '【需双槽均达 Lv.5 激活（点击上方 Lv.5 预览）】'
    const ultCond = inkText(this, rightX + rightW - 10, ultY + 16, ultCondText, {
      size: 12,
      color: isLv5Active ? '#ffe082' : InkText.cinnabar,
      bold: true,
      originX: 1,
      originY: 0.5
    })

    const ultDescClean = formatUltimateDesc(resCfg?.ultimateDesc || '召唤五行圣兽法相降临战场')
    const ultDesc = inkText(this, rightX + 14, ultY + 38, ultDescClean, {
      size: 13,
      color: isLv5Active ? InkText.strong : InkText.wash,
      originX: 0,
      originY: 0,
      lineSpacing: 3,
      wrapWidth: rightW - 28
    })

    this.detailPanel.add([ultBg, ultRibbon, ultGfx, ultTitle, ultCond, ultDesc])
  }

  // ==================== 右栏模式 B：五行灵石详情 ====================

  private showGemDetail(gem: Gem): void {
    if (!this.detailPanel) return
    this.clearDetailDynamic()

    const pad = EquipmentScene.PAD
    const contentW = EquipmentScene.CONTENT_W
    const wxStyle = INK_WUXING[gem.wuXing]
    const quality = getGemQualityRating(gem)
    const socketLoc = this.equipmentManager.getGemSocketLocation(gem.id)
    let y = 18

    const iconKey = `gem_icon_${gem.wuXing}_${gem.level}`
    if (this.textures.exists(iconKey)) {
      this.detailPanel.add(this.add.image(pad + 28, y + 24, iconKey).setScale(1.05))
    }

    const rarityLabel = GEM_RARITY_LABELS[gem.level] || `Lv.${gem.level}`
    this.detailPanel.add(
      inkText(this, pad + 68, y + 12, `${getGemName(gem)}  (Lv.${gem.level})`, {
        size: 21,
        color: gem.level === 5 ? InkText.cinnabar : InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )
    this.detailPanel.add(
      inkText(
        this,
        pad + 68,
        y + 38,
        `${wxStyle.label}系 · ${rarityLabel}   |   品相：${quality.label}`,
        { size: 13, color: quality.color, bold: true, originX: 0, originY: 0.5 }
      )
    )

    const statusStr = socketLoc
      ? `已嵌于：${socketLoc.artifactName}（${socketLoc.slotLabel}）`
      : '闲置（可在【武将】页镶嵌）'
    this.detailPanel.add(
      inkText(this, gem.level < 5 ? pad + contentW - 156 : pad + contentW, y + 24, statusStr, {
        size: 13,
        color: socketLoc ? InkText.cinnabar : InkText.faint,
        bold: !!socketLoc,
        originX: 1,
        originY: 0.5
      })
    )

    if (gem.level < 5) {
      const salvageBtn = createInkButton(
        this,
        pad + contentW - 72,
        y + 24,
        144,
        30,
        `分解为灵砂 (+${gem.level * 15})`,
        {
          fill: InkColor.paperPanel,
          hoverFill: InkColor.paper,
          textColor: socketLoc ? InkText.faint : InkText.ink,
          fontSize: 12,
          stroke: InkColor.inkFaint,
          onClick: () => {
            const res = this.equipmentManager.salvageGemToDust(gem.id)
            this.showMessage(res.message)
            if (res.success) {
              SoundFX.bowSnap(0.25)
              const remain = this.equipmentManager.getOwnedGems()
              if (remain.length > 0) this.selectGem(remain[0])
              else {
                this.refreshListContent()
                this.clearDetailDynamic()
              }
            }
          }
        }
      )
      this.detailPanel.add(salvageBtn)
    }

    y += 58

    const affixes = gem.affixes || []
    const statTotals = new Map<GemStatType, number>()
    for (const af of affixes) {
      statTotals.set(af.stat, (statTotals.get(af.stat) || 0) + af.value)
    }

    const summaryH = 42
    const summaryBg = this.add.rectangle(pad + contentW / 2, y + summaryH / 2, contentW, summaryH, wxStyle.fill, 0.85)
    summaryBg.setStrokeStyle(1.5, wxStyle.border, 0.85)
    this.detailPanel.add(summaryBg)

    this.detailPanel.add(
      inkText(this, pad + 14, y + summaryH / 2, '💎 灵石总属性：', {
        size: 13,
        color: wxStyle.text,
        bold: true,
        originX: 0,
        originY: 0.5
      })
    )

    const entries = Array.from(statTotals.entries())
    if (entries.length === 0) {
      this.detailPanel.add(
        inkText(this, pad + 124, y + summaryH / 2, '暂无属性', {
          size: 13,
          color: InkText.faint,
          originX: 0,
          originY: 0.5
        })
      )
    } else {
      const slotW = 132
      entries.forEach(([stat, val], idx) => {
        const sx = pad + 124 + idx * slotW
        const itemBg = this.add.rectangle(sx + (slotW - 8) / 2, y + summaryH / 2, slotW - 8, 26, InkColor.paper, 0.75)
        itemBg.setStrokeStyle(1, wxStyle.border, 0.45)
        const itemTxt = inkText(
          this,
          sx + (slotW - 8) / 2,
          y + summaryH / 2,
          `${GEM_STAT_LABELS[stat]} +${(val * 100).toFixed(1)}%`,
          { size: 12, color: InkText.strong, bold: true, originX: 0.5, originY: 0.5 }
        )
        this.detailPanel!.add([itemBg, itemTxt])
      })
    }

    y += summaryH + 14

    const maxSlots = gem.level === 5 ? 5 : 2
    const headerTitle = gem.level === 5 ? `灵石属性（已开槽 ${affixes.length}/5）` : '灵石属性'
    sectionHeader(this, this.detailPanel, pad, y, headerTitle, contentW - 160)

    const rangeBtn = createInkButton(
      this,
      pad + contentW - 72,
      y + 12,
      144,
      26,
      '📊 Lv.1~5 属性区间表',
      {
        fill: InkColor.paperDeep,
        hoverFill: InkColor.paperPanel,
        textColor: InkText.cinnabar,
        fontSize: 12,
        stroke: InkColor.cinnabar,
        onClick: () => this.showGemStatRangesDialog(gem)
      }
    )
    this.detailPanel.add(rangeBtn)

    y += 32

    const rowH = gem.level === 5 ? 54 : 64
    const rowGap = gem.level === 5 ? 7 : 10

    for (let idx = 0; idx < maxSlots; idx++) {
      const ry = y + idx * (rowH + rowGap)
      const affix = affixes[idx]

      if (affix) {
        const pct = getAffixPercentile(affix)
        const isHigh = pct >= 0.8

        const rowBg = this.add.rectangle(pad + contentW / 2, ry + rowH / 2, contentW, rowH, InkColor.paperDeep, 0.92)
        rowBg.setStrokeStyle(1, isHigh ? InkColor.cinnabar : InkColor.inkFaint)
        const leftBar = this.add.rectangle(pad + 2, ry + rowH / 2, 4, rowH - 2, isHigh ? InkColor.cinnabar : wxStyle.border, 0.9)
        const valStr = `+${(affix.value * 100).toFixed(1)}%`
        const rangeStr = `区间 ${(affix.min * 100).toFixed(1)}% ~ ${(affix.max * 100).toFixed(1)}%`

        const statTxt = inkText(
          this,
          pad + 18,
          ry + rowH / 2 - 9,
          `${GEM_STAT_LABELS[affix.stat]}  ${valStr}`,
          { size: 15, color: isHigh ? InkText.cinnabar : InkText.strong, bold: true, originX: 0, originY: 0.5 }
        )
        const rangeTxt = inkText(this, pad + 18, ry + rowH / 2 + 11, rangeStr, {
          size: 12,
          color: InkText.wash,
          originX: 0,
          originY: 0.5
        })
        this.detailPanel!.add([rowBg, leftBar, statTxt, rangeTxt])

        const barW = 280
        const barX = pad + 260
        const barBg = this.add.rectangle(barX + barW / 2, ry + rowH / 2, barW, 8, InkColor.paperPanel, 1)
        barBg.setStrokeStyle(1, InkColor.inkFaint)
        const fillW = Math.max(4, Math.round(barW * pct))
        const barFill = this.add.rectangle(barX + Math.round(fillW / 2), ry + rowH / 2, fillW, 6, isHigh ? InkColor.cinnabar : 0x5f7a4a, 0.9)
        const knob = this.add.circle(barX + fillW, ry + rowH / 2, 5, isHigh ? InkColor.cinnabar : 0x5f7a4a, 1)
        knob.setStrokeStyle(1.5, 0xf4efe6)
        this.detailPanel!.add([barBg, barFill, knob])

        const reforgeBtn = createInkButton(
          this,
          pad + contentW - 76,
          ry + rowH / 2,
          116,
          28,
          '淬炼 (20灵砂)',
          {
            fill: InkColor.paper,
            hoverFill: InkColor.paperPanel,
            textColor: InkText.cinnabar,
            fontSize: 12,
            stroke: InkColor.cinnabar,
            onClick: () => {
              const res = this.equipmentManager.previewReforgeGemAffix(gem.id, idx)
              if (!res.success || !res.oldAffix || !res.newAffix) {
                this.showMessage(res.message)
                return
              }
              SoundFX.thud(0.35)
              this.renderHeaderResources()
              this.showReforgeChoiceDialog(gem, idx, res.oldAffix, res.newAffix)
            }
          }
        )
        this.detailPanel!.add(reforgeBtn)
      } else {
        const isNextUnlock = idx === affixes.length
        const lockBg = this.add.rectangle(
          pad + contentW / 2,
          ry + rowH / 2,
          contentW,
          rowH,
          InkColor.paperPanel,
          isNextUnlock ? 0.72 : 0.4
        )
        lockBg.setStrokeStyle(
          1,
          isNextUnlock ? InkColor.cinnabar : InkColor.inkFaint,
          isNextUnlock ? 0.75 : 0.45
        )
        const lockTxt = inkText(
          this,
          pad + 18,
          ry + rowH / 2,
          `🔒 属性槽 ${idx + 1}（5级灵石专属扩孔 · 开启后新增 1 条 Lv.5 基础属性）`,
          {
            size: 13,
            color: isNextUnlock ? InkText.ink : InkText.wash,
            bold: isNextUnlock,
            originX: 0,
            originY: 0.5
          }
        )
        this.detailPanel!.add([lockBg, lockTxt])

        if (isNextUnlock) {
          const unlockBtn = createInkButton(
            this,
            pad + contentW - 76,
            ry + rowH / 2,
            116,
            28,
            '✨ 开槽 (25灵砂)',
            {
              fill: InkColor.paperDeep,
              hoverFill: InkColor.paper,
              textColor: InkText.cinnabar,
              fontSize: 12,
              stroke: InkColor.cinnabar,
              onClick: () => {
                const res = this.equipmentManager.unlockLevel5GemAffixSlot(gem.id)
                this.showMessage(res.message)
                if (res.success) {
                  SoundFX.stamp(0.45)
                  this.renderHeaderResources()
                  this.selectGem(gem)
                }
              }
            }
          )
          this.detailPanel!.add(unlockBtn)
        } else {
          this.detailPanel!.add(
            inkText(this, pad + contentW - 22, ry + rowH / 2, '请先开启上一槽位', {
              size: 13,
              color: InkText.wash,
              originX: 1,
              originY: 0.5
            })
          )
        }
      }
    }
  }

  // ==================== 工坊弹窗委托 ====================

  private showArtifactReforgeChoiceDialog(
    equip: EquipmentInstance,
    statIndex: number,
    oldAffix: GemAffix,
    newAffix: GemAffix
  ): void {
    showArtifactReforgeChoiceDialog(
      this,
      this.getWorkshopHost(),
      equip,
      statIndex,
      oldAffix,
      newAffix
    )
  }

  private showGemStatRangesDialog(gem: Gem): void {
    showGemStatRangesDialog(this, gem)
  }

  private showReforgeChoiceDialog(
    gem: Gem,
    affixIndex: number,
    oldAffix: GemAffix,
    newAffix: GemAffix
  ): void {
    showReforgeChoiceDialog(this, this.getWorkshopHost(), gem, affixIndex, oldAffix, newAffix)
  }

  private showGemSynthesizeAffixSelectDialog(focusGem: Gem): void {
    showGemSynthesizeAffixSelectDialog(this, this.getWorkshopHost(), focusGem)
  }

  private showGemSynthesisPanel(): void {
    showGemSynthesisPanel(this, this.getWorkshopHost(), this.gemWuXingFilter)
  }

  private showPuyuanForgeDialog(): void {
    showPuyuanForgeDialog(this, this.getWorkshopHost())
  }

  private showGemCompendiumMatrixDialog(): void {
    const selectedGem = this.selectedGemId
      ? this.equipmentManager.getGem(this.selectedGemId)
      : undefined
    const initWx: WuXing =
      selectedGem?.wuXing ||
      (this.gemWuXingFilter !== 'all' ? this.gemWuXingFilter : 'wood')
    const initLv = (selectedGem?.level || 5) as 1 | 2 | 3 | 4 | 5
    showGemCompendiumMatrixDialog(this, this.getWorkshopHost(), initWx, initLv)
  }

  private showMessage(msg: string): void {
    inkToast(this, msg)
  }

  private autoSave(): void {
    SaveManager.getInstance().saveCurrent()
  }
}
