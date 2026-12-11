/**
 * SillyTavern 伴侣 (st-mate) · 沉浸背景音乐可拖拽悬浮窗 (#stm-music-float)
 *
 * 设计准则（与候场小游戏浮窗同源的移动端/桌面端双稳态架构）：
 * 1. 纯 `left` + `top` 视口像素级定位 + `getBoundingClientRect()` 自校准，彻底规避移动端 `bottom` 偏移错位或被输入栏遮挡；
 * 2. 顶部持久可拖拽标题栏（按住任意空白区自由拖移，自动记忆上次停靠位置 `stm_music_pos_v1`），无外部点击误关陷阱，点 `×`、再点侧边 `♪` 或按 ESC 收起（音乐继续后台播放）；
 * 3. 内置「白噪音」与「我的歌单」两栏切换，支持导入本地音频（IndexedDB）、添加直链 URL、音量滑杆、循环模式与当前角色专属 BGM 绑定；
 * 4. 全部 1.5px 单色细线图标（零彩色 Emoji），100% 跟随伴侣/酒馆 SmartTheme 配色。
 */

import { createIconNode } from '../core/icons.js?v=0.9.103';
import { createMusicTrackId, saveLocalAudioBlob } from '../core/music-engine.js?v=0.9.103';
import { toastMessage } from './host-actions.js?v=0.9.103';

const STORE_POS_KEY = 'stm_music_pos_v1';

const LOOP_MODE_LABELS = Object.freeze({
  list: '列表循环',
  one: '单曲循环',
  shuffle: '随机播放',
});

function readPref(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writePref(key, val) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage errors
  }
}

function clampMusicFloatPosition(left, top, width, height, viewport) {
  const vw = Math.max(280, Number(viewport?.width) || 390);
  const vh = Math.max(380, Number(viewport?.height) || 780);
  const minX = 8;
  const maxX = Math.max(minX, vw - width - 8);
  const minY = Math.max(8, Number(viewport?.topPad) || 52);
  const maxY = Math.max(minY, vh - height - 8);
  return {
    left: Math.round(Math.min(maxX, Math.max(minX, left))),
    top: Math.round(Math.min(maxY, Math.max(minY, top))),
  };
}

