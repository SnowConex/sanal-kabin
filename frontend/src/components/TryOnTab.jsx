import { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Camera,
  Check,
  Download,
  Heart,
  Loader2,
  Save,
  Shirt,
  Sparkles,
  Trash2,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { CATEGORIES, CATEGORY_LABELS } from '../constants';
import { addWardrobeItem, runTryOn, saveDefaultModel } from '../api';
import { createSampleClothingFile, createSamplePersonFile } from '../utils/sampleImages';
import BeforeAfterCompare from './BeforeAfterCompare';

export default function TryOnTab({
  savedModel,
  onModelSaved,
  wardrobeClothes,
  selectedWardrobeItem,
  onClearSelectedWardrobe,
  onSavedFavorite,
}) {
  const personInputRef = useRef(null);
  const clothingInputRef = useRef(null);

  const [personFile, setPersonFile] = useState(null);
  const [personPreview, setPersonPreview] = useState('');
  const [savingModel, setSavingModel] = useState(false);
  const [modelSavedFeedback, setModelSavedFeedback] = useState(false);

  const [clothingFile, setClothingFile] = useState(null);
  const [clothingPreview, setClothingPreview] = useState('');
  const [clothingId, setClothingId] = useState(null);
  const [clothingLabel, setClothingLabel] = useState('');

  const [category, setCategory] = useState('top');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [savedFav, setSavedFav] = useState(false);
  const [savingFav, setSavingFav] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Sync when user clicks "Dene" from Gardırop tab
  useEffect(() => {
    if (selectedWardrobeItem) {
      setClothingFile(null);
      setClothingId(selectedWardrobeItem.id);
      setClothingPreview(selectedWardrobeItem.imageUrl);
      setClothingLabel(selectedWardrobeItem.name || 'Gardırop Kıyafeti');
      if (selectedWardrobeItem.category) {
        setCategory(selectedWardrobeItem.category);
      }
      setResult(null);
      setSavedFav(false);
      onClearSelectedWardrobe?.();
    }
  }, [selectedWardrobeItem, onClearSelectedWardrobe]);

  // Clean up object URLs
  useEffect(() => {
    return () => {
      if (personPreview.startsWith('blob:')) URL.revokeObjectURL(personPreview);
    };
  }, [personPreview]);

  useEffect(() => {
    return () => {
      if (clothingPreview.startsWith('blob:')) URL.revokeObjectURL(clothingPreview);
    };
  }, [clothingPreview]);

  const handlePersonSelect = (file) => {
    if (!file) return;
    setPersonFile(file);
    setPersonPreview(URL.createObjectURL(file));
    setModelSavedFeedback(false);
    setResult(null);
    setError('');
  };

  const handleSaveDefaultModel = async () => {
    if (!personFile || savingModel) return;
    setSavingModel(true);
    setError('');
    try {
      const updated = await saveDefaultModel(personFile);
      onModelSaved?.(updated);
      setModelSavedFeedback(true);
      // Switch to server-persisted model so state stays synced across reloads
      setPersonFile(null);
      setPersonPreview('');
    } catch (err) {
      setError(err.message || 'Model kalıcı olarak kaydedilemedi.');
    } finally {
      setSavingModel(false);
    }
  };

  const handleClothingSelect = (file) => {
    if (!file) return;
    setClothingFile(file);
    setClothingId(null);
    setClothingLabel(file.name.replace(/\.[^.]+$/, ''));
    setClothingPreview(URL.createObjectURL(file));
    setResult(null);
    setError('');
  };

  const handlePickWardrobeItem = (item) => {
    setClothingFile(null);
    setClothingId(item.id);
    setClothingPreview(item.imageUrl);
    setClothingLabel(item.name || 'Gardırop Kıyafeti');
    if (item.category) setCategory(item.category);
    setPickerOpen(false);
    setResult(null);
    setError('');
  };

  const handleLoadSamplePerson = async () => {
    const file = await createSamplePersonFile();
    handlePersonSelect(file);
  };

  const handleLoadSampleClothing = async () => {
    const file = await createSampleClothingFile(category);
    handleClothingSelect(file);
  };

  const activePersonPreview = personPreview || savedModel?.imageUrl || '';
  const usingSavedModel = !personFile && Boolean(savedModel?.imageUrl);

  const handleTryOn = async () => {
    if ((!personFile && !savedModel?.imageUrl) || (!clothingFile && !clothingId)) {
      setError('Lütfen hem kişi fotoğrafı hem de kıyafet seçin.');
      return;
    }

    setLoading(true);
    setError('');
    setSavedFav(false);

    try {
      const data = await runTryOn({
        personFile,
        clothingFile,
        clothingId,
        category,
      });
      setResult(data);
    } catch (err) {
      setError(err.message || 'Deneme sırasında bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveFavorite = async () => {
    if (!result?.resultUrl || savedFav || savingFav) return;
    setSavingFav(true);
    try {
      const name = clothingLabel
        ? `${clothingLabel} (${CATEGORY_LABELS[category] || category})`
        : `${CATEGORY_LABELS[category] || 'Kombin'} Denemesi`;
      await addWardrobeItem({
        imageUrl: result.resultUrl,
        type: 'result',
        name,
        category: result.category || category,
      });
      setSavedFav(true);
      onSavedFavorite?.();
    } catch (err) {
      setError(err.message || 'Favorilere kaydedilemedi.');
    } finally {
      setSavingFav(false);
    }
  };

  const canTry = Boolean((personFile || savedModel?.imageUrl) && (clothingFile || clothingId) && !loading);

  return (
    <>
      <div className="upload-grid">
        {/* Person Photo Card */}
        <div className={`upload-card ${activePersonPreview ? 'has-image' : ''}`}>
          <span className="upload-card-label">
            {usingSavedModel ? 'Kayıtlı Model' : '1. Kişi'}
          </span>
          <input
            ref={personInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handlePersonSelect(e.target.files?.[0])}
          />
          {activePersonPreview ? (
            <>
              <img src={activePersonPreview} alt="Kişi fotoğrafı" className="upload-preview" />
              <div className="card-actions-overlay">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => personInputRef.current?.click()}
                >
                  <Camera size={13} />
                  Değiştir
                </button>
                {personFile && (
                  <button
                    type="button"
                    className="mini-btn"
                    aria-label="Seçili fotoğrafı kaldır"
                    onClick={() => {
                      setPersonFile(null);
                      setPersonPreview('');
                      setResult(null);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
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
              <span>Galeri veya kamera</span>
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
                    setClothingId(null);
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
              <span>Fotoğraf yükle</span>
            </div>
          )}
        </div>
      </div>

      {/* Quick Helpers Row */}
      <div className="quick-sample-row">
        {personFile && (
          <button
            type="button"
            className="chip-btn active"
            disabled={savingModel}
            onClick={handleSaveDefaultModel}
          >
            {savingModel ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
            {savingModel ? 'Kaydediliyor...' : 'Modeli Kalıcı Kaydet'}
          </button>
        )}
        {modelSavedFeedback && !personFile && (
          <span className="chip-btn active">
            <BookmarkCheck size={14} />
            Kayıtlı Model Güncellendi
          </span>
        )}
        <button type="button" className="chip-btn" onClick={() => setPickerOpen(true)}>
          <Shirt size={14} />
          Gardıroptan Seç ({wardrobeClothes.length})
        </button>
        <button type="button" className="chip-btn" onClick={handleLoadSamplePerson}>
          <Wand2 size={14} />
          Örnek Kişi
        </button>
        <button type="button" className="chip-btn" onClick={handleLoadSampleClothing}>
          <Wand2 size={14} />
          Örnek Kıyafet
        </button>
      </div>

      {/* Category Selector */}
      <div>
        <span className="section-label">Kıyafet Kategorisi</span>
        <div className="segmented-control" role="radiogroup" aria-label="Kıyafet Kategorisi">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="radio"
              aria-checked={category === cat.id}
              className={`segment-btn ${category === cat.id ? 'active' : ''}`}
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
            Kıyafet Giydiriliyor...
          </>
        ) : (
          <>
            <Sparkles size={20} />
            Üzerimde Dene
          </>
        )}
      </button>

      {/* Before / After Comparison Result */}
      {result && (
        <section className="result-card" aria-label="Deneme Sonucu">
          <div className="result-header">
            <h2 className="result-title">Deneme Sonucu</h2>
            <span className="status-pill">
              {result.mode === 'demo' ? 'Demo Modu' : `AI (${result.mode})`}
            </span>
          </div>

          {result.message && <div className="alert-banner info">{result.message}</div>}

          <BeforeAfterCompare beforeUrl={activePersonPreview} afterUrl={result.resultUrl} />

          <div className="result-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={handleSaveFavorite}
              disabled={savedFav || savingFav}
            >
              {savedFav ? <Check size={17} /> : <Heart size={17} />}
              {savedFav ? 'Favorilerde' : savingFav ? 'Kaydediliyor...' : 'Favorilere Kaydet'}
            </button>
            <a
              href={result.resultUrl}
              download={`sanal-kabin-${result.id || 'sonuc'}.png`}
              className="secondary-btn"
              style={{ textDecoration: 'none' }}
            >
              <Download size={17} />
              İndir
            </a>
          </div>
        </section>
      )}

      {/* Wardrobe Picker Bottom Sheet */}
      {pickerOpen && (
        <div className="sheet-backdrop" onClick={() => setPickerOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h3>Gardıroptan Kıyafet Seç</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label="Kapat"
                onClick={() => setPickerOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            {wardrobeClothes.length === 0 ? (
              <div className="empty-state">
                <Shirt size={28} />
                <h3>Gardırobun boş</h3>
                <p>Önce Gardırop sekmesinden kıyafet ekleyebilirsin.</p>
              </div>
            ) : (
              <div className="items-grid">
                {wardrobeClothes.map((item) => (
                  <div key={item.id} className="item-card">
                    <div className="item-thumb-wrap">
                      <img src={item.imageUrl} alt={item.name} className="item-thumb" />
                      <span className="item-category-tag">
                        {CATEGORY_LABELS[item.category] || item.category}
                      </span>
                    </div>
                    <div className="item-body">
                      <p className="item-name">{item.name}</p>
                      <button
                        type="button"
                        className="try-item-btn"
                        onClick={() => handlePickWardrobeItem(item)}
                      >
                        Seç
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
