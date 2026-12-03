# physics — the motion characters in NVIDIA Newton

Two ways in:

1. **Any character or prop in any `motion/` scene** (generic pipeline, below). The scene is read headless, its moving
   parts become Newton bodies and joints, physics takes over at a chosen moment, and the result plays back inside the
   original scene with its own look, camera and post-processing.
2. **The MC as a hand-built ragdoll** (`stickman.py`, further down) for new simulations from scratch.

## Generic pipeline: scene → Newton → replay

```
physics/export_rig.mjs   scene.js → physics/rigs/<scene>.json   bodies, collision shapes, motion tracks, static colliders
physics/rig.py           RigFile(...).add_to_builder(builder, at, select) → Newton articulations
physics/sim_scene.py     runs a scene from `at` with the settings in physics/scenes.json → motion/<scene>/newton-sim.json
physics/replay.js        symlinked as motion/<scene>/newton-replay.js: the original scene + the simulation
```

```bash
python physics/sim_scene.py trike-kitten-lowpoly --export     # read the rig from the scene, then simulate
python physics/sim_scene.py trike-kitten-lowpoly --list       # what can be selected
R=.claude/skills/text-to-3d-motion/scripts/render.mjs
node $R motion/trike-kitten-lowpoly/newton-replay.js --width 270 --height 480 --out frames/   # then upscale like the original
```

How a scene becomes a rig. Nothing in it is written by hand for any one character:

- **Joints:** any object whose position, rotation or scale changes during the animation, plus any group holding meshes
  inside something that moves.
- **Bodies:** joints that carry meshes. Each mesh becomes a box, or an ellipsoid when its vertices lie on one (the
  kittens' fluffy shells). A box that swallows another body's box, like the meow kitten's hood ring, gets no collision.
- **Joint types:**
  - If a joint only ever turns about one axis, it becomes a hinge. Wheels that keep turning get no limits.
  - Otherwise it becomes a 3-axis joint whose axes are the main directions of its motion. Limits are the animated range
    plus 0.3 rad.
  - A joint the animator never moves borrows its range from the same joint in another rig with the same structure
    (`donor`). The mullet-chef girl and cashier borrow from the MC, so their knees are hinges.
- **Joint discovery:** parts posed separately in world space, like the scarf guy's arms (each segment placed on its own),
  get linked automatically. The link point is the point on both parts whose world position stays the same in every frame.
  The shoulders and elbows come out with a 0.0 mm error.
- **Ribbons:** a bending strip mesh (the Legia scarf) becomes a chain of 14 thin links. It hangs from the hand nearest
  to it, and replay bends the original mesh along the chain.
- **Start state:** the animated pose at `at` plus its velocity, so physics continues the motion without a jump.

### The seven scenes (`physics/scenes.json`)

| Scene | Simulated | What happens |
|---|---|---|
| mullet-chef-3d | girl + cashier (MC rig, new clothes; joint ranges from the MC) | at 16 s, by the fridge and the till, both go limp |
| kitten-dream-lowpoly | tabby (head, ears, tail, paw) + cream kitten | at 6.2 s the dream kitten drops out of the cloud, the tabby flops |
| girl-lockers-lowpoly | the girl (11 joints) | shoved back as she stands, slumps against the lockers |
| legia-scarf-lowpoly | scarf guy (arms found by joint discovery) + scarf ribbon | pushed against the wall, arms drop, the scarf swings from his hand |
| cymru-dance-lowpoly | dancer + the flying tissue | goes limp at the top of the jump, crumples to the floor |
| meow-kitten-lowpoly | head on the anchored hoodie and hood | a ball boops the head; it wobbles on its neck |
| trike-kitten-lowpoly | kitten + tricycle (3 free-spinning wheels) | real ballistic flight off the ramp, kitten and trike separate; slow-mo kept |

Settings per scene: `at`, `select`, `tone` (relative stiffness: 1 = just holds a limb out against gravity), `gravity`
(scenes built bigger than life need more: kittens ×4, the meow close-up ×15), `push`, `throw`, `anchor`, `links`, `donor`,
`slowmo` and `cut`. They're documented at the top of `sim_scene.py`.

## Gym workout: the locker-room girl, driven by motors (`sim_gym.py`)

```bash
python physics/sim_gym.py      # ~40 s → motion/girl-gym-lowpoly/gym-sim.json
node .claude/skills/text-to-3d-motion/scripts/render.mjs motion/girl-gym-lowpoly/scene.js --width 270 --height 480 --out gym.mp4
```

Her model is rebuilt from a photo (fur trapper hat, shearling coat, jeans, slides; `motion/girl-gym-lowpoly/scan/scan.py`).
Its 11-joint figure is rebuilt as Newton links with motors on every joint that chase a workout routine. Gravity,
momentum, ground contact and two huge 12 kg dumbbells shape the movement: she curls them, does 2 squats and 2 presses,
then drops them (they bounce and roll), shakes out and does a backflip. A balance assist keeps her pelvis upright and
over her feet, because the figure has no ankles to balance with. The assist never lifts her. For the backflip, a push-off
torque helps start the spin while her feet are on the floor. Light leg damping lets her legs straighten fast, so she
clears about a metre. In the air there's no assist: tucking speeds the spin up
and opening out slows it down.

## Dream pop: the kittens fall out of the bubble (generic pipeline, `scenes.json` → `dream-pop-lowpoly`)

```
node physics/export_rig.mjs motion/dream-pop-lowpoly/scene.js --at 10.3
python physics/sim_scene.py dream-pop-lowpoly
```

At the pop (10.3 s) Tabby and the dream kitten become ragdolls: body, head, tail and paw joints with weak muscle tone
(0.35), scene gravity 30 m/s² (the kittens are drawn ~4× life size). The pop tosses them up (`push`) and sets them
spinning (`spin`, new). They fall 3.2 m onto the forest floor, which is springy (`ground_ke` / `ground_kd`, new) for a
cartoon bounce. Colliders exported above 2 m below the dream (`static_max_y`, new) are ignored, so the dream's own floor
and the bubbles don't catch them. They land about 0.9 m apart at 10.95 s and 11.04 s, where the scene puts its dust
clouds.

## Pool shot (`sim_pool.py`, used by motion/pool-hug-lowpoly)

```bash
python physics/sim_pool.py          # → motion/pool-hug-lowpoly/pool-sim.json
python physics/sim_pool.py --test   # head-on ball hit: how elastic the solver is
```

A 9-ft table with regulation balls. The cushions have gaps at the six pockets, and the cue ball gets the stroke
velocity, aimed with the ghost-ball method so it pots the 9. It runs on Newton's XPBD solver with restitution, because
MuJoCo's soft contacts made ball-on-ball hits nearly inelastic. The cloth's rolling resistance (0.15 m/s²) is added
by hand, because XPBD has no rolling friction. The two characters in that scene are keyframed, using 2-bone IK for the
hands.

---

# The MC as a hand-built ragdoll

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
