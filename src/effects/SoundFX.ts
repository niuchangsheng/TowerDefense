/**
 * 零素材音效：全部用 WebAudio 现场合成，不依赖任何音频文件。
 * 与"字/武器特效"一脉相承的零资源思路。
 *
 * 浏览器自动播放策略要求"先有用户手势才能出声"，
 * 因此在场景 create() 里调用一次 SoundFX.unlock() 即可，
 * 它会在首次点击/按键时自动 resume AudioContext。
 */
export class SoundFX {
  private static ctx: AudioContext | null = null
  private static masterGain: GainNode | null = null
  private static muted: boolean = SoundFX.loadMutedPref()
  private static masterVolume: number = SoundFX.loadVolumePref()

  private static readonly MUTE_STORAGE_KEY = 'wuxing_td_audio_muted'
  private static readonly VOLUME_STORAGE_KEY = 'wuxing_td_audio_volume'

  private static loadMutedPref(): boolean {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('wuxing_td_audio_muted') === '1'
    } catch {
      return false
    }
  }

  private static loadVolumePref(): number {
    try {
      if (typeof localStorage === 'undefined') return 1
      const raw = localStorage.getItem('wuxing_td_audio_volume')
      if (raw === null) return 1
      const parsed = Number(raw)
      return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 1
    } catch {
      return 1
    }
  }

  static isMuted(): boolean {
    return SoundFX.muted
  }

  static setMuted(muted: boolean): void {
    SoundFX.muted = Boolean(muted)
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SoundFX.MUTE_STORAGE_KEY, SoundFX.muted ? '1' : '0')
      }
    } catch {
      // ignore storage errors
    }
    SoundFX.syncMasterGain()
  }

  static toggleMuted(): boolean {
    SoundFX.setMuted(!SoundFX.muted)
    return SoundFX.muted
  }

  static getVolume(): number {
    return SoundFX.masterVolume
  }

  static setVolume(volume: number): void {
    SoundFX.masterVolume = Math.max(0, Math.min(1, volume))
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SoundFX.VOLUME_STORAGE_KEY, String(SoundFX.masterVolume))
      }
    } catch {
      // ignore storage errors
    }
    SoundFX.syncMasterGain()
  }

  private static syncMasterGain(): void {
    if (SoundFX.masterGain && SoundFX.ctx) {
      const target = SoundFX.muted ? 0 : SoundFX.masterVolume
      SoundFX.masterGain.gain.setValueAtTime(target, SoundFX.ctx.currentTime)
    }
  }

  private static getOutput(ctx: AudioContext): AudioNode {
    if (!SoundFX.masterGain) {
      SoundFX.masterGain = ctx.createGain()
      SoundFX.masterGain.gain.setValueAtTime(
        SoundFX.muted ? 0 : SoundFX.masterVolume,
        ctx.currentTime
      )
      SoundFX.masterGain.connect(ctx.destination)
    }
    return SoundFX.masterGain
  }

  /** 懒加载 AudioContext；若处于 suspended 则尝试唤醒 */
  private static ensureCtx(): AudioContext | null {
    if (SoundFX.muted || SoundFX.masterVolume <= 0) return null
    if (!SoundFX.ctx) {
      const w = window as unknown as {
        AudioContext?: typeof AudioContext
        webkitAudioContext?: typeof AudioContext
      }
      const AC = w.AudioContext ?? w.webkitAudioContext
      if (!AC) return null
      SoundFX.ctx = new AC()
    }
    if (SoundFX.ctx.state === 'suspended') void SoundFX.ctx.resume()
    SoundFX.getOutput(SoundFX.ctx)
    return SoundFX.ctx
  }

  private static isUnlocked = false

  /**
   * 在场景 create() 调用一次。
   * 监听首次用户手势（点击/触摸/按键）并 resume，解除浏览器静音。
   */
  static unlock(): void {
    if (SoundFX.isUnlocked) return
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    if (ctx.state === 'running') {
      SoundFX.isUnlocked = true
      return
    }
    const unlockOnce = () => {
      SoundFX.isUnlocked = true
      void ctx.resume()
      window.removeEventListener('pointerdown', unlockOnce)
      window.removeEventListener('touchstart', unlockOnce)
      window.removeEventListener('keydown', unlockOnce)
    }
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true })
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true })
    window.addEventListener('keydown', unlockOnce, { once: true, passive: true })
  }

  /** 生成一小段白噪声 buffer（用于"啪/哆"等瞬态） */
  private static noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds))
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }

  /**
   * 弓弦崩 —— 一声"嘣"。
   *  = 高频带通噪声的瞬态"啪"（弦弹开的脆响）
   *  + 低频振荡器快速滑音 150Hz→46Hz 的"嘣"（弦与弓臂共鸣）
   */
  static bowSnap(volume = 0.5): void {
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    const t0 = ctx.currentTime

    // 1) 瞬态"啪"
    const noise = ctx.createBufferSource()
    noise.buffer = SoundFX.noiseBuffer(ctx, 0.06)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1900
    bp.Q.value = 0.8
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(volume * 0.7, t0)
    nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05)
    noise.connect(bp)
    bp.connect(nGain)
    nGain.connect(SoundFX.getOutput(ctx))
    noise.start(t0)
    noise.stop(t0 + 0.07)

    // 2) 低频"嘣"主体（频率下坠 + 指数衰减）
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(150, t0)
    osc.frequency.exponentialRampToValueAtTime(46, t0 + 0.16)
    const oGain = ctx.createGain()
    oGain.gain.setValueAtTime(0.0001, t0)
    oGain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012)
    oGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24)
    osc.connect(oGain)
    oGain.connect(SoundFX.getOutput(ctx))
    osc.start(t0)
    osc.stop(t0 + 0.26)
  }

  /**
   * 命中"哆"：箭/兵器钉中木桩的闷响，短促低沉。
   * 配合顿帧一起把打击感做足（不需要可不调用）。
   */
  static thud(volume = 0.4): void {
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    const t0 = ctx.currentTime

    // 噪声"嚓"（低通过滤，偏闷）
    const noise = ctx.createBufferSource()
    noise.buffer = SoundFX.noiseBuffer(ctx, 0.05)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(volume * 0.5, t0)
    nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05)
    noise.connect(lp)
    lp.connect(nGain)
    nGain.connect(SoundFX.getOutput(ctx))
    noise.start(t0)
    noise.stop(t0 + 0.06)

    // 低频"哆"
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(120, t0)
    osc.frequency.exponentialRampToValueAtTime(55, t0 + 0.1)
    const oGain = ctx.createGain()
    oGain.gain.setValueAtTime(0.0001, t0)
    oGain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01)
    oGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13)
    osc.connect(oGain)
    oGain.connect(SoundFX.getOutput(ctx))
    osc.start(t0)
    osc.stop(t0 + 0.15)
  }

  /**
   * 战锣鸣金 —— 悠扬低沉的铜锣声（用于军机急报、大将出阵）
   */
  static gong(volume = 0.5): void {
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    const t0 = ctx.currentTime

    const freqs = [220, 330, 440, 660]
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator()
      osc.type = i % 2 === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(freqs[i], t0)
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.95, t0 + 1.2)

      const gain = ctx.createGain()
      const partVol = (volume / freqs.length) * (1 - i * 0.18)
      gain.gain.setValueAtTime(partVol, t0)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2)

      osc.connect(gain)
      gain.connect(SoundFX.getOutput(ctx))
      osc.start(t0)
      osc.stop(t0 + 1.25)
    }
  }

  /**
   * 朱砂落印 —— 沉稳清脆的印章盖下声（用于军令决断、敕令确认）
   */
  static stamp(volume = 0.45): void {
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    const t0 = ctx.currentTime

    // 瞬态印木撞击
    const noise = ctx.createBufferSource()
    noise.buffer = SoundFX.noiseBuffer(ctx, 0.04)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1400
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(volume * 0.8, t0)
    nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04)
    noise.connect(bp)
    bp.connect(nGain)
    nGain.connect(SoundFX.getOutput(ctx))
    noise.start(t0)
    noise.stop(t0 + 0.05)

    // 案台厚重木音
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(180, t0)
    osc.frequency.exponentialRampToValueAtTime(70, t0 + 0.12)
    const oGain = ctx.createGain()
    oGain.gain.setValueAtTime(volume, t0)
    oGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14)
    osc.connect(oGain)
    oGain.connect(SoundFX.getOutput(ctx))
    osc.start(t0)
    osc.stop(t0 + 0.15)
  }

  /**
   * 水墨气浪呼啸 —— 刀剑出鞘、疾风掠过的破空声
   */
  static whoosh(volume = 0.35): void {
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    const t0 = ctx.currentTime

    const noise = ctx.createBufferSource()
    noise.buffer = SoundFX.noiseBuffer(ctx, 0.18)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(600, t0)
    bp.frequency.exponentialRampToValueAtTime(1400, t0 + 0.08)
    bp.frequency.exponentialRampToValueAtTime(300, t0 + 0.18)
    bp.Q.value = 1.2

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.06)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18)

    noise.connect(bp)
    bp.connect(gain)
    gain.connect(SoundFX.getOutput(ctx))
    noise.start(t0)
    noise.stop(t0 + 0.2)
  }

  /**
   * 玉磬清音 —— 清越温润的上扬双音共鸣（用于洗练提升、灵石升阶、铸造大成、军需购入）
   */
  static chime(volume = 0.36, pitchMul = 1.0): void {
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    const t0 = ctx.currentTime
    const notes = [523.25 * pitchMul, 659.25 * pitchMul, 783.99 * pitchMul]

    notes.forEach((freq, idx) => {
      const start = t0 + idx * 0.045
      const osc = ctx.createOscillator()
      osc.type = idx === 2 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(freq, start)

      const gain = ctx.createGain()
      const peak = volume * (idx === 2 ? 0.55 : 0.42)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.014)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28)

      osc.connect(gain)
      gain.connect(SoundFX.getOutput(ctx))
      osc.start(start)
      osc.stop(start + 0.3)
    })
  }

  /**
   * 竹简轻叩 —— 极短清脆的阻尼点击音（用于阶位游标、快筛切换、勾选反馈）
   */
  static tick(volume = 0.22): void {
    const ctx = SoundFX.ensureCtx()
    if (!ctx) return
    const t0 = ctx.currentTime

    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(620, t0)
    osc.frequency.exponentialRampToValueAtTime(240, t0 + 0.04)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.048)

    osc.connect(gain)
    gain.connect(SoundFX.getOutput(ctx))
    osc.start(t0)
    osc.stop(t0 + 0.055)
  }
}
