import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BookmarkPlus,
  Camera,
  Check,
  Crop,
  Eraser,
  Loader2,
  Palette,
  RotateCcw,
  RotateCw,
  Upload,
} from 'lucide-react';
import { addWardrobeItem } from '../api';
import { CATEGORIES, CATEGORY_LABELS, normalizeCategory } from '../constants';
import { saveComboToStorage } from '../utils/comboStorage';

const DEFAULT_MODEL_URL = '/models/model.glb';

const GARMENT_COLORS = [
  { id: 'white', label: 'Orijinal / Beyaz', color: '#ffffff' },
  { id: 'black', label: 'Siyah', color: '#22222a' },
  { id: 'purple', label: 'Mor', color: '#a855f7' },
  { id: 'pink', label: 'Pembe', color: '#ec4899' },
  { id: 'navy', label: 'Lacivert', color: '#1e3a8a' },
  { id: 'emerald', label: 'Zümrüt', color: '#059669' },
  { id: 'burgundy', label: 'Bordo', color: '#881337' },
];

const INITIAL_SLOTS = {
  shirt: { active: false, textureUrl: '', color: '#ffffff', itemId: null, label: '' },
  coat: { active: false, textureUrl: '', color: '#ffffff', itemId: null, label: '' },
  dress: { active: false, textureUrl: '', color: '#ffffff', itemId: null, label: '' },
  pants: { active: false, textureUrl: '', color: '#ffffff', itemId: null, label: '' },
  shoes: { active: false, textureUrl: '', color: '#ffffff', itemId: null, label: '' },
};

function createLathe(points, segments = 36) {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geom = new THREE.LatheGeometry(vecs, segments);
  geom.computeVertexNormals();
  return geom;
}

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

// Crops the central 65% of flat-lay garment photos to avoid bedsheet/floor edge bleed
function centerCropImage(imageUrl, cropRatio = 0.65) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        resolve(imageUrl);
        return;
      }
      const sw = Math.round(w * cropRatio);
      const sh = Math.round(h * cropRatio);
      const sx = Math.round((w - sw) / 2);
      const sy = Math.round((h - sh) / 2);

      const maxDim = 768;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const cw = Math.max(1, Math.round(sw * scale));
      const ch = Math.max(1, Math.round(sh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => resolve(imageUrl);
    img.src = imageUrl;
  });
}

