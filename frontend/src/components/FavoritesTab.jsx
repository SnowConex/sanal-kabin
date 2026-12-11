import { useState } from 'react';
import { Box, Download, Heart, Loader2, Trash2, X } from 'lucide-react';
import { deleteWardrobeItem } from '../api';
import { deleteComboFromStorage, loadSavedCombos } from '../utils/comboStorage';

export default function FavoritesTab({ items, loading, onRefresh, onOpenCombo }) {
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [localCombos, setLocalCombos] = useState(() => loadSavedCombos());

  // Merge localStorage 3D combos with backend result items (deduplicated by id)
  const combosById = new Map();
  localCombos.forEach((c) => {
    combosById.set(c.id, {
      id: c.id,
      name: c.name,
      imageUrl: c.snapshotUrl,
      slots: c.slots || null,
      look: c.look || null,
      shoes: c.shoes || null,
      is3DCombo: true,
    });
  });
  items.forEach((item) => {
    if (!combosById.has(item.id)) {
      combosById.set(item.id, {
        id: item.id,
        name: item.name,
        imageUrl: item.imageUrl,
        look: { textureUrl: item.imageUrl, color: '#ffffff' },
        shoes: null,
        is3DCombo: false,
      });
    } else {
      const existing = combosById.get(item.id);
      if (item.imageUrl && !existing.imageUrl?.startsWith('/api')) {
        existing.imageUrl = item.imageUrl;
      }
    }
  });

  const allCombos = Array.from(combosById.values());

  const handleDelete = async (id) => {
    try {
      setLocalCombos(deleteComboFromStorage(id));
      await deleteWardrobeItem(id).catch(() => {});
      if (selected?.id === id) setSelected(null);
      await onRefresh();
    } catch (err) {
      setError(err.message || 'Kombin silinemedi.');
    }
  };

  return (
    <>
      {error && <div className="alert-banner error">{error}</div>}

      {loading && allCombos.length === 0 ? (
        <div className="empty-state">
          <Loader2 size={28} className="spin" />
          <p>Kombinler yükleniyor...</p>
        </div>
      ) : allCombos.length === 0 ? (
        <div className="empty-state">
          <Heart size={32} />
          <h3>Henüz Kayıtlı Kombin Yok</h3>
          <p>
            3D Manken sekmesinde kıyafetleri giydirdikten sonra &ldquo;Kombini Kaydet&rdquo;
            butonuna dokunarak kombinlerini burada saklayabilirsin.
          </p>
        </div>
      ) : (
        <div className="items-grid">
          {allCombos.map((combo) => (
            <article key={combo.id} className="item-card">
              <div
                className="item-thumb-wrap"
                style={{ cursor: 'pointer' }}
                onClick={() => setSelected(combo)}
              >
                <img src={combo.imageUrl} alt={combo.name} className="item-thumb" />
                <span className="item-category-tag">3D Kombin</span>
              </div>
              <div className="item-body">
                <h3 className="item-name">{combo.name}</h3>
                <div className="item-actions">
                  <button
                    type="button"
                    className="try-item-btn"
                    onClick={() => onOpenCombo?.(combo)}
                  >
                    3D&apos;de Aç
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={`${combo.name} sil`}
                    onClick={() => handleDelete(combo.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <div className="sheet-backdrop" onClick={() => setSelected(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h3>{selected.name}</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Kapat"
                onClick={() => setSelected(null)}
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={selected.imageUrl}
              alt={selected.name}
              style={{
                width: '100%',
                maxHeight: '55dvh',
                objectFit: 'contain',
                borderRadius: 14,
                background: '#0f0f13',
              }}
            />
            <button
              type="button"
              className="primary-btn"
              onClick={() => {
                onOpenCombo?.(selected);
                setSelected(null);
              }}
            >
              <Box size={18} />
              3D&apos;de Aç
            </button>
            <div className="result-actions">
              <a
                href={selected.imageUrl}
                download={`sanal-kabin-${selected.id}.png`}
                className="secondary-btn"
                style={{ textDecoration: 'none' }}
              >
                <Download size={17} />
                İndir
              </a>
              <button
                type="button"
                className="secondary-btn"
                style={{ color: '#fca5a5', borderColor: 'rgba(239, 68, 68, 0.35)' }}
                onClick={() => handleDelete(selected.id)}
              >
                <Trash2 size={17} />
                Sil
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
