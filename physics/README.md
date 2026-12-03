# physics — the MC as an NVIDIA Newton ragdoll

The three.js character in `motion/stickman-moto/stickman.js` and its costumes (`motion/stickman-website/costume.js`,
and `motion/stickman-summit/costume.js`, which is a symlink to it) rebuilt for physics in
[Newton](https://github.com/newton-physics/newton). Newton simulates the motion, and the existing toon model replays it,
so the look stays the same and the motion is physical.

```
physics/stickman.py    add_stickman(builder, pos, yaw, costume, tone, ...) → Stickman(bodies, joints, costume)
physics/sim_stairs.py  demo: a ball hits him on a landing and he tumbles down 8 steps → trajectory.json
motion/stickman-newton/scene.js   plays trajectory.json on the toon model (render.mjs, like every other scene)
```

## Setup

Newton runs on the CPU too. A GPU only makes it faster.

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install newton mujoco          # newton 1.8, warp 1.20, mujoco 3.x
npm i three@0.170.0 playwright     # for rendering, as in motion/README.md
```

## Run

```bash
python physics/sim_stairs.py --costume website          # ~30 s on 4 CPU cores → motion/stickman-newton/trajectory.json
R=.claude/skills/text-to-3d-motion/scripts/render.mjs
node $R motion/stickman-newton/scene.js --still 1.2 --width 270 --height 480 --out still.png
node $R motion/stickman-newton/scene.js --width 1080 --height 1920 --out newton-stairs.mp4
```

## The model

| three.js joint | Newton body + joint | collision shapes | limits (rad, local X / Y / Z) |
|---|---|---|---|
| hips | root, free joint | seat capsule along X, belt box | none |
| spine | D6 (3 angular) | torso box | −0.35…0.9 / ±0.6 / ±0.4 |
| head | D6 | skull sphere + hair sphere | −0.6…0.7 / ±1.1 / ±0.45 |
| shoulderL/R | D6 | upper-arm capsule | −3.0…0.9 / ±1.2 / outward 2.6, inward 0.3 |
| elbowL/R | revolute X | forearm capsule + hand sphere | −2.5…0 |
| hipL/R | D6 | thigh capsule | −2.0…0.55 / ±0.6 / outward 0.9, inward 0.3 |
| kneeL/R | revolute X | shin capsule + shoe box | 0…2.4 |

- **Matches the three.js rig:** pivots and proportions are copied from `stickman.js`, with feet at y = 0 and the head pivot at 1.53 m. Each body's frame equals its three.js joint frame, so the rest pose has identity rotations. Mass is about 70 kg.
- **Joint signs:** these follow `motion/README.md`. Hip x < 0 swings the leg forward, knee x > 0 bends it, shoulder x < 0 raises the arm, and elbow x < 0 bends it.
- **Coordinates:** build with `newton.ModelBuilder(up_axis=newton.Axis.Y)`. Y is up and the character faces +Z, as in three.js.
- **`tone`:** a passive PD pull towards the rest pose. Use 0 for a limp ragdoll and 40 for "braced". Each joint also has a target (`control.joint_target_q`), so poses can be driven from code.
- **Arm collisions:** the arms don't collide with the torso or seat, because they rest touching them. Every other self-collision is on.
- **Costumes:** `costume="base" | "website" | "summit"` picks the colour palette used for the collision-shape colours. The JSON records it, and `scene.js` calls `dressUp()` for any costume other than `base`.

## Making a new simulation

```python
import newton, warp as wp
from stickman import add_stickman
b = newton.ModelBuilder(up_axis=newton.Axis.Y); b.add_ground_plane()
man = add_stickman(b, pos=(0, 0, 0), costume="website", tone=20)
model = b.finalize()
solver = newton.solvers.SolverMuJoCo(model, njmax=400, nconmax=200)
```

Then copy the `record()` loop and JSON writer from `sim_stairs.py`. The output is the hips world pose plus each joint's rotation relative to its parent (`[x, y, z, w]`), which is exactly what three.js `Object3D.quaternion` takes.
