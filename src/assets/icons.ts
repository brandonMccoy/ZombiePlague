/**
 * Upgrade icons, drawn as flat faceted shapes to match the low poly models.
 * Each one is the inside of a 64 x 64 SVG, keyed by upgrade id.
 */
const C = {
  brass: '#e0a63a', brassLight: '#ffd27a', brassDark: '#9a6a1c',
  copper: '#c8693a', copperLight: '#ee9a63',
  steel: '#a9b4bf', steelLight: '#e4eaf0', steelDark: '#59646f', gun: '#3b434c',
  red: '#e0483c', redLight: '#ff7d6b', redDark: '#97251f',
  green: '#86b257', greenLight: '#b4d67f', greenDark: '#4c6d31',
  blue: '#4f9cf0', blueLight: '#a6d2ff', blueDark: '#27578f',
  leather: '#a06a40', leatherLight: '#c99261', leatherDark: '#65401f',
  bone: '#f3e8d0', boneDark: '#c4b494', skin: '#e3a981', skinDark: '#b57b56',
  fire: '#ff8a2c', fireLight: '#ffd65a', ink: '#17131a',
};

const poly = (points: string, fill: string) => `<path d="M${points}z" fill="${fill}"/>`;
const line = (d: string, stroke: string, width = 3) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const circle = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const ring = (x: number, y: number, r: number, stroke: string, width = 3) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const at = (x: number, y: number, turn: number, scale: number, art: string) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})">${art}</g>`;

/** A cartridge pointing up, 12 wide and 36 tall, centred on 0, 0. */
const bullet =
  poly('-6 -4L-5 -11L0 -18L5 -11L6 -4', C.copper) + poly('-6 -4L-5 -11L0 -18L-1 -4', C.copperLight)
  + rect(-6, -4, 12, 18, C.brass) + rect(-6, -4, 4, 18, C.brassLight) + rect(3, -4, 3, 18, C.brassDark)
  + rect(-7, 15, 14, 3, C.brassDark);
/** A round zombie head, 24 wide, centred on 0, 0. */
const zombie =
  poly('-11 -6L-5 -12L6 -12L12 -5L11 6L5 12L-6 12L-12 5', C.green) + poly('-11 -6L-5 -12L6 -12L3 -5L-6 -3L-12 5', C.greenLight)
  + poly('11 6L5 12L-6 12L0 7', C.greenDark) + circle(-4.5, -1, 2.8, C.ink) + circle(5, -1, 2.8, C.ink)
  + line('M-4 6L-1 5L2 7L5 5', C.ink, 2);
const heart = (main: string, light: string, dark: string) =>
  poly('0 20L-20 0L-20 -10L-12 -17L-5 -16L0 -10L5 -16L12 -17L20 -10L20 0', main)
  + poly('-20 0L-20 -10L-12 -17L-5 -16L0 -10L-8 -4', light) + poly('0 20L20 0L20 -10L8 4', dark);
const plus = (x: number, y: number, s: number, fill: string) =>
  `<path d="M${x - s / 3} ${y - s}h${(s * 2) / 3}v${(s * 2) / 3}h${(s * 2) / 3}v${(s * 2) / 3}h${(-s * 2) / 3}v${(s * 2) / 3}h${(-s * 2) / 3}v${(-s * 2) / 3}h${(-s * 2) / 3}v${(-s * 2) / 3}h${(s * 2) / 3}z" fill="${fill}"/>`;
/** A jagged explosion, 40 wide, centred on 0, 0. */
const blast =
  poly('0 -21L5 -10L16 -15L12 -4L21 2L11 6L13 17L3 11L-4 21L-7 10L-18 13L-12 3L-21 -4L-10 -7L-12 -17L-4 -11', C.red)
  + poly('0 -13L4 -6L10 -8L8 -1L13 3L6 5L6 11L0 7L-5 12L-5 5L-12 6L-7 0L-12 -5L-5 -5L-6 -10L-2 -7', C.fire)
  + poly('0 -6L3 -1L7 1L2 3L0 7L-3 3L-7 1L-3 -2', C.fireLight);
