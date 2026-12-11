import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { detectActiveProvider } from '../src/services/vtonProvider.js';

async function makeTestPng(color) {
  return sharp({
    create: {
      width: 200,
      height: 300,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

describe('Virtual Try-On Backend API', () => {
  let tmpDir;
  let server;
  let baseUrl;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vton-test-'));
    const app = createApp({
      dataFile: path.join(tmpDir, 'data', 'wardrobe.json'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      env: {},
    });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('detects active provider from env keys', () => {
    assert.equal(detectActiveProvider({}).mode, 'demo');
    assert.equal(detectActiveProvider({ GEMINI_API_KEY: 'g-key' }).mode, 'gemini');
    assert.equal(detectActiveProvider({ FAL_KEY: 'f-key' }).mode, 'fal');
    assert.equal(detectActiveProvider({ REPLICATE_API_TOKEN: 'r-key' }).mode, 'replicate');
    assert.equal(
      detectActiveProvider({ GEMINI_API_KEY: 'g-key', FAL_KEY: 'f-key', VTON_PROVIDER: 'fal' }).mode,
      'fal'
    );
  });

  it('GET /api/health returns ok and demo mode when no keys are set', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.mode, 'demo');
    assert.ok(body.timestamp);
  });

  it('POST /api/try-on validates required fields', async () => {
    const form = new FormData();
    const res = await fetch(`${baseUrl}/api/try-on`, { method: 'POST', body: form });
    assert.equal(res.status, 400);
  });

  it('POST /api/try-on generates demo result image and serves it', async () => {
    const personBuf = await makeTestPng({ r: 220, g: 190, b: 170 });
    const clothingBuf = await makeTestPng({ r: 30, g: 90, b: 200 });

    const form = new FormData();
    form.append('person', new Blob([personBuf], { type: 'image/png' }), 'person.png');
    form.append('clothing', new Blob([clothingBuf], { type: 'image/png' }), 'shirt.png');
    form.append('category', 'top');

    const res = await fetch(`${baseUrl}/api/try-on`, { method: 'POST', body: form });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.mode, 'demo');
    assert.equal(body.category, 'top');
    assert.match(body.resultUrl, /^\/api\/uploads\/results\/tryon_/);

    const imgRes = await fetch(`${baseUrl}${body.resultUrl}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');
  });

  it('GET/POST/DELETE /api/wardrobe manages clothing and results', async () => {
    const clothingBuf = await makeTestPng({ r: 10, g: 120, b: 90 });
    const form = new FormData();
    form.append('image', new Blob([clothingBuf], { type: 'image/png' }), 'jacket.png');
    form.append('type', 'clothing');
    form.append('name', 'Yeşil Ceket');
    form.append('category', 'top');

    const createRes = await fetch(`${baseUrl}/api/wardrobe`, { method: 'POST', body: form });
    assert.equal(createRes.status, 201);
    const { item } = await createRes.json();
    assert.equal(item.name, 'Yeşil Ceket');
    assert.equal(item.type, 'clothing');

    const listRes = await fetch(`${baseUrl}/api/wardrobe?type=clothing`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.items.length, 1);

    // Also test try-on using clothingId from wardrobe
    const personBuf = await makeTestPng({ r: 210, g: 180, b: 160 });
    const tryForm = new FormData();
    tryForm.append('person', new Blob([personBuf], { type: 'image/png' }), 'person.png');
    tryForm.append('clothingId', item.id);
    tryForm.append('category', 'top');

    const tryRes = await fetch(`${baseUrl}/api/try-on`, { method: 'POST', body: tryForm });
    assert.equal(tryRes.status, 200);
    const tryBody = await tryRes.json();

    // Save try-on result via JSON imageUrl
    const saveResultRes = await fetch(`${baseUrl}/api/wardrobe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'result',
        name: 'Favori Kombin',
        category: 'top',
        imageUrl: tryBody.resultUrl,
      }),
    });
    assert.equal(saveResultRes.status, 201);

    const resultsRes = await fetch(`${baseUrl}/api/wardrobe?type=result`);
    const resultsBody = await resultsRes.json();
    assert.equal(resultsBody.items.length, 1);

    // Delete clothing item
    const delRes = await fetch(`${baseUrl}/api/wardrobe/${item.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.deleted, true);

    const missingDel = await fetch(`${baseUrl}/api/wardrobe/${item.id}`, { method: 'DELETE' });
    assert.equal(missingDel.status, 404);
  });

  it('GET/POST /api/model saves default model and POST /api/try-on uses it when person is omitted', async () => {
    const initialRes = await fetch(`${baseUrl}/api/model`);
    assert.equal(initialRes.status, 200);
    const initialBody = await initialRes.json();
    assert.equal(initialBody.model, null);

    const badSaveRes = await fetch(`${baseUrl}/api/model`, { method: 'POST', body: new FormData() });
    assert.equal(badSaveRes.status, 400);

    const modelBuf = await makeTestPng({ r: 230, g: 200, b: 180 });
    const modelForm = new FormData();
    modelForm.append('image', new Blob([modelBuf], { type: 'image/png' }), 'model.png');

    const saveRes = await fetch(`${baseUrl}/api/model`, { method: 'POST', body: modelForm });
    assert.equal(saveRes.status, 200);
    const saveBody = await saveRes.json();
    assert.match(saveBody.model.imageUrl, /^\/api\/uploads\/model\/default_/);
    assert.ok(saveBody.model.updatedAt);

    const getRes = await fetch(`${baseUrl}/api/model`);
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.model.imageUrl, saveBody.model.imageUrl);

    const modelImgRes = await fetch(`${baseUrl}${getBody.model.imageUrl}`);
    assert.equal(modelImgRes.status, 200);
    assert.equal(modelImgRes.headers.get('content-type'), 'image/png');

    // Run /api/try-on without person file; should use saved default model
    const clothingBuf = await makeTestPng({ r: 180, g: 40, b: 60 });
    const tryForm = new FormData();
    tryForm.append('clothing', new Blob([clothingBuf], { type: 'image/png' }), 'dress.png');
    tryForm.append('category', 'dress');

    const tryRes = await fetch(`${baseUrl}/api/try-on`, { method: 'POST', body: tryForm });
    assert.equal(tryRes.status, 200);
    const tryBody = await tryRes.json();
    assert.equal(tryBody.category, 'dress');
    assert.match(tryBody.resultUrl, /^\/api\/uploads\/results\/tryon_/);
  });
});
