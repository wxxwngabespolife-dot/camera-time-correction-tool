#!/usr/bin/env python3
"""配布物に埋め込む／同梱するアイコンを生成する。

用途は3つ。
  ・単一ファイル配布（file://）で使う data URI 版の apple-touch-icon 兼 favicon
  ・iPhoneの「ホーム画面に追加」で使われる apple-touch-icon（180px）
  ・アプリとして配信するときのマニフェスト用アイコン（192px・512px）

favicon を持たないと、ブラウザが /favicon.ico を毎回取りに行って404になる。
情報管理担当に「開発者ツールで通信を確認してほしい」と案内する以上、
説明のいらない404を残さない。

図柄は地いっぱいの濃紺に、中央へ白い書面を置く。
角丸や余白を自前で作らないのは、iOSもAndroidも表示側で角を丸めるため。
こちらで丸めると二重に欠ける。書面は中央53%の範囲に収めてあり、
マスク可能アイコン（安全領域＝中央80%）としてもそのまま使える。

外部ライブラリを使わずに書いているのは、捜査情報を扱う成果物の
生成過程に依存を増やさないため。

使い方:
    python3 scripts/make-icon.py                    # 180pxの data URI を標準出力へ
    python3 scripts/make-icon.py --png out.png      # 180pxのPNGを保存
    python3 scripts/make-icon.py --size 512 --png icon-512.png
"""

import argparse
import base64
import struct
import zlib

BASE = 180  # 図柄の座標系。これを基準に拡大・縮小する。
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


def render(size: int) -> bytes:
    """SS倍で描いてから平均を取り、size四方のRGBバッファを返す。"""
    big = size * SS
    # BASE基準の座標を、要求サイズとSS倍のぶんだけ引き伸ばす。
    s = big / BASE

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
    for y in range(size):
        out.append(0)  # PNGのフィルタ種別（なし）
        for x in range(size):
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


def png(raw: bytes, size: int) -> bytes:
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # 8bit RGB
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--png", help="PNGとして保存する先")
    ap.add_argument("--size", type=int, default=BASE, help="一辺の画素数（既定180）")
    args = ap.parse_args()

    data = png(render(args.size), args.size)
    if args.png:
        with open(args.png, "wb") as f:
            f.write(data)
        return
    b64 = base64.b64encode(data).decode()
    print(f"data:image/png;base64,{b64}")


if __name__ == "__main__":
    main()
