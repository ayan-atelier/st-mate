/**
 * SillyTavern 伴侣 (st-mate) · 纯前端生成中后台防断连（静音保活 + 防息屏）
 *
 * 设计准则：
 * 1. 默认关闭（由用户在「体验优化 → 更多聊天与阅读细节」按需开启），关闭时零 Audio 节点、零监听器、零 WakeLock；
 * 2. 仅在 AI 正在生成期间工作（GENERATION_STARTED → GENERATION_ENDED / GENERATION_STOPPED），空闲时立即停播并释放音频焦点与屏幕常亮锁，绝不耗费待机资源；
 * 3. 若伴侣自带「沉浸背景音乐」正在播放，则自动让位不再叠开静音音轨，互不冲突；
 * 4. 坦诚边界：属于纯前端轻量保活（降低手机浏览器切后台/息屏导致 SSE 断流概率），若手机系统强杀整个浏览器进程仍无法继续。
 */

const DEFAULT_SAFETY_TIMEOUT_MS = 15 * 60 * 1000; // 最长单次兜底 15 分钟，防止异常丢事件导致常驻占用
let cachedSilentWavUri = '';

function encodeBytesBase64(bytes) {
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return typeof globalThis.btoa === 'function' ? globalThis.btoa(binary) : '';
}

/**
 * 构造一段极轻的内存静音 WAV Data URI（8kHz · 8-bit Unsigned PCM · 零振幅 0x80）。
 * 零网络请求、无 Blob URL 泄漏，且因 muted=false / volume=0.01 可满足浏览器后台音频免冻结条件而完全无声。
 */
export function buildSilentWavDataUri(durationSec = 0.5, sampleRate = 8000) {
  const safeRate = Math.max(4000, Math.min(44100, Math.round(Number(sampleRate) || 8000)));
  const safeDur = Math.max(0.1, Math.min(2, Number(durationSec) || 0.5));
  const numSamples = Math.max(400, Math.round(safeRate * safeDur));
  const dataSize = numSamples; // 1 channel, 8-bit (1 byte/sample)
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  const writeAscii = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, safeRate, true);
  view.setUint32(28, safeRate, true); // byte rate = sampleRate * 1 * 1
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  bytes.fill(0x80, 44); // unsigned 8-bit PCM 的 0 振幅静音基线

  return `data:audio/wav;base64,${encodeBytesBase64(bytes)}`;
}

function getDefaultSilentWavUri() {
  if (!cachedSilentWavUri) {
    cachedSilentWavUri = buildSilentWavDataUri(0.5, 8000);
  }
  return cachedSilentWavUri;
}

