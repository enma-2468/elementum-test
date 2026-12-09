"""Builds elementum.glb, the 3D model the site loads.

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P tools/build_model.py

An illustrative model (not to scale) with the shape read off the film: a rounded bull-nose to the north and
two wings opening south around a notch. The west wing steps down in planted terraces beside the MRT
viaduct, the east wing is a full-height tower, and both stand on a three-storey podium with a sky garden.
12 storeys (the film's caption), each one fitted out behind its glass so the building reads at dusk.

What the site relies on (model.js): empties L01..L12, ROOF and SITE; material names (Glass, Slab, Leaf,
Ceiling...); and the forest prototypes PROTO_CROWN_A/B and PROTO_TRUNK_A/B, which it scatters round the site.
Plan maths matches the earlier procedural model: x east, s south, metres. Blender gets (x, -s, up).
"""
import bpy, math, os, random
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'public', 'elementum.glb')
rng = random.Random(7)
rnd = rng.random
V = lambda x, y: Vector((x, y))
bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------------------------------------------------------------- plan
R, DA = 22.0, 19.0                                   # bull-nose radius, west wing depth
aA, aB = math.radians(4), math.radians(18)           # how far each wing splays from due south
dA, nA = V(-math.sin(aA), math.cos(aA)), V(-math.cos(aA), -math.sin(aA))
dB, nB = V(math.sin(aB), math.cos(aB)), V(math.cos(aB), -math.sin(aB))
TA, TB = nA * R, nB * R
onA = lambda t: nA * (R - DA) + dA * t               # the west wing's inner face
F = onA(10)                                          # the fold at the back of the notch
PB = TB + dB * 40
QB = PB - nB * 19
NOSE = [V(math.cos(t) * R, math.sin(t) * R) for t in (-aB - i / 24 * (math.pi - aA - aB) for i in range(24))]
CORE = [V(-10, -11), V(7, -11), V(7, -1), V(-10, -1)]   # lifts and stairs, in the nose

LEVELS, z = [], 0.0
for n in range(1, 13):
    LA = 60 - max(0, n - 2) * 4.2                    # the west wing steps back 4.2 m a floor from level 3
    LEVELS.append(dict(n=n, z=z, h=7.5 if n == 1 else 4.8, pod=n <= 3, LA=LA, PA=TA + dA * LA, QA=onA(LA)))
    z += LEVELS[-1]['h']
TOP = z

bl = lambda p: Vector((p.x, -p.y))                   # plan (x, s) -> Blender (x, y)
def outline(L):
    return ccw([bl(p) for p in [TA, L['PA'], L['QA'], *([] if L['pod'] else [F]), QB, PB, *NOSE]])

# ---------------------------------------------------------------- polygon helpers (Blender xy)
def area(p): return sum(a.x * b.y - b.x * a.y for a, b in zip(p, p[1:] + p[:1])) / 2
def ccw(p): return p if area(p) > 0 else p[::-1]
def normals(p): return [V(b.y - a.y, a.x - b.x).normalized() for a, b in zip(p, p[1:] + p[:1])]   # outward
def offset(p, d):
    p = ccw(p); n = normals(p)
    return [a + (n[i - 1] + n[i]) * (d / (1 + n[i - 1].dot(n[i]))) for i, a in enumerate(p)]
def inside(p, x, y):
    c = False
    for a, b in zip(p, p[-1:] + p[:-1]):
        if (a.y > y) != (b.y > y) and x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x: c = not c
    return c
def scatter(p, n):
    xs, ys, out = [q.x for q in p], [q.y for q in p], []
    for _ in range(int(n) * 40):
        if len(out) >= n: break
        x, y = min(xs) + rnd() * (max(xs) - min(xs)), min(ys) + rnd() * (max(ys) - min(ys))
        if inside(p, x, y): out.append(V(x, y))
    return out
def walk(p, step, start=0.0):   # points every `step` metres round a closed polygon, with the wall's outward normal
    out, at, n = [], start, normals(p)
    for i, a in enumerate(p):
        b = p[(i + 1) % len(p)]; L = (b - a).length
        while at < L: out.append((a.lerp(b, at / L), n[i])); at += step
        at -= L
    return out

