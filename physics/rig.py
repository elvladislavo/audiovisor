"""rig.py — build Newton articulations from a rig exported by export_rig.mjs (any character or prop in the motion/ scenes).

    rig = RigFile("physics/rigs/trike-kitten-lowpoly.json")
    builder = newton.ModelBuilder(up_axis=newton.Axis.Y)
    built = rig.add_to_builder(builder, at=5.2, select=["78", "79/0"])     # trike + kitten, posed as at t = 5.2 s
    model = builder.finalize();  built.set_initial_velocity(model, state)

Everything is derived from the animation itself, nothing is hand-tuned per character:
  • joint type:  a joint that only ever turns about one axis → revolute about that axis (wheels: unlimited);
                 otherwise a 3-axis D6 whose axes are the principal axes of the motion the animator used;
                 a joint the animator never moved → D6 with a soft default range
  • limits:      the range the animation actually used, plus a margin
  • pivots:      the three.js joint origins; parts posed separately in world space (IK arms, props) are linked by
                 "joint discovery": the point on both parts whose world positions coincide in every frame
  • collision:   each body's mesh boxes; pairs that already touch in the start pose are filtered
  • start state: the animated pose at `at` and its velocity (central difference), so physics takes over seamlessly
  • ribbons:     bending strip meshes (the Legia scarf) become a chain of thin links with ball joints
Coordinates are the scene's own (Y up). Quaternions are [x, y, z, w] like three.js and warp.
"""
from __future__ import annotations
import json, math
from dataclasses import dataclass, field
import numpy as np
import warp as wp
import newton

# ── small quaternion kit (xyzw) ──────────────────────────────────────────────────────────────────────────────
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(np.asarray(a), -1, 0); bx, by, bz, bw = np.moveaxis(np.asarray(b), -1, 0)
    return np.stack([aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx,
                     aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz], -1)
def qconj(q): q = np.array(q, dtype=float); q[..., :3] *= -1; return q
def qrot(q, v):
    q = np.asarray(q); v = np.asarray(v); u = q[..., :3]; w = q[..., 3:4]
    t = 2 * np.cross(u, v); return v + w * t + np.cross(u, t)
def qlog(q):                                   # rotation vector
    q = np.asarray(q, dtype=float); q = np.where(q[..., 3:4] < 0, -q, q)
    s = np.linalg.norm(q[..., :3], axis=-1, keepdims=True); ang = 2 * np.arctan2(s, q[..., 3:4])
    return np.where(s > 1e-9, q[..., :3] / np.maximum(s, 1e-12) * ang, 2 * q[..., :3])
