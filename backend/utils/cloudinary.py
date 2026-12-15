import cloudinary
import cloudinary.uploader
from dotenv import load_dotenv
import os

load_dotenv()

cloudinary.config(
    cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
    api_key=os.getenv("CLOUDINARY_API_KEY"),
    api_secret=os.getenv("CLOUDINARY_API_SECRET"),
    secure=True,
)

def upload_file(file_bytes: bytes, filename: str, folder: str = "lms") -> dict:
    # Deteksi apakah PDF
    is_pdf = folder.endswith("pdf") or filename.endswith("pdf")
    
    result = cloudinary.uploader.upload(
        file_bytes,
        folder=folder,
        resource_type="raw" if is_pdf else "image",
        public_id=filename,
        type="upload"
    )
    return {
        "url": result["secure_url"],
        "public_id": result["public_id"]
    }

def upload_video(file_bytes: bytes, filename: str) -> dict:
    result = cloudinary.uploader.upload(
        file_bytes,
        folder="lms/videos",
        resource_type="video",
        public_id=filename,
        access_mode="public",
        type="upload"
    )
    return {"url": result["secure_url"], "public_id": result["public_id"]}

def delete_file(public_id: str, resource_type: str = "image"):
    try:
        # Coba hapus sebagai image dulu (PDF juga masuk sini karena upload auto)
        result = cloudinary.uploader.destroy(public_id, resource_type=resource_type)
        if result.get("result") == "not found":
            # Kalau tidak ketemu, coba resource type lain
            for rt in ["image", "video", "raw"]:
                if rt != resource_type:
                    result = cloudinary.uploader.destroy(public_id, resource_type=rt)
                    if result.get("result") == "ok":
                        break
        return result
    except Exception as e:
        print(f"Cloudinary delete error: {e}")
        return None
