import fs from 'node:fs/promises';
import path from 'node:path';

function extFromMime(mime = '') {
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  return 'jpg';
}

function mimeFromExt(ext = '') {
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

export class ModelStore {
  constructor({ modelFile, uploadsDir }) {
    this.modelFile = modelFile;
    this.uploadsDir = uploadsDir;
    this.modelDir = path.join(uploadsDir, 'model');
  }

  async _readMeta() {
    try {
      const raw = await fs.readFile(this.modelFile, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && parsed.filePath ? parsed : null;
    } catch {
      return null;
    }
  }

  async get() {
    const meta = await this._readMeta();
    if (!meta) return null;
    try {
      await fs.access(meta.filePath);
      return {
        imageUrl: meta.imageUrl,
        updatedAt: meta.updatedAt,
      };
    } catch {
      return null;
    }
  }

  async getBuffer() {
    const meta = await this._readMeta();
    if (!meta) return null;
    try {
      const buffer = await fs.readFile(meta.filePath);
      const mime = meta.mime || mimeFromExt(path.extname(meta.filePath));
      return { buffer, mime };
    } catch {
      return null;
    }
  }

  async save({ buffer, mime = 'image/jpeg' }) {
    await fs.mkdir(path.dirname(this.modelFile), { recursive: true });
    await fs.mkdir(this.modelDir, { recursive: true });

    const prev = await this._readMeta();
    const ext = extFromMime(mime);
    const filename = `default_${Date.now()}.${ext}`;
    const filePath = path.join(this.modelDir, filename);

    await fs.writeFile(filePath, buffer);

    if (prev?.filePath && prev.filePath !== filePath) {
      await fs.unlink(prev.filePath).catch(() => {});
    }

    const meta = {
      imageUrl: `/api/uploads/model/${filename}`,
      filePath,
      mime,
      updatedAt: new Date().toISOString(),
    };
    await fs.writeFile(this.modelFile, JSON.stringify(meta, null, 2), 'utf8');

    return {
      imageUrl: meta.imageUrl,
      updatedAt: meta.updatedAt,
    };
  }
}