export function createGenerationKeepAlive({
  root = globalThis,
  isEnabled = () => false,
  isExternalAudioPlaying = () => false,
  safetyTimeoutMs = DEFAULT_SAFETY_TIMEOUT_MS,
} = {}) {
  let generating = false;
  let unlocked = false;
  let unlockInFlight = false;
  let audioEl = null;
  let wakeLockSentinel = null;
  let wakeLockRequesting = false;
  let safetyTimer = null;
  let visibilityBound = false;
  let gestureBound = false;
  let destroyed = false;

  const doc = () => root?.document || null;

  function checkEnabled() {
    if (destroyed) return false;
    try {
      return Boolean(isEnabled?.());
    } catch {
      return false;
    }
  }

  function checkExternalAudio() {
    try {
      return Boolean(isExternalAudioPlaying?.());
    } catch {
      return false;
    }
  }

  function ensureAudioElement() {
    if (audioEl) return audioEl;
    const AudioCtor = root?.Audio;
    let el = null;
    if (typeof AudioCtor === 'function') {
      try {
        el = new AudioCtor();
      } catch {
        el = null;
      }
    }
    if (!el) {
      const d = doc();
      if (typeof d?.createElement === 'function') {
        el = d.createElement('audio');
      }
    }
    if (!el) return null;
    try {
      el.loop = true;
      el.preload = 'auto';
      el.muted = false;
      el.volume = 0.01;
      el.playsInline = true;
      el.setAttribute?.('playsinline', '');
      el.setAttribute?.('webkit-playsinline', '');
      el.src = getDefaultSilentWavUri();
    } catch {
      // ignore read-only properties in mock Audio
    }
    audioEl = el;
    return audioEl;
  }

  function clearSafetyTimer() {
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
  }

  function scheduleSafetyRelease() {
    clearSafetyTimer();
    const ms = Number(safetyTimeoutMs);
    if (!Number.isFinite(ms) || ms <= 0) return;
    safetyTimer = setTimeout(() => {
      safetyTimer = null;
      if (generating) {
        setGenerating(false);
      }
    }, ms);
  }

  function stopSilentAudio() {
    if (!audioEl) return;
    try {
      if (typeof audioEl.pause === 'function') {
        audioEl.pause();
      }
    } catch {
      // ignore
    }
  }

  function startSilentAudio() {
    if (!checkEnabled() || !generating) return;
    if (checkExternalAudio()) {
      stopSilentAudio();
      return;
    }
    const el = ensureAudioElement();
    if (!el || typeof el.play !== 'function') return;
    try {
      el.muted = false;
      el.volume = 0.01;
      el.loop = true;
      const res = el.play();
      if (res && typeof res.then === 'function') {
        res
          .then(() => {
            unlocked = true;
            unbindGestureListeners();
            if (!generating || !checkEnabled() || checkExternalAudio()) {
              stopSilentAudio();
            }
          })
          .catch(() => {
            // 某些严格移动端浏览器需下一次用户手势解锁，静默忽略不刷报错
          });
      } else {
        unlocked = true;
        unbindGestureListeners();
      }
    } catch {
      // ignore
    }
  }

  async function releaseWakeLock() {
    const sentinel = wakeLockSentinel;
    wakeLockSentinel = null;
    if (!sentinel || typeof sentinel.release !== 'function') return;
    try {
      await sentinel.release();
    } catch {
      // ignore already-released wake lock
    }
  }

  async function acquireWakeLock() {
    if (!checkEnabled() || !generating) return;
    const d = doc();
    if (d?.hidden) return;
    const wl = root?.navigator?.wakeLock;
    if (!wl || typeof wl.request !== 'function') return;
    if (wakeLockSentinel || wakeLockRequesting) return;

    wakeLockRequesting = true;
    try {
      const sentinel = await wl.request('screen');
      wakeLockRequesting = false;
      if (!sentinel) return;
      if (destroyed || !generating || !checkEnabled()) {
        try {
          await sentinel.release?.();
        } catch {
          // ignore
        }
        return;
      }
      wakeLockSentinel = sentinel;
      const onRelease = () => {
        if (wakeLockSentinel === sentinel) {
          wakeLockSentinel = null;
        }
      };
      sentinel.addEventListener?.('release', onRelease, { once: true });
    } catch {
      wakeLockRequesting = false;
    }
  }

  function primeFromGesture() {
    if (destroyed || unlocked || unlockInFlight || !checkEnabled()) return;
    if (checkExternalAudio()) return;
    const el = ensureAudioElement();
    if (!el || typeof el.play !== 'function') return;
    unlockInFlight = true;
    try {
      el.muted = false;
      el.volume = 0.01;
      el.loop = true;
      const res = el.play();
      const onSuccess = () => {
        unlockInFlight = false;
        unlocked = true;
        unbindGestureListeners();
        if (!generating || !checkEnabled() || checkExternalAudio()) {
          stopSilentAudio();
          try {
            if (typeof el.currentTime === 'number') el.currentTime = 0;
          } catch {
            // ignore
          }
        }
      };
      if (res && typeof res.then === 'function') {
        res.then(onSuccess).catch(() => {
          unlockInFlight = false;
        });
      } else {
        onSuccess();
      }
    } catch {
      unlockInFlight = false;
    }
  }

  const onGestureEvent = () => {
    primeFromGesture();
  };

  function bindGestureListeners() {
    if (gestureBound || unlocked) return;
    const d = doc();
    if (!d?.addEventListener) return;
    d.addEventListener('pointerdown', onGestureEvent, { capture: true, passive: true });
    d.addEventListener('keydown', onGestureEvent, { capture: true, passive: true });
    gestureBound = true;
  }

  function unbindGestureListeners() {
    if (!gestureBound) return;
    const d = doc();
    d?.removeEventListener?.('pointerdown', onGestureEvent, { capture: true });
    d?.removeEventListener?.('keydown', onGestureEvent, { capture: true });
    gestureBound = false;
  }

  const onVisibilityChange = () => {
    const d = doc();
    if (!d || d.hidden) return;
    if (generating && checkEnabled()) {
      void acquireWakeLock();
      if (!checkExternalAudio() && audioEl?.paused !== false) {
        startSilentAudio();
      }
    }
  };

  function bindVisibilityListener() {
    if (visibilityBound) return;
    const d = doc();
    if (!d?.addEventListener) return;
    d.addEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = true;
  }

  function unbindVisibilityListener() {
    if (!visibilityBound) return;
    const d = doc();
    d?.removeEventListener?.('visibilitychange', onVisibilityChange);
    visibilityBound = false;
  }

  function setGenerating(active) {
    if (destroyed) return;
    const next = Boolean(active);
    generating = next;
    if (next) {
      if (!checkEnabled()) return;
      scheduleSafetyRelease();
      startSilentAudio();
      void acquireWakeLock();
    } else {
      clearSafetyTimer();
      stopSilentAudio();
      void releaseWakeLock();
    }
  }

  function syncEnabled() {
    if (destroyed) return;
    if (checkEnabled()) {
      bindVisibilityListener();
      if (!unlocked) {
        bindGestureListeners();
      }
      if (generating) {
        scheduleSafetyRelease();
        startSilentAudio();
        void acquireWakeLock();
      }
    } else {
      unbindGestureListeners();
      unbindVisibilityListener();
      clearSafetyTimer();
      stopSilentAudio();
      void releaseWakeLock();
    }
  }

  function handleExternalAudioChanged() {
    if (destroyed || !generating || !checkEnabled()) return;
    if (checkExternalAudio()) {
      stopSilentAudio();
    } else {
      startSilentAudio();
    }
  }

  function getState() {
    return {
      enabled: checkEnabled(),
      generating,
      unlocked,
      audioPlaying: Boolean(audioEl && audioEl.paused === false),
      wakeLockActive: Boolean(wakeLockSentinel),
    };
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    generating = false;
    clearSafetyTimer();
    unbindGestureListeners();
    unbindVisibilityListener();
    stopSilentAudio();
    void releaseWakeLock();
    if (audioEl) {
      try {
        audioEl.src = '';
      } catch {
        // ignore
      }
      audioEl = null;
    }
  }

  syncEnabled();

  return {
    setGenerating,
    syncEnabled,
    primeFromGesture,
    handleExternalAudioChanged,
    getState,
    destroy,
  };
}
