from pathlib import Path
from PIL import Image

src_path = Path("icon-src.jpg")
out_dir = Path("frontend/public")
out_dir.mkdir(parents=True, exist_ok=True)

img = Image.open(src_path).convert("RGB")
# 确保是正方形居中裁切
side = min(img.size)
left = (img.width - side) // 2
top = (img.height - side) // 2
square = img.crop((left, top, left + side, top + side))

targets = {
    "apple-touch-icon.png": 180,
    "icon-192.png": 192,
    "icon-512.png": 512,
    "icon-512-maskable.png": 512,
}

for filename, size in targets.items():
    resized = square.resize((size, size), Image.Resampling.LANCZOS)
    resized.save(out_dir / filename, format="PNG", optimize=True)