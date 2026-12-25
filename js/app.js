import { ROOMS, WAVES, getRoom, stickerSrc } from "../data/rooms.js";
import * as audio from "./audio.js";
import * as store from "./storage.js";
import { exportRoomPNG } from "./export.js";

const state = {
  view: "home", // "home" | "room"
  roomId: "entrance",
  mode: "guided", // "guided" | "free"
  showAllWaves: false,
  showExtras: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  guidedUndo: [],
  freeUndo: [],
  selectedFreeUid: null,
  hintPieceId: null,
  hintTimer: null,
};

const $ = (sel) => document.querySelector(sel);
const els = {
  homeView: $("#homeView"),
  roomView: $("#roomView"),
  homeRoomsGrid: $("#homeRoomsGrid"),
  homeModeBtns: document.querySelectorAll("[data-home-mode]"),
  roomModeBtns: document.querySelectorAll("[data-room-mode]"),
  backHomeBtn: $("#backHomeBtn"),
  roomTitle: $("#roomTitle"),
  roomProgress: $("#roomProgress"),
  soundBtn: $("#soundBtn"),
  exportBtn: $("#exportBtn"),
  stageViewport: $("#stageViewport"),
  roomStage: $("#roomStage"),
  roomBg: $("#roomBg"),
  placedLayer: $("#placedLayer"),
  hintLayer: $("#hintLayer"),
  freeToolbar: $("#freeToolbar"),
  zoomInBtn: $("#zoomInBtn"),
  zoomOutBtn: $("#zoomOutBtn"),
  zoomResetBtn: $("#zoomResetBtn"),
  zoomLabel: $("#zoomResetBtn"),
  waveBar: $("#waveBar"),
  trayActions: $("#trayActions"),
  stickerTray: $("#stickerTray"),
  toast: $("#toast"),
  celebrateModal: $("#celebrateModal"),
  celebrateTitle: $("#celebrateTitle"),
  celebrateDesc: $("#celebrateDesc"),
  celebrateExportBtn: $("#celebrateExportBtn"),
  celebrateNextBtn: $("#celebrateNextBtn"),
  celebrateReplayBtn: $("#celebrateReplayBtn"),
  celebrateCloseBtn: $("#celebrateCloseBtn"),
};

// Toast helper
let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("visible"), 2200);
}

// Preferences init
function initPrefs() {
  const prefs = store.loadPrefs();
  state.mode = prefs.mode === "free" ? "free" : "guided";
  state.showAllWaves = !!prefs.showAllWaves;
  state.showExtras = !!prefs.showExtras;
  audio.setMuted(!!prefs.muted);
  updateSoundButton();
  syncModeToggles();
}

function updateSoundButton() {
  const muted = audio.isMuted();
  els.soundBtn.textContent = muted ? "🔇" : "🔊";
  els.soundBtn.setAttribute("aria-label", muted ? "تشغيل الصوت" : "كتم الصوت");
  els.soundBtn.title = muted ? "تشغيل الصوت" : "كتم الصوت";
}

function syncModeToggles() {
  els.homeModeBtns.forEach((b) => {
    const active = b.dataset.homeMode === state.mode;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  });
  els.roomModeBtns.forEach((b) => {
    const active = b.dataset.roomMode === state.mode;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  });
}

// Home rendering
function renderHome() {
  els.homeView.hidden = false;
  els.roomView.hidden = true;
  els.celebrateModal.hidden = true;
  state.view = "home";
  syncModeToggles();

  els.homeRoomsGrid.innerHTML = "";
  for (const room of ROOMS) {
    const placed = store.getGuidedRoom(room.id);
    const total = room.pieces.length;
    const freeItems = store.getFreeRoom(room.id);
    const pct = Math.round((placed.length / total) * 100);
    const done = placed.length >= total;

    const card = document.createElement("button");
    card.type = "button";
    card.className = "room-card";
    card.style.setProperty("--room-accent", room.accent);
    card.dataset.roomId = room.id;

    card.innerHTML = `
      <div class="room-card-img-wrap">
        <img src="${room.intro}" alt="${room.name}" loading="lazy" />
        ${done ? '<span class="room-badge done">مكتملة ✨</span>' : `<span class="room-badge">${placed.length} / ${total}</span>`}
      </div>
      <div class="room-card-body">
        <div class="room-card-title">${room.name}</div>
        <div class="room-card-sub">${room.subtitle}</div>
        <div class="room-card-bar"><span style="width:${pct}%"></span></div>
        ${freeItems.length ? `<div class="room-card-free">ترتيب حر: ${freeItems.length} قطعة</div>` : ""}
      </div>
    `;
    card.addEventListener("click", () => openRoom(room.id));
    els.homeRoomsGrid.appendChild(card);
  }
}

