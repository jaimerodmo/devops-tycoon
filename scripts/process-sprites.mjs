import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SHARPEN_EXISTING = process.argv.includes('--sharpen-existing');
const POSITIONAL_ARGS = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const RAW_DIR = path.resolve(POSITIONAL_ARGS[0] ?? '/tmp/nb-raw');
const OUT_DIR = path.resolve(
  POSITIONAL_ARGS[1] ?? path.join(process.cwd(), 'public/assets/sprites'),
);

const MANIFEST = [
  {
    src: 'rack_10u.jpg',
    out: 'rack_10u.png',
    canvasW: 58,
    canvasH: 72,
    maxW: 54,
    maxH: 66,
    bottomPad: 2,
    flipX: false,
    role: 'rack',
  },
  {
    src: 'generator_ups.jpg',
    out: 'generator_ups.png',
    canvasW: 80,
    canvasH: 58,
    maxW: 76,
    maxH: 54,
    bottomPad: 2,
    flipX: false,
    role: 'prop',
  },
  {
    src: 'ac_crac.jpg',
    out: 'ac_crac.png',
    canvasW: 56,
    canvasH: 62,
    maxW: 52,
    maxH: 54,
    bottomPad: 2,
    flipX: false,
    role: 'prop',
  },
  {
    src: 'tower_server.jpg',
    out: 'tower_server.png',
    canvasW: 44,
    canvasH: 52,
    maxW: 40,
    maxH: 44,
    bottomPad: 2,
    flipX: false,
    role: 'prop',
  },
  {
    src: 'firewall_edge.jpg',
    out: 'firewall_edge.png',
    canvasW: 48,
    canvasH: 58,
    maxW: 44,
    maxH: 52,
    bottomPad: 2,
    flipX: true,
    role: 'prop',
  },
  {
    src: 'devops_front.jpg',
    out: 'devops_front.png',
    canvasW: 38,
    canvasH: 50,
    maxW: 34,
    maxH: 46,
    bottomPad: 2,
    flipX: false,
    role: 'char',
  },
  {
    src: 'devops_front.jpg',
    out: 'devops_front_sw.png',
    canvasW: 38,
    canvasH: 50,
    maxW: 34,
    maxH: 46,
    bottomPad: 2,
    flipX: true,
    role: 'char',
  },
  {
    src: 'devops_back.jpg',
    out: 'devops_back.png',
    canvasW: 38,
    canvasH: 50,
    maxW: 34,
    maxH: 46,
    bottomPad: 2,
    flipX: false,
    role: 'char',
  },
  {
    src: 'devops_back.jpg',
    out: 'devops_back_nw.png',
    canvasW: 38,
    canvasH: 50,
    maxW: 34,
    maxH: 46,
    bottomPad: 2,
    flipX: true,
    role: 'char',
  },
  {
    src: 'devops_laptop.jpg',
    out: 'devops_laptop.png',
    canvasW: 38,
    canvasH: 50,
    maxW: 34,
    maxH: 46,
    bottomPad: 2,
    flipX: false,
    role: 'char',
  },
  {
    src: 'devops_laptop.jpg',
    out: 'devops_laptop_ne.png',
    canvasW: 38,
    canvasH: 50,
    maxW: 34,
    maxH: 46,
    bottomPad: 2,
    flipX: true,
    role: 'char',
  },
  {
    src: 'office_desk.jpg',
    out: 'office_desk.png',
    canvasW: 68,
    canvasH: 64,
    maxW: 64,
    maxH: 54,
    bottomPad: 2,
    flipX: false,
    role: 'prop',
  },
  {
    src: 'office_whiteboard.jpg',
    out: 'office_whiteboard.png',
    canvasW: 56,
    canvasH: 44,
    maxW: 52,
    maxH: 38,
    bottomPad: 3,
    flipX: false,
    role: 'prop',
  },
];

