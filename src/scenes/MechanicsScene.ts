import Phaser from 'phaser'
import { WuXing } from '@/types'
import {
  InkColor,
  InkText,
  drawPaperBackground,
  drawCornerBrackets,
  ShanshuiShaderHandle,
  inkText,
  createPageBackButton
} from '@/ui/InkTheme'
import { SoundFX } from '@/effects/SoundFX'
import {
  MechanicsTab,
  MECHANICS_TABS,
  ELEMENT_STATUS_LIST,
  DAMAGE_PIPELINE_CARDS,
  WUXING_PALETTE,
  ELEMENT_GENERAL_MAP,
  getElementMechanicsDetail,
  ElementMechanicsDetail
} from '@/data/mechanics'
import { InteractiveWuxingDiagram } from '@/ui/InteractiveWuxingDiagram'

type CalcScenario = 'normal' | 'shred' | 'true'
type CalcPreset = 'custom' | 'stack_atk' | 'balanced_4'

interface TabVisualRefs {
  key: MechanicsTab
  container: Phaser.GameObjects.Container
  bg: Phaser.GameObjects.Graphics
  iconGfx: Phaser.GameObjects.Graphics
  titleTxt: Phaser.GameObjects.Text
  subTxt: Phaser.GameObjects.Text
  hovered: boolean
}

/** 顺时针五行相生排布顺序，与左侧星盘阵图一一对应 */
const WUXING_CYCLE_ORDER: WuXing[] = ['metal', 'water', 'wood', 'fire', 'earth']

/** 五虎对位速查表（精炼专克标牌 + 核心机制大标签 + 1 句实战要点，零相生胶囊重复） */
const OVERVIEW_COUNTER_MAP: Record<
  WuXing,
  { counter: string; coreRule: string; tip: string }
> = {
  metal: {
    counter: '专克 · 防御',
    coreRule: '唯一破甲 35% · 位移流血真伤',
    tip: '撕裂高甲铁骑与重甲统帅，联动水行可直打无视防御冰封'
  },
  water: {
    counter: '专克 · 移速',
    coreRule: '唯一减速 35% · 水墨软控',
    tip: '延缓疾行轻骑推进节奏，联动木/金可升级为定身或冰封硬控'
  },
  wood: {
    counter: '专克 · 生命',
    coreRule: '最大生命腐蚀 · 禁疗 50%',
    tip: '持续百分比蚀血压制高血精英与自愈统帅，最多可叠 3 层'
  },
  fire: {
    counter: '放大 · 攻击',
    coreRule: '高频攻比火伤 · 阵亡爆燃传染',
    tip: '放大我方高攻面板收益，阵亡余烬清群并可引爆木毒巨额斩杀'
  },
  earth: {
    counter: '专克 · 反暴',
    coreRule: '破韧破刚 · 受暴触发负重内震',
    tip: '剥离统帅反暴抗性让暴击刀刀见红（绝不附带破甲与减速）'
  }
}

/** 双向相生反应卡双枚核心数值徽标（结论前置，取代重复摘要段落） */
const REACTION_EFFECT_CHIPS: Record<string, [string, string]> = {
  nourish: ['2.0s 藤蔓定身', '120px 扩散木毒'],
  wildfire: ['8% 生命瞬爆', '3.5s 烈焰火海'],
  magma: ['4.0s 熔岩焦土', '降韧降刚 40%'],
  spikes: ['3 道高暴剑气', '即时流血结算'],
  shatter: ['2.5s 绝对冰封', '无视防御破冰']
}

/** 五行代表五虎名将 ID 映射（支持从乾坤经纬一键跃迁至聚贤武将） */
const ELEMENT_HERO_ID_MAP: Record<WuXing, string> = {
  metal: 'hero_machao',
  water: 'hero_zhaoyun',
  wood: 'hero_guanyu',
  fire: 'hero_huangzhong',
  earth: 'hero_zhangfei'
}

/** 乾坤算法六大因子宋明矿物设色与精炼策略映射（1 公式 + 1 句核心结论） */
const PIPELINE_STYLE_MAP: Record<
  string,
  {
    color: number
    hex: string
    fill: number
    badge: string
    shortTitle: string
    shortPanel: string
    displayFormula: string
    tacticOneLiner: string
  }
> = {
  base: {
    color: 0x8f6b18,
    hex: '#78520e',
    fill: 0xf2ebd8,
    badge: '① 基础源头',
    shortTitle: '基础基数',
    shortPanel: '面板攻击',
    displayFormula: '基础基数 = 攻方攻击力 × 技能倍率',
    tacticOneLiner: '相生取双将高攻 + 另一将 25% 协同，低攻工具人不抢尾刀'
  },
  atk_boost: {
    color: 0xa33229,
    hex: '#992b22',
    fill: 0xf4e8e3,
    badge: '② 第一乘区',
    shortTitle: '攻击加成',
    shortPanel: '区内加算',
    displayFormula: '系数 = 1 + ∑攻击力百分比加成',
    tacticOneLiner: '冲穴/神兵/宝石/军令区内加算，局外增益硬封顶 ≤ +50%'
  },
  dmg_inc: {
    color: 0x3b6b38,
    hex: '#2c5929',
    fill: 0xe7efe2,
    badge: '③ 第二乘区',
    shortTitle: '增伤加成',
    shortPanel: '区内加算',
    displayFormula: '系数 = 1 + ∑增伤收益加成',
    tacticOneLiner: '160px 相生阵脉 +35% · 顺天天时 +20% · 锦囊增伤'
  },
  vuln: {
    color: 0x6b4c7a,
    hex: '#4f3566',
    fill: 0xede7f0,
    badge: '④ 第三乘区',
    shortTitle: '易伤加成',
    shortPanel: '受击易伤',
    displayFormula: '系数 = 1 + ∑受击易伤加成',
    tacticOneLiner: '破壁瘫痪 +50% · 五气朝元每态 +18%，直接放大目标承伤'
  },
  crit: {
    color: 0x9c6222,
    hex: '#784812',
    fill: 0xf2e7d8,
    badge: '⑤ 第四乘区',
    shortTitle: '暴击对抗',
    shortPanel: '暴击 vs 韧刚',
    displayFormula: '实暴率 = 暴率 - 韧性 ｜ 实暴伤 = 1 + (暴伤 - 100% - 刚毅)',
    tacticOneLiner: '先挂【土·重】削敌韧性与刚毅，高暴武将即可刀刀见红'
  },
  def_mit: {
    color: 0x295b7a,
    hex: '#1d4663',
    fill: 0xe4edf1,
    badge: '⑥ 抗性折算',
    shortTitle: '护甲与真伤',
    shortPanel: '护甲减免',
    displayFormula: '有效防 = 原防×(1-破甲%) ｜ 减免 = 有效防/(有效防+200)',
    tacticOneLiner: '【金·裂】唯一破甲 35%（保底40%）；流血/毒/碎冰直穿'
  }
}

/** 实战数值推演三种防御情景 */
const CALC_SCENARIOS: Array<{
  key: CalcScenario
  label: string
  defLabel: string
  effDef: number
  isTrueDmg: boolean
  stage3Color: string
  resultLabel: string
}> = [
  {
    key: 'normal',
    label: '未破甲 (防100)',
    defLabel: '③ 护甲折算 (防100)',
    effDef: 100,
    isTrueDmg: false,
    stage3Color: '#1d4663',
    resultLabel: '最终落地'
  },
  {
    key: 'shred',
    label: '金·裂破甲 (防65)',
    defLabel: '③ 金·裂破甲 35% (防65)',
    effDef: 65,
    isTrueDmg: false,
    stage3Color: '#78520e',
    resultLabel: '破甲落地'
  },
  {
    key: 'true',
    label: '真伤直穿',
    defLabel: '③ 真伤穿透 (无视护甲)',
    effDef: 0,
    isTrueDmg: true,
    stage3Color: '#992b22',
    resultLabel: '穿透真伤'
  }
]

/**
 * 【乾坤经纬】独立图鉴场景（宋明水墨长卷典藏版 · V3 极简决策化）
 *
 * UED 核心设计：
 * 1. 宋画留白长卷底景：单一 GLSL 动态水墨山水 + 披麻皴法远山；
 * 2. 左星盘 + 右「五虎对位速查表」/双向详析：移除左图已有的重复相生标签与冗余冷却栏，双枚核心数值徽标前置；
 * 3. 乾坤算法：精简 6 大因子公式卡，将底部升级为「四乘区对照实验室」（支持单区堆叠 vs 四区均衡一键对比）。
 */
export default class MechanicsScene extends Phaser.Scene {
  private returnScene: string = 'TitleScene'
  private currentTab: MechanicsTab = 'wuxing'
  private selectedElement: WuXing | null = null
  private calcScenario: CalcScenario = 'normal'
  private calcPreset: CalcPreset = 'custom'
  private calcBuffVein = true
  private calcBuffVuln = true
  private calcBuffCrit = true
  private highlightedPipelineId: string | null = null
  private pipelineCardHighlighters: Map<string, (active: boolean) => void> = new Map()

  private shanshuiBg: ShanshuiShaderHandle | null = null
  private tabRefs: TabVisualRefs[] = []
  private bodyContainer!: Phaser.GameObjects.Container
  private headerContainer!: Phaser.GameObjects.Container

  constructor() {
    super({ key: 'MechanicsScene' })
  }

  init(data?: { returnScene?: string; tab?: string; element?: WuXing }): void {
    this.returnScene = data?.returnScene || 'TitleScene'
    if (data?.tab === 'damage' || data?.tab === 'attributes') {
      this.currentTab = 'damage'
    } else {
      this.currentTab = 'wuxing'
    }
    this.selectedElement = data?.element ?? null
    this.calcScenario = 'normal'
    this.calcPreset = 'custom'
    this.calcBuffVein = true
    this.calcBuffVuln = true
    this.calcBuffCrit = true
    this.highlightedPipelineId = null
    this.pipelineCardHighlighters.clear()
    this.tabRefs = []
  }

