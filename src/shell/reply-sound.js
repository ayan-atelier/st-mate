/**
 * SillyTavern 伴侣 (st-mate) · AI 回复完成提示音引擎
 * 设计准则：
 * 1. 默认关闭，未开启且未点击试听前零 AudioContext 创建、零全局事件监听；
 * 2. 内置 6 款本地 Web Audio 合成音色（4 款清脆短铃 + 2 款更长旋律：八音盒 / 清扬铃韵），并支持 1～3 遍自动连响防走神错过；
 * 3. 支持自定义导入提示音（本地上传 MP3/WAV/OGG/M4A 存本机 IndexedDB、0 字节写入 settings.json；亦支持粘贴音频直链 URL），
 *    单次最长播放 10 秒自动淡出防误传长歌，支持随时停止试听与加载失败自动回退内置风铃；
 * 4. 支持 20% ~ 200% 音量增幅配合柔和动态限幅（DynamicsCompressorNode），即使在旁刷视频也能听清且不爆音。
 */

export const REPLY_SOUND_TONE_OPTIONS = Object.freeze([
  { id: 'chime', label: '清脆风铃' },
  { id: 'bell', label: '明亮铃声' },
  { id: 'crystal', label: '柔和水晶' },
  { id: 'ping', label: '干脆叮咚' },
  { id: 'musicbox', label: '八音盒' },
  { id: 'melody', label: '清扬铃韵' },
  { id: 'custom', label: '自定义' },
]);

export const REPLY_SOUND_REPEAT_OPTIONS = Object.freeze([1, 2, 3]);
export const MAX_CUSTOM_REPLY_SOUND_BYTES = 5 * 1024 * 1024; // 5MB
export const MAX_CUSTOM_PLAY_SECONDS = 10;

const CUSTOM_DB_NAME = 'stm_reply_sound_v1';
const CUSTOM_DB_VERSION = 1;
const CUSTOM_STORE_NAME = 'clips';
const CUSTOM_CLIP_KEY = 'active';
const REPEAT_GAP_SEC = 0.34;

const TONE_PATTERNS = Object.freeze({
  chime: [
    { delay: 0, freq: 1046.5, overtone: 2093.0, type: 'triangle', duration: 0.36, amp: 0.42 },
    { delay: 0.14, freq: 1318.51, overtone: 2637.02, type: 'sine', duration: 0.38, amp: 0.44 },
    { delay: 0.28, freq: 1567.98, overtone: 3135.96, type: 'sine', duration: 0.62, amp: 0.46 },
  ],
  bell: [
    { delay: 0, freq: 880.0, overtone: 1760.0, type: 'triangle', duration: 0.44, amp: 0.48 },
    { delay: 0.18, freq: 1318.51, overtone: 2637.02, type: 'triangle', duration: 0.78, amp: 0.52 },
  ],
  crystal: [
    { delay: 0, freq: 659.25, overtone: 1318.51, type: 'sine', duration: 0.28, amp: 0.34 },
    { delay: 0.12, freq: 987.77, overtone: 1975.53, type: 'sine', duration: 0.34, amp: 0.38 },
    { delay: 0.24, freq: 1318.51, overtone: 2637.02, type: 'sine', duration: 0.42, amp: 0.42 },
    { delay: 0.38, freq: 1661.22, overtone: 3322.44, type: 'sine', duration: 0.72, amp: 0.44 },
  ],
  ping: [
    { delay: 0, freq: 1318.51, overtone: 2637.02, type: 'sine', duration: 0.24, amp: 0.52 },
    { delay: 0.15, freq: 1046.5, overtone: 2093.0, type: 'triangle', duration: 0.32, amp: 0.5 },
    { delay: 0.32, freq: 1567.98, overtone: 3135.96, type: 'sine', duration: 0.54, amp: 0.48 },
  ],
  musicbox: [
    { delay: 0, freq: 1046.5, overtone: 2093.0, type: 'sine', duration: 0.36, amp: 0.44 },
    { delay: 0.22, freq: 1318.51, overtone: 2637.02, type: 'sine', duration: 0.36, amp: 0.45 },
    { delay: 0.44, freq: 1567.98, overtone: 3135.96, type: 'triangle', duration: 0.42, amp: 0.47 },
    { delay: 0.68, freq: 1760.0, overtone: 3520.0, type: 'sine', duration: 0.4, amp: 0.46 },
    { delay: 0.92, freq: 1567.98, overtone: 3135.96, type: 'sine', duration: 0.42, amp: 0.44 },
    { delay: 1.18, freq: 2093.0, overtone: 4186.01, type: 'triangle', duration: 0.72, amp: 0.48 },
  ],
  melody: [
    { delay: 0, freq: 698.46, overtone: 1396.91, type: 'triangle', duration: 0.34, amp: 0.44 },
    { delay: 0.22, freq: 880.0, overtone: 1760.0, type: 'triangle', duration: 0.36, amp: 0.46 },
    { delay: 0.44, freq: 1046.5, overtone: 2093.0, type: 'sine', duration: 0.42, amp: 0.48 },
    { delay: 0.7, freq: 1396.91, overtone: 2793.83, type: 'triangle', duration: 0.46, amp: 0.5 },
    { delay: 0.98, freq: 1318.51, overtone: 2637.02, type: 'sine', duration: 0.72, amp: 0.48 },
  ],
});

