"""Puts pictures side by side with a title each, to compare looks by eye.

Usage: python packages/eval/look-sheet.py <out.png> <columns> <title>=<picture> [...]
"""
import sys

from PIL import Image, ImageDraw, ImageFont

W, H, TITLE = 640, 500, 44


def main():
    out, columns, *cells = sys.argv[1:]
    columns = int(columns)
    font = ImageFont.truetype('meiryo.ttc', 22)
    sheet = Image.new('RGB', (columns * W, -(-len(cells) // columns) * H), (25, 25, 27))
    draw = ImageDraw.Draw(sheet)
    for i, cell in enumerate(cells):
        title, path = cell.split('=', 1)
        picture = Image.open(path).convert('RGB')
        k = min((W - 16) / picture.width, (H - TITLE - 8) / picture.height)
        picture = picture.resize((round(picture.width * k), round(picture.height * k)), Image.LANCZOS)
        x, y = i % columns * W, i // columns * H
        sheet.paste(picture, (x + (W - picture.width) // 2, y + TITLE))
        draw.text((x + 12, y + 8), title, font=font, fill='white')
    sheet.save(out)


if __name__ == '__main__':
    main()
