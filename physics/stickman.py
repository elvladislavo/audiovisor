"""stickman.py — the elvladislavo MC (motion/stickman-moto/stickman.js) rebuilt as a Newton ragdoll.

Same 11-joint rig, same pivots, same proportions as the three.js model, so a Newton simulation can be
played back 1:1 on the toon model (see sim_stairs.py and motion/stickman-newton/scene.js).

    builder = newton.ModelBuilder(up_axis=newton.Axis.Y)      # three.js convention: Y up, facing +Z
    man = add_stickman(builder, pos=(0, 0, 0), yaw=0.0, costume="website")
    ...
    man.bodies["kneeL"]  -> body index;  man.joints -> joint indices;  man.costume -> colour palette

Body frames = joint frames of the three.js rig: each body's origin sits on its joint pivot and its
rotation is identity in the rest pose (standing, arms down). Collision shapes are offset inside.
Units: metres, kg. Height ~2.0 m including hair; feet at y = 0.
"""
from dataclasses import dataclass, field
import math
import warp as wp
import newton

JOINTS = ["hips", "spine", "head", "shoulderL", "shoulderR", "elbowL", "elbowR",
          "hipL", "hipR", "kneeL", "kneeR"]
BUILD_ORDER = ["hips", "spine", "head", "shoulderL", "elbowL", "shoulderR", "elbowR",
               "hipL", "kneeL", "hipR", "kneeR"]          # depth-first, as MuJoCo wants
PARENT = {"spine": "hips", "head": "spine", "shoulderL": "spine", "shoulderR": "spine",
          "elbowL": "shoulderL", "elbowR": "shoulderR", "hipL": "hips", "hipR": "hips",
          "kneeL": "hipL", "kneeR": "hipR"}

# Pivot of each joint relative to its parent joint (exactly the joint(...) offsets in stickman.js).
def _offsets():
    o = {"hips": (0.0, 0.95, 0.0), "spine": (0.0, 0.05, 0.0), "head": (0.0, 0.53, 0.0)}
    for side, sx in (("L", 1.0), ("R", -1.0)):
        o["shoulder" + side] = (sx * 0.15, 0.43, 0.0)
        o["elbow" + side] = (0.0, -0.30, 0.0)
        o["hip" + side] = (sx * 0.075, -0.03, 0.0)
        o["knee" + side] = (0.0, -0.44, 0.0)
    return o
OFFSET = _offsets()

