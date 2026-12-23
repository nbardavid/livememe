# Petite crotte. Run with art/build.sh crotte, or render individual frames as in pigeon.py.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

SKIN = material("skin", "F5B789")
EAR = material("ears", "EB9069")
HAIR = material("hair", "281B1B", 0.48, 0)
LOCK = material("locks", "392522")
FRAME = material("tortoiseshell", "5C3931", 0.24, 0)
WHITE = material("white", "FFFFF9")
INK = material("ink", "151227", 0.3, 0)
IRIS = material("iris", "37515A")
MOUTH = material("mouth", "581C29")
FLEECE = material("hoodie", "17171F", 0.74, 0)
RIB = material("ribbing", "272733", 0.76, 0)
CORD = material("drawstring", "D6D1C8")
PANTS = material("jeans", "394875")
RED = material("sneakers", "DE3542")
bread = Nodes("bagel", "FFBE62", 0.4)
bread.paint(bread.smooth(bread.axis(2), -0.07, 0.075), "CF5D13")
bread.paint(bread.smooth(bread.noise(13), 0.32, 0.7), "FFB141", 0.46)
CRUST = bread.done()
SEED = material("sesame", "FFF1AD")
TONGUE = material("tongue", "F26B77")
FLUSH = material("flush", "FA5145")


MUD = material("sludge", "713009", 0.24, 0)
WET = material("wet highlights", "C46C22", 0.27, 0)
TEAR = material("tears", "65D6FF", 0.16, 0)
PAPER = material("banknotes", "CBEC97")
PRINT = material("print", "268051")
RUG = material("rug", "B9253E")
GOLD = material("trim", "FFC65B")
COVER, STORM = 66, 46  # at 15 fps, see app/src/crotte.ts


def cash(body, swing):
    # A fan of stained play money sticking out of the kangaroo pocket.
    for i, angle in enumerate((-34, -9, 21)):
        B = body @ M((0.63 + 0.017 * i, -0.21 + 0.095 * i, 0.91),
                     (angle + 4 * swing, 20, -23)) @ M((0, 0, 0.185)) @ M(scale=1.13)
        bpy.ops.mesh.primitive_cube_add(size=2)
        note = bpy.context.object
        note.matrix_world = B @ M(scale=(0.008, 0.113, 0.206))
        note.data.materials.append(PAPER)
        made.append(note)
        tube(PRINT, [B @ Vector((0.009, y, z)) for y, z in
             ((-0.09, -0.15), (-0.09, 0.18), (0.09, 0.18), (0.09, -0.15))], 0.009)
        ball(PRINT, B @ M((0.009, 0, 0.04), scale=(0.008, 0.067, 0.082)))
        ball(PAPER, B @ M((0.016, 0, 0.04), scale=(0.007, 0.034, 0.046)))
        for j in (-1, 1):
            ball(PRINT, B @ M((0.012, j * 0.062, 0.147), scale=(0.008, 0.016, 0.016)))
        for y, z, r in ((-0.06, 0.12, 0.052), (-0.028, 0.075, 0.032), (0.056, -0.011, 0.039)):
            ball(MUD, B @ M((0.017, y, z - i * 0.043), (32, 0, 0), (0.017, r, r * 1.48)))


def hood(H, up):
    # The folded rim travels up behind the ears, then over the fringe.
    if up <= 0:
        return
    shell = H @ M((-0.32 + 0.21 * up, 0, -0.45 + 0.56 * up))
    ball(FLEECE, shell @ M(scale=(0.5 + 0.08 * up, 0.652, 0.32 + 0.474 * up)))
    ball(RIB, H @ M((-0.47 + 0.8 * up, 0, -0.31 + up * 1.03), scale=(0.116, 0.141, 0.116)))
    for s in (-1, 1):
        limb(RIB, [(0.22, 0.32 * s, -0.48), (0.135, 0.545 * s, -0.34 + up * 0.2),
                   (-0.22 + 0.46 * up, s * 0.532, -0.32 + up * 0.71),
                   (-0.42 + 0.73 * up, s * 0.36, -0.32 + up * 0.97),
                   (-0.47 + 0.8 * up, 0, -0.31 + up * 1.03)],
             [0.082, 0.114, 0.116, 0.113, 0.117], at=H, side=Vector((1, 0, 0)))


