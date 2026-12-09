// The real sky over a place at a moment: sidereal time, the Sun, the Moon (phase, parallax), the bright planets.
// Low-precision but honest: the Sun and Moon after Paul Schlyter's method (the Moon's 17 largest perturbations; ~0.1°),
// the planets from JPL's mean Keplerian elements (Standish, valid 1800–2050; well under a degree), stars from lib/stars.js.
// Angles in degrees unless named *R; azimuth from north through east.
const RAD = Math.PI / 180, sin = x => Math.sin(x * RAD), cos = x => Math.cos(x * RAD), rev = x => ((x % 360) + 360) % 360
const atan2 = (y, x) => Math.atan2(y, x) / RAD, asin = x => Math.asin(x) / RAD

export const jd = date => date.getTime() / 86400000 + 2440587.5
const OBL = 23.43928 // the ecliptic's tilt

// local sidereal time (degrees) at longitude lon (east +)
export const lst = (J, lon) => rev(280.46061837 + 360.98564736629 * (J - 2451545) + lon)

const eclToEq = (l, b) => { // ecliptic → equatorial
  const x = cos(b) * cos(l), y = cos(b) * sin(l) * cos(OBL) - sin(b) * sin(OBL), z = cos(b) * sin(l) * sin(OBL) + sin(b) * cos(OBL)
  return { ra: rev(atan2(y, x)), dec: asin(z) }
}

// the Sun: ecliptic longitude (and its distance, AU)
const sunEcl = J => {
  const d = J - 2451543.5, w = 282.9404 + 4.70935e-5 * d, e = 0.016709 - 1.151e-9 * d, M = rev(356.047 + 0.9856002585 * d)
  const E = M + (e / RAD) * sin(M) * (1 + e * cos(M)), x = cos(E) - e, y = Math.sqrt(1 - e * e) * sin(E)
  return { lon: rev(atan2(y, x) + w), r: Math.hypot(x, y), M, L: rev(w + M) }
}
export const sun = J => { const s = sunEcl(J); return { ...eclToEq(s.lon, 0), lon: s.lon } }

// the Moon: geocentric ecliptic position with its main perturbations, then equatorial; distance in Earth radii
export const moon = J => {
  const d = J - 2451543.5, N = rev(125.1228 - 0.0529538083 * d), i = 5.1454, w = rev(318.0634 + 0.1643573223 * d), a = 60.2666, e = 0.0549, M = rev(115.3654 + 13.0649929509 * d)
  let E = M + (e / RAD) * sin(M) * (1 + e * cos(M)); for (let k = 0; k < 5; k++) E -= (E - (e / RAD) * sin(E) - M) / (1 - e * cos(E))
  const xv = a * (cos(E) - e), yv = a * Math.sqrt(1 - e * e) * sin(E), v = atan2(yv, xv), r = Math.hypot(xv, yv)
  const xh = r * (cos(N) * cos(v + w) - sin(N) * sin(v + w) * cos(i)), yh = r * (sin(N) * cos(v + w) + cos(N) * sin(v + w) * cos(i)), zh = r * sin(v + w) * sin(i)
  let lon = atan2(yh, xh), lat = atan2(zh, Math.hypot(xh, yh)), dist = r
  const S = sunEcl(J), Ms = S.M, Lm = rev(N + w + M), D = Lm - S.L, F = Lm - N, Mm = M
  lon += -1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * Mm - 2 * D) - 0.057 * sin(Mm - 2 * D + Ms) + 0.053 * sin(Mm + 2 * D) + 0.046 * sin(2 * D - Ms)
    + 0.041 * sin(Mm - Ms) - 0.035 * sin(D) - 0.031 * sin(Mm + Ms) - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(Mm - 4 * D)
  lat += -0.173 * sin(F - 2 * D) - 0.055 * sin(Mm - F - 2 * D) - 0.046 * sin(Mm + F - 2 * D) + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * Mm + F)
  dist += -0.58 * cos(Mm - 2 * D) - 0.46 * cos(2 * D)
  const elong = Math.acos(cos(lat) * cos(lon - S.lon)) / RAD // Sun–Moon angle: 0 new, 180 full
  return { ...eclToEq(rev(lon), lat), dist, illum: (1 - cos(elong)) / 2, elong }
}

// the planets: [a, e, I, L, ϖ, Ω] at J2000 and their rates per century
const EL = {
  venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
}
const helio = (p, J) => { // heliocentric ecliptic xyz (AU)
  const T = (J - 2451545) / 36525, [a, e, I, L, wb, O] = EL[p][0].map((v, k) => v + EL[p][1][k] * T), w = wb - O, M = rev(L - wb)
  let E = M + (e / RAD) * sin(M); for (let k = 0; k < 6; k++) E -= (E - (e / RAD) * sin(E) - M) / (1 - e * cos(E))
  const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E)
  return [(cos(w) * cos(O) - sin(w) * sin(O) * cos(I)) * x + (-sin(w) * cos(O) - cos(w) * sin(O) * cos(I)) * y, (cos(w) * sin(O) + sin(w) * cos(O) * cos(I)) * x + (-sin(w) * sin(O) + cos(w) * cos(O) * cos(I)) * y, sin(w) * sin(I) * x + cos(w) * sin(I) * y]
}
export const PLANETS = { venus: { mag: -4.1, K: 5800 }, mars: { mag: 0.9, K: 3600 }, jupiter: { mag: -2.3, K: 5400 }, saturn: { mag: 0.7, K: 4900 } }
export const planet = (p, J) => {
  const P = helio(p, J), Ea = helio('earth', J), x = P[0] - Ea[0], y = P[1] - Ea[1], z = P[2] - Ea[2]
  return eclToEq(rev(atan2(y, x)), atan2(z, Math.hypot(x, y)))
}

// equatorial → horizontal for an observer at latitude lat, local sidereal time L
export const horizon = ({ ra, dec }, lat, L) => {
  const H = L - ra, alt = asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H)), az = rev(atan2(-cos(dec) * sin(H), sin(dec) * cos(lat) - cos(dec) * cos(H) * sin(lat)))
  return { alt, az }
}
// a direction in a scene whose -z looks toward azimuth `face`, +x to its right, y up
export const toScene = ({ alt, az }, face) => [cos(alt) * sin(az - face), sin(alt), -cos(alt) * cos(az - face)]

// equatorial (x to RA 0, z to the celestial pole) → galactic, J2000
export const EQ2GAL = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.44482963, 0.7469822445], [-0.867666149, -0.1980763734, 0.4559837762]]
