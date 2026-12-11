import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Heart,
  Loader2,
  Shirt,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { CATEGORIES, CATEGORY_LABELS, normalizeCategory } from '../constants';
import { addWardrobeItem, saveDefaultModel } from '../api';
import { runIdmVtonTryOn, toResizedDataUrl } from '../services/idmVtonClient';
import BeforeAfterCompare from './BeforeAfterCompare';

const PERSON_STORAGE_KEY = 'sanal-kabin-person-v1';

export default function TryOnTab({
  savedModel,
  onModelSaved,
  wardrobeClothes = [],
  onRefreshWardrobe,
  selectedWardrobeItem,
  onClearSelectedWardrobe,
  onSavedFavorite,
}) {
  const personInputRef = useRef(null);
  const clothingInputRef = useRef(null);

  const [personSource, setPersonSource] = useState(() => {
    try {
      return localStorage.getItem(PERSON_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [personFile, setPersonFile] = useState(null);

  const [clothingFile, setClothingFile] = useState(null);
  const [clothingPreview, setClothingPreview] = useState('');
  const [clothingLabel, setClothingLabel] = useState('');
  const [activeClothingId, setActiveClothingId] = useState(null);

  const [category, setCategory] = useState('shirt');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [savedCombo, setSavedCombo] = useState(false);
  const [savingCombo, setSavingCombo] = useState(false);

  // If no localStorage person photo yet, hydrate from backend savedModel
  useEffect(() => {
    if (!personSource && savedModel?.imageUrl) {
      setPersonSource(savedModel.imageUrl);
    }
  }, [personSource, savedModel]);

  // Sync when user selects an item from Gardırop tab
  useEffect(() => {
    if (selectedWardrobeItem) {
      setClothingFile(null);
      setActiveClothingId(selectedWardrobeItem.id);
      setClothingPreview(selectedWardrobeItem.imageUrl);
      setClothingLabel(selectedWardrobeItem.name || 'Gardırop Kıyafeti');
      setCategory(normalizeCategory(selectedWardrobeItem.category));
      setResult(null);
      setSavedCombo(false);
      onClearSelectedWardrobe?.();
    }
  }, [selectedWardrobeItem, onClearSelectedWardrobe]);

  const activePersonUrl = personSource || savedModel?.imageUrl || '';

  // Upload person photo -> persistently save to localStorage + backend /api/model
  const handlePersonSelect = async (file) => {
    if (!file) return;
    setError('');
    setResult(null);
    setPersonFile(file);

    try {
      const dataUrl = await toResizedDataUrl(file, 1024);
      setPersonSource(dataUrl);
      try {
        localStorage.setItem(PERSON_STORAGE_KEY, dataUrl);
      } catch {
        // Ignore quota errors
      }
      saveDefaultModel(file)
        .then((m) => m && onModelSaved?.(m))
        .catch(() => {});
    } catch {
      const localUrl = URL.createObjectURL(file);
      setPersonSource(localUrl);
    }
  };

  // Upload clothing photo -> auto-save to Gardırop + select immediately
  const handleClothingSelect = async (file) => {
    if (!file) return;
    const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Yeni Kıyafet';
    const localUrl = URL.createObjectURL(file);

    setClothingFile(file);
    setActiveClothingId(null);
    setClothingLabel(cleanName);
    setClothingPreview(localUrl);
    setResult(null);
    setError('');

    try {
      const saved = await addWardrobeItem({
        imageFile: file,
        type: 'clothing',
        name: cleanName,
        category,
      });
      if (saved?.id) {
        setActiveClothingId(saved.id);
        setClothingPreview(saved.imageUrl);
      }
      await onRefreshWardrobe?.();
    } catch {
      // Keep local preview even if save fails
    }
  };

  const handleTryOn = async () => {
    const personInput = personFile || activePersonUrl;
    const clothingInput = clothingFile || clothingPreview;
    if (!personInput || !clothingInput) {
      setError('Lütfen hem kendi fotoğrafınızı hem de kıyafet seçin.');
      return;
    }

    setLoading(true);
    setError('');
    setSavedCombo(false);

    try {
      const data = await runIdmVtonTryOn({
        personSource: personInput,
        clothingSource: clothingInput,
        category,
      });
      setResult(data);
    } catch (err) {
      setError(err.message || 'AI deneme sırasında bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToCombos = async () => {
    if (!result?.resultUrl || savedCombo || savingCombo) return;
    setSavingCombo(true);
    try {
      const name = clothingLabel
        ? `${clothingLabel} (${CATEGORY_LABELS[category] || category})`
        : `${CATEGORY_LABELS[category] || 'Kombin'} AI Denemesi`;
      await addWardrobeItem({
        imageUrl: result.resultUrl,
        type: 'result',
        name,
        category,
      });
      setSavedCombo(true);
      onSavedFavorite?.();
    } catch (err) {
      setError(err.message || 'Kombinler listesine kaydedilemedi.');
    } finally {
      setSavingCombo(false);
    }
  };

  const canTry = Boolean(activePersonUrl && (clothingFile || clothingPreview) && !loading);

  return (
    <>
      <div className="upload-grid">
        {/* Person Photo Card */}
        <div className={`upload-card ${activePersonUrl ? 'has-image' : ''}`}>
          <span className="upload-card-label">
            {activePersonUrl ? 'Kayıtlı Model' : '1. Kişi'}
          </span>
          <input
            ref={personInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handlePersonSelect(e.target.files?.[0])}
          />
          {activePersonUrl ? (
            <>
              <img src={activePersonUrl} alt="Kişi fotoğrafı" className="upload-preview" />
              <div className="card-actions-overlay">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => personInputRef.current?.click()}
                >
                  <Camera size={13} />
                  Değiştir
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  aria-label="Kayıtlı modeli kaldır"
                  onClick={() => {
                    setPersonFile(null);
                    setPersonSource('');
                    try {
                      localStorage.removeItem(PERSON_STORAGE_KEY);
                    } catch {
                      // ignore
                    }
                    setResult(null);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </>
          ) : (
            <div
              role="button"
              tabIndex={0}
              className="upload-placeholder"
              onClick={() => personInputRef.current?.click()}
              onKeyDown={(e) => e.key === 'Enter' && personInputRef.current?.click()}
            >
              <div className="upload-icon-circle">
                <User size={22} />
              </div>
              <strong>Kişi Fotoğrafı</strong>
              <span>Bir kez yükle, hep kalsın</span>
            </div>
          )}
        </div>

        {/* Clothing Photo Card */}
        <div className={`upload-card ${clothingPreview ? 'has-image' : ''}`}>
          <span className="upload-card-label">2. Kıyafet</span>
          <input
            ref={clothingInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handleClothingSelect(e.target.files?.[0])}
          />
          {clothingPreview ? (
            <>
              <img src={clothingPreview} alt="Kıyafet fotoğrafı" className="upload-preview" />
              <div className="card-actions-overlay">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => clothingInputRef.current?.click()}
                >
                  <Camera size={13} />
                  Değiştir
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  aria-label="Kıyafeti kaldır"
                  onClick={() => {
                    setClothingFile(null);
                    setActiveClothingId(null);
                    setClothingPreview('');
                    setClothingLabel('');
                    setResult(null);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </>
          ) : (
            <div
              role="button"
              tabIndex={0}
              className="upload-placeholder"
              onClick={() => clothingInputRef.current?.click()}
              onKeyDown={(e) => e.key === 'Enter' && clothingInputRef.current?.click()}
            >
              <div className="upload-icon-circle">
                <Shirt size={22} />
              </div>
              <strong>Kıyafet Seç</strong>
              <span>Yükle &amp; Gardıroba Ekle</span>
            </div>
          )}
        </div>
      </div>

      {/* Inline Wardrobe Strip: Kayıtlı Kıyafetlerim (Dokun & Dene) */}
      <section className="result-card">
        <div className="result-header">
          <span className="section-label" style={{ margin: 0 }}>
            Kayıtlı Kıyafetlerim (Dokun &amp; Dene)
          </span>
          <span style={{ fontSize: 11, color: '#94a3b8' }}>{wardrobeClothes.length} parça</span>
        </div>

        {wardrobeClothes.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>
            Bir kıyafet fotoğrafı yüklediğinde otomatik gardırobuna eklenir.
          </p>
        ) : (
          <div className="wardrobe-strip">
            {wardrobeClothes.map((item) => {
              const cat = normalizeCategory(item.category);
              const isSelected = activeClothingId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`strip-item ${isSelected ? 'active' : ''}`}
                  onClick={() => {
                    setClothingFile(null);
                    setActiveClothingId(item.id);
                    setClothingPreview(item.imageUrl);
                    setClothingLabel(item.name);
                    setCategory(cat);
                    setResult(null);
                    setError('');
                  }}
                >
                  <img src={item.imageUrl} alt={item.name} />
                  <span className="strip-badge">{CATEGORY_LABELS[cat]}</span>
                  <span className="strip-name">{item.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Category Selector */}
      <div>
        <span className="section-label">Kıyafet Kategorisi</span>
        <div className="quick-sample-row">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`chip-btn ${category === cat.id ? 'active' : ''}`}
              onClick={() => setCategory(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="alert-banner error">{error}</div>}

      {/* Try-On Button */}
      <button type="button" className="primary-btn" disabled={!canTry} onClick={handleTryOn}>
        {loading ? (
          <>
            <Loader2 size={20} className="spin" />
            Yapay zeka kıyafeti üzerine giydiriyor (15–30 sn)...
          </>
        ) : (
          <>
            <Sparkles size={20} />
            Üzerimde Dene (AI)
          </>
        )}
      </button>

      {/* Before / After Comparison Result */}
      {result && (
        <section className="result-card" aria-label="AI Deneme Sonucu">
          <div className="result-header">
            <h2 className="result-title">AI Deneme Sonucu</h2>
            <span className="status-pill">IDM-VTON AI</span>
          </div>

          <BeforeAfterCompare beforeUrl={activePersonUrl} afterUrl={result.resultUrl} />

          <div className="result-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={handleSaveToCombos}
              disabled={savedCombo || savingCombo}
            >
              {savedCombo ? <Check size={17} /> : <Heart size={17} />}
              {savedCombo ? 'Kombinlerde' : savingCombo ? 'Kaydediliyor...' : 'Kombinlere Kaydet'}
            </button>
            <a
              href={result.resultUrl}
              target="_blank"
              rel="noreferrer"
              download={`sanal-kabin-ai-${Date.now()}.png`}
              className="secondary-btn"
              style={{ textDecoration: 'none' }}
            >
              <Download size={17} />
              İndir
            </a>
          </div>
        </section>
      )}
    </>
  );
}
