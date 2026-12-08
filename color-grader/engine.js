// Color engine shared by the app (index.html) and the installer (build.js).
(function (root) {
  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  // Camera profiles: log code value -> scene linear, plus camera gamut -> Rec.709.
  const INPUTS = {
    rec709: { name: 'Normal video (Rec.709)' },
    flog: {
      name: 'Fujifilm F-Log (X-T2)',
      lin: x => x >= 0.100537775223865
        ? (Math.pow(10, (x - 0.790453) / 0.344676) - 0.009468) / 0.555556
        : (x - 0.092864) / 8.735631,
      m: [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187]
    },
    slog3: {
      name: 'Sony S-Log3 (S-Gamut3.Cine)',
      lin: x => x >= 171.2102946929 / 1023
        ? Math.pow(10, (x * 1023 - 420) / 261.5) * 0.19 - 0.01
        : (x * 1023 - 95) * 0.01125 / (171.2102946929 - 95),
      m: [1.6269474, -0.5401385, -0.0868089, -0.1785155, 1.4179409, -0.2394254, -0.0444361, -0.1959199, 1.2403560]
    },
    applelog: {
      name: 'iPhone Apple Log',
      lin: p => {
        const R0 = -0.05641088, c = 47.28711236, Pt = c * Math.pow(0.01 - R0, 2);
        if (p >= Pt) return Math.pow(2, (p - 0.69336945) / 0.08550479) - 0.00964052;
        return Math.sqrt(Math.max(p, 0) / c) + R0;
      },
      m: [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187]
    },
    dlog: {
      name: 'DJI D-Log (not D-Log M)',
      lin: x => x <= 0.14 ? (x - 0.0929) / 6.025 : (Math.pow(10, 3.89616 * x - 2.27752) - 0.0108) / 0.9892,
      m: [1.6746, -0.5797, -0.0949, -0.0981, 1.3340, -0.2359, -0.0410, -0.2430, 1.2840]
    },
    vlog: {
      name: 'Panasonic V-Log',
      lin: x => x < 0.181 ? (x - 0.125) / 5.6 : Math.pow(10, (x - 0.598206) / 0.241514) - 0.00873,
      m: [1.806576, -0.695697, -0.110879, -0.170090, 1.305955, -0.135865, -0.025206, -0.154468, 1.179674]
    }
  };

  // name, label, min, max, default
  const CONTROLS = [
    ['exposure', 'Exposure (stops)', -2, 2, 0],
    ['temp', 'Warmth', -1, 1, 0],
    ['tint', 'Tint (green / magenta)', -1, 1, 0],
    ['contrast', 'Contrast', -0.5, 1, 0],
    ['fade', 'Faded blacks', 0, 1, 0],
    ['rolloff', 'Soft highlights', 0, 1, 0],
    ['saturation', 'Saturation', 0, 2, 1],
    ['density', 'Film color density', 0, 1, 0],
    ['tealorange', 'Teal & orange', 0, 1, 0],
    ['greens', 'Olive greens', 0, 1, 0],
    ['shadowHue', 'Shadow tint color', 0, 360, 210],
    ['shadowAmt', 'Shadow tint amount', 0, 1, 0],
    ['highHue', 'Highlight tint color', 0, 360, 40],
    ['highAmt', 'Highlight tint amount', 0, 1, 0],
    ['filmMix', 'Film print amount', 0, 1, 0],
    ['halation', 'Halation (photos only)', 0, 1, 0],
    ['grain', 'Film grain (photos only)', 0, 1, 0],
    ['sharpen', 'Sharpen (photos only)', 0, 1, 0],
    ['vignette', 'Vignette (photos only)', 0, 1, 0]
  ];

  const LOOKS = {
    'Neutral Clean': { contrast: 0.15, rolloff: 0.3, saturation: 1.05 },
    'Amalfi Coast': { temp: 0.15, contrast: 0.25, rolloff: 0.4, saturation: 1.12, density: 0.35, tealorange: 0.5, highAmt: 0.15 },
    'Tuscan Gold': { temp: 0.4, contrast: 0.2, rolloff: 0.6, density: 0.3, greens: 0.7, highHue: 45, highAmt: 0.35 },
    'Roma Film': { temp: 0.12, contrast: 0.35, fade: 0.2, rolloff: 0.5, saturation: 0.95, density: 0.5, greens: 0.4, shadowHue: 190, shadowAmt: 0.2, highAmt: 0.2 },
    'Venice Teal': { contrast: 0.3, rolloff: 0.4, density: 0.3, tealorange: 0.85, shadowHue: 190, shadowAmt: 0.35 },
    'Positano Pastel': { exposure: 0.2, temp: 0.1, tint: 0.1, contrast: -0.1, fade: 0.35, rolloff: 0.7, saturation: 0.9, highHue: 20, highAmt: 0.2 },
    'Cinque Terre Pop': { contrast: 0.3, rolloff: 0.35, saturation: 1.3, density: 0.45, tealorange: 0.3 },
    'Dolomiti Cool': { temp: -0.25, contrast: 0.3, rolloff: 0.4, saturation: 0.92, density: 0.3, shadowHue: 220, shadowAmt: 0.25 },
    'Sicilia Summer': { temp: 0.3, contrast: 0.4, rolloff: 0.45, saturation: 1.15, density: 0.4, tealorange: 0.35, greens: 0.3 },
    'Dolce Vintage': { temp: 0.25, contrast: 0.05, fade: 0.6, rolloff: 0.7, saturation: 0.8, density: 0.25, greens: 0.5, shadowHue: 160, shadowAmt: 0.2, highHue: 48, highAmt: 0.3 },
    'Notte': { temp: -0.05, contrast: 0.35, fade: 0.1, rolloff: 0.6, density: 0.4, tealorange: 0.6, shadowHue: 225, shadowAmt: 0.3, highHue: 35, highAmt: 0.25 },
    'Cinema Bianco e Nero': { contrast: 0.45, fade: 0.15, rolloff: 0.4, saturation: 0 }
  };

  // Mountain / travel set
  Object.assign(LOOKS, {
    'Summit Neutral': { contrast: 0.1, rolloff: 0.3, film: 'Kodak 2383 D60', filmMix: 0.5 },
    'Summit Orange': { temp: 0.25, contrast: 0.1, rolloff: 0.45, density: 0.3, greens: 0.6, highHue: 32, highAmt: 0.3, film: 'Kodak 2383 D55', filmMix: 0.55 },
    'Summit Orange Teal': { temp: 0.1, contrast: 0.15, rolloff: 0.45, density: 0.35, tealorange: 0.8, greens: 0.4, shadowHue: 192, shadowAmt: 0.25, film: 'Kodak 2383 D60', filmMix: 0.55 },
    'Summit Orange Cine': { temp: 0.15, contrast: 0.2, fade: 0.1, rolloff: 0.6, saturation: 0.92, density: 0.5, tealorange: 0.55, greens: 0.7, highAmt: 0.25, film: 'Kodak 2383 D55', filmMix: 0.75 },
    'Summit Alpine Air': { temp: -0.15, contrast: 0.15, rolloff: 0.4, saturation: 1.05, density: 0.3, shadowHue: 215, shadowAmt: 0.2, film: 'Fujifilm 3513DI D65', filmMix: 0.5 },
    'Summit Golden Peak': { temp: 0.4, contrast: 0.15, rolloff: 0.65, density: 0.25, greens: 0.5, highHue: 42, highAmt: 0.45, film: 'Kodak 2383 D55', filmMix: 0.5 },
    'Summit Pine Forest': { temp: -0.05, contrast: 0.2, fade: 0.08, rolloff: 0.4, saturation: 0.9, density: 0.55, greens: 0.8, shadowHue: 170, shadowAmt: 0.2, film: 'Fujifilm 3513DI D60', filmMix: 0.55 }
  });

  // Film print LUTs are read from the user's own Resolve install (films.js, made by build.js)
  const films = () => (typeof FILMS !== 'undefined' ? FILMS : root.FILMS) || {};

  function sample(lut, size, r, g, b) {
    const n = size - 1, x = [r, g, b].map(v => clamp(v) * n);
    const k = x.map(v => Math.min(n - 1, v | 0)), f = x.map((v, i) => v - k[i]);
    const out = [0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const a = c & 1, d = c >> 1 & 1, e = c >> 2;
      const w = (a ? f[0] : 1 - f[0]) * (d ? f[1] : 1 - f[1]) * (e ? f[2] : 1 - f[2]);
      const at = 3 * ((k[0] + a) + size * ((k[1] + d) + size * (k[2] + e)));
      for (let i = 0; i < 3; i++) out[i] += lut[at + i] * w;
    }
    return out;
  }

  function params(look) {
    const p = { film: '' };
    for (const c of CONTROLS) p[c[0]] = c[4];
    return Object.assign(p, look || {});
  }

  function hueColor(h) { // zero-luma color offset for tinting
    const f = n => { const k = (n + h / 60) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); };
    const c = [f(5), f(3), f(1)], y = luma(c[0], c[1], c[2]);
    return c.map(v => v - y);
  }

  function hueOf(r, g, b) {
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (d < 1e-6) return [0, 0];
    let h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, d / (max || 1)];
  }
  const near = (h, center, width) => 1 - smooth(0, width, Math.abs(((h - center + 540) % 360) - 180));

  // Returns a function (r,g,b in 0..1 camera values) -> graded Rec.709 [r,g,b].
  function makeGrade(p, inputKey, strength) {
    const inp = INPUTS[inputKey];
    const exp = Math.pow(2, p.exposure);
    const wb = [1 + 0.12 * p.temp + 0.04 * p.tint, 1 - 0.08 * p.tint, 1 - 0.14 * p.temp + 0.04 * p.tint];
    const wbY = luma(wb[0], wb[1], wb[2]);
    const sh = hueColor(p.shadowHue), hi = hueColor(p.highHue);
    const tone = x => { // scene linear -> display, highlight roll-off for log footage
      const n = Math.pow(Math.max(x, 0), 1.4);
      return Math.pow(n / (n + 0.734), 1 / 2.4);
    };

    function base(r, g, b) {
      if (!inp.lin) return [r, g, b];
      const l = [inp.lin(r), inp.lin(g), inp.lin(b)], m = inp.m;
      return [0, 3, 6].map(i => tone(m[i] * l[0] + m[i + 1] * l[1] + m[i + 2] * l[2]));
    }

    return function (ri, gi, bi) {
      const start = base(ri, gi, bi);
      let c = start.map((v, i) => v * Math.pow(exp * wb[i] / wbY, 1 / 2.4));

      // Contrast and highlight roll-off act on brightness
      c = c.map(v => {
        let x = clamp(v);
        const s = x * x * (3 - 2 * x);
        x += (s - x) * p.contrast;
        const knee = 0.65;
        if (x > knee) x -= p.rolloff * 0.35 * Math.pow(x - knee, 2) / (1 - knee);
        return x;
      });

      const print = films()[p.film];
      if (print && p.filmMix) { // display -> Cineon log -> film print
        const cin = c.map(v => (685 + 300 * Math.log10(Math.pow(clamp(v), 2.4) * 0.9892 + 0.0108)) / 1023);
        const f = sample(print.data, print.size, cin[0], cin[1], cin[2]);
        const mix = p.filmMix * (inp.lin ? 1 : 0.75);
        c = c.map((v, i) => v + (f[i] - v) * mix);
      }

      let [r, g, b] = c;
      let [h, s] = hueOf(r, g, b);

      if (p.greens) { // pull foliage toward olive
        const w = near(h, 110, 70) * s * p.greens;
        const y = luma(r, g, b);
        r += 0.16 * w * g;
        r += (y - r) * 0.25 * w; g += (y - g) * 0.25 * w; b += (y - b) * 0.25 * w;
      }
      if (p.tealorange) {
        const cool = near(h, 215, 80) * s * p.tealorange;
        g += 0.14 * cool * (b - r); b -= 0.05 * cool * (b - r);
        const warm = near(h, 28, 45) * s * p.tealorange;
        r += 0.05 * warm; b -= 0.04 * warm;
        const y = luma(r, g, b), dark = (1 - smooth(0.1, 0.6, y)) * p.tealorange * 0.06;
        r -= dark; g += dark * 0.2; b += dark * 0.7;
      }

      let y = luma(r, g, b);
      r = y + (r - y) * p.saturation; g = y + (g - y) * p.saturation; b = y + (b - y) * p.saturation;

      if (p.density) { // rich colors get darker, like print film; skin is protected
        const [h2, s2] = hueOf(clamp(r), clamp(g), clamp(b));
        const d = 1 - 0.22 * p.density * s2 * (1 - 0.6 * near(h2, 25, 30));
        r *= d; g *= d; b *= d;
      }

      y = clamp(luma(r, g, b));
      const ws = Math.pow(1 - y, 2) * smooth(0, 0.15, y) * p.shadowAmt * 0.3;
      const wh = Math.pow(y, 2) * (1 - smooth(0.85, 1, y)) * p.highAmt * 0.3;
      let out = [r + sh[0] * ws + hi[0] * wh, g + sh[1] * ws + hi[1] * wh, b + sh[2] * ws + hi[2] * wh];

      const lift = 0.09 * p.fade;
      out = out.map(v => lift + clamp(v) * (1 - lift - 0.03 * p.fade));

      return out.map((v, i) => clamp(start[i] + (v - start[i]) * strength));
    };
  }

  function makeLUT(p, inputKey, strength, size) {
    const grade = makeGrade(p, inputKey, strength);
    const data = new Float32Array(size * size * size * 3);
    let i = 0;
    for (let b = 0; b < size; b++)
      for (let g = 0; g < size; g++)
        for (let r = 0; r < size; r++) {
          const o = grade(r / (size - 1), g / (size - 1), b / (size - 1));
          data[i++] = o[0]; data[i++] = o[1]; data[i++] = o[2];
        }
    return data;
  }

  function toCube(data, size, title) {
    const lines = ['TITLE "' + title.replace(/"/g, '') + '"', 'LUT_3D_SIZE ' + size];
    for (let i = 0; i < data.length; i += 3)
      lines.push(data[i].toFixed(6) + ' ' + data[i + 1].toFixed(6) + ' ' + data[i + 2].toFixed(6));
    return lines.join('\n') + '\n';
  }

  const api = { INPUTS, CONTROLS, LOOKS, params, makeGrade, makeLUT, toCube };
  if (typeof module !== 'undefined') module.exports = api; else root.Grade = api;
})(this);
