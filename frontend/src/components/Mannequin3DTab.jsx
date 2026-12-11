import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BookmarkPlus,
  Camera,
  Check,
  Loader2,
  Palette,
  RotateCcw,
  RotateCw,
  Shirt,
  Upload,
} from 'lucide-react';
import { addWardrobeItem } from '../api';
import { saveComboToStorage } from '../utils/comboStorage';

const DEFAULT_MODEL_URL = '/models/model.glb';

const MESH_LABELS = {
  avaturn_look_0: 'Kıyafet',
  avaturn_shoes_0: 'Ayakkabı',
  avaturn_hair_0: 'Saç (Ana)',
  avaturn_hair_1: 'Saç (Detay)',
  avaturn_body: 'Vücut',
};

const GARMENT_COLORS = [
  { id: 'white', label: 'Orijinal / Beyaz', color: '#ffffff' },
  { id: 'black', label: 'Siyah', color: '#22222a' },
  { id: 'purple', label: 'Mor', color: '#a855f7' },
  { id: 'pink', label: 'Pembe', color: '#ec4899' },
  { id: 'navy', label: 'Lacivert', color: '#1e3a8a' },
  { id: 'emerald', label: 'Zümrüt', color: '#059669' },
  { id: 'burgundy', label: 'Bordo', color: '#881337' },
];

function getMaterialList(mesh) {
  if (!mesh || !mesh.material) return [];
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function disposeObject3D(root, protectedTextures = new Set()) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.map && !protectedTextures.has(m.map)) m.map.dispose();
        if (m.normalMap) m.normalMap.dispose();
        if (m.roughnessMap) m.roughnessMap.dispose();
        if (m.metalnessMap) m.metalnessMap.dispose();
        if (m.aoMap) m.aoMap.dispose();
        m.dispose();
      });
    }
  });
}