def complexion(blush):
    f = Nodes("face", "F5B789")
    low = f.math("SUBTRACT", 1, f.smooth(f.axis(2), -0.34, -0.15))
    f.paint(low, "794332", 0.62)
    f.paint(f.math("MULTIPLY", low, f.smooth(f.noise(58), 0.54, 0.64)), "391F19", 0.76)
    for side in (-1, 1):
        if blush:
            f.paint(f.spot((0.335, side * 0.288, -0.117), (0.32, 0.27, 0.193)), "F51B31", 0.96)
        else:
            f.paint(f.spot((0.39, side * 0.26, -0.09), (0.17, 0.14, 0.105)), "F47660", 0.62)
    return f.done()


FACE, BLUSH = complexion(False), complexion(True)


def bagel(B, dirty=False):
    # Toasted ring with sesame seeds scattered over the crust.
    bpy.ops.mesh.primitive_torus_add(major_radius=0.207, minor_radius=0.105, major_segments=48, minor_segments=24)
    ring = bpy.context.object
    ring.matrix_world = B
    ring.data.materials.append(CRUST)
    for face in ring.data.polygons:
        face.use_smooth = True
    made.append(ring)
    if dirty:
        for i in range(9):
            a = i * 2.4
            blob_pos = (0.195 * cos(a), 0.195 * sin(a), 0.059)
            ball(MUD, B @ M(blob_pos, (0, 0, i * 137), (0.104, 0.126, 0.095)))
            ball(WET, B @ M(Vector(blob_pos) + Vector((0, 0, 0.088)), scale=(0.053, 0.03, 0.014)))
        ball(MUD, B @ M((0, -0.251, 0.021), scale=(0.065, 0.148, 0.083)))
    for i in range(24):
        a, b = 2.4 * i, 0.95 * sin(i * 7.2)
        r = 0.207 + 0.105 * sin(b)
        surface = M((r * cos(a), r * sin(a), 0.105 * cos(b)), (0, b * 180 / pi, a * 180 / pi))
        ball(SEED, B @ surface @ M(rot=(0, 0, i * 31), scale=(0.024, 0.012, 0.009)))


