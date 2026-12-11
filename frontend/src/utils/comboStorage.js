const STORAGE_KEY = 'sanal_kabin_combos_v1';

export function loadSavedCombos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveComboToStorage(combo) {
  const existing = loadSavedCombos();
  const next = [combo, ...existing.filter((c) => c.id !== combo.id)];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function deleteComboFromStorage(id) {
  const existing = loadSavedCombos();
  const next = existing.filter((c) => c.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