// Room view
function openRoom(roomId) {
  state.roomId = roomId;
  state.view = "room";
  state.guidedUndo = [];
  state.freeUndo = [];
  state.selectedFreeUid = null;
  clearHint();
  resetZoom();

  els.homeView.hidden = true;
  els.roomView.hidden = false;
  els.celebrateModal.hidden = true;

  const room = getRoom(roomId);
  els.roomTitle.textContent = room.name;
  els.roomBg.src = room.bg;
  els.roomBg.alt = room.name;

  syncModeToggles();
  renderRoom();
}

function getActiveWave(room, placedSet) {
  for (const w of WAVES) {
    const wavePieces = room.pieces.filter((p) => p.wave === w.id);
    if (wavePieces.some((p) => !placedSet.has(p.id))) {
      return w.id;
    }
  }
  return 3;
}

function renderRoom() {
  const room = getRoom(state.roomId);
  if (state.mode === "guided") {
    renderGuidedRoom(room);
  } else {
    renderFreeRoom(room);
  }
  applyStageTransform();
}

function renderGuidedRoom(room) {
  const placedIds = store.getGuidedRoom(room.id);
  const placedSet = new Set(placedIds);
  const total = room.pieces.length;
  els.roomProgress.textContent = `${placedIds.length} / ${total}`;
  els.freeToolbar.hidden = true;

  // Render placed pieces
  els.placedLayer.innerHTML = "";
  const sorted = room.pieces
    .filter((p) => placedSet.has(p.id))
    .sort((a, b) => a.z - b.z);

  for (const p of sorted) {
    const img = document.createElement("img");
    img.src = stickerSrc(room.id, p.id);
    img.alt = p.label;
    img.className = "placed-piece";
    img.draggable = false;
    img.dataset.pieceId = p.id;
    img.style.left = `${p.x}%`;
    img.style.top = `${p.y}%`;
    img.style.width = `${p.w}%`;
    img.style.zIndex = String(p.z);
    img.style.transform = p.flip ? "translate(-50%, -50%) scaleX(-1)" : "translate(-50%, -50%)";
    els.placedLayer.appendChild(img);
  }

  // Wave bar
  const activeWave = getActiveWave(room, placedSet);
  els.waveBar.hidden = false;
  els.waveBar.innerHTML = "";
  for (const w of WAVES) {
    const wPieces = room.pieces.filter((p) => p.wave === w.id);
    const wDone = wPieces.every((p) => placedSet.has(p.id));
    const pill = document.createElement("div");
    pill.className = "wave-pill" + (wDone ? " done" : w.id === activeWave ? " active" : "");
    pill.innerHTML = `<span>${wDone ? "✓" : w.id}</span> ${w.subtitle}`;
    els.waveBar.appendChild(pill);
  }

  // Actions
  els.trayActions.innerHTML = `
    <button type="button" class="action-btn" id="hintBtn">💡 تلميح</button>
    <button type="button" class="action-btn" id="undoBtn" ${placedIds.length === 0 ? "disabled" : ""}>↩️ تراجع</button>
    <button type="button" class="action-btn" id="waveToggleBtn">${state.showAllWaves ? "📋 حسب المرحلة" : "✨ عرض الكل"}</button>
    <button type="button" class="action-btn danger" id="resetBtn" ${placedIds.length === 0 ? "disabled" : ""}>🔄 إعادة</button>
  `;
  $("#hintBtn").addEventListener("click", handleHint);
  $("#undoBtn").addEventListener("click", handleGuidedUndo);
  $("#waveToggleBtn").addEventListener("click", () => {
    state.showAllWaves = !state.showAllWaves;
    store.savePrefs({ showAllWaves: state.showAllWaves });
    renderRoom();
  });
  $("#resetBtn").addEventListener("click", handleGuidedReset);

  // Tray
  const visiblePieces = room.pieces.filter((p) => {
    if (placedSet.has(p.id)) return false;
    return state.showAllWaves ? true : p.wave === activeWave;
  });

  els.stickerTray.innerHTML = "";
  if (visiblePieces.length === 0) {
    els.stickerTray.innerHTML = `<div class="tray-empty">أحسنتِ! اكتملت الغرفة بالكامل ✨</div>`;
  } else {
    for (const p of visiblePieces) {
      els.stickerTray.appendChild(createTrayCard(room.id, p, "guided"));
    }
  }
}

