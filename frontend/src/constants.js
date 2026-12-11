export const CATEGORIES = [
  { id: 'shirt', label: 'Tişört / Gömlek' },
  { id: 'coat', label: 'Kaban / Mont' },
  { id: 'dress', label: 'Elbise' },
  { id: 'pants', label: 'Pantolon / Eşofman' },
  { id: 'shoes', label: 'Ayakkabı' },
];

export const CATEGORY_LABELS = {
  shirt: 'Tişört / Gömlek',
  coat: 'Kaban / Mont',
  dress: 'Elbise',
  pants: 'Pantolon / Eşofman',
  shoes: 'Ayakkabı',
  // Legacy aliases
  top: 'Tişört / Gömlek',
  bottom: 'Pantolon / Eşofman',
};

export function normalizeCategory(cat) {
  if (cat === 'top') return 'shirt';
  if (cat === 'bottom') return 'pants';
  if (['shirt', 'coat', 'dress', 'pants', 'shoes'].includes(cat)) return cat;
  return 'shirt';
}
