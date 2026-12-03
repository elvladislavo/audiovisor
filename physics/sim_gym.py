"""sim_gym.py — the locker-room girl works out in a gym, simulated in Newton.

    python physics/sim_gym.py            # → motion/girl-gym-lowpoly/gym-sim.json (~1 min on 4 CPU cores)

Her body is the low-poly figure from motion/girl-lockers-lowpoly (same 11 joints, pivots and part sizes), built as
Newton links. Nothing is keyframed on the body itself: every joint is a motor (PD) chasing a target pose, and gravity,
momentum, ground contact and two huge 12 kg dumbbells do the rest.

- Motors: per joint stiffness/damping scaled to the load they carry (knees and hips hold the whole body).
- Balance: a person balances with the ankles and constant tiny corrections; this ragdoll has no ankles, so a
  "balance assist" holds the pelvis upright and over the feet. It never lifts her: the vertical assist only
  softens and is switched off for the backflip.
- Backflip: legs and arm swing throw her up; during the push-off (feet still on the floor) a backward torque on the
  pelvis helps start the spin. In the air there is no assist at all: tucking makes her spin faster (angular momentum is
  conserved), opening out slows her for the landing. A small state machine switches tuck → open → land from the
  simulated rotation and foot contact. She lands at about 340°, knees absorbing the rest, and the assist comes back.
- Grip: each dumbbell hangs on a stiff spring to the hand (force and the opposite force on the forearm, so the
  weight really loads the arm). Letting go = switching the spring off; then the dumbbells fall, bounce and roll.
- Timeline (10 s): stand → 2 squats with the dumbbells at her sides → curl → 2 overhead presses → lower and drop the dumbbells →
  shake out → backflip → victory pose.
"""
import json, math, os, sys
import numpy as np
import warp as wp
import newton

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
OUT = os.environ.get("GYM_OUT") or os.path.join(ROOT, "motion", "girl-gym-lowpoly", "gym-sim.json")
FPS, SUB, DUR = 30, 20, 10.0
dt = 1.0 / (FPS * SUB)

# ── her rig (motion/girl-lockers-lowpoly/scene.js): pivots relative to the parent joint, feet on y = 0 ──
JN = ["hips", "torso", "head", "shoulderL", "elbowL", "shoulderR", "elbowR", "hipL", "kneeL", "hipR", "kneeR"]   # depth-first
PARENT = {"torso": "hips", "head": "torso", "shoulderL": "torso", "shoulderR": "torso", "elbowL": "shoulderL",
          "elbowR": "shoulderR", "hipL": "hips", "hipR": "hips", "kneeL": "hipL", "kneeR": "hipR"}
OFF = {"hips": (0, 0.86, 0), "torso": (0, 0.12, 0), "head": (0, 0.44, 0), "shoulderL": (0.15, 0.39, 0), "shoulderR": (-0.15, 0.39, 0),
       "elbowL": (0, -0.28, 0), "elbowR": (0, -0.28, 0), "hipL": (0.095, 0, 0), "hipR": (-0.095, 0, 0), "kneeL": (0, -0.4, 0), "kneeR": (0, -0.4, 0)}
# boxes (centre, half size) and one sphere, as in the model
SHAPES = {"hips": [("box", (0, 0.07, 0), (0.15, 0.1, 0.1))], "torso": [("box", (0, 0.21, 0), (0.15, 0.21, 0.09))],
          "head": [("sphere", (0.0, 0.14, 0.0), 0.16)]}   # head sphere includes the fur hat
for s in "LR":
    SHAPES["shoulder" + s] = [("box", (0, -0.14, 0), (0.0375, 0.14, 0.04))]
    SHAPES["elbow" + s] = [("box", (0, -0.125, 0), (0.0325, 0.125, 0.035)), ("box", (0, -0.29, 0.01), (0.03, 0.045, 0.0225))]
    SHAPES["hip" + s] = [("box", (0, -0.2, 0), (0.065, 0.2, 0.075))]
    SHAPES["knee" + s] = [("box", (0, -0.19, 0), (0.055, 0.19, 0.06)), ("box", (0, -0.42, 0.05), (0.05, 0.04, 0.11))]
