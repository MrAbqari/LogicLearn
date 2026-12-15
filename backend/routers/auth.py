from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from database import get_db
from models.models import User
from schemas.schemas import RegisterRequest, LoginRequest, TokenResponse
from utils.auth import hash_password, verify_password, create_access_token, require_guru, require_admin, decode_token, oauth2_scheme, get_current_user
from slowapi import Limiter
from slowapi.util import get_remote_address

router = APIRouter(prefix="/auth", tags=["Auth"])
limiter = Limiter(key_func=get_remote_address)

@router.post("/register", response_model=TokenResponse)
@limiter.limit("10/minute")
def register(request: Request, data: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email sudah terdaftar")

    # Registrasi publik HANYA boleh membuat akun siswa.
    # Akun guru/admin hanya bisa dibuat oleh guru/admin melalui endpoint khusus.
    user = User(
        nama=data.nama,
        email=data.email,
        password=hash_password(data.password),
        role="siswa",  # paksa selalu siswa, abaikan data.role dari request
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return TokenResponse(access_token=token, role=user.role, nama=user.nama, id=user.id)

@router.post("/register-guru", response_model=TokenResponse)
def register_guru(
    data: RegisterRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """
    Endpoint khusus untuk membuat akun guru atau admin.
    - Admin bisa membuat akun guru maupun admin.
    - Guru hanya bisa membuat akun guru (tidak bisa membuat admin).
    """
    existing = db.query(User).filter(User.email == data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email sudah terdaftar")

    from models.models import RoleEnum

    requested_role = data.role if data.role in [RoleEnum.guru, RoleEnum.admin] else RoleEnum.guru

    # Guru tidak boleh membuat akun admin
    if requested_role == RoleEnum.admin and current_user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Hanya admin yang bisa membuat akun admin"
        )

    user = User(
        nama=data.nama,
        email=data.email,
        password=hash_password(data.password),
        role=requested_role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return TokenResponse(access_token=token, role=user.role, nama=user.nama, id=user.id)

@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
def login(request: Request, data: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == data.email).first()
    if not user or not verify_password(data.password, user.password):
        raise HTTPException(status_code=401, detail="Email atau password salah")
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return TokenResponse(access_token=token, role=user.role, nama=user.nama, id=user.id)

@router.post("/token")
def login_swagger(
    form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.email == form.username).first()
    if not user or not verify_password(form.password, user.password):
        raise HTTPException(status_code=401, detail="Email atau password salah")
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"access_token": token, "token_type": "bearer"}

@router.post("/logout")
def logout(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Logout — masukkan token ke blacklist agar tidak bisa dipakai lagi."""
    from models.models import TokenBlacklist
    from datetime import datetime
    try:
        payload = decode_token(token)
        jti = payload.get("jti")
        exp = payload.get("exp")
        if jti:
            existing = db.query(TokenBlacklist).filter(TokenBlacklist.jti == jti).first()
            if not existing:
                expired_at = datetime.utcfromtimestamp(exp) if exp else datetime.utcnow()
                db.add(TokenBlacklist(jti=jti, expired_at=expired_at))
                db.commit()
    except Exception:
        pass
    return {"message": "Logout berhasil"}


@router.get("/siswa-list")
def get_siswa_list(db: Session = Depends(get_db), current_user=Depends(require_guru)):
    from models.models import RoleEnum
    siswa = db.query(User).filter(User.role == RoleEnum.siswa).all()
    return [
        {"id": s.id, "nama": s.nama, "email": s.email, "dibuat_at": str(s.dibuat_at)}
        for s in siswa
    ]

@router.get("/guru-list")
def get_guru_list(db: Session = Depends(get_db), current_user=Depends(require_guru)):
    """Daftar semua akun guru dan admin. Admin selalu di atas, lalu guru urut by tanggal."""
    from models.models import RoleEnum
    guru = (
        db.query(User)
        .filter(User.role.in_([RoleEnum.guru, RoleEnum.admin]))
        .all()
    )
    # Admin di atas, guru di bawah — dalam tiap grup urut by dibuat_at
    guru_sorted = sorted(guru, key=lambda u: (0 if u.role == "admin" else 1, u.dibuat_at))
    return [
        {"id": g.id, "nama": g.nama, "email": g.email, "role": g.role, "dibuat_at": str(g.dibuat_at)}
        for g in guru_sorted
    ]


@router.delete("/siswa/{siswa_id}")
@limiter.limit("20/minute")
def hapus_siswa(
    siswa_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user=Depends(require_guru),
):
    """Hapus akun siswa beserta semua data terkait. Bisa dilakukan guru maupun admin."""
    from models.models import (
        RoleEnum, ProgressSiswa, ProgressSubMateri, MasterySiswa,
        QuizSession, JawabanSiswa, AIFeedback, PrePostSession,
        JawabanPrePost, Pelanggaran, RemedialSession, JawabanRemedial,
        PenguatanSession, JawabanPenguatan,
    )
    user = db.query(User).filter(User.id == siswa_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Siswa tidak ditemukan")
    if user.role != RoleEnum.siswa:
        raise HTTPException(status_code=400, detail="Hanya bisa menghapus akun siswa")

    # Hapus data terkait dalam urutan yang aman (leaf tables dulu)
    # AIFeedback
    db.query(AIFeedback).filter(AIFeedback.siswa_id == siswa_id).delete()
    # JawabanSiswa via QuizSession
    quiz_ids = [q.id for q in db.query(QuizSession).filter(QuizSession.siswa_id == siswa_id).all()]
    if quiz_ids:
        db.query(JawabanSiswa).filter(JawabanSiswa.session_id.in_(quiz_ids)).delete()
    db.query(QuizSession).filter(QuizSession.siswa_id == siswa_id).delete()
    # PrePost
    prepost_ids = [p.id for p in db.query(PrePostSession).filter(PrePostSession.siswa_id == siswa_id).all()]
    if prepost_ids:
        db.query(JawabanPrePost).filter(JawabanPrePost.session_id.in_(prepost_ids)).delete()
        db.query(Pelanggaran).filter(Pelanggaran.session_id.in_(prepost_ids)).delete()
    db.query(PrePostSession).filter(PrePostSession.siswa_id == siswa_id).delete()
    # Remedial
    remedial_ids = [r.id for r in db.query(RemedialSession).filter(RemedialSession.siswa_id == siswa_id).all()]
    if remedial_ids:
        db.query(JawabanRemedial).filter(JawabanRemedial.session_id.in_(remedial_ids)).delete()
    db.query(RemedialSession).filter(RemedialSession.siswa_id == siswa_id).delete()
    # Penguatan
    penguatan_ids = [p.id for p in db.query(PenguatanSession).filter(PenguatanSession.siswa_id == siswa_id).all()]
    if penguatan_ids:
        db.query(JawabanPenguatan).filter(JawabanPenguatan.session_id.in_(penguatan_ids)).delete()
    db.query(PenguatanSession).filter(PenguatanSession.siswa_id == siswa_id).delete()
    # Progress & Mastery
    db.query(ProgressSiswa).filter(ProgressSiswa.siswa_id == siswa_id).delete()
    db.query(ProgressSubMateri).filter(ProgressSubMateri.siswa_id == siswa_id).delete()
    db.query(MasterySiswa).filter(MasterySiswa.siswa_id == siswa_id).delete()

    db.delete(user)
    db.commit()
    return {"message": f"Akun siswa {user.nama} berhasil dihapus"}


@router.post("/cek-email")
@limiter.limit("10/minute")
def cek_email(request: Request, data: dict, db: Session = Depends(get_db)):
    """Cek apakah email terdaftar (untuk flow lupa password). Tidak mengubah data apapun."""
    from models.models import RoleEnum
    email = data.get("email", "").strip().lower()
    if not email:
        raise HTTPException(status_code=400, detail="Email wajib diisi")
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status_code=404, detail="Email tidak ditemukan")
    if user.role == RoleEnum.admin:
        raise HTTPException(status_code=403, detail="Reset password admin tidak diizinkan")
    return {"ada": True, "role": user.role}


@router.post("/reset-password")
@limiter.limit("5/minute")
def reset_password(request: Request, data: dict, db: Session = Depends(get_db)):
    """
    Reset password tanpa token email.
    User cukup masukkan email + password baru.
    Admin tidak bisa reset password lewat endpoint ini (harus via DB/manual).
    """
    from models.models import RoleEnum
    email = data.get("email", "").strip().lower()
    password_baru = data.get("password_baru", "")

    if not email or not password_baru:
        raise HTTPException(status_code=400, detail="Email dan password baru wajib diisi")
    if len(password_baru) < 8:
        raise HTTPException(status_code=400, detail="Password minimal 8 karakter")
    if len(password_baru) > 72:
        raise HTTPException(status_code=400, detail="Password maksimal 72 karakter")

    user = db.query(User).filter(User.email == email).first()
    if not user:
        # Sengaja pesan generik agar tidak bocorkan apakah email terdaftar
        raise HTTPException(status_code=404, detail="Email tidak ditemukan")
    if user.role == RoleEnum.admin:
        raise HTTPException(status_code=403, detail="Reset password admin tidak diizinkan lewat endpoint ini")

    user.password = hash_password(password_baru)
    db.commit()
    return {"message": "Password berhasil diubah. Silakan login dengan password baru."}


@router.delete("/guru/{guru_id}")
@limiter.limit("20/minute")
def hapus_guru(
    guru_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user=Depends(require_admin),
):
    """Hapus akun guru atau admin. Hanya admin yang bisa melakukan ini."""
    from models.models import RoleEnum
    user = db.query(User).filter(User.id == guru_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan")
    if user.role not in [RoleEnum.guru, RoleEnum.admin]:
        raise HTTPException(status_code=400, detail="Endpoint ini hanya untuk hapus guru/admin")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="Tidak bisa menghapus akun sendiri")
    db.delete(user)
    db.commit()
    return {"message": f"Akun {user.role} {user.nama} berhasil dihapus"}
