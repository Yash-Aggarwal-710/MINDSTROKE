"""Regenerate the original, hand-authored bot sketches with Pillow."""
from base64 import b64encode
from io import BytesIO
from json import dumps
from pathlib import Path
import random

# Coordinates describe simple pen sketches on a 100 × 100 grid.
# P = pen stroke, E = ellipse, A = arc.
SKETCHES = {
    "Apple": "P 50 29 39 23 24 26 18 39 20 58 30 75 41 81 50 76 60 81 72 73 81 56 83 40 74 27 62 23 50 29; P 50 32 51 19 57 13; E 52 16 70 24",
    "Banana": "P 12 30 21 34 32 50 46 59 61 61 76 52 88 38 93 39 87 58 74 72 59 78 43 75 29 64 18 48 12 30",
    "Pear": "P 52 24 43 22 36 29 33 41 25 56 23 68 31 79 46 84 62 83 75 75 78 65 71 51 65 40 61 28 52 24; P 51 25 52 12 58 8",
    "Mushroom": "A 16 16 84 61 180 360; P 16 39 16 48 28 54 72 54 84 48 84 39; P 41 54 39 79 47 84 60 80 58 54; E 37 30 44 37; E 57 32 64 39",
    "Carrot": "P 29 30 48 24 64 35 59 52 40 82 24 92 25 73 29 30; P 48 24 48 9 63 20 66 9 74 13 64 35; P 30 45 42 50; P 28 61 36 64",
    "Pizza": "P 49 10 13 80 29 87 52 90 75 86 89 79 49 10; P 19 70 40 77 63 77 82 70; E 43 35 53 45; E 30 55 40 65; E 57 57 68 68",
    "Doughnut": "E 13 18 87 82; E 38 40 62 61; P 28 38 34 34; P 64 38 71 41; P 51 66 54 72; P 22 54 27 58",
    "Lollipop": "E 19 11 77 66; P 46 66 45 90 52 90 53 66; A 30 20 65 51 18 320; A 40 27 59 44 110 321",
    "Ice cream cone": "A 16 12 84 69 180 360; P 16 41 20 49 30 53 39 50 50 54 60 50 71 53 80 50 84 41; P 26 52 50 92 74 52; P 40 58 58 76; P 57 57 42 71",
    "Fish": "E 13 28 70 73; P 67 48 88 31 86 67 67 54; E 23 42 30 49; P 39 31 47 18 57 30",
    "Snake": "P 10 74 20 79 33 75 36 64 20 53 22 42 34 38 51 44 61 55 74 52 80 43 75 33 61 26 58 20 67 15 79 18 85 26; P 79 19 81 19; P 85 26 94 26 97 22; P 94 26 97 30",
    "Cat": "P 21 43 19 17 36 28 64 28 81 17 79 44 84 58 75 75 60 81 41 81 25 74 16 59 21 43; E 31 45 38 52; E 62 45 69 52; P 45 58 56 58 51 63 45 58; P 20 61 7 57; P 20 67 6 68; P 79 61 94 57; P 79 67 94 68",
    "Bird": "E 25 32 76 71; E 58 16 82 40; P 82 23 95 28 82 33; P 26 40 9 29 16 53 25 56; A 32 38 62 60 1 180; P 47 71 44 85 36 87; P 59 70 61 84 69 87; P 73 26 75 26",
    "Butterfly": "E 46 31 54 74; P 50 33 41 16; P 50 33 60 16; P 46 52 31 23 17 20 11 32 16 51 36 58 21 58 17 72 27 81 40 75 47 66; P 54 52 69 23 83 20 89 32 84 51 64 58 79 58 83 72 73 81 60 75 53 66",
    "Snail": "E 22 23 70 72; A 29 31 62 62 10 315; A 38 37 59 56 170 340; P 12 74 25 71 69 71 75 47 83 41 91 45 94 61 89 74 76 80 26 80 12 74; P 81 42 79 29; P 90 45 94 31",
    "Car": "P 12 67 12 53 22 49 33 31 64 31 78 48 89 53 89 66 12 67; E 22 60 37 76; E 65 60 80 76; P 36 35 31 47 69 47 61 35 36 35; P 50 35 50 46",
    "Bus": "P 12 67 12 33 18 26 80 26 89 36 89 68 12 67; E 21 62 37 78; E 65 62 81 78; P 20 34 80 34 80 49 20 49 20 34; P 39 34 39 49; P 59 34 59 49",
    "Airplane": "P 12 55 34 53 45 39 42 15 48 11 63 41 83 42 94 49 83 55 65 57 49 81 43 79 47 58 30 60 19 68 14 67 17 58 12 55",
    "Sailboat": "P 13 68 88 68 75 82 28 82 13 68; P 50 62 50 14 22 61 50 62; P 56 28 78 61 56 61 56 28; P 7 90 23 87 37 91 53 88 67 91 85 87 95 89",
    "Pencil": "P 17 78 21 62 70 16 84 31 34 78 17 78; P 21 62 34 78; P 61 25 75 40; P 25 65 67 26; P 19 73 24 77",
    "Candle": "P 35 45 35 82 64 82 64 45 35 45; P 49 45 49 36; P 50 38 40 29 45 20 51 10 56 21 60 31 50 38",
    "Key": "E 12 32 47 66; E 21 41 36 56; P 47 46 89 46 89 55 83 55 83 65 75 65 75 55 68 55 68 62 61 62 61 55 47 55",
    "Umbrella": "A 10 15 90 81 180 360; P 10 48 23 43 35 48 49 42 64 48 77 42 90 48; P 50 44 50 78 54 85 62 85 67 79; P 49 16 49 9",
    "Cup": "P 22 24 78 24 68 78 32 78 22 24; E 22 18 78 31",
    "Mug": "P 18 23 68 23 68 72 61 79 24 79 18 72 18 23; A 60 30 89 64 258 462; A 66 38 80 56 252 469; E 18 17 68 29",
    "Flower": "E 42 31 58 47; E 40 13 59 33; E 55 23 74 40; E 52 41 71 59; E 31 42 48 61; E 24 23 44 41; P 50 49 50 91; P 50 78 37 66 29 66 39 78 50 78",
    "Cactus": "P 42 70 42 53 29 53 24 46 24 31 32 31 32 40 42 40 42 19 48 13 55 13 61 20 61 46 71 46 71 35 79 35 79 53 73 59 61 59 61 70; P 29 70 72 70 65 90 36 90 29 70",
    "Tree": "P 46 66 45 87 57 87 55 66; P 49 13 30 21 30 32 20 34 15 49 22 62 37 68 61 66 79 63 86 50 77 34 69 31 66 21 49 13",
    "Rainbow": "A 11 21 89 98 180 360; A 18 29 82 91 180 360; A 25 37 75 85 180 360; A 32 45 68 80 180 360",
    "Cloud": "P 18 65 12 57 16 47 28 45 32 34 46 29 58 33 65 43 79 43 87 50 88 60 80 67 18 65",
    "Sun": "E 31 31 69 69; P 50 12 50 24; P 75 25 69 31; P 78 50 91 50; P 71 71 79 79; P 50 77 50 90; P 24 78 31 71; P 11 50 24 50; P 23 22 31 30",
    "Moon": "P 61 15 45 16 29 24 20 38 19 54 26 71 40 82 57 84 72 77 82 64 67 68 56 64 47 54 43 42 46 30 61 15",
    "House": "P 22 44 22 85 78 85 78 44; P 13 48 50 15 88 48 13 48; P 45 85 45 62 59 62 59 85; P 29 55 39 55 39 67 29 67 29 55",
    "Tent": "P 13 81 51 17 88 81 13 81; P 32 81 51 49 68 81; P 51 17 51 11; P 49 17 58 11",
    "Basketball": "E 14 14 86 86; P 50 14 50 86; P 14 50 86 50; A 22 11 71 89 270 450; A 29 11 78 89 90 270",
    "Football": "E 14 14 86 86; P 50 36 64 46 58 63 42 63 36 46 50 36; P 50 36 49 15; P 64 46 83 37; P 58 63 69 79; P 42 63 29 79; P 36 46 18 37",
    "Circle": "E 20 20 80 80",
    "Square": "P 22 22 78 22 78 78 22 78 22 22",
    "Triangle": "P 50 16 86 79 14 79 50 16",
    "Diamond": "P 50 11 81 50 50 89 19 50 50 11",
    "Smiley face": "E 14 14 86 86; E 32 35 40 45; E 61 35 69 45; A 30 43 70 73 5 175",
    "Eye": "P 12 51 28 37 46 31 65 35 85 50 68 63 47 69 28 63 12 51; E 37 35 63 65; E 46 45 54 55",
    "Envelope": "P 14 27 86 27 86 76 14 76 14 27; P 14 27 50 55 86 27; P 14 76 40 51; P 86 76 61 52",
    "Star": "P 50 12 59 36 86 38 65 54 72 81 50 66 28 81 35 54 14 38 41 36 50 12",
}

