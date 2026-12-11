import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export class WardrobeStore {
  constructor({ dataFile, uploadsDir }) {
    this.dataFile = dataFile;
    this.uploadsDir = uploadsDir;
  }

  async init() {
    await fs.mkdir(path.dirname(this.dataFile), { recursive: true });
    await fs.mkdir(path.join(this.uploadsDir, 'wardrobe'), { recursive: true });
    await fs.mkdir(path.join(this.uploadsDir, 'results'), { recursive: true });

    try {
      await fs.access(this.dataFile);
    } catch {
      await fs.writeFile(this.dataFile, JSON.stringify({ items: [] }, null, 2), 'utf8');
    }
  }

  async _read() {
    await this.init();
    const raw = await fs.readFile(this.dataFile, 'utf8');
    const parsed = JSON.parse(raw || '{"items":[]}');
    return Array.isArray(parsed.items) ? parsed.items : [];
  }

  async _write(items) {
    await fs.writeFile(this.dataFile, JSON.stringify({ items }, null, 2), 'utf8');
  }

  async list(type) {
    const items = await this._read();
    const filtered = type ? items.filter((item) => item.type === type) : items;
    return filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async getById(id) {
    const items = await this._read();
    return items.find((item) => item.id === id) || null;
  }

  async add({ type = 'clothing', name, category = 'top', imageUrl, filePath }) {
    const items = await this._read();
    const item = {
      id: `item_${crypto.randomUUID().slice(0, 8)}`,
      type: type === 'result' ? 'result' : 'clothing',
      name: (name && String(name).trim()) || (type === 'result' ? 'Deneme Sonucu' : 'Kıyafet'),
      category: ['top', 'bottom', 'dress'].includes(category) ? category : 'top',
      imageUrl,
      ...(filePath ? { filePath } : {}),
      createdAt: new Date().toISOString(),
    };
    items.unshift(item);
    await this._write(items);
    return this._sanitize(item);
  }

  async remove(id) {
    const items = await this._read();
    const idx = items.findIndex((item) => item.id === id);
    if (idx === -1) return null;

    const [removed] = items.splice(idx, 1);
    await this._write(items);

    if (removed.filePath) {
      const resolved = path.resolve(removed.filePath);
      const uploadsRoot = path.resolve(this.uploadsDir);
      if (resolved.startsWith(uploadsRoot)) {
        await fs.unlink(resolved).catch(() => {});
      }
    }

    return this._sanitize(removed);
  }

  _sanitize(item) {
    const { filePath, ...publicItem } = item;
    return publicItem;
  }

  async listPublic(type) {
    const items = await this.list(type);
    return items.map((item) => this._sanitize(item));
  }
}
