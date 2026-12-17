# Keeps props (and small unreferenced landmarks) inside the frame (job 13). The camera path is computed from
# where the subject goes, after the props are placed, and a portrait frame (1080x1920) is narrow: a prop the
# director put 1.5 m beside the presenter can end up at the edge or outside. Once the camera path exists,
# every object is projected with the real camera at the talking part of the shot (from SPEAK_FROM of the
# shot to its end); one whose centre leaves the safe area (SAFE_U horizontally, SAFE_V vertically: the
# bottom ~15% is the subtitle band) is moved to the nearest ground spot that is inside it at every one of
# those frames, beside the presenter rather than in front of it, and not on top of a character or another
# object. The camera is never moved (its path also aims the turns toward the camera).
# Job 19: besides its centre, the whole width of the object (centre +- its radius on screen) must be in the frame.
#
# Pure math (tuples, no bpy / mathutils) so it can be tested without Blender; scenes/generic.py applies it.
import math

SAFE_U = (0.14, 0.86)       # a little inside the asked 10-90 %: the centre alone does not show the whole object
SAFE_V = (0.17, 0.95)
SPEAK_FROM = 0.45          # share of the shot after which the presenter talks (job 11: mostly the second half)
CHAR_RADIUS = 0.3          # ground footprint of a character (m)
CHAR_HALF_WIDTH = 0.3      # screen half width of a character (m), for "not hidden behind / not covering it"
MIN_SHARE = 0.75           # share of the talking-part views in which the centre must be in the safe area
FALLBACK_SHARE = 0.5
GAP = 0.15                 # free space between two objects (m)
EDGE = 0.02                # job 19: all of a big object (centre +- its screen radius) stays this far inside the frame


def fov_tans(lens, aspect):
    """tan(half fov) horizontally and vertically; the 36 mm sensor spans the longer image side (sensor_fit AUTO)."""
    if aspect >= 1:
        th = 18.0 / lens
        return th, th / aspect
    tv = 18.0 / lens
    return tv * aspect, tv


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _norm(a):
    ln = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) or 1.0
    return (a[0] / ln, a[1] / ln, a[2] / ln)


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def basis(cam, tgt):
    """Camera axes of a Track To (-Z toward the target, up Y): right, up, forward (no roll)."""
    f = _norm(_sub(tgt, cam))
    r = _cross(f, (0.0, 0.0, 1.0))
    if abs(r[0]) + abs(r[1]) < 1e-9:
        r = (1.0, 0.0, 0.0)
    r = _norm(r)
    return r, _cross(r, f), f


def project(cam, tgt, p, tans):
    """(u, v, depth): u 0..1 left to right, v 0..1 bottom to top; None behind the camera."""
    r, up, f = basis(cam, tgt)
    d = _sub(p, cam)
    z = _dot(d, f)
    if z <= 1e-6:
        return None
    return 0.5 + 0.5 * _dot(d, r) / (z * tans[0]), 0.5 + 0.5 * _dot(d, up) / (z * tans[1]), z


def view_ok(obj, view, tans, anchor=None, check_v=True):
    """0: the object's centre is in the safe area of this view (and not hidden behind the presenter's chest point
    `anchor`); 1: it is on screen but outside the safe area; 2: off screen / behind / too close to the lens."""
    cam, tgt = view
    pr = project(cam, tgt, (obj["x"], obj["y"], obj["z"]), tans)
    if pr is None:
        return 2
    u, v, z = pr
    if z < 0.8 + obj["radius"] or not 0.03 <= u <= 0.97:
        return 2
    ru = 0.5 * obj["radius"] / (z * tans[0])
    mu = min(0.12, 0.45 * ru)  # a big object keeps more of itself inside
    if not SAFE_U[0] + mu <= u <= SAFE_U[1] - mu:
        return 1
    # job 19: the centre alone is not enough for a big object (an open umbrella's canopy): its whole width must
    # be on screen, or its edge is cut off at the side of the narrow portrait frame
    if u - ru < EDGE or u + ru > 1 - EDGE:
        return 1
    if check_v and not SAFE_V[0] <= v <= SAFE_V[1]:
        return 1
    if anchor is not None:
        pa = project(cam, tgt, anchor, tans)
        # the centre must not be hidden behind the presenter (a partial overlap is fine)
        if pa is not None and abs(u - pa[0]) < 0.25 * ru + 0.5 * CHAR_HALF_WIDTH / (pa[2] * tans[0]):
            return 1
    return 0


def visible(obj, views, tans, anchors=(), check_v=True, share=MIN_SHARE):
    """True when the object's centre stays on screen in every view and in the safe area in at least MIN_SHARE
    of them (a moving camera sweeps the background across the narrow portrait frame). obj: {x, y, z (centre
    height, world), radius}; views: [(cam, tgt)]; anchors: per view the presenter's chest point (or None)."""
    good = 0
    for i, view in enumerate(views):
        r = view_ok(obj, view, tans, anchors[i] if i < len(anchors) else None, check_v)
        if r == 2:
            return False
        good += r == 0
    return good >= share * len(views) - 1e-9


def _clear(x, y, radius, people, obstacles):
    for px, py in people:
        if math.hypot(x - px, y - py) < radius + CHAR_RADIUS + GAP:
            return False
    for ox, oy, orad in obstacles:
        if math.hypot(x - ox, y - oy) < radius + orad + GAP:
            return False
    return True


def find_spot(obj, views, tans, anchor, people=(), obstacles=(), allowed=None, lateral_only=False,
              check_v=True, z_at=None, anchors=()):
    """Nearest ground spot (x, y) for obj that passes visible() and keeps clear of people / obstacles, or None.
    Candidates lie on a grid aligned with the camera: around the presenter (`anchor`, beside / behind it is
    preferred: spots in front of it cost extra) and, for background objects (lateral_only), sideways at the
    object's own depth. z_at(x, y) gives the object's centre height at a new spot (terrain)."""
    cam, tgt = views[len(views) // 2]
    fx, fy = tgt[0] - cam[0], tgt[1] - cam[1]
    ln = math.hypot(fx, fy) or 1.0
    fx, fy = fx / ln, fy / ln
    rx, ry = fy, -fx
    ox, oy = obj["x"], obj["y"]
    cands = []
    for k in range(-60, 61):
        l = 0.25 * k
        cands.append((ox + rx * l, oy + ry * l, 0.0))
    if not lateral_only:
        ax, ay = anchor
        for i in range(-16, 17):
            for j in range(-4, 21):
                l, dd = 0.25 * i, 0.25 * j
                cands.append((ax + rx * l + fx * dd, ay + ry * l + fy * dd, 0.6 if dd < 0 else 0.0))
    for share in (MIN_SHARE, FALLBACK_SHARE):  # an orbiting camera sweeps everything: settle for less then
        best = _best(obj, cands, views, tans, people, obstacles, allowed, check_v, z_at, anchors, share)
        if best is not None:
            return best
    return None


def _best(obj, cands, views, tans, people, obstacles, allowed, check_v, z_at, anchors, share):
    ox, oy = obj["x"], obj["y"]
    best = None
    for x, y, extra in cands:
        cost = math.hypot(x - ox, y - oy) + extra
        if best is not None and cost >= best[0]:
            continue
        if allowed is not None and not allowed(x, y):
            continue
        if not _clear(x, y, obj["radius"], people, obstacles):
            continue
        o = dict(obj, x=x, y=y, z=z_at(x, y) if z_at else obj["z"])
        if not visible(o, views, tans, anchors, check_v, share):
            continue
        best = (cost, x, y)
    return None if best is None else (best[1], best[2])