  create(): void {
    SoundFX.unlock()

    this.events.once('shutdown', () => {
      this.shanshuiBg?.destroy()
      this.shanshuiBg = null
    })

    const width = this.cameras.main.width
    const height = this.cameras.main.height

    // 1. 宣纸底纹 + GLSL 水墨山水长卷
    this.shanshuiBg = drawPaperBackground(this, {
      preset: 'scroll',
      seed: 2029,
      includeAccents: true
    })

    // 2. 卷轴四边轻晕与版心细线
    this.createScrollFrame(width, height)

    // 3. 卷首题眉（严格动态居中）
    this.createHeader(width)

    // 4. 双翼切换器（五行相生 / 乾坤算法）
    this.createTabs(width)

    // 5. 主体内容区（总宽 1148px，高 574px）
    this.bodyContainer = this.add.container(Math.round(width / 2), 128)
    this.bodyContainer.setDepth(10)

    // 6. 渲染当前页签
    this.renderCurrentTabContent()

    // 7. 左上角标准水墨返回钮
    createPageBackButton(this, () => {
      SoundFX.stamp(0.4)
      this.scene.start(this.returnScene)
    })
  }

  /**
   * 宋画长卷柔和边缘暗晕与版心界格
   */
  private createScrollFrame(width: number, height: number): void {
    const g = this.add.graphics()
    g.setDepth(2)

    // 顶部与底部三层轻晕收口
    const topBands = [
      { h: 36, a: 0.04 },
      { h: 20, a: 0.03 },
      { h: 8, a: 0.03 }
    ]
    topBands.forEach((b) => {
      g.fillStyle(0x463a28, b.a)
      g.fillRect(0, 0, width, b.h)
      g.fillRect(0, height - b.h, width, b.h)
    })

    // 左右版心淡墨界线
    const marginX = Math.round((width - 1188) / 2)
    g.lineStyle(1, InkColor.ink, 0.07)
    g.lineBetween(marginX, 18, marginX, height - 18)
    g.lineBetween(width - marginX, 18, width - marginX, height - 18)
  }

