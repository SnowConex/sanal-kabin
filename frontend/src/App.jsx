import { useCallback, useEffect, useState } from 'react';
import { Box, Heart, Shirt, Sparkles } from 'lucide-react';
import { fetchHealth, fetchWardrobe } from './api';
import Mannequin3DTab from './components/Mannequin3DTab';
import WardrobeTab from './components/WardrobeTab';
import FavoritesTab from './components/FavoritesTab';

export default function App() {
  const [activeTab, setActiveTab] = useState('manken3d'); // 'manken3d' | 'gardirop' | 'kombinler'
  const [health, setHealth] = useState(null);
  const [clothes, setClothes] = useState([]);
  const [combos, setCombos] = useState([]);
  const [loadingWardrobe, setLoadingWardrobe] = useState(false);

  const [pendingWearItem, setPendingWearItem] = useState(null);
  const [pendingCombo, setPendingCombo] = useState(null);

  const loadData = useCallback(async () => {
    setLoadingWardrobe(true);
    try {
      const [clothesList, resultList] = await Promise.all([
        fetchWardrobe('clothing'),
        fetchWardrobe('result'),
      ]);
      setClothes(clothesList);
      setCombos(resultList);
    } catch {
      // Backend might still be starting; health pill reflects offline status
    } finally {
      setLoadingWardrobe(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth()
      .then((data) => setHealth(data))
      .catch(() => setHealth({ status: 'offline' }));
    loadData();
  }, [loadData]);

  const handleWearFromWardrobe = (item) => {
    setPendingWearItem(item);
    setActiveTab('manken3d');
  };

  const handleOpenComboIn3D = (combo) => {
    setPendingCombo(combo);
    setActiveTab('manken3d');
  };

  const isOnline = health && health.status === 'ok';
  const statusLabel = !health ? 'Bağlanıyor...' : isOnline ? '3D Stüdyo' : 'Çevrimdışı';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            <Sparkles size={18} />
          </div>
          <div>
            <h1 className="brand-title">Sanal Kabin</h1>
            <span className="brand-sub">3D Avatar &amp; Gardırop Stüdyosu</span>
          </div>
        </div>
        <div className="status-pill" title="Sunucu durumu">
          <span className={`status-dot ${isOnline ? '' : 'offline'}`} />
          <span>{statusLabel}</span>
        </div>
      </header>

      <main className="app-main">
        {activeTab === 'manken3d' && (
          <Mannequin3DTab
            wardrobeClothes={clothes}
            onRefreshWardrobe={loadData}
            pendingWearItem={pendingWearItem}
            onClearPendingWear={() => setPendingWearItem(null)}
            pendingCombo={pendingCombo}
            onClearPendingCombo={() => setPendingCombo(null)}
            onComboSaved={loadData}
          />
        )}
        {activeTab === 'gardirop' && (
          <WardrobeTab
            items={clothes}
            loading={loadingWardrobe}
            onRefresh={loadData}
            onTryClothing={handleWearFromWardrobe}
          />
        )}
        {activeTab === 'kombinler' && (
          <FavoritesTab
            items={combos}
            loading={loadingWardrobe}
            onRefresh={loadData}
            onOpenCombo={handleOpenComboIn3D}
          />
        )}
      </main>

      <nav className="tab-bar" aria-label="Ana menü">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'manken3d' ? 'active' : ''}`}
          onClick={() => setActiveTab('manken3d')}
        >
          <Box size={20} />
          <span>3D Manken</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'gardirop' ? 'active' : ''}`}
          onClick={() => setActiveTab('gardirop')}
        >
          <Shirt size={20} />
          <span>Gardırop</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'kombinler' ? 'active' : ''}`}
          onClick={() => setActiveTab('kombinler')}
        >
          <Heart size={20} />
          <span>Kombinler</span>
        </button>
      </nav>
    </div>
  );
}
