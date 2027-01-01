/**
 * SillyTavern 伴侣 (st-mate) · AI 回复完成轻量提示音引擎
 * 设计准则：
 * 1. 默认关闭，未开启且未点击试听前零 AudioContext 创建、零全局事件监听；
 * 2. 纯本地 Web Audio API 合成（清脆风铃 / 明亮铃声 / 柔和水晶 / 干脆叮咚），零外链音频加载延迟；
 * 3. 支持 20% ~ 200% 音量增幅配合柔和动态限幅（DynamicsCompressorNode），即使在旁刷视频也能听清且不爆音；
 * 4. 在用户发送消息 / 点击交互时提前 unlock AudioContext，绕开浏览器自动播放拦截。
 */

export const REPLY_SOUND_TONE_OPTIONS = Object.freeze([
  { id: 'chime', label: '清脆风铃' },
  { id: 'bell', label: '明亮铃声' },
  { id: 'crystal', label: '柔和水晶' },
  { id: 'ping', label: '干脆叮咚' },
]);

const TONE_PATTERNS = Object.freeze({
  chime: [
    { delay: 0, freq: 1046.5, overtone: 2093.0, type: 'triangle', duration: 0.28, amp: 0.42 },
    { delay: 0.11, freq: 1567.98, overtone: 3135.96, type: 'sine', duration: 0.42, amp: 0.46 },
  ],
  bell: [
    { delay: 0, freq: 880.0, overtone: 1760.0, type: 'triangle', duration: 0.34, amp: 0.48 },
    { delay: 0.13, freq: 1318.51, overtone: 2637.02, type: 'triangle', duration: 0.52, amp: 0.52 },
  ],
  crystal: [
    { delay: 0, freq: 659.25, overtone: 1318.51, type: 'sine', duration: 0.22, amp: 0.34 },
    { delay: 0.09, freq: 987.77, overtone: 1975.53, type: 'sine', duration: 0.26, amp: 0.38 },
    { delay: 0.18, freq: 1318.51, overtone: 2637.02, type: 'sine', duration: 0.44, amp: 0.44 },
  ],
  ping: [
    { delay: 0, freq: 1318.51, overtone: 2637.02, type: 'sine', duration: 0.18, amp: 0.52 },
    { delay: 0.12, freq: 1046.5, overtone: 2093.0, type: 'triangle', duration: 0.34, amp: 0.5 },
  ],
});

function clampVolumePct(raw) {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 140;
  return Math.min(200, Math.max(20, n));
}

function resolveToneId(raw) {
  return raw && Object.prototype.hasOwnProperty.call(TONE_PATTERNS, raw) ? raw : 'chime';
}