def head(H, bite, panic, dead, grin, blush, crying, gulp):
    blob(BLUSH if blush else FACE, [M((0, 0, 0.1), scale=(0.49, 0.51, 0.51)),
                M((0.04, 0, -0.095), scale=(0.45, 0.475, 0.403)),
                M((0.18, 0, -0.285 - 0.04 * bite), scale=(0.38, 0.392, 0.25)),
                M((0.407, 0, -0.344 - 0.073 * bite), scale=(0.237, 0.278, 0.176))], 0.021, 9, at=H)
    ball(FLUSH if blush else SKIN, H @ M((0.495, 0, -0.045), scale=(0.106, 0.086, 0.09)))
    if crying:
        ball(MOUTH, H @ M((0.55, 0, -0.245), (0, -25, 0), (0.082, 0.166, 0.134)))
        ball(TONGUE, H @ M((0.626, 0, -0.301), scale=(0.021, 0.091, 0.04)))
    elif gulp > 0:
        ball(MOUTH, H @ M((0.566, 0, -0.249), (0, -20, 0), (0.082, 0.144 + 0.155 * gulp, 0.115 + 0.142 * gulp)))
    elif panic or bite > 0.1:
        ball(MOUTH, H @ M((0.539, 0, -0.222), (0, -29, 0), (0.055, 0.14, 0.114 if panic else bite * 0.125)))
    else:
        # Lift the corners of his smile and show two little front teeth.
        edge = 0.14 + 0.086 * grin
        tube(MOUTH, [H @ Vector(p) for p in ((0.504 - 0.047 * grin, -edge, -0.194 + 0.055 * grin),
            (0.592 + 0.018 * grin, -0.068, -0.242 - 0.065 * grin), (0.592 + 0.018 * grin, 0.062, -0.238 - 0.065 * grin),
            (0.492 - 0.038 * grin, edge, -0.174 + 0.045 * grin))], 0.018)
        if grin > 0.05:
            mouth = H @ M((0.579, 0, -0.251), (0, -27, 0))
            ball(MOUTH, mouth @ M(scale=(0.045, 0.163, 0.087 * grin)))
            ball(TONGUE, mouth @ M((0.035, 0, -0.046 * grin), scale=(0.011, 0.071, 0.024 * grin)))
            for side in (-1, 1):
                ball(WHITE, mouth @ M((0.044, side * 0.039, 0.049 * grin), scale=(0.016, 0.037, 0.036 * grin)))

    hair = [M((-0.15, 0, 0.31), scale=(0.455, 0.535, 0.407)), M((-0.31, 0, 0.08), scale=(0.26, 0.47, 0.42))]
    for s in (-1, 1):
        ball(FLUSH if blush else EAR, H @ M((0.015, s * 0.482, -0.065), scale=(0.116, 0.089, 0.149)))
        hair.append(M((0.045, 0.455 * s, 0.22), scale=(0.212, 0.105, 0.265)))
        if not panic:
            limb(LOCK, [(0.498, 0.008 * s, -0.137), (0.484, 0.077 * s, -0.143), (0.459, 0.136 * s, -0.17)],
                 [0.012, 0.017, 0.003], at=H, side=Vector((1, 0, 0)))
        # Glasses, bridge and temples.
        E = H @ M((0.433, 0.205 * s, 0.058), (0, 0, 16 * s))
        tube(FRAME, [E @ Vector((0.135, 0.195 * cos(i * pi / 16), 0.19 * sin(i * pi / 16))) for i in range(33)], 0.016)
        tube(FRAME, [E @ Vector((0.13, s * 0.192, 0.04)), H @ Vector((0.25, s * 0.5, 0.09)),
                     H @ Vector((-0.01, s * 0.511, 0.04))], 0.019)
        brow = 0.276 + (0.058 if panic else -0.042 * s + 0.016 * grin)
        if crying:
            brow = 0.269
            for j in range(3):
                q = (crying * 0.13 + j / 3) % 1
                drop = H @ M((0.507, s * (0.268 + 0.164 * q), -0.076 - q * 0.806), (s * 12, 0, 0))
                ball(TEAR, drop @ M(scale=(0.045, 0.055, 0.136 * (1 - 0.4 * q))))
                ball(WHITE, drop @ M((0.037, 0, 0.032), scale=(0.013, 0.022, 0.042)))
        limb(HAIR, [(0.452, s * 0.075, brow + (0.116 if crying else 0)), (0.42, s * 0.2, brow + 0.037), (0.343, s * 0.33, brow)],
             [0.026, 0.041, 0.016], at=H, side=Vector((1, 0, 0)))
        if (bite > 0.7 and not gulp) or (crying and crying % 12 < 3):
            tube(INK, [E @ Vector((0.042, y, z)) for y, z in ((-0.09, -0.01), (0, 0.04), (0.09, -0.01))], 0.023)
        else:
            ball(WHITE, E @ M(scale=(0.089, 0.132, 0.137 if panic else 0.115 - 0.022 * grin)))
            if dead:
                for a in (-45, 45):
                    ball(INK, E @ M((0.09, 0, 0), (a, 0, 0), (0.022, 0.023, 0.096)))
            else:
                gaze = -(0.019 + 0.025 * grin) * s - (0 if panic else 0.036 * (1 - grin))
                ball(IRIS, E @ M((0.08, gaze, -0.01), scale=(0.023, 0.064, 0.072)))
                ball(INK, E @ M((0.097, gaze, -0.01), scale=(0.015, 0.041, 0.049)))
                ball(WHITE, E @ M((0.11, gaze - 0.017, 0.018), scale=0.014))
    tube(FRAME, [H @ Vector(p) for p in ((0.51, -0.062, 0.095), (0.56, 0, 0.129), (0.51, 0.062, 0.095))], 0.016)
    blob(HAIR, hair, 0.025, 9, at=H)
    # Parted, tousled fringe.
    for s in (-1, 1):
        for i in range(4):
            y = s * (0.105 + 0.084 * i)
            ball(HAIR if i % 2 else LOCK, H @ M((0.335 - 0.062 * i, y, 0.525 - 0.029 * i + 0.015 * s),
                 (s * (37 + i * 5), 27, -s * 10), (0.177, 0.185, 0.31)))
        ball(HAIR, H @ M((0.03, s * 0.15, 0.661), (s * 61, 58, 0), (0.1, 0.13, 0.33)))


