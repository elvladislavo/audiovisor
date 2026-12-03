"""sim_scene.py — take over a motion/ scene with Newton physics from a given moment.

    python physics/sim_scene.py <scene> --list          # what's in the rig export, visible at `at`
    python physics/sim_scene.py <scene>                 # simulate → motion/<scene>/newton-sim.json
    python physics/sim_scene.py <scene> --export        # re-read the rig from the scene first
    node .claude/skills/text-to-3d-motion/scripts/render.mjs motion/<scene>/newton-replay.js ...

Settings per scene live in physics/scenes.json:
    at        scene time (s) where physics takes over from the keyframes
    select    rig roots to simulate (paths from the export; see --list)
    tone      joint stiffness towards the pose at `at`, relative: 1 = just holds a limb out against gravity, 0 = limp
    donor     {root: other root} unanimated joints borrow the motion range of the same joint in another rig
    links     {root: body} connect separately posed parts (pivot still found from the animation)
    gravity   m/s² in scene units (scenes drawn bigger than life need more: the meow kitten is ~10× life size)
    ground    floor height (a plane), or null for none; ground_ke / ground_kd / ground_mu make it springy (cartoon bounce)
    static_max_y  ignore exported static colliders above this height
    spin      optional {path: [wx, wy, wz]} extra angular velocity of a free root at `at`
    push      optional {path: [vx, vy, vz]} extra velocity added to a free root at `at`
    throw     optional [{target, from, radius, speed, aim}] balls lobbed at a body (aim: offset from its origin)
    slowmo    optional [factor, until]: the scene runs at factor × real time from `at` until `until`
    duration  optional seconds of scene time to simulate (default: to the end of the scene)
    cut       end the replay video when the simulation ends
    export_bodies  scene paths the exporter must treat as bodies although they never move
    anchor    roots pinned to the world (the meow kitten's hoodie)
    followers {mesh path: ribbon path} rigid bits that ride on a ribbon end (scarf fringes)
"""
import argparse, json, os, sys
import numpy as np
import warp as wp
import newton

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from rig import RigFile, qmat

ap = argparse.ArgumentParser()
ap.add_argument("scene"); ap.add_argument("--list", action="store_true")
ap.add_argument("--export", action="store_true", help="re-export the rig from the scene first (needs node, three, playwright)")
ap.add_argument("--substeps", type=int, default=20)
args = ap.parse_args()
cfg = json.load(open(os.path.join(HERE, "scenes.json")))[args.scene]
if args.export:
    import subprocess
    cmd = ["node", os.path.join(HERE, "export_rig.mjs"), os.path.join(ROOT, "motion", args.scene, "scene.js"), "--at", str(cfg["at"])]
    if cfg.get("export_bodies"): cmd += ["--bodies", cfg["export_bodies"]]
    subprocess.run(cmd, check=True)
rig = RigFile(os.path.join(HERE, "rigs", args.scene + ".json"))
AT = cfg["at"]; f0 = rig.frame(AT)

if args.list:
    roots = [k for k, b in rig.bodies.items() if b["parent"] is None]
    for r in roots:
        tree = rig.tree(r); vis = rig.tr[r][f0, 7] > 0
        cols = sorted({s["color"] for k in tree for s in rig.bodies[k]["shapes"]})[:4]
        big = max(max(s["half"]) for k in tree for s in rig.bodies[k]["shapes"])
        print(f"{r:12s} bodies={len(tree):2d} visible@{AT}={'yes' if vis else 'no '} pos={np.round(rig.tr[r][f0, :3], 2).tolist()} size={big:.2f} {cols}")
    print("deformables:", [d["path"] for d in rig.d.get("deformables", [])])
    sys.exit()

g = cfg.get("gravity", 9.81)
b = newton.ModelBuilder(up_axis=newton.Axis.Y, gravity=(0.0, -g, 0.0))
if cfg.get("ground", 0) is not None:
    gy = cfg.get("ground", 0)
    gk = {k: cfg[f"ground_{k}"] for k in ("ke", "kd", "mu") if f"ground_{k}" in cfg}      # optional springy ground (cartoon bounce)
    b.add_shape_box(-1, xform=wp.transform(wp.vec3(0, gy - 0.5, 0), wp.quat_identity()), hx=200, hy=0.5, hz=200,
                    cfg=newton.ModelBuilder.ShapeConfig(**gk) if gk else None)
for s in rig.d["statics"]:
    if s["path"] in cfg.get("skip_static", []) or s["center"][1] > cfg.get("static_max_y", 1e9): continue
    b.add_shape_box(-1, xform=wp.transform(wp.vec3(*s["center"]), wp.quat(*s["quat"])), hx=s["half"][0], hy=s["half"][1], hz=s["half"][2])

built = rig.add_to_builder(b, AT, cfg["select"], tone=cfg.get("tone", 0.3), tone_damping=cfg.get("tone_damping", 0.08),
                           density=cfg.get("density", 1000.0), tol_scale=cfg.get("tol_scale", 1.0),
                           anchor=cfg.get("anchor", []), links=cfg.get("links"), donors=cfg.get("donor"), gravity=g)

