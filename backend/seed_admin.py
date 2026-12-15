"""
Script untuk membuat akun guru pertama kali.

Sebelum menjalankan, isi nilai berikut di file .env:
    SEED_ADMIN_NAMA=Nama Guru
    SEED_ADMIN_EMAIL=email@contoh.com
    SEED_ADMIN_PASSWORD=password-kuat
    SEED_ADMIN_ROLE=guru

Lalu jalankan sekali:
    venv/Scripts/python seed_admin.py

Setelah akun dibuat, baris SEED_ADMIN_* di .env bisa dihapus.
"""

import sys
from dotenv import load_dotenv
import os

load_dotenv()

NAMA     = os.getenv("SEED_ADMIN_NAMA")
EMAIL    = os.getenv("SEED_ADMIN_EMAIL")
PASSWORD = os.getenv("SEED_ADMIN_PASSWORD")
ROLE     = os.getenv("SEED_ADMIN_ROLE", "guru")

# Validasi — pastikan semua variabel sudah diisi
if not all([NAMA, EMAIL, PASSWORD]):
    print("[ERROR] Variabel SEED_ADMIN_NAMA, SEED_ADMIN_EMAIL, dan SEED_ADMIN_PASSWORD")
    print("        harus diisi di file .env sebelum menjalankan script ini.")
    sys.exit(1)

if PASSWORD == "ganti-password-ini":
    print("[ERROR] Ganti nilai SEED_ADMIN_PASSWORD di .env dengan password yang kuat!")
    sys.exit(1)

from database import SessionLocal
from models.models import User, RoleEnum
from utils.auth import hash_password


def seed():
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.email == EMAIL).first()
        if existing:
            print(f"[SKIP] Akun '{EMAIL}' sudah ada (role: {existing.role})")
            return

        role_enum = RoleEnum.admin if ROLE == "admin" else RoleEnum.guru

        user = User(
            nama=NAMA,
            email=EMAIL,
            password=hash_password(PASSWORD),
            role=role_enum,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        print(f"[OK] Akun berhasil dibuat:")
        print(f"     Nama  : {user.nama}")
        print(f"     Email : {user.email}")
        print(f"     Role  : {user.role}")
        print()
        print("Setelah login, segera hapus baris SEED_ADMIN_* dari .env")

    except Exception as e:
        db.rollback()
        print(f"[ERROR] Gagal membuat akun: {e}")
        sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    seed()
