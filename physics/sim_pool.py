"""sim_pool.py — the pool shot in motion/pool-hug-lowpoly, simulated in Newton.

    python physics/sim_pool.py          # → motion/pool-hug-lowpoly/pool-sim.json (a few seconds)
    python physics/sim_pool.py --test   # two balls head-on: how elastic is a ball–ball hit in this solver

A 9-ft table: bed 2.54 × 1.27 m at 0.79 m, rubber cushions with gaps at the six pockets (a ball that rolls into a gap
drops off the bed into the pocket box below), regulation balls (57.15 mm, 170 g). The cue ball gets the velocity of
the stroke when the tip hits it in the scene; everything after that is physics: sliding turning into rolling, rolling
resistance, ball–ball and cushion collisions, the pot.
"""
import json, math, os, sys
import numpy as np
import warp as wp
import newton

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "motion", "pool-hug-lowpoly", "pool-sim.json")
FPS, SUB = 30, 40
R, M, Y = 0.028575, 0.17, 0.79
HX, HZ = 1.27, 0.635                                    # half the playing area
T_SHOT, DUR = 1.4, 8.6                                  # scene time of the hit, seconds simulated after it
POCKETS = [(-HX, -HZ), (-HX, HZ), (HX, -HZ), (HX, HZ), (0.0, -HZ), (0.0, HZ)]
# balls: name, colour (for the scene), position on the table (x, z)
BALLS = [("cue", "#f4f1e4", (0.85, 0.05)), ("9", "#f2c21b/s", (-0.15, -0.15)), ("6", "#1e7a3c", (-0.62, 0.34)),
         ("3", "#c0222a", (-0.56, 0.41)), ("8", "#141414", (0.08, 0.40)), ("1", "#f2c21b", (0.38, -0.33)),
         ("11", "#b3202a/s", (0.62, -0.47)), ("14", "#1e7a3c/s", (-0.95, 0.02))]
TARGET, POCKET = "9", (-HX, -HZ)                        # the shot: 9 into the far corner
ROLL = 0.15                                             # cloth rolling resistance [m/s²]
SPEED = 2.4                                             # cue ball speed off the tip [m/s]

ballcfg = newton.ModelBuilder.ShapeConfig(density=M / (4 / 3 * math.pi * R ** 3), mu=0.06, restitution=0.95)
bedcfg = newton.ModelBuilder.ShapeConfig(mu=0.2, restitution=0.0)
cushcfg = newton.ModelBuilder.ShapeConfig(mu=0.15, restitution=0.8)


def box(b, c, h, cfg): b.add_shape_box(-1, xform=wp.transform(wp.vec3(*c), wp.quat_identity()), hx=h[0], hy=h[1], hz=h[2], cfg=cfg)


def build(balls):
    b = newton.ModelBuilder(up_axis=newton.Axis.Y, gravity=(0.0, -9.81, 0.0))
    box(b, (0, Y - 0.05, 0), (HX, 0.05, HZ), bedcfg)                                   # slate bed, exactly the playing area
    g, t, ch = 0.06, 0.05, 0.036                                                        # pocket half-gap, cushion thickness, height
    for sz in (-1, 1):                                                                  # long cushions, split at the side pockets
        for x0, x1 in ((-HX + g * 1.4, -g), (g, HX - g * 1.4)):
            box(b, ((x0 + x1) / 2, Y + ch / 2, sz * (HZ + t / 2)), ((x1 - x0) / 2, ch / 2, t / 2), cushcfg)
    for sx in (-1, 1):                                                                  # end cushions
        box(b, (sx * (HX + t / 2), Y + ch / 2, 0), (t / 2, ch / 2, HZ - g * 1.4), cushcfg)
    box(b, (0, Y - 0.25, 0), (HX + 0.3, 0.02, HZ + 0.3), bedcfg)                      # under the pockets: the ball tray
    ids = {}
    for name, _, (x, z) in balls:
        ids[name] = b.add_body(xform=wp.transform(wp.vec3(x, Y + R, z), wp.quat_identity()), label=name)
        b.add_shape_sphere(ids[name], radius=R, cfg=ballcfg)
    return b.finalize(), ids