HINGE = {"elbowL", "elbowR", "kneeL", "kneeR"}
LIM = {"torso": [(-0.5, 1.2), (-0.6, 0.6), (-0.4, 0.4)], "head": [(-0.8, 0.8), (-1.0, 1.0), (-0.5, 0.5)],
       "shoulderL": [(-3.1, 1.2), (-1.2, 1.2), (-0.3, 2.6)], "shoulderR": [(-3.1, 1.2), (-1.2, 1.2), (-2.6, 0.3)],
       "hipL": [(-2.2, 0.6), (-0.6, 0.6), (-0.3, 0.9)], "hipR": [(-2.2, 0.6), (-0.6, 0.6), (-0.9, 0.3)],
       "elbowL": [(-2.6, 0.0)], "elbowR": [(-2.6, 0.0)], "kneeL": [(0.0, 2.5)], "kneeR": [(0.0, 2.5)]}
KE = {"torso": 900, "head": 60, "shoulderL": 520, "shoulderR": 520, "elbowL": 360, "elbowR": 360,
      "hipL": 3600, "hipR": 3600, "kneeL": 3600, "kneeR": 3600}
KD_RATIO = 0.06                                     # kd = ke × this (≈ critically damped for these limbs)
KD_LEGS = float(os.environ.get("GYM_KDL", 0.02))   # legs: less damping, or it brakes the fast extension of the jump

# ── the workout: target poses (three.js Euler XYZ per joint; hips = pelvis tilt) and the timeline ──
def P(**k): return k
STAND = P(hips=0.0, torso=[0.02, 0, 0], head=[0.0, 0, 0], shoulderL=[0.02, 0, 0.32], shoulderR=[0.02, 0, -0.32], elbowL=-0.15, elbowR=-0.15,
          hipL=[0, 0, 0.02], hipR=[0, 0, -0.02], kneeL=0.02, kneeR=0.02)
RACK = {**STAND, "shoulderL": [-0.3, 0, 0.18], "shoulderR": [-0.3, 0, -0.18], "elbowL": -2.25, "elbowR": -2.25}
SQUAT = {**RACK, "hips": 0.38, "torso": [0.22, 0, 0], "head": [-0.4, 0, 0], "hipL": [-1.65, 0, 0.12], "hipR": [-1.65, 0, -0.12],
         "kneeL": 1.4, "kneeR": 1.4}
TOP = {**STAND, "torso": [-0.06, 0, 0], "head": [-0.15, 0, 0], "shoulderL": [-2.85, 0, 0.3], "shoulderR": [-2.85, 0, -0.3], "elbowL": -0.12, "elbowR": -0.12}
OUT_ = {**STAND, "shoulderL": [-0.05, 0, 0.38], "shoulderR": [-0.05, 0, -0.38], "elbowL": -0.1, "elbowR": -0.1, "head": [0.25, 0, 0]}
DIP = {**STAND, "hips": 0.35, "torso": [0.35, 0, 0], "head": [-0.3, 0, 0], "hipL": [-1.45, 0, 0.05], "hipR": [-1.45, 0, -0.05],
       "kneeL": 1.3, "kneeR": 1.3, "shoulderL": [0.75, 0, 0.1], "shoulderR": [0.75, 0, -0.1], "elbowL": -0.2, "elbowR": -0.2}
UP = {**STAND, "hips": -0.05, "torso": [-0.05, 0, 0], "head": [-0.2, 0, 0], "hipL": [0.05, 0, 0.05], "hipR": [0.05, 0, -0.05], "kneeL": 0.0, "kneeR": 0.0,
      "shoulderL": [-2.9, 0, 0.4], "shoulderR": [-2.9, 0, -0.4], "elbowL": -0.1, "elbowR": -0.1}
LAND = {**DIP, "hips": 0.25, "hipL": [-0.95, 0, 0.1], "hipR": [-0.95, 0, -0.1], "kneeL": 0.9, "kneeR": 0.9,
        "shoulderL": [-2.3, 0, 0.8], "shoulderR": [-2.3, 0, -0.8], "elbowL": -0.15, "elbowR": -0.15}