def qmat(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def qfrommat(m):
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2; return np.array([(m[2,1]-m[1,2])/s, (m[0,2]-m[2,0])/s, (m[1,0]-m[0,1])/s, s/4])
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3
    s = math.sqrt(1 + m[i,i] - m[j,j] - m[k,k]) * 2; q = np.zeros(4)
    q[i] = s / 4; q[j] = (m[j,i] + m[i,j]) / s; q[k] = (m[k,i] + m[i,k]) / s; q[3] = (m[k,j] - m[j,k]) / s; return q
def hexcol(h): return None if not h else tuple(int(h[i:i+2], 16) / 255 for i in (1, 3, 5))

DEFAULT_RANGE = 0.5          # rad, for joints the animation never moved
MARGIN = 0.3                 # rad added around the animated range
MIN_HALF = 0.15              # rad, a limit never narrower than ±this around the start pose


@dataclass
class JointPlan:
    child: str
    parent: str | None                     # None → free root
    kind: str                              # free | fixed | revolute | d6
    pivot_child: np.ndarray = field(default_factory=lambda: np.zeros(3))      # pivot in the child body frame
    pivot_parent: np.ndarray = field(default_factory=lambda: np.zeros(3))     # pivot in the parent body frame
    rel_rot: np.ndarray = field(default_factory=lambda: np.array([0, 0, 0, 1.0]))   # child rotation in parent frame at `at`
    axes: np.ndarray = field(default_factory=lambda: np.eye(3))               # rows, in the joint (child-at-`at`) frame
    limits: list = field(default_factory=list)
    rate: np.ndarray = field(default_factory=lambda: np.zeros(3))             # joint velocity along axes at `at`
    note: str = ""


@dataclass
class BuiltRig:
    bodies: dict                            # path → body index
    joints: dict                            # child path → joint index
    plans: dict
    root_vel: dict                          # root path → (linear, angular) world velocity at `at`
    links: list = field(default_factory=list)   # ribbon links: dicts {deformable, body, sections}

    def set_initial_velocity(self, model: newton.Model, state: newton.State):
        """Give every free root and joint the velocity the animation had at `at`."""
        qd = state.joint_qd.numpy(); start = model.joint_qd_start.numpy()
        for path, j in self.joints.items():
            p = self.plans[path]; s = start[j]
            if p.kind == "free":
                v, w = self.root_vel[path]; qd[s:s + 3] = v; qd[s + 3:s + 6] = w
            elif p.kind == "revolute": qd[s] = p.rate[0]
            elif p.kind == "d6": qd[s:s + 3] = p.rate
        state.joint_qd.assign(qd)


class RigFile:
    def __init__(self, path):
        self.d = json.load(open(path))
        self.bodies = self.d["bodies"]
        self.times = np.array(self.d["times"]); self.fps = self.d["fps"]
        self.tr = {k: np.array(v, dtype=float) for k, v in self.d["tracks"].items()}
        for k, t in self.tr.items():                  # "visible" = shown and at full size (pop-ins grow from scale 0)
            if t.shape[1] > 8:
                full = t[:, 8] >= 0.8 * t[t[:, 7] > 0, 8].max() if (t[:, 7] > 0).any() else t[:, 7] > 0
                t[:, 7] = (t[:, 7] > 0) & full

    # ── helpers on tracks ──
    def frame(self, t): return int(np.clip(round(t * self.fps), 0, len(self.times) - 1))
    def pose(self, k, f): return self.tr[k][f, :3], self.tr[k][f, 3:7] / np.linalg.norm(self.tr[k][f, 3:7])
    def tree(self, root): return [k for k in self.bodies if k == root or k.startswith(root + "/")]

    def velocity(self, k, f):
        f0, f1 = max(0, f - 1), min(len(self.times) - 1, f + 1); dt = (f1 - f0) / self.fps
        a, b = self.tr[k][f0], self.tr[k][f1]
        dq = qmul(b[3:7], qconj(a[3:7]))
        return (b[:3] - a[:3]) / dt, qlog(dq) / dt

    def _relative(self, child, parent, frames):
        c, p = self.tr[child][frames], self.tr[parent][frames]
        rr = qmul(qconj(p[:, 3:7]), c[:, 3:7])
        dd = qrot(qconj(p[:, 3:7]), c[:, :3] - p[:, :3])
        return rr, dd

    # ── joint analysis for a parent/child pair that share the child's origin as pivot ──
    def _plan_rotational(self, child, parent, f, pivot_child=None, pivot_parent=None, donor=None):
        vis = np.where((self.tr[child][:, 7] > 0) & (self.tr[parent][:, 7] > 0))[0]
        if len(vis) == 0: vis = np.array([f])
        rr, _ = self._relative(child, parent, vis)
        r_at = qmul(qconj(self.pose(parent, f)[1]), self.pose(child, f)[1])
        w = qlog(qmul(qconj(r_at)[None], rr))                 # rotation away from the `at` pose, in the child-at-`at` frame
        plan = JointPlan(child, parent, "d6", rel_rot=r_at)
        plan.pivot_child = np.zeros(3) if pivot_child is None else pivot_child
        plan.pivot_parent = (qrot(qconj(self.pose(parent, f)[1]), self.pose(child, f)[0] - self.pose(parent, f)[0])
                             if pivot_parent is None else pivot_parent)
        # angular rate at `at` (child frame)
        rr2, _ = self._relative(child, parent, np.array([max(0, f - 1), min(len(self.times) - 1, f + 1)]))
        rate = qlog(qmul(qconj(rr2[0]), rr2[1])) * self.fps / 2
        mag = np.linalg.norm(w, axis=1)
        if mag.max() < 0.02 and donor and donor[0] in self.tr and donor[1] in self.tr:
            dv = np.where((self.tr[donor[0]][:, 7] > 0) & (self.tr[donor[1]][:, 7] > 0))[0]
            drr, _ = self._relative(donor[0], donor[1], dv)
            dw = qlog(qmul(qconj(r_at)[None], drr))
            if np.linalg.norm(dw - dw.mean(0), axis=1).max() > 0.05:          # the donor really moves this joint
                rr, w, mag = drr, dw, np.linalg.norm(dw, axis=1); plan.note = f"range from {donor[0]}"
        if mag.max() < 0.02 or (np.linalg.norm(w - w.mean(0), axis=1).max() < 0.02):
            plan.axes = np.eye(3); plan.limits = [(-DEFAULT_RANGE, DEFAULT_RANGE)] * 3; plan.note = "never animated"
            plan.rate = np.zeros(3); return plan
        # principal axes of the motion (incremental rotations give clean axes even for spinning wheels)
        inc = qlog(qmul(qconj(rr[:-1]), rr[1:])) if len(rr) > 1 else w
        inc = inc[np.linalg.norm(inc, axis=1) > 1e-4]
        U = inc if len(inc) >= 3 else w
        _, s, vt = np.linalg.svd(U - 0 * U.mean(0), full_matrices=False)
        net = np.cumsum(qlog(qmul(qconj(rr[:-1]), rr[1:])) @ vt[0]) if len(rr) > 1 else np.zeros(1)
        total_turn = np.ptp(net) if len(net) else 0              # a wheel keeps turning one way; a tail sways back
        if len(s) > 1 and s[1] < 0.15 * s[0]:
            ax = vt[0]; ang = w @ ax
            plan.kind, plan.axes = "revolute", ax[None]; plan.note = plan.note or ""
            spin = total_turn > 1.8 * math.pi
            plan.limits = [None] if spin else [(min(ang.min() - MARGIN, -MIN_HALF), max(ang.max() + MARGIN, MIN_HALF))]
            plan.rate = np.array([rate @ ax]); plan.note = ("spins" if spin else "hinge") + (" " + plan.note if plan.note else "")
            return plan
        if np.linalg.det(vt) < 0: vt[2] *= -1
        proj = w @ vt.T
        plan.axes = vt
        plan.limits = [(min(proj[:, i].min() - MARGIN, -MIN_HALF), max(proj[:, i].max() + MARGIN, MIN_HALF)) for i in range(3)]
        plan.rate = vt @ rate; plan.note = "3-axis" + (" " + plan.note if plan.note else "")
        return plan

    def _near(self, k, local_point, f, slack=0.06):
        """Is a point (in body k's frame) on or close to one of k's boxes?"""
        p = np.asarray(local_point)
        for s in self.bodies[k]["shapes"]:
            d = np.maximum(np.abs(p - np.array(s["center"])) - np.array(s["half"]), 0)
            if np.linalg.norm(d) < slack + 0.3 * max(s["half"]): return True
        return False

    def _rigid(self, a, b, f, tol):
        vis = np.where((self.tr[a][:, 7] > 0) & (self.tr[b][:, 7] > 0))[0]
        _, dd = self._relative(a, b, vis)
        return len(dd) > 3 and np.linalg.norm(dd - dd.mean(0), axis=1).max() < tol

    # ── joint discovery: the point fixed on both A and B in every frame ──
    def discover(self, a, b, f, step=2):
        vis = np.where((self.tr[a][:, 7] > 0) & (self.tr[b][:, 7] > 0))[0][::step]
        if len(vis) < 4: return None
        A, B = self.tr[a][vis], self.tr[b][vis]
        Ra = np.stack([qmat(q / np.linalg.norm(q)) for q in A[:, 3:7]]); Rb = np.stack([qmat(q / np.linalg.norm(q)) for q in B[:, 3:7]])
        M = np.concatenate([Ra, -Rb], axis=2).reshape(-1, 6); y = (B[:, :3] - A[:, :3]).reshape(-1)
        sol, *_ = np.linalg.lstsq(M, y, rcond=None); res = np.sqrt(np.mean((M @ sol - y) ** 2) * 3)
        rel = qlog(qmul(qconj(B[:, 3:7]), A[:, 3:7]))
        turned = np.linalg.norm(rel - rel[0], axis=1).max()
        return {"p": sol[:3], "q": sol[3:], "res": res, "turned": turned}

    # ── build ───────────────────────────────────────────────────────────────────────────────────────────────────
    def plan(self, at, select, discover_roots=True, tol_scale=1.0, links=None, donors=None, verbose=True):
        f = self.frame(at)
        roots = [r for r in select if r in self.bodies]
        paths = sorted({k for r in roots for k in self.tree(r)}, key=lambda k: (k.count("/"), k))
        paths = [k for k in paths if self.tr[k][f, 7] > 0]                         # visible at `at`
        plans = {}
        parent_of = {}
        for k in paths:
            p = self.bodies[k]["parent"]
            while p is not None and p not in paths: p = self.bodies[p]["parent"]
            parent_of[k] = p
        free_roots = [k for k in paths if parent_of[k] is None]
        # discovery: hang separate roots off the biggest tree when a shared pivot exists
        if discover_roots and len(free_roots) > 1:
            size = {r: sum(1 for k in paths if k == r or k.startswith(r + "/")) for r in free_roots}
            main = max(free_roots, key=lambda r: size[r])
            attached = {k for k in paths if k == main or k.startswith(main + "/")}
            pending = [r for r in free_roots if r != main]
            while pending:
                best = None
                for a in pending:
                    half = max(max(s["half"]) for s in self.bodies[a]["shapes"])
                    tol = (0.12 * half + 0.006) * tol_scale
                    for b in attached:
                        m = self.discover(a, b, f)
                        ok = m and self._near(a, m["p"], f) and self._near(b, m["q"], f) and (
                            (m["turned"] >= 0.25 and m["res"] < tol) or (m["turned"] < 0.03 and self._rigid(a, b, f, tol)))
                        if ok and (best is None or m["res"] < best[2]["res"]):
                            best = (a, b, m)
                if not best:                               # links named in the config, pivot still found by discovery
                    forced = [(a, (links or {})[a]) for a in pending if (links or {}).get(a) in attached]
                    if not forced: break
                    a, b = forced[0]; best = (a, b, self.discover(a, b, f))
                a, b, m = best
                parent_of[a] = b; pending.remove(a)
                attached |= {k for k in paths if k == a or k.startswith(a + "/")}
                plans[a] = ("discovered", b, m)
                if verbose: print(f"  linked {a} → {b}  (pivot residual {m['res'] * 1000:.1f} mm, turns {m['turned']:.2f} rad)")
        out = {}
        for k in paths:
            par = parent_of[k]
            if par is None:
                out[k] = JointPlan(k, None, "free"); continue
            if k in plans and plans[k][0] == "discovered":
                m = plans[k][2]
                if m["turned"] < 0.03:
                    pp = qrot(qconj(self.pose(par, f)[1]), self.pose(k, f)[0] - self.pose(par, f)[0])
                    out[k] = JointPlan(k, par, "fixed", pivot_parent=pp, rel_rot=qmul(qconj(self.pose(par, f)[1]), self.pose(k, f)[1]), note="rigid")
                else:
                    out[k] = self._plan_rotational(k, par, f, pivot_child=m["p"], pivot_parent=m["q"])
                    out[k].note += " (discovered)"
                continue
            _, dd = self._relative(k, par, np.where((self.tr[k][:, 7] > 0) & (self.tr[par][:, 7] > 0))[0])
            size = max(max(s["half"]) for s in self.bodies[k]["shapes"])
            if len(dd) and np.linalg.norm(dd - dd.mean(0), axis=1).max() > max(0.25, 2.5 * size) * tol_scale:
                out[k] = JointPlan(k, None, "free", note="slides relative to its parent → loose"); continue
            dn = None
            for r, d in (donors or {}).items():                   # same rig structure: map the path under the donor root
                if k.startswith(r + "/") and par.startswith(r):
                    dn = (d + k[len(r):], d + par[len(r):])
            out[k] = self._plan_rotational(k, par, f, donor=dn)
        return out

    def add_to_builder(self, builder: newton.ModelBuilder, at: float, select, density=1000.0, tone=0.3, tone_damping=0.08,
                       mu=0.7, discover_roots=True, tol_scale=1.0, ribbons=True, ribbon_links=14, anchor=(), links=None, donors=None,
                       gravity=9.81, verbose=True) -> BuiltRig:
        f = self.frame(at)
        plans = self.plan(at, select, discover_roots, tol_scale, links, donors, verbose)
        # tone is relative: 1.0 = a joint can just hold the limb hanging off it straight out against gravity
        mass, com = {}, {}
        for k in plans:
            pos, q = self.pose(k, f); R = qmat(q); m, c = 0.0, np.zeros(3)
            for sh in self.bodies[k]["shapes"]:
                v = 8 * np.prod(sh["half"]) * density * (math.pi / 6 if sh.get("kind") == "ellipsoid" else 1); m += v; c += v * (pos + R @ np.array(sh["center"]))
            mass[k], com[k] = max(m, 1e-6), c / max(m, 1e-6)
        def subtree(k):
            ks = [k] + [x for c in plans if plans[c].parent == k and plans[c].kind != "free" for x in subtree(c)]
            return ks
        gains = {}
        for k, p in plans.items():
            if p.parent is None: continue
            ks = subtree(k); m = sum(mass[x] for x in ks); c = sum(mass[x] * com[x] for x in ks) / m
            pos, q = self.pose(k, f); pivot = pos + qrot(q, p.pivot_child)
            ke = tone * m * gravity * max(np.linalg.norm(c - pivot), 0.02)
            gains[k] = (ke, ke * tone_damping)
        order = []                                         # depth-first by the planned parent links
        kids = {}
        for k, p in plans.items(): kids.setdefault(p.parent if p.kind != "free" else None, []).append(k)
        def dfs(k): order.append(k); [dfs(c) for c in sorted(kids.get(k, []))]
        for r in sorted(kids.get(None, [])): dfs(r)
        cfg = newton.ModelBuilder.ShapeConfig(density=density, mu=mu, restitution=0.0)
        bodies, joints, shapes, root_vel = {}, {}, {}, {}
        built = BuiltRig(bodies, joints, plans, root_vel)
        rplans = self._ribbon_plans(plans, f, ribbon_links) if ribbons else []
        art, group = [], []
        def flush():                                 # close an articulation; ribbons held by it join it first
            for rp in rplans:
                if rp.get("done") or (rp["holder"] and rp["holder"] not in group): continue
                if rp["holder"] is None and group: continue
                self._build_ribbon(builder, built, rp, f, shapes, art, density, mu); rp["done"] = True
            if art: builder.add_articulation(list(art)); art.clear()
            group.clear()
        # hollow shells (a hood ring, a cloud outline): a box that swallows most of another body's box at the start
        # is a ring or shell in the mesh, not a solid; it keeps its mass but gets no collision
        wbox = {k: self._world_boxes(k, f) for k in plans}
        def inside(a, b):
            lo, hi = np.maximum(a[0], b[0]), np.minimum(a[1], b[1])
            return np.prod(np.clip(hi - lo, 0, None)) / max(np.prod(b[1] - b[0]), 1e-12)
        vol = lambda x: np.prod(x[1] - x[0])
        kin = lambda a, b: plans[a].parent == b or plans[b].parent == a
        shell = {(k, i) for k in plans for i, A in enumerate(wbox[k])
                 if any(inside(A, B) > 0.8 and vol(B) > 0.3 * vol(A) for o in plans if o != k and not kin(k, o) for B in wbox[o])}
        ghost = newton.ModelBuilder.ShapeConfig(density=density, has_shape_collision=False)
        for k in order:
            pos, q = self.pose(k, f)
            b = builder.add_link(xform=wp.transform(wp.vec3(*pos), wp.quat(*q)), label=k)
            bodies[k] = b; shapes[k] = []
            for i, s in enumerate(self.bodies[k]["shapes"]):
                kw = dict(xform=wp.transform(wp.vec3(*s["center"]), wp.quat_identity()), cfg=ghost if (k, i) in shell else cfg,
                          color=hexcol(s["color"]))
                if s.get("kind") == "ellipsoid":
                    sid = builder.add_shape_ellipsoid(b, rx=s["half"][0], ry=s["half"][1], rz=s["half"][2], **kw)
                else:
                    sid = builder.add_shape_box(b, hx=s["half"][0], hy=s["half"][1], hz=s["half"][2], **kw)
                if (k, i) not in shell: shapes[k].append(sid)
                elif verbose: print(f"  {k}: box {i} is a hollow shell around another part → no collision")
            p = plans[k]
            if p.kind == "free" and k in anchor:              # pinned to the world where it stands at `at`
                flush(); p.kind, p.note = "fixed", "anchored to the world"
                j = builder.add_joint_fixed(-1, b, parent_xform=wp.transform(wp.vec3(*pos), wp.quat(*q)), label=k)
            elif p.kind == "free":
                flush(); root_vel[k] = self.velocity(k, f)
                j = builder.add_joint_free(b, label=k)
            else:
                parent_x = wp.transform(wp.vec3(*p.pivot_parent), wp.quat(*p.rel_rot))
                child_x = wp.transform(wp.vec3(*p.pivot_child), wp.quat_identity())
                kw = dict(parent_xform=parent_x, child_xform=child_x, label=k)
                if p.kind == "fixed":
                    j = builder.add_joint_fixed(bodies[p.parent], b, **kw)
                elif p.kind == "revolute":
                    lim = p.limits[0]
                    extra = {} if lim is None else dict(limit_lower=lim[0], limit_upper=lim[1])
                    j = builder.add_joint_revolute(bodies[p.parent], b, axis=wp.vec3(*p.axes[0]),
                                                   target_ke=0.0 if lim is None else gains[k][0], target_kd=0.0 if lim is None else gains[k][1],
                                                   target_pos=0.0, **extra, **kw)
                else:
                    axes = [newton.ModelBuilder.JointDofConfig(axis=wp.vec3(*ax), limit_lower=lo, limit_upper=hi,
                                                               target_ke=gains[k][0], target_kd=gains[k][1], target_pos=0.0)
                            for ax, (lo, hi) in zip(p.axes, p.limits)]
                    j = builder.add_joint_d6(bodies[p.parent], b, angular_axes=axes, **kw)
            joints[k] = j; art.append(j); group.append(k)
        flush(); flush()                             # the second flush builds ribbons nobody holds
        self._filter_initial_overlaps(builder, plans, shapes, f)
        if verbose:
            for k in order:
                p = plans[k]; lim = "" if not p.limits else " ".join("free" if l is None else f"[{l[0]:+.2f},{l[1]:+.2f}]" for l in p.limits)
                print(f"  {k:14s} ← {str(p.parent):14s} {p.kind:8s} {lim:40s} {p.note}")
        return built

    def _world_boxes(self, k, f):
        pos, q = self.pose(k, f); R = qmat(q); out = []
        for s in self.bodies[k]["shapes"]:
            c = pos + R @ np.array(s["center"]); e = np.abs(R) @ np.array(s["half"]); out.append((c - e, c + e))
        return out

    def _filter_initial_overlaps(self, builder, plans, shapes, f):
        """Shapes of one character that already overlap in the start pose (arms against the torso, …) would explode."""
        ks = list(shapes)
        wb = {k: self._world_boxes(k, f) for k in ks}
        for i, a in enumerate(ks):
            for b in ks[i + 1:]:
                for sa, (lo_a, hi_a) in zip(shapes[a], wb[a]):
                    for sb, (lo_b, hi_b) in zip(shapes[b], wb[b]):
                        if np.all(lo_a < hi_b + 0.005) and np.all(lo_b < hi_a + 0.005):
                            builder.add_shape_collision_filter_pair(sa, sb)

    def _ribbon_plans(self, built_plans, f, n_links):
        out = []
        for d in self.d.get("deformables", []):
            v = np.array(d["verts"]).reshape(-1, 3)
            if len(v) % 2 or len(v) < 8: continue
            L, R = v[0::2], v[1::2]; mid = (L + R) / 2; width = float(np.linalg.norm(L - R, axis=1).mean())
            cuts = np.linspace(0, len(mid) - 1, n_links + 1).round().astype(int)
            frames = []
            for i in range(n_links):
                a, b = mid[cuts[i]], mid[cuts[i + 1]]; seg = b - a; ln = float(np.linalg.norm(seg)) or 1e-3
                x = seg / ln; across = R[cuts[i]] - L[cuts[i]]
                y = np.cross(across, x); y = y / (np.linalg.norm(y) or 1); z = np.cross(x, y)
                frames.append((a, b, ln, qfrommat(np.stack([x, y, z], 1))))
            best = None                              # the holder: a limb end (a body with a parent and no children)
            for k, p in built_plans.items():
                if p.parent is None or any(q.parent == k for q in built_plans.values()): continue
                pos, _ = self.pose(k, f)
                for i, (a, bb, _, _) in enumerate(frames):
                    dist = min(np.linalg.norm(pos - a), np.linalg.norm(pos - bb))
                    if best is None or dist < best[0]: best = (dist, k, i)
            holder = best[1] if best and best[0] < 0.25 else None
            out.append(dict(d=d, frames=frames, cuts=cuts, width=width, holder=holder, root=best[2] if holder else 0))
        return out

    def _build_ribbon(self, builder, built, rp, f, shapes, art, density, mu):
        """A bending strip (pairs of vertices across it) → a chain of thin boxes with ball joints, hanging from the
        limb that holds it. Links that start inside the character don't collide with it (nothing is blasted apart)."""
        d, frames, cuts, width, root, hk = rp["d"], rp["frames"], rp["cuts"], rp["width"], rp["root"], rp["holder"]
        n_links = len(frames)
        char_shapes = [x for v in shapes.values() for x in v]
        wb = [bx for k in shapes for bx in self._world_boxes(k, f)]
        cfg = newton.ModelBuilder.ShapeConfig(density=density * 0.3, mu=mu, restitution=0.0)
        body_of, shape_of = {}, {}
        def make(i):
            a, _, ln, q = frames[i]
            body = builder.add_link(xform=wp.transform(wp.vec3(*a), wp.quat(*q)), label=f"{d['path']}#link{i}")
            sh = builder.add_shape_box(body, xform=wp.transform(wp.vec3(ln / 2, 0, 0), wp.quat_identity()),
                                       hx=ln / 2, hy=0.006, hz=width / 2, cfg=cfg, color=hexcol(d["color"]))
            c = a + qrot(q, np.array([ln / 2, 0, 0])); e = np.abs(qmat(q)) @ np.array([ln / 2, 0.006, width / 2])
            for cs, (lo, hi) in zip(char_shapes, wb):
                if np.all(c - e < hi + 0.01) and np.all(lo - 0.01 < c + e): builder.add_shape_collision_filter_pair(sh, cs)
            body_of[i], shape_of[i] = body, sh; return body
        D6 = lambda: [newton.ModelBuilder.JointDofConfig(axis=ax, limit_lower=-1.3, limit_upper=1.3, damping=0.002)
                      for ax in (newton.Axis.X, newton.Axis.Y, newton.Axis.Z)]
        body = make(root)
        if hk:                                       # ball joint at the link end nearest the holder
            hp, hq = self.pose(hk, f); a, bb, ln, q = frames[root]
            end = a if np.linalg.norm(hp - a) <= np.linalg.norm(hp - bb) else bb
            art.append(builder.add_joint_d6(built.bodies[hk], body, angular_axes=D6(),
                parent_xform=wp.transform(wp.vec3(*qrot(qconj(hq), end - hp)), wp.quat(*qmul(qconj(hq), q))),
                child_xform=wp.transform(wp.vec3(*qrot(qconj(q), end - a)), wp.quat_identity()), label=f"{d['path']}#link{root}"))
            for cs in shapes[hk]: builder.add_shape_collision_filter_pair(shape_of[root], cs)
        else:
            art.append(builder.add_joint_free(body, label=f"{d['path']}#link{root}"))
        def chain(seq, forward):
            prev = root
            for i in seq:
                body = make(i); qp, qc = frames[prev][3], frames[i][3]
                px, cx = (np.array([frames[prev][2], 0, 0]), np.zeros(3)) if forward else (np.zeros(3), np.array([frames[i][2], 0, 0]))
                art.append(builder.add_joint_d6(body_of[prev], body, angular_axes=D6(),
                    parent_xform=wp.transform(wp.vec3(*px), wp.quat(*qmul(qconj(qp), qc))),
                    child_xform=wp.transform(wp.vec3(*cx), wp.quat_identity()), label=f"{d['path']}#link{i}"))
                builder.add_shape_collision_filter_pair(shape_of[prev], shape_of[i]); prev = i
        chain(range(root + 1, n_links), True); chain(range(root - 1, -1, -1), False)
        for i in range(n_links):
            built.links.append({"deformable": d["path"], "body": body_of[i], "sections": [int(cuts[i]), int(cuts[i + 1])],
                                "origin": frames[i][0].tolist(), "quat": frames[i][3].tolist()})
        print(f"  ribbon {d['path']}: {n_links} links, " + (f"hangs from {hk}" if hk else "free"))