const PYTHON_SCRIPT = `
import json, os, sys
from collections import deque
from PIL import Image, ImageEnhance, ImageFilter

raw_dir, out_dir, manifest_json, sharpen_existing_flag = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] == '1'
manifest = json.loads(manifest_json)
os.makedirs(out_dir, exist_ok=True)

OUTLINE_RGBA = (0x18, 0x22, 0x2D, 255)
MAX_PALETTE_COLORS = 24

def is_magenta_border(r, g, b):
    return r > 125 and b > 125 and (((r + b) * 0.5) - g) > 40

def is_magenta_pocket(r, g, b):
    return r > 165 and b > 165 and g < 115 and (((r + b) * 0.5) - g) > 70

def is_magenta_strict(r, g, b):
    return r > 160 and b > 160 and g < 120 and (((r + b) * 0.5) - g) > 65

def sharpen_quantize_outline(img):
    w, h = img.size
    rgba = img.convert('RGBA')
    px = rgba.load()

    # 1. Strict binary alpha mask (alpha < 128 -> 0, >= 128 -> 255)
    mask = [[False] * w for _ in range(h)]
    rgb_img = Image.new('RGB', (w, h), (0x18, 0x22, 0x2D))
    rgb_px = rgb_img.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a >= 128:
                mask[y][x] = True
                # Despill fringe if needed
                if r > g and b > g and (((r + b) * 0.5) - g) > 22:
                    r = min(r, g + 8)
                    b = min(b, g + 8)
                rgb_px[x, y] = (r, g, b)

    # 2. Gentle crispness & contrast boost strictly on RGB before palette quantization
    rgb_img = rgb_img.filter(ImageFilter.UnsharpMask(radius=1, percent=135, threshold=2))
    rgb_img = ImageEnhance.Contrast(rgb_img).enhance(1.12)

    # 3. Quantize strictly opaque pixels to a coherent adaptive palette (<= MAX_PALETTE_COLORS, zero dither)
    opaque_coords = [(x, y) for y in range(h) for x in range(w) if mask[y][x]]
    if opaque_coords:
        sample = Image.new('RGB', (len(opaque_coords), 1))
        spx = sample.load()
        src_rgb = rgb_img.load()
        for i, (x, y) in enumerate(opaque_coords):
            spx[i, 0] = src_rgb[x, y]
        quant = sample.quantize(
            colors=MAX_PALETTE_COLORS,
            method=Image.Quantize.MEDIANCUT,
            dither=Image.Dither.NONE,
        ).convert('RGB')
        qpx = quant.load()

        out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        opx = out.load()
        for i, (x, y) in enumerate(opaque_coords):
            r, g, b = qpx[i, 0]
            # Never emit pure #000000; shift to canonical studio ink #18222D
            if r < 14 and g < 14 and b < 14:
                opx[x, y] = OUTLINE_RGBA
            else:
                opx[x, y] = (r, g, b, 255)
    else:
        out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        opx = out.load()

    # 4. Crisp 1px outer silhouette outline (#18222D) on 4-connected transparent border pixels
    outline_pts = []
    for y in range(h):
        for x in range(w):
            if opx[x, y][3] == 0:
                if (
                    (x > 0 and opx[x - 1, y][3] == 255)
                    or (x + 1 < w and opx[x + 1, y][3] == 255)
                    or (y > 0 and opx[x, y - 1][3] == 255)
                    or (y + 1 < h and opx[x, y + 1][3] == 255)
                ):
                    outline_pts.append((x, y))
    for x, y in outline_pts:
        opx[x, y] = OUTLINE_RGBA

    return out

def inspect_and_stats(spec, out_path, canvas):
    w, h = canvas.size
    final_px = canvas.load()
    magenta_left = 0
    semi_alpha = 0
    colors = set()
    for y in range(h):
        for x in range(w):
            r, g, b, a = final_px[x, y]
            if 0 < a < 255:
                semi_alpha += 1
            if a > 0:
                colors.add((r, g, b))
                if is_magenta_strict(r, g, b):
                    magenta_left += 1
    canvas.save(out_path, format='PNG', optimize=True)
    size_kb = os.path.getsize(out_path) / 1024.0
    final_bbox = canvas.getbbox()
    bbox_h = (final_bbox[3] - final_bbox[1]) if final_bbox else 0
    bbox_w = (final_bbox[2] - final_bbox[0]) if final_bbox else 0
    return {
        'out': spec['out'],
        'canvas': f"{w}x{h}",
        'bboxW': bbox_w,
        'bboxH': bbox_h,
        'colors': len(colors),
        'semi': semi_alpha,
        'kb': round(size_kb, 2),
        'magenta': magenta_left,
        'role': spec['role'],
    }

def process_existing_png(spec):
    out_path = os.path.join(out_dir, spec['out'])
    if not os.path.exists(out_path):
        raise FileNotFoundError(f"Missing existing sprite: {out_path}")
    img = Image.open(out_path).convert('RGBA')
    canvas = sharpen_quantize_outline(img)
    return inspect_and_stats(spec, out_path, canvas)

def process_image(spec):
    src_path = os.path.join(raw_dir, spec['src'])
    out_path = os.path.join(out_dir, spec['out'])
    if not os.path.exists(src_path):
        raise FileNotFoundError(f"Missing raw image: {src_path}")

    img = Image.open(src_path).convert('RGBA')
    w, h = img.size
    px = img.load()

    # 1. Flood-fill from all 4 borders to remove pure/JPEG-compressed #FF00FF chroma key
    visited = [[False] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(h):
        q.append((0, y))
        q.append((w - 1, y))

    while q:
        x, y = q.popleft()
        if x < 0 or y < 0 or x >= w or y >= h or visited[y][x]:
            continue
        visited[y][x] = True
        r, g, b, a = px[x, y]
        if a == 0 or is_magenta_border(r, g, b):
            px[x, y] = (0, 0, 0, 0)
            q.append((x + 1, y))
            q.append((x - 1, y))
            q.append((x, y + 1))
            q.append((x, y - 1))

    # 2. Remove enclosed interior magenta pockets (e.g. between legs/desk frame)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and is_magenta_pocket(r, g, b):
                px[x, y] = (0, 0, 0, 0)

    # 3. Pre-resize border despill (2px radius from transparent pixels)
    def has_transparent_neighbor(x, y, radius):
        for dy in range(-radius, radius + 1):
            ny = y + dy
            if ny < 0 or ny >= h:
                return True
            for dx in range(-radius, radius + 1):
                nx = x + dx
                if nx < 0 or nx >= w:
                    return True
                if px[nx, ny][3] == 0:
                    return True
        return False

    to_despill = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and r > g and b > g and (((r + b) * 0.5) - g) > 18:
                if has_transparent_neighbor(x, y, 2):
                    to_despill.append((x, y))
    for x, y in to_despill:
        r, g, b, a = px[x, y]
        if ((r + b) * 0.5 - g) > 55 and g < 130:
            px[x, y] = (0, 0, 0, 0)
        else:
            nr = min(r, g + 10)
            nb = min(b, g + 10)
            px[x, y] = (nr, g, nb, a)

    # 4. Tight alpha crop + NEAREST resize (zero Lanczos blur)
    bbox = img.getbbox()
    if not bbox:
        raise ValueError(f"Empty image after chroma removal: {spec['src']}")
    cropped = img.crop(bbox)
    if spec.get('flipX'):
        cropped = cropped.transpose(Image.Transpose.FLIP_LEFT_RIGHT)

    cw, ch = cropped.size
    scale = min(spec['maxW'] / cw, spec['maxH'] / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))

    resized = cropped.resize((nw, nh), Image.Resampling.NEAREST)

    # 5. Place bottom-centered on exact logical canvas (leaves 1px+ margin for outline)
    canvas = Image.new('RGBA', (spec['canvasW'], spec['canvasH']), (0, 0, 0, 0))
    px_x = (spec['canvasW'] - nw) // 2
    px_y = max(0, spec['canvasH'] - spec['bottomPad'] - nh)
    canvas.paste(resized, (px_x, px_y), resized)

    # 6. Binary alpha + contrast/unsharp + palette quantization + 1px #18222D outline
    canvas = sharpen_quantize_outline(canvas)
    return inspect_and_stats(spec, out_path, canvas)

results = [
    process_existing_png(spec) if sharpen_existing_flag else process_image(spec)
    for spec in manifest
]
print(f"{'FILE':<24} {'CANVAS':<9} {'BBOX':<8} {'COL':<4} {'SEMI':<5} {'KB':<6} {'MAG'}")
print('-' * 72)
total_kb = 0.0
for r in results:
    print(f"{r['out']:<24} {r['canvas']:<9} {r['bboxW']}x{r['bboxH']:<5} {r['colors']:<4} {r['semi']:<5} {r['kb']:<6} {r['magenta']}")
    total_kb += r['kb']
    if r['magenta'] > 0:
        raise RuntimeError(f"Magenta halo detected in {r['out']}: {r['magenta']} px")
    if r['semi'] > 0:
        raise RuntimeError(f"Semi-transparent pixels detected in {r['out']}: {r['semi']} px")

print('-' * 72)
print(f"Total weight: {total_kb:.2f} KB ({len(results)} PNG sprites, max colors <= {MAX_PALETTE_COLORS + 1})")
`;

fs.mkdirSync(OUT_DIR, { recursive: true });
execFileSync(
  'python3',
  ['-c', PYTHON_SCRIPT, RAW_DIR, OUT_DIR, JSON.stringify(MANIFEST), SHARPEN_EXISTING ? '1' : '0'],
  { stdio: 'inherit' },
);
