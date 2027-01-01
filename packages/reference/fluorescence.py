"""Fluorescence for the Mitsuba 3 reference: the deep red a gem gives back for the green and blue it absorbs.

A point x of the gem emits fluor / 4pi * integral((sg * Lg + sb * Lb) dw) of red per unit length, the same in every
direction, where L is the light that reaches x from direction w inside the gem and s is the absorption per unit length
(linear RGB, `absorption().along` of the core). This is what `fluor` means in the realtime version, without its two
shortcuts (the environment along the view ray in place of L, and the green and blue transmittance on the way out).

Each camera path is followed through the gem in red; one point on it is kept, and one path from there in a uniform
direction, in green or blue, brings in the environment. The bends of the facets rule out aiming at the lights.
"""
import math

import drjit as dr
import mitsuba as mi

import dispersion  # noqa: F401  (selects the variant)

RED, GREEN, BLUE = 694.0, 549.0, 464.0   # nm, for the IOR only: chromium's emission line, and sRGB's green and blue


class Fluorescence(mi.SamplingIntegrator):
    """Writes the emitted red to an extra film channel; the colour channels stay 0. The gem is convex but for
    bubbles of air, and its glass is dispersion.dielectric. `env` is linear RGB in the layout of a Mitsuba envmap."""

    def __init__(self, sigma, fluor, env, max_depth):
        super().__init__(mi.Properties())
        self.sigma = [mi.Float(float(s)) for s in sigma]
        self.fluor = mi.Float(float(fluor))
        dr.make_opaque(self.sigma, self.fluor)   # as literals they would be part of the kernel
        self.max_depth = max_depth
        self.env_rows = env.shape[0]
        self.env = mi.Texture2f(mi.TensorXf(env), use_accel=False, wrap_mode=dr.WrapMode.Repeat)

    def aov_names(self):
        return ['fluorescence']

    def environment(self, d):
        u = dr.atan2(d.x, -d.z) / (2 * math.pi)
        v = dr.safe_acos(d.y) / math.pi
        return self.env.eval(mi.Point2f(u, (v * (self.env_rows - 1) + 0.5) / self.env_rows))

    @dr.syntax
    def emission_point(self, scene, sampler, ray, active):
        """(point, weight): a point inside the gem on the red path of `ray`, drawn by how much of the light emitted
        there reaches the camera, and the integral of that share over the whole path."""
        ctx, s = mi.BSDFContext(), self.sigma[0]
        ray = mi.Ray3f(ray)
        ray.wavelengths = mi.Spectrum(RED)
        beta, total, point, depth = mi.Float(1), mi.Float(0), dr.zeros(mi.Point3f), mi.UInt32(0)
        active = mi.Bool(active)
        while active:
            si = scene.ray_intersect(ray, active)
            active &= si.is_valid()
            inside = active & (mi.Frame3f.cos_theta(si.wi) < 0)
            keep = dr.exp(-s * si.t)
            thin = s * si.t < 1e-3   # 1 - keep has no digits left in single precision
            weight = dr.select(inside, beta * dr.select(thin, si.t, (1 - keep) / s), 0)
            total += weight
            u = sampler.next_1d()
            along = dr.minimum(dr.select(thin, u * si.t, -dr.log(1 - u * (1 - keep)) / s), si.t)
            point = dr.select(inside & (sampler.next_1d() * total < weight), ray(along), point)
            bs, f = si.bsdf().sample(ctx, si, sampler.next_1d(), sampler.next_2d(), active)
            beta *= f[0] * dr.select(inside, keep, 1)
            ray = si.spawn_ray(si.to_world(bs.wo))
            depth += 1
            active &= (depth < self.max_depth) & (beta > 0)
        return point, total

    @dr.syntax
    def arriving(self, scene, sampler, point, active):
        """One sample of the light absorbed per unit length at `point`: mean over directions of sg * Lg + sb * Lb."""
        ctx, sg, sb = mi.BSDFContext(), self.sigma[1], self.sigma[2]
        green = sampler.next_1d() * (sg + sb) < sg
        s = dr.select(green, sg, sb)
        ray = mi.Ray3f(point, mi.warp.square_to_uniform_sphere(sampler.next_2d()), 0.0,
                       mi.Spectrum(dr.select(green, mi.Float(GREEN), mi.Float(BLUE))))
        beta, escaped, depth = mi.Float(1), mi.Bool(False), mi.UInt32(0)
        active = mi.Bool(active)
        while active:
            si = scene.ray_intersect(ray, active)
            escaped |= active & ~si.is_valid()
            active &= si.is_valid()
            bs, f = si.bsdf().sample(ctx, si, sampler.next_1d(), sampler.next_2d(), active)
            inside = mi.Frame3f.cos_theta(si.wi) < 0   # not in a bubble
            beta = dr.select(active, beta * f[0] * dr.select(inside, dr.exp(-s * si.t), 1), beta)
            ray = dr.select(active, si.spawn_ray(si.to_world(bs.wo)), ray)
            depth += 1
            active &= (depth < self.max_depth) & (beta > 0)
        env = self.environment(ray.d)
        return dr.select(escaped, (sg + sb) * beta * dr.select(green, env[1], env[2]), 0)

    def emitted(self, scene, sampler, ray, active=True):
        """One sample per ray of the red light that fluorescence adds to it."""
        point, weight = self.emission_point(scene, sampler, ray, active)
        return self.fluor * weight * self.arriving(scene, sampler, point, weight > 0)

    def sample(self, scene, sampler, ray, medium=None, active=True):
        return mi.Spectrum(0.0), mi.Bool(active), [self.emitted(scene, sampler, ray, active)]


def render(scene, sigma, fluor, env, spp, seed=0, max_depth=64):
    """Image (height, width) of the light to add to the linear sRGB red of dispersion.render(scene, ...)."""
    return dispersion.average_passes(mi.load_dict(scene), spp, seed, Fluorescence(sigma, fluor, env, max_depth))[..., -1]