WIN = {**STAND, "head": [-0.25, 0.1, 0], "torso": [-0.08, 0, 0], "shoulderL": [-2.7, 0, 0.55], "shoulderR": [-2.7, 0, -0.55], "elbowL": -0.25, "elbowR": -0.25}
SIDE_SQ = {**SQUAT, "shoulderL": [-0.6, 0, 0.32], "shoulderR": [-0.6, 0, -0.32], "elbowL": -0.15, "elbowR": -0.15, "head": [-0.5, 0, 0]}
KEYS = [(0, STAND), (1.0, STAND),
        (1.75, SIDE_SQ), (1.9, SIDE_SQ), (2.6, STAND), (2.7, STAND), (3.45, SIDE_SQ), (3.6, SIDE_SQ), (4.3, STAND), (4.8, RACK), (5.0, RACK),
        (5.4, TOP), (5.55, TOP), (5.95, RACK), (6.35, TOP), (6.5, TOP), (6.9, RACK), (7.3, OUT_), (7.45, OUT_),
        (7.75, STAND), (8.05, DIP), (99, DIP)]
RELEASE = 7.35                 # she lets go of the dumbbells
# ── the backflip: from T_FLIP the timeline hands over to a small state machine driven by what the body does ──
T_FLIP, PUSH, SPIN = 8.12, 0.2, 420.0
PUSH, SPIN = (float(os.environ.get(k, d)) for k, d in (("GYM_PUSH", PUSH), ("GYM_SPIN", SPIN)))   # tuning sweeps
FLIP_UP = {**STAND, "hips": -0.2, "torso": [-0.35, 0, 0], "head": [-0.5, 0, 0], "hipL": [0.15, 0, 0.05], "hipR": [0.15, 0, -0.05],
           "kneeL": 0.0, "kneeR": 0.0, "shoulderL": [-3.0, 0, 0.2], "shoulderR": [-3.0, 0, -0.2], "elbowL": -0.1, "elbowR": -0.1}
TUCK = {**STAND, "torso": [0.55, 0, 0], "head": [0.4, 0, 0], "hipL": [-2.1, 0, 0.12], "hipR": [-2.1, 0, -0.12], "kneeL": 2.3, "kneeR": 2.3,
        "shoulderL": [-1.0, 0, 0.2], "shoulderR": [-1.0, 0, -0.2], "elbowL": -1.6, "elbowR": -1.6}
OPEN = {**STAND, "torso": [0.2, 0, 0], "head": [0.1, 0, 0], "hipL": [-0.7, 0, 0.08], "hipR": [-0.7, 0, -0.08], "kneeL": 0.7, "kneeR": 0.7,
        "shoulderL": [-1.6, 0, 0.5], "shoulderR": [-1.6, 0, -0.5], "elbowL": -0.2, "elbowR": -0.2}
OPEN_AT = -4.9                 # pelvis rotation [rad] where she opens out of the tuck to spot the floor
flip = {"phase": "pre", "theta": 0.0, "t_land": None, "dz": 0.0, "dx": 0.0, "peak": 0.0}



def pose_at(t):
    i = 0
    while i < len(KEYS) - 2 and t >= KEYS[i + 1][0]: i += 1
    (t0, A), (t1, B) = KEYS[i], KEYS[i + 1]
    k = min(1.0, max(0.0, (t - t0) / (t1 - t0))); k = 0.5 - 0.5 * math.cos(math.pi * k)
    out = {}
    for j in A:
        a, b = np.atleast_1d(A[j]).astype(float), np.atleast_1d(B[j]).astype(float)
        out[j] = a + (b - a) * k
    if 7.45 < t < 8.2:                                        # shake the arms out
        w = math.sin(math.pi * (t - 7.45) / 0.75) * 0.35 * math.sin(t * 22)
        out["shoulderL"] = out["shoulderL"] + [w, 0, 0]; out["shoulderR"] = out["shoulderR"] + [-w, 0, 0]
    return out


def rx(a, v): c, s = math.cos(a), math.sin(a); return np.array([v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c])