PALETTE = [(29, 41, 62), (43, 70, 112), (164, 64, 46), (42, 91, 75)]

# Fill colors leave the sketch outlines clearly legible. Keys select the
# numbered strokes in each drawing. White preserves holes and highlights.
RED = "#ffdee4"
ORANGE = "#ffe3de"
YELLOW = "#fff0de"
GREEN = "#e0f8de"
BLUE = "#deeeff"
PURPLE = "#efdeff"
BROWN = "#f4e5de"
WHITE = "#ffffff"
FILL_REGIONS = {
    "Apple": {0: RED, 2: GREEN},
    "Banana": {0: YELLOW},
    "Pear": {0: GREEN},
    "Mushroom": {0: RED, 1: RED, 2: BROWN, 3: WHITE, 4: WHITE},
    "Carrot": {0: ORANGE, 1: GREEN},
    "Pizza": {0: YELLOW, 2: RED, 3: RED, 4: RED},
    "Doughnut": {0: RED, 1: WHITE},
    "Lollipop": {0: PURPLE, 1: BROWN},
    "Ice cream cone": {0: RED, 1: RED, 2: BROWN},
    "Fish": {0: BLUE, 1: ORANGE, 2: WHITE, 3: ORANGE},
    "Cat": {0: ORANGE, 1: GREEN, 2: GREEN, 3: RED},
    "Bird": {0: BLUE, 1: BLUE, 2: YELLOW, 3: PURPLE},
    "Butterfly": {0: BROWN, 3: PURPLE, 4: PURPLE},
    "Snail": {0: ORANGE, 3: GREEN},
    "Car": {0: RED, 1: BLUE, 2: BLUE, 3: WHITE},
    "Bus": {0: YELLOW, 1: BLUE, 2: BLUE, 3: WHITE},
    "Airplane": {0: BLUE},
    "Sailboat": {0: BROWN, 1: ORANGE, 2: YELLOW},
    "Pencil": {0: YELLOW},
    "Candle": {0: PURPLE, 2: YELLOW},
    "Key": {0: YELLOW, 1: WHITE, 2: YELLOW},
    "Umbrella": {0: BLUE},
    "Cup": {0: PURPLE, 1: WHITE},
    "Mug": {0: GREEN, 3: WHITE},
    "Flower": {1: RED, 2: RED, 3: RED, 4: RED, 5: RED, 0: YELLOW, 7: GREEN},
    "Cactus": {0: GREEN, 1: ORANGE},
    "Tree": {0: BROWN, 1: GREEN},
    "Cloud": {0: BLUE},
    "Sun": {0: YELLOW},
    "Moon": {0: YELLOW},
    "House": {0: BROWN, 1: RED, 2: ORANGE, 3: BLUE},
    "Tent": {0: GREEN, 1: YELLOW},
    "Basketball": {0: ORANGE},
    "Football": {0: BLUE, 1: GREEN},
    "Circle": {0: RED},
    "Square": {0: BLUE},
    "Triangle": {0: GREEN},
    "Diamond": {0: PURPLE},
    "Smiley face": {0: YELLOW},
    "Eye": {0: BLUE, 1: GREEN, 2: BROWN},
    "Envelope": {0: YELLOW},
    "Star": {0: YELLOW},
}
STROKE_COLORS = {
    "Snake": {0: "#218449"},
    "Rainbow": {0: "#c74756", 1: "#ba7519", 2: "#238363", 3: "#4453aa"},
}

