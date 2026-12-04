import Phaser from 'phaser'
import { GAME_WIDTH, GAME_HEIGHT, GAME_TITLE } from './constants'

// 场景导入
import { BootScene, PreloadScene, TitleScene, BattleScene, HeroListScene, EquipmentScene, LevelSelectScene, SettlementScene, AugmentCompendiumScene, MechanicsScene } from '@/scenes'

// Phaser游戏配置
export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,  // 自动选择渲染器（WebGL优先）
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  parent: 'game-container',  // DOM容器ID
  title: GAME_TITLE,
  backgroundColor: '#e8e0cf',  // 宣纸底色（水墨风）

  // 响应式自适应缩放（容器已由 CSS Flexbox + 安全区居中，关闭 Phaser 冗余 margin 避免双重偏移）
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.NO_CENTER,
    autoRound: true
  },

  // 物理系统配置（暂时不需要）
  physics: {
    default: 'arcade',
    arcade: {
      debug: false  // 开发时可设置为true查看调试信息
    }
  },

  // 场景配置（演示场景放在末尾，BootScene 为正常入口）
  scene: [
    BootScene,
    PreloadScene,
    TitleScene,
    HeroListScene,
    EquipmentScene,
    LevelSelectScene,
    SettlementScene,
    AugmentCompendiumScene,
    MechanicsScene,
    BattleScene
  ],

  // 渲染配置
  render: {
    pixelArt: false,  // 不使用像素艺术模式
    antialias: true,
    roundPixels: true // 整数像素采样，彻底杜绝亚像素浮点坐标导致的字体模糊
  },

  // 输入配置
  input: {
    mouse: true,
    touch: true,
    keyboard: true
  },

  // 音频配置（后续添加）
  audio: {
    disableWebAudio: false
  },

  // 性能配置
  fps: {
    target: 60,
    forceSetTimeOut: false
  }
}

export default gameConfig