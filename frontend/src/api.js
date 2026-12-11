const API_BASE = '/api';
const LOCAL_WARDROBE_KEY = 'sanal-kabin-wardrobe-v1';

async function parseJson(res) {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`API_UNAVAILABLE:${res.status}`);
  }
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || `Sunucu hatası (${res.status})`);
  }
  return data;
}

function readLocalWardrobe() {
  try {
    const raw = localStorage.getItem(LOCAL_WARDROBE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalWardrobe(items) {
  localStorage.setItem(LOCAL_WARDROBE_KEY, JSON.stringify(items));
}

function resizeImageFileToDataUrl(file, maxDim = 800) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function fetchHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    return await parseJson(res);
  } catch {
    // Static / Vercel hosting fallback: 3D Studio runs locally with localStorage
    return { status: 'ok', mode: 'local', provider: 'localStorage' };
  }
}

export async function fetchSavedModel() {
  const res = await fetch(`${API_BASE}/model`);
  const data = await parseJson(res);
  return data.model || null;
}

export async function saveDefaultModel(imageFile) {
  const formData = new FormData();
  formData.append('image', imageFile);
  const res = await fetch(`${API_BASE}/model`, {
    method: 'POST',
    body: formData,
  });
  const data = await parseJson(res);
  return data.model || null;
}

export async function runTryOn({ personFile, clothingFile, clothingId, category }) {
  const formData = new FormData();
  if (personFile) {
    formData.append('person', personFile);
  }
  if (clothingFile) {
    formData.append('clothing', clothingFile);
  } else if (clothingId) {
    formData.append('clothingId', clothingId);
  }
  formData.append('category', category || 'top');

  const res = await fetch(`${API_BASE}/try-on`, {
    method: 'POST',
    body: formData,
  });
  return parseJson(res);
}

export async function fetchWardrobe(type) {
  try {
    const query = type ? `?type=${encodeURIComponent(type)}` : '';
    const res = await fetch(`${API_BASE}/wardrobe${query}`);
    const data = await parseJson(res);
    return data.items || [];
  } catch {
    const items = readLocalWardrobe();
    return type ? items.filter((item) => item.type === type) : items;
  }
}

export async function addWardrobeItem({ imageFile, imageUrl, imageBase64, type, name, category }) {
  try {
    if (imageFile) {
      const formData = new FormData();
      formData.append('image', imageFile);
      formData.append('type', type);
      formData.append('name', name);
      formData.append('category', category);

      const res = await fetch(`${API_BASE}/wardrobe`, {
        method: 'POST',
        body: formData,
      });
      const data = await parseJson(res);
      return data.item;
    }

    const res = await fetch(`${API_BASE}/wardrobe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl, imageBase64, type, name, category }),
    });
    const data = await parseJson(res);
    return data.item;
  } catch {
    const resolvedUrl = imageFile
      ? await resizeImageFileToDataUrl(imageFile, 800)
      : imageBase64 || imageUrl || '';
    const item = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: type || 'clothing',
      name: name || 'Kıyafet',
      category: category || 'top',
      imageUrl: resolvedUrl,
      createdAt: new Date().toISOString(),
    };
    const items = readLocalWardrobe();
    writeLocalWardrobe([item, ...items]);
    return item;
  }
}

export async function deleteWardrobeItem(id) {
  try {
    const res = await fetch(`${API_BASE}/wardrobe/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return await parseJson(res);
  } catch {
    const items = readLocalWardrobe();
    writeLocalWardrobe(items.filter((item) => item.id !== id));
    return { deleted: true, id };
  }
}
