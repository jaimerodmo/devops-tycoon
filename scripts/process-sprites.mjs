import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const RAW_DIR = path.resolve(process.argv[2] ?? '/tmp/nb-raw');
const OUT_DIR = path.resolve(process.argv[3] ?? path.join(process.cwd(), 'public/assets/sprites'));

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
from PIL import Image

raw_dir, out_dir, manifest_json = sys.argv[1], sys.argv[2], sys.argv[3]
manifest = json.loads(manifest_json)
os.makedirs(out_dir, exist_ok=True)

def is_magenta_border(r, g, b):
    return r > 125 and b > 125 and (((r + b) * 0.5) - g) > 40

def is_magenta_pocket(r, g, b):
    return r > 165 and b > 165 and g < 115 and (((r + b) * 0.5) - g) > 70

def is_magenta_strict(r, g, b):
    return r > 160 and b > 160 and g < 120 and (((r + b) * 0.5) - g) > 65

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

    # 4. Tight alpha crop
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

    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    rpx = resized.load()
    for y in range(nh):
        for x in range(nw):
            r, g, b, a = rpx[x, y]
            if a < 140:
                rpx[x, y] = (0, 0, 0, 0)
            else:
                # Post-resize despill so zero pink fringes survive
                if r > g and b > g and (((r + b) * 0.5) - g) > 22:
                    nr = min(r, g + 8)
                    nb = min(b, g + 8)
                    rpx[x, y] = (nr, g, nb, 255)
                else:
                    rpx[x, y] = (r, g, b, 255)

    # 5. Place bottom-centered on exact logical canvas
    canvas = Image.new('RGBA', (spec['canvasW'], spec['canvasH']), (0, 0, 0, 0))
    px_x = (spec['canvasW'] - nw) // 2
    px_y = max(0, spec['canvasH'] - spec['bottomPad'] - nh)
    canvas.paste(resized, (px_x, px_y), resized)

    # 6. Verify 0 magenta pixels remain
    final_px = canvas.load()
    magenta_left = 0
    for y in range(spec['canvasH']):
        for x in range(spec['canvasW']):
            r, g, b, a = final_px[x, y]
            if a > 0 and is_magenta_strict(r, g, b):
                magenta_left += 1

    canvas.save(out_path, format='PNG', optimize=True)
    size_kb = os.path.getsize(out_path) / 1024.0
    final_bbox = canvas.getbbox()
    bbox_h = (final_bbox[3] - final_bbox[1]) if final_bbox else 0
    bbox_w = (final_bbox[2] - final_bbox[0]) if final_bbox else 0
    return {
        'out': spec['out'],
        'canvas': f"{spec['canvasW']}x{spec['canvasH']}",
        'bboxW': bbox_w,
        'bboxH': bbox_h,
        'kb': round(size_kb, 2),
        'magenta': magenta_left,
        'role': spec['role'],
    }

results = [process_image(spec) for spec in manifest]
print(f"{'FILE':<24} {'CANVAS':<10} {'BBOX':<10} {'KB':<7} {'MAGENTA'}")
print('-' * 62)
rack_h = None
char_h = None
total_kb = 0.0
for r in results:
    print(f"{r['out']:<24} {r['canvas']:<10} {r['bboxW']}x{r['bboxH']:<6} {r['kb']:<7} {r['magenta']}")
    total_kb += r['kb']
    if r['role'] == 'rack':
        rack_h = r['bboxH']
    elif r['role'] == 'char' and char_h is None:
        char_h = r['bboxH']
    if r['magenta'] > 0:
        raise RuntimeError(f"Magenta halo detected in {r['out']}: {r['magenta']} px")

print('-' * 62)
print(f"Total weight: {total_kb:.2f} KB ({len(results)} PNG sprites)")
if rack_h and char_h:
    ratio = rack_h / char_h
    print(f"Scale ratio Rack/DevOps: {rack_h}/{char_h} = {ratio:.3f}x (target 1.35x-1.50x)")
    if not (1.35 <= ratio <= 1.50):
        raise RuntimeError(f"Rack/DevOps ratio {ratio:.3f}x outside [1.35x, 1.50x]!")
`;

fs.mkdirSync(OUT_DIR, { recursive: true });
execFileSync('python3', ['-c', PYTHON_SCRIPT, RAW_DIR, OUT_DIR, JSON.stringify(MANIFEST)], {
  stdio: 'inherit',
});
