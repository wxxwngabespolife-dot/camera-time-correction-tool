#!/usr/bin/env python3
"""配布物に埋め込むアイコンを生成する。

単一ファイル配布のため、アイコンも外部ファイルにできない。
PNGをその場で組み立て、data URI として warrant.html に貼り込む。

用途は2つ。
  ・iPhoneの「ホーム画面に追加」で使われる apple-touch-icon
  ・PCブラウザのタブに出る favicon

favicon を持たないと、ブラウザが /favicon.ico を毎回取りに行って404になる。
情報管理担当に「開発者ツールで通信を確認してほしい」と案内する以上、
説明のいらない404を残さない。

外部ライブラリを使わずに書いているのは、捜査情報を扱う成果物の
生成過程に依存を増やさないため。

使い方:
    python3 scripts/make-icon.py          # data URI を標準出力へ
    python3 scripts/make-icon.py --png out.png
"""

import argparse
import base64
import struct
import zlib

SIZE = 180  # apple-touch-icon の推奨サイズ
SS = 4  # 縁を滑らかにするための拡大率（描いてから縮小する）

NAVY = (0x14, 0x20, 0x3A)  # 地。書類の表紙を思わせる濃紺
WHITE = (0xFF, 0xFF, 0xFF)  # 書面
LINE = (0x36, 0x4A, 0x72)  # 書面上の行


def rounded_rect(x0, y0, x1, y1, r):
    """角の丸い矩形の内外判定を返す。"""

    def inside(x, y):
        if x < x0 or x > x1 or y < y0 or y > y1:
            return False
        # 四隅だけ円で判定する。
        for cx, cy in ((x0 + r, y0 + r), (x1 - r, y0 + r), (x0 + r, y1 - r), (x1 - r, y1 - r)):
            if (x < x0 + r or x > x1 - r) and (y < y0 + r or y > y1 - r):
                near_x = x0 + r if x < x0 + r else x1 - r
                near_y = y0 + r if y < y0 + r else y1 - r
                if (near_x, near_y) == (cx, cy):
                    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
        return True

    return inside


def render():
    """SS倍で描いてから平均を取り、SIZE四方のRGBバッファを返す。"""
    big = SIZE * SS
    # 180基準の座標をSS倍して使う。
    s = SS

    # 書面: 中央にやや縦長の白い矩形。
    doc = rounded_rect(42 * s, 30 * s, 138 * s, 150 * s, 9 * s)

    # 行: 3本。最下段だけ短くして「書きかけ」に見せない程度に整える。
    lines = [
        rounded_rect(58 * s, 56 * s, 122 * s, 66 * s, 5 * s),
        rounded_rect(58 * s, 82 * s, 122 * s, 92 * s, 5 * s),
        rounded_rect(58 * s, 108 * s, 100 * s, 118 * s, 5 * s),
    ]

    # 拡大キャンバスの各画素の色を決める。
    row_cache = []
    for y in range(big):
        row = bytearray()
        for x in range(big):
            c = NAVY
            if doc(x, y):
                c = WHITE
                for ln in lines:
                    if ln(x, y):
                        c = LINE
                        break
            row += bytes(c)
        row_cache.append(row)

    # SS×SS の平均を取って縮小する。
    out = bytearray()
    for y in range(SIZE):
        out.append(0)  # PNGのフィルタ種別（なし）
        for x in range(SIZE):
            r = g = b = 0
            for dy in range(SS):
                row = row_cache[y * SS + dy]
                for dx in range(SS):
                    i = (x * SS + dx) * 3
                    r += row[i]
                    g += row[i + 1]
                    b += row[i + 2]
            n = SS * SS
            out += bytes((r // n, g // n, b // n))
    return bytes(out)


def chunk(kind: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + kind
        + data
        + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    )


def png(raw: bytes) -> bytes:
    ihdr = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 2, 0, 0, 0)  # 8bit RGB
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--png", help="PNGとして保存する先")
    args = ap.parse_args()

    data = png(render())
    if args.png:
        with open(args.png, "wb") as f:
            f.write(data)
    b64 = base64.b64encode(data).decode()
    print(f"data:image/png;base64,{b64}")


if __name__ == "__main__":
    main()