/** A pistol pointing right, about 44 wide, centred on 0, 0. */
const pistol =
  poly('-20 -12L22 -12L22 -2L-20 -2', C.steel) + poly('-20 -12L22 -12L22 -9L-20 -9', C.steelLight)
  + poly('-20 -2L18 -2L18 2L-20 2', C.steelDark) + rect(-17, -8, 2, 5, C.steelDark) + rect(-13, -8, 2, 5, C.steelDark)
  + poly('-20 2L-5 2L-9 20L-22 20', C.leather) + poly('-20 2L-14 2L-18 20L-22 20', C.leatherLight)
  + line('M-5 3L5 3L4 10L-6 10', C.steelDark, 2.5) + line('M-1 3L-1 7', C.steelLight, 2) + rect(17, -15, 3, 3, C.steelDark);

export const ICONS: Record<string, string> = {
  // ---- stat modifiers
  hollow_points: at(32, 34, 28, 1.45,
    bullet + poly('-5 -11L-7 -18L-2 -14L0 -17L2 -14L7 -18L5 -11', C.copperLight) + poly('-2.5 -14L0 -17L2.5 -14L0 -8', C.ink)),
  quick_trigger: [14, 32, 50].map((y, i) => at(40 + (i === 1 ? 5 : 0), y, 90, 0.85, bullet)
    + line(`M${i === 1 ? 8 : 5} ${y - 3}h${i === 1 ? 14 : 10}M${i === 1 ? 13 : 10} ${y + 3}h8`, C.brassLight, 2.5)).join(''),
  fast_hands: at(32, 32, 0, 1,
    rect(-8, -13, 16, 26, C.steelDark, 1) + rect(-8, -13, 5, 26, C.steel, 1) + rect(-5, -17, 10, 5, C.brass, 2)
    + line('M-1 -6h6M-1 0h6M-1 6h6', C.gun, 2.5)
    + line('M-20 -13A24 24 0 0 1 21 -11', C.greenLight, 4) + poly('24 -20L25 -5L12 -9', C.greenLight)
    + line('M20 13A24 24 0 0 1 -21 11', C.greenLight, 4) + poly('-24 20L-25 5L-12 9', C.greenLight)),
  extended_mags:
    poly('16 16L34 16Q34 38 44 54L27 60Q16 40 16 16', C.steelDark) + poly('16 16L22 16Q22 39 33 58L27 60Q16 40 16 16', C.steel)
    + line('M26 26L32 25M27 35L34 33M31 45L37 42', C.gun, 2.5) + at(25, 10, 0, 0.55, bullet) + rect(14, 15, 22, 5, C.gun)
    + plus(49, 20, 10, C.greenLight),
  steady_grip:
    ring(32, 32, 9, C.bone, 3) + circle(32, 32, 3, C.red)
    + ['0', '90', '180', '270'].map((a) => `<g transform="rotate(${a} 32 32)">${poly('32 20L24 9L40 9', C.blue)}${poly('32 20L24 9L32 9', C.blueLight)}${rect(29.5, 3, 5, 7, C.blueDark)}</g>`).join(''),
  thick_skin: at(32, 34, 0, 1.35, heart(C.red, C.redLight, C.redDark)) + plus(32, 31, 10, C.bone),
  plate_carrier:
    poly('14 8L22 6L26 16L38 16L42 6L50 8L51 24L56 30L55 56L9 56L8 30L13 24', C.greenDark)
    + poly('14 8L22 6L26 16L32 16L32 56L9 56L8 30L13 24', C.green)
    + poly('21 22L43 22L46 27L44 42L20 42L18 27', C.steelDark) + poly('21 22L32 22L32 42L20 42L18 27', C.steel)
    + rect(14, 46, 10, 8, C.leatherLight) + rect(27, 46, 10, 8, C.leather) + rect(40, 46, 10, 8, C.leatherDark),
  running_shoes:
    poly('18 18L33 16L38 28L55 36L59 46L18 46', C.red) + poly('18 18L33 16L38 28L26 34L18 34', C.redLight)
    + poly('18 34L26 34L31 46L18 46', C.redDark) + poly('16 46L60 46L58 53L16 53', C.bone) + poly('16 50L59 50L58 53L16 53', C.boneDark)
    + line('M34 22L39 19M37 28L42 25M43 31L47 28', C.bone, 2.5) + line('M4 24h9M2 34h11M5 44h8', C.brassLight, 3),
  long_reach:
    `<path d="M12 8h12v24a8 8 0 0 0 16 0v-24h12v24a20 20 0 0 1 -40 0z" fill="${C.red}"/>`
    + `<path d="M12 18h5v14a15 15 0 0 0 15 15v5a20 20 0 0 1 -20 -20z" fill="${C.redLight}"/>`
    + rect(12, 8, 12, 10, C.steelLight) + rect(40, 8, 12, 10, C.steelLight) + rect(20, 8, 4, 10, C.steel) + rect(48, 8, 4, 10, C.steel)
    + rect(27, 14, 10, 10, C.brass, 1) + rect(27, 14, 10, 3, C.brassLight, 1) + line('M32 29v3M32 3v5M5 10v6M59 10v6', C.brassLight, 3),
  street_smarts:
    poly('32 3L41 22L61 25L46 39L50 60L32 50L14 60L18 39L3 25L23 22', C.brass)
    + poly('32 3L32 32L23 22', C.brassLight) + poly('3 25L23 22L32 32', C.brassLight) + poly('14 60L18 39L32 32', C.brassLight)
    + poly('32 50L50 60L46 39L32 32', C.brassDark) + poly('61 25L46 39L32 32', C.brassDark)
    + line('M21 27l8 13M29 27l-8 13M35 40v-13h4a4 4 0 0 1 0 8h-4', C.ink, 3.5),
  padded_jacket:
    poly('22 8L42 8L56 18L62 48L52 51L47 32L47 57L17 57L17 32L12 51L2 48L8 18', C.blueDark)
    + poly('22 8L32 14L32 57L17 57L17 32L12 51L2 48L8 18', C.blue) + poly('22 8L32 14L42 8L38 4L26 4', C.blueLight)
    + line('M18 26h28M18 36h28M18 46h28M6 32l9 2M58 32l-9 2', C.ink, 1.6) + line('M32 15v42', C.brassLight, 2.5),
  full_metal_jacket:
    line('M4 32h30', C.brassLight, 3) + line('M9 25h12M9 39h12', C.brassLight, 2)
    + poly('21 8L29 5L29 59L21 56', C.steel) + poly('29 5L32 7L32 57L29 59', C.steelDark)
    + poly('37 8L45 5L45 59L37 56', C.steel) + poly('45 5L48 7L48 57L45 59', C.steelDark)
    + poly('19 32L23 25L30 23L34 28L33 37L28 41L22 38', C.ink) + poly('35 32L39 25L46 23L50 28L49 37L44 41L38 38', C.ink)
    + at(45, 32, 90, 0.85, bullet),
  heavy_rounds: at(24, 32, 0, 1.6, bullet) + at(49, 46, 0, 0.75, bullet) + line('M42 22l7 -8l7 8M49 15v14', C.redLight, 3.5),
  glass_cannon:
    `<g opacity=".92">${poly('10 22L48 10L54 28L18 42L9 36', C.blue)}${poly('10 22L48 10L50 17L12 30', C.blueLight)}</g>`
    + poly('47 7L54 6L60 27L54 31', C.blueLight) + poly('52 7L54 6L60 27L58 28', C.bone)
    + line('M28 16l3 7l-5 4l5 9M31 23l7 1', C.ink, 2)
    + ring(24, 45, 11, C.leather, 5) + line('M24 35v20M14 45h20', C.leatherLight, 2.5) + circle(24, 45, 3.5, C.brass)
    + poly('33 44L56 57L46 57L31 50', C.leatherDark),
  overdrive:
    `<path d="M7 46A26 26 0 1 1 57 46L48 43A17 17 0 1 0 16 43z" fill="${C.steelDark}"/>`
    + `<path d="M7 46A26 26 0 0 1 14 20L21 26A17 17 0 0 0 16 43z" fill="${C.green}"/>`
    + `<path d="M14 20A26 26 0 0 1 38 12.700L36 21.500A17 17 0 0 0 21 26z" fill="${C.brass}"/>`
    + `<path d="M38 12.700A26 26 0 0 1 57 46L48 43A17 17 0 0 0 36 21.500z" fill="${C.red}"/>`
    + poly('29 40L52 25L35 45', C.bone) + circle(32, 42, 6, C.steelLight) + circle(32, 42, 2.5, C.gun)
    + line('M22 56h20', C.redLight, 4),

  // ---- performance upgrades
  field_medic:
    line('M23 18v-7h18v7', C.steelLight, 4) + rect(6, 17, 52, 38, C.bone, 3) + rect(6, 43, 52, 12, C.boneDark, 3) + rect(6, 17, 52, 5, '#ffffff', 2)
    + plus(32, 36, 14, C.red),
  big_game_hunter:
    at(32, 33, 0, 1.55, zombie) + ring(32, 32, 24, C.redLight, 3) + line('M32 2v13M32 49v13M2 32h13M49 32h13', C.redLight, 3),
  scavenger:
    line('M23 13q0 -9 9 -9t9 9', C.leatherLight, 4) + poly('17 13L47 13L53 24L53 58L11 58L11 24', C.leather)
    + poly('17 13L28 13L24 58L11 58L11 24', C.leatherLight) + poly('13 22L51 22L49 34L32 39L15 34', C.leatherDark)
    + rect(28, 33, 8, 10, C.brass) + rect(19, 45, 26, 10, C.leatherDark, 2) + rect(5, 32, 7, 20, C.greenDark, 2) + rect(52, 32, 7, 20, C.greenDark, 2),
  shove:
    rect(7, 34, 12, 17, C.greenDark) + poly('17 32L22 16L28 16L28 32', C.skin) + rect(15, 30, 21, 23, C.skin, 4) + rect(15, 46, 21, 7, C.skinDark, 3)
    + [13, 11, 13, 18].map((y, i) => rect(17 + i * 5, y, 4.200, 26, i % 2 ? C.skin : '#f0bd97', 2)).join('') + poly('34 40L42 32L45 35L38 47', C.skinDark)
    + line('M47 18q7 14 0 28M54 12q10 20 0 40', C.blueLight, 4),
  last_round:
    poly('15 8L49 8L49 58L15 58', C.steelDark) + poly('15 8L22 8L22 58L15 58', C.steel) + rect(25, 13, 20, 40, C.ink, 1)
    + `<g opacity=".28">${circle(35, 33, 19, C.fire)}</g>` + at(35, 33, 0, 1, bullet)
    + line('M5 20l5 3M4 33h6M5 46l5 -3M59 20l-5 3M60 33h-6M59 46l-5 -3', C.fireLight, 3),
  gunslinger: at(33, 32, -18, 1.25, pistol) + at(50, 49, 0, 0.55, poly('0 -20L6 -7L20 -6L9 3L13 17L0 9L-13 17L-9 3L-20 -6L-6 -7', C.brassLight)),
  buckshot:
    at(18, 40, 45, 1, rect(-9, -16, 18, 26, C.red, 1) + rect(-9, -16, 6, 26, C.redLight, 1) + rect(-10, 10, 20, 9, C.brass) + rect(-10, 10, 6, 9, C.brassLight))
    + [[37, 26], [44, 12], [54, 9], [49, 22], [57, 21], [42, 33], [54, 33]].map(([x, y]) => circle(x, y, 3.4, C.steelLight) + circle(x + 1, y + 1, 2.2, C.steel)).join(''),
  bullet_hose:
    at(31, 25, 0, 1.1,
      poly('-20 -8L12 -8L12 4L-20 4', C.steelDark) + poly('-20 -8L12 -8L12 -4L-20 -4', C.steel) + rect(12, -5, 13, 5, C.gun) + rect(4, -12, 3, 4, C.gun)
      + poly('-2 4L6 4L8 22L0 22', C.steel) + poly('-2 4L1 4L3 22L0 22', C.steelLight) + poly('-17 4L-9 4L-11 17L-19 17', C.gun) + line('M-20 -4h-7v11', C.gun, 3.5))
    + line('M54 38Q54 54 41 54', C.greenLight, 3.5) + poly('44 47L44 61L33 54', C.greenLight) + at(16, 54, 90, 0.6, bullet),
  skewer:
    line('M4 60L58 6', C.fireLight, 3.5) + at(15, 47, 0, 0.95, zombie) + at(31, 31, 0, 0.95, zombie) + at(47, 16, 0, 0.95, zombie)
    + poly('63 1L60 13L51 4', C.copperLight) + [[26, 39], [42, 23]].map(([x, y]) => line(`M${x} ${y}l-5 5`, C.redLight, 4)).join(''),
  dead_eye:
    poly('2 32L18 17L32 13L46 17L62 32L46 47L32 51L18 47', C.bone) + poly('2 32L18 47L32 51L46 47L62 32L46 42L32 45L18 42', C.boneDark)
    + circle(32, 32, 14, C.red) + circle(32, 32, 9, C.redDark) + circle(32, 32, 4.5, C.ink)
    + line('M32 6v17M32 41v17M9 32h14M41 32h14', C.ink, 2.5) + circle(28, 27, 2.6, '#ffffff'),
  adrenaline: at(32, 32, 45, 1.1,
    rect(-1.200, -34, 2.400, 14, C.steelLight) + rect(-4, -21, 8, 5, C.steel) + rect(-8, -16, 16, 30, C.steelLight, 1)
    + rect(-6, -6, 12, 18, C.red) + rect(-6, -6, 4, 18, C.redLight) + rect(-11, 13, 22, 4, C.steelDark) + rect(-2, 17, 4, 8, C.steel) + rect(-7, 24, 14, 4, C.steelDark)
    + line('M3 -11h4M3 -5h4M3 1h4M3 7h4', C.gun, 1.6)),
  hamstring:
    poly('25 3L41 3L40 34L56 43L58 51L22 51L24 34', C.leather) + poly('25 3L32 3L31 34L30 51L22 51L24 34', C.leatherLight) + rect(20, 51, 39, 6, C.leatherDark, 1)
    + poly('6 30L58 30L58 38L6 38', C.steelDark) + poly('6 30L58 30L58 33L6 33', C.steel)
    + [8, 18, 28, 38, 48].map((x) => poly(`${x} 30L${x + 4} 20L${x + 8} 30`, C.steelLight)).join('') + line('M6 36L3 50L10 60', C.steel, 3),
  chain_reaction: at(24, 38, 0, 1.05, blast) + at(48, 17, 20, 0.62, blast) + at(53, 47, 50, 0.45, blast),
  incendiary:
    poly('32 2L40 14L46 11L54 30L53 45L43 60L21 60L11 45L11 30L18 17L23 22', C.red)
    + poly('32 14L38 25L43 23L48 37L46 49L39 57L25 57L18 48L17 36L22 28L26 32', C.fire) + poly('32 28L41 42L37 55L27 55L23 42', C.fireLight)
    + at(32, 40, 0, 1.25, poly('-8 -4L-7 -12L0 -21L7 -12L8 -4L8 19L-8 19', C.redDark) + bullet),
  last_stand:
    poly('10 58L10 24L18 11L30 7L42 11L49 24L49 58', C.steelDark) + poly('10 58L10 24L18 11L30 7L30 58', C.steel)
    + line('M20 25h19M20 32h12', C.gun, 3) + poly('2 58L10 52L52 52L62 58', C.greenDark)
    + poly('36 56L38 40L50 40L52 56', C.skinDark) + rect(33, 24, 22, 17, C.skin, 4) + line('M38.500 26v7M44 25v8M49.500 26v7', C.skinDark, 1.8) + rect(33, 34, 13, 7, '#f0bd97', 3)
    + line('M35 18l-4 -6M44 17v-8M53 18l4 -6', C.fireLight, 3),

  // ---- when nothing is left to offer
  supply_drop:
    poly('4 26L12 10L32 3L52 10L60 26L46 22L32 26L18 22', C.red) + poly('4 26L12 10L32 3L18 22', C.redLight) + poly('60 26L52 10L32 3L46 22', C.redDark)
    + line('M5 26L22 40M18 22L25 40M46 22L39 40M59 26L42 40', C.boneDark, 1.5)
    + rect(17, 39, 30, 22, C.leather) + rect(17, 39, 30, 5, C.leatherLight) + plus(32, 51, 6, C.bone),
};

export const iconSvg = (id: string) => `<svg viewBox="0 0 64 64" aria-hidden="true">${ICONS[id]}</svg>`;
