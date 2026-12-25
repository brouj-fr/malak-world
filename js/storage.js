// حفظ مستقل لتقدم الترتيب المنظم والترتيب الحر في localStorage
const GUIDED_KEY = "malak_world_v2_guided";
const FREE_KEY = "malak_world_v2_free";
const PREFS_KEY = "malak_world_v2_prefs";

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function loadGuidedState() {
  return readJSON(GUIDED_KEY, {});
}

export function saveGuidedRoom(roomId, placedIds) {
  const all = loadGuidedState();
  all[roomId] = Array.from(new Set(placedIds));
  writeJSON(GUIDED_KEY, all);
}

export function getGuidedRoom(roomId) {
  const all = loadGuidedState();
  return Array.isArray(all[roomId]) ? all[roomId] : [];
}

export function loadFreeState() {
  return readJSON(FREE_KEY, {});
}

export function saveFreeRoom(roomId, items) {
  const all = loadFreeState();
  all[roomId] = items;
  writeJSON(FREE_KEY, all);
}

export function getFreeRoom(roomId) {
  const all = loadFreeState();
  return Array.isArray(all[roomId]) ? all[roomId] : [];
}

export function loadPrefs() {
  return readJSON(PREFS_KEY, { muted: false, mode: "guided", showAllWaves: false, showExtras: false });
}

export function savePrefs(partial) {
  const cur = loadPrefs();
  writeJSON(PREFS_KEY, { ...cur, ...partial });
}