export function createMusicFloat({
  root = globalThis,
  store,
  musicEngine,
  onOpenStateChange = null,
} = {}) {
  let panelEl = null;
  let headEl = null;
  let headIconWrap = null;
  let headTitleEl = null;
  let bodyEl = null;

  let opened = false;
  let activeListTab = 'tracks'; // 'tracks' | 'ambient'（常用个人歌单放首位）
  let addUrlOpen = false;
  let urlNameDraft = '';
  let urlLinkDraft = '';
  let unsubEngine = null;
  let viewportBound = false;
  let keyBound = false;

  // 拖拽定位状态（与 games-float 同源，记住上次位置，手机/电脑均可自由拖移）
  let posLeft = null;
  let posTop = null;
  let dragState = null;

  function getDoc() {
    return root?.document || globalThis.document || null;
  }

  function getViewport() {
    const vv = root?.visualViewport;
    const width = Math.max(280, Number(vv?.width || root?.innerWidth || 390));
    const height = Math.max(380, Number(vv?.height || root?.innerHeight || 780));
    const offsetLeft = Number(vv?.offsetLeft) || 0;
    const offsetTop = Number(vv?.offsetTop) || 0;
    return { width, height, offsetLeft, offsetTop, topPad: 52 };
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

  function applyClampedPosition({ useInitialIfUnset = false } = {}) {
    if (!panelEl || panelEl.hidden || !panelEl.style) return;
    const vp = getViewport();
    const rect =
      typeof panelEl.getBoundingClientRect === 'function' ? panelEl.getBoundingClientRect() : null;
    const isDummyRect = rect && rect.width === 680 && rect.height === 800 && rect.top === 0 && rect.left === 0;
    const defaultW = vp.width <= 480 ? Math.min(316, vp.width - 20) : Math.min(312, vp.width - 24);
    const w = Math.max(230, Math.round(defaultW));
    const maxH = Math.max(240, Math.min(460, Math.round(vp.height - 116)));
    const h = Math.max(120, Math.min(maxH, Math.round((!isDummyRect && rect?.height) || 340)));

    if (posLeft === null || posTop === null) {
      const savedPos = readPref(STORE_POS_KEY, null);
      if (
        savedPos &&
        typeof savedPos.rx === 'number' &&
        typeof savedPos.ry === 'number' &&
        Number.isFinite(savedPos.rx) &&
        Number.isFinite(savedPos.ry)
      ) {
        posLeft = Math.round(savedPos.rx * Math.max(1, vp.width - w));
        posTop = Math.round(vp.topPad + savedPos.ry * Math.max(1, vp.height - vp.topPad - h));
      } else if (useInitialIfUnset) {
        if (vp.width > 640) {
          posLeft = vp.width - w - 58;
          posTop = 66;
        } else {
          // 手机端默认居中偏上，绝不被底栏或键盘挡住，按住标题栏可随手拖到任意位置
          posLeft = Math.round((vp.width - w) / 2);
          posTop = 62;
        }
      } else {
        posLeft = 12;
        posTop = 62;
      }
    }

    const clamped = clampMusicFloatPosition(posLeft, posTop, w, h, vp);
    posLeft = clamped.left;
    posTop = clamped.top;
    panelEl.style.right = 'auto';
    panelEl.style.bottom = 'auto';
    panelEl.style.width = `${Math.round(defaultW)}px`;
    panelEl.style.maxHeight = `${maxH}px`;
    panelEl.style.left = `${posLeft}px`;
    panelEl.style.top = `${posTop}px`;
  }

  function readPanelBox(vp) {
    const fallbackW = vp.width <= 480 ? Math.min(316, vp.width - 20) : Math.min(312, vp.width - 24);
    const styledW = Number.parseFloat(panelEl?.style?.width || '');
    const w = Math.max(230, Math.round(Number.isFinite(styledW) && styledW > 0 ? styledW : fallbackW));
    const rect =
      typeof panelEl?.getBoundingClientRect === 'function' ? panelEl.getBoundingClientRect() : null;
    const dummy = rect && rect.width === 680 && rect.height === 800 && rect.top === 0 && rect.left === 0;
    const maxH = Math.max(240, Math.min(460, Math.round(vp.height - 116)));
    const h = Math.max(120, Math.min(maxH, Math.round((!dummy && rect?.height) || 340)));
    return { w, h, maxH };
  }

  function persistCurrentPosition() {
    if (!panelEl || posLeft === null || posTop === null) return;
    const vp = getViewport();
    const { w, h } = readPanelBox(vp);
    const rx = Math.max(0, Math.min(1, posLeft / Math.max(1, vp.width - w)));
    const ry = Math.max(0, Math.min(1, (posTop - vp.topPad) / Math.max(1, vp.height - vp.topPad - h)));
    writePref(STORE_POS_KEY, { rx: Number(rx.toFixed(4)), ry: Number(ry.toFixed(4)) });
  }

  function bindHeaderDrag(handleEl) {
    handleEl.addEventListener('pointerdown', evt => {
      if (evt.button !== undefined && evt.button !== 0) return;
      const target = evt.target;
      if (target && typeof target.closest === 'function' && target.closest('.stm-mf-close-btn')) {
        return;
      }
      if (!panelEl) return;
      const rect =
        typeof panelEl.getBoundingClientRect === 'function' ? panelEl.getBoundingClientRect() : null;
      const startLeft = posLeft !== null ? posLeft : Math.round(rect?.left || 12);
      const startTop = posTop !== null ? posTop : Math.round(rect?.top || 62);
      dragState = {
        pointerId: evt.pointerId,
        startX: Number(evt.clientX) || 0,
        startY: Number(evt.clientY) || 0,
        originLeft: startLeft,
        originTop: startTop,
        moved: false,
      };
      panelEl.classList.add('is-dragging');
      try {
        handleEl.setPointerCapture?.(evt.pointerId);
      } catch {
        // ignore mock DOM
      }
    });

    handleEl.addEventListener('pointermove', evt => {
      if (!dragState || !panelEl) return;
      if (
        evt.pointerId !== undefined &&
        dragState.pointerId !== undefined &&
        evt.pointerId !== dragState.pointerId
      ) {
        return;
      }
      const dx = (Number(evt.clientX) || 0) - dragState.startX;
      const dy = (Number(evt.clientY) || 0) - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) < 5) return;
      dragState.moved = true;

      const vp = getViewport();
      const { w, h } = readPanelBox(vp);
      const clamped = clampMusicFloatPosition(
        dragState.originLeft + dx,
        dragState.originTop + dy,
        w,
        h,
        vp,
      );
      posLeft = clamped.left;
      posTop = clamped.top;
      panelEl.style.left = `${posLeft}px`;
      panelEl.style.top = `${posTop}px`;
    });

    const endDrag = () => {
      if (!dragState) return;
      const wasMoved = dragState.moved;
      dragState = null;
      panelEl?.classList.remove('is-dragging');
      if (wasMoved) {
        persistCurrentPosition();
      }
    };

    handleEl.addEventListener('pointerup', endDrag);
    handleEl.addEventListener('pointercancel', endDrag);
  }

  const onViewportResize = () => {
    if (isOpen()) {
      applyClampedPosition();
    }
  };

  function bindViewport() {
    if (viewportBound) return;
    viewportBound = true;
    root?.addEventListener?.('resize', onViewportResize, { passive: true });
    root?.visualViewport?.addEventListener?.('resize', onViewportResize, { passive: true });
  }

  function unbindViewport() {
    if (!viewportBound) return;
    viewportBound = false;
    root?.removeEventListener?.('resize', onViewportResize);
    root?.visualViewport?.removeEventListener?.('resize', onViewportResize);
  }

  const onDocKeyDown = evt => {
    if (evt?.key === 'Escape' && isOpen()) {
      evt.stopPropagation?.();
      close();
    }
  };

  function bindKey() {
    if (keyBound) return;
    const doc = getDoc();
    if (!doc) return;
    keyBound = true;
    doc.addEventListener?.('keydown', onDocKeyDown, true);
  }

  function unbindKey() {
    if (!keyBound) return;
    const doc = getDoc();
    keyBound = false;
    doc?.removeEventListener?.('keydown', onDocKeyDown, true);
  }

  function syncHead(st) {
    if (headIconWrap) {
      headIconWrap.classList.toggle('is-playing', Boolean(st?.playing));
    }
    if (headTitleEl) {
      headTitleEl.textContent = st?.activeTrack?.name || '背景音乐';
    }
  }

  function renderBody() {
    const doc = getDoc();
    if (!doc || !bodyEl || !musicEngine) return;
    const st = musicEngine.getState();
    const curTrack = st.activeTrack;

    syncHead(st);
    bodyEl.replaceChildren();

    if (st.lastError) {
      bodyEl.append(el('div', 'stm-mf-error', st.lastError));
    }

    // 1. 播控行（上一首 / 播放暂停 / 下一首 / 循环）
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
    bodyEl.append(ctrlBar);

    // 2. 音量条 + 当前角色专属 BGM 绑定条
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
    bodyEl.append(volRow);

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
      bodyEl.append(bindBar);
    }

    // 3. 双栏歌单切换：我的歌单（首位） ｜ 内置白噪音
    const tabRow = el('div', 'stm-mf-tabs');
    for (const tb of [
      { id: 'tracks', label: `我的歌单 (${st.userTracks.length})` },
      { id: 'ambient', label: '内置白噪音' },
    ]) {
      const b = el('button', `stm-mf-tab-btn${activeListTab === tb.id ? ' is-active' : ''}`, tb.label);
      b.type = 'button';
      b.dataset.musicTab = tb.id;
      b.addEventListener('click', () => {
        activeListTab = tb.id;
        renderBody();
      });
      tabRow.append(b);
    }
    bodyEl.append(tabRow);

    // 4. 曲目列表区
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
        row.append(copy);
        if (isCur && st.playing) {
          row.append(el('span', 'stm-mf-track-tag', '播放中'));
        }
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
            renderBody();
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
        renderBody();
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

    bodyEl.append(listBox);
  }

  function ensureDom() {
    const doc = getDoc();
    if (!doc?.body) return null;
    if (panelEl?.isConnected) return panelEl;

    const stale = doc.getElementById('stm-music-float');
    if (stale) stale.remove();

    panelEl = el('section', 'stm-music-float');
    panelEl.id = 'stm-music-float';
    panelEl.setAttribute('aria-label', '背景音乐播放器');
    panelEl.hidden = true;

    const stopProp = evt => evt.stopPropagation?.();
    panelEl.addEventListener('pointerdown', stopProp);
    panelEl.addEventListener('mousedown', stopProp);
    panelEl.addEventListener('touchstart', stopProp, { passive: true });

    // 持久可拖拽顶栏（按住任意空白区自由移动，重绘曲目不中断拖拽）
    headEl = el('header', 'stm-mf-head');
    headEl.title = '按住顶栏可自由拖动浮窗';
    const titleBox = el('div', 'stm-mf-title-box');
    const grip = createIconNode(doc, 'grip', 'stm-mf-grip');
    headIconWrap = createIconNode(doc, 'music', 'stm-mf-head-icon');
    headTitleEl = el('strong', 'stm-mf-track-name', '背景音乐');
    titleBox.append(grip, headIconWrap, headTitleEl);

    const closeBtn = el('button', 'stm-mf-close-btn', '×');
    closeBtn.type = 'button';
    closeBtn.title = '收起播放条（音乐保持播放）';
    closeBtn.setAttribute('aria-label', '收起背景音乐浮窗');
    closeBtn.addEventListener('click', evt => {
      evt.stopPropagation?.();
      close();
    });
    headEl.append(titleBox, closeBtn);
    bindHeaderDrag(headEl);

    bodyEl = el('div', 'stm-mf-body');
    panelEl.append(headEl, bodyEl);
    doc.body.append(panelEl);

    if (!unsubEngine && musicEngine?.subscribe) {
      unsubEngine = musicEngine.subscribe(() => {
        if (isOpen()) renderBody();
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
    panelEl.hidden = false;
    renderBody();
    applyClampedPosition({ useInitialIfUnset: true });
    bindViewport();
    bindKey();
    if (!wasOpen) {
      onOpenStateChange?.(true);
    }
  }

  function close() {
    if (!opened && panelEl?.hidden !== false) return;
    opened = false;
    addUrlOpen = false;
    dragState = null;
    panelEl?.classList.remove('is-dragging');
    unbindViewport();
    unbindKey();
    if (panelEl) panelEl.hidden = true;
    onOpenStateChange?.(false);
  }

  function toggle() {
    if (isOpen()) close();
    else open();
  }

  function refresh() {
    const s = store?.get?.();
    if (!s?.shellEnabled && isOpen()) {
      close();
      return;
    }
    if (isOpen()) {
      renderBody();
    }
  }

  function destroy() {
    close();
    unsubEngine?.();
    unsubEngine = null;
    panelEl?.remove();
    panelEl = null;
    headEl = null;
    headIconWrap = null;
    headTitleEl = null;
    bodyEl = null;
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