export default function Mannequin3DTab({
  wardrobeClothes = [],
  onRefreshWardrobe,
  pendingWearItem,
  onClearPendingWear,
  pendingCombo,
  onClearPendingCombo,
  onComboSaved,
}) {
  const mountRef = useRef(null);
  const textureInputRef = useRef(null);
  const glbInputRef = useRef(null);

  const sceneRefs = useRef({
    scene: null,
    renderer: null,
    camera: null,
    controls: null,
    avatarRoot: null,
    meshesByName: {},
    originalsByMesh: {},
    customTextures: new Set(),
    appliedByMesh: {}, // { [meshName]: { textureUrl, color, label } }
  });

  const [loadingModel, setLoadingModel] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [autoRotate, setAutoRotate] = useState(true);

  const [meshNames, setMeshNames] = useState([]);
  const [targetMesh, setTargetMesh] = useState('avaturn_look_0');
  const [uvRepeat, setUvRepeat] = useState(1);
  const [activeColor, setActiveColor] = useState('#ffffff');
  const [activeItemId, setActiveItemId] = useState(null);
  const [appliedLabel, setAppliedLabel] = useState('');
  const [uploadingClothing, setUploadingClothing] = useState(false);
  const [savingCombo, setSavingCombo] = useState(false);
  const [comboSavedToast, setComboSavedToast] = useState(false);

  const applyTextureToMesh = useCallback(
    (meshName, imageUrl, label, colorHex = '#ffffff') => {
      const mesh = sceneRefs.current.meshesByName[meshName];
      if (!mesh || !imageUrl) return;

      const loader = new THREE.TextureLoader();
      loader.load(imageUrl, (texture) => {
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(uvRepeat, uvRepeat);

        sceneRefs.current.customTextures.add(texture);

        getMaterialList(mesh).forEach((mat) => {
          mat.map = texture;
          if (mat.color) mat.color.set(colorHex);
          mat.needsUpdate = true;
        });

        sceneRefs.current.appliedByMesh[meshName] = {
          textureUrl: imageUrl,
          color: colorHex,
          label: label || 'Kıyafet',
        };
        setActiveColor(colorHex);
        setAppliedLabel(label || 'Özel Kumaş');
      });
    },
    [uvRepeat]
  );

  const loadGLBModel = useCallback((url) => {
    const { scene, avatarRoot } = sceneRefs.current;
    if (!scene) return;

    setLoadingModel(true);
    setLoadError('');

    if (avatarRoot) {
      scene.remove(avatarRoot);
      disposeObject3D(avatarRoot);
      sceneRefs.current.avatarRoot = null;
      sceneRefs.current.meshesByName = {};
      sceneRefs.current.originalsByMesh = {};
      sceneRefs.current.appliedByMesh = {};
    }

    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const model = gltf.scene;

        const rawBox = new THREE.Box3().setFromObject(model);
        const rawSize = rawBox.getSize(new THREE.Vector3());
        const scale = rawSize.y > 0 ? 1.72 / rawSize.y : 1;
        model.scale.setScalar(scale);

        model.updateMatrixWorld(true);
        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = scaledBox.getCenter(new THREE.Vector3());
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= scaledBox.min.y;

        const discoveredMeshes = {};
        const originals = {};

        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            const key = obj.name || `mesh_${Object.keys(discoveredMeshes).length}`;
            discoveredMeshes[key] = obj;
            originals[key] = getMaterialList(obj).map((mat) => ({
              map: mat.map || null,
              color: mat.color ? mat.color.clone() : new THREE.Color('#ffffff'),
            }));
          }
        });

        scene.add(model);
        sceneRefs.current.avatarRoot = model;
        sceneRefs.current.meshesByName = discoveredMeshes;
        sceneRefs.current.originalsByMesh = originals;

        const names = Object.keys(discoveredMeshes);
        setMeshNames(names);
        if (discoveredMeshes.avaturn_look_0) {
          setTargetMesh('avaturn_look_0');
        } else if (names.length > 0) {
          setTargetMesh(names[0]);
        }
        setAppliedLabel('');
        setActiveColor('#ffffff');
        setActiveItemId(null);
        setLoadingModel(false);
      },
      undefined,
      (err) => {
        setLoadError(err?.message || '3D model yüklenemedi.');
        setLoadingModel(false);
      }
    );
  }, []);

  // Initialize Three.js Scene + RoomEnvironment + PMREMGenerator
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 30);
    camera.position.set(0, 1.15, 2.65);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 1.1;
    controls.maxDistance = 4.2;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.55;
    controls.target.set(0, 0.96, 0);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.5;

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
    keyLight.position.set(2.2, 3.8, 2.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd8b4fe, 0.65);
    rimLight.position.set(-2.2, 2.4, -2.0);
    scene.add(rimLight);

    // Podium
    const podiumGroup = new THREE.Group();
    const podium = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.68, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: 0x191924, roughness: 0.35, metalness: 0.45 })
    );
    podium.position.y = -0.04;
    podium.receiveShadow = true;
    podiumGroup.add(podium);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.625, 0.008, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0xa855f7 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.002;
    podiumGroup.add(ring);
    scene.add(podiumGroup);

    sceneRefs.current.scene = scene;
    sceneRefs.current.renderer = renderer;
    sceneRefs.current.camera = camera;
    sceneRefs.current.controls = controls;

    loadGLBModel(DEFAULT_MODEL_URL);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      sceneRefs.current.customTextures.forEach((tex) => tex.dispose());
      sceneRefs.current.customTextures.clear();
      disposeObject3D(scene);
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [loadGLBModel]);

  useEffect(() => {
    if (sceneRefs.current.controls) {
      sceneRefs.current.controls.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  // Apply pending item from Gardırop tab once model is ready
  useEffect(() => {
    if (!loadingModel && pendingWearItem) {
      const layer = sceneRefs.current.meshesByName.avaturn_look_0 ? 'avaturn_look_0' : targetMesh;
      setTargetMesh(layer);
      setActiveItemId(pendingWearItem.id);
      applyTextureToMesh(layer, pendingWearItem.imageUrl, pendingWearItem.name);
      onClearPendingWear?.();
    }
  }, [loadingModel, pendingWearItem, targetMesh, applyTextureToMesh, onClearPendingWear]);

  // Apply pending combo from Kombinler tab once model is ready
  useEffect(() => {
    if (!loadingModel && pendingCombo) {
      if (pendingCombo.look?.textureUrl) {
        applyTextureToMesh(
          'avaturn_look_0',
          pendingCombo.look.textureUrl,
          pendingCombo.name,
          pendingCombo.look.color || '#ffffff'
        );
      } else if (pendingCombo.look?.color && sceneRefs.current.meshesByName.avaturn_look_0) {
        getMaterialList(sceneRefs.current.meshesByName.avaturn_look_0).forEach((m) => {
          if (m.color) m.color.set(pendingCombo.look.color);
          m.needsUpdate = true;
        });
      }

      if (pendingCombo.shoes?.textureUrl) {
        applyTextureToMesh(
          'avaturn_shoes_0',
          pendingCombo.shoes.textureUrl,
          pendingCombo.name,
          pendingCombo.shoes.color || '#ffffff'
        );
      } else if (pendingCombo.shoes?.color && sceneRefs.current.meshesByName.avaturn_shoes_0) {
        getMaterialList(sceneRefs.current.meshesByName.avaturn_shoes_0).forEach((m) => {
          if (m.color) m.color.set(pendingCombo.shoes.color);
          m.needsUpdate = true;
        });
      }

      setAppliedLabel(pendingCombo.name || 'Kayıtlı Kombin');
      onClearPendingCombo?.();
    }
  }, [loadingModel, pendingCombo, applyTextureToMesh, onClearPendingCombo]);

  // Live update UV repeat when slider changes
  useEffect(() => {
    const mesh = sceneRefs.current.meshesByName[targetMesh];
    getMaterialList(mesh).forEach((mat) => {
      if (mat.map && sceneRefs.current.customTextures.has(mat.map)) {
        mat.map.repeat.set(uvRepeat, uvRepeat);
        mat.map.needsUpdate = true;
      }
    });
  }, [uvRepeat, targetMesh]);

  // Upload clothing photo -> Auto-save to Wardrobe -> Apply immediately to 3D avatar
  const handleUploadTexture = async (file) => {
    if (!file) return;
    const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Yeni Kıyafet';
    const localUrl = URL.createObjectURL(file);
    applyTextureToMesh(targetMesh, localUrl, cleanName);

    setUploadingClothing(true);
    try {
      const savedItem = await addWardrobeItem({
        imageFile: file,
        type: 'clothing',
        name: cleanName,
        category: targetMesh === 'avaturn_shoes_0' ? 'bottom' : 'top',
      });
      if (savedItem?.id) {
        setActiveItemId(savedItem.id);
        sceneRefs.current.appliedByMesh[targetMesh] = {
          textureUrl: savedItem.imageUrl,
          color: '#ffffff',
          label: savedItem.name,
        };
      }
      await onRefreshWardrobe?.();
    } catch {
      // Keep local texture applied even if offline
    } finally {
      setUploadingClothing(false);
    }
  };

  const handleUploadCustomGLB = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadGLBModel(url);
  };

  const handleColorTint = (hex) => {
    const mesh = sceneRefs.current.meshesByName[targetMesh];
    if (!mesh) return;
    getMaterialList(mesh).forEach((mat) => {
      if (mat.color) mat.color.set(hex);
      mat.needsUpdate = true;
    });
    const prev = sceneRefs.current.appliedByMesh[targetMesh] || {};
    sceneRefs.current.appliedByMesh[targetMesh] = { ...prev, color: hex };
    setActiveColor(hex);
  };

  const handleResetOriginal = () => {
    const mesh = sceneRefs.current.meshesByName[targetMesh];
    const originals = sceneRefs.current.originalsByMesh[targetMesh];
    if (!mesh || !originals) return;

    getMaterialList(mesh).forEach((mat, idx) => {
      const orig = originals[idx];
      if (!orig) return;
      mat.map = orig.map;
      if (mat.color && orig.color) mat.color.copy(orig.color);
      mat.needsUpdate = true;
    });
    delete sceneRefs.current.appliedByMesh[targetMesh];
    setActiveColor('#ffffff');
    setActiveItemId(null);
    setAppliedLabel('');
  };

  const handleSaveCombo = async () => {
    const { renderer, appliedByMesh } = sceneRefs.current;
    if (!renderer || savingCombo) return;

    setSavingCombo(true);
    setComboSavedToast(false);
    try {
      const snapshotDataUrl = renderer.domElement.toDataURL('image/png');
      const lookMeta = appliedByMesh.avaturn_look_0 || null;
      const shoesMeta = appliedByMesh.avaturn_shoes_0 || null;
      const comboName =
        lookMeta?.label ||
        shoesMeta?.label ||
        `3D Kombin ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;

      let backendItem = null;
      try {
        backendItem = await addWardrobeItem({
          imageBase64: snapshotDataUrl,
          type: 'result',
          name: comboName,
          category: 'top',
        });
      } catch {
        // Still persist locally if backend is unreachable
      }

      saveComboToStorage({
        id: backendItem?.id || `combo_${Date.now()}`,
        name: comboName,
        snapshotUrl: backendItem?.imageUrl || snapshotDataUrl,
        look: lookMeta ? { textureUrl: lookMeta.textureUrl || '', color: lookMeta.color || '#ffffff' } : null,
        shoes: shoesMeta ? { textureUrl: shoesMeta.textureUrl || '', color: shoesMeta.color || '#ffffff' } : null,
        createdAt: new Date().toISOString(),
      });

      setComboSavedToast(true);
      await onRefreshWardrobe?.();
      onComboSaved?.();
      setTimeout(() => setComboSavedToast(false), 2600);
    } finally {
      setSavingCombo(false);
    }
  };

  const setCameraPreset = (preset) => {
    const { camera, controls } = sceneRefs.current;
    if (!camera || !controls) return;
    setAutoRotate(false);
    controls.autoRotate = false;
    if (preset === 'front') {
      camera.position.set(0, 1.15, 2.65);
      controls.target.set(0, 0.96, 0);
    } else if (preset === 'side') {
      camera.position.set(2.65, 1.15, 0);
      controls.target.set(0, 0.96, 0);
    } else if (preset === 'back') {
      camera.position.set(0, 1.15, -2.65);
      controls.target.set(0, 0.96, 0);
    } else if (preset === 'close') {
      camera.position.set(0, 1.28, 1.35);
      controls.target.set(0, 1.18, 0);
    }
    controls.update();
  };

  const orderedMeshes = [...meshNames].sort((a, b) => {
    const order = ['avaturn_look_0', 'avaturn_shoes_0', 'avaturn_hair_0', 'avaturn_hair_1', 'avaturn_body'];
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return (
    <>
      {/* 3D Viewport */}
      <div className="viewport-3d-wrap">
        <div ref={mountRef} className="viewport-3d-canvas" aria-label="3D Avatar Sahnesi" />

        {loadingModel && (
          <div className="viewport-loading">
            <Loader2 size={28} className="spin" />
            <span>3D Avatar Yükleniyor...</span>
          </div>
        )}

        <div className="camera-bar">
          <button type="button" className="cam-btn" onClick={() => setCameraPreset('front')}>
            Önden
          </button>
          <button type="button" className="cam-btn" onClick={() => setCameraPreset('side')}>
            Yandan
          </button>
          <button type="button" className="cam-btn" onClick={() => setCameraPreset('back')}>
            Arkadan
          </button>
          <button type="button" className="cam-btn" onClick={() => setCameraPreset('close')}>
            Yakın
          </button>
          <button
            type="button"
            className={`cam-btn ${autoRotate ? 'active' : ''}`}
            onClick={() => setAutoRotate((v) => !v)}
          >
            <RotateCw size={12} />
            360° Döndür
          </button>
        </div>
      </div>

      {loadError && <div className="alert-banner error">{loadError}</div>}

      {/* Inline Wardrobe Strip: Dokun & Giydir */}
      <section className="result-card">
        <div className="result-header">
          <span className="section-label" style={{ margin: 0 }}>
            Kayıtlı Kıyafetlerim (Dokun &amp; Giydir)
          </span>
          <span style={{ fontSize: 11, color: '#94a3b8' }}>{wardrobeClothes.length} parça</span>
        </div>

        {wardrobeClothes.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>
            Aşağıdan bir kıyafet fotoğrafı yükle; otomatik kaydedilsin ve tek dokunuşla giydir.
          </p>
        ) : (
          <div className="wardrobe-strip">
            {wardrobeClothes.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`strip-item ${activeItemId === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveItemId(item.id);
                  applyTextureToMesh(targetMesh, item.imageUrl, item.name);
                }}
              >
                <img src={item.imageUrl} alt={item.name} />
                <span>{item.name}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Controls Card */}
      <section className="result-card">
        {orderedMeshes.length > 0 && (
          <div>
            <span className="section-label">Hedef Bölge</span>
            <div className="quick-sample-row">
              {orderedMeshes.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip-btn ${targetMesh === name ? 'active' : ''}`}
                  onClick={() => setTargetMesh(name)}
                >
                  {MESH_LABELS[name] || name}
                </button>
              ))}
            </div>
          </div>
        )}

        <input
          ref={textureInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => handleUploadTexture(e.target.files?.[0])}
        />
        <input
          ref={glbInputRef}
          type="file"
          accept=".glb,.gltf"
          hidden
          onChange={(e) => handleUploadCustomGLB(e.target.files?.[0])}
        />

        <div className="result-actions">
          <button
            type="button"
            className="secondary-btn"
            disabled={uploadingClothing}
            onClick={() => textureInputRef.current?.click()}
          >
            {uploadingClothing ? <Loader2 size={16} className="spin" /> : <Camera size={16} />}
            {uploadingClothing ? 'Kaydediliyor...' : 'Kıyafet Yükle'}
          </button>
          <button
            type="button"
            className="primary-btn"
            style={{ minHeight: 44, fontSize: 14, borderRadius: 14 }}
            disabled={savingCombo || loadingModel}
            onClick={handleSaveCombo}
          >
            {comboSavedToast ? (
              <>
                <Check size={16} />
                Kaydedildi
              </>
            ) : savingCombo ? (
              <>
                <Loader2 size={16} className="spin" />
                Kaydediliyor...
              </>
            ) : (
              <>
                <BookmarkPlus size={16} />
                Kombini Kaydet
              </>
            )}
          </button>
        </div>

        {/* UV Repeat / Scale Slider */}
        <div>
          <div className="result-header" style={{ marginBottom: 4 }}>
            <span className="section-label" style={{ margin: 0 }}>
              Desen Ölçeği ({uvRepeat.toFixed(1)}x)
            </span>
            {appliedLabel && (
              <span style={{ fontSize: 11, color: '#d8b4fe' }}>{appliedLabel}</span>
            )}
          </div>
          <input
            type="range"
            min={0.5}
            max={6}
            step={0.5}
            value={uvRepeat}
            aria-label="Desen ölçeği"
            onChange={(e) => setUvRepeat(Number(e.target.value))}
            className="compare-range"
          />
        </div>

        {/* Color Tint Presets */}
        <div>
          <span className="section-label">
            <Palette size={12} style={{ marginRight: 5, verticalAlign: '-1px' }} />
            Renk Tonu
          </span>
          <div className="swatch-row">
            {GARMENT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={c.label}
                className={`swatch-btn ${activeColor === c.color ? 'active' : ''}`}
                style={{ backgroundColor: c.color }}
                onClick={() => handleColorTint(c.color)}
              />
            ))}
          </div>
        </div>

        {/* Reset & Custom GLB Upload */}
        <div className="quick-sample-row">
          <button type="button" className="chip-btn" onClick={handleResetOriginal}>
            <RotateCcw size={14} />
            Orijinal Kıyafete Dön
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => glbInputRef.current?.click()}
          >
            <Upload size={14} />
            Özel .GLB Yükle
          </button>
        </div>
      </section>
    </>
  );
}