  /**
   * 卷首标题华章（印章 + 主标题 + 竖墨界 + 精炼副题，动态数学居中）
   */
  private createHeader(width: number): void {
    const centerX = Math.round(width / 2)
    this.headerContainer = this.add.container(centerX, 38)
    this.headerContainer.setDepth(10)

    const sealSize = 32
    const titleText = inkText(this, 0, -1, '乾 坤 经 纬', {
      size: 26,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const subText = inkText(this, 0, 1, '五行相生脉络 · 四乘区伤害法典', {
      size: 13,
      color: InkText.faint,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    const gapSeal = 12
    const gapSep = 16
    const totalW = sealSize + gapSeal + titleText.width + gapSep * 2 + 1 + subText.width
    const startX = Math.round(-totalW / 2)

    const sealCx = Math.round(startX + sealSize / 2)
    const sealG = this.add.graphics()
    sealG.fillStyle(InkColor.cinnabar, 0.95)
    sealG.fillRoundedRect(startX, -16, sealSize, sealSize, 4)
    sealG.lineStyle(1.2, 0xf8f3e6, 0.78)
    sealG.strokeRoundedRect(startX + 3, -13, sealSize - 6, sealSize - 6, 2)

    const sealText = inkText(this, sealCx, 0, '理', {
      size: 17,
      color: '#fdfaf3',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })

    titleText.setX(Math.round(startX + sealSize + gapSeal))
    const sepX = Math.round(titleText.x + titleText.width + gapSep)
    subText.setX(sepX + gapSep)

    const decoG = this.add.graphics()
    // 标题与副题间的竖墨小界
    decoG.lineStyle(1.2, InkColor.inkFaint, 0.4)
    decoG.lineBetween(sepX, -9, sepX, 9)

    // 底部卷眉细线 + 中心泥金菱饰
    decoG.lineStyle(1, InkColor.ink, 0.2)
    decoG.lineBetween(-574, 26, -12, 26)
    decoG.lineBetween(12, 26, 574, 26)
    decoG.lineStyle(0.8, 0xa0782f, 0.34)
    decoG.lineBetween(-420, 29, -16, 29)
    decoG.lineBetween(16, 29, 420, 29)

    decoG.fillStyle(0xa0782f, 0.75)
    decoG.fillPoints(
      [
        { x: 0, y: 22 },
        { x: 5, y: 26 },
        { x: 0, y: 30 },
        { x: -5, y: 26 }
      ],
      true
    )

    this.headerContainer.add([sealG, sealText, titleText, subText, decoG])
  }

  /**
   * 双翼水墨切换器（程序化矢量图标 + 自动测量居中排布，绝无字距挤压）
   */
  private createTabs(width: number): void {
    const centerX = Math.round(width / 2)
    const tabY = 92
    const tabW = 304
    const tabH = 38
    const gap = 20
    const shortSubMap: Record<MechanicsTab, string> = {
      wuxing: '状态 · 连锁 · 阵脉',
      damage: '乘区 · 破甲 · 推演'
    }

    const totalW = tabW * MECHANICS_TABS.length + gap * (MECHANICS_TABS.length - 1)
    const startX = Math.round(centerX - totalW / 2 + tabW / 2)

    MECHANICS_TABS.forEach((tabDef, idx) => {
      const tx = Math.round(startX + idx * (tabW + gap))
      const container = this.add.container(tx, tabY)
      container.setDepth(10)

      const bg = this.add.graphics()
      const iconGfx = this.add.graphics()

      const titleTxt = inkText(this, 0, 0, tabDef.title, {
        size: 16,
        color: InkText.strong,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const subTxt = inkText(this, 0, 1, shortSubMap[tabDef.key], {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      // 自动居中：[20px图标 + 10px + 主标题 + 10px + 副标题]
      const iconW = 20
      const contentW = iconW + 10 + titleTxt.width + 10 + subTxt.width
      const contentLeft = Math.round(-contentW / 2)

      iconGfx.setPosition(Math.round(contentLeft + iconW / 2), 0)
      titleTxt.setX(Math.round(contentLeft + iconW + 10))
      subTxt.setX(Math.round(titleTxt.x + titleTxt.width + 10))

      const hitZone = this.add
        .zone(0, 0, tabW, tabH)
        .setInteractive({ useHandCursor: true })

      const ref: TabVisualRefs = {
        key: tabDef.key,
        container,
        bg,
        iconGfx,
        titleTxt,
        subTxt,
        hovered: false
      }

      hitZone.on('pointerover', () => {
        if (this.currentTab !== tabDef.key) {
          ref.hovered = true
          this.updateTabStyles()
        }
      })
      hitZone.on('pointerout', () => {
        if (ref.hovered) {
          ref.hovered = false
          this.updateTabStyles()
        }
      })
      hitZone.on('pointerdown', () => {
        if (this.currentTab !== tabDef.key) {
          SoundFX.stamp(0.42)
          this.currentTab = tabDef.key
          ref.hovered = false
          this.updateTabStyles()
          this.renderCurrentTabContent()
        }
      })

      container.add([bg, iconGfx, titleTxt, subTxt, hitZone])
      this.tabRefs.push(ref)
    })

    this.updateTabStyles()
  }

  private drawTabVectorIcon(
    g: Phaser.GameObjects.Graphics,
    key: MechanicsTab,
    color: number,
    alpha: number
  ): void {
    g.clear()
    if (key === 'wuxing') {
      // 五行环微标：细圆环 + 5 枚星点
      g.lineStyle(1.4, color, alpha * 0.8)
      g.strokeCircle(0, 0, 7.5)
      g.fillStyle(color, alpha)
      for (let i = 0; i < 5; i++) {
        const rad = Phaser.Math.DegToRad(-90 + i * 72)
        g.fillCircle(Math.cos(rad) * 7.5, Math.sin(rad) * 7.5, 2)
      }
    } else {
      // 乾坤算法微标：古典算筹/天平框架
      g.lineStyle(1.4, color, alpha)
      g.strokeRoundedRect(-8, -7, 16, 14, 2)
      g.lineStyle(1.1, color, alpha * 0.75)
      g.lineBetween(-8, -1, 8, -1)
      g.fillStyle(color, alpha)
      g.fillCircle(-3.5, -4, 1.5)
      g.fillCircle(3.5, -4, 1.5)
      g.fillCircle(-4.5, 3, 1.5)
      g.fillCircle(0, 3, 1.5)
      g.fillCircle(4.5, 3, 1.5)
    }
  }

  private updateTabStyles(): void {
    const tabW = 304
    const tabH = 38

    this.tabRefs.forEach((ref) => {
      const isSelected = this.currentTab === ref.key
      const g = ref.bg
      g.clear()

      if (isSelected) {
        g.fillStyle(0xf5efe2, 0.97)
        g.fillRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 5)
        g.lineStyle(1.6, InkColor.cinnabar, 0.88)
        g.strokeRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 5)
        // 底部朱砂强调折线
        g.fillStyle(InkColor.cinnabar, 0.92)
        g.fillRoundedRect(-tabW / 2 + 24, tabH / 2 - 3, tabW - 48, 3, 1)

        this.drawTabVectorIcon(ref.iconGfx, ref.key, InkColor.cinnabar, 0.95)
        ref.titleTxt.setColor(InkText.cinnabar)
        ref.subTxt.setColor(InkText.wash)
      } else {
        g.fillStyle(ref.hovered ? 0xede5d4 : InkColor.paperPanel, ref.hovered ? 0.92 : 0.76)
        g.fillRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 5)
        g.lineStyle(1.1, ref.hovered ? InkColor.inkWash : InkColor.inkFaint, ref.hovered ? 0.6 : 0.36)
        g.strokeRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 5)

        this.drawTabVectorIcon(ref.iconGfx, ref.key, InkColor.inkWash, ref.hovered ? 0.9 : 0.72)
        ref.titleTxt.setColor(InkText.strong)
        ref.subTxt.setColor(InkText.faint)
      }
    })
  }

  private renderCurrentTabContent(): void {
    this.bodyContainer.removeAll(true)
    if (this.currentTab === 'wuxing') {
      this.renderWuxingTab()
    } else {
      this.renderDamageTab()
    }
  }

  // ==================== 一、五行相生（左星盘 + 右总览/详卡） ====================

  private renderWuxingTab(): void {
    const leftW = 404
    const leftH = 564
    const leftX = -574 + leftW / 2 // -372
    const rightW = 724
    const rightX = 574 - rightW / 2 // +212

    const rightContainer = this.add.container(Math.round(rightX), 0)
    this.bodyContainer.add(rightContainer)

    let diagramRef: InteractiveWuxingDiagram

    const renderRight = () => {
      rightContainer.removeAll(true)
      if (!this.selectedElement) {
        this.renderWuxingOverview(rightContainer, rightW, (elem) => {
          this.selectedElement = elem
          diagramRef.selectElement(elem, false)
          renderRight()
        })
      } else {
        const detail = getElementMechanicsDetail(this.selectedElement)
        this.renderWuxingDetail(rightContainer, rightW, detail, (elem) => {
          this.selectedElement = elem
          diagramRef.selectElement(elem, false)
          renderRight()
        })
      }
    }

    const leftCard = this.createDiagramFolioCard(
      Math.round(leftX),
      Math.round(leftH / 2),
      leftW,
      leftH,
      (elem) => {
        this.selectedElement = elem
        renderRight()
      }
    )
    diagramRef = leftCard.diagram
    this.bodyContainer.add(leftCard.container)

    renderRight()
  }

  /**
   * 左侧【五行相生命脉图】独立卷卡（含底部 2×2 核心铁律格）
   */
  private createDiagramFolioCard(
    x: number,
    y: number,
    w: number,
    h: number,
    onSelect: (elem: WuXing | null) => void
  ): { container: Phaser.GameObjects.Container; diagram: InteractiveWuxingDiagram } {
    const container = this.add.container(x, y)

    const bg = this.add.graphics()
    bg.fillStyle(0xf5f0e5, 0.96)
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 6)
    bg.lineStyle(1.3, InkColor.inkFaint, 0.45)
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 6)
    drawCornerBrackets(bg, -w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 10, 0x8f7a5a, 0.45)
    container.add(bg)

    // 卡片题头
    const titleY = Math.round(-h / 2 + 28)
    const title = inkText(this, 0, titleY, '五行相生命脉图', {
      size: 16,
      variant: 'calligraphy',
      color: '#1f1b16',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const deco = this.add.graphics()
    deco.lineStyle(1, 0x8f7a5a, 0.4)
    deco.lineBetween(-156, titleY, -Math.round(title.width / 2 + 12), titleY)
    deco.lineBetween(Math.round(title.width / 2 + 12), titleY, 156, titleY)

    const sub = inkText(this, 0, titleY + 22, '点按法印或弧牌 · 联动拆解基础状态与双向相生', {
      size: 12,
      color: '#484236',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add([deco, title, sub])

    // 矢量可交互五行相生阵图
    const diagram = new InteractiveWuxingDiagram(this, 0, -4, {
      radius: 120,
      nodeRadius: 26,
      initialElement: this.selectedElement,
      onSelect
    })
    container.add(diagram)

    // 底部 2×2 核心相生铁律规格表
    const footW = w - 28
    const footH = 78
    const footY = Math.round(h / 2 - footH / 2 - 14)

    const footG = this.add.graphics()
    footG.fillStyle(0xfcf9f2, 0.98)
    footG.fillRoundedRect(-footW / 2, footY - footH / 2, footW, footH, 5)
    footG.lineStyle(1, 0x9c8c72, 0.45)
    footG.strokeRoundedRect(-footW / 2, footY - footH / 2, footW, footH, 5)
    // 十字细界线
    footG.lineStyle(1, InkColor.inkFaint, 0.22)
    footG.lineBetween(-footW / 2 + 10, footY, footW / 2 - 10, footY)
    footG.lineBetween(0, footY - footH / 2 + 8, 0, footY + footH / 2 - 8)
    container.add(footG)

    const specs = [
      { col: 0, row: 0, label: '附着时长', value: '2.5 秒', accent: InkText.strong },
      { col: 1, row: 0, label: '同类冷却', value: '1.5s ICD', accent: InkText.strong },
      { col: 0, row: 1, label: '160px阵脉', value: '威力 +35%', accent: InkText.cinnabar },
      { col: 1, row: 1, label: '底层状态', value: '绝不抹除', accent: InkText.cinnabar }
    ]

    const halfFoot = Math.round(footW / 2)
    specs.forEach((sp) => {
      const cellLeft = sp.col === 0 ? -halfFoot + 12 : 12
      const cellRight = sp.col === 0 ? -12 : halfFoot - 12
      const cy = Math.round(footY + (sp.row === 0 ? -19 : 19))

      const lTxt = inkText(this, cellLeft, cy, sp.label, {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const vTxt = inkText(this, cellRight, cy, sp.value, {
        size: 12,
        color: sp.accent,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      container.add([lTxt, vTxt])
    })

    return { container, diagram }
  }

  /**
   * 右侧全览模式：极简「五虎对位速查表」（移除与左星盘重复的 10 枚相生胶囊，直出专克大标牌 + 唯一职能 + 一句话用法）
   */
  private renderWuxingOverview(
    parent: Phaser.GameObjects.Container,
    width: number,
    onSelectElement: (elem: WuXing) => void
  ): void {
    const headerTitle = inkText(this, -width / 2 + 2, 12, '五虎对位速查表（顺时针相生序）', {
      size: 14,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const headerHint = inkText(this, width / 2 - 2, 12, '点按任意行或左图法印查双向相生 ▸', {
      size: 12,
      color: InkText.faint,
      originX: 1,
      originY: 0.5
    })
    parent.add([headerTitle, headerHint])

    const itemH = 98
    const gap = 10
    const startY = 32

    WUXING_CYCLE_ORDER.forEach((elem, index) => {
      const item = ELEMENT_STATUS_LIST.find((e) => e.element === elem)!
      const pal = WUXING_PALETTE[elem]
      const meta = OVERVIEW_COUNTER_MAP[elem]
      const genInfo = ELEMENT_GENERAL_MAP[elem]
      const cardY = Math.round(startY + index * (itemH + gap) + itemH / 2)

      const card = this.add.container(0, cardY)
      const bg = this.add.graphics()

      const drawCardBg = (hovered: boolean) => {
        bg.clear()
        bg.fillStyle(hovered ? 0xfffdf8 : 0xfcf9f2, 0.98)
        bg.fillRoundedRect(-width / 2, -itemH / 2, width, itemH, 5)
        bg.lineStyle(hovered ? 1.6 : 1.1, hovered ? pal.border : InkColor.inkFaint, hovered ? 0.92 : 0.36)
        bg.strokeRoundedRect(-width / 2, -itemH / 2, width, itemH, 5)

        // 左侧 4px 矿物色带
        bg.fillStyle(pal.color, hovered ? 1.0 : 0.92)
        bg.fillRoundedRect(-width / 2, -itemH / 2, 4, itemH, { tl: 5, bl: 5, tr: 0, br: 0 })

        // 左侧五行法印方章
        const stampX = Math.round(-width / 2 + 16)
        bg.fillStyle(pal.color, 0.95)
        bg.fillRoundedRect(stampX, -22, 44, 44, 5)
        bg.lineStyle(1, 0xf8f3e6, 0.65)
        bg.strokeRoundedRect(stampX + 3, -19, 38, 38, 3)
      }
      drawCardBg(false)
      card.add(bg)

      const sealChar = inkText(this, Math.round(-width / 2 + 38), 0, item.char, {
        size: 21,
        variant: 'calligraphy',
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const textLeft = Math.round(-width / 2 + 74)

      // 第一行：状态名称 + 代表五虎名将方章 + 右对齐专克标牌
      const nameTxt = inkText(this, textLeft, -26, item.name, {
        size: 16,
        variant: 'calligraphy',
        color: pal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const genX = Math.round(textLeft + nameTxt.width + 10)
      const genBadge = inkText(this, genX + 7, -26, `五虎 · ${genInfo.name}`, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const genW = Math.round(genBadge.width + 14)

      const counterTxt = inkText(this, Math.round(width / 2 - 20), -26, meta.counter, {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const badgeW = Math.round(counterTxt.width + 16)

      // 第二行：高对比唯一机制大标牌（一眼扫出核心定位）
      const coreTxt = inkText(this, textLeft + 9, 3, meta.coreRule, {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const coreW = Math.round(coreTxt.width + 18)

      const pillsBg = this.add.graphics()
      // 五虎名将浅宣胶囊
      pillsBg.fillStyle(0xf1ece0, 0.95)
      pillsBg.fillRoundedRect(genX, -36, genW, 20, 3)
      pillsBg.lineStyle(0.9, InkColor.inkFaint, 0.35)
      pillsBg.strokeRoundedRect(genX, -36, genW, 20, 3)
      // 专克实色矿物印章
      pillsBg.fillStyle(pal.color, 0.94)
      pillsBg.fillRoundedRect(Math.round(width / 2 - 12 - badgeW), -36, badgeW, 20, 4)
      // 唯一机制大标牌
      pillsBg.fillStyle(pal.fill, 0.9)
      pillsBg.fillRoundedRect(textLeft, -8, coreW, 22, 4)
      pillsBg.lineStyle(1, pal.border, 0.52)
      pillsBg.strokeRoundedRect(textLeft, -8, coreW, 22, 4)

      // 第三行：1 句极简实战用法 + 右侧「详 ▸」
      const tipTxt = inkText(this, textLeft, 29, meta.tip, {
        size: 12,
        color: '#26211b',
        bold: false,
        originX: 0,
        originY: 0.5
      })

      const chevron = inkText(this, Math.round(width / 2 - 14), 29, '详 ▸', {
        size: 12,
        color: InkText.faint,
        bold: true,
        originX: 1,
        originY: 0.5
      })

      const hitZone = this.add
        .zone(0, 0, width, itemH)
        .setInteractive({ useHandCursor: true })

      hitZone.on('pointerover', () => {
        drawCardBg(true)
        chevron.setColor(pal.hex)
      })
      hitZone.on('pointerout', () => {
        drawCardBg(false)
        chevron.setColor(InkText.faint)
      })
      hitZone.on('pointerdown', () => {
        SoundFX.stamp(0.4)
        onSelectElement(elem)
      })

      card.add([
        sealChar,
        pillsBg,
        nameTxt,
        genBadge,
        counterTxt,
        coreTxt,
        tipTxt,
        chevron,
        hitZone
      ])
      parent.add(card)
    })
  }

  /**
   * 右侧聚焦详析模式：顶部快捷切换条 + 基础状态详卡 + 双向相生并排对照卡（含搭档互跳）
   */
  private renderWuxingDetail(
    parent: Phaser.GameObjects.Container,
    width: number,
    detail: ElementMechanicsDetail,
    onSelectElement: (elem: WuXing | null) => void
  ): void {
    const pal = WUXING_PALETTE[detail.element]

    // ===== 1. 顶部快捷切换条（y = 0 .. 32） =====
    const barY = 16
    const allW = 104
    const pillGap = 8
    const elemPillW = Math.floor((width - allW - pillGap * 5) / 5)

    // [← 返回全览] 按钮
    const allBtn = this.add.container(Math.round(-width / 2 + allW / 2), barY)
    const allBg = this.add.graphics()
    const drawAllBg = (hovered: boolean) => {
      allBg.clear()
      allBg.fillStyle(hovered ? 0xf6f0e3 : InkColor.paperPanel, 0.94)
      allBg.fillRoundedRect(-allW / 2, -15, allW, 30, 4)
      allBg.lineStyle(1.1, hovered ? InkColor.cinnabar : InkColor.inkFaint, hovered ? 0.85 : 0.45)
      allBg.strokeRoundedRect(-allW / 2, -15, allW, 30, 4)
    }
    drawAllBg(false)
    const allTxt = inkText(this, 0, 0, '← 全览总谱', {
      size: 12,
      color: InkText.strong,
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const allZone = this.add.zone(0, 0, allW, 30).setInteractive({ useHandCursor: true })
    allZone.on('pointerover', () => {
      drawAllBg(true)
      allTxt.setColor(InkText.cinnabar)
    })
    allZone.on('pointerout', () => {
      drawAllBg(false)
      allTxt.setColor(InkText.strong)
    })
    allZone.on('pointerdown', () => {
      SoundFX.stamp(0.32)
      onSelectElement(null)
    })
    allBtn.add([allBg, allTxt, allZone])
    parent.add(allBtn)

    // 5 枚快捷法印切换钮（顺时针相生序）
    const startPillX = Math.round(-width / 2 + allW + pillGap + elemPillW / 2)
    WUXING_CYCLE_ORDER.forEach((elem, idx) => {
      const st = ELEMENT_STATUS_LIST.find((e) => e.element === elem)!
      const p = WUXING_PALETTE[elem]
      const active = elem === detail.element
      const px = Math.round(startPillX + idx * (elemPillW + pillGap))

      const btn = this.add.container(px, barY)
      const bg = this.add.graphics()
      const drawBtn = (hovered: boolean) => {
        bg.clear()
        if (active) {
          bg.fillStyle(p.color, 0.96)
          bg.fillRoundedRect(-elemPillW / 2, -15, elemPillW, 30, 4)
          bg.lineStyle(1.3, p.border, 1)
          bg.strokeRoundedRect(-elemPillW / 2, -15, elemPillW, 30, 4)
        } else {
          bg.fillStyle(hovered ? p.lightBg : 0xf3ede1, 0.94)
          bg.fillRoundedRect(-elemPillW / 2, -15, elemPillW, 30, 4)
          bg.lineStyle(1.1, p.border, hovered ? 0.9 : 0.48)
          bg.strokeRoundedRect(-elemPillW / 2, -15, elemPillW, 30, 4)
        }
      }
      drawBtn(false)

      const txt = inkText(this, 0, 0, `${p.char} · ${st.char}`, {
        size: 13,
        color: active ? '#fbf7ee' : p.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const zone = this.add.zone(0, 0, elemPillW, 30).setInteractive({ useHandCursor: true })
      zone.on('pointerover', () => {
        if (!active) drawBtn(true)
      })
      zone.on('pointerout', () => {
        if (!active) drawBtn(false)
      })
      zone.on('pointerdown', () => {
        if (!active) {
          SoundFX.stamp(0.35)
          onSelectElement(elem)
        }
      })

      btn.add([bg, txt, zone])
      parent.add(btn)
    })

    // ===== 2. 基础状态精解卡（y = 42 .. 252，高 210px） =====
    const topH = 210
    const topCard = this.add.container(0, Math.round(42 + topH / 2))

    const topBg = this.add.graphics()
    topBg.fillStyle(0xfcf9f2, 0.98)
    topBg.fillRoundedRect(-width / 2, -topH / 2, width, topH, 6)
    // 顶部矿物淡染题头带
    topBg.fillStyle(pal.fill, 0.72)
    topBg.fillRoundedRect(-width / 2, -topH / 2, width, 50, { tl: 6, tr: 6, bl: 0, br: 0 })
    topBg.lineStyle(1, pal.border, 0.35)
    topBg.lineBetween(-width / 2, -topH / 2 + 50, width / 2, -topH / 2 + 50)
    // 外边框与左侧矿物竖条
    topBg.lineStyle(1.3, pal.border, 0.75)
    topBg.strokeRoundedRect(-width / 2, -topH / 2, width, topH, 6)
    topBg.fillStyle(pal.color, 0.95)
    topBg.fillRoundedRect(-width / 2, -topH / 2, 4, topH, { tl: 6, bl: 6, tr: 0, br: 0 })

    // 题头印章
    const stampX = Math.round(-width / 2 + 16)
    topBg.fillStyle(pal.color, 0.96)
    topBg.fillRoundedRect(stampX, -topH / 2 + 9, 32, 32, 4)
    topBg.lineStyle(1, 0xf8f3e6, 0.7)
    topBg.strokeRoundedRect(stampX + 2.5, -topH / 2 + 11.5, 27, 27, 2.5)
    topCard.add(topBg)

    const headY = Math.round(-topH / 2 + 25)
    const sealTxt = inkText(this, stampX + 16, headY, detail.status.char, {
      size: 17,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const titleTxt = inkText(this, stampX + 44, headY, detail.status.name, {
      size: 17,
      variant: 'calligraphy',
      color: pal.hex,
      bold: true,
      originX: 0,
      originY: 0.5
    })

    // 代表五虎名将快捷跳转钮（跨馆直达【聚贤武将】）
    const genInfo = ELEMENT_GENERAL_MAP[detail.element]
    const heroId = ELEMENT_HERO_ID_MAP[detail.element]
    const genBtnLeft = Math.round(stampX + 44 + titleTxt.width + 12)
    const genTxt = inkText(this, genBtnLeft + 8, headY, `五虎 · ${genInfo.name} ▸`, {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const genW = Math.round(genTxt.width + 16)
    const genBg = this.add.graphics()
    const drawGenBtn = (hovered: boolean) => {
      genBg.clear()
      genBg.fillStyle(hovered ? InkColor.cinnabar : 0xfcf9f2, 0.98)
      genBg.fillRoundedRect(genBtnLeft, headY - 11, genW, 22, 4)
      genBg.lineStyle(1, InkColor.cinnabar, 0.78)
      genBg.strokeRoundedRect(genBtnLeft, headY - 11, genW, 22, 4)
    }
    drawGenBtn(false)
    const genZone = this.add
      .zone(Math.round(genBtnLeft + genW / 2), headY, genW + 4, 26)
      .setInteractive({ useHandCursor: true })
    genZone.on('pointerover', () => {
      drawGenBtn(true)
      genTxt.setColor('#fbf7ee')
    })
    genZone.on('pointerout', () => {
      drawGenBtn(false)
      genTxt.setColor(InkText.cinnabar)
    })
    genZone.on('pointerdown', () => {
      SoundFX.stamp(0.28)
      this.scene.start('HeroListScene', { heroId, returnScene: 'MechanicsScene' })
    })
    topCard.add([genBg, genTxt, genZone])

    // 右侧动态测量双徽标（附着时长 + 专克属性，从右向左排布绝不碰撞）
    const durTxt = inkText(this, Math.round(width / 2 - 22), headY, `附着 ${detail.status.duration}`, {
      size: 12,
      color: '#383228',
      bold: true,
      originX: 1,
      originY: 0.5
    })
    const durW = Math.round(durTxt.width + 16)
    const durLeft = Math.round(width / 2 - 14 - durW)

    const targetRight = durLeft - 8
    const targetTxt = inkText(
      this,
      targetRight - 8,
      headY,
      OVERVIEW_COUNTER_MAP[detail.element].counter,
      {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 1,
        originY: 0.5
      }
    )
    const targetW = Math.round(targetTxt.width + 16)
    const targetLeft = targetRight - targetW

    const pillG = this.add.graphics()
    pillG.fillStyle(0xfcf9f2, 0.96)
    pillG.fillRoundedRect(durLeft, headY - 11, durW, 22, 4)
    pillG.lineStyle(1, InkColor.inkFaint, 0.45)
    pillG.strokeRoundedRect(durLeft, headY - 11, durW, 22, 4)

    pillG.fillStyle(0xfcf9f2, 0.98)
    pillG.fillRoundedRect(targetLeft, headY - 11, targetW, 22, 4)
    pillG.lineStyle(1.1, pal.border, 0.68)
    pillG.strokeRoundedRect(targetLeft, headY - 11, targetW, 22, 4)
    topCard.add([pillG, sealTxt, titleTxt, durTxt, targetTxt])

    // 三条核心机制细节（13px 高清正文 + 自动换行步进）
    let detailY = Math.round(-topH / 2 + 60)
    const detailLeft = Math.round(-width / 2 + 20)
    const detailWrapW = width - 48
    detail.status.details.forEach((line) => {
      const dot = inkText(this, detailLeft, detailY, '◆', {
        size: 12,
        color: pal.hex,
        bold: true,
        originX: 0,
        originY: 0
      })
      const txt = inkText(this, detailLeft + 16, detailY, line, {
        size: 13,
        color: '#1f1b16',
        bold: false,
        wrapWidth: detailWrapW,
        lineSpacing: 2,
        originX: 0,
        originY: 0
      })
      topCard.add([dot, txt])
      detailY += Math.round(txt.height + 5)
    })

    // 底部职能边界铁律条
    const ruleH = 40
    const ruleY = Math.round(topH / 2 - ruleH / 2 - 10)
    const ruleBg = this.add.graphics()
    ruleBg.fillStyle(0xf1ece0, 0.96)
    ruleBg.fillRoundedRect(-width / 2 + 14, ruleY - ruleH / 2, width - 28, ruleH, 4)
    ruleBg.lineStyle(1, InkColor.cinnabar, 0.42)
    ruleBg.strokeRoundedRect(-width / 2 + 14, ruleY - ruleH / 2, width - 28, ruleH, 4)

    const ruleTxt = inkText(
      this,
      Math.round(-width / 2 + 24),
      ruleY,
      `职能铁律：${detail.status.rules.join(' ｜ ')}`,
      {
        size: 12,
        color: InkText.cinnabar,
        bold: true,
        wrapWidth: width - 52,
        lineSpacing: 2,
        originX: 0,
        originY: 0.5
      }
    )
    topCard.add([ruleBg, ruleTxt])
    parent.add(topCard)

    // ===== 3. 双向相生化学连锁并排对照卡（y = 264 .. 564） =====
    const secY = 274
    const secTitle = inkText(this, Math.round(-width / 2 + 2), secY, '双向相生化学连锁', {
      size: 14,
      color: InkText.strong,
      bold: true,
      originX: 0,
      originY: 0.5
    })
    const secNote = inkText(
      this,
      Math.round(width / 2 - 2),
      secY,
      '双向无序触发 · 1.5s ICD · 取双将高攻 + 25% 协同',
      {
        size: 12,
        color: InkText.faint,
        originX: 1,
        originY: 0.5
      }
    )
    parent.add([secTitle, secNote])

    const rxTopY = 292
    const rxH = 272
    const rxGap = 16
    const rxW = Math.floor((width - rxGap) / 2) // 354px

    const pairConfigs = [
      {
        x: Math.round(-width / 2 + rxW / 2),
        roleLabel: '生我 · 承前',
        relLabel: detail.generatedBy.relationLabel,
        partnerElement: detail.generatedBy.partnerElement,
        reaction: detail.generatedBy.reaction,
        accentPal: WUXING_PALETTE[detail.generatedBy.partnerElement]
      },
      {
        x: Math.round(width / 2 - rxW / 2),
        roleLabel: '我生 · 启后',
        relLabel: detail.generates.relationLabel,
        partnerElement: detail.generates.partnerElement,
        reaction: detail.generates.reaction,
        accentPal: pal
      }
    ]

    pairConfigs.forEach((cfg) => {
      const rxCard = this.add.container(cfg.x, Math.round(rxTopY + rxH / 2))
      const rxPal = cfg.accentPal
      const partnerPal = WUXING_PALETTE[cfg.partnerElement]
      const partnerStatus = ELEMENT_STATUS_LIST.find((e) => e.element === cfg.partnerElement)!

      const bg = this.add.graphics()
      bg.fillStyle(0xfcf9f2, 0.98)
      bg.fillRoundedRect(-rxW / 2, -rxH / 2, rxW, rxH, 6)
      bg.lineStyle(1.3, rxPal.border, 0.65)
      bg.strokeRoundedRect(-rxW / 2, -rxH / 2, rxW, rxH, 6)
      // 顶部 3.5px 矿物横条
      bg.fillStyle(rxPal.color, 0.94)
      bg.fillRoundedRect(-rxW / 2, -rxH / 2, rxW, 4, { tl: 6, tr: 6, bl: 0, br: 0 })
      rxCard.add(bg)

      const padX = 16
      const leftEdge = Math.round(-rxW / 2 + padX)
      const innerW = rxW - padX * 2

      // 顶部栏：关系徽标 + 右侧一键跳转搭档按钮
      const topRowY = Math.round(-rxH / 2 + 24)
      const roleTxt = inkText(this, leftEdge + 8, topRowY, `${cfg.roleLabel} · ${cfg.relLabel}`, {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const roleW = Math.round(roleTxt.width + 16)
      const roleBg = this.add.graphics()
      roleBg.fillStyle(rxPal.color, 0.94)
      roleBg.fillRoundedRect(leftEdge, topRowY - 11, roleW, 22, 4)

      // 跳转搭档法印按钮
      const jumpTxt = inkText(
        this,
        Math.round(rxW / 2 - padX - 8),
        topRowY,
        `查${partnerPal.char}·${partnerStatus.char} ▸`,
        {
          size: 12,
          color: partnerPal.hex,
          bold: true,
          originX: 1,
          originY: 0.5
        }
      )
      const jumpW = Math.round(jumpTxt.width + 16)
      const jumpLeft = Math.round(rxW / 2 - padX - jumpW)
      const jumpBg = this.add.graphics()
      const drawJump = (hovered: boolean) => {
        jumpBg.clear()
        jumpBg.fillStyle(hovered ? partnerPal.fill : 0xf7f2e7, 0.95)
        jumpBg.fillRoundedRect(jumpLeft, topRowY - 11, jumpW, 22, 4)
        jumpBg.lineStyle(1, partnerPal.border, hovered ? 0.95 : 0.55)
        jumpBg.strokeRoundedRect(jumpLeft, topRowY - 11, jumpW, 22, 4)
      }
      drawJump(false)
      const jumpZone = this.add
        .zone(Math.round(jumpLeft + jumpW / 2), topRowY, jumpW + 4, 26)
        .setInteractive({ useHandCursor: true })
      jumpZone.on('pointerover', () => drawJump(true))
      jumpZone.on('pointerout', () => drawJump(false))
      jumpZone.on('pointerdown', () => {
        SoundFX.stamp(0.35)
        onSelectElement(cfg.partnerElement)
      })
      rxCard.add([roleBg, roleTxt, jumpBg, jumpTxt, jumpZone])

      // 反应名称（书法标题，结论清晰）
      const rxNameTxt = inkText(this, leftEdge, Math.round(-rxH / 2 + 56), cfg.reaction.name, {
        size: 16,
        variant: 'calligraphy',
        color: rxPal.hex,
        bold: true,
        originX: 0,
        originY: 0.5
      })

      // 结论前置：2 枚高对比核心数值徽标（彻底消除 summary 语义重复与底部重复 1.5s ICD 条）
      const chipRowY = Math.round(-rxH / 2 + 86)
      const chips = REACTION_EFFECT_CHIPS[cfg.reaction.id] ?? [cfg.reaction.type]
      const chipG = this.add.graphics()
      let chipCursor = leftEdge
      const chipNodes: Phaser.GameObjects.GameObject[] = [rxNameTxt, chipG]

      chips.forEach((chipLabel) => {
        const cTxt = inkText(this, chipCursor + 9, chipRowY, `◆ ${chipLabel}`, {
          size: 12,
          color: rxPal.hex,
          bold: true,
          originX: 0,
          originY: 0.5
        })
        const cW = Math.round(cTxt.width + 18)
        chipG.fillStyle(rxPal.fill, 0.94)
        chipG.fillRoundedRect(chipCursor, chipRowY - 12, cW, 24, 4)
        chipG.lineStyle(1, rxPal.border, 0.58)
        chipG.strokeRoundedRect(chipCursor, chipRowY - 12, cW, 24, 4)
        chipNodes.push(cTxt)
        chipCursor += cW + 8
      })

      const divY = Math.round(-rxH / 2 + 110)
      const divG = this.add.graphics()
      divG.lineStyle(1, InkColor.inkFaint, 0.24)
      divG.lineBetween(leftEdge, divY, Math.round(rxW / 2 - padX), divY)
      chipNodes.push(divG)
      rxCard.add(chipNodes)

      // 核心机制要点（过滤掉与上方标题栏重复的套话，13px 高清正文字体 + 充裕留白）
      const coreDetails = cfg.reaction.details.filter(
        (line) => !/^(相生共鸣|清场利器|终极控场)：/.test(line)
      )
      const maxBottomY = Math.round(rxH / 2 - 12)
      let curY = divY + 12
      coreDetails.forEach((dLine) => {
        if (curY + 22 >= maxBottomY) return
        const dot = inkText(this, leftEdge, curY, '●', {
          size: 12,
          color: rxPal.hex,
          bold: true,
          originX: 0,
          originY: 0
        })
        const dTxt = inkText(this, leftEdge + 15, curY, dLine, {
          size: 13,
          color: '#1f1b16',
          bold: false,
          wrapWidth: innerW - 15,
          lineSpacing: 3,
          originX: 0,
          originY: 0
        })
        rxCard.add([dot, dTxt])
        curY += Math.round(dTxt.height + 9)
      })

      parent.add(rxCard)
    })
  }

  // ==================== 二、乾坤算法（公式链 + 六因子矩阵 + 交互推演台 + 铁律） ====================

  private renderDamageTab(): void {
    const contentW = 1148
    this.pipelineCardHighlighters.clear()
    this.highlightedPipelineId = null

    // ===== 1. 顶部四乘区端到端总公式链（y = 0 .. 52，悬停/点按联动高亮对应因子卡） =====
    this.renderFormulaChainBanner(contentW, 26)

    // ===== 2. 六大核心结算因子速查卡（y = 62 .. 316，瘦身版 3×2：1 公式 + 1 句核心策略） =====
    this.renderPipelineCardsGrid(contentW, 62)

    // ===== 3. 视觉主角：交互式「四乘区对照实验室」（y = 326 .. 504，高 178px） =====
    this.renderInteractiveCalcPanel(contentW, 326)

    // ===== 4. 两大第一性原理数值铁律（y = 514 .. 564，高 50px） =====
    this.renderIronRulesBar(contentW, 514)
  }

  private setHighlightedPipelineCard(cardId: string | null): void {
    this.highlightedPipelineId = cardId
    this.pipelineCardHighlighters.forEach((redraw, id) => {
      redraw(cardId === id)
    })
  }

  /**
   * 顶部可视化公式链（六大乘区可交互节点联动下方因子卡 + 最终落地结果）
   */
  private renderFormulaChainBanner(contentW: number, centerY: number): void {
    const h = 52
    const container = this.add.container(0, centerY)

    const bg = this.add.graphics()
    bg.fillStyle(0xfcf9f2, 0.98)
    bg.fillRoundedRect(-contentW / 2, -h / 2, contentW, h, 6)
    bg.lineStyle(1.3, InkColor.inkFaint, 0.48)
    bg.strokeRoundedRect(-contentW / 2, -h / 2, contentW, h, 6)
    bg.fillStyle(InkColor.cinnabar, 0.95)
    bg.fillRoundedRect(-contentW / 2, -h / 2, 4, h, { tl: 6, bl: 6, tr: 0, br: 0 })

    const sealLeft = Math.round(-contentW / 2 + 16)
    bg.fillStyle(InkColor.cinnabar, 0.95)
    bg.fillRoundedRect(sealLeft, -14, 44, 28, 4)
    bg.lineStyle(1, 0xf8f3e6, 0.7)
    bg.strokeRoundedRect(sealLeft + 2.5, -11.5, 39, 23, 2.5)
    container.add(bg)

    const sealTxt = inkText(this, sealLeft + 22, 0, '总式', {
      size: 13,
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    container.add(sealTxt)

    const nodes: Array<{
      id?: string
      label: string
      fill: number
      border: number
      hex: string
      solid?: boolean
    }> = [
      { id: 'base', label: '① 基础基数', fill: 0xf2ebd8, border: 0x8f6b18, hex: '#78520e' },
      { id: 'atk_boost', label: '② (1+∑攻击)', fill: 0xf4e8e3, border: 0xa33229, hex: '#992b22' },
      { id: 'dmg_inc', label: '③ (1+∑增伤)', fill: 0xe7efe2, border: 0x3b6b38, hex: '#2c5929' },
      { id: 'vuln', label: '④ (1+∑易伤)', fill: 0xede7f0, border: 0x6b4c7a, hex: '#4f3566' },
      { id: 'crit', label: '⑤ 实际暴伤', fill: 0xf2e7d8, border: 0x9c6222, hex: '#784812' },
      { id: 'def_mit', label: '⑥ (1-护甲减免)', fill: 0xe4edf1, border: 0x295b7a, hex: '#1d4663' },
      { label: '最终伤害', fill: InkColor.cinnabar, border: InkColor.cinnabar, hex: '#fbf7ee', solid: true }
    ]

    let cursorX = sealLeft + 58
    nodes.forEach((n, idx) => {
      const txt = inkText(this, 0, 0, n.label, {
        size: 12,
        color: n.hex,
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const pillW = Math.round(txt.width + 16)
      const pillCx = Math.round(cursorX + pillW / 2)
      const pillBox = this.add.container(pillCx, 0)
      const pG = this.add.graphics()

      const drawNode = (hovered: boolean) => {
        pG.clear()
        pG.fillStyle(n.fill, n.solid ? 0.96 : hovered ? 1.0 : 0.94)
        pG.fillRoundedRect(-pillW / 2, -13, pillW, 26, 4)
        pG.lineStyle(
          n.solid ? 1.3 : hovered ? 1.8 : 1.1,
          hovered && !n.solid ? InkColor.cinnabar : n.border,
          n.solid || hovered ? 1 : 0.72
        )
        pG.strokeRoundedRect(-pillW / 2, -13, pillW, 26, 4)
      }
      drawNode(false)
      pillBox.add([pG, txt])

      if (n.id) {
        const hit = this.add.zone(0, 0, pillW, 26).setInteractive({ useHandCursor: true })
        hit.on('pointerover', () => {
          drawNode(true)
          this.setHighlightedPipelineCard(n.id!)
        })
        hit.on('pointerout', () => {
          drawNode(false)
          if (this.highlightedPipelineId === n.id) {
            this.setHighlightedPipelineCard(null)
          }
        })
        hit.on('pointerdown', () => {
          SoundFX.bowSnap(0.18)
          const next = this.highlightedPipelineId === n.id ? null : n.id!
          this.setHighlightedPipelineCard(next)
        })
        pillBox.add(hit)
      }

      container.add(pillBox)
      cursorX += pillW

      if (idx < nodes.length - 1) {
        const op = idx === nodes.length - 2 ? '=' : '×'
        const opTxt = inkText(this, Math.round(cursorX + 9), 0, op, {
          size: 13,
          color: '#383228',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        container.add(opTxt)
        cursorX += 18
      }
    })

    const lawTxt = inkText(this, Math.round(contentW / 2 - 16), 0, '区内加算 · 区间乘算 · 悬停定位', {
      size: 12,
      color: InkText.cinnabar,
      bold: true,
      originX: 1,
      originY: 0.5
    })
    container.add(lawTxt)

    this.bodyContainer.add(container)
  }

  /**
   * 3×2 六大核心结算因子精炼卡（瘦身至 122px：1 条公式 + 1 句实战要点，腾出黄金版面给交互实验室）
   */
  private renderPipelineCardsGrid(contentW: number, startY: number): void {
    const cols = 3
    const colGap = 16
    const rowGap = 10
    const colW = Math.floor((contentW - colGap * (cols - 1)) / cols) // 372px
    const rowH = 122

    DAMAGE_PIPELINE_CARDS.forEach((card, index) => {
      const col = index % cols
      const row = Math.floor(index / cols)
      const cx = Math.round(-contentW / 2 + col * (colW + colGap) + colW / 2)
      const cy = Math.round(startY + row * (rowH + rowGap) + rowH / 2)

      const style = PIPELINE_STYLE_MAP[card.id] ?? {
        color: card.color,
        hex: card.textColor,
        fill: 0xf1ece0,
        badge: card.stepBadge,
        shortTitle: card.title,
        shortPanel: card.panelLabel,
        displayFormula: card.formula,
        tacticOneLiner: card.points[0]?.replace(/^[●•◆]\s*/, '') ?? ''
      }

      const cardBox = this.add.container(cx, cy)
      const bg = this.add.graphics()

      const padX = 12
      const leftX = Math.round(-colW / 2 + padX)
      const rightX = Math.round(colW / 2 - padX)
      const innerW = colW - padX * 2
      const row1Y = Math.round(-rowH / 2 + 20)
      const formTopY = Math.round(-rowH / 2 + 36)
      const formH = 38

      const stepTxt = inkText(this, leftX + 7, row1Y, style.badge, {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const stepW = Math.round(stepTxt.width + 14)

      const titleTxt = inkText(this, leftX + stepW + 8, row1Y, style.shortTitle, {
        size: 14,
        color: '#1f1b16',
        bold: true,
        originX: 0,
        originY: 0.5
      })

      const panelTxt = inkText(this, rightX - 7, row1Y, style.shortPanel, {
        size: 12,
        color: style.hex,
        bold: true,
        originX: 1,
        originY: 0.5
      })
      const panelW = Math.round(panelTxt.width + 14)

      const drawCard = (highlighted: boolean) => {
        bg.clear()
        if (highlighted) {
          bg.fillStyle(0xc9a342, 0.24)
          bg.fillRoundedRect(-colW / 2 - 3, -rowH / 2 - 3, colW + 6, rowH + 6, 8)
        }
        bg.fillStyle(highlighted ? 0xfffdf8 : 0xfcf9f2, 0.98)
        bg.fillRoundedRect(-colW / 2, -rowH / 2, colW, rowH, 6)
        bg.lineStyle(
          highlighted ? 2.2 : 1.2,
          highlighted ? InkColor.cinnabar : style.color,
          highlighted ? 0.98 : 0.55
        )
        bg.strokeRoundedRect(-colW / 2, -rowH / 2, colW, rowH, 6)
        bg.fillStyle(highlighted ? InkColor.cinnabar : style.color, 0.95)
        bg.fillRoundedRect(-colW / 2, -rowH / 2, colW, 4, { tl: 6, tr: 6, bl: 0, br: 0 })

        bg.fillStyle(style.color, 0.95)
        bg.fillRoundedRect(leftX, row1Y - 11, stepW, 22, 4)

        bg.fillStyle(style.fill, 0.96)
        bg.fillRoundedRect(rightX - panelW, row1Y - 10, panelW, 20, 3)

        bg.fillStyle(0xf1ece0, 0.96)
        bg.fillRoundedRect(leftX, formTopY, innerW, formH, 4)
        bg.lineStyle(0.9, style.color, 0.38)
        bg.strokeRoundedRect(leftX, formTopY, innerW, formH, 4)
      }
      drawCard(false)
      this.pipelineCardHighlighters.set(card.id, drawCard)

      const formTxt = inkText(
        this,
        leftX + 8,
        Math.round(formTopY + formH / 2),
        style.displayFormula,
        {
          size: 12,
          color: style.hex,
          bold: true,
          wrapWidth: innerW - 16,
          lineSpacing: 2,
          originX: 0,
          originY: 0.5
        }
      )

      const tipY = Math.round(formTopY + formH + 9)
      const dotTxt = inkText(this, leftX + 2, tipY, '●', {
        size: 12,
        color: style.hex,
        bold: true,
        originX: 0,
        originY: 0
      })
      const ptTxt = inkText(this, leftX + 16, tipY, style.tacticOneLiner, {
        size: 12,
        color: '#1f1b16',
        bold: false,
        wrapWidth: innerW - 18,
        lineSpacing: 2,
        originX: 0,
        originY: 0
      })

      cardBox.add([bg, stepTxt, titleTxt, panelTxt, formTxt, dotTxt, ptTxt])
      this.bodyContainer.add(cardBox)
    })
  }

  /**
   * 视觉主角：【四乘区对照实验室】（高 178px）
   * 支持 3 种一键对照模式：自由勾切 ｜ 对照A：单堆攻击 +120% ｜ 对照B：四区各 +30%（同总量直观对比乘算红利）
   * 并联动 3 种护甲情景（未破甲 / 金·裂破甲 / 真伤直穿）
   */
  private renderInteractiveCalcPanel(contentW: number, startY: number): void {
    const h = 178
    const container = this.add.container(0, Math.round(startY + h / 2))

    const bg = this.add.graphics()
    bg.fillStyle(0xfcf9f2, 0.98)
    bg.fillRoundedRect(-contentW / 2, -h / 2, contentW, h, 6)
    bg.lineStyle(1.5, 0x9c7b38, 0.72)
    bg.strokeRoundedRect(-contentW / 2, -h / 2, contentW, h, 6)
    bg.fillStyle(0x8f6b18, 0.96)
    bg.fillRoundedRect(-contentW / 2, -h / 2, 4, h, { tl: 6, bl: 6, tr: 0, br: 0 })

    // 顶部细分隔线（区分顶部控制条与中间推演区）
    bg.lineStyle(1, InkColor.inkFaint, 0.18)
    bg.lineBetween(-contentW / 2 + 16, -48, contentW / 2 - 16, -48)

    const headY = -68
    const sealLeft = Math.round(-contentW / 2 + 16)
    bg.fillStyle(0x8f6b18, 0.95)
    bg.fillRoundedRect(sealLeft, headY - 12, 24, 24, 3)
    container.add(bg)

    const sealTxt = inkText(this, sealLeft + 12, headY, '演', {
      size: 13,
      variant: 'calligraphy',
      color: '#fbf7ee',
      bold: true,
      originX: 0.5,
      originY: 0.5
    })
    const titleTxt = inkText(this, sealLeft + 32, headY, '四乘区对照实验室', {
      size: 14,
      color: '#1f1b16',
      bold: true,
      originX: 0,
      originY: 0.5
    })
    container.add([sealTxt, titleTxt])

    // 动态区域容器（含 Row 2 上下文控制/对照说明 + Row 3 四步推演流 + Row 4 底部洞察结论）
    const dynamicContainer = this.add.container(0, 0)
    container.add(dynamicContainer)

    // 3 枚推演预设按钮
    const presetDefs: Array<{ key: CalcPreset; label: string; accent: number }> = [
      { key: 'custom', label: '自由勾切', accent: 0x2f2a22 },
      { key: 'stack_atk', label: '对照A · 单堆攻+120%', accent: 0xa33229 },
      { key: 'balanced_4', label: '对照B · 四区各+30%', accent: 0x3b6b38 }
    ]

    const presetButtons: Array<{
      key: CalcPreset
      accent: number
      bg: Phaser.GameObjects.Graphics
      txt: Phaser.GameObjects.Text
      w: number
    }> = []

    const scenarioButtons: Array<{
      key: CalcScenario
      bg: Phaser.GameObjects.Graphics
      txt: Phaser.GameObjects.Text
      w: number
    }> = []

    const renderCalcStages = () => {
      dynamicContainer.removeAll(true)

      // 刷新预设按钮态
      presetButtons.forEach((btn) => {
        const active = btn.key === this.calcPreset
        btn.bg.clear()
        if (active) {
          btn.bg.fillStyle(btn.accent, 0.96)
          btn.bg.fillRoundedRect(-btn.w / 2, -12, btn.w, 24, 4)
          btn.txt.setColor('#fbf7ee')
        } else {
          btn.bg.fillStyle(0xf1ece0, 0.96)
          btn.bg.fillRoundedRect(-btn.w / 2, -12, btn.w, 24, 4)
          btn.bg.lineStyle(1, btn.accent, 0.48)
          btn.bg.strokeRoundedRect(-btn.w / 2, -12, btn.w, 24, 4)
          btn.txt.setColor('#383228')
        }
      })

      // 刷新防御情景按钮态
      scenarioButtons.forEach((btn) => {
        const active = btn.key === this.calcScenario
        btn.bg.clear()
        if (active) {
          btn.bg.fillStyle(InkColor.cinnabar, 0.96)
          btn.bg.fillRoundedRect(-btn.w / 2, -12, btn.w, 24, 4)
          btn.txt.setColor('#fbf7ee')
        } else {
          btn.bg.fillStyle(0xf1ece0, 0.96)
          btn.bg.fillRoundedRect(-btn.w / 2, -12, btn.w, 24, 4)
          btn.bg.lineStyle(1, InkColor.inkFaint, 0.45)
          btn.bg.strokeRoundedRect(-btn.w / 2, -12, btn.w, 24, 4)
          btn.txt.setColor('#383228')
        }
      })

      // ===== Row 2（y = -30）：按预设模式渲染上下文控制栏或同总量对照横幅 =====
      const row2Y = -30
      const innerLeft = Math.round(-contentW / 2 + 16)
      const innerRight = Math.round(contentW / 2 - 16)

      if (this.calcPreset === 'custom') {
        const baseNote = inkText(this, innerLeft, row2Y, '基准：攻120×1.5倍 · 攻+20%  ｜  点选叠加乘区：', {
          size: 12,
          color: '#383228',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        dynamicContainer.add(baseNote)

        const buffDefs: Array<{
          label: string
          accent: number
          getState: () => boolean
          toggle: () => void
        }> = [
          {
            label: '阵脉+35%',
            accent: 0x3b6b38,
            getState: () => this.calcBuffVein,
            toggle: () => {
              this.calcBuffVein = !this.calcBuffVein
            }
          },
          {
            label: '瘫痪+50%',
            accent: 0x6b4c7a,
            getState: () => this.calcBuffVuln,
            toggle: () => {
              this.calcBuffVuln = !this.calcBuffVuln
            }
          },
          {
            label: '暴击+50%',
            accent: 0x9c6222,
            getState: () => this.calcBuffCrit,
            toggle: () => {
              this.calcBuffCrit = !this.calcBuffCrit
            }
          }
        ]

        let buffCursor = Math.round(baseNote.x + baseNote.width + 8)
        buffDefs.forEach((bd) => {
          const on = bd.getState()
          const bW = 92
          const bCx = Math.round(buffCursor + bW / 2)
          const bBox = this.add.container(bCx, row2Y)
          const bG = this.add.graphics()
          if (on) {
            bG.fillStyle(bd.accent, 0.94)
            bG.fillRoundedRect(-bW / 2, -12, bW, 24, 4)
          } else {
            bG.fillStyle(0xf1ece0, 0.96)
            bG.fillRoundedRect(-bW / 2, -12, bW, 24, 4)
            bG.lineStyle(1, bd.accent, 0.45)
            bG.strokeRoundedRect(-bW / 2, -12, bW, 24, 4)
          }
          const bTxt = inkText(this, 0, 0, `${on ? '✓' : '○'} ${bd.label}`, {
            size: 12,
            color: on ? '#fbf7ee' : '#484236',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
          const hit = this.add.zone(0, 0, bW, 24).setInteractive({ useHandCursor: true })
          hit.on('pointerdown', () => {
            SoundFX.bowSnap(0.22)
            bd.toggle()
            renderCalcStages()
          })
          bBox.add([bG, bTxt, hit])
          dynamicContainer.add(bBox)
          buffCursor += bW + 8
        })

        const tipRight = inkText(this, innerRight, row2Y, '点上方「对照A / 对照B」验证同总量四区乘算红利 ▸', {
          size: 12,
          color: '#78520e',
          bold: true,
          originX: 1,
          originY: 0.5
        })
        dynamicContainer.add(tipRight)
      } else {
        const isBalanced = this.calcPreset === 'balanced_4'
        const accentColor = isBalanced ? 0x3b6b38 : 0xa33229
        const fillCol = isBalanced ? 0xe7efe2 : 0xf4e8e3
        const bannerW = innerRight - innerLeft
        const bannerBg = this.add.graphics()
        bannerBg.fillStyle(fillCol, 0.95)
        bannerBg.fillRoundedRect(innerLeft, row2Y - 13, bannerW, 26, 4)
        bannerBg.lineStyle(1, accentColor, 0.55)
        bannerBg.strokeRoundedRect(innerLeft, row2Y - 13, bannerW, 26, 4)
        dynamicContainer.add(bannerBg)

        const bannerCopy = isBalanced
          ? '对照B（总预算 +120% 均分四乘区各 +30%）：1.30 × 1.30 × 1.30 × 1.30 = 2.86×  ｜  比单堆攻击多打 +30% 真实伤害！'
          : '对照A（总预算 +120% 全堆攻击区）：(1 + 120%) × 1 × 1 × 1 = 2.20×  ｜  同区加算严重稀释，比四区均衡少打 23%'

        const bannerTxt = inkText(this, innerLeft + 10, row2Y, bannerCopy, {
          size: 12,
          color: isBalanced ? '#234a20' : '#8a231c',
          bold: true,
          originX: 0,
          originY: 0.5
        })
        dynamicContainer.add(bannerTxt)

        // 右侧一键切换对照快捷钮
        const flipLabel = isBalanced ? '切回对照A对比 ▸' : '切至对照B对比 ▸'
        const flipTxt = inkText(this, innerRight - 10, row2Y, flipLabel, {
          size: 12,
          color: '#fbf7ee',
          bold: true,
          originX: 1,
          originY: 0.5
        })
        const flipW = Math.round(flipTxt.width + 16)
        const flipLeft = Math.round(innerRight - 2 - flipW)
        const flipBg = this.add.graphics()
        flipBg.fillStyle(isBalanced ? 0xa33229 : 0x3b6b38, 0.94)
        flipBg.fillRoundedRect(flipLeft, row2Y - 10, flipW, 20, 3)
        const flipHit = this.add
          .zone(Math.round(flipLeft + flipW / 2), row2Y, flipW, 22)
          .setInteractive({ useHandCursor: true })
        flipHit.on('pointerdown', () => {
          SoundFX.stamp(0.32)
          this.calcPreset = isBalanced ? 'stack_atk' : 'balanced_4'
          renderCalcStages()
        })
        dynamicContainer.add([flipBg, flipTxt, flipHit])
      }

      // ===== 数值实时计算 =====
      const sc = CALC_SCENARIOS.find((s) => s.key === this.calcScenario) ?? CALC_SCENARIOS[0]
      const baseVal = 180
      let atkMult = 1.2
      let veinMult = this.calcBuffVein ? 1.35 : 1.0
      let vulnMult = this.calcBuffVuln ? 1.5 : 1.0
      let critMult = this.calcBuffCrit ? 1.5 : 1.0

      if (this.calcPreset === 'stack_atk') {
        atkMult = 2.2
        veinMult = 1.0
        vulnMult = 1.0
        critMult = 1.0
      } else if (this.calcPreset === 'balanced_4') {
        atkMult = 1.3
        veinMult = 1.3
        vulnMult = 1.3
        critMult = 1.3
      }

      const totalMult = atkMult * veinMult * vulnMult * critMult
      const rawDmg = baseVal * totalMult

      const mitRatio = sc.isTrueDmg ? 0 : sc.effDef / (sc.effDef + 200)
      const takeRatio = 1 - mitRatio
      const finalDmg = Math.max(1, Math.round(rawDmg * takeRatio))

      let resultDeltaStr = ''
      if (this.calcPreset === 'custom') {
        const baselineDmg = Math.round(180 * 1.2 * (200 / 300)) // 144 伤
        const vsBasePct = Math.round(((finalDmg - baselineDmg) / baselineDmg) * 100)
        resultDeltaStr = vsBasePct > 0 ? `+${vsBasePct}% vs 基准` : '基准伤害'
      } else if (this.calcPreset === 'stack_atk') {
        const balancedDmg = Math.max(1, Math.round(180 * 1.3 ** 4 * takeRatio))
        const diffPct = Math.round(((finalDmg - balancedDmg) / balancedDmg) * 100)
        resultDeltaStr = `较四区均衡 ${diffPct}%`
      } else {
        const stackDmg = Math.max(1, Math.round(180 * 2.2 * takeRatio))
        const gainPct = Math.round(((finalDmg - stackDmg) / stackDmg) * 100)
        resultDeltaStr = `胜单堆攻击 +${gainPct}%`
      }

      const stage3Expr = sc.isTrueDmg
        ? '防御减免 0% → 承伤 100%'
        : `减免 ${(mitRatio * 100).toFixed(1)}% → 承伤 ${(takeRatio * 100).toFixed(1)}%`

      // ===== Row 3（y = +19）：四步端到端推演流（高 62px） =====
      const stageY = 19
      const trayW = contentW - 32
      const trayH = 62
      const trayBg = this.add.graphics()
      trayBg.fillStyle(0xf1ece0, 0.94)
      trayBg.fillRoundedRect(-trayW / 2, stageY - trayH / 2, trayW, trayH, 5)
      trayBg.lineStyle(1, 0x9c8c72, 0.45)
      trayBg.strokeRoundedRect(-trayW / 2, stageY - trayH / 2, trayW, trayH, 5)
      dynamicContainer.add(trayBg)

      const boxes: Array<{
        w: number
        title: string
        expr: string
        color: string
        highlight?: boolean
        subExpr?: string
      }> = [
        { w: 164, title: '① 基础基数', expr: '120 × 1.5 = 180', color: '#78520e' },
        {
          w: 364,
          title: `② 四乘区连乘（合乘 ${totalMult.toFixed(2)}×）`,
          expr: `180×${atkMult.toFixed(2)}×${veinMult.toFixed(2)}×${vulnMult.toFixed(2)}×${critMult.toFixed(2)} = ${rawDmg.toFixed(1)}`,
          color: this.calcPreset === 'stack_atk' ? '#992b22' : '#2c5929'
        },
        { w: 280, title: sc.defLabel, expr: stage3Expr, color: sc.stage3Color },
        {
          w: 214,
          title: `${sc.resultLabel} · ${resultDeltaStr}`,
          expr: `${finalDmg} 伤`,
          color: '#fbf7ee',
          highlight: true
        }
      ]

      const arrowW = 22
      const totalBoxesW = boxes.reduce((acc, b) => acc + b.w, 0) + arrowW * (boxes.length - 1)
      let xCur = Math.round(-totalBoxesW / 2)

      boxes.forEach((b, idx) => {
        const bx = Math.round(xCur + b.w / 2)
        const boxG = this.add.graphics()
        if (b.highlight) {
          boxG.fillStyle(this.calcPreset === 'balanced_4' ? 0x2c5929 : InkColor.cinnabar, 0.96)
          boxG.fillRoundedRect(xCur, stageY - 23, b.w, 46, 5)
          boxG.lineStyle(1, 0xf8f3e6, 0.65)
          boxG.strokeRoundedRect(xCur + 2, stageY - 21, b.w - 4, 42, 3)
        } else {
          boxG.fillStyle(0xfcf9f2, 0.98)
          boxG.fillRoundedRect(xCur, stageY - 23, b.w, 46, 5)
          boxG.lineStyle(1, InkColor.inkFaint, 0.34)
          boxG.strokeRoundedRect(xCur, stageY - 23, b.w, 46, 5)
        }

        const t1 = inkText(this, bx, stageY - 10, b.title, {
          size: 12,
          color: b.highlight ? '#f5ead6' : '#484236',
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        const t2 = inkText(this, bx, stageY + 10, b.expr, {
          size: b.highlight ? 16 : 12,
          color: b.color,
          bold: true,
          originX: 0.5,
          originY: 0.5
        })
        dynamicContainer.add([boxG, t1, t2])
        xCur += b.w

        if (idx < boxes.length - 1) {
          const arrow = inkText(this, Math.round(xCur + arrowW / 2), stageY, '→', {
            size: 14,
            color: '#383228',
            bold: true,
            originX: 0.5,
            originY: 0.5
          })
          dynamicContainer.add(arrow)
          xCur += arrowW
        }
      })

      // ===== Row 4（y = +68）：底部一句构筑决策结论 =====
      let insightCopy = ''
      let insightColor = '#383228'
      if (this.calcPreset === 'balanced_4') {
        insightCopy = `◆ 构筑结论：同等 +120% 预算均分四乘区合乘 2.86×，胜过单堆攻击 2.20×；再叠【金·裂】破甲或真伤可进一步突破重甲防线。`
        insightColor = '#234a20'
      } else if (this.calcPreset === 'stack_atk') {
        insightCopy = `◆ 稀释警示：同一乘区内为「加算」，单堆攻击 +120% 仅得 2.20×；局内优先补齐 160px 阵脉、易伤与暴击实现跨区连乘。`
        insightColor = '#8a231c'
      } else {
        insightCopy = `◆ 当前四区合乘 ${totalMult.toFixed(2)}×（最终落地 ${finalDmg} 伤） ｜ 高防统帅先挂【金·裂】破甲 35% 或走流血/木毒/碎冰真伤直穿。`
        insightColor = '#383228'
      }

      const insightTxt = inkText(this, innerLeft, 68, insightCopy, {
        size: 12,
        color: insightColor,
        bold: true,
        originX: 0,
        originY: 0.5
      })
      dynamicContainer.add(insightTxt)
    }

    // 排布顶部 3 枚对照预设按钮（紧接标题右侧）
    let presetCursor = Math.round(titleTxt.x + titleTxt.width + 16)
    presetDefs.forEach((pd) => {
      const txt = inkText(this, 0, 0, pd.label, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const btnW = Math.round(txt.width + 18)
      const btnCx = Math.round(presetCursor + btnW / 2)
      const btnBox = this.add.container(btnCx, headY)
      const btnBg = this.add.graphics()
      const hit = this.add.zone(0, 0, btnW, 24).setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => {
        if (this.calcPreset !== pd.key) {
          SoundFX.stamp(0.32)
          this.calcPreset = pd.key
          renderCalcStages()
        }
      })
      btnBox.add([btnBg, txt, hit])
      container.add(btnBox)
      presetButtons.push({ key: pd.key, accent: pd.accent, bg: btnBg, txt, w: btnW })
      presetCursor += btnW + 8
    })

    // 右侧自右向左排布 3 枚防御情景按钮
    let rightCursor = Math.round(contentW / 2 - 16)
    for (let i = CALC_SCENARIOS.length - 1; i >= 0; i--) {
      const sc = CALC_SCENARIOS[i]
      const txt = inkText(this, 0, 0, sc.label, {
        size: 12,
        color: '#383228',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })
      const btnW = Math.round(txt.width + 16)
      const btnCx = Math.round(rightCursor - btnW / 2)

      const btnBox = this.add.container(btnCx, headY)
      const btnBg = this.add.graphics()
      const hit = this.add.zone(0, 0, btnW, 24).setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => {
        if (this.calcScenario !== sc.key) {
          SoundFX.stamp(0.35)
          this.calcScenario = sc.key
          renderCalcStages()
        }
      })

      btnBox.add([btnBg, txt, hit])
      container.add(btnBox)
      scenarioButtons.push({ key: sc.key, bg: btnBg, txt, w: btnW })

      rightCursor -= btnW + 6
    }

    renderCalcStages()
    this.bodyContainer.add(container)
  }

  /**
   * 底部两大第一性原理数值铁律牌（局外封顶 ≤ +50% ｜ 敌方抗性保底 ≥ 40%）
   */
  private renderIronRulesBar(contentW: number, startY: number): void {
    const gap = 16
    const w = Math.floor((contentW - gap) / 2) // 566px
    const h = 50
    const cy = Math.round(startY + h / 2)

    const rules = [
      {
        cx: Math.round(-contentW / 2 + w / 2),
        seal: '铁律Ⅰ',
        sealColor: InkColor.cinnabar,
        title: '局外总增益硬封顶 ≤ +50%',
        desc: '武将等级、星级、神兵与宝石面板累加不超基准 150%，杜绝局外养成碾压'
      },
      {
        cx: Math.round(contentW / 2 - w / 2),
        seal: '铁律Ⅱ',
        sealColor: 0x295b7a,
        title: '敌方抗性下限保底 ≥ 40%',
        desc: '敌军防御、韧性与刚毅经任意破甲削减后，生效值绝不低于初始 40%'
      }
    ]

    rules.forEach((r) => {
      const plaque = this.add.container(r.cx, cy)

      const bg = this.add.graphics()
      bg.fillStyle(0xfcf9f2, 0.98)
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5)
      bg.lineStyle(1.2, r.sealColor, 0.58)
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 5)

      const sealLeft = Math.round(-w / 2 + 12)
      bg.fillStyle(r.sealColor, 0.95)
      bg.fillRoundedRect(sealLeft, -14, 52, 28, 4)
      plaque.add(bg)

      const sealTxt = inkText(this, sealLeft + 26, 0, r.seal, {
        size: 12,
        color: '#fbf7ee',
        bold: true,
        originX: 0.5,
        originY: 0.5
      })

      const textX = sealLeft + 62
      const titleTxt = inkText(this, textX, -9, r.title, {
        size: 13,
        color: r.sealColor === InkColor.cinnabar ? InkText.cinnabar : '#1d4663',
        bold: true,
        originX: 0,
        originY: 0.5
      })
      const descTxt = inkText(this, textX, 10, r.desc, {
        size: 12,
        color: '#26211b',
        bold: false,
        originX: 0,
        originY: 0.5
      })

      plaque.add([sealTxt, titleTxt, descTxt])
      this.bodyContainer.add(plaque)
    })
  }
}
