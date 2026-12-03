"""sim_stairs.py — Newton demo: the MC stands at the top of a staircase, a heavy ball hits his back,
he tumbles down. Writes a trajectory JSON that motion/stickman-newton/scene.js plays on the toon model.

    python physics/sim_stairs.py [--costume website|base] [--out motion/stickman-newton/trajectory.json]

Trajectory format (three.js conventions, quaternions as [x, y, z, w]):
    { fps, duration, costume, joints: [...], static: [{pos, half}], ball: {radius, frames: [[px,py,pz,qx,qy,qz,qw]]},
      frames: [{ hips: [px,py,pz,qx,qy,qz,qw], <joint>: [qx,qy,qz,qw] (rotation relative to parent joint) }] }
"""
import argparse, json, os, sys
import numpy as np
import warp as wp
import newton

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stickman import add_stickman, JOINTS, PARENT

ap = argparse.ArgumentParser()
ap.add_argument("--costume", default="website")
ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "motion", "stickman-newton", "trajectory.json"))
ap.add_argument("--duration", type=float, default=7.0)
ap.add_argument("--fps", type=int, default=30)
ap.add_argument("--substeps", type=int, default=20)
args = ap.parse_args()

# ── scene: platform + 8 steps descending towards +z ──
STEPS, RISE, RUN, WIDTH = 8, 0.18, 0.34, 1.6
TOP = STEPS * RISE
b = newton.ModelBuilder(up_axis=newton.Axis.Y)
b.add_ground_plane()
static = []
def block(cx, cz, top, hz):                       # solid block from the ground up to `top`
    pos, half = (cx, top / 2, cz), (WIDTH / 2, top / 2, hz)
    b.add_shape_box(-1, xform=wp.transform(wp.vec3(*pos), wp.quat_identity()), hx=half[0], hy=half[1], hz=half[2])
    static.append({"pos": list(pos), "half": list(half)})
block(0.0, -0.8, TOP, 0.8)                        # landing: z in [-1.6, 0]
for i in range(STEPS):
    block(0.0, (i + 0.5) * RUN, TOP - (i + 1) * RISE, RUN / 2)

man = add_stickman(b, pos=(0.0, TOP, -0.35), yaw=0.0, costume=args.costume, tone=40.0, tone_damping=2.0)

BALL_R = 0.26
ball = b.add_body(xform=wp.transform(wp.vec3(0.05, TOP + 1.25, -3.4), wp.quat_identity()), label="ball")
b.add_shape_sphere(ball, radius=BALL_R, cfg=newton.ModelBuilder.ShapeConfig(density=350.0, mu=0.6))

model = b.finalize()
solver = newton.solvers.SolverMuJoCo(model, njmax=400, nconmax=200)
pipe = newton.CollisionPipeline(model)
contacts = pipe.contacts()
s0, s1, ctrl = model.state(), model.state(), model.control()
newton.eval_fk(model, model.joint_q, model.joint_qd, s0)

# ball is thrown at his upper back: set the free joint's velocity (linear xyz, angular xyz)
qd = s0.joint_qd.numpy()
start = model.joint_qd_start.numpy()[man.joints["kneeR"] + 1]   # ball's free joint comes right after him
qd[start:start + 6] = [0.0, 1.6, 8.5, 0.0, 0.0, 0.0]
s0.joint_qd.assign(qd)
newton.eval_fk(model, s0.joint_q, s0.joint_qd, s0)

dt = 1.0 / (args.fps * args.substeps)
qconj = lambda q: np.array([-q[0], -q[1], -q[2], q[3]])
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx,
                     aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz])

frames, ball_frames = [], []
def record():
    q = s0.body_q.numpy()
    f = {"hips": [round(float(v), 5) for v in q[man.bodies["hips"]]]}
    for j in JOINTS[1:]:
        loc = qmul(qconj(q[man.bodies[PARENT[j]]][3:]), q[man.bodies[j]][3:])
        if loc[3] < 0: loc = -loc
        f[j] = [round(float(v), 5) for v in loc]
    frames.append(f)
    ball_frames.append([round(float(v), 5) for v in q[ball]])

n_frames = int(args.duration * args.fps)
record()
for k in range(n_frames):
    for _ in range(args.substeps):
        s0.clear_forces()
        pipe.collide(s0, contacts)
        solver.step(s0, s1, ctrl, contacts, dt)
        s0, s1 = s1, s0
    record()
    if k % args.fps == 0:
        q = s0.body_q.numpy(); h = q[man.bodies["hips"]]
        print(f"t={k / args.fps:4.1f}s  hips=({h[0]:+.2f},{h[1]:.2f},{h[2]:+.2f})  ball z={q[ball][2]:+.2f}", flush=True)
assert not np.isnan(s0.body_q.numpy()).any(), "simulation blew up"

os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
with open(args.out, "w") as fh:
    json.dump({"fps": args.fps, "duration": n_frames / args.fps, "costume": args.costume, "joints": JOINTS,
               "static": static, "ball": {"radius": BALL_R, "frames": ball_frames}, "frames": frames}, fh, separators=(",", ":"))
print("wrote", os.path.relpath(args.out), f"({len(frames)} frames)")
