import { useRef, useState } from 'react';
import { Camera, Loader2, Plus, Shirt, Trash2, X } from 'lucide-react';
import { CATEGORIES, CATEGORY_LABELS, normalizeCategory } from '../constants';
import { addWardrobeItem, deleteWardrobeItem } from '../api';

export default function WardrobeTab({ items, loading, onRefresh, onTryClothing }) {
  const fileRef = useRef(null);
  const [filter, setFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('shirt');
  const [newFile, setNewFile] = useState(null);
  const [newPreview, setNewPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const filtered =
    filter === 'all' ? items : items.filter((item) => normalizeCategory(item.category) === filter);

  const handleFileChange = (file) => {
    if (!file) return;
    setNewFile(file);
    setNewPreview(URL.createObjectURL(file));
    if (!newName) {
      setNewName(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newFile) {
      setError('Lütfen bir kıyafet fotoğrafı seçin.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await addWardrobeItem({
        imageFile: newFile,
        type: 'clothing',
        name: newName.trim() || 'Yeni Kıyafet',
        category: newCategory,
      });
      setModalOpen(false);
      setNewName('');
      setNewFile(null);
      setNewPreview('');
      await onRefresh();
    } catch (err) {
      setError(err.message || 'Kıyafet eklenemedi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteWardrobeItem(id);
      await onRefresh();
    } catch (err) {
      setError(err.message || 'Silme işlemi başarısız.');
    }
  };

  return (
    <>
      <div className="toolbar-row">
        <div className="quick-sample-row">
          <button
            type="button"
            className={`chip-btn ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            Tümü ({items.length})
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`chip-btn ${filter === cat.id ? 'active' : ''}`}
              onClick={() => setFilter(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="primary-btn"
        onClick={() => {
          setError('');
          setModalOpen(true);
        }}
      >
        <Plus size={20} />
        Gardıroba Kıyafet Ekle
      </button>

      {error && <div className="alert-banner error">{error}</div>}

      {loading ? (
        <div className="empty-state">
          <Loader2 size={28} className="spin" />
          <p>Gardırop yükleniyor...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <Shirt size={32} />
          <h3>Kıyafet Bulunamadı</h3>
          <p>
            Gardırobuna kıyafet ekleyerek AI Dene veya 3D Manken üzerinde tek dokunuşla deneyebilirsin.
          </p>
        </div>
      ) : (
        <div className="items-grid">
          {filtered.map((item) => (
            <article key={item.id} className="item-card">
              <div className="item-thumb-wrap">
                <img src={item.imageUrl} alt={item.name} className="item-thumb" />
                <span className="item-category-tag">
                  {CATEGORY_LABELS[item.category] || item.category}
                </span>
              </div>
              <div className="item-body">
                <h3 className="item-name">{item.name}</h3>
                <div className="item-actions">
                  <button
                    type="button"
                    className="try-item-btn"
                    onClick={() => onTryClothing(item)}
                  >
                    AI&apos;da Dene
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={`${item.name} sil`}
                    onClick={() => handleDelete(item.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="sheet-backdrop" onClick={() => setModalOpen(false)}>
          <form className="sheet-panel" onClick={(e) => e.stopPropagation()} onSubmit={handleAdd}>
            <div className="sheet-header">
              <h3>Yeni Kıyafet Ekle</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Kapat"
                onClick={() => setModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />

            <button
              type="button"
              className="secondary-btn"
              style={{ width: '100%', minHeight: 54 }}
              onClick={() => fileRef.current?.click()}
            >
              <Camera size={18} />
              {newFile ? 'Fotoğrafı Değiştir' : 'Kıyafet Fotoğrafı Seç'}
            </button>

            {newPreview && (
              <img
                src={newPreview}
                alt="Önizleme"
                style={{
                  width: '100%',
                  maxHeight: 220,
                  objectFit: 'contain',
                  borderRadius: 12,
                  background: '#0f0f13',
                }}
              />
            )}

            <div>
              <span className="section-label">Kıyafet Adı</span>
              <input
                type="text"
                className="text-input"
                placeholder="Örn: Siyah Blazer Ceket"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>

            <div>
              <span className="section-label">Kategori</span>
              <div className="quick-sample-row">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`chip-btn ${newCategory === cat.id ? 'active' : ''}`}
                    onClick={() => setNewCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {error && <div className="alert-banner error">{error}</div>}

            <button type="submit" className="primary-btn" disabled={submitting}>
              {submitting ? 'Kaydediliyor...' : 'Gardıroba Kaydet'}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
