// The flakes that make the play of colour of an opal.

/**
 * What the flakes of an opal look like, by the param `flakes`. `fine` is that of a white opal, small flakes strewn thinly;
 * `flame` that of a black one, larger flakes in crowds of one colour. The two `Small` ones are for stones a few dozen
 * pixels wide in a light of many small lamps, where the usual flakes would blend into grey.
 *
 * size = how large they are, share = how much of the stone they fill, crowd = how much those near each other look alike
 * (0-1), from and to = the wavelengths (nm) they mirror when met head-on, gain = how many times brighter than a real mirror
 * they are, veil = how much of the stone's cloudiness lies before them, tells = how many directions around the horizon they
 * tell apart, as their layers are not flat enough to mirror small lights; gloss = the same of the stone's surface, 0 = all.
 */
export const FLAKES = Object.freeze({
  fine: { size: 0.26, share: 0.4, crowd: 0.3, from: 430, to: 700, gain: 2, veil: 0.05, tells: 90, gloss: 0 },
  flame: { size: 0.85, share: 1.3, crowd: 0.8, from: 475, to: 725, gain: 1.6, veil: 0, tells: 90, gloss: 0 },
  fineSmall: { size: 0.7, share: 0.6, crowd: 0.35, from: 430, to: 700, gain: 3.2, veil: 0.05, tells: 30, gloss: 0 },
  flameSmall: { size: 1.6, share: 0.55, crowd: 0.95, from: 455, to: 715, gain: 1.4, veil: 0, tells: 24, gloss: 16 }
});

/** The flakes of these params. @param {{ flakes: string }} p */
export const flakesOf = p => FLAKES[p.flakes] ?? FLAKES.fine;
