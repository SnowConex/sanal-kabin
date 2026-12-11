import sharp from 'sharp';

const VALID_CATEGORIES = new Set(['top', 'bottom', 'dress']);

const CATEGORY_MAP = {
  top: { fal: 'upper_body', replicate: 'upper_body', label: 'Üst Giyim (Top)' },
  bottom: { fal: 'lower_body', replicate: 'lower_body', label: 'Alt Giyim (Bottom)' },
  dress: { fal: 'dresses', replicate: 'dresses', label: 'Elbise (Dress)' },
};

export function normalizeCategory(category) {
  const value = String(category || 'top').trim().toLowerCase();
  return VALID_CATEGORIES.has(value) ? value : 'top';
}

export function detectActiveProvider(env = process.env) {
  const requested = String(env.VTON_PROVIDER || '').trim().toLowerCase();

  if (requested === 'demo') {
    return { mode: 'demo', provider: 'demo-local' };
  }
  if (requested === 'gemini' && env.GEMINI_API_KEY) {
    return { mode: 'gemini', provider: env.GEMINI_MODEL || 'gemini-2.0-flash-exp-image-generation' };
  }
  if (requested === 'fal' && env.FAL_KEY) {
    return { mode: 'fal', provider: env.FAL_VTON_MODEL || 'fal-ai/idm-vton' };
  }
  if (requested === 'replicate' && env.REPLICATE_API_TOKEN) {
    return { mode: 'replicate', provider: 'replicate/idm-vton' };
  }

  if (env.GEMINI_API_KEY) {
    return { mode: 'gemini', provider: env.GEMINI_MODEL || 'gemini-2.0-flash-exp-image-generation' };
  }
  if (env.FAL_KEY) {
    return { mode: 'fal', provider: env.FAL_VTON_MODEL || 'fal-ai/idm-vton' };
  }
  if (env.REPLICATE_API_TOKEN) {
    return { mode: 'replicate', provider: 'replicate/idm-vton' };
  }

  return { mode: 'demo', provider: 'demo-local' };
}

function toDataUri(buffer, mime = 'image/jpeg') {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

async function fetchImageBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download generated image (${res.status})`);
  }
  const arrayBuf = await res.arrayBuffer();
  return Buffer.from(arrayBuf);
}

async function runGeminiTryOn({ personBuffer, personMime, clothingBuffer, clothingMime, category }, env) {
  const model = env.GEMINI_MODEL || 'gemini-2.0-flash-exp-image-generation';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  const prompt = `Virtual try-on task: Dress the person in the first image with the ${category} garment shown in the second image. Preserve the person's face, pose, body shape, skin tone, and background naturally while realistically fitting the garment.`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType: personMime || 'image/jpeg', data: personBuffer.toString('base64') } },
            { inlineData: { mimeType: clothingMime || 'image/jpeg', data: clothingBuffer.toString('base64') } },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE', 'TEXT'],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const imagePart = parts.find((p) => p.inlineData?.data);
  if (!imagePart) {
    throw new Error('Gemini API did not return an image');
  }

  const rawBuffer = Buffer.from(imagePart.inlineData.data, 'base64');
  return sharp(rawBuffer).png().toBuffer();
}