function renderFreeRoom(room) {
  const items = store.getFreeRoom(room.id);
  els.roomProgress.textContent = `${items.length} قطعة`;
  els.waveBar.hidden = true;
  clearHint();

  // Render placed free items
  els.placedLayer.innerHTML = "";
  const sorted = [...items].sort((a, b) => (a.z ?? 10) - (b.z ?? 10));
  for (const item of sorted) {
    const wrap = document.createElement("div");
    wrap.className = "free-piece" + (item.uid === state.selectedFreeUid ? " selected" : "");
    wrap.dataset.uid = item.uid;
    wrap.style.left = `${item.x}%`;
    wrap.style.top = `${item.y}%`;
    wrap.style.width = `${item.w}%`;
    wrap.style.zIndex = String(item.z ?? 10);

    const img = document.createElement("img");
    img.src = stickerSrc(room.id, item.pieceId);
    img.alt = item.label || item.pieceId;
    img.draggable = false;
    if (item.flip) img.style.transform = "scaleX(-1)";
    wrap.appendChild(img);

    wrap.addEventListener("pointerdown", (e) => startFreeItemDrag(e, item.uid));
    els.placedLayer.appendChild(wrap);
  }

  updateFreeToolbar(items);

  // Actions
  els.trayActions.innerHTML = `
    <button type="button" class="action-btn ${state.showExtras ? "active-pill" : ""}" id="extrasToggleBtn">
      ${state.showExtras ? "✨ إكسسوارات إضافية: مفعّلة" : "➕ إكسسوارات إضافية"}
    </button>
    <button type="button" class="action-btn" id="freeUndoBtn" ${state.freeUndo.length === 0 ? "disabled" : ""}>↩️ تراجع</button>
    <button type="button" class="action-btn danger" id="freeClearBtn" ${items.length === 0 ? "disabled" : ""}>🗑️ مسح</button>
  `;
  $("#extrasToggleBtn").addEventListener("click", () => {
    state.showExtras = !state.showExtras;
    store.savePrefs({ showExtras: state.showExtras });
    renderRoom();
  });
  $("#freeUndoBtn").addEventListener("click", handleFreeUndo);
  $("#freeClearBtn").addEventListener("click", handleFreeClear);

  // Tray
  const placedCounts = new Map();
  for (const it of items) {
    placedCounts.set(it.pieceId, (placedCounts.get(it.pieceId) || 0) + 1);
  }
  const list = state.showExtras ? [...room.pieces, ...room.extras] : room.pieces;
  els.stickerTray.innerHTML = "";
  for (const p of list) {
    const count = placedCounts.get(p.id) || 0;
    els.stickerTray.appendChild(createTrayCard(room.id, p, "free", count));
  }
}

function createTrayCard(roomId, piece, mode, placedCount = 0) {
  const card = document.createElement("div");
  card.className = "sticker-card" + (placedCount > 0 ? " used" : "");
  card.dataset.pieceId = piece.id;
  card.setAttribute("role", "button");
  card.setAttribute("tabindex", "0");
  card.innerHTML = `
    <div class="sticker-thumb">
      <img src="${stickerSrc(roomId, piece.id)}" alt="${piece.label}" draggable="false" />
      ${placedCount > 0 ? `<span class="sticker-count">${placedCount}</span>` : ""}
    </div>
    <span class="sticker-label">${piece.label}</span>
  `;
  card.addEventListener("pointerdown", (e) => startTrayDrag(e, piece, mode));
  return card;
}

