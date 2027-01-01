"""Dispersion for the Mitsuba 3 reference: every path carries one wavelength, and the glass bends it by that
wavelength's IOR (Cauchy, same A/B as `spectral()` in packages/gem/optics.js).

Mitsuba's built-in `dielectric` takes one IOR for all wavelengths, and bakes it into the GPU kernel, so one render
per wavelength would compile one kernel per wavelength. Importing this module selects the variant and registers the
plugins. Why this way: docs/adr/0008-calibration-reference.md.
"""
import math

import drjit as dr
import mitsuba as mi
import numpy as np

mi.set_variant('cuda_ad_spectral')

MAX_PATHS = 2 ** 25   # per pass: the paths of a pass are all in GPU memory at once


def cauchy(ior, disp):
    """(A, B) of n(lambda) = A + B / lambda_um^2 with n(589.3 nm) = ior and n(430.8) - n(686.7) = disp."""
    b = disp / (1 / 0.4308 ** 2 - 1 / 0.6867 ** 2)
    return ior - b / 0.5893 ** 2, b


class CauchyDielectric(mi.BSDF):
    """Smooth dielectric in air with the IOR of the ray's first wavelength; needs `SingleWavelength` around it."""

    def __init__(self, props):
        super().__init__(props)
        self.a, self.b = mi.Float(props['a']), mi.Float(props['b'])
        dr.make_opaque(self.a, self.b)   # as literals they would be part of the kernel: a new IOR, a new compilation
        sides = mi.BSDFFlags.FrontSide | mi.BSDFFlags.BackSide
        self.m_components = [mi.BSDFFlags.DeltaReflection | sides,
                             mi.BSDFFlags.DeltaTransmission | sides | mi.BSDFFlags.NonSymmetric]
        self.m_flags = self.m_components[0] | self.m_components[1]

    def sample(self, ctx, si, sample1, sample2, active=True):
        ior = self.a + self.b / dr.square(si.wavelengths[0] * 1e-3)
        r, cos_t, eta_it, eta_ti = mi.fresnel(mi.Frame3f.cos_theta(si.wi), ior)
        mirrored = sample1 <= r
        bs = dr.zeros(mi.BSDFSample3f)
        bs.wo = dr.select(mirrored, mi.reflect(si.wi), mi.refract(si.wi, cos_t, eta_ti))
        bs.pdf = dr.select(mirrored, r, 1 - r)
        bs.eta = dr.select(mirrored, 1.0, eta_it)
        bs.sampled_component = dr.select(mirrored, mi.UInt32(0), mi.UInt32(1))
        bs.sampled_type = dr.select(mirrored, mi.UInt32(+mi.BSDFFlags.DeltaReflection),
                                    mi.UInt32(+mi.BSDFFlags.DeltaTransmission))
        return bs, mi.Spectrum(dr.select(mirrored, 1.0, dr.square(eta_ti))) & active   # radiance scales with 1/n^2

    def eval(self, ctx, si, wo, active=True):
        return mi.Spectrum(0.0)

    def pdf(self, ctx, si, wo, active=True):
        return mi.Float(0.0)

    def eval_pdf(self, ctx, si, wo, active=True):
        return mi.Spectrum(0.0), mi.Float(0.0)

    def to_string(self):
        return 'CauchyDielectric[]'


class SingleWavelength(mi.SamplingIntegrator):
    """Runs the integrator `inner` with the first of the four wavelengths Mitsuba draws for a ray in all four places."""

    def __init__(self, props):
        super().__init__(props)
        self.inner = props['inner']

    def sample(self, scene, sampler, ray, medium=None, active=True):
        ray = mi.RayDifferential3f(ray)
        ray.wavelengths = mi.Spectrum(ray.wavelengths[0])
        radiance, valid, _ = self.inner.sample(scene, sampler, ray, medium, active)
        # The film averages over the four wavelengths it drew, so the only one that was traced counts four times.
        return mi.Spectrum(radiance[0] * 4, 0, 0, 0), valid, []


mi.register_bsdf('cauchy_dielectric', CauchyDielectric)
mi.register_integrator('single_wavelength', SingleWavelength)


def dielectric(ior, disp):
    """Scene dict of the dispersive glass; render it with `render`."""
    a, b = cauchy(ior, disp)
    return {'type': 'cauchy_dielectric', 'a': a, 'b': b}


def average_passes(loaded, spp, seed, integrator=None):
    """All film channels of a loaded scene, at least `spp` per pixel, in passes of at most MAX_PATHS paths."""
    width, height = loaded.sensors()[0].film().size()
    passes = math.ceil(spp * width * height / MAX_PATHS)
    return sum(np.array(mi.render(loaded, integrator=integrator, spp=math.ceil(spp / passes), seed=seed * passes + k), dtype=np.float64)
               for k in range(passes)) / passes


def render(scene, spp, seed=0):
    """Linear sRGB image (height, width, 3) of a scene dict whose glass is `dielectric`, at least `spp` per pixel."""
    loaded = mi.load_dict({**scene, 'integrator': {'type': 'single_wavelength', 'inner': scene['integrator']}})
    return average_passes(loaded, spp, seed)[..., :3]
