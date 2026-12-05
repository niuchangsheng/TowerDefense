export interface ProgressionGuideConfig {
  id: string
  sealChar: string
  categoryTag: string
  title: string
  subtitle: string
  accentHex: string
  accentColor: number
  bullets: Array<{ label: string; text: string }>
  tip: string
  confirmLabel: string
  actionLabel?: string
  actionTargetScene?: string
}

/**
 * 30 天渐进成长 · 首次新功能解锁水墨引导图谱
 * 每次新功能/新虎将/新星级/新模式首次解锁时弹出一次，并持久化记录于 SaveData.seenGuides
 */
export const PROGRESSION_GUIDES: Record<string, ProgressionGuideConfig> = {
  guide_first_battle_leyline: {
    id: 'guide_first_battle_leyline',
    sealChar: '阵',
    categoryTag: '新阵初启 · 战前布防引导',
    title: '水木双虎齐阵 · 160px 相生阵脉',
    subtitle: '开局帐下已配齐【赵云·水】与【关羽·木】及四营亲卫，足以开启破阵首战',
    accentHex: '#2b5b84',
    accentColor: 0x2b5b84,
    bullets: [
      {
        label: '① 相生阵脉连线',
        text: '将【赵云(水)】与【关羽(木)】部署在 160px 以内，地面浮现水墨阵脉，触发水生木【滋养·蔓延】定身且威力 +35%。'
      },
      {
        label: '② 亲卫四营补位',
        text: '前期军费紧张时，可先调遣枪兵、刀兵、弓手、骑兵稳固防线，交火期骑兵更可随时自由驰援换位。'
      },
      {
        label: '③ 波间免费换阵',
        text: '每波清场间隙可无损拖拽调整武将站位，迎战第 5/10/15 波统帅时务必紧扣相生反应击碎【五行铁壁】。'
      }
    ],
    tip: '破关卷一《巨鹿破黄巾》击败张角后，即可迎回第三虎【黄忠·火】并开启卷二古战场！',
    confirmLabel: '明白布阵 · 整军迎敌'
  },

  guide_hero_unlock_huangzhong: {
    id: 'guide_hero_unlock_huangzhong',
    sealChar: '火',
    categoryTag: '新将解锁 · 五虎第三席',
    title: '定军神箭【黄忠·火】拜入帐下',
    subtitle: '破卷一巨鹿功成！远程火系射手入列，与关羽结成【木生火·燎原】烈焰杀阵',
    accentHex: '#b43b2a',
    accentColor: 0xb43b2a,
    bullets: [
      {
        label: '① 双阵脉三角成势',
        text: '将黄忠布于关羽 160px 内，即可同时维持【水生木·定身】与【木生火·燎原爆燃】，群伤效率倍增。'
      },
      {
        label: '② 兵法竹简速追等级',
        text: '每役结算 40% 经验已存入【兵法竹简通用经验池】，可前往【聚贤武将】直接研习，助黄忠即刻赶上主力境界。'
      },
      {
        label: '③ 下一目标：卷二曹仁',
        text: '卷二《樊城破八门》已解封！击败金系重甲统帅曹仁即可解锁第四虎【马超·金】。'
      }
    ],
    tip: '已解锁的武将均配有专属【名将列传试炼】，实战达标即可免费领取 4 枚专属将魂！',
    confirmLabel: '迎将入帐',
    actionLabel: '前往聚贤培养黄忠 ▸',
    actionTargetScene: 'HeroListScene'
  },

  guide_hero_unlock_machao: {
    id: 'guide_hero_unlock_machao',
    sealChar: '金',
    categoryTag: '新将解锁 · 五虎第四席',
    title: '神威天将军【马超·金】拜入帐下',
    subtitle: '破卷二樊城功成！唯一【金·裂】破甲名将入列，专克高防重甲与寒冰锁杀',
    accentHex: '#a0782f',
    accentColor: 0xa0782f,
    bullets: [
      {
        label: '① 唯一破甲【金·裂】',
        text: '马超普攻与战法可削减敌军护甲并附加流血真伤，面对高防重甲与铁骑精英效果拔群。'
      },
      {
        label: '② 金生水【寒芒·碎冰】',
        text: '将马超紧邻【赵云·水】160px 内布阵，触发无视防御破冰真伤并施加 2.5s 绝对冰封硬控。'
      },
      {
        label: '③ 下一目标：卷三张辽',
        text: '卷三《合淝威逍遥》已解封！击败水系迅捷统帅张辽即可迎回第五虎【张飞·土】，凑齐五虎大阵！'
      }
    ],
    tip: '四虎上阵时已可同时连成【金→水→木→火】三段相生阵脉，10 槽全共存互不覆盖！',
    confirmLabel: '迎将入帐',
    actionLabel: '前往聚贤培养马超 ▸',
    actionTargetScene: 'HeroListScene'
  },

  guide_hero_unlock_zhangfei: {
    id: 'guide_hero_unlock_zhangfei',
    sealChar: '土',
    categoryTag: '五虎齐聚 · 五行闭环大成',
    title: '万人敌【张飞·土】拜入帐下 · 五虎全齐',
    subtitle: '破卷三合淝功成！土系破韧刚猛将入列，五虎上将【水木火土金】相生闭环正式圆满',
    accentHex: '#7a5a3a',
    accentColor: 0x7a5a3a,
    bullets: [
      {
        label: '① 专克抗暴【土·重】',
        text: '张飞大幅削减敌军【韧性】与【刚毅】，受暴击时触发额外【负重内震】，与火生土【熔岩】和土生金【淬刃】双向联动。'
      },
      {
        label: '② 五虎十槽全共存',
        text: '五虎齐上阵时，五大基础状态与五大相生反应各自独立计时与冷却，绝不互相顶替，战力全额叠加！'
      },
      {
        label: '③ 决战卷四卷五',
        text: '集结五虎迎战卷四【董卓】与卷五【吕布】，破关卷五后将正式解封【百战无尽 · 三重烽火】！'
      }
    ],
    tip: '将五虎按【水→木→火→土→金→水】环形或交错部署在 160px 内，可激活至多五条阵脉连线！',
    confirmLabel: '五虎出征',
    actionLabel: '前往聚贤整编五虎 ▸',
    actionTargetScene: 'HeroListScene'
  },

  guide_forge_artifact: {
    id: 'guide_forge_artifact',
    sealChar: '铸',
    categoryTag: '新功能解锁 · 蒲元铸剑坊',
    title: '宿命主材到手 · 定向铸造本命神兵',
    subtitle: '击败守关统帅已斩获宿命神兵主材，可在【神兵灵石 → 蒲元铸剑坊】定向铸造专属神兵',
    accentHex: '#9e2a22',
    accentColor: 0x9e2a22,
    bullets: [
      {
        label: '① 一生仅需铸造一把',
        text: '集齐【3 枚宿命主材 + 60 百炼玄铁 + 800 金币】即可 100% 定向铸成对应五虎的本命神兵（首通必掉 2 枚，再战 1 次即齐）。'
      },
      {
        label: '② 战法质变与五维词条',
        text: '本命武将佩戴后不仅原始战法立即进化为【神兵技能】，神兵自带的 5 条基础属性词条即刻计入实战，并可用玄铁洗练提升。'
      },
      {
        label: '③ 玄铁来源：熔炼过渡兵械',
        text: '战局掉落的闲置制式兵械可在【神兵宝甲】中一键熔炼为【百炼玄铁】，亦可于【军需坊】以金币补购。'
      }
    ],
    tip: '所有神兵、兵械与灵石的属性增益在实战中共同遵循局外总增益 ≤ +50% 铁律，策略搭配同样重要。',
    confirmLabel: '知晓铸剑之法',
    actionLabel: '前往蒲元铸剑坊 ▸',
    actionTargetScene: 'EquipmentScene'
  },

  guide_star2_same_socket: {
    id: 'guide_star2_same_socket',
    sealChar: '星',
    categoryTag: '星阶解封 · 2★ 天璇开窍',
    title: '将星二阶达成 · 解封【同源宝石槽】',
    subtitle: '恭喜首次将虎将晋升至 2★！神兵首重器眼已打通，可镶嵌同系五行灵石',
    accentHex: '#8f6b18',
    accentColor: 0x8f6b18,
    bullets: [
      {
        label: '① 2★ 同源槽解封',
        text: '现在可在该武将的专属神兵上镶嵌【同五行灵石】，立即激活该神兵独有的【同源特效】与宝石五维面板！'
      },
      {
        label: '② 轻装急行 · 减费 -2',
        text: '2★ 武将局内部署军费永久降低 2 点，且普攻五行附着率由 25% 跃升至 40%，反应衔接更顺滑。'
      },
      {
        label: '③ 后续星阶预告',
        text: '3★ 觉醒三国本命特质；4★ 打通【相生宝石槽】实现双槽共鸣；5★ 解锁双 Lv.5 圣兽终极大招。'
      }
    ],
    tip: '前往【神兵灵石】或直接在武将【配置装备】页即可为神兵镶嵌同源灵石。',
    confirmLabel: '明白 · 镶石启鸣'
  },

  guide_star3_trait: {
    id: 'guide_star3_trait',
    sealChar: '魂',
    categoryTag: '星阶解封 · 3★ 天玑本命',
    title: '将星三阶达成 · 觉醒【三国本命特质】',
    subtitle: '普攻五行附着率跃升至 50%，并正式解锁该名将独有的元素联动核心被动！',
    accentHex: '#9e2a22',
    accentColor: 0x9e2a22,
    bullets: [
      {
        label: '① 本命特质实战生效',
        text: '每位虎将的 3★ 本命特质均围绕自身五行状态深度强化（如毒杀减 CD、暴击翻倍减速、流血叠攻速等）。'
      },
      {
        label: '② 剑指 4★ 相生器眼',
        text: '继续通过战役、无尽北伐与【军需坊】积攒将魂，4★ 将打通神兵第二宝石槽并赋予 1.5× 破铁壁效率！'
      }
    ],
    tip: '别忘了查看其余五虎的【名将列传】，达成实战条件后皆可领取免费专属将魂。',
    confirmLabel: '领悟本命特质'
  },

  guide_star4_gen_socket: {
    id: 'guide_star4_gen_socket',
    sealChar: '鸣',
    categoryTag: '星阶解封 · 4★ 天权双槽',
    title: '将星四阶达成 · 解封【相生宝石槽】',
    subtitle: '神兵第二器眼豁然贯通！可同时镶嵌【同源 + 生我相生】两颗灵石达成三才双鸣',
    accentHex: '#2b5b84',
    accentColor: 0x2b5b84,
    bullets: [
      {
        label: '① 双槽三才共鸣',
        text: '在相生槽镶嵌“生我属性”灵石（如关羽木刀嵌水石、黄忠火弓嵌木石），可同时触发双系器灵特效！'
      },
      {
        label: '② 破壁先锋 ×1.5',
        text: '由 4★ 武将触发的五行相生反应对 Boss【五行铁壁】破盾效率提升 50%，是攻坚高阶无尽的关键主力。'
      }
    ],
    tip: '当晋升至 5★ 且同源槽与相生槽同时镶嵌 Lv.5 神品灵石时，将唤醒终极圣兽法相大招！',
    confirmLabel: '明白 · 开启双鸣'
  },

  guide_star5_ultimate: {
    id: 'guide_star5_ultimate',
    sealChar: '极',
    categoryTag: '星阶登顶 · 5★ 玉衡天命',
    title: '五虎天命达成 · 解封【圣兽终极大招】',
    subtitle: '普攻五行附着率登顶 80%，施放战法立充 +8% 军令台，并解锁圣兽法相降世资格！',
    accentHex: '#9e2a22',
    accentColor: 0x9e2a22,
    bullets: [
      {
        label: '① 圣兽法相终极觉醒',
        text: '为 5★ 本命神兵双槽镶满两颗【Lv.5 神品灵石】后，主动战法必定附带生我相生并召唤四圣兽/麒麟法相！'
      },
      {
        label: '② 5 级灵石灵砂开槽',
        text: '在【神兵灵石】中分解闲置低级灵石获取【五行灵砂】，可为 Lv.5 灵石扩展至最多 5 条极品基础词条。'
      }
    ],
    tip: '征战无尽二重/三重烽火（Wave 26+/36+）可批量斩获高分位 Lv.3/Lv.4 灵石，加速合成满级神品！',
    confirmLabel: '天命已成'
  },

  guide_gem_synthesis: {
    id: 'guide_gem_synthesis',
    sealChar: '炼',
    categoryTag: '新功能解锁 · 三才炼石炉',
    title: '三石齐聚 · 开启灵石三合一升阶',
    subtitle: '已拥有 3 颗同系同级灵石，可在【神兵灵石 → 三才炼石炉】升阶并自选继承词条',
    accentHex: '#2f6d46',
    accentColor: 0x2f6d46,
    bullets: [
      {
        label: '① 100% 自选保留词条',
        text: '三合一升阶绝不盲赌：你可从 3 颗原料灵石的全部词条中自由挑出最满意的 2 条类型与品相分位定向继承！'
      },
      {
        label: '② 溢出灵石分解炼砂',
        text: '多余的 Lv.1~Lv.4 闲置灵石可分解为【五行灵砂】，用于保底不降级淬炼词条及为 Lv.5 神品灵石开槽。'
      }
    ],
    tip: '每卷古战场 70% 概率掉落该卷主帅五行灵石，搭配【军需坊】定向补购可快速凑齐三合一。',
    confirmLabel: '明白炼石之法',
    actionLabel: '前往三才炼石炉 ▸',
    actionTargetScene: 'EquipmentScene'
  },

  guide_bio_trial_ready: {
    id: 'guide_bio_trial_ready',
    sealChar: '传',
    categoryTag: '新里程碑 · 名将列传达成',
    title: '战绩达标 · 可领取名将专属将魂',
    subtitle: '刚刚的实战已达成至少一幕【名将列传试炼】，快前往将星命盘领取免费专属将魂！',
    accentHex: '#8f6b18',
    accentColor: 0x8f6b18,
    bullets: [
      {
        label: '① 三幕试炼共赠 4 魂',
        text: '每位虎将的三幕列传分别赠予 1 / 1 / 2 枚专属将魂，累计 4 魂刚好保底将 1★ 武将点亮至 3★ 觉醒本命特质！'
      },
      {
        label: '② 实战真实追踪',
        text: '所有列传试炼均按单局或累计五行附着与相生反应真实记录，前往【聚贤武将 → 将星命盘 → 名将列传】即可一键领取。'
      }
    ],
    tip: '领取将魂后可直接在北斗七星盘点击下一颗星位点亮升星！',
    confirmLabel: '知道了',
    actionLabel: '前往领取将魂 ▸',
    actionTargetScene: 'HeroListScene'
  },

  guide_endless_unlock: {
    id: 'guide_endless_unlock',
    sealChar: '烽',
    categoryTag: '终局模式解封 · 百战无尽',
    title: '破关虎牢 · 【百战无尽 · 三重烽火】开启',
    subtitle: '五卷战役尽数平定！如今可于任意古战场舆图直入 Wave 16+ 无尽北伐，向完全体冲刺',
    accentHex: '#9e2a22',
    accentColor: 0x9e2a22,
    bullets: [
      {
        label: '① 一重烽火 (Wave 16~25)',
        text: 'Boss 铁壁额外 +2 格并启用【八门重锁】防复读；通关即掉 Lv.3 + Lv.2 高阶灵石与大量将魂玄铁！'
      },
      {
        label: '② 二重烽火 (Wave 26~35)',
        text: '基础附着窗口收紧至 2.0s，考验阵脉布局；每局保底掉落 2 颗高分位 Lv.3 灵石与 3 枚定向将魂。'
      },
      {
        label: '③ 三重烽火 (Wave 36+)',
        text: '每 5 波天时与双统帅齐出，灵石保底分位大幅抬升（40 波以上直落 Lv.4 灵石），是冲击 10 颗 Lv.5 满配的终极试炼！'
      }
    ],
    tip: '每日享有 2 次【观星首胜双倍】机会，用于高波次无尽结算收益最为丰厚！',
    confirmLabel: '踏入无尽烽火',
    actionLabel: '返回舆图开启无尽 ▸',
    actionTargetScene: 'LevelSelectScene'
  },

  guide_quartermaster: {
    id: 'guide_quartermaster',
    sealChar: '坊',
    categoryTag: '新功能解锁 · 军需坊',
    title: '军需补给开放 · 金币定向换取珍材',
    subtitle: '战局积攒的军饷金币除用于蒲元铸剑工费外，更可于【军需坊】每周限购稀缺物资',
    accentHex: '#78520e',
    accentColor: 0x78520e,
    bullets: [
      {
        label: '① 定向补齐五行灵石',
        text: '每周可按五行定向限购 Lv.2 灵石（保底中上品分位），精准弥补三合一升阶的“三缺一”卡点。'
      },
      {
        label: '② 补足玄铁、灵砂与将魂',
        text: '同步提供【百炼玄铁匣】、【五行灵砂匣】与【虎将将魂契】每周限购，让每一枚金币都转化为扎实战力。'
      }
    ],
    tip: '军需坊限购额度每周一自动刷新；锻造每把本命神兵需预留 800 金币工费。',
    confirmLabel: '开始采购补给'
  },

  guide_shared_exp_pool: {
    id: 'guide_shared_exp_pool',
    sealChar: '简',
    categoryTag: '养成贴士 · 兵法竹简经验池',
    title: '通用兵法竹简 · 助新将瞬追主力境界',
    subtitle: '每场战役结算经验的 40% 会自动汇入【兵法竹简通用经验池】，可自由倾囊传授给任意已解锁虎将',
    accentHex: '#2c5929',
    accentColor: 0x2c5929,
    bullets: [
      {
        label: '① 新将上阵零负担',
        text: '刚解锁的黄忠、马超、张飞无需从低级苦练，点开武将【升级冲穴】即可一键消耗兵法竹简直接跃升武道境界！'
      },
      {
        label: '② 严守局外 ≤ +50% 铁律',
        text: '武道十境稳步提升基础面板，与兵械、神兵、灵石共同构成扎实而不膨胀的成长曲线。'
      }
    ],
    tip: '点击任意武将卡片上的【升级】即可查看并使用当前库存的兵法竹简经验。',
    confirmLabel: '明白 · 开始研习'
  }
}

export function getProgressionGuide(guideId: string): ProgressionGuideConfig | undefined {
  return PROGRESSION_GUIDES[guideId]
}