// Hint logic (Guided Mode)
function clearHint() {
  state.hintPieceId = null;
  clearTimeout(state.hintTimer);
  els.hintLayer.innerHTML = "";
}

function showTargetSilhouette(room, piece, isPulse = false) {
  els.hintLayer.innerHTML = "";
  const box = document.createElement("div");
  box.className = "target-silhouette" + (isPulse ? " pulse" : "");
  box.style.left = `${piece.x}%`;
  box.style.top = `${piece.y}%`;
  box.style.width = `${piece.w}%`;
  box.style.zIndex = String(Math.max(piece.z, 35));

  const img = document.createElement("img");
  img.src = stickerSrc(room.id, piece.id);
  img.alt = "";
  img.draggable = false;
  if (piece.flip) img.style.transform = "scaleX(-1)";
  box.appendChild(img);
  els.hintLayer.appendChild(box);
}

function handleHint() {
  const room = getRoom(state.roomId);
  const placedSet = new Set(store.getGuidedRoom(room.id));
  const activeWave = getActiveWave(room, placedSet);
  const pool = room.pieces.filter((p) => !placedSet.has(p.id) && (state.showAllWaves || p.wave === activeWave));
  if (pool.length === 0) return;

  const target = pool[0];
  state.hintPieceId = target.id;
  showTargetSilhouette(room, target, true);
  showToast(`مكان «${target.label}» موضّح داخل الغرفة ✨`);

  // Highlight tray card
  const card = els.stickerTray.querySelector(`[data-piece-id="${target.id}"]`);
  if (card) {
    card.classList.add("hint-glow");
    card.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    setTimeout(() => card.classList.remove("hint-glow"), 2800);
  }

  clearTimeout(state.hintTimer);
  state.hintTimer = setTimeout(() => {
    if (state.hintPieceId === target.id) clearHint();
  }, 3200);
}

function handleGuidedUndo() {
  const room = getRoom(state.roomId);
  const placed = store.getGuidedRoom(room.id);
  if (placed.length === 0) return;
  const lastId = state.guidedUndo.pop() || placed[placed.length - 1];
  const next = placed.filter((id) => id !== lastId);
  store.saveGuidedRoom(room.id, next);
  clearHint();
  renderRoom();
  showToast("تم التراجع عن آخر قطعة");
}

function handleGuidedReset() {
  const room = getRoom(state.roomId);
  store.saveGuidedRoom(room.id, []);
  state.guidedUndo = [];
  clearHint();
  els.celebrateModal.hidden = true;
  renderRoom();
  showToast("تمت إعادة الغرفة من البداية");
}

// Free Mode actions & floating toolbar
function pushFreeUndo(items) {
  state.freeUndo.push(JSON.parse(JSON.stringify(items)));
  if (state.freeUndo.length > 25) state.freeUndo.shift();
}

function handleFreeUndo() {
  if (state.freeUndo.length === 0) return;
  const prev = state.freeUndo.pop();
  store.saveFreeRoom(state.roomId, prev);
  state.selectedFreeUid = null;
  renderRoom();
  showToast("تم التراجع");
}

function handleFreeClear() {
  const items = store.getFreeRoom(state.roomId);
  if (items.length === 0) return;
  pushFreeUndo(items);
  store.saveFreeRoom(state.roomId, []);
  state.selectedFreeUid = null;
  renderRoom();
  showToast("تم مسح الغرفة");
}

function updateFreeToolbar(items) {
  const sel = items.find((i) => i.uid === state.selectedFreeUid);
  if (!sel) {
    els.freeToolbar.hidden = true;
    return;
  }
  els.freeToolbar.hidden = false;
}

function modifySelectedFree(mutator) {
  const items = store.getFreeRoom(state.roomId);
  const idx = items.findIndex((i) => i.uid === state.selectedFreeUid);
  if (idx === -1) return;
  pushFreeUndo(items);
  const next = JSON.parse(JSON.stringify(items));
  mutator(next, idx);
  store.saveFreeRoom(state.roomId, next);
  renderRoom();
}

