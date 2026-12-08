# -*- coding: utf-8 -*-
"""
tools/make_icons.py — 由 assets/icons/icon-source.jpg 產生 PWA 標準 PNG 圖示
用法： python tools/make_icons.py
（在專案根目錄 silver-city/ 執行；需要 Pillow）

輸出（全部寫入 assets/icons/）：
  icon-192.png           192×192   完整場景（用途 any）
  icon-512.png           512×512   完整場景（用途 any）
  icon-1024.png         1024×1024   完整場景（用途 any）
  icon-maskable-512.png  512×512   主體置於中央安全區（用途 maskable）
  apple-touch-icon.png   180×180   紅磚屋特寫（iOS 主畫面捷徑，小尺寸較清楚）
  favicon-32.png          32×32    紅磚屋特寫（瀏覽器分頁圖示）

★ 設計原則（皆由像素自動推導，不寫死座標）：
  · 「完整場景」＝ 主體（紅磚屋＋樹＋島台）外框留白 10% 的正方形裁切
  · 「紅磚屋特寫」＝ 以屋瓦（紅褐色）外框推導，裁切紅磚屋
  · maskable 版本＝ 整張原圖等比縮放，主體自然落在中央 80% 安全區內
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "icons" / "icon-source.jpg"
OUT = ROOT / "assets" / "icons"

# 完整場景：主體外框留白比例
SCENE_PAD = 1.10
# 紅磚屋特寫：屋瓦外框外擴比例
HOUSE_PAD = 1.32
# 偵測背景（米色）用的門檻：亮度低於此值或飽和度高於此值即視為主體
BG_LUM_MAX = 190
BG_SAT_MIN = 40


def _bbox_of(im, predicate):
    """回傳符合 predicate 的像素外框 (left, top, right, bottom)。"""
    px = im.load()
    w, h = im.size
    left, top, right, bottom = w, h, 0, 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if predicate(px[x, y]):
                if x < left:
                    left = x
                if x > right:
                    right = x
                if y < top:
                    top = y
                if y > bottom:
                    bottom = y
    if right <= left or bottom <= top:
        return None
    return (left, top, right, bottom)


def scene_box(im):
    """完整場景：非米色背景的像素即為主體。"""
    def is_subject(p):
        r, g, b = p
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        sat = max(r, g, b) - min(r, g, b)
        return lum < BG_LUM_MAX or sat > BG_SAT_MIN

    return _bbox_of(im, is_subject)


def house_box(im):
    """紅磚屋：屋瓦（紅褐色）外框。"""
    def is_roof(p):
        r, g, b = p
        return r > 150 and 55 < g < 130 and b < 95 and (r - g) > 70

    box = _bbox_of(im, is_roof)
    if not box:
        return scene_box(im)
    left, top, right, bottom = box
    # 屋瓦只佔屋頂，往下延伸牆身
    w = right - left
    bottom = bottom + w * 0.28
    return (left, top, right, bottom)


def square_crop(im, box, pad):
    """以 box 中心、寬高 max * pad 的正方形裁切。"""
    left, top, right, bottom = box
    cx = (left + right) / 2
    cy = (top + bottom) / 2
    side = max(right - left, bottom - top) * pad
    half = side / 2
    x0 = max(0, int(cx - half))
    y0 = max(0, int(cy - half))
    x1 = min(im.size[0], int(cx + half))
    y1 = min(im.size[1], int(cy + half))
    w = x1 - x0
    h = y1 - y0
    if w > h:
        x1 = x0 + h
    else:
        y1 = y0 + w
    return im.crop((x0, y0, x1, y1)).convert("RGB")


def save(img, name, size):
    """輸出 PNG：先縮放，再量化成 256 色（體積約降 80%，視覺無損）。"""
    out = img.resize((size, size), Image.LANCZOS)
    out = out.quantize(colors=256, method=Image.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    out.save(OUT / name, "PNG", optimize=True)
    print(f"  [OK] {name}  ({size}x{size}, {(OUT / name).stat().st_size // 1024} KB)")


def main():
    if not SRC.exists():
        raise SystemExit(f"找不到來源圖：{SRC}")
    OUT.mkdir(parents=True, exist_ok=True)

    im = Image.open(SRC).convert("RGB")
    sbox = scene_box(im)
    hbox = house_box(im)
    print(f"來源：{SRC.name} {im.size}；場景外框 {sbox}；紅磚屋外框 {hbox}")

    scene = square_crop(im, sbox, SCENE_PAD)
    house = square_crop(im, hbox, HOUSE_PAD)

    # any 用途：完整場景
    for name, size in (
        ("icon-192.png", 192),
        ("icon-512.png", 512),
        ("icon-1024.png", 1024),
    ):
        save(scene, name, size)

    # maskable 用途：整張原圖等比縮放，主體落在中央安全區
    save(im, "icon-maskable-512.png", 512)

    # 小尺寸用途：紅磚屋特寫
    save(house, "apple-touch-icon.png", 180)
    save(house, "favicon-32.png", 32)

    print(f"\nIcons written to: {OUT}")


if __name__ == "__main__":
    main()
