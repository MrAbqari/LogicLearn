# LMS LogicLearn

Learning Management System berbasis algoritma dengan AI adaptif (LOGI).

## Stack

- **Frontend**: React + Vite + Tailwind CSS
- **Backend**: Python + FastAPI + SQLAlchemy
- **Database**: PostgreSQL
- **Media**: Cloudinary
- **AI**: Groq (teks) + Gemini Flash Lite (vision)

---

## Setup Backend

### 1. Buat virtual environment & install dependencies

```bash
cd backend
python -m venv venv

# Windows
venv\Scripts\activate
# Mac/Linux
source venv/bin/activate

pip install -r requirements.txt
```

### 2. Konfigurasi environment

```bash
cp .env.example .env
# Edit .env — isi DATABASE_URL, SECRET_KEY, API keys
```

### 3. Jalankan migrasi database

```bash
python migrate.py
```

### 4. Buat akun admin pertama

Isi `SEED_ADMIN_*` di `.env` lalu jalankan:

```bash
python seed_admin.py
```

### 5. Jalankan server

```bash
uvicorn main:app --reload
# Server berjalan di http://localhost:8000
```

---

## Setup Frontend

```bash
cd frontend
npm install
npm run dev
# App berjalan di http://localhost:5173
```

---

## Struktur Folder

```
LMS/
├── backend/
│   ├── main.py          # Entry point FastAPI
│   ├── migrate.py       # Jalankan migrasi DB
│   ├── seed_admin.py    # Buat akun admin pertama
│   ├── .env.example     # Template environment variables
│   ├── models/          # SQLAlchemy models
│   ├── routers/         # API endpoints
│   ├── schemas/         # Pydantic schemas
│   └── utils/           # Helper functions
└── frontend/
    ├── src/
    │   ├── pages/       # Halaman React
    │   └── components/  # Komponen UI
    └── ...
```

---

## Urutan deploy di server baru

1. Clone repo
2. Setup backend (langkah 1–5 di atas)
3. Setup frontend (`npm install && npm run build`)
4. Serve frontend build dengan Nginx/Caddy
5. Jalankan backend dengan `uvicorn` atau `gunicorn`