# Costume palettes (sRGB 0..1) — base = stickman.js, website = stickman-website/costume.js.
def _hex(h): return ((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255)
COSTUMES = {
    "base": dict(skin=_hex(0xf1d0b2), blazer=_hex(0x1b1a1f), trousers=_hex(0x141418), shirt=_hex(0xdfe9f7),
                 tie=_hex(0xc0141f), hair=_hex(0x4b2a16), belt=_hex(0x111114), buckle=_hex(0xc9ccd2),
                 shoe=_hex(0xb3141f), sole=_hex(0x2a0a0c)),
    "website": dict(skin=_hex(0xf1d0b2), blazer=_hex(0x1b1a1f), trousers=_hex(0x141418), shirt=_hex(0xf3e6f1),
                    tie=_hex(0xc8141e), hair=_hex(0x4b2a16), belt=_hex(0x111114), buckle=_hex(0xd8aa3e),
                    shoe=_hex(0xc4141f), sole=_hex(0x2a0a0c)),
}
COSTUMES["summit"] = COSTUMES["website"]          # stickman-summit/costume.js is a symlink to the website one

# Angular limits in radians, per joint, as (lo, hi) for local X, Y, Z (three.js Euler axes).
# Signs follow motion/README.md: hip x<0 = leg forward, knee x>0 bends, shoulder x<0 = arm forward/up,
# shoulder z>0 (L) / z<0 (R) = arm outward, elbow x<0 bends forward.
def _limits():
    L = {"spine": [(-0.35, 0.9), (-0.6, 0.6), (-0.4, 0.4)],
         "head": [(-0.6, 0.7), (-1.1, 1.1), (-0.45, 0.45)]}
    for side, sx in (("L", 1.0), ("R", -1.0)):
        out = (-0.3, 2.6) if sx > 0 else (-2.6, 0.3)
        L["shoulder" + side] = [(-3.0, 0.9), (-1.2, 1.2), out]
        L["elbow" + side] = [(-2.5, 0.0)]                      # hinge about X
        L["hip" + side] = [(-2.0, 0.55), (-0.6, 0.6), (-0.3, 0.9) if sx > 0 else (-0.9, 0.3)]
        L["knee" + side] = [(0.0, 2.4)]                        # hinge about X
    return L
LIMITS = _limits()


@dataclass
class Stickman:
    bodies: dict = field(default_factory=dict)     # joint name -> body index
    joints: dict = field(default_factory=dict)     # joint name -> joint index
    costume: dict = field(default_factory=dict)
    costume_name: str = "base"


def _yrot(yaw):
    return wp.quat_from_axis_angle(wp.vec3(0.0, 1.0, 0.0), yaw)


def add_stickman(builder: newton.ModelBuilder, pos=(0.0, 0.0, 0.0), yaw=0.0, costume="base",
                 tone=8.0, tone_damping=0.6, density=985.0, self_collision=True) -> Stickman:
    """Add one character. `pos` = feet position (three.js `system.position`), `yaw` about +Y.

    tone / tone_damping: passive PD that pulls every joint towards the rest pose (N·m/rad). 0 = limp ragdoll.
    """
    if builder.up_axis != newton.Axis.Y:
        raise ValueError("build with newton.ModelBuilder(up_axis=newton.Axis.Y) to match three.js coordinates")
    pal = COSTUMES[costume]
    man = Stickman(costume=pal, costume_name=costume)
    root_q = _yrot(yaw)
    root_p = wp.vec3(*pos)

    # world pivot of each joint in the rest pose
    world = {}
    for name in JOINTS:
        par = PARENT.get(name)
        off = wp.vec3(*OFFSET[name])
        world[name] = (root_p + wp.quat_rotate(root_q, off)) if par is None else world[par] + wp.quat_rotate(root_q, off)

    cfg = newton.ModelBuilder.ShapeConfig(density=density, mu=0.8, restitution=0.0)
    Ry = wp.quat_from_axis_angle(wp.vec3(1.0, 0.0, 0.0), -math.pi / 2)   # capsule Z -> Y
    Rx = wp.quat_from_axis_angle(wp.vec3(0.0, 1.0, 0.0), math.pi / 2)    # capsule Z -> X
    T = lambda p, q=None: wp.transform(wp.vec3(*p), q if q is not None else wp.quat_identity())

    def cap_y(b, r, length, y, col, x=0.0, z=0.0):      # three CapsuleGeometry(r, length) at local (x,y,z)
        return builder.add_shape_capsule(b, xform=T((x, y, z), Ry), radius=r, half_height=length / 2, cfg=cfg, color=col)

    shapes = {}
    for name in BUILD_ORDER:
        b = builder.add_link(xform=wp.transform(world[name], root_q), label=f"stickman/{name}")
        man.bodies[name] = b
        s = shapes.setdefault(name, [])
        if name == "hips":       # trousers seat (capsule lying along X, scaled 1.45 wide) + belt
            s.append(builder.add_shape_capsule(b, xform=T((0, -0.01, 0), Rx), radius=0.08, half_height=0.06, cfg=cfg, color=pal["trousers"]))
            s.append(builder.add_shape_box(b, xform=T((0, 0.055, 0)), hx=0.12, hy=0.018, hz=0.08, cfg=cfg, color=pal["belt"]))
        elif name == "spine":    # blazer torso (squashed capsule -> box), slimmer than the arms' reach
            s.append(builder.add_shape_box(b, xform=T((0, 0.26, 0)), hx=0.12, hy=0.22, hz=0.08, cfg=cfg, color=pal["blazer"]))
        elif name == "head":     # skull + the curly hair volume
            s.append(builder.add_shape_sphere(b, xform=T((0, 0.15, 0)), radius=0.15, cfg=cfg, color=pal["skin"]))
            s.append(builder.add_shape_sphere(b, xform=T((0, 0.24, -0.02)), radius=0.15, cfg=cfg, color=pal["hair"]))
        elif name.startswith("shoulder"):
            s.append(cap_y(b, 0.04, 0.24, -0.15, pal["blazer"]))
        elif name.startswith("elbow"):
            s.append(cap_y(b, 0.036, 0.2, -0.12, pal["blazer"]))
            s.append(builder.add_shape_sphere(b, xform=T((0, -0.29, 0)), radius=0.04, cfg=cfg, color=pal["skin"]))
        elif name.startswith("hip"):
            s.append(cap_y(b, 0.046, 0.36, -0.22, pal["trousers"]))
        elif name.startswith("knee"):
            s.append(cap_y(b, 0.043, 0.30, -0.19, pal["trousers"]))
            s.append(builder.add_shape_box(b, xform=T((0, -0.43, 0.05)), hx=0.05, hy=0.045, hz=0.135, cfg=cfg, color=pal["shoe"]))

        par = PARENT.get(name)
        if par is None:
            man.joints[name] = builder.add_joint_free(b, label=f"stickman/{name}")
            continue
        px = T(OFFSET[name])                         # pivot in parent body frame (rest rotations are identity)
        lim = LIMITS[name]
        kw = dict(parent_xform=px, child_xform=wp.transform_identity(), label=f"stickman/{name}")
        if len(lim) == 1:                            # elbow / knee hinge about local X
            man.joints[name] = builder.add_joint_revolute(man.bodies[par], b, axis=newton.Axis.X,
                limit_lower=lim[0][0], limit_upper=lim[0][1], target_ke=tone, target_kd=tone_damping, target_pos=0.0, **kw)
        else:                                        # 3-axis rotation, Euler order X, Y, Z like three.js
            axes = [newton.ModelBuilder.JointDofConfig(axis=ax, limit_lower=lo, limit_upper=hi,
                                                       target_ke=tone, target_kd=tone_damping, target_pos=0.0)
                    for ax, (lo, hi) in zip((newton.Axis.X, newton.Axis.Y, newton.Axis.Z), lim)]
            man.joints[name] = builder.add_joint_d6(man.bodies[par], b, angular_axes=axes, **kw)

    builder.add_articulation([man.joints[n] for n in BUILD_ORDER], label="stickman")

    # Arms hang right next to the torso / seat in the rest pose: let them pass instead of starting in contact.
    all_shapes = [x for v in shapes.values() for x in v]
    for arm in ("shoulderL", "shoulderR", "elbowL", "elbowR"):
        for other in ("spine", "hips"):
            for a in shapes[arm]:
                for o in shapes[other]:
                    builder.add_shape_collision_filter_pair(a, o)
    if not self_collision:
        for i, a in enumerate(all_shapes):
            for o in all_shapes[i + 1:]:
                builder.add_shape_collision_filter_pair(a, o)
    return man