# ---------------------------------------------------------------- mesh building
class Part:
    """Geometry for one mesh object: vertices, faces, and per-corner uv / colour / normal."""
    def __init__(s): s.v, s.f, s.uv, s.col, s.nrm = [], [], [], [], []
    def vert(s, p): s.v.append(tuple(p)); return len(s.v) - 1
    def face(s, idx, uv=None, col=None, nrm=None):
        s.f.append(tuple(idx))
        s.uv += uv or [(s.v[i][0] / 4, s.v[i][1] / 4) for i in idx]       # default: planar, 4 m to a texture tile
        s.col += [col or (1, 1, 1, 1)] * len(idx)
        s.nrm += nrm or [None] * len(idx)
    def quad(s, pts, uv=None, col=None, nrm=None): s.face([s.vert(p) for p in pts], uv, col, nrm)

def sweep(part, poly, prof, top=True, bottom=True, closed=False):
    """Skin rings of the polygon grown by d at height z, for (d, z) in prof (running top, outward, down)."""
    rings = [[part.vert((p.x, p.y, zz)) for p in offset(poly, d)] for d, zz in prof]
    n = len(rings[0])
    for up, lo in list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else []):
        for i in range(n): part.face([lo[i], lo[(i + 1) % n], up[(i + 1) % n], up[i]])
    if top: part.face(rings[0])
    if bottom: part.face(rings[-1][::-1])

def flat(part, poly, zz, up=True, uvscale=4.0):
    poly = ccw(poly) if up else ccw(poly)[::-1]
    part.face([part.vert((p.x, p.y, zz)) for p in poly], [(p.x / uvscale, p.y / uvscale) for p in poly])

def walls(part, poly, z0, z1):
    u = 0.0
    for a, b in zip(poly, poly[1:] + poly[:1]):
        L = (b - a).length
        part.quad([(a.x, a.y, z0), (b.x, b.y, z0), (b.x, b.y, z1), (a.x, a.y, z1)], [(u / 3, 0), ((u + L) / 3, 0), ((u + L) / 3, 1), (u / 3, 1)])
        u += L

def box(part, c, size, rot=0.0):
    (cx, cy, z0), (lx, ly, lz), cs, sn = c, size, math.cos(rot), math.sin(rot)
    P = lambda x, y, zz: (cx + x * cs - y * sn, cy + x * sn + y * cs, z0 + zz)
    x, y = lx / 2, ly / 2
    v = [P(-x, -y, 0), P(x, -y, 0), P(x, y, 0), P(-x, y, 0), P(-x, -y, lz), P(x, -y, lz), P(x, y, lz), P(-x, y, lz)]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): part.quad([v[i] for i in f])

def limb(part, p0, p1, r0, r1, sides=8, cap=True):
    p0, p1 = Vector(p0), Vector(p1); ax = (p1 - p0).normalized()
    u = ax.cross(Vector((0, 0, 1)) if abs(ax.z) < .9 else Vector((1, 0, 0))).normalized(); w = ax.cross(u)
    ring = lambda c, r: [part.vert(c + (u * math.cos(a) + w * math.sin(a)) * r) for a in (i / sides * 2 * math.pi for i in range(sides))]
    lo, hi = ring(p0, r0), ring(p1, r1)
    for i in range(sides): j = (i + 1) % sides; part.face([lo[i], lo[j], hi[j], hi[i]], [(i / sides, 0), ((i + 1) / sides, 0), ((i + 1) / sides, 1), (i / sides, 1)])
    if cap: part.face(hi)

def make(name, part, mat, parent, colors=False):
    if not part.f: return None
    me = bpy.data.meshes.new(name); me.from_pydata(part.v, [], part.f)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', [c for uv in part.uv for c in uv])
    if colors: me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', [c for col in part.col for c in col])
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(35))
    if any(part.nrm): me.normals_split_custom_set([n or (0, 0, 1) for n in part.nrm])
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); ob.parent = parent; bpy.context.scene.collection.objects.link(ob)
    return ob

def empty(name, zz=0.0):
    ob = bpy.data.objects.new(name, None); ob.location = (0, 0, zz); bpy.context.scene.collection.objects.link(ob)
    return ob