// Build 3 aligned procedural overlay garment groups for normalized T-pose model.glb (1.72m, feet y=0)
function buildOverlayGarments(scene) {
  // 1. Shirt (Tişört / Gömlek): CylinderGeometry with thetaStart=Math.PI (seam in back, seamless chest)
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const shirtGroup = new THREE.Group();
  const shirtTorso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.172, 0.156, 0.42, 36, 1, false, Math.PI),
    shirtMat
  );
  shirtTorso.scale.set(1, 1, 0.98);
  shirtTorso.position.set(0, 1.21, 0.004);
  shirtTorso.castShadow = true;
  shirtGroup.add(shirtTorso);

  [-1, 1].forEach((side) => {
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.076, 0.068, 0.20, 24, 1, false),
      shirtMat
    );
    sleeve.rotation.z = Math.PI / 2;
    sleeve.position.set(side * 0.22, 1.365, -0.012);
    sleeve.castShadow = true;
    shirtGroup.add(sleeve);
  });
  shirtGroup.visible = false;
  scene.add(shirtGroup);

  // 2. Coat (Kaban / Mont): CylinderGeometry with thetaStart=Math.PI + outer-coat sleeves + collar
  const coatMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const coatGroup = new THREE.Group();
  const coatTorso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.184, 0.174, 0.66, 36, 1, false, Math.PI),
    coatMat
  );
  coatTorso.scale.set(1, 1, 1.0);
  coatTorso.position.set(0, 1.11, 0.004);
  coatTorso.castShadow = true;
  coatGroup.add(coatTorso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 12, 28), coatMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.442, 0.004);
  coatGroup.add(collar);

  [-1, 1].forEach((side) => {
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.080, 0.064, 0.42, 24, 1, false),
      coatMat
    );
    sleeve.rotation.z = Math.PI / 2;
    sleeve.position.set(side * 0.33, 1.365, -0.012);
    sleeve.castShadow = true;
    coatGroup.add(sleeve);
  });
  coatGroup.visible = false;
  scene.add(coatGroup);

  // 3. Pants (Pantolon / Eşofman): pelvis/hips (y=0.86..1.05) + seamless legs (y=0.09..0.90)
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.75,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const pantsGroup = new THREE.Group();
  const waistPelvis = new THREE.Mesh(
    createLathe([
      [0.162, 0.86],
      [0.172, 0.93],
      [0.155, 1.00],
      [0.136, 1.05],
    ]),
    pantsMat
  );
  waistPelvis.scale.set(1, 1, 0.88);
  waistPelvis.position.set(0, 0, 0.002);
  waistPelvis.castShadow = true;
  pantsGroup.add(waistPelvis);

  [-1, 1].forEach((side) => {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.084, 0.056, 0.81, 24),
      pantsMat
    );
    leg.position.set(side * 0.088, 0.495, 0.0);
    leg.castShadow = true;
    pantsGroup.add(leg);
  });
  pantsGroup.visible = false;
  scene.add(pantsGroup);

  return {
    shirt: { group: shirtGroup, mat: shirtMat },
    coat: { group: coatGroup, mat: coatMat },
    pants: { group: pantsGroup, mat: pantsMat },
  };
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
    overlays: null, // { shirt, coat, pants }
    customTextures: new Set(),
  });

  const [loadingModel, setLoadingModel] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [autoRotate, setAutoRotate] = useState(true);

  const [activeCategory, setActiveCategory] = useState('shirt');
  const [slots, setSlots] = useState(INITIAL_SLOTS);
  const [uvRepeat, setUvRepeat] = useState(1);
  const [texRotation, setTexRotation] = useState(0);
  const [smartCrop, setSmartCrop] = useState(true);

  const [uploadingClothing, setUploadingClothing] = useState(false);
  const [savingCombo, setSavingCombo] = useState(false);
  const [comboSavedToast, setComboSavedToast] = useState(false);

  // Sync 3D visibility of GLB meshes & procedural overlays whenever `slots` changes
  const syncVisibilityToScene = useCallback((nextSlots) => {
    const { meshesByName, originalsByMesh, overlays } = sceneRefs.current;
    if (!overlays) return;

    overlays.shirt.group.visible = nextSlots.shirt.active;
    overlays.coat.group.visible = nextSlots.coat.active;
    overlays.pants.group.visible = nextSlots.pants.active;

    const lookMesh = meshesByName.avaturn_look_0;
    if (lookMesh) {
      // Never hide avaturn_look_0 (avoids hollow pelvis gap in avaturn_body).
      // When separates are active without dress, apply a dark matte base under-layer.
      lookMesh.visible = true;
      const usingSeparates =
        (nextSlots.shirt.active || nextSlots.coat.active || nextSlots.pants.active) &&
        !nextSlots.dress.active;
      const originals = originalsByMesh.avaturn_look_0 || [];

      if (usingSeparates) {
        getMaterialList(lookMesh).forEach((mat) => {
          mat.map = null;
          if (mat.color) mat.color.set(0x1e2230);
          mat.roughness = 0.9;
          mat.needsUpdate = true;
        });
      } else if (!nextSlots.dress.active) {
        getMaterialList(lookMesh).forEach((mat, idx) => {
          const orig = originals[idx];
          if (!orig) return;
          mat.map = orig.map;
          if (mat.color && orig.color) mat.color.copy(orig.color);
          if (typeof orig.roughness === 'number') mat.roughness = orig.roughness;
          mat.needsUpdate = true;
        });
      }
    }
  }, []);

  const applyToSlot = useCallback(
    async (category, { textureUrl, color = '#ffffff', itemId = null, label = '' }) => {
      const cat = normalizeCategory(category);
      const { meshesByName, overlays, customTextures } = sceneRefs.current;

      const isOverlay = cat === 'shirt' || cat === 'coat' || cat === 'pants';
      const targetMats = isOverlay
        ? overlays?.[cat]
          ? [overlays[cat].mat]
          : []
        : cat === 'shoes'
          ? getMaterialList(meshesByName.avaturn_shoes_0)
          : getMaterialList(meshesByName.avaturn_look_0);

      if (textureUrl && targetMats.length > 0) {
        const finalUrl = smartCrop ? await centerCropImage(textureUrl, 0.65) : textureUrl;
        await new Promise((resolve) => {
          const loader = new THREE.TextureLoader();
          loader.load(
            finalUrl,
            (texture) => {
              texture.flipY = isOverlay; // true for procedural Three.js overlays, false for glTF
              texture.colorSpace = THREE.SRGBColorSpace;
              texture.wrapS = THREE.RepeatWrapping;
              texture.wrapT = THREE.RepeatWrapping;
              texture.repeat.set(uvRepeat, uvRepeat);
              texture.center.set(0.5, 0.5);
              texture.rotation = (texRotation * Math.PI) / 180;
              customTextures.add(texture);

              targetMats.forEach((m, idx) => {
                m.map = texture;
                if (m.color) m.color.set(color);
                if (cat === 'dress') {
                  const orig = sceneRefs.current.originalsByMesh.avaturn_look_0?.[idx];
                  m.roughness = typeof orig?.roughness === 'number' ? orig.roughness : 0.65;
                }
                m.needsUpdate = true;
              });
              resolve();
            },
            undefined,
            () => resolve()
          );
        });
      } else if (targetMats.length > 0) {
        targetMats.forEach((m) => {
          if (m.color) m.color.set(color);
          m.needsUpdate = true;
        });
      }

      setSlots((prev) => {
        const next = { ...prev };
        if (cat === 'dress') {
          next.shirt = { ...prev.shirt, active: false };
          next.pants = { ...prev.pants, active: false };
        } else if (cat === 'shirt' || cat === 'pants') {
          next.dress = { ...prev.dress, active: false };
        }
        next[cat] = {
          active: true,
          textureUrl: textureUrl ?? prev[cat].textureUrl,
          color,
          itemId: itemId ?? prev[cat].itemId,
          label: label || prev[cat].label || CATEGORY_LABELS[cat],
        };
        syncVisibilityToScene(next);
        return next;
      });
    },
    [smartCrop, uvRepeat, texRotation, syncVisibilityToScene]
  );

  const loadGLBModel = useCallback(
    (url) => {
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
                roughness: typeof mat.roughness === 'number' ? mat.roughness : 0.7,
              }));
            }
          });

          scene.add(model);
          sceneRefs.current.avatarRoot = model;
          sceneRefs.current.meshesByName = discoveredMeshes;
          sceneRefs.current.originalsByMesh = originals;

          setSlots(INITIAL_SLOTS);
          syncVisibilityToScene(INITIAL_SLOTS);
          setLoadingModel(false);
        },
        undefined,
        (err) => {
          setLoadError(err?.message || '3D model yüklenemedi.');
          setLoadingModel(false);
        }
      );
    },
    [syncVisibilityToScene]
  );

  // Initialize Three.js Scene + RoomEnvironment + PMREMGenerator + Overlays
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

    const overlays = buildOverlayGarments(scene);

    sceneRefs.current.scene = scene;
    sceneRefs.current.renderer = renderer;
    sceneRefs.current.camera = camera;
    sceneRefs.current.controls = controls;
    sceneRefs.current.overlays = overlays;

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

  // Live update UV repeat & rotation when controls change
  useEffect(() => {
    const { meshesByName, overlays, customTextures } = sceneRefs.current;
    const mats = [
      ...(overlays ? [overlays.shirt.mat, overlays.coat.mat, overlays.pants.mat] : []),
      ...getMaterialList(meshesByName.avaturn_look_0),
      ...getMaterialList(meshesByName.avaturn_shoes_0),
    ];
    mats.forEach((mat) => {
      if (mat.map && customTextures.has(mat.map)) {
        mat.map.repeat.set(uvRepeat, uvRepeat);
        mat.map.center.set(0.5, 0.5);
        mat.map.rotation = (texRotation * Math.PI) / 180;
        mat.map.needsUpdate = true;
      }
    });
  }, [uvRepeat, texRotation]);

  // Ensure visibility & base under-layer material always stay synced after React commits `slots`
  useEffect(() => {
    if (!loadingModel) {
      syncVisibilityToScene(slots);
    }
  }, [slots, loadingModel, syncVisibilityToScene]);

  // Apply pending item from Gardırop tab
  useEffect(() => {
    if (!loadingModel && pendingWearItem) {
      const cat = normalizeCategory(pendingWearItem.category);
      setActiveCategory(cat);
      applyToSlot(cat, {
        textureUrl: pendingWearItem.imageUrl,
        itemId: pendingWearItem.id,
        label: pendingWearItem.name,
      });
      onClearPendingWear?.();
    }
  }, [loadingModel, pendingWearItem, applyToSlot, onClearPendingWear]);

  // Restore all 5 slots from a saved Kombinler entry
  useEffect(() => {
    if (!loadingModel && pendingCombo) {
      const restore = async () => {
        if (pendingCombo.slots) {
          for (const cat of ['shirt', 'coat', 'dress', 'pants', 'shoes']) {
            const slotData = pendingCombo.slots[cat];
            if (slotData?.active) {
              await applyToSlot(cat, {
                textureUrl: slotData.textureUrl || '',
                color: slotData.color || '#ffffff',
                itemId: slotData.itemId || null,
                label: slotData.label || pendingCombo.name,
              });
            }
          }
        } else {
          if (pendingCombo.look?.textureUrl) {
            await applyToSlot('dress', {
              textureUrl: pendingCombo.look.textureUrl,
              color: pendingCombo.look.color || '#ffffff',
              label: pendingCombo.name,
            });
          }
          if (pendingCombo.shoes?.textureUrl) {
            await applyToSlot('shoes', {
              textureUrl: pendingCombo.shoes.textureUrl,
              color: pendingCombo.shoes.color || '#ffffff',
              label: pendingCombo.name,
            });
          }
        }
        onClearPendingCombo?.();
      };
      restore();
    }
  }, [loadingModel, pendingCombo, applyToSlot, onClearPendingCombo]);

  // Upload clothing -> auto-save with activeCategory -> apply immediately
  const handleUploadTexture = async (file) => {
    if (!file) return;
    const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Yeni Kıyafet';
    const localUrl = URL.createObjectURL(file);

    await applyToSlot(activeCategory, {
      textureUrl: localUrl,
      color: '#ffffff',
      label: cleanName,
    });

    setUploadingClothing(true);
    try {
      const savedItem = await addWardrobeItem({
        imageFile: file,
        type: 'clothing',
        name: cleanName,
        category: activeCategory,
      });
      if (savedItem?.id) {
        setSlots((prev) => ({
          ...prev,
          [activeCategory]: {
            ...prev[activeCategory],
            itemId: savedItem.id,
            textureUrl: savedItem.imageUrl,
            label: savedItem.name,
          },
        }));
      }
      await onRefreshWardrobe?.();
    } catch {
      // Keep local texture applied even if backend is unavailable
    } finally {
      setUploadingClothing(false);
    }
  };

  const handleClearSlot = (cat) => {
    const { meshesByName, originalsByMesh, overlays } = sceneRefs.current;
    if (cat === 'dress' || cat === 'shoes') {
      const meshName = cat === 'shoes' ? 'avaturn_shoes_0' : 'avaturn_look_0';
      const mesh = meshesByName[meshName];
      const originals = originalsByMesh[meshName];
      if (mesh && originals) {
        getMaterialList(mesh).forEach((mat, idx) => {
          const orig = originals[idx];
          if (!orig) return;
          mat.map = orig.map;
          if (mat.color && orig.color) mat.color.copy(orig.color);
          mat.needsUpdate = true;
        });
      }
    } else if (overlays?.[cat]) {
      overlays[cat].mat.map = null;
      overlays[cat].mat.color.set('#ffffff');
      overlays[cat].mat.needsUpdate = true;
    }

    setSlots((prev) => {
      const next = { ...prev, [cat]: { ...INITIAL_SLOTS[cat] } };
      syncVisibilityToScene(next);
      return next;
    });
  };

  const handleResetAll = () => {
    ['shirt', 'coat', 'dress', 'pants', 'shoes'].forEach((cat) => handleClearSlot(cat));
  };

  const handleSaveCombo = async () => {
    const { renderer } = sceneRefs.current;
    if (!renderer || savingCombo) return;

    setSavingCombo(true);
    setComboSavedToast(false);
    try {
      const snapshotDataUrl = renderer.domElement.toDataURL('image/png');
      const activeLabels = Object.values(slots)
        .filter((s) => s.active && s.label)
        .map((s) => s.label);
      const comboName =
        activeLabels.slice(0, 2).join(' + ') ||
        `3D Kombin ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;

      let backendItem = null;
      try {
        backendItem = await addWardrobeItem({
          imageBase64: snapshotDataUrl,
          type: 'result',
          name: comboName,
          category: 'dress',
        });
      } catch {
        // Persist locally if backend is unreachable
      }

      saveComboToStorage({
        id: backendItem?.id || `combo_${Date.now()}`,
        name: comboName,
        snapshotUrl: backendItem?.imageUrl || snapshotDataUrl,
        slots,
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

  const activeSlot = slots[activeCategory];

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
            Aşağıdan kategori seçip kıyafet yükle; otomatik kaydedilsin ve tek dokunuşla giydir.
          </p>
        ) : (
          <div className="wardrobe-strip">
            {wardrobeClothes.map((item) => {
              const cat = normalizeCategory(item.category);
              const isItemActive = slots[cat]?.active && slots[cat]?.itemId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`strip-item ${isItemActive ? 'active' : ''}`}
                  onClick={() => {
                    setActiveCategory(cat);
                    applyToSlot(cat, {
                      textureUrl: item.imageUrl,
                      itemId: item.id,
                      label: item.name,
                    });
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

      {/* Controls Card */}
      <section className="result-card">
        {/* 5-Pill Category Selector */}
        <div>
          <span className="section-label">Kıyafet Kategorisi Seç</span>
          <div className="quick-sample-row">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`chip-btn ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                {cat.label}
                {slots[cat.id].active ? ' •' : ''}
              </button>
            ))}
          </div>
        </div>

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
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) loadGLBModel(URL.createObjectURL(file));
          }}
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

        {/* UV Repeat & Smart Crop Toggle */}
        <div>
          <div className="result-header" style={{ marginBottom: 4 }}>
            <span className="section-label" style={{ margin: 0 }}>
              Desen Ölçeği ({uvRepeat.toFixed(1)}x)
            </span>
            {activeSlot.label && (
              <span style={{ fontSize: 11, color: '#d8b4fe' }}>{activeSlot.label}</span>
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
            Renk Tonu ({CATEGORY_LABELS[activeCategory]})
          </span>
          <div className="swatch-row">
            {GARMENT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={c.label}
                className={`swatch-btn ${activeSlot.color === c.color ? 'active' : ''}`}
                style={{ backgroundColor: c.color }}
                onClick={() => applyToSlot(activeCategory, { color: c.color })}
              />
            ))}
          </div>
        </div>

        {/* Utility Helpers */}
        <div className="quick-sample-row">
          <button
            type="button"
            className="chip-btn"
            onClick={() => setTexRotation((deg) => (deg + 90) % 360)}
          >
            <RotateCw size={14} />
            90° Döndür ({texRotation}°)
          </button>
          <button
            type="button"
            className={`chip-btn ${smartCrop ? 'active' : ''}`}
            onClick={() => setSmartCrop((v) => !v)}
          >
            <Crop size={14} />
            Merkezi Kırp (%65)
          </button>
          {activeSlot.active && (
            <button
              type="button"
              className="chip-btn"
              onClick={() => handleClearSlot(activeCategory)}
            >
              <Eraser size={14} />
              Seçili Katmanı Kaldır
            </button>
          )}
          <button type="button" className="chip-btn" onClick={handleResetAll}>
            <RotateCcw size={14} />
            Orijinale Dön
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => glbInputRef.current?.click()}
          >
            <Upload size={14} />
            Özel .GLB
          </button>
        </div>
      </section>
    </>
  );
}
