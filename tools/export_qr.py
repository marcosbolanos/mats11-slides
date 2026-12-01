"""The QR code of the last slide: the LinkedIn profile, with a small "in" mark in the middle (the code has high error correction, so the
mark does not stop it from being read).

    uv run --with qrcode --with pillow python local/mats11-slides/tools/export_qr.py
Writes public/contact/linkedin_qr.png."""
import pathlib

import qrcode
from PIL import Image, ImageDraw, ImageFont

URL = "https://www.linkedin.com/in/marcos-bolanos"
MARK = "#2b2b29"  # the mark is black (the ink of the slides), as the code
OUT = pathlib.Path(__file__).resolve().parents[1] / "public" / "contact" / "linkedin_qr.png"

code = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_H, box_size=20, border=2)
code.add_data(URL)
code.make(fit=True)
image = code.make_image(fill_color="#2b2b29", back_color="white").convert("RGB")
size = image.size[0]
mark = int(size * 0.22)
x0 = y0 = (size - mark) // 2
draw = ImageDraw.Draw(image)
draw.rounded_rectangle([x0 - 12, y0 - 12, x0 + mark + 12, y0 + mark + 12], radius=28, fill="white")  # a white margin around the mark
draw.rounded_rectangle([x0, y0, x0 + mark, y0 + mark], radius=int(mark * 0.18), fill=MARK)
font = None
for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"):
    if pathlib.Path(path).exists():
        font = ImageFont.truetype(path, int(mark * 0.62))
        break
font = font or ImageFont.load_default()
draw.text((x0 + mark * 0.53, y0 + mark * 0.55), "in", fill="white", font=font, anchor="mm")
OUT.parent.mkdir(parents=True, exist_ok=True)
image.save(OUT)
print("saved", OUT, image.size)