def cleanup(frame, body, H, near, far):
    # The pile is 81 screen px behind the feet. Follow the three rings all the
    # way from the tumbling tray to that spot, his hands, then his mouth.
    def ramp(a, b):
        return ease((frame - a) / (b - a))

    screen = M((-0.08, 0, 0), (0, 0, 31.45))
    tray = Vector((1.012, 0.655, 1.18))
    tip = ramp(3, 12)
    if tip < 1:
        ball(RED, body @ M(tray, (65 * tip, 0, 0), (0.366, 0.366, 0.065)) @ M(scale=1 - tip))
    lift = ramp(33, 45)
    swallow = ramp(45, 50)
    mouth = H @ Vector((0.666, 0, -0.214))
    center = screen @ Vector((-0.971, -0.27, 0.274))
    carried = center.lerp(mouth, lift) + Vector((0, -0.14, 0.19)) * sin(pi * lift)
    for i in range(3):
        fall = ramp(3 + 2 * i, 18 + 2 * i)
        offset = i - 1
        origin = M((-0.17, 0, 0), (0, 0, -11)) @ (tray + Vector((0, 0, (0.153, 0.345, 0.711)[i])))
        scatter = 1 - ramp(26, 34)
        target = carried + screen.to_3x3() @ Vector((offset * 0.29 * scatter, 0, 0.161 * offset - 0.081 * scatter * i))
        at = origin.lerp(target, fall) + Vector((1.06, -1.7, 0.91)) * sin(pi * fall)
        if swallow < 1:
            rotation = (67 if i == 2 else 0) * (1 - fall) + fall * (360 + 12 * offset * scatter)
            bagel(M(at, (rotation + 21 * lift, 15 * offset * scatter, 47), 0.93 * (1 - swallow)), fall > 0.96)

    # Pull a rolled rug from the pocket and fling it behind him.
    toss = ramp(3, 12)
    near = near.lerp(Vector((0.76, -0.34, 0.98)), ramp(0, 3))
    near = near.lerp(Vector((0.89, -0.48, 1.46)), toss)
    if 1 < frame < 14:
        roll = body @ M(near + Vector((0.16, 0, 0.05)), (0, -72 * toss, 0), ramp(1, 5) * (1 - ramp(11, 14)))
        ball(RUG, roll @ M(scale=(0.138, 0.138, 0.48)))
        for s in (-1, 1):
            ball(GOLD, roll @ M((0, 0, s * 0.28), scale=(0.13, 0.13, 0.04)))
    hands = []
    for side, start in ((-1, near), (1, far)):
        rest = Vector((0.36, side * 0.8, 1.05))
        ready = start.lerp(rest, ramp(13, 22))
        grip = body.inverted() @ carried + Vector((0.084, side * 0.278, -0.059))
        held = ready.lerp(grip, ramp(23, 33) - ramp(48, 53))
        hands.append(held)
    return hands