def run(balls, v0, seconds, log=True):
    model, ids = build(balls)
    s0, s1, ctrl = model.state(), model.state(), model.control()
    newton.eval_fk(model, s0.joint_q, s0.joint_qd, s0)
    qd = s0.joint_qd.numpy(); st = model.joint_qd_start.numpy(); child = list(model.joint_child.numpy())
    for name, v in v0.items():
        j = child.index(ids[name]); qd[st[j]:st[j] + 3] = v
        qd[st[j] + 3:st[j] + 6] = 0.0
    s0.joint_qd.assign(qd); newton.eval_fk(model, s0.joint_q, s0.joint_qd, s0)
    solver = newton.solvers.SolverXPBD(model, iterations=6, enable_restitution=True)   # XPBD: true restitution for ball hits
    pipe = newton.CollisionPipeline(model); contacts = pipe.contacts()
    dt = 1.0 / (FPS * SUB); order = [n for n, _, _ in balls]; idx = [ids[n] for n in order]
    frames = [np.round(s0.body_q.numpy()[idx], 5).tolist()]
    for k in range(int(seconds * FPS)):
        for _ in range(SUB):
            s0.clear_forces(); pipe.collide(s0, contacts); solver.step(s0, s1, ctrl, contacts, dt); s0, s1 = s1, s0
            # rolling resistance of the cloth (XPBD has no rolling friction): ~0.15 m/s² against the motion
            v = s0.body_qd.numpy(); sp = np.linalg.norm(v[:, :3], axis=1, keepdims=True)
            v *= np.clip(1 - ROLL * dt / np.maximum(sp, 1e-6), 0, 1); s0.body_qd.assign(v)
        q = s0.body_q.numpy(); frames.append(np.round(q[idx], 5).tolist())
        if log and k % 15 == 0:
            v = np.linalg.norm(s0.body_qd.numpy()[idx, :3], axis=1)
            print(f"  t={k / FPS:4.1f}  " + "  ".join(f"{n}:{v[i]:.2f}" for i, n in enumerate(order) if v[i] > 0.01), flush=True)
    return order, frames, s0.body_qd.numpy()[idx]


if "--test" in sys.argv:
    order, frames, v = run([("a", "", (-0.5, 0.0)), ("b", "", (0.0, 0.0))], {"a": (2.0, 0, 0)}, 0.6, log=False)
    print("after a head-on hit at 2 m/s: a", np.round(v[0, :3], 2), " b", np.round(v[1, :3], 2), "(perfectly elastic: a 0, b 2)")
    sys.exit()

# aim: ghost-ball method — the cue ball must be where it touches the 9 on the line from the pocket through the 9
pos = {n: np.array(p) for n, _, p in BALLS}
d = np.array(POCKET) - pos[TARGET]; d /= np.linalg.norm(d)
ghost = pos[TARGET] - 2 * R * d
aim = ghost - pos["cue"]; aim /= np.linalg.norm(aim)
order, frames, _ = run(BALLS, {"cue": (SPEED * aim[0], 0.0, SPEED * aim[1])}, DUR)
potted = {n: next((round(T_SHOT + k / FPS, 3) for k, f in enumerate(frames) if f[i][1] < Y - 0.02), None) for i, n in enumerate(order)}
print("potted:", {n: t for n, t in potted.items() if t})
json.dump({"fps": FPS, "t_shot": T_SHOT, "radius": R, "surface": Y, "aim": aim.tolist(), "balls": [{"name": n, "color": c} for n, c, _ in BALLS],
           "pockets": POCKETS, "frames": frames, "potted": potted}, open(OUT, "w"), separators=(",", ":"))
print("wrote", os.path.relpath(OUT, ROOT), len(frames), "frames")
