import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { detectActiveProvider, generateTryOn, normalizeCategory } from './services/vtonProvider.js';
import { WardrobeStore } from './services/wardrobeStore.js';
import { ModelStore } from './services/modelStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');

function parseBase64Image(input) {
  const match = String(input || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1];
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  return { buffer: Buffer.from(match[2], 'base64'), ext };
}

export function createApp(options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT;
  const dataFile = options.dataFile || path.join(rootDir, 'data', 'wardrobe.json');
  const modelFile = options.modelFile || path.join(path.dirname(dataFile), 'model.json');
  const uploadsDir = options.uploadsDir || path.join(rootDir, 'uploads');
  const env = options.env || process.env;

  const store = new WardrobeStore({ dataFile, uploadsDir });
  const modelStore = new ModelStore({ modelFile, uploadsDir });
  const app = express();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (file.mimetype && file.mimetype.startsWith('image/')) {
        cb(null, true);
      } else {
        cb(new Error('Yalnızca görsel dosyaları yüklenebilir (JPEG, PNG, WEBP).'));
      }
    },
  });

  app.use(cors());
  app.use(express.json({ limit: '15mb' }));
  app.use('/api/uploads', express.static(uploadsDir));
  app.use('/uploads', express.static(uploadsDir));

  app.get('/api/health', (_req, res) => {
    const { mode, provider } = detectActiveProvider(env);
    res.json({
      status: 'ok',
      mode,
      provider,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/model', async (_req, res, next) => {
    try {
      const model = await modelStore.get();
      res.json({ model });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/model', upload.single('image'), async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Model fotoğrafı (image) zorunludur.' });
      }
      const model = await modelStore.save({
        buffer: req.file.buffer,
        mime: req.file.mimetype,
      });
      res.json({ model });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/try-on',
    upload.fields([
      { name: 'person', maxCount: 1 },
      { name: 'clothing', maxCount: 1 },
    ]),
    async (req, res, next) => {
      try {
        await store.init();
        const personFile = req.files?.person?.[0];
        const clothingFile = req.files?.clothing?.[0];
        const clothingId = req.body?.clothingId;

        let personBuffer = personFile?.buffer;
        let personMime = personFile?.mimetype || 'image/jpeg';

        if (!personBuffer) {
          const savedModel = await modelStore.getBuffer();
          if (savedModel) {
            personBuffer = savedModel.buffer;
            personMime = savedModel.mime;
          }
        }

        if (!personBuffer) {
          return res.status(400).json({ error: 'Kişi fotoğrafı (person) veya kayıtlı model zorunludur.' });
        }

        let clothingBuffer = clothingFile?.buffer;
        let clothingMime = clothingFile?.mimetype || 'image/jpeg';

        if (!clothingBuffer && clothingId) {
          const item = await store.getById(clothingId);
          if (!item) {
            return res.status(404).json({ error: 'Seçilen kıyafet gardıropta bulunamadı.' });
          }
          const localPath = item.filePath || path.join(uploadsDir, item.imageUrl.replace(/^\/api\/uploads\//, ''));
          clothingBuffer = await fs.readFile(localPath);
          clothingMime = localPath.endsWith('.png') ? 'image/png' : 'image/jpeg';
        }

        if (!clothingBuffer) {
          return res.status(400).json({ error: 'Kıyafet fotoğrafı (clothing) veya clothingId zorunludur.' });
        }

        const category = normalizeCategory(req.body?.category);
        const result = await generateTryOn(
          {
            personBuffer,
            personMime,
            clothingBuffer,
            clothingMime,
            category,
          },
          env
        );

        const id = `tryon_${crypto.randomUUID().slice(0, 8)}`;
        const filename = `${id}.png`;
        const filePath = path.join(uploadsDir, 'results', filename);
        await fs.writeFile(filePath, result.buffer);

        res.json({
          id,
          resultUrl: `/api/uploads/results/${filename}`,
          category: result.category,
          mode: result.mode,
          provider: result.provider,
          message: result.message,
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/wardrobe', async (req, res, next) => {
    try {
      const type = req.query.type ? String(req.query.type) : undefined;
      const items = await store.listPublic(type);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/wardrobe', upload.single('image'), async (req, res, next) => {
    try {
      await store.init();
      const type = req.body?.type === 'result' ? 'result' : 'clothing';
      const name = req.body?.name;
      const category = normalizeCategory(req.body?.category);

      if (req.file) {
        const ext = req.file.mimetype?.includes('png')
          ? 'png'
          : req.file.mimetype?.includes('webp')
            ? 'webp'
            : 'jpg';
        const subdir = type === 'result' ? 'results' : 'wardrobe';
        const filename = `${type}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
        const filePath = path.join(uploadsDir, subdir, filename);
        await fs.writeFile(filePath, req.file.buffer);

        const item = await store.add({
          type,
          name,
          category,
          imageUrl: `/api/uploads/${subdir}/${filename}`,
          filePath,
        });
        return res.status(201).json({ item });
      }

      if (req.body?.imageBase64) {
        const parsed = parseBase64Image(req.body.imageBase64);
        if (!parsed) {
          return res.status(400).json({ error: 'Geçersiz base64 görsel formatı.' });
        }
        const subdir = type === 'result' ? 'results' : 'wardrobe';
        const filename = `${type}_${crypto.randomUUID().slice(0, 8)}.${parsed.ext}`;
        const filePath = path.join(uploadsDir, subdir, filename);
        await fs.writeFile(filePath, parsed.buffer);

        const item = await store.add({
          type,
          name,
          category,
          imageUrl: `/api/uploads/${subdir}/${filename}`,
          filePath,
        });
        return res.status(201).json({ item });
      }

      if (req.body?.imageUrl) {
        const item = await store.add({
          type,
          name,
          category,
          imageUrl: String(req.body.imageUrl),
        });
        return res.status(201).json({ item });
      }

      return res.status(400).json({ error: 'Görsel (image, imageBase64 veya imageUrl) zorunludur.' });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/wardrobe/:id', async (req, res, next) => {
    try {
      const removed = await store.remove(req.params.id);
      if (!removed) {
        return res.status(404).json({ error: 'Kayıt bulunamadı.' });
      }
      res.json({ deleted: true, id: removed.id });
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    const status = err instanceof multer.MulterError ? 400 : 500;
    res.status(status).json({ error: err.message || 'Sunucu hatası oluştu.' });
  });

  return app;
}