def build(clip, k):
    if clip == "bagel":
        return bagel(M((-0.08, 0, 1.28), (55, 0, 43), 4.7))
    run, dead, eat = clip in ("run", "hoodrun"), clip == "dead", clip == "eat"
    cover, storm = clip == "cover", clip == "storm"
    act = round(k * (COVER if cover else STORM))
    ramp = lambda a, b: ease((act - a) / (b - a))
    turn = ramp(4, 15) - ramp(35, 44) if cover else 0
    crouch = ramp(21, 33) - ramp(34, 43) if cover else 0
    gulp = ramp(38, 44) - ramp(49, 53) if cover else 0
    crying = act if storm and act >= 8 else 0
    shake = sin(act * 2.48) if crying else 0
    up = ramp(54, 63) if cover else 1 - ramp(1, 8) if storm else int(clip in ("hoodrun", "hood"))
    tug = ramp(50, 55) - ramp(61, 65) if cover else 1 - ramp(6, 11) if storm else 0
    panic = run or dead or cover or storm
    motion = 1 - ease((k * 8 + 1) / 9) if clip == "stop" else int(run or clip == "walk")
    phase = k if run or clip == "walk" else 0
    swing = sin(2 * pi * phase) * motion
    bob = (0.065 if run else 0.04) * cos(4 * pi * phase) * motion
    # Look at the viewer for 16 frames before the three bites (frames 25, 43, 61).
    frame = round(k * 70) if eat else 0
    grin = ease(frame / 5) - ease((frame - 13) / 5)
    meal = max(0, frame - 16) / 18
    n, t = int(meal), meal % 1
    lift = ease((t - 0.12) / 0.32) - ease((t - 0.56) / 0.38)
    bite = ease((t - 0.32) / 0.14) - ease((t - 0.52) / 0.11)
    chew = 0.024 * sin(10 * pi * t) if t > 0.55 else 0
    bob += -0.37 * crouch - 0.115 * gulp + 0.045 * shake
    if clip == "hood":
        bob += 0.025 * sin(k * 2 * pi)
    lean = (8 if run else 2 * lift) + 35 * crouch - 12 * gulp
    base = M((-0.17, 0, 0), (0, 0, -11 - 92 * turn - (47 if storm else 0)))
    body = base @ M((0, -0.048 * motion * cos(2 * pi * phase), 0.85 + bob + chew),
                    (3 * swing + 3 * shake, lean, -4 * swing + 3 * shake)) @ M((0, 0, -0.85))

    ball(PANTS, body @ M((0, 0, 0.75), scale=(0.41, 0.49, 0.29)))
    for s in (-1, 1):
        # Planted for half a cycle, then swing back through with a bent knee.
        u = (phase + (0.25 if s < 0 else 0.75)) % 1
        reach = 0.48 if run else 0.32
        x = reach * (1 - 4 * u if u < 0.5 else 2 * ease(2 * u - 1) - 1) * motion
        step_up = (0.27 if run else 0.155) * max(0, -sin(2 * pi * u)) * motion
        ankle = Vector((x, s * 0.235, 0.15 + step_up + 0.15 * x))
        knee = Vector((0.085 + x * 0.5 + step_up + 0.214 * crouch + 0.075 * gulp, s * 0.255, 0.42 + step_up * 0.56 - 0.12 * crouch))
        limb(PANTS, [(-0.04, s * 0.21, 0.75 + bob), knee, ankle], [0.235, 0.19, 0.146], at=base)
        shoe = base @ M(ankle, (0, 80 * step_up, s * 8))
        ball(WHITE, shoe @ M((0.076, 0, -0.092), scale=(0.296, 0.175, 0.061)))
        ball(RED, shoe @ M((0.065, 0, -0.019), scale=(0.278, 0.17, 0.124)))
        for j in range(2):
            ball(WHITE, shoe @ M((0.155 + 0.055 * j, 0, 0.077 - 0.015 * j), scale=(0.02, 0.095, 0.017)))

    # Oversized hoodie with a folded hood, dropped shoulders and a ribbed hem.
    hoodie = [M((0.055, 0, 1.035), scale=(0.582, 0.646, 0.491)),
              M((-0.035, 0, 1.383), scale=(0.511, 0.608, 0.407)),
              M((0.025, 0, 0.823), scale=(0.587, 0.663, 0.22))]
    ball(RIB, body @ M((0.025, 0, 0.684), scale=(0.546, 0.616, 0.125)))
    if up < 0.95:
        blob(FLEECE, [M((-0.414, 0, 1.6), scale=(0.34, 0.588, 0.318)),
                      M((-0.562, 0, 1.409), (0, 21, 0), (0.19, 0.46, 0.33))],
             at=body @ M((0, 0, 1.64), scale=1 - up) @ M((0, 0, -1.64)))
    for s in (-1, 1):
        jig = motion * (0.068 if run else 0.046) * cos(4 * pi * (phase - 0.12) + 0.3 * s)
        hoodie += [M((0.34, s * 0.266, 1.48), scale=(0.277, 0.302, 0.266)),
                   M((0.516, s * 0.286, 1.407 + jig), (0, -16, 0), (0.288, 0.31, 0.276))]
        limb(RIB, [(-0.65, 0, 1.67), (-0.416, 0.46 * s, 1.771), (-0.09, 0.492 * s, 1.734),
                   (0.345, 0.255 * s, 1.704)], [0.118, 0.137, 0.114, 0.063], at=body, side=Vector((0, 0, 1)))
        cord = [(0.357, 0.238 * s, 1.735), (0.607, 0.21 * s, 1.719 + jig),
                (0.806, 0.19 * s, 1.583 + jig), (0.837, 0.176 * s + 0.036 * swing, 1.35 + jig + s * 0.046)]
        tube(CORD, [body @ Vector(p) for p in cord], 0.017)
        ball(RIB, body @ M(cord[-1], scale=(0.026, 0.026, 0.052)))
    blob(FLEECE, hoodie, 0.023, 13, at=body)
    ball(RIB, body @ M((0.536, 0, 0.927), scale=(0.122, 0.403, 0.184)))
    for s in (-1, 1):
        tube(FLEECE, [body @ Vector(p) for p in ((0.598, s * 0.181, 1.059),
                      (0.64, s * 0.269, 0.936), (0.567, s * 0.366, 0.852))], 0.019)
    cash(body, swing)
    ball(SKIN, body @ M((0.02, 0, 1.79), scale=(0.26, 0.28, 0.208)))
    yaw = 0 if storm else -13 + 8 * lift - 27 * grin + 31 * turn
    H = body @ M((0.05, 0, 2.206 + 0.016 * cos(2 * pi * meal) - 0.105 * up),
                 (3 * swing + 8 * grin, 9 * bite - 4 * grin - 22 * gulp + 3 * shake, yaw))
    head(H, bite, panic, dead, grin, cover or storm or dead, crying, gulp)
    hood(H, up)

    tray = Vector((1.012, 0.655, 1.18 + 0.035 * swing))
    near = Vector((0.37 - 0.215 * swing, -0.808, 1.076 + 0.09 * swing))
    far = tray - Vector((0.06, 0, 0.102))
    if cover:
        near, far = cleanup(act, body, H, near, far)
    elif storm or clip == "hood":
        near, far = [Vector((0.75, s * 0.19, 1.44 + 0.074 * s * shake)) for s in (-1, 1)]
    elif panic:
        near, far = [Vector((-0.17 + s * 0.48 * swing, s * 0.87, (2.12 if dead else 1.64) + s * 0.23 * swing)) for s in (-1, 1)]
    else:
        ball(RED, body @ M(tray, scale=(0.366, 0.366, 0.065)))
        # Pop the next order onto the tray as he sets off.
        refill = n == 2 and t >= 0.65
        for i in range(3 if refill else 3 - n):
            # Balance the third bagel upright on the two lying flat.
            tilt = 67 if i == 2 else 0
            pos = tray + Vector((0, 0, (0.153, 0.345, 0.711)[i]))
            scale = 0.935
            if refill:
                grow = ease((t - 0.65 - i * 0.083) / 0.16)
                pos.z -= 0.15 * (1 - grow)
                scale *= grow
            elif eat and i == 2 - n:
                pos = pos.lerp(Vector((0.746, -0.179, 1.967)), lift)
                pos.x += 0.19 * sin(lift * pi)
                tilt += (63 - tilt) * lift
                scale *= 1 - ease((t - 0.42) / 0.16)
                grip = pos + Vector((0, -0.19, -0.035))
                reach = ease(t / 0.17) - ease((t - 0.61) / 0.32)
                near = near.lerp(grip, reach)
                near.x += 0.37 * sin(reach * pi)
            if scale > 0.01:
                bagel(body @ M(pos, (tilt, 0, 47), scale))
    for s, hand in ((-1, near), (1, far)):
        if tug:
            hand = hand.lerp(body.inverted() @ (H @ Vector((-0.24 + 0.52 * up, s * 0.61, -0.37 + 0.78 * up))), tug)
        shoulder = Vector((-0.035, s * 0.475, 1.52))
        elbow = Vector((hand.x * 0.44 - (0.193 if s < 0 and not panic else 0.06), s * 0.814, hand.z * 0.57 + 0.355))
        if eat and s < 0:
            elbow.x += 0.438 * lift
            elbow.z += 0.15 * lift
        wrist = hand - (hand - elbow).normalized() * 0.154
        ball(FLEECE, body @ M(shoulder, scale=0.234))
        limb(FLEECE, [shoulder, shoulder.lerp(elbow, 0.54), elbow, elbow.lerp(wrist, 0.57), wrist],
             [0.234, 0.247, 0.212, 0.206, 0.143], at=body)
        ball(RIB, body @ M(wrist, scale=0.156))
        ball(SKIN, body @ M(hand, scale=(0.152, 0.123, 0.135)))
        ball(SKIN, body @ M(hand + Vector((0.05, -s * 0.076, 0.082)), scale=0.074))


render({"walk": 24, "stop": 8, "run": 16, "eat": 70, "cover": COVER, "hoodrun": 16, "hood": 16, "storm": STORM, "dead": 1, "bagel": 1}, build)