def pelvis_ref(p):
    """Where the pelvis has to be for both soles to sit flat at their spots (sagittal FK, feet at z = 0.05)."""
    ys, zs = [], []
    for s in "LR":
        a, b, c = p["hips"][0], p["hip" + s][0], p["knee" + s][0]
        sole = rx(a + b, [0, -0.4, 0]) + rx(a + b + c, [0, -0.46, 0.05])
        ys.append(-sole[1]); zs.append(0.05 - sole[2])
    return float(np.mean(zs)), float(min(ys))


# ── build ──
b = newton.ModelBuilder(up_axis=newton.Axis.Y, gravity=(0.0, -9.81, 0.0))
b.add_shape_box(-1, xform=wp.transform(wp.vec3(0, -0.5, 0), wp.quat_identity()), hx=20, hy=0.5, hz=20,
                cfg=newton.ModelBuilder.ShapeConfig(mu=1.0, restitution=0.0))
cfg = newton.ModelBuilder.ShapeConfig(density=850.0, mu=1.0, restitution=0.0)
HEADCFG = newton.ModelBuilder.ShapeConfig(density=300.0, mu=1.0, restitution=0.0)   # head + fluffy hat: ~5 kg, not 15
world, body, joint, shapes = {}, {}, {}, []
for n in JN:
    world[n] = np.array(OFF[n], float) + (world[PARENT[n]] if n in PARENT else 0)
    body[n] = b.add_link(xform=wp.transform(wp.vec3(*world[n]), wp.quat_identity()), label=f"girl/{n}")
    for kind, c, h in SHAPES[n]:
        T = wp.transform(wp.vec3(*c), wp.quat_identity())
        shapes.append(b.add_shape_box(body[n], xform=T, hx=h[0], hy=h[1], hz=h[2], cfg=cfg) if kind == "box"
                      else b.add_shape_sphere(body[n], xform=T, radius=h, cfg=HEADCFG))
    if n == "hips":
        joint[n] = b.add_joint_free(body[n], label="girl/hips"); continue
    kd = KE[n] * (KD_LEGS if n[:3] in ("hip", "kne") else KD_RATIO)
    kw = dict(parent_xform=wp.transform(wp.vec3(*OFF[n]), wp.quat_identity()), child_xform=wp.transform_identity(), label=f"girl/{n}")
    if n in HINGE:
        joint[n] = b.add_joint_revolute(body[PARENT[n]], body[n], axis=newton.Axis.X, limit_lower=LIM[n][0][0], limit_upper=LIM[n][0][1],
                                        target_ke=KE[n], target_kd=kd, target_pos=0.0, armature=0.02, **kw)
    else:
        axes = [newton.ModelBuilder.JointDofConfig(axis=ax, limit_lower=lo, limit_upper=hi, target_ke=KE[n], target_kd=kd, target_pos=0.0, armature=0.02)
                for ax, (lo, hi) in zip((newton.Axis.X, newton.Axis.Y, newton.Axis.Z), LIM[n])]
        joint[n] = b.add_joint_d6(body[PARENT[n]], body[n], angular_axes=axes, **kw)
b.add_articulation([joint[n] for n in JN], label="girl")
for i in range(len(shapes)):                                   # no self-collision: the motors keep her limbs apart
    for k in range(i + 1, len(shapes)): b.add_shape_collision_filter_pair(shapes[i], shapes[k])

# dumbbells: 4 kg each, bar along the forearm's z, gripped at the hand
GRIP = np.array([0.0, -0.295, 0.01])
dcfg = newton.ModelBuilder.ShapeConfig(density=1070.0, mu=0.6, restitution=0.2)   # cartoon-huge, 12 kg
bells = []
for s in "LR":
    p = world["elbow" + s] + GRIP
    d = b.add_body(xform=wp.transform(wp.vec3(*p), wp.quat_identity()), label=f"dumbbell{s}")
    sh = [b.add_shape_box(d, xform=wp.transform(wp.vec3(0, 0, 0), wp.quat_identity()), hx=0.02, hy=0.02, hz=0.13, cfg=dcfg)]
    for z in (-0.17, 0.17):
        sh.append(b.add_shape_box(d, xform=wp.transform(wp.vec3(0, 0, z), wp.quat_identity()), hx=0.13, hy=0.13, hz=0.04, cfg=dcfg))
    for x in sh:
        for y in shapes: b.add_shape_collision_filter_pair(x, y)
    bells.append(d)