const MEM_CACHE_KEY = Symbol.for('stm.replySoundCustomMem');
const memCustomStore =
  globalThis[MEM_CACHE_KEY] ||
  (globalThis[MEM_CACHE_KEY] = { blob: null, name: '', updatedAt: 0 });

function openCustomSoundDb(idb = globalThis.indexedDB) {
  if (!idb || typeof idb.open !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    try {
      const req = idb.open(CUSTOM_DB_NAME, CUSTOM_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CUSTOM_STORE_NAME)) {
          db.createObjectStore(CUSTOM_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCustomReplySoundBlob(
  blob,
  { name = '', idb = globalThis.indexedDB } = {},
) {
  if (!blob) return { ok: false, reason: 'empty' };
  const size = Number(blob.size || 0);
  if (size <= 0) return { ok: false, reason: 'empty' };
  if (size > MAX_CUSTOM_REPLY_SOUND_BYTES) {
    return { ok: false, reason: 'too_large', maxBytes: MAX_CUSTOM_REPLY_SOUND_BYTES, size };
  }
  const cleanName = String(name || blob.name || '自定义提示音').trim().slice(0, 80) || '自定义提示音';
  const now = Date.now();
  memCustomStore.blob = blob;
  memCustomStore.name = cleanName;
  memCustomStore.updatedAt = now;

  const db = await openCustomSoundDb(idb);
  if (!db) {
    return { ok: true, name: cleanName, size, updatedAt: now, storage: 'memory' };
  }
  return new Promise(resolve => {
    try {
      const tx = db.transaction(CUSTOM_STORE_NAME, 'readwrite');
      tx.objectStore(CUSTOM_STORE_NAME).put({
        id: CUSTOM_CLIP_KEY,
        blob,
        name: cleanName,
        updatedAt: now,
      });
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve({ ok: true, name: cleanName, size, updatedAt: now, storage: 'indexeddb' });
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve({ ok: true, name: cleanName, size, updatedAt: now, storage: 'memory' });
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve({ ok: true, name: cleanName, size, updatedAt: now, storage: 'memory' });
    }
  });
}

export async function loadCustomReplySoundBlob({ idb = globalThis.indexedDB } = {}) {
  if (memCustomStore.blob) {
    return {
      blob: memCustomStore.blob,
      name: memCustomStore.name,
      updatedAt: memCustomStore.updatedAt,
    };
  }
  const db = await openCustomSoundDb(idb);
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(CUSTOM_STORE_NAME, 'readonly');
      const req = tx.objectStore(CUSTOM_STORE_NAME).get(CUSTOM_CLIP_KEY);
      req.onsuccess = () => {
        const rec = req.result;
        try {
          db.close();
        } catch {
          // ignore
        }
        if (rec && rec.blob) {
          memCustomStore.blob = rec.blob;
          memCustomStore.name = String(rec.name || '');
          memCustomStore.updatedAt = Number(rec.updatedAt) || 0;
          resolve({
            blob: rec.blob,
            name: memCustomStore.name,
            updatedAt: memCustomStore.updatedAt,
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(null);
    }
  });
}

export async function deleteCustomReplySoundBlob({ idb = globalThis.indexedDB } = {}) {
  memCustomStore.blob = null;
  memCustomStore.name = '';
  memCustomStore.updatedAt = 0;
  const db = await openCustomSoundDb(idb);
  if (!db) return { ok: true };
  return new Promise(resolve => {
    try {
      const tx = db.transaction(CUSTOM_STORE_NAME, 'readwrite');
      tx.objectStore(CUSTOM_STORE_NAME).delete(CUSTOM_CLIP_KEY);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve({ ok: true });
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve({ ok: true });
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve({ ok: true });
    }
  });
}

function clampVolumePct(raw) {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 140;
  return Math.min(200, Math.max(20, n));
}

function clampRepeatCount(raw) {
  const n = Math.round(Number(raw));
  if (n === 2 || n === 3) return n;
  return 1;
}

function resolveToneId(raw) {
  if (raw === 'custom') return 'custom';
  return raw && Object.prototype.hasOwnProperty.call(TONE_PATTERNS, raw) ? raw : 'chime';
}

function computePatternDuration(notes) {
  let maxEnd = 0;
  for (const n of notes) {
    const end = (Number(n.delay) || 0) + (Number(n.duration) || 0);
    if (end > maxEnd) maxEnd = end;
  }
  return Math.max(0.35, maxEnd);
}

export function createReplySoundNotifier({
  root = globalThis,
  store = null,
  minIntervalMs = 600,
  idb = null,
} = {}) {
  let audioCtx = null;
  let masterOut = null;
  let unlockBoundDoc = null;
  let lastPlayedAt = 0;
  let playGeneration = 0;
  let activeNodes = [];
  let activeHtmlAudio = null;
  let activeObjectUrl = '';
  let activeTimers = [];
  let cachedDecoded = { blob: null, buffer: null };

  function getDoc() {
    return root?.document || globalThis.document || null;
  }

  function getIdb() {
    return idb || root?.indexedDB || globalThis.indexedDB;
  }

  function readConfig() {
    const s = store?.get?.();
    const rs = s?.replySound || {};
    return {
      shellEnabled: s ? Boolean(s.shellEnabled) : true,
      enabled: Boolean(rs.enabled),
      tone: resolveToneId(rs.tone),
      repeat: clampRepeatCount(rs.repeat),
      volume: clampVolumePct(rs.volume),
      onlyWhenHidden: Boolean(rs.onlyWhenHidden),
      customSource:
        rs.customSource === 'local' || rs.customSource === 'url' ? rs.customSource : 'none',
      customName: String(rs.customName || '').trim(),
      customUrl: String(rs.customUrl || '').trim(),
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

  function trackTimer(timerId) {
    activeTimers.push(timerId);
    return timerId;
  }

  function stopPlayback() {
    playGeneration += 1;
    for (const id of activeTimers) {
      clearTimeout(id);
    }
    activeTimers = [];

    for (const node of activeNodes) {
      try {
        node.stop?.();
      } catch {
        // ignore already stopped
      }
      try {
        node.disconnect?.();
      } catch {
        // ignore
      }
    }
    activeNodes = [];

    if (activeHtmlAudio) {
      try {
        activeHtmlAudio.pause?.();
        activeHtmlAudio.currentTime = 0;
        activeHtmlAudio.src = '';
      } catch {
        // ignore
      }
      activeHtmlAudio = null;
    }

    if (activeObjectUrl) {
      try {
        (root?.URL || globalThis.URL)?.revokeObjectURL?.(activeObjectUrl);
      } catch {
        // ignore
      }
      activeObjectUrl = '';
    }
  }

  function scheduleToneBurst(ctx, toneId, volumePct, repeatCount = 1) {
    const notes = TONE_PATTERNS[toneId] || TONE_PATTERNS.chime;
    const now = Number(ctx.currentTime) || 0;
    const volGain = clampVolumePct(volumePct) / 100;
    const dest = masterOut || ctx.destination;
    const repeats = clampRepeatCount(repeatCount);
    const cycleSpan = computePatternDuration(notes) + REPEAT_GAP_SEC;

    for (let rep = 0; rep < repeats; rep += 1) {
      const baseAt = now + rep * cycleSpan;
      for (const note of notes) {
        const startAt = baseAt + note.delay;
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
          gain.gain.linearRampToValueAtTime?.(peak, startAt + 0.014);
          gain.gain.exponentialRampToValueAtTime?.(0.0001, stopAt);
        } else if (gain.gain) {
          gain.gain.value = peak;
        }

        osc.connect(gain);
        gain.connect(dest);
        osc.start(startAt);
        osc.stop(stopAt + 0.02);
        activeNodes.push(osc);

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
            overGain.gain.linearRampToValueAtTime?.(overPeak, startAt + 0.012);
            overGain.gain.exponentialRampToValueAtTime?.(0.0001, startAt + note.duration * 0.72);
          } else if (overGain.gain) {
            overGain.gain.value = overPeak;
          }
          overOsc.connect(overGain);
          overGain.connect(dest);
          overOsc.start(startAt);
          overOsc.stop(startAt + note.duration * 0.75 + 0.02);
          activeNodes.push(overOsc);
        }
      }
    }
  }

  function scheduleDecodedBuffer(ctx, audioBuffer, volumePct, repeatCount, gen) {
    if (gen !== playGeneration || audioCtx !== ctx || ctx.state === 'closed') return false;
    if (typeof ctx.createBufferSource !== 'function') return false;
    const rawDur = Number(audioBuffer?.duration) || 1.5;
    const clipDur = Math.min(MAX_CUSTOM_PLAY_SECONDS, Math.max(0.15, rawDur));
    const volGain = Math.min(2.0, clampVolumePct(volumePct) / 100);
    const dest = masterOut || ctx.destination;
    const repeats = clampRepeatCount(repeatCount);
    const now = Number(ctx.currentTime) || 0;
    const cycleSpan = clipDur + REPEAT_GAP_SEC;

    for (let rep = 0; rep < repeats; rep += 1) {
      const startAt = now + rep * cycleSpan;
      const stopAt = startAt + clipDur;
      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      const gain = ctx.createGain();
      if (gain.gain?.setValueAtTime) {
        gain.gain.setValueAtTime(volGain, startAt);
        if (rawDur > MAX_CUSTOM_PLAY_SECONDS) {
          const fadeStart = Math.max(startAt + 0.05, stopAt - 0.35);
          gain.gain.setValueAtTime(volGain, fadeStart);
          gain.gain.linearRampToValueAtTime?.(0.0001, stopAt);
        }
      } else if (gain.gain) {
        gain.gain.value = volGain;
      }
      src.connect(gain);
      gain.connect(dest);
      src.start(startAt, 0, clipDur);
      src.stop?.(stopAt + 0.02);
      activeNodes.push(src);
    }
    return true;
  }

  function playHtmlAudioUrl(srcUrl, volumePct, repeatCount, gen, { revokeUrl = false, onFallback } = {}) {
    const AudioCtor = root?.Audio || globalThis.Audio;
    if (typeof AudioCtor !== 'function') {
      onFallback?.();
      return false;
    }
    const repeats = clampRepeatCount(repeatCount);
    const vol = Math.min(1, Math.max(0.05, clampVolumePct(volumePct) / 100));
    let remaining = repeats;

    const runPass = () => {
      if (gen !== playGeneration) return;
      const el = new AudioCtor(srcUrl);
      el.volume = vol;
      activeHtmlAudio = el;
      if (revokeUrl) activeObjectUrl = srcUrl;

      let settled = false;
      let capTimer = null;
      const finishPass = failed => {
        if (settled) return;
        settled = true;
        if (capTimer) clearTimeout(capTimer);
        if (gen !== playGeneration) return;
        if (failed) {
          onFallback?.();
          return;
        }
        remaining -= 1;
        if (remaining > 0) {
          trackTimer(setTimeout(runPass, Math.round(REPEAT_GAP_SEC * 1000)));
        }
      };

      el.addEventListener?.('ended', () => finishPass(false), { once: true });
      el.addEventListener?.('error', () => finishPass(true), { once: true });
      capTimer = trackTimer(
        setTimeout(() => {
          try {
            el.pause?.();
          } catch {
            // ignore
          }
          finishPass(false);
        }, MAX_CUSTOM_PLAY_SECONDS * 1000),
      );

      try {
        const p = el.play?.();
        if (p && typeof p.catch === 'function') {
          p.catch(() => finishPass(true));
        }
      } catch {
        finishPass(true);
      }
    };

    runPass();
    return true;
  }

  function playCustomSound(cfg, targetVol, targetRepeat, gen) {
    const fallbackBuiltin = () => {
      if (gen !== playGeneration) return;
      const ctx = ensureAudioContext();
      if (!ctx) return;
      scheduleToneBurst(ctx, 'chime', targetVol, targetRepeat);
    };

    if (cfg.customSource === 'url' && cfg.customUrl) {
      playHtmlAudioUrl(cfg.customUrl, targetVol, targetRepeat, gen, {
        revokeUrl: false,
        onFallback: fallbackBuiltin,
      });
      return { ok: true, played: true, tone: 'custom', customSource: 'url', volume: targetVol, repeat: targetRepeat };
    }

    if (cfg.customSource === 'local') {
      void loadCustomReplySoundBlob({ idb: getIdb() })
        .then(async rec => {
          if (gen !== playGeneration) return;
          if (!rec?.blob) {
            fallbackBuiltin();
            return;
          }
          const ctx = ensureAudioContext();
          if (ctx && typeof ctx.decodeAudioData === 'function' && typeof rec.blob.arrayBuffer === 'function') {
            try {
              if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
                await ctx.resume().catch(() => {});
              }
              if (gen !== playGeneration) return;
              let buf = cachedDecoded.blob === rec.blob ? cachedDecoded.buffer : null;
              if (!buf) {
                const ab = await rec.blob.arrayBuffer();
                buf = await ctx.decodeAudioData(ab.slice(0));
                cachedDecoded = { blob: rec.blob, buffer: buf };
              }
              if (scheduleDecodedBuffer(ctx, buf, targetVol, targetRepeat, gen)) {
                return;
              }
            } catch {
              // fall through to HTML Audio blob URL
            }
          }
          if (gen !== playGeneration) return;
          const urlApi = root?.URL || globalThis.URL;
          if (typeof urlApi?.createObjectURL === 'function') {
            const objUrl = urlApi.createObjectURL(rec.blob);
            playHtmlAudioUrl(objUrl, targetVol, targetRepeat, gen, {
              revokeUrl: true,
              onFallback: fallbackBuiltin,
            });
            return;
          }
          fallbackBuiltin();
        })
        .catch(() => fallbackBuiltin());
      return { ok: true, played: true, tone: 'custom', customSource: 'local', volume: targetVol, repeat: targetRepeat };
    }

    // 自定义未配置音源时温和降级内置风铃，避免静音漏提醒
    fallbackBuiltin();
    return {
      ok: true,
      played: true,
      tone: 'chime',
      fallbackFromCustom: true,
      volume: targetVol,
      repeat: targetRepeat,
    };
  }

  function play({
    tone = '',
    volume = null,
    repeat = null,
    ignoreVisibility = false,
    bypassThrottle = false,
  } = {}) {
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

    stopPlayback();
    const gen = playGeneration;
    const targetTone = resolveToneId(tone || cfg.tone);
    const targetVol = volume !== null && volume !== undefined ? clampVolumePct(volume) : cfg.volume;
    const targetRepeat =
      repeat !== null && repeat !== undefined ? clampRepeatCount(repeat) : cfg.repeat;

    if (targetTone === 'custom') {
      return playCustomSound(cfg, targetVol, targetRepeat, gen);
    }

    const ctx = ensureAudioContext();
    if (!ctx) {
      return { ok: false, played: false, reason: 'audio_unavailable' };
    }

    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const res = ctx.resume();
        if (res && typeof res.then === 'function') {
          void res
            .then(() => {
              if (gen === playGeneration && audioCtx === ctx && ctx.state !== 'closed') {
                scheduleToneBurst(ctx, targetTone, targetVol, targetRepeat);
              }
            })
            .catch(() => {});
          return {
            ok: true,
            played: true,
            tone: targetTone,
            volume: targetVol,
            repeat: targetRepeat,
            resumed: true,
          };
        }
      }
      scheduleToneBurst(ctx, targetTone, targetVol, targetRepeat);
      return { ok: true, played: true, tone: targetTone, volume: targetVol, repeat: targetRepeat };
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

  function stop() {
    stopPlayback();
  }

  function refresh() {
    syncUnlockListeners();
  }

  function destroy() {
    stopPlayback();
    unbindUnlockListeners();
    cachedDecoded = { blob: null, buffer: null };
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
    stop,
    notifyReplyFinished,
    refresh,
    destroy,
  };
}