async function runFalTryOn({ personBuffer, personMime, clothingBuffer, clothingMime, category }, env) {
  const model = env.FAL_VTON_MODEL || 'fal-ai/idm-vton';
  const endpoint = `https://fal.run/${model}`;
  const falCategory = CATEGORY_MAP[category].fal;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Key ${env.FAL_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      human_image_url: toDataUri(personBuffer, personMime),
      garment_image_url: toDataUri(clothingBuffer, clothingMime),
      category: falCategory,
      garment_des: `A stylish ${category} garment`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`fal.ai API error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const imageUrl = data?.image?.url || data?.images?.[0]?.url;
  if (!imageUrl) {
    throw new Error('fal.ai did not return an image URL');
  }

  const rawBuffer = await fetchImageBuffer(imageUrl);
  return sharp(rawBuffer).png().toBuffer();
}

async function runReplicateTryOn({ personBuffer, personMime, clothingBuffer, clothingMime, category }, env) {
  const version =
    env.REPLICATE_VTON_VERSION ||
    'c871bb9b046607b680449ecbae55fd8c6d945e0a1948644bf2361b3d021d3ff4';

  const createRes = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.REPLICATE_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      version,
      input: {
        human_img: toDataUri(personBuffer, personMime),
        garm_img: toDataUri(clothingBuffer, clothingMime),
        category: CATEGORY_MAP[category].replicate,
        garment_des: `A ${category} garment`,
      },
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Replicate API error (${createRes.status}): ${errText}`);
  }

  let prediction = await createRes.json();
  const pollUrl = prediction?.urls?.get;
  if (!pollUrl) {
    throw new Error('Replicate response missing polling URL');
  }

  const deadline = Date.now() + 90_000;
  while (prediction.status !== 'succeeded' && prediction.status !== 'failed' && prediction.status !== 'canceled') {
    if (Date.now() > deadline) {
      throw new Error('Replicate prediction timed out');
    }
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(pollUrl, {
      headers: { Authorization: `Bearer ${env.REPLICATE_API_TOKEN}` },
    });
    if (!pollRes.ok) {
      throw new Error(`Replicate polling error (${pollRes.status})`);
    }
    prediction = await pollRes.json();
  }

  if (prediction.status !== 'succeeded') {
    throw new Error(`Replicate prediction ${prediction.status}: ${prediction.error || 'unknown error'}`);
  }

  const outputUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (!outputUrl) {
    throw new Error('Replicate returned empty output');
  }

  const rawBuffer = await fetchImageBuffer(outputUrl);
  return sharp(rawBuffer).png().toBuffer();
}

async function runDemoTryOn({ personBuffer, clothingBuffer, category }) {
  const width = 768;
  const height = 1024;

  const basePerson = await sharp(personBuffer)
    .rotate()
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .png()
    .toBuffer();

  // Subtle garment blend region based on category (top/bottom/dress)
  const region =
    category === 'top'
      ? { w: 320, h: 310, left: 224, top: 240 }
      : category === 'bottom'
        ? { w: 300, h: 380, left: 234, top: 510 }
        : { w: 330, h: 560, left: 219, top: 245 };

  const blendedOverlay = await sharp(clothingBuffer)
    .rotate()
    .resize(region.w, region.h, { fit: 'cover', position: 'centre' })
    .ensureAlpha(0.58)
    .png()
    .toBuffer();

  // Floating garment card in bottom-right corner
  const cardSize = 188;
  const garmentCard = await sharp(clothingBuffer)
    .rotate()
    .resize(cardSize, cardSize, { fit: 'cover', position: 'centre' })
    .extend({
      top: 6,
      bottom: 6,
      left: 6,
      right: 6,
      background: { r: 255, g: 255, b: 255, alpha: 0.95 },
    })
    .png()
    .toBuffer();

  const badgeSvg = Buffer.from(
    `<svg width="260" height="44" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="260" height="44" rx="22" fill="rgba(17,24,39,0.78)"/>
      <text x="20" y="28" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#FFFFFF">DEMO • ${category.toUpperCase()}</text>
    </svg>`
  );

  return sharp(basePerson)
    .composite([
      { input: blendedOverlay, left: region.left, top: region.top, blend: 'over' },
      { input: garmentCard, left: width - (cardSize + 12) - 24, top: height - (cardSize + 12) - 24 },
      { input: badgeSvg, left: 24, top: 24 },
    ])
    .png()
    .toBuffer();
}

export async function generateTryOn(params, env = process.env) {
  const category = normalizeCategory(params.category);
  const { mode, provider } = detectActiveProvider(env);

  let outputBuffer;
  let message;

  if (mode === 'gemini') {
    outputBuffer = await runGeminiTryOn({ ...params, category }, env);
    message = `Gemini (${provider}) ile sanal deneme oluşturuldu.`;
  } else if (mode === 'fal') {
    outputBuffer = await runFalTryOn({ ...params, category }, env);
    message = `fal.ai (${provider}) ile sanal deneme oluşturuldu.`;
  } else if (mode === 'replicate') {
    outputBuffer = await runReplicateTryOn({ ...params, category }, env);
    message = `Replicate (${provider}) ile sanal deneme oluşturuldu.`;
  } else {
    outputBuffer = await runDemoTryOn({ ...params, category });
    message = 'Demo modu: API anahtarı tanımlı değil, yerel önizleme oluşturuldu.';
  }

  return {
    buffer: outputBuffer,
    category,
    mode,
    provider,
    message,
  };
}
