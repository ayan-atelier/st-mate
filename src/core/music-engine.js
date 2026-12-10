/**
 * SillyTavern 伴侣 (st-mate) · 沉浸背景音乐与零体积合成白噪音引擎
 *
 * 设计准则：
 * 1. 默认关闭（由用户在「配套组件 → 背景音乐」按需开启），未开启前零 AudioContext、零 DOM、零后台开销；
 * 2. 三源合一：
 *    - 内置 4 款 0KB 纯 WebAudio 实时合成白噪音（细雨听檐 / 壁炉暖火 / 深夜微风 / 夜海轻浪），离线零外网秒播；
 *    - 支持导入本地音频文件（MP3 / M4A / OGG / WAV / FLAC），二进制存本机 IndexedDB 绝不膨胀 settings.json；
 *    - 支持粘贴直链音频 URL（如自托管或图床 .mp3 外链）；
 * 3. 支持为单个角色/群聊绑定专属 BGM，已在播放时切角色卡自动无缝切到该角色主题曲。
 */

import { getActiveArchiveEntity } from '../modules/chat-archive-backend.js?v=0.9.101';

const MUSIC_DB_NAME = 'stm_music_audio_v1';
const MUSIC_DB_VERSION = 1;
const MUSIC_STORE_NAME = 'tracks';
const MAX_AUDIO_BYTES = 35 * 1024 * 1024; // 单首本地音频上限 35MB

export const AMBIENT_TRACKS = Object.freeze([
  {
    id: 'ambient:rain',
    name: '细雨听檐',
    sub: '温柔雨声白噪音',
    source: 'ambient',
    preset: 'rain',
  },
  {
    id: 'ambient:fire',
    name: '壁炉暖火',
    sub: '低频暖炉微光',
    source: 'ambient',
    preset: 'fire',
  },
  {
    id: 'ambient:wind',
    name: '深夜微风',
    sub: '林间晚风轻拂',
    source: 'ambient',
    preset: 'wind',
  },
  {
    id: 'ambient:waves',
    name: '夜海轻浪',
    sub: '缓慢潮汐呼吸',
    source: 'ambient',
    preset: 'waves',
  },
]);

const blobMemoryCache = new Map();

export function createMusicTrackId() {
  const rand = Math.random().toString(36).slice(2, 7);
  return `tr_${Date.now().toString(36)}_${rand}`;
}

function openMusicDb() {
  const idb = globalThis.indexedDB;
  if (!idb || typeof idb.open !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    try {
      const req = idb.open(MUSIC_DB_NAME, MUSIC_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MUSIC_STORE_NAME)) {
          db.createObjectStore(MUSIC_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLocalAudioBlob(id, blob) {
  const cleanId = String(id || '').trim();
  if (!cleanId || !blob) return { ok: false, reason: 'empty' };
  const size = Number(blob.size || 0);
  if (size > MAX_AUDIO_BYTES) {
    return { ok: false, reason: 'too_large', maxBytes: MAX_AUDIO_BYTES };
  }
  blobMemoryCache.set(cleanId, blob);
  const db = await openMusicDb();
  if (!db) return { ok: true, id: cleanId, storage: 'memory' };
  return new Promise(resolve => {
    try {
      const tx = db.transaction(MUSIC_STORE_NAME, 'readwrite');
      tx.objectStore(MUSIC_STORE_NAME).put({ id: cleanId, blob, updatedAt: Date.now() });
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve({ ok: true, id: cleanId, storage: 'idb' });
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve({ ok: true, id: cleanId, storage: 'memory' });
      };
    } catch {
      resolve({ ok: true, id: cleanId, storage: 'memory' });
    }
  });
}

export async function loadLocalAudioBlob(id) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;
  if (blobMemoryCache.has(cleanId)) {
    return blobMemoryCache.get(cleanId) || null;
  }
  const db = await openMusicDb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(MUSIC_STORE_NAME, 'readonly');
      const req = tx.objectStore(MUSIC_STORE_NAME).get(cleanId);
      req.onsuccess = () => {
        const blob = req.result?.blob || null;
        if (blob) blobMemoryCache.set(cleanId, blob);
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve(blob);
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
      resolve(null);
    }
  });
}

export async function deleteLocalAudioBlob(id) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return;
  blobMemoryCache.delete(cleanId);
  const db = await openMusicDb();
  if (!db) return;
  await new Promise(resolve => {
    try {
      const tx = db.transaction(MUSIC_STORE_NAME, 'readwrite');
      tx.objectStore(MUSIC_STORE_NAME).delete(cleanId);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve();
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve();
      };
    } catch {
      resolve();
    }
  });
}