# ---------------------------------------------------------------- painted textures (numpy, rows top-down)
def image(name, a):
    h, w = a.shape[:2]; img = bpy.data.images.new(name, w, h, alpha=a.shape[2] == 4)
    if a.shape[2] == 3: a = np.dstack([a, np.ones((h, w))])
    img.pixels.foreach_set(np.flipud(np.clip(a, 0, 1)).astype(np.float32).ravel()); img.pack()
    return img
def noise(h, w, k=1.0): return (np.random.default_rng(int(rnd() * 1e6)).random((h, w)) - .5) * k
hexrgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])

def tex_leaves(S=1024):
    """2 x 2 atlas of leaf clusters: two greens, a yellow-green, and one with bougainvillea flowers."""
    a, T = np.zeros((S, S, 4)), S // 2
    yy, xx = np.mgrid[0:S, 0:S]
    tones = [['#33602a', '#447a33', '#53893c'], ['#2a5226', '#386a2e', '#467a36'], ['#5a8a3a', '#6f9c44', '#4f7f34'], ['#3a6a2e', '#4a7c36', '#335e29']]
    for k in range(4):
        ox, oy = (k % 2) * T, (k // 2) * T
        # leaves bunch on a few twigs, so a cluster has a lobed edge rather than a round one; the dense, darker
        # inner leaves keep it solid when the texture is shrunk for distance
        twigs = [(T / 2, T / 2, .2 * T)] + [(T / 2 + math.cos(a) * .2 * T, T / 2 + math.sin(a) * .2 * T, (.13 + .08 * rnd()) * T)
                                          for a in (k * 1.3 + rnd() for k in range(5))]
        for i in range(1300):
            tx, ty, tr = rng.choice(twigs)
            r, th = rnd() ** .7 * tr, rnd() * 2 * math.pi
            cx, cy = ox + tx + math.cos(th) * r, oy + ty + math.sin(th) * r
            r = math.hypot(cx - ox - T / 2, cy - oy - T / 2)
            L, W, ang = (.032 + .026 * rnd()) * T, (.013 + .01 * rnd()) * T, th + (rnd() - .5) * 1.6
            x0, x1, y0, y1 = int(max(ox, cx - L)), int(min(ox + T, cx + L + 1)), int(max(oy, cy - L)), int(min(oy + T, cy + L + 1))
            X, Y = xx[y0:y1, x0:x1] - cx, yy[y0:y1, x0:x1] - cy
            u, v = (X * math.cos(ang) + Y * math.sin(ang)) / L, (-X * math.sin(ang) + Y * math.cos(ang)) / W
            m = np.abs(v) < np.clip(1 - u * u, 0, 1) ** .8                       # a pointed leaf
            col = hexrgb(rng.choice(tones[k])) * (.55 + .5 * r / (.44 * T)) * (.85 + .3 * np.clip(u, -1, 1)[..., None] * .5 + .15)
            col = col * np.where(np.abs(v)[..., None] < .12, .82, 1)               # midrib
            a[y0:y1, x0:x1, :3][m] = col[m]; a[y0:y1, x0:x1, 3][m] = 1
        if k == 3:   # papery magenta flowers
            for i in range(160):
                r, th = rnd() ** .5 * .4 * T, rnd() * 2 * math.pi
                cx, cy, rr = ox + T / 2 + math.cos(th) * r, oy + T / 2 + math.sin(th) * r, (.01 + .009 * rnd()) * T
                m = (xx - cx) ** 2 + (yy - cy) ** 2 < rr * rr
                a[m, :3] = hexrgb(rng.choice(['#c2306e', '#d6457f', '#a82560', '#e0659a'])) * (.8 + .2 * rnd()); a[m, 3] = 1
    return image('Leaves', a)

def tex_ceiling(S=512):   # 3.6 m square: 600 mm acoustic tiles, two linear LED lights
    c = np.ones((S, S, 3)) * hexrgb('#d8dbde') + noise(S, S, .03)[..., None]
    g = np.arange(S); grid = (g % (S // 6) < 2)
    c[grid, :] *= .86; c[:, grid] *= .86
    e = np.ones((S, S, 3)) * .3                                   # the ceiling itself catches the light
    for y in (S // 4, 3 * S // 4):
        e[y - 6:y + 6, S // 6:5 * S // 6] = 1; c[y - 8:y + 8, S // 6 - 2:5 * S // 6 + 2] = hexrgb('#f4f4f2')
    return image('CeilingTex', c), image('CeilingLight', e)

def tex_lobby(S=512):   # warm timber slats with round downlights, 3.6 m square
    c = np.ones((S, S, 3)) * hexrgb('#a8784c') * (1 + noise(S, S, .12)[..., None])
    for x in range(0, S, 32): c[:, x:x + 5] *= .35
    e = np.zeros((S, S, 3)); yy, xx = np.mgrid[0:S, 0:S]
    for cx in (S // 4, 3 * S // 4):
        for cy in (S // 4, 3 * S // 4):
            m = (xx - cx) ** 2 + (yy - cy) ** 2 < 14 ** 2; e[m] = 1; c[m] = 1
    return image('LobbyTex', c), image('LobbyLight', e)

def tex_paving(S=512):   # 4 m square of 600 x 1200 mm pavers, running bond
    c, px = np.zeros((S, S, 3)), S / 4
    w, h = int(1.2 * px), int(.6 * px)
    for r in range(S // h + 1):
        for k in range(-1, S // w + 2):
            x0, y0 = k * w + (w // 2 if r % 2 else 0), r * h
            c[max(0, y0):max(0, min(S, y0 + h)), max(0, x0):max(0, min(S, x0 + w))] = hexrgb('#c9c3b8') * (.9 + .14 * rnd())
    c *= 1 + noise(S, S, .08)[..., None]
    g = np.arange(S); c[g % h < 2, :] *= .6
    for r in range(S // h + 1):
        for k in range(-1, S // w + 2):
            x = k * w + (w // 2 if r % 2 else 0)
            if 0 <= x < S: c[r * h:r * h + h, x:x + 2] *= .6
    return image('Paving', c)

def tex_deck(S=256):   # 4 m of 150 mm timber boards
    c = np.zeros((S, S, 3)); b = max(1, int(S / 4 * .15))
    for y in range(0, S, b): c[y:y + b] = hexrgb('#8a5f3c') * (.8 + .35 * rnd())
    c *= 1 + noise(S, S, .1)[..., None]; c[np.arange(S) % b == 0] *= .45
    return image('Deck', c)

def tex_gravel(S=256): return image('Gravel', np.ones((S, S, 3)) * hexrgb('#8d8f8f') * (1 + noise(S, S, .35)[..., None]))

# ---------------------------------------------------------------- materials
def lin(h): return [((c + .055) / 1.055) ** 2.4 if c > .04045 else c / 12.92 for c in hexrgb(h)]
def material(name, col='#ffffff', rough=.5, metal=0.0, tex=None, glow=None, alpha=None, cutout=False, colors=False, cull=True):
    m = bpy.data.materials.new(name); nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*lin(col), 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    base = None
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = tex; base = t.outputs['Color']
        if cutout: nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if colors:
        vc, mul = nt.nodes.new('ShaderNodeVertexColor'), nt.nodes.new('ShaderNodeMix')
        vc.layer_name = 'Col'; mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
        nt.links.new(base, mul.inputs[6]); nt.links.new(vc.outputs['Color'], mul.inputs[7]); base = mul.outputs[2]
    if base: nt.links.new(base, b.inputs['Base Color'])
    if glow:
        g = nt.nodes.new('ShaderNodeTexImage'); g.image = glow
        nt.links.new(g.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha; m.surface_render_method = 'BLENDED'
    m.use_backface_culling = cull
    return m

leaves = tex_leaves(); ceil_t, ceil_e = tex_ceiling(); lob_t, lob_e = tex_lobby()
M = dict(
    Slab=material('Slab', '#f1f3f6', .42), Glass=material('Glass', '#0e1820', .03, alpha=.42, cull=False),
    Mullion=material('Mullion', '#c6ccd3', .32, .9), Ceiling=material('Ceiling', tex=ceil_t, glow=ceil_e, rough=.9),
    Floor=material('Floor', '#c9ccce', .55), Core=material('Core', '#b7b4ae', .7), Column=material('Column', '#e6e6e2', .6),
    Bench=material('Bench', '#9aa4ae', .5, .2), BenchTop=material('BenchTop', '#2c3034', .35), Shelf=material('Shelf', '#eceeef', .5),
    Desk=material('Desk', '#f0efec', .45), Chair=material('Chair', '#3a3f47', .6),
    LobbyCeiling=material('LobbyCeiling', tex=lob_t, glow=lob_e, rough=.7), LobbyFloor=material('LobbyFloor', '#d9d3c8', .25),
    Wood=material('Wood', '#8b5d38', .55), Steel=material('Steel', '#d5dade', .22, 1.0),
    Planter=material('Planter', '#e4e2dd', .7), Soil=material('Soil', '#3b2c22', 1.0), Deck=material('Deck', tex=tex_deck(), rough=.75),
    Lawn=material('Lawn', '#557f3c', .95), Gravel=material('Gravel', tex=tex_gravel(), rough=1.0), Solar=material('Solar', '#1b2a44', .18, .3),
    Paving=material('Paving', tex=tex_paving(), rough=.8), Bark=material('Bark', '#4f4034', .95),
    Leaf=material('Leaf', tex=leaves, rough=.8, cutout=True, colors=True, cull=False),
)

# ---------------------------------------------------------------- foliage
def clump(part, c, radii, n, size, tiles=(0, 1, 2), tint=1.0):
    """Leaf cards scattered through an ellipsoid, normals bent outward so the clump shades as one soft mass."""
    c = Vector(c)
    for _ in range(n):
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized(); r = rnd() ** .4
        p = c + Vector((d.x * radii[0], d.y * radii[1], d.z * radii[2])) * r
        nrm = Vector((d.x / radii[0], d.y / radii[1], d.z / radii[2])).normalized()
        f = (nrm + Vector((rnd() - .5, rnd() - .5, rnd() - .5)) * 1.2).normalized()
        t1 = f.cross(Vector((0, 0, 1))); t1 = (t1 if t1.length > .1 else Vector((1, 0, 0))).normalized(); t2 = f.cross(t1)
        a = rnd() * 2 * math.pi; t1, t2 = t1 * math.cos(a) + t2 * math.sin(a), t2 * math.cos(a) - t1 * math.sin(a)
        s = size * (.7 + .6 * rnd()) / 2
        k = rng.choice(tiles); u0, v0 = (k % 2) * .5, (1 - k // 2) * .5
        shade = tint * (.62 + .42 * r) * (.9 + .2 * max(0, d.z))               # darker deep inside, lighter on top
        part.quad([p - t1 * s - t2 * s, p + t1 * s - t2 * s, p + t1 * s + t2 * s, p - t1 * s + t2 * s],
                  [(u0 + .01, v0 + .01), (u0 + .49, v0 + .01), (u0 + .49, v0 + .49), (u0 + .01, v0 + .49)], (shade, shade, shade, 1), [tuple(nrm)] * 4)

def tree(bark, leaf, base, height, spread, cards, tiles=(0, 1, 2)):
    """A trunk forking into five leafy clumps: one crowning it, four round it."""
    x, y, z0 = base; trunk = height * .34
    limb(bark, (x, y, z0), (x, y, z0 + trunk + .5), spread * .06, spread * .04, 7)
    for k in range(5):
        a, off = k * 1.4 + rnd(), spread * (.5 + .15 * rnd()) * (1 if k else 0)
        c = (x + math.cos(a) * off, y + math.sin(a) * off, z0 + trunk + height * ((.42 if not k else .2) + .14 * rnd()))
        if k: limb(bark, (x, y, z0 + trunk * .8), c, spread * .03, spread * .016, 5, cap=False)
        clump(leaf, c, (spread * (.55 + .2 * rnd()), spread * (.55 + .2 * rnd()), height * (.2 + .07 * rnd())), cards // 5, spread * .4, tiles)

def shrub(leaf, p, zz, r, flower=False):
    clump(leaf, (p.x, p.y, zz + r * .55), (r, r, r * .75), 14 + int(r * 14), r * .85, (3,) if flower else (0, 1, 2))

# ---------------------------------------------------------------- the building
def frame(o, d, n):   # plan point + along/across offsets -> Blender point
    return lambda along, across: bl(o + d * along + n * across)

def fit_out(parts, L, line, st, h):
    """The lab and office fit-out seen through the glass: ceiling, floor, core, columns, benches, desks."""
    lobby = L['n'] == 1
    flat(parts['LobbyCeiling' if lobby else 'Ceiling'], offset(line, -.05), h - .03, up=False, uvscale=3.6)
    flat(parts['LobbyFloor' if lobby else 'Floor'], offset(line, -.05), st + .01)
    core = [bl(p) for p in CORE]
    sweep(parts['Core'], core, [(0, h - .03), (0, st)], bottom=False)
    room = offset(line, -1.8)
    clear = lambda pts: all(inside(room, p.x, p.y) and not inside(offset(core, 1.5), p.x, p.y) for p in pts)
    for gx in range(-45, 50, 9):                       # structural grid
        for gy in range(-80, 30, 9):
            if inside(offset(line, -3.5), gx, gy) and not inside(offset(core, 2), gx, gy): limb(parts['Column'], (gx, gy, st), (gx, gy, h), .35, .35, 10)
    if lobby:                                          # reception, lounge seating, indoor trees
        box(parts['Wood'], (-1.5, -6, st), (9, 1.4, 1.1)); box(parts['Wood'], (-1.5, -6, st + 1.1), (9.4, 1.8, .06))
        for k in range(6):
            p = bl(onA(18 + k * 6) + nA * 9)
            box(parts['Chair'], (p.x, p.y, st), (2.2, .9, .45), -aA); box(parts['Chair'], (p.x, p.y + .4, st), (2.2, .2, .85), -aA)
        for t in (22, 40):
            p = bl(onA(t) + nA * 4); sweep(parts['Planter'], [p + V(math.cos(a), math.sin(a)) * 1.4 for a in (i * math.pi / 8 for i in range(16))], [(0, st + .6), (0, st)], bottom=False)
            tree(parts['Bark'], parts['Leaf'], (p.x, p.y, st + .6), 5.5, 2.2, 36)
        return
    # west wing: lab benches with reagent shelving, square to the facade
    A = frame(onA(0), dA, nA)
    t = 14.0
    while t < L['LA'] - 3:
        for c0 in (2.6, 10.6):
            pts = [A(t - .8, c0), A(t + .8, c0), A(t + .8, c0 + 5.6), A(t - .8, c0 + 5.6)]
            if not clear(pts): continue
            m, rot = A(t, c0 + 2.8), math.atan2(-nA.y, nA.x)
            box(parts['Bench'], (m.x, m.y, st), (5.6, 1.5, .86), rot); box(parts['BenchTop'], (m.x, m.y, st + .86), (5.7, 1.6, .05), rot)
            box(parts['Shelf'], (m.x, m.y, st + 1.45), (5.4, .35, .5), rot)
        t += 4.4
    # east wing: desk clusters with chairs
    B = frame(TB, dB, -nB)
    for t in (4 + 4.8 * i for i in range(8)):
        for c0 in (4.5, 10.5):
            pts = [B(t - 1.8, c0 - 1), B(t + 1.8, c0 - 1), B(t + 1.8, c0 + 1), B(t - 1.8, c0 + 1)]
            if not clear(pts): continue
            m, rot = B(t, c0), math.atan2(-dB.y, dB.x)
            box(parts['Desk'], (m.x, m.y, st), (3.4, 1.6, .74), rot)
            for s in (-.9, .9):
                for q in (-1, 0, 1):
                    c = B(t + q * 1.05, c0 + s * 1.35); box(parts['Chair'], (c.x, c.y, st), (.55, .55, .5), rot)

def terrace(parts, L, lo, st):
    """The part of the storey below left open to the sky: timber deck, planters, shrubs, trees, creepers."""
    edge = [L['PA'], lo['PA'], lo['QA'], QB if lo['pod'] else L['QA']]
    poly = [bl(p) for p in [*edge, *(([L['QA']] if L['pod'] else [F, L['QA']]) if lo['pod'] else [])]]
    edge = [bl(p) for p in edge]
    flat(parts['Lawn' if L['n'] == 4 else 'Deck'], poly, st + .02)
    s = 1 if area(poly) > 0 else -1
    for a, b in zip(edge, edge[1:]):
        d = (b - a); Ln = d.length; d.normalize(); into = V(-d.y, d.x) * s; rot = math.atan2(d.y, d.x)
        m = (a + b) / 2 + into * .7
        box(parts['Planter'], (m.x, m.y, st), (Ln - .3, 1.1, .75), rot); box(parts['Soil'], (m.x, m.y, st + .75), (Ln - .5, .9, .03), rot)
        k = .4
        while k < Ln - .4:
            p = a + d * k + into * .7; shrub(parts['Leaf'], p, st + .75, .4 + .3 * rnd(), rnd() < .18); k += .6 + .4 * rnd()
        k = -.6
        while k < Ln + .6:   # creepers spilling over the slab edge
            p = a + d * k - into * 1.25; w, hang = .8 + rnd() * 1.2, .4 + rnd() * .8
            out = Vector((-into.x, -into.y, 0)) * .15
            for j in range(3):
                q = Vector((p.x, p.y, st + .3 - hang * j / 3)) + out * rnd()
                t = Vector((d.x, d.y, 0)) * w / 2
                tile = rng.choice((0, 1, 3)); u0, v0 = (tile % 2) * .5, (1 - tile // 2) * .5
                sh = .7 + .3 * rnd()
                parts['Leaf'].quad([q - t - Vector((0, 0, hang / 2)), q + t - Vector((0, 0, hang / 2)), q + t + Vector((0, 0, hang / 2)), q - t + Vector((0, 0, hang / 2))],
                                   [(u0 + .01, v0 + .01), (u0 + .49, v0 + .01), (u0 + .49, v0 + .49), (u0 + .01, v0 + .49)], (sh, sh, sh, 1), [tuple(-into.to_3d().normalized())] * 4)
            k += w * 1.2
    bed, big = offset(poly, -2), L['n'] == 4                          # the sky garden gets real trees; terraces, small ones
    for p in scatter(bed, abs(area(poly)) / (10 if big else 16)): shrub(parts['Leaf'], p, st, .35 + .35 * rnd(), rnd() < .1)
    for p in scatter(bed, max(1, abs(area(poly)) / (50 if big else 90))):
        tree(parts['Bark'], parts['Leaf'], (p.x, p.y, st), 6.5 if big else 3.6, 2.6 if big else 1.5, 90 if big else 45)

def level(L, lo):
    root = empty('L%02d' % L['n'], L['z'])
    parts = {k: Part() for k in M}
    h, st = L['h'], .8 if lo else .4
    line = outline(L) if lo else offset(outline(L), -3)            # the lobby glass sits back under a canopy
    foot = offset(outline(lo or L), 1.0)                            # the slab spans the storey below: terraces belong to the floor that opens onto them
    r = min(.28, st * .4)                                           # rounded slab edge
    sweep(parts['Slab'], foot, [(-r, st)] + [(-r + r * math.sin(a), st - r + r * math.cos(a)) for a in (math.pi / 6, math.pi / 3, math.pi / 2)]
          + [(-r + r * math.cos(a), r - r * math.sin(a)) for a in (0, math.pi / 6, math.pi / 3)] + [(-r, 0)])
    walls(parts['Glass'], line, st, h)
    for p, n in walk(line, 1.5, .75):                               # aluminium mullions
        q = p + n * .08; box(parts['Mullion'], (q.x, q.y, st), (.07, .16, h - st), math.atan2(n.y, n.x) + math.pi / 2)
    sweep(parts['Mullion'], line, [(.02, h - .55), (.1, h - .55), (.1, h - .65), (.02, h - .65)], top=False, bottom=False, closed=True)   # transom
    if lo:   # a slim sunshade fin wrapping the storey
        zf = st + (h - st) * .72
        sweep(parts['Slab'], line, [(-.05, zf + .1), (.45, zf + .1), (.52, zf + .05), (.45, zf), (-.05, zf)], top=False, bottom=False, closed=True)
    else:    # lobby colonnade
        for p, n in walk(offset(outline(L), -1.4), 9, 4.5): limb(parts['Steel'], (p.x, p.y, 0), (p.x, p.y, h), .45, .45, 16)
    fit_out(parts, L, line, st, h)
    if lo and (lo['LA'] != L['LA'] or lo['pod'] != L['pod']): terrace(parts, L, lo, st)
    for k, part in parts.items(): make('%s_%s' % (root.name, k), part, M[k], root, colors=k == 'Leaf')

def roof():
    root = empty('ROOF', TOP); parts = {k: Part() for k in ('Slab', 'Gravel', 'Mullion', 'Solar', 'Steel')}
    top = outline(LEVELS[-1]); r = .28
    sweep(parts['Slab'], offset(top, 1.0), [(-r, .9)] + [(-r + r * math.sin(a), .9 - r + r * math.cos(a)) for a in (math.pi / 6, math.pi / 3, math.pi / 2)] + [(0, .3), (-r, 0)], top=False)
    sweep(parts['Slab'], offset(top, .7), [(-.3, 1.9), (.3, 1.9), (.3, .9), (-.3, .9)], top=False, bottom=False, closed=True)   # parapet
    flat(parts['Gravel'], offset(top, .4), .92, uvscale=3)
    # plant screen over the nose: a frame wrapped in horizontal louvres
    x0, x1, y0, y1 = -11, 7, 0, 13
    for zz in np.arange(1.2, 5.6, .32):
        for a, b in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
            c = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zz); L = math.dist(a, b)
            box(parts['Mullion'], c, (L, .06, .14), math.atan2(b[1] - a[1], b[0] - a[0]))
    box(parts['Slab'], ((x0 + x1) / 2, (y0 + y1) / 2, 5.6), (x1 - x0 + .4, y1 - y0 + .4, .25))
    for px, py in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)): box(parts['Steel'], (px, py, .9), (.25, .25, 4.7))
    # rows of solar panels down the tower roof
    for t in range(6, 36, 3):
        for c0 in (4, 9, 14):
            p = bl(TB + dB * t - nB * c0)
            if inside(offset(top, -2), p.x, p.y): box(parts['Solar'], (p.x, p.y, 1.3), (2.1, 1.1, .06), math.atan2(-dB.y, dB.x) + math.pi / 2)
    for k, part in parts.items(): make('ROOF_%s' % k, part, M[k], root)

def site():
    root = empty('SITE'); parts = {k: Part() for k in ('Paving', 'Planter', 'Soil', 'Leaf', 'Bark', 'Lawn')}
    base = outline(LEVELS[0])
    sweep(parts['Paving'], offset(base, 16), [(0, .12), (.25, 0)], bottom=False)
    for p, n in walk(offset(base, 12), 11, 3):                       # a ring of trees in raised beds round the plaza
        ring = [p + V(math.cos(a), math.sin(a)) * 1.8 for a in (i * math.pi / 8 for i in range(16))]
        sweep(parts['Planter'], ring, [(0, .55), (0, .12)], bottom=False); flat(parts['Soil'], offset(ring, -.15), .56)
        tree(parts['Bark'], parts['Leaf'], (p.x, p.y, .56), 9 + 3 * rnd(), 4.4 + rnd(), 150)
        for k in range(4): shrub(parts['Leaf'], p + V(rnd() - .5, rnd() - .5) * 2.2, .56, .45 + .3 * rnd(), rnd() < .2)
    for k, part in parts.items(): make('SITE_%s' % k, part, M[k], root, colors=k == 'Leaf')

def prototypes():
    """Two trees for the site to scatter: a wide rain tree and a taller round one."""
    for name, height, spread in (('A', 11, 5.4), ('B', 13, 4.2)):
        bark, leaf = Part(), Part(); tree(bark, leaf, (0, 0, 0), height, spread, 120)
        make('PROTO_TRUNK_' + name, bark, M['Bark'], None); make('PROTO_CROWN_' + name, leaf, M['Leaf'], None, colors=True)

# ---------------------------------------------------------------- build and export
for i, L in enumerate(LEVELS): level(L, LEVELS[i - 1] if i else None)
roof(); site(); prototypes()
ops = bpy.ops.export_scene.gltf
known = ops.get_rna_type().properties.keys()
opts = dict(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True, export_extras=False,
            export_image_format='WEBP', export_image_quality=82, export_vertex_color='ACTIVE',
            export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
            export_draco_position_quantization=14, export_draco_normal_quantization=10,
            export_draco_texcoord_quantization=14, export_draco_color_quantization=8)
ops(**{k: v for k, v in opts.items() if k in known})
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
print('wrote %s  (%.1f MB, %d objects, %d triangles)' % (OUT, os.path.getsize(OUT) / 1e6, len(bpy.data.objects), tris))
