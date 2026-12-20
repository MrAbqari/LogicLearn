from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from database import engine
from models import models
from routers import auth, materi, upload, soal, quiz, prepost, laporan, remedial, penguatan, kuis_komprehensif, lkpd

models.Base.metadata.create_all(bind=engine)

# Bersihkan token blacklist yang sudah expired saat startup
def _cleanup_expired_tokens():
    from sqlalchemy.orm import sessionmaker
    from models.models import TokenBlacklist
    from datetime import datetime, timezone
    Session = sessionmaker(bind=engine)
    db = Session()
    try:
        db.query(TokenBlacklist).filter(
            TokenBlacklist.expired_at < datetime.now(timezone.utc)
        ).delete()
        db.commit()
    except Exception:
        pass
    finally:
        db.close()

_cleanup_expired_tokens()

limiter = Limiter(key_func=get_remote_address)

app = FastAPI(title="LMS API")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# ── CORS ──────────────────────────────────────────────────────────────────────
# Daftarkan semua origin frontend yang diizinkan.
# Jika URL Azure berubah, update di sini lalu redeploy backend.
ALLOWED_ORIGINS = [
    # Development lokal
    "http://localhost:5173",
    "http://localhost:3000",
    # Production — Azure Static Web Apps (frontend)
    "https://lively-forest-0e0a40800.6.azurestaticapps.net",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response

app.include_router(auth.router)
app.include_router(materi.router)
app.include_router(upload.router)
app.include_router(soal.router)
app.include_router(quiz.router)
app.include_router(prepost.router)
app.include_router(laporan.router)
app.include_router(remedial.router)
app.include_router(penguatan.router)
app.include_router(kuis_komprehensif.router)
app.include_router(lkpd.router)

@app.get("/")
def root():
    return {"message": "LMS API berjalan"}
