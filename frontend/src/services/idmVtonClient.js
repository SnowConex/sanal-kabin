import { Client } from '@gradio/client';

const CATEGORY_PROMPTS = {
  shirt: 'Stylish upper body top shirt or blouse',
  coat: 'Stylish outerwear coat or jacket',
  dress: 'Stylish full body dress',
  pants: 'Stylish pants or trousers',
  shoes: 'Stylish footwear',
  top: 'Stylish upper body top garment',
  bottom: 'Stylish lower body pants or skirt',
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
    img.src = src;
  });
}

export async function toResizedDataUrl(fileOrUrl, maxDim = 1024) {
  let src = '';
  let revoke = false;

  if (fileOrUrl instanceof Blob) {
    src = URL.createObjectURL(fileOrUrl);
    revoke = true;
  } else if (typeof fileOrUrl === 'string') {
    src = fileOrUrl;
  } else {
    throw new Error('Geçersiz görsel kaynağı.');
  }

  try {
    const img = await loadImage(src);
    let { naturalWidth: width, naturalHeight: height } = img;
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
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    if (revoke) URL.revokeObjectURL(src);
  }
}

export async function toResizedBlob(fileOrUrl, maxDim = 1024) {
  const dataUrl = await toResizedDataUrl(fileOrUrl, maxDim);
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function runIdmVtonTryOn({ personSource, clothingSource, category = 'shirt' }) {
  const [personBlob, clothingBlob] = await Promise.all([
    toResizedBlob(personSource, 1024),
    toResizedBlob(clothingSource, 1024),
  ]);

  const garment_des = CATEGORY_PROMPTS[category] || CATEGORY_PROMPTS.shirt;

  try {
    const client = await Client.connect('yisol/IDM-VTON');
    const result = await client.predict('/tryon', {
      dict: { background: personBlob, layers: [], composite: null },
      garm_img: clothingBlob,
      garment_des,
      is_checked: true,
      is_checked_crop: false,
      denoise_steps: 30,
      seed: 42,
    });

    const first = Array.isArray(result?.data) ? result.data[0] : null;
    const resultUrl = typeof first === 'string' ? first : first?.url;
    if (!resultUrl) {
      throw new Error('Yapay zeka sunucusundan sonuç görseli alınamadı.');
    }
    return { resultUrl };
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (
      msg.toLowerCase().includes('queue') ||
      msg.toLowerCase().includes('gpu') ||
      msg.toLowerCase().includes('quota') ||
      msg.toLowerCase().includes('exceeded') ||
      msg.toLowerCase().includes('busy')
    ) {
      throw new Error(
        'Ücretsiz AI sunucusu şu anda yoğun (ZeroGPU sırası dolu). Lütfen 30 saniye sonra tekrar deneyin.'
      );
    }
    throw new Error(msg || 'AI deneme sırasında bir hata oluştu. Lütfen tekrar deneyin.');
  }
}