def image(word, commands, variant):
    from PIL import Image, ImageDraw

    rng = random.Random(variant)
    width, height = 192, 134
    canvas = Image.new("RGB", (width, height), "white")
    pen = ImageDraw.Draw(canvas)
    scale_x, scale_y = rng.uniform(.83, 1.23), rng.uniform(.82, 1.22)
    stroke = rng.choice([2, 3, 5, 6])
    color = PALETTE[variant % len(PALETTE)]

    def point(x, y):
        return (
            round((x - 50) * scale_x + width / 2 + rng.uniform(-2.3, 2.3)),
            round((y - 50) * scale_y + height / 2 + rng.uniform(-2.3, 2.3)),
        )

    shapes = []
    for command in commands.split(";"):
        kind, *tokens = command.split()
        values = list(map(float, tokens))
        if kind == "P":
            shapes.append((kind, [point(x, y) for x, y in zip(values[::2], values[1::2])], []))
        else:
            box = (*point(*values[:2]), *point(*values[2:4]))
            shapes.append((kind, box, values[4:6]))

    for index, hue in FILL_REGIONS.get(word, {}).items():
        kind, coords, angles = shapes[index]
        if kind == "P":
            pen.polygon(coords, fill=hue)
        elif kind == "E":
            pen.ellipse(coords, fill=hue)
        else:
            pen.pieslice(coords, *angles, fill=hue)

    for index, (kind, coords, angles) in enumerate(shapes):
        ink = STROKE_COLORS.get(word, {}).get(index, color)
        if kind == "P":
            pen.line(coords, fill=ink, width=stroke, joint="curve")
        elif kind == "E":
            pen.ellipse(coords, outline=ink, width=stroke)
        else:
            pen.arc(coords, *angles, fill=ink, width=stroke)
    if variant % 2:
        canvas = canvas.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    canvas = canvas.rotate(rng.uniform(-15, 15), resample=Image.Resampling.BICUBIC, fillcolor="white")
    buffer = BytesIO()
    canvas.save(buffer, format="JPEG", quality=53, optimize=True)
    return b64encode(buffer.getvalue()).decode("ascii")

if __name__ == "__main__":
    sketches = {word: [image(word, commands, i) for i in range(8)] for word, commands in SKETCHES.items()}
    Path(__file__).with_name("sketches.json").write_text(dumps(sketches, indent=2) + "\n")