model = b.finalize()
mass = model.body_mass.numpy()
print(f"model: {model.body_count} bodies, {model.joint_dof_count} dofs, her mass {sum(mass[body[n]] for n in JN):.1f} kg, "
      f"dumbbells {mass[bells[0]]:.2f} kg each")
s0, s1, ctrl = model.state(), model.state(), model.control()
newton.eval_fk(model, s0.joint_q, s0.joint_qd, s0)
solver = newton.solvers.SolverMuJoCo(model, njmax=800, nconmax=300, iterations=50, ls_iterations=25)
pipe = newton.CollisionPipeline(model); contacts = pipe.contacts()

tq_start = model.joint_target_q_start.numpy()
com = model.body_com.numpy()
H, EL, ER = body["hips"], body["elbowL"], body["elbowR"]
M_ALL = sum(mass[body[n]] for n in JN)


def qrot(q, v):
    x, y, z, w = q; u = np.array([x, y, z]); v = np.asarray(v, float)
    return v + 2 * w * np.cross(u, v) + 2 * np.cross(u, np.cross(u, v))


def rotvec(q_to, q_from):                                       # world rotation vector taking q_from to q_to
    x1, y1, z1, w1 = q_to; x2, y2, z2, w2 = -q_from[0], -q_from[1], -q_from[2], q_from[3]
    e = np.array([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                  w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])
    if e[3] < 0: e = -e
    s = np.linalg.norm(e[:3]); return np.zeros(3) if s < 1e-9 else e[:3] / s * 2 * math.atan2(s, e[3])


def set_targets(p):
    tq = ctrl.joint_target_q.numpy()
    for n in JN[1:]:
        v = np.atleast_1d(p[n]); i = tq_start[joint[n]]; tq[i:i + len(v)] = v
    ctrl.joint_target_q.assign(tq)



def blend(A, B, k):
    k = 0.5 - 0.5 * math.cos(math.pi * min(1.0, max(0.0, k)))
    return {j: np.atleast_1d(A[j]).astype(float) + (np.atleast_1d(B[j]).astype(float) - np.atleast_1d(A[j]).astype(float)) * k for j in A}


def soles(q):
    return [q[body["knee" + s], :3] + qrot(q[body["knee" + s], 3:], [0, -0.46, 0.05]) for s in "LR"]


def control(t):
    """Target pose for time t; advances the flip state machine from the simulated body."""
    if t < T_FLIP: return pose_at(t)
    ph = flip["phase"]
    if ph == "pre": flip["phase"] = ph = "push"
    if ph == "push":
        if t >= T_FLIP + PUSH: flip["phase"] = ph = "tuck"
        else: return blend(DIP, FLIP_UP, (t - T_FLIP) / 0.08)
    if ph == "tuck":
        if flip["theta"] <= OPEN_AT: flip["phase"] = ph = "open"
        else: return blend(FLIP_UP, TUCK, (t - T_FLIP - PUSH) / 0.12)
    if ph == "open":
        q = s0.body_q.numpy(); ss = soles(q)
        if (min(x[1] for x in ss) < 0.04 and flip["theta"] < -5.3) or t - flip.setdefault("t_open", t) > 0.4:
            flip["phase"] = ph = "landed"; flip["t_land"] = t
            flip["dz"] = float(np.mean([x[2] for x in ss])) - 0.05; flip["dx"] = float(np.mean([x[0] for x in ss]))
        else: return OPEN
    k = t - flip["t_land"]
    return blend(LAND, WIN, (k - 0.25) / 0.5) if k > 0.25 else blend(OPEN, LAND, k / 0.15)