# thrown balls: {"target": body path, "from": offset from the target, "radius", "speed", "density", "color"}
throws = []
for i, th in enumerate(cfg.get("throw", [])):
    tp, _ = rig.pose(th["target"], f0); tp = tp + np.array(th.get("aim", [0, 0, 0])); start = tp + np.array(th["from"])
    ball = b.add_body(xform=wp.transform(wp.vec3(*start), wp.quat_identity()), label=f"throw#{i}")
    b.add_shape_sphere(ball, radius=th["radius"], cfg=newton.ModelBuilder.ShapeConfig(density=th.get("density", 400.0), mu=0.6))
    d = tp - start; T = np.linalg.norm(d) / th["speed"]
    v = d / T + np.array([0.0, 0.5 * g * T, 0.0])             # lob so it arrives on target despite gravity
    throws.append((ball, v, th))

model = b.finalize()
print(f"model: {model.body_count} bodies, {model.joint_count} joints, {model.joint_dof_count} dofs, {model.shape_count} shapes, "
      f"{model.body_mass.numpy().sum():.1f} kg")
s0, s1, ctrl = model.state(), model.state(), model.control()
newton.eval_fk(model, s0.joint_q, s0.joint_qd, s0)
built.set_initial_velocity(model, s0)
# slow motion: the scene's clock runs `factor` × real time until `until`, so its velocities are that much too slow
SLOW, UNTIL = (cfg["slowmo"] + [None])[:2] if cfg.get("slowmo") else (1.0, None)
qd = s0.joint_qd.numpy() / SLOW; st = model.joint_qd_start.numpy()
for path, v in cfg.get("push", {}).items(): qd[st[built.joints[path]]:st[built.joints[path]] + 3] += v
for path, w in cfg.get("spin", {}).items(): qd[st[built.joints[path]] + 3:st[built.joints[path]] + 6] += w     # angular velocity of a free root
for ball, v, _ in throws: j = model.body_count and list(model.joint_child.numpy()).index(ball); qd[st[j]:st[j] + 3] = v
s0.joint_qd.assign(qd)
newton.eval_fk(model, s0.joint_q, s0.joint_qd, s0)

solver = newton.solvers.SolverMuJoCo(model, njmax=6000, nconmax=1500, iterations=50, ls_iterations=25)
pipe = newton.CollisionPipeline(model); contacts = pipe.contacts()
scene_end = AT + cfg["duration"] if cfg.get("duration") else rig.d["duration"]
sim_end = ((min(scene_end, UNTIL) - AT) * SLOW + max(0.0, scene_end - UNTIL)) if UNTIL else (scene_end - AT)   # real seconds
rec_fps = int(round(rig.fps / SLOW)); dt = 1.0 / (rec_fps * max(1, round(args.substeps * SLOW)))
steps = int(round(1.0 / (rec_fps * dt)))
n = int(round(sim_end * rec_fps))
order = list(built.bodies) + [f"{l['deformable']}#{i}" for i, l in enumerate(built.links)] + [f"throw#{i}" for i in range(len(throws))]
idx = [built.bodies[k] for k in built.bodies] + [l["body"] for l in built.links] + [t[0] for t in throws]
frames = []
def rec(): frames.append(np.round(s0.body_q.numpy()[idx], 5).tolist())
rec()
for k in range(n):
    for _ in range(steps):
        s0.clear_forces(); pipe.collide(s0, contacts); solver.step(s0, s1, ctrl, contacts, dt); s0, s1 = s1, s0
    rec()
    q = s0.body_q.numpy()
    if np.isnan(q).any(): sys.exit(f"blew up at frame {k}")
    if k % rec_fps == 0: print(f"  sim t={k / rec_fps:5.2f}s  lowest y={q[idx, 1].min():+.2f}  max speed={np.abs(s0.body_qd.numpy()).max():.1f}", flush=True)

ribbons = {}
for i, l in enumerate(built.links):
    d = next(x for x in rig.d["deformables"] if x["path"] == l["deformable"])
    r = ribbons.setdefault(l["deformable"], {"verts": d["verts"], "links": []})
    r["links"].append({"key": f"{l['deformable']}#{i}", "sections": l["sections"]})
out = os.path.join(ROOT, "motion", args.scene, "newton-sim.json")
json.dump({"scene": args.scene, "at": AT, "fps": rec_fps, "slowmo": [SLOW, UNTIL], "end": scene_end, "bodies": order, "frames": frames,
           "ribbons": ribbons, "followers": cfg.get("followers", {}), "cut": bool(cfg.get("cut")),
           "throws": [{"key": f"throw#{i}", "radius": th["radius"], "color": th.get("color", "#ff5a3c")} for i, (_, _, th) in enumerate(throws)],
           "plans": {k: f"{p.kind} {p.note}" for k, p in built.plans.items()}},
          open(out, "w"), separators=(",", ":"))
print("wrote", os.path.relpath(out, ROOT), f"({len(frames)} frames, {len(order)} bodies)")