$("#ftSmaller").addEventListener("click", () => {
  modifySelectedFree((list, idx) => {
    list[idx].w = Math.max(4, +(list[idx].w * 0.88).toFixed(1));
  });
});
$("#ftLarger").addEventListener("click", () => {
  modifySelectedFree((list, idx) => {
    list[idx].w = Math.min(58, +(list[idx].w * 1.14).toFixed(1));
  });
});
$("#ftFront").addEventListener("click", () => {
  modifySelectedFree((list, idx) => {
    const maxZ = list.reduce((m, it) => Math.max(m, it.z ?? 10), 10);
    list[idx].z = Math.min(90, Math.max((list[idx].z ?? 10) + 4, maxZ + 1));
    list[idx].manualZ = true;
  });
});
$("#ftBack").addEventListener("click", () => {
  modifySelectedFree((list, idx) => {
    const minZ = list.reduce((m, it) => Math.min(m, it.z ?? 10), 10);
    list[idx].z = Math.max(1, Math.min((list[idx].z ?? 10) - 4, minZ - 1));
    list[idx].manualZ = true;
  });
});
$("#ftFlip").addEventListener("click", () => {
  modifySelectedFree((list, idx) => {
    list[idx].flip = !list[idx].flip;
  });
});
$("#ftRemove").addEventListener("click", () => {
  modifySelectedFree((list, idx) => {
    list.splice(idx, 1);
    state.selectedFreeUid = null;
  });
});

// Pointer helper: convert clientX/clientY to room percentage
function clientToRoomPct(clientX, clientY) {
  const rect = els.roomStage.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 100;
  const y = ((clientY - rect.top) / rect.height) * 100;
  return { x, y, inside: x >= 0 && x <= 100 && y >= 0 && y <= 100, rect };
}

function autoZForFree(piece, yPct) {
  if (piece.isRug || piece.id === "rug" || piece.id === "runner") return 2;
  return Math.max(6, Math.min(60, Math.round(8 + yPct * 0.45)));
}

