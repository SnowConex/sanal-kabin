# Sanal Kabin — iPhone Virtual Try-On App

iPhone-first mobile PWA (`frontend/`) + Node.js/Express API (`backend/`) for trying on clothes virtually using Gemini, fal.ai, or Replicate VTON APIs — with a built-in local **Demo Mode** when no API key is configured.

## Project Structure

```text
virtual-try-on/
├── backend/          # Express API (port 3001)
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   └── services/
│   │       ├── vtonProvider.js
│   │       └── wardrobeStore.js
│   ├── tests/
│   │   └── api.test.js
│   ├── .env.example
│   └── package.json
├── frontend/         # React + Vite iOS PWA (proxies /api -> localhost:3001)
└── README.md
```

## Quick Start

### 1. Backend

```bash
cd backend
npm install
# Optional: copy .env.example to .env and add GEMINI_API_KEY, FAL_KEY, or REPLICATE_API_TOKEN
npm start
```

The backend listens on `http://localhost:3001` by default.
If no API key is set in `backend/.env`, it automatically runs in **Demo Mode** and generates local composite previews using `sharp`.

Run backend tests:

```bash
cd backend
npm test
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

### 3. Opening on iPhone (PWA)

1. Ensure your iPhone and development machine are on the same Wi-Fi network (or expose via HTTPS tunnel).
2. Open the Vite URL in **Safari** on iPhone.
3. Tap **Share** -> **Add to Home Screen** (*Ana Ekrana Ekle*) to launch **Sanal Kabin** as a full-screen iOS app.

## Backend API Endpoints

- `GET /api/health` — Returns `{ status: "ok", mode, provider, timestamp }`.
- `GET /api/model` — Returns `{ model: { imageUrl, updatedAt } | null }` for the saved default model photo.
- `POST /api/model` — `multipart/form-data` with `image` (file) to save/replace the default model photo locally.
- `POST /api/try-on` — `multipart/form-data` with `person` (file, optional if a default model is saved), `clothing` (file) or `clothingId` (wardrobe item ID), and `category` (`top` | `bottom` | `dress`). Returns `{ id, resultUrl, category, mode, provider, message, createdAt }`.
- `GET /api/wardrobe` — Lists saved items (`?type=clothing` or `?type=result`).
- `POST /api/wardrobe` — Saves a clothing item or try-on result (`multipart/form-data` `image` or JSON `imageUrl` / `imageBase64`).
- `DELETE /api/wardrobe/:id` — Deletes a saved item and its local upload if applicable.