export function createReplySoundNotifier({
  root = globalThis,
  store = null,
  minIntervalMs = 600,
} = {}) {
  let audioCtx = null;
  let masterOut = null;
  let unlockBoundDoc = null;
  let lastPlayedAt = 0;

  function getDoc() {
    return root?.document || globalThis.document || null;
  }

  function readConfig() {
    const s = store?.get?.();
    const rs = s?.replySound || {};
    return {
      shellEnabled: s ? Boolean(s.shellEnabled) : true,
      enabled: Boolean(rs.enabled),
      tone: resolveToneId(rs.tone),
      volume: clampVolumePct(rs.volume),
      onlyWhenHidden: Boolean(rs.onlyWhenHidden),
    };
  }

  function getAudioCtxCtor() {
    return root?.AudioContext || root?.webkitAudioContext || globalThis.AudioContext || null;
  }

  function ensureAudioContext() {
    if (audioCtx && audioCtx.state !== 'closed') return audioCtx;
    const Ctor = getAudioCtxCtor();
    if (typeof Ctor !== 'function') return null;
    try {
      audioCtx = new Ctor();
      if (typeof audioCtx.createDynamicsCompressor === 'function') {
        const comp = audioCtx.createDynamicsCompressor();
        try {
          if (comp.threshold) comp.threshold.value = -10;
          if (comp.knee) comp.knee.value = 18;
          if (comp.ratio) comp.ratio.value = 6;
        } catch {
          // ignore read-only AudioParam in minimal mocks
        }
        comp.connect(audioCtx.destination);
        masterOut = comp;
      } else {
        masterOut = audioCtx.destination;
      }
      return audioCtx;
    } catch {
      audioCtx = null;
      masterOut = null;
      return null;
    }
  }

  function unlockAudio() {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        void Promise.resolve(ctx.resume()).catch(() => {});
      } catch {
        // ignore resume errors before user gesture
      }
    }
    return true;
  }

  const onUserGestureUnlock = () => {
    const cfg = readConfig();
    if (!cfg.shellEnabled || !cfg.enabled) return;
    unlockAudio();
  };

  function syncUnlockListeners() {
    const cfg = readConfig();
    const doc = getDoc();
    const shouldListen = Boolean(cfg.shellEnabled && cfg.enabled && doc);
    if (shouldListen && unlockBoundDoc !== doc) {
      unbindUnlockListeners();
      doc.addEventListener?.('pointerdown', onUserGestureUnlock, { passive: true, capture: true });
      doc.addEventListener?.('keydown', onUserGestureUnlock, { passive: true, capture: true });
      unlockBoundDoc = doc;
    } else if (!shouldListen && unlockBoundDoc) {
      unbindUnlockListeners();
    }
  }

  function unbindUnlockListeners() {
    if (!unlockBoundDoc) return;
    unlockBoundDoc.removeEventListener?.('pointerdown', onUserGestureUnlock, true);
    unlockBoundDoc.removeEventListener?.('keydown', onUserGestureUnlock, true);
    unlockBoundDoc = null;
  }

  function scheduleToneBurst(ctx, toneId, volumePct) {
    const notes = TONE_PATTERNS[toneId] || TONE_PATTERNS.chime;
    const now = Number(ctx.currentTime) || 0;
    const volGain = clampVolumePct(volumePct) / 100;
    const dest = masterOut || ctx.destination;

    for (const note of notes) {
      const startAt = now + note.delay;
      const stopAt = startAt + note.duration;
      const peak = Math.min(1.65, note.amp * volGain);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      if (osc.frequency?.setValueAtTime) {
        osc.frequency.setValueAtTime(note.freq, startAt);
      } else if (osc.frequency) {
        osc.frequency.value = note.freq;
      }

      if (gain.gain?.setValueAtTime) {
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime?.(peak, startAt + 0.012);
        gain.gain.exponentialRampToValueAtTime?.(0.0001, stopAt);
      } else if (gain.gain) {
        gain.gain.value = peak;
      }

      osc.connect(gain);
      gain.connect(dest);
      osc.start(startAt);
      osc.stop(stopAt + 0.02);

      // 柔和泛音让高音穿透力更清晰（不刺耳但刷视频时也能立刻分辨）
      if (note.overtone) {
        const overOsc = ctx.createOscillator();
        const overGain = ctx.createGain();
        overOsc.type = 'sine';
        if (overOsc.frequency?.setValueAtTime) {
          overOsc.frequency.setValueAtTime(note.overtone, startAt);
        } else if (overOsc.frequency) {
          overOsc.frequency.value = note.overtone;
        }
        const overPeak = Math.min(0.6, peak * 0.28);
        if (overGain.gain?.setValueAtTime) {
          overGain.gain.setValueAtTime(0.0001, startAt);
          overGain.gain.linearRampToValueAtTime?.(overPeak, startAt + 0.01);
          overGain.gain.exponentialRampToValueAtTime?.(0.0001, startAt + note.duration * 0.72);
        } else if (overGain.gain) {
          overGain.gain.value = overPeak;
        }
        overOsc.connect(overGain);
        overGain.connect(dest);
        overOsc.start(startAt);
        overOsc.stop(startAt + note.duration * 0.75 + 0.02);
      }
    }
  }

  function play({ tone = '', volume = null, ignoreVisibility = false, bypassThrottle = false } = {}) {
    const cfg = readConfig();
    const doc = getDoc();
    if (!ignoreVisibility) {
      if (!cfg.shellEnabled || !cfg.enabled) {
        return { ok: true, played: false, reason: 'disabled' };
      }
      if (cfg.onlyWhenHidden && doc?.visibilityState === 'visible') {
        return { ok: true, played: false, reason: 'page_visible' };
      }
      const nowMs = Date.now();
      if (!bypassThrottle && nowMs - lastPlayedAt < minIntervalMs) {
        return { ok: true, played: false, reason: 'throttled' };
      }
      lastPlayedAt = nowMs;
    }

    const ctx = ensureAudioContext();
    if (!ctx) {
      return { ok: false, played: false, reason: 'audio_unavailable' };
    }
    const targetTone = resolveToneId(tone || cfg.tone);
    const targetVol = volume !== null && volume !== undefined ? clampVolumePct(volume) : cfg.volume;

    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const res = ctx.resume();
        if (res && typeof res.then === 'function') {
          void res
            .then(() => {
              if (audioCtx === ctx && ctx.state !== 'closed') {
                scheduleToneBurst(ctx, targetTone, targetVol);
              }
            })
            .catch(() => {});
          return { ok: true, played: true, tone: targetTone, volume: targetVol, resumed: true };
        }
      }
      scheduleToneBurst(ctx, targetTone, targetVol);
      return { ok: true, played: true, tone: targetTone, volume: targetVol };
    } catch {
      return { ok: false, played: false, reason: 'play_failed' };
    }
  }

  function prime() {
    const cfg = readConfig();
    syncUnlockListeners();
    if (!cfg.shellEnabled || !cfg.enabled) return false;
    return unlockAudio();
  }

  function notifyReplyFinished() {
    return play({ ignoreVisibility: false });
  }

  function preview(opts = {}) {
    return play({ ...opts, ignoreVisibility: true, bypassThrottle: true });
  }

  function refresh() {
    syncUnlockListeners();
  }

  function destroy() {
    unbindUnlockListeners();
    const ctx = audioCtx;
    audioCtx = null;
    masterOut = null;
    if (ctx && typeof ctx.close === 'function' && ctx.state !== 'closed') {
      try {
        void Promise.resolve(ctx.close()).catch(() => {});
      } catch {
        // ignore
      }
    }
  }

  syncUnlockListeners();

  return {
    prime,
    play,
    preview,
    notifyReplyFinished,
    refresh,
    destroy,
  };
}