// Drag from tray (both Guided & Free)
function startTrayDrag(e, piece, mode) {
  if (e.button !== 0 && e.pointerType === "mouse") return;
  e.preventDefault();
  audio.playPick();

  const room = getRoom(state.roomId);
  const isTouch = e.pointerType === "touch";
  const liftY = isTouch ? -44 : 0;

  const ghost = document.createElement("img");
  ghost.src = stickerSrc(room.id, piece.id);
  ghost.className = "drag-ghost";
  ghost.draggable = false;

  const stageRect = els.roomStage.getBoundingClientRect();
  const ghostW = Math.max(54, Math.min(240, (piece.w / 100) * stageRect.width));
  ghost.style.width = `${ghostW}px`;
  if (piece.flip) ghost.style.transform = "translate(-50%, -50%) scaleX(-1)";
  document.body.appendChild(ghost);

  const positionGhost = (cx, cy) => {
    ghost.style.left = `${cx}px`;
    ghost.style.top = `${cy + liftY}px`;
  };
  positionGhost(e.clientX, e.clientY);

  const snapRadius = isTouch ? 14 : 12;
  const glowRadius = snapRadius * 1.9;
  let silhouetteShown = false;

  const onMove = (ev) => {
    ev.preventDefault();
    positionGhost(ev.clientX, ev.clientY);
    if (mode === "guided") {
      const pos = clientToRoomPct(ev.clientX, ev.clientY + liftY);
      const dist = Math.hypot(pos.x - piece.x, pos.y - piece.y);
      if (dist <= glowRadius) {
        if (!silhouetteShown) {
          showTargetSilhouette(room, piece, false);
          silhouetteShown = true;
        }
        ghost.classList.toggle("near-snap", dist <= snapRadius);
      } else {
        if (silhouetteShown && state.hintPieceId !== piece.id) {
          els.hintLayer.innerHTML = "";
          silhouetteShown = false;
        }
        ghost.classList.remove("near-snap");
      }
    }
  };

  const onEnd = (ev) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onEnd);
    window.removeEventListener("pointercancel", onEnd);
    ghost.remove();

    const pos = clientToRoomPct(ev.clientX, ev.clientY + liftY);

    if (mode === "guided") {
      const dist = Math.hypot(pos.x - piece.x, pos.y - piece.y);
      if (dist <= snapRadius) {
        snapGuidedPiece(room, piece);
      } else {
        if (state.hintPieceId !== piece.id) els.hintLayer.innerHTML = "";
        if (pos.inside) audio.playSoftMiss();
      }
    } else {
      if (pos.inside) {
        const items = store.getFreeRoom(room.id);
        pushFreeUndo(items);
        const clampedX = Math.max(4, Math.min(96, +pos.x.toFixed(1)));
        const clampedY = Math.max(4, Math.min(96, +pos.y.toFixed(1)));
        const uid = `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const nextItem = {
          uid,
          pieceId: piece.id,
          label: piece.label,
          x: clampedX,
          y: clampedY,
          w: piece.w || 12,
          z: autoZForFree(piece, clampedY),
          flip: !!piece.flip,
          isRug: !!(piece.isRug || piece.id === "rug" || piece.id === "runner"),
        };
        store.saveFreeRoom(room.id, [...items, nextItem]);
        state.selectedFreeUid = uid;
        audio.playDropFree();
        renderRoom();
      }
    }
  };

  window.addEventListener("pointermove", onMove, { passive: false });
  window.addEventListener("pointerup", onEnd);
  window.addEventListener("pointercancel", onEnd);
}

function snapGuidedPiece(room, piece) {
  const prevPlaced = store.getGuidedRoom(room.id);
  const prevWave = getActiveWave(room, new Set(prevPlaced));
  const nextPlaced = Array.from(new Set([...prevPlaced, piece.id]));
  store.saveGuidedRoom(room.id, nextPlaced);
  state.guidedUndo.push(piece.id);
  clearHint();
  renderRoom();

  // Pop animation
  const placedEl = els.placedLayer.querySelector(`[data-piece-id="${piece.id}"]`);
  if (placedEl) {
    placedEl.classList.add("just-placed");
    setTimeout(() => placedEl.classList.remove("just-placed"), 420);
  }

  const nextWave = getActiveWave(room, new Set(nextPlaced));
  if (nextPlaced.length >= room.pieces.length) {
    audio.playRoomDone();
    openCelebration(room);
  } else if (nextWave > prevWave) {
    audio.playWaveDone();
    const wInfo = WAVES.find((w) => w.id === nextWave);
    showToast(`رائع! بدأت ${wInfo.title}: ${wInfo.subtitle} ✨`);
  } else {
    audio.playSnap();
  }
}

// Drag existing piece in Free Mode
function startFreeItemDrag(e, uid) {
  if (e.button !== 0 && e.pointerType === "mouse") return;
  e.stopPropagation();
  e.preventDefault();

  const room = getRoom(state.roomId);
  const items = store.getFreeRoom(room.id);
  const item = items.find((i) => i.uid === uid);
  if (!item) return;

  const startX = e.clientX;
  const startY = e.clientY;
  let moved = false;
  let undoSaved = false;

  const wrap = els.placedLayer.querySelector(`[data-uid="${uid}"]`);
  const origX = item.x;
  const origY = item.y;

  const onMove = (ev) => {
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!moved && Math.hypot(dx, dy) > 5) {
      moved = true;
      if (!undoSaved) {
        pushFreeUndo(items);
        undoSaved = true;
      }
      state.selectedFreeUid = uid;
      if (wrap) wrap.classList.add("dragging");
    }
    if (moved) {
      const rect = els.roomStage.getBoundingClientRect();
      const nx = Math.max(3, Math.min(97, +(origX + (dx / rect.width) * 100).toFixed(1)));
      const ny = Math.max(3, Math.min(97, +(origY + (dy / rect.height) * 100).toFixed(1)));
      item.x = nx;
      item.y = ny;
      if (!item.manualZ) item.z = autoZForFree(item, ny);
      if (wrap) {
        wrap.style.left = `${nx}%`;
        wrap.style.top = `${ny}%`;
        wrap.style.zIndex = String(item.z);
      }
    }
  };

  const onEnd = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onEnd);
    window.removeEventListener("pointercancel", onEnd);
    if (wrap) wrap.classList.remove("dragging");

    if (moved) {
      store.saveFreeRoom(room.id, items);
      audio.playDropFree();
      renderRoom();
    } else {
      state.selectedFreeUid = state.selectedFreeUid === uid ? null : uid;
      renderRoom();
    }
  };

  window.addEventListener("pointermove", onMove, { passive: false });
  window.addEventListener("pointerup", onEnd);
  window.addEventListener("pointercancel", onEnd);
}

// Click empty stage to deselect in Free Mode + Pan when zoomed
let panSession = null;
els.stageViewport.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".free-piece") || e.target.closest(".zoom-controls") || e.target.closest(".free-toolbar")) return;
  if (state.mode === "free" && state.selectedFreeUid) {
    state.selectedFreeUid = null;
    renderRoom();
  }
  if (state.zoom <= 1) return;
  panSession = { startX: e.clientX, startY: e.clientY, origPanX: state.panX, origPanY: state.panY };
});

window.addEventListener("pointermove", (e) => {
  if (!panSession) return;
  const maxPan = (state.zoom - 1) * 180;
  state.panX = Math.max(-maxPan, Math.min(maxPan, panSession.origPanX + (e.clientX - panSession.startX)));
  state.panY = Math.max(-maxPan, Math.min(maxPan, panSession.origPanY + (e.clientY - panSession.startY)));
  applyStageTransform();
});

window.addEventListener("pointerup", () => { panSession = null; });
window.addEventListener("pointercancel", () => { panSession = null; });

// Zoom controls
function applyStageTransform() {
  els.roomStage.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
  els.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
  els.stageViewport.classList.toggle("is-zoomed", state.zoom > 1);
}

function setZoom(next) {
  state.zoom = Math.max(1, Math.min(2.25, +next.toFixed(2)));
  if (state.zoom === 1) {
    state.panX = 0;
    state.panY = 0;
  }
  applyStageTransform();
}

function resetZoom() {
  state.zoom = 1;
  state.panX = 0;
  state.panY = 0;
  applyStageTransform();
}

els.zoomInBtn.addEventListener("click", () => setZoom(state.zoom + 0.25));
els.zoomOutBtn.addEventListener("click", () => setZoom(state.zoom - 0.25));
els.zoomResetBtn.addEventListener("click", resetZoom);

// Celebration modal
function openCelebration(room) {
  els.celebrateTitle.textContent = `اكتملت ${room.name}! ✨`;
  els.celebrateDesc.textContent = "ترتيب أنيق ومريح جداً! تقدرين تحفظين صورة الغرفة أو تنتقلين للغرفة التالية.";
  els.celebrateModal.hidden = false;
}

els.celebrateCloseBtn.addEventListener("click", () => { els.celebrateModal.hidden = true; });
els.celebrateReplayBtn.addEventListener("click", handleGuidedReset);
els.celebrateNextBtn.addEventListener("click", () => {
  const idx = ROOMS.findIndex((r) => r.id === state.roomId);
  const next = ROOMS[(idx + 1) % ROOMS.length];
  openRoom(next.id);
});
els.celebrateExportBtn.addEventListener("click", handleExport);

// Export PNG
async function handleExport() {
  const room = getRoom(state.roomId);
  showToast("جاري تجهيز صورة الغرفة...");
  try {
    await exportRoomPNG({
      room,
      mode: state.mode,
      guidedPlacedIds: store.getGuidedRoom(room.id),
      freeItems: store.getFreeRoom(room.id),
    });
    showToast("تم حفظ صورة الغرفة بنجاح 📸");
  } catch {
    showToast("تعذر حفظ الصورة، حاولي مرة ثانية");
  }
}

// Mode switching
function setMode(nextMode) {
  if (nextMode !== "guided" && nextMode !== "free") return;
  state.mode = nextMode;
  state.selectedFreeUid = null;
  clearHint();
  store.savePrefs({ mode: nextMode });
  syncModeToggles();
  if (state.view === "room") {
    renderRoom();
    showToast(nextMode === "guided" ? "وضع الترتيب المنظم ✨" : "وضع الترتيب الحر 🎨");
  }
}

els.homeModeBtns.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.homeMode)));
els.roomModeBtns.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.roomMode)));

els.backHomeBtn.addEventListener("click", renderHome);
els.exportBtn.addEventListener("click", handleExport);
els.soundBtn.addEventListener("click", () => {
  const next = !audio.isMuted();
  audio.setMuted(next);
  store.savePrefs({ muted: next });
  updateSoundButton();
});

// Boot
initPrefs();
renderHome();
