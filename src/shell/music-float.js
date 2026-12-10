/**
 * SillyTavern 伴侣 (st-mate) · 沉浸背景音乐迷你控制浮窗 (#stm-music-float)
 *
 * 交互准则：
 * 1. 点击侧边悬浮球上的「♪」细线音符钮（或伴侣设置/魔法棒入口）呼出轻盈悬浮卡片，绝不遮挡正文阅读；
 * 2. 内置「白噪音」与「我的歌单」两栏切换，支持导入本地音频（IndexedDB）、添加直链 URL、音量滑杆、循环模式与当前角色专属 BGM 绑定；
 * 3. 点击浮窗外部或按 ESC 立即收起，音乐继续在后台丝滑播放，悬浮球「♪」保持柔和呼吸微光。
 */

import { createIconNode } from '../core/icons.js?v=0.9.99';
import { createMusicTrackId, saveLocalAudioBlob } from '../core/music-engine.js?v=0.9.99';
import { toastMessage } from './host-actions.js?v=0.9.99';

const LOOP_MODE_LABELS = Object.freeze({
  list: '列表循环',
  one: '单曲循环',
  shuffle: '随机播放',
});

export function createMusicFloat({
  root = globalThis,
  store,
  musicEngine,
  onOpenStateChange = null,
} = {}) {
  let panelEl = null;
  let opened = false;
  let activeListTab = 'ambient'; // 'ambient' | 'tracks'
  let addUrlOpen = false;
  let urlNameDraft = '';
  let urlLinkDraft = '';
  let unsubEngine = null;
  let outsideBound = false;
  let outsideBindTimer = 0;
  let lastOpenedAt = 0;
  let viewportBound = false;

  function getDoc() {
    return root?.document || globalThis.document || null;
  }

  function applyViewportBounds() {
    if (!panelEl || panelEl.hidden) return;
    const vv = root?.visualViewport;
    const vpW = Math.max(260, Number(vv?.width || root?.innerWidth || 390));
    const vpH = Math.max(360, Number(vv?.height || root?.innerHeight || 780));
    const ox = Number(vv?.offsetLeft) || 0;
    const oy = Number(vv?.offsetTop) || 0;
    if (!panelEl.style) return;

    if (vpW <= 480) {
      const margin = 12;
      const maxH = Math.max(220, Math.min(440, Math.round(vpH - 132)));
      panelEl.style.left = `${Math.round(ox + margin)}px`;
      panelEl.style.right = 'auto';
      panelEl.style.width = `${Math.max(236, Math.round(vpW - margin * 2))}px`;
      panelEl.style.maxHeight = `${maxH}px`;
      panelEl.style.top = 'auto';
      panelEl.style.bottom = `${Math.round(Math.max(72, vpH * 0.1))}px`;
    } else {
      panelEl.style.left = 'auto';
      panelEl.style.right = '54px';
      panelEl.style.width = `${Math.min(312, Math.round(vpW - 24))}px`;
      panelEl.style.maxHeight = `${Math.max(240, Math.min(470, Math.round(vpH - 120)))}px`;
      panelEl.style.top = 'auto';
      panelEl.style.bottom = `${Math.round(Math.max(84, oy + 84))}px`;
    }
  }

  function bindViewport() {
    if (viewportBound) return;
    viewportBound = true;
    root?.addEventListener?.('resize', applyViewportBounds, { passive: true });
    root?.visualViewport?.addEventListener?.('resize', applyViewportBounds, { passive: true });
  }

  function unbindViewport() {
    if (!viewportBound) return;
    viewportBound = false;
    root?.removeEventListener?.('resize', applyViewportBounds);
    root?.visualViewport?.removeEventListener?.('resize', applyViewportBounds);
  }

  function el(tag, className = '', text = '') {
    const node = getDoc().createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function isOpen() {
    return Boolean(opened && panelEl && !panelEl.hidden);
  }

  const onDocPointerDown = evt => {
    if (!isOpen() || !panelEl) return;
    // 移动端点击打开后 280ms 宽限期，防止同一次点击尾随的合成 pointerdown 立刻把刚弹出的播放条关掉
    if (Date.now() - lastOpenedAt < 280) return;
    const composedPath = typeof evt?.composedPath === 'function' ? evt.composedPath() : null;
    if (Array.isArray(composedPath) && composedPath.includes(panelEl)) return;
    const target = (Array.isArray(composedPath) && composedPath[0]) || evt?.target;
    if (target && panelEl.contains?.(target)) return;
    if (
      target &&
      typeof target.closest === 'function' &&
      (target.closest('.stm-float-music') || target.closest('#stm-wand-music-entry'))
    ) {
      return;
    }
    close();
  };

  function bindOutside() {
    if (outsideBound) return;
    const doc = getDoc();
    if (!doc) return;
    outsideBound = true;
    doc.addEventListener?.('pointerdown', onDocPointerDown, true);
  }

  function unbindOutside() {
    if (outsideBindTimer) {
      clearTimeout(outsideBindTimer);
      outsideBindTimer = 0;
    }
    if (!outsideBound) return;
    const doc = getDoc();
    outsideBound = false;
    doc?.removeEventListener?.('pointerdown', onDocPointerDown, true);
  }

  function render() {
    const doc = getDoc();
    if (!doc || !panelEl || !musicEngine) return;
    const st = musicEngine.getState();
    const curTrack = st.activeTrack;

    panelEl.replaceChildren();

    // 1. 顶部当前曲目与关闭键
    const head = el('div', 'stm-mf-head');
    const titleBox = el('div', 'stm-mf-title-box');
    titleBox.append(
      createIconNode(doc, 'music', `stm-mf-head-icon${st.playing ? ' is-playing' : ''}`),
      el('strong', 'stm-mf-track-name', curTrack?.name || '背景音乐'),
    );
    const closeBtn = el('button', 'stm-mf-close-btn', '×');
    closeBtn.type = 'button';
    closeBtn.title = '收起播放条（音乐保持播放）';
    closeBtn.addEventListener('click', close);
    head.append(titleBox, closeBtn);
    panelEl.append(head);

    if (st.lastError) {
      panelEl.append(el('div', 'stm-mf-error', st.lastError));
    }

    // 2. 播控行（上一首 / 播放暂停 / 下一首 / 循环）
    const ctrlBar = el('div', 'stm-mf-controls');
    const prevBtn = el('button', 'stm-mf-ctrl-btn stm-mf-prev-btn');
    prevBtn.type = 'button';
    prevBtn.title = '上一首';
    prevBtn.append(createIconNode(doc, 'skipprev', 'stm-mf-svg'));
    prevBtn.addEventListener('click', () => {
      void musicEngine.prev();
    });

    const playBtn = el('button', `stm-mf-play-btn${st.playing ? ' is-playing' : ''}`);
    playBtn.type = 'button';
    playBtn.title = st.playing ? '暂停' : '播放';
    playBtn.setAttribute('aria-label', playBtn.title);
    playBtn.append(createIconNode(doc, st.playing ? 'pause' : 'play', 'stm-mf-svg'));
    playBtn.addEventListener('click', () => {
      void musicEngine.togglePlay();
    });

    const nextBtn = el('button', 'stm-mf-ctrl-btn stm-mf-next-btn');
    nextBtn.type = 'button';
    nextBtn.title = '下一首';
    nextBtn.append(createIconNode(doc, 'skipnext', 'stm-mf-svg'));
    nextBtn.addEventListener('click', () => {
      void musicEngine.next();
    });

    const loopBtn = el('button', 'stm-mf-loop-btn', LOOP_MODE_LABELS[st.loopMode] || '列表循环');
    loopBtn.type = 'button';
    loopBtn.title = '切换循环模式';
    loopBtn.addEventListener('click', () => {
      const nextMode = musicEngine.cycleLoopMode();
      toastMessage(`已切换为「${LOOP_MODE_LABELS[nextMode] || nextMode}」`, 'info');
    });

    ctrlBar.append(prevBtn, playBtn, nextBtn, loopBtn);
    panelEl.append(ctrlBar);

    // 3. 音量条 + 当前角色专属 BGM 绑定条
    const volRow = el('div', 'stm-mf-vol-row');
    volRow.append(createIconNode(doc, 'volume', 'stm-mf-vol-icon'));
    const volInput = el('input', 'stm-mf-vol-slider');
    volInput.type = 'range';
    volInput.min = '0';
    volInput.max = '100';
    volInput.step = '1';
    volInput.value = String(Math.round((st.volume ?? 0.45) * 100));
    volInput.setAttribute('aria-label', '背景音乐音量');
    volInput.addEventListener('input', () => {
      musicEngine.setVolume(Number(volInput.value) / 100);
    });
    volRow.append(volInput, el('span', 'stm-mf-vol-pct', `${Math.round((st.volume ?? 0.45) * 100)}%`));
    panelEl.append(volRow);

    if (st.activeEntity && curTrack) {
      const isBoundCur = st.boundTrackId === curTrack.id;
      const bindBar = el('div', 'stm-mf-bind-bar');
      bindBar.append(
        el(
          'span',
          'stm-mf-bind-label',
          isBoundCur
            ? `已绑为「${st.activeEntity.name}」专属 BGM`
            : `可把当前曲目绑给「${st.activeEntity.name}」`,
        ),
      );
      const bindBtn = el(
        'button',
        `stm-row-inline-btn stm-mf-bind-btn${isBoundCur ? ' is-active' : ''}`,
        isBoundCur ? '解绑' : '绑给此卡',
      );
      bindBtn.type = 'button';
      bindBtn.addEventListener('click', () => {
        if (isBoundCur) {
          musicEngine.bindTrackToActiveEntity('');
          toastMessage(`已解除「${st.activeEntity.name}」的 BGM 绑定`, 'info');
        } else {
          musicEngine.bindTrackToActiveEntity(curTrack.id);
          toastMessage(`已将「${curTrack.name}」绑定为「${st.activeEntity.name}」专属 BGM`, 'success');
        }
      });
      bindBar.append(bindBtn);
      panelEl.append(bindBar);
    }

    // 4. 双栏歌单切换：白噪音 ｜ 我的歌单
    const tabRow = el('div', 'stm-mf-tabs');
    for (const tb of [
      { id: 'ambient', label: '内置白噪音' },
      { id: 'tracks', label: `我的歌单 (${st.userTracks.length})` },
    ]) {
      const b = el('button', `stm-mf-tab-btn${activeListTab === tb.id ? ' is-active' : ''}`, tb.label);
      b.type = 'button';
      b.dataset.musicTab = tb.id;
      b.addEventListener('click', () => {
        activeListTab = tb.id;
        render();
      });
      tabRow.append(b);
    }
    panelEl.append(tabRow);

    // 5. 曲目列表区
    const listBox = el('div', 'stm-mf-list');
    if (activeListTab === 'ambient') {
      for (const item of st.ambientTracks) {
        const isCur = curTrack?.id === item.id;
        const row = el('button', `stm-mf-track-row${isCur ? ' is-active' : ''}`);
        row.type = 'button';
        row.dataset.trackId = item.id;
        const copy = el('div', 'stm-mf-track-copy');
        copy.append(
          el('strong', 'stm-mf-track-title', item.name),
          el('span', 'stm-mf-track-sub', item.sub),
        );
        row.append(
          copy,
          el('span', 'stm-mf-track-tag', isCur && st.playing ? '播放中' : '0KB'),
        );
        row.addEventListener('click', () => {
          if (isCur && st.playing) {
            musicEngine.pause();
          } else {
            void musicEngine.play(item.id);
          }
        });
        listBox.append(row);
      }
    } else {
      // 我的歌单操作条：导入本地音频 + 添加直链
      const toolRow = el('div', 'stm-mf-user-tools');
      const fileInput = el('input', 'stm-mf-file-input');
      fileInput.type = 'file';
      fileInput.accept = 'audio/*,.mp3,.m4a,.ogg,.wav,.flac';
      fileInput.multiple = true;
      fileInput.hidden = true;
      fileInput.addEventListener('change', async () => {
        const files = Array.from(fileInput.files || []);
        fileInput.value = '';
        if (files.length === 0) return;
        let addedCount = 0;
        const studio = store.get().musicStudio;
        const nextTracks = [...(studio.tracks || [])];
        let firstNewId = '';
        for (const f of files) {
          const id = createMusicTrackId();
          const saveRes = await saveLocalAudioBlob(id, f);
          if (!saveRes.ok) {
            toastMessage(
              saveRes.reason === 'too_large'
                ? `「${f.name}」超过 35MB 上限，已跳过`
                : `无法读取「${f.name}」`,
              'warning',
            );
            continue;
          }
          const cleanName = String(f.name || '本地音频').replace(/\.[^.]+$/, '').trim().slice(0, 48) || '本地音频';
          nextTracks.push({ id, name: cleanName, source: 'local', url: '', createdAt: Date.now() });
          if (!firstNewId) firstNewId = id;
          addedCount += 1;
        }
        if (addedCount > 0) {
          store.update({ musicStudio: { ...studio, tracks: nextTracks } });
          toastMessage(`已导入 ${addedCount} 首本地音频`, 'success');
          if (firstNewId) {
            void musicEngine.play(firstNewId);
          } else {
            render();
          }
        }
      });

      const importBtn = el('button', 'stm-pill-btn stm-mf-import-btn', '+ 导入本地音频');
      importBtn.type = 'button';
      importBtn.addEventListener('click', () => fileInput.click());

      const urlToggleBtn = el(
        'button',
        `stm-pill-btn stm-mf-url-toggle-btn${addUrlOpen ? ' is-active' : ''}`,
        addUrlOpen ? '收起' : '+ 音频直链',
      );
      urlToggleBtn.type = 'button';
      urlToggleBtn.addEventListener('click', () => {
        addUrlOpen = !addUrlOpen;
        render();
      });
      toolRow.append(importBtn, urlToggleBtn, fileInput);
      listBox.append(toolRow);

      if (addUrlOpen) {
        const form = el('div', 'stm-mf-url-form');
        const nameIn = el('input', 'stm-mf-input stm-mf-url-name');
        nameIn.type = 'text';
        nameIn.placeholder = '曲目名称（如：古风钢琴）';
        nameIn.value = urlNameDraft;
        nameIn.addEventListener('input', () => {
          urlNameDraft = nameIn.value;
        });

        const linkIn = el('input', 'stm-mf-input stm-mf-url-link');
        linkIn.type = 'url';
        linkIn.placeholder = '音频直链（https://...mp3 / ogg / m4a）';
        linkIn.value = urlLinkDraft;
        linkIn.addEventListener('input', () => {
          urlLinkDraft = linkIn.value;
        });

        const addBtn = el('button', 'stm-pill-btn is-primary stm-mf-url-save-btn', '添加到歌单');
        addBtn.type = 'button';
        addBtn.addEventListener('click', () => {
          const cleanName = String(urlNameDraft || '').trim().slice(0, 48);
          const cleanUrl = String(urlLinkDraft || '').trim();
          if (!cleanName || !/^https?:\/\//i.test(cleanUrl)) {
            toastMessage('请填写曲目名称与有效的 https:// 音频直链', 'info');
            return;
          }
          const id = createMusicTrackId();
          const studio = store.get().musicStudio;
          const nextTracks = [
            ...(studio.tracks || []),
            { id, name: cleanName, source: 'url', url: cleanUrl, createdAt: Date.now() },
          ];
          urlNameDraft = '';
          urlLinkDraft = '';
          addUrlOpen = false;
          store.update({ musicStudio: { ...studio, tracks: nextTracks } });
          toastMessage(`已添加「${cleanName}」`, 'success');
          void musicEngine.play(id);
        });

        form.append(nameIn, linkIn, addBtn);
        listBox.append(form);
      }

      if (st.userTracks.length === 0) {
        listBox.append(
          el(
            'div',
            'stm-mf-empty',
            '还没有添加自定义曲目，可导入本机 MP3/M4A 音频或粘贴直链播放（离线存本机不占酒馆配置）。',
          ),
        );
      } else {
        for (const item of st.userTracks) {
          const isCur = curTrack?.id === item.id;
          const row = el('div', `stm-mf-track-row is-user${isCur ? ' is-active' : ''}`);
          row.dataset.trackId = item.id;

          const playPart = el('button', 'stm-mf-track-hit');
          playPart.type = 'button';
          playPart.append(
            el('strong', 'stm-mf-track-title', item.name),
            el(
              'span',
              'stm-mf-track-sub',
              isCur && st.playing ? '播放中' : item.source === 'local' ? '本地音频' : '直链音频',
            ),
          );
          playPart.addEventListener('click', () => {
            if (isCur && st.playing) {
              musicEngine.pause();
            } else {
              void musicEngine.play(item.id);
            }
          });

          const delBtn = el('button', 'stm-row-inline-btn is-danger stm-mf-del-track-btn', '删');
          delBtn.type = 'button';
          delBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            void musicEngine.removeUserTrack(item.id);
          });

          row.append(playPart, delBtn);
          listBox.append(row);
        }
      }
    }

    panelEl.append(listBox);
  }

  function ensureDom() {
    const doc = getDoc();
    if (!doc?.body) return null;
    if (panelEl?.isConnected) return panelEl;

    panelEl = doc.getElementById('stm-music-float') || el('section', 'stm-music-float');
    panelEl.id = 'stm-music-float';
    panelEl.setAttribute('aria-label', '背景音乐播放器');
    panelEl.hidden = true;
    const stopProp = evt => evt.stopPropagation?.();
    panelEl.addEventListener('pointerdown', stopProp);
    panelEl.addEventListener('mousedown', stopProp);
    panelEl.addEventListener('touchstart', stopProp, { passive: true });
    doc.body.append(panelEl);

    if (!unsubEngine && musicEngine?.subscribe) {
      unsubEngine = musicEngine.subscribe(() => {
        if (isOpen()) render();
      });
    }
    return panelEl;
  }

  function open() {
    if (store && !store.get()?.shellEnabled) return;
    ensureDom();
    if (!panelEl) return;
    const wasOpen = isOpen();
    opened = true;
    lastOpenedAt = Date.now();
    panelEl.hidden = false;
    applyViewportBounds();
    render();
    bindViewport();
    if (outsideBindTimer) {
      clearTimeout(outsideBindTimer);
      outsideBindTimer = 0;
    }
    outsideBindTimer = setTimeout(() => {
      outsideBindTimer = 0;
      if (isOpen()) bindOutside();
    }, 0);
    if (!wasOpen) {
      onOpenStateChange?.(true);
    }
  }

  function close() {
    if (!opened && panelEl?.hidden !== false) return;
    opened = false;
    addUrlOpen = false;
    unbindOutside();
    unbindViewport();
    if (panelEl) panelEl.hidden = true;
    onOpenStateChange?.(false);
  }

  function toggle() {
    if (isOpen()) close();
    else open();
  }

  function refresh() {
    const s = store?.get?.();
    if ((!s?.shellEnabled || !s?.modules?.musicPlayer) && isOpen()) {
      close();
      return;
    }
    if (isOpen()) render();
  }

  function destroy() {
    close();
    unsubEngine?.();
    unsubEngine = null;
    panelEl?.remove();
    panelEl = null;
  }

  return {
    open,
    close,
    toggle,
    isOpen,
    refresh,
    destroy,
  };
}