def apply_forces(t, p):
    q, qd = s0.body_q.numpy(), s0.body_qd.numpy()
    f = np.zeros((model.body_count, 6), np.float32)
    pos, vel, om = q[H, :3], qd[H, :3], qd[H, 3:]
    ph = flip["phase"]
    if ph in ("pre", "landed"):
        # balance assist on the pelvis: upright (reference tilt) and over the feet; after the flip, over where she landed
        zr, yr = pelvis_ref(p); zr += flip["dz"]; xr = flip["dx"]
        ramp = 1.0 if ph == "pre" else min(1.0, (t - flip["t_land"]) / 0.35)
        qref = np.array([math.sin(p["hips"][0] / 2), 0, 0, math.cos(p["hips"][0] / 2)])
        f[H, 3:] = ramp * (900 * rotvec(qref, q[H, 3:])) - 90 * om
        f[H, 0] = ramp * 2500 * (xr - pos[0]) - 400 * vel[0]
        f[H, 2] = ramp * 2500 * (zr - pos[2]) - 400 * vel[2]
        f[H, 1] = ramp * 3000 * (yr - pos[1]) - 350 * vel[1]
    elif ph == "push":
        # push-off: feet on the floor, legs extending; the spin she gets from the floor is helped here, and only here
        f[H, 3] = -SPIN; f[H, 4:] = -40 * om[1:]
        f[H, 0] = -600 * vel[0]; f[H, 2] = -1400 * min(vel[2], 0.0)   # feet planted: no sliding back yet
    # tuck / open: no assist at all — free flight, the spin is whatever angular momentum she left the floor with
    # grip springs
    if t < RELEASE:
        for e, d in ((EL, bells[0]), (ER, bells[1])):
            ce = q[e, :3] + qrot(q[e, 3:], com[e]); g = q[e, :3] + qrot(q[e, 3:], GRIP)
            vg = qd[e, :3] + np.cross(qd[e, 3:], g - ce)
            F = 9000 * (g - q[d, :3]) + 450 * (vg - qd[d, :3])
            Tq = 160 * rotvec(q[e, 3:], q[d, 3:]) + 5 * (qd[e, 3:] - qd[d, 3:])
            f[d, :3] += F; f[d, 3:] += Tq
            f[e, :3] -= F; f[e, 3:] += np.cross(g - ce, -F) - Tq
    s0.body_f.assign(f)


order = JN + ["dumbbellL", "dumbbellR"]; idx = [body[n] for n in JN] + bells
frames = []
def rec(): frames.append(np.round(s0.body_q.numpy()[idx], 5).tolist())
rec()
for k in range(int(DUR * FPS)):
    for sub in range(SUB):
        t = (k * SUB + sub) * dt
        p = control(t); set_targets(p)
        s0.clear_forces(); apply_forces(t, p)
        pipe.collide(s0, contacts); solver.step(s0, s1, ctrl, contacts, dt); s0, s1 = s1, s0
        if flip["phase"] in ("push", "tuck", "open"): flip["theta"] += float(s0.body_qd.numpy()[H, 3]) * dt
    rec()
    q = s0.body_q.numpy()
    if np.isnan(q).any(): sys.exit(f"blew up at frame {k}")
    if flip["phase"] in ("tuck", "open"): flip["peak"] = max(flip["peak"], q[H, 1])
    if 8.0 <= t <= 9.5 or k % 15 == 0:
        if t >= 8.0: print(f"    {flip['phase']:6s} theta={math.degrees(flip['theta']):7.1f} deg", end="")
        print(f"  t={t:5.2f}  pelvis y={q[H, 1]:.3f} z={q[H, 2]:+.3f}  knees y={q[body['kneeL'], 1]:.2f}  "
              f"dumbbells y={q[bells[0], 1]:.2f},{q[bells[1], 1]:.2f}", flush=True)
print(f"backflip: rotated {math.degrees(flip['theta']):.0f} deg, pelvis peak {flip['peak']:.2f} m, landed at t={flip['t_land']}")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump({"fps": FPS, "bodies": order, "parent": PARENT, "frames": frames, "release": RELEASE},
          open(OUT, "w"), separators=(",", ":"))
print("wrote", os.path.relpath(OUT, ROOT), len(frames), "frames")