function createNoiseBuffer(audioCtx, type = 'pink') {
  const sampleRate = audioCtx.sampleRate || 44100;
  const length = sampleRate * 4;
  const buffer = audioCtx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);
    if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        out[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = out[i];
        out[i] *= 2.6;
      }
    } else {
      // Paul Kellet pink noise approximation
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.07;
        b6 = white * 0.115926;
      }
    }
  }
  return buffer;
}

export function createMusicEngine({ root = globalThis, store, getContext } = {}) {
  const listeners = new Set();
  const objectUrlCache = new Map();

  let playing = false;
  let audioEl = null;
  let audioCtx = null;
  let ambientNodes = [];
  let ambientMasterGain = null;
  let lastError = '';

  function readStudio() {
    return (
      store?.get?.()?.musicStudio || {
        volume: 0.45,
        loopMode: 'list',
        autoPlayBound: true,
        activeTrackId: 'ambient:rain',
        tracks: [],
        charBindings: {},
      }
    );
  }

  function getAllTracks() {
    const studio = readStudio();
    const userTracks = Array.isArray(studio.tracks) ? studio.tracks : [];
    return [...AMBIENT_TRACKS, ...userTracks];
  }

  function findTrack(trackId) {
    const all = getAllTracks();
    return all.find(t => t.id === trackId) || all[0] || AMBIENT_TRACKS[0];
  }

  function emit() {
    const st = getState();
    for (const fn of listeners) {
      try {
        fn(st);
      } catch {
        // ignore listener error
      }
    }
  }

  function stopAmbientNodes() {
    for (const node of ambientNodes) {
      try {
        node.stop?.();
      } catch {
        // ignore
      }
      try {
        node.disconnect?.();
      } catch {
        // ignore
      }
    }
    ambientNodes = [];
    ambientMasterGain = null;
  }

  function stopAudioEl() {
    if (!audioEl) return;
    try {
      audioEl.pause?.();
    } catch {
      // ignore
    }
  }

  function startAmbientPreset(preset, volume) {
    stopAudioEl();
    stopAmbientNodes();

    const AudioCtxCtor = root?.AudioContext || root?.webkitAudioContext || globalThis.AudioContext;
    if (typeof AudioCtxCtor !== 'function') {
      // 无 WebAudio 环境（如纯 Node 单测）仍允许逻辑态播放
      return true;
    }

    if (!audioCtx) {
      audioCtx = new AudioCtxCtor();
    }
    if (audioCtx.state && audioCtx.state !== 'running') {
      void audioCtx.resume?.().catch(() => {});
    }

    const noiseType = preset === 'fire' || preset === 'waves' ? 'brown' : 'pink';
    const src = audioCtx.createBufferSource();
    src.buffer = createNoiseBuffer(audioCtx, noiseType);
    src.loop = true;

    const filter = audioCtx.createBiquadFilter();
    const masterGain = audioCtx.createGain();
    masterGain.gain.value = Math.max(0, Math.min(1, volume)) * 0.55;

    if (preset === 'rain') {
      filter.type = 'lowpass';
      filter.frequency.value = 1450;
      filter.Q.value = 0.6;
      src.connect(filter);
      filter.connect(masterGain);
    } else if (preset === 'fire') {
      filter.type = 'lowpass';
      filter.frequency.value = 280;
      filter.Q.value = 0.8;
      src.connect(filter);
      filter.connect(masterGain);
    } else if (preset === 'wind') {
      filter.type = 'bandpass';
      filter.frequency.value = 460;
      filter.Q.value = 1.4;
      const lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      ambientNodes.push(lfo, lfoGain);
      src.connect(filter);
      filter.connect(masterGain);
    } else {
      // waves
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      const swellGain = audioCtx.createGain();
      swellGain.gain.value = 0.65;
      const lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      lfo.frequency.value = 0.11;
      lfoGain.gain.value = 0.32;
      lfo.connect(lfoGain);
      lfoGain.connect(swellGain.gain);
      lfo.start();
      ambientNodes.push(lfo, lfoGain, swellGain);
      src.connect(filter);
      filter.connect(swellGain);
      swellGain.connect(masterGain);
    }

    masterGain.connect(audioCtx.destination);
    src.start();
    ambientMasterGain = masterGain;
    ambientNodes.push(src, filter, masterGain);
    return true;
  }

  function ensureAudioElement() {
    if (audioEl) return audioEl;
    const AudioCtor = root?.Audio || globalThis.Audio;
    if (typeof AudioCtor === 'function') {
      audioEl = new AudioCtor();
    } else if (root?.document?.createElement) {
      audioEl = root.document.createElement('audio');
    }
    if (!audioEl) return null;
    audioEl.preload = 'auto';
    audioEl.addEventListener?.('ended', () => {
      const studio = readStudio();
      if (studio.loopMode === 'one') {
        audioEl.currentTime = 0;
        void audioEl.play?.().catch(() => {});
      } else {
        void next();
      }
    });
    audioEl.addEventListener?.('error', () => {
      lastError = '当前音频无法播放，请确认外链直达音频文件或重新导入本地音频';
      playing = false;
      emit();
    });
    return audioEl;
  }

  async function resolveTrackMediaUrl(track) {
    if (track.source === 'url') {
      return track.url || '';
    }
    if (track.source === 'local') {
      if (objectUrlCache.has(track.id)) {
        return objectUrlCache.get(track.id);
      }
      const blob = await loadLocalAudioBlob(track.id);
      if (!blob) return '';
      const urlApi = root?.URL || globalThis.URL;
      if (typeof urlApi?.createObjectURL === 'function') {
        const objUrl = urlApi.createObjectURL(blob);
        objectUrlCache.set(track.id, objUrl);
        return objUrl;
      }
      return '';
    }
    return '';
  }

  async function play(trackId = '') {
    const studio = readStudio();
    const target = findTrack(trackId || studio.activeTrackId);
    if (!target) return false;
    lastError = '';

    if (studio.activeTrackId !== target.id) {
      store.update({ musicStudio: { ...studio, activeTrackId: target.id } }, { silent: true });
    }

    if (target.source === 'ambient') {
      startAmbientPreset(target.preset || 'rain', studio.volume);
      playing = true;
      emit();
      return true;
    }

    stopAmbientNodes();
    // 移动端用户手势保护：在异步读取 IndexedDB 前先同步准备 Audio 元素
    const elAudio = ensureAudioElement();
    const mediaUrl = await resolveTrackMediaUrl(target);
    if (!mediaUrl) {
      lastError = '音频文件缺失，请重新导入本地音频或检查链接';
      playing = false;
      emit();
      return false;
    }
    if (!elAudio) {
      playing = true;
      emit();
      return true;
    }
    if (elAudio.src !== mediaUrl) {
      elAudio.src = mediaUrl;
    }
    elAudio.volume = Math.max(0, Math.min(1, studio.volume));
    elAudio.loop = studio.loopMode === 'one';
    try {
      await elAudio.play?.();
      playing = true;
      emit();
      return true;
    } catch {
      lastError = '浏览器拦截了自动播放，请手动点一次播放键';
      playing = false;
      emit();
      return false;
    }
  }

  function pause() {
    stopAmbientNodes();
    stopAudioEl();
    playing = false;
    emit();
  }

  async function togglePlay() {
    if (playing) {
      pause();
      return false;
    }
    return play();
  }

  function pickNeighborTrack(delta) {
    const studio = readStudio();
    const cur = findTrack(studio.activeTrackId);
    const pool = cur?.source === 'ambient'
      ? AMBIENT_TRACKS
      : studio.tracks.length > 0
        ? studio.tracks
        : AMBIENT_TRACKS;
    if (pool.length <= 1) return pool[0] || AMBIENT_TRACKS[0];
    const idx = pool.findIndex(t => t.id === cur?.id);
    if (studio.loopMode === 'shuffle' && pool.length > 2) {
      let randIdx = idx;
      while (randIdx === idx) {
        randIdx = Math.floor(Math.random() * pool.length);
      }
      return pool[randIdx];
    }
    const nextIdx = (Math.max(0, idx) + delta + pool.length) % pool.length;
    return pool[nextIdx];
  }

  async function next() {
    const target = pickNeighborTrack(1);
    return play(target.id);
  }

  async function prev() {
    const target = pickNeighborTrack(-1);
    return play(target.id);
  }

  function setVolume(val) {
    const clamped = Math.max(0, Math.min(1, Number(val) || 0));
    const studio = readStudio();
    store.update({ musicStudio: { ...studio, volume: clamped } }, { silent: true });
    if (ambientMasterGain) {
      ambientMasterGain.gain.value = clamped * 0.55;
    }
    if (audioEl) {
      audioEl.volume = clamped;
    }
    emit();
  }

  function cycleLoopMode() {
    const order = ['list', 'one', 'shuffle'];
    const studio = readStudio();
    const idx = order.indexOf(studio.loopMode);
    const nextMode = order[(idx + 1) % order.length];
    store.update({ musicStudio: { ...studio, loopMode: nextMode } }, { silent: true });
    if (audioEl) {
      audioEl.loop = nextMode === 'one';
    }
    emit();
    return nextMode;
  }

  function getBoundTrackForActiveEntity() {
    const ent = getActiveArchiveEntity(getContext?.());
    if (!ent?.entityKey) return '';
    const studio = readStudio();
    return String(studio.charBindings?.[ent.entityKey] || '');
  }

  function bindTrackToActiveEntity(trackId) {
    const ent = getActiveArchiveEntity(getContext?.());
    if (!ent?.entityKey) return { ok: false };
    const studio = readStudio();
    const targetId =
      trackId === undefined ? String(studio.activeTrackId || '').trim() : String(trackId || '').trim();
    const nextBindings = { ...(studio.charBindings || {}) };
    if (!targetId) {
      delete nextBindings[ent.entityKey];
    } else {
      nextBindings[ent.entityKey] = targetId;
    }
    store.update({ musicStudio: { ...studio, charBindings: nextBindings } });
    emit();
    return { ok: true, entityName: ent.name, trackId: targetId };
  }

  function handleEntityChanged() {
    const s = store?.get?.();
    if (!s?.shellEnabled || !s?.modules?.musicPlayer) return;
    const studio = readStudio();
    if (!studio.autoPlayBound || !playing) return;
    const boundTrackId = getBoundTrackForActiveEntity();
    if (boundTrackId && boundTrackId !== studio.activeTrackId) {
      void play(boundTrackId);
    }
  }

  async function removeUserTrack(trackId) {
    const cleanId = String(trackId || '').trim();
    if (!cleanId) return;
    const studio = readStudio();
    const wasActive = studio.activeTrackId === cleanId;
    if (wasActive && playing) {
      pause();
    }
    if (objectUrlCache.has(cleanId)) {
      try {
        (root?.URL || globalThis.URL)?.revokeObjectURL?.(objectUrlCache.get(cleanId));
      } catch {
        // ignore
      }
      objectUrlCache.delete(cleanId);
    }
    await deleteLocalAudioBlob(cleanId);
    const nextTracks = (studio.tracks || []).filter(t => t.id !== cleanId);
    const nextBindings = { ...(studio.charBindings || {}) };
    for (const [k, v] of Object.entries(nextBindings)) {
      if (v === cleanId) delete nextBindings[k];
    }
    store.update({
      musicStudio: {
        ...studio,
        activeTrackId: wasActive ? 'ambient:rain' : studio.activeTrackId,
        tracks: nextTracks,
        charBindings: nextBindings,
      },
    });
    emit();
  }

  function getState() {
    const studio = readStudio();
    const activeTrack = findTrack(studio.activeTrackId);
    const activeEntity = getActiveArchiveEntity(getContext?.());
    const boundTrackId = activeEntity?.entityKey ? studio.charBindings?.[activeEntity.entityKey] || '' : '';
    return {
      playing,
      activeTrack,
      volume: studio.volume,
      loopMode: studio.loopMode,
      autoPlayBound: studio.autoPlayBound !== false,
      ambientTracks: AMBIENT_TRACKS,
      userTracks: studio.tracks || [],
      activeEntity,
      boundTrackId,
      lastError,
    };
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function destroy() {
    pause();
    for (const url of objectUrlCache.values()) {
      try {
        (root?.URL || globalThis.URL)?.revokeObjectURL?.(url);
      } catch {
        // ignore
      }
    }
    objectUrlCache.clear();
    if (audioCtx) {
      try {
        void audioCtx.close?.();
      } catch {
        // ignore
      }
      audioCtx = null;
    }
    audioEl = null;
    listeners.clear();
  }

  return {
    play,
    pause,
    togglePlay,
    next,
    prev,
    setVolume,
    cycleLoopMode,
    bindTrackToActiveEntity,
    getBoundTrackForActiveEntity,
    handleEntityChanged,
    removeUserTrack,
    getAllTracks,
    getState,
    subscribe,
    destroy,
  };
}
