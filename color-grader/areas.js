// Selective editing: pick parts of the picture and adjust only those.
// Adjustments run before the look. They apply to photos, not to exported LUTs.
const Areas = (() => {
  const SLIDERS = [
    ['dehaze', 'Dehaze', 0, 1],
    ['highlights', 'Highlights', -1, 1],
    ['exposure', 'Exposure', -2, 2],
    ['contrast', 'Contrast', -1, 1],
    ['clarity', 'Clarity (detail)', 0, 2],
    ['saturation', 'Saturation', -1, 1],
    ['warmth', 'Warmth', -1, 1]
  ];
  let list = [], current = null, tool = null, drag = null, maps = new WeakMap();
  const el = id => document.getElementById(id);
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const context = c => c.getContext('2d', { willReadFrequently: true });

  // Masks are white shapes on a transparent canvas at preview size (alpha = how selected)
  function newArea() {
    const a = { mask: make(view.width, view.height), values: {} };
    for (const s of SLIDERS) a.values[s[0]] = 0;
    list.push(a);
    current = a;
    refresh();
    return a;
  }

  // Soft, low resolution maps of the picture: haze veil (darkest channel) and brightness
  function softMaps(img) {
    if (maps.has(img)) return maps.get(img);
    const w = img.width, h = img.height, sw = 480, sh = Math.max(1, Math.round(h * sw / w));
    const full = make(w, h);
    context(full).putImageData(img, 0, 0);
    const small = make(sw, sh);
    context(small).drawImage(full, 0, 0, sw, sh);
    const d = context(small).getImageData(0, 0, sw, sh);
    for (let i = 0; i < d.data.length; i += 4) {
      const r = d.data[i], g = d.data[i + 1], b = d.data[i + 2];
      d.data[i] = Math.min(r, g, b);
      d.data[i + 1] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    context(small).putImageData(d, 0, 0);
    const soft = make(sw, sh);
    context(soft).filter = 'blur(6px)';
    context(soft).drawImage(small, 0, 0);
    const big = make(w, h);
    context(big).drawImage(soft, 0, 0, w, h);
    const result = context(big).getImageData(0, 0, w, h).data;
    maps.set(img, result);
    return result;
  }

  function apply(img) {
    const active = list.filter(a => SLIDERS.some(s => a.values[s[0]]));
    if (!active.length) return img;
    const w = img.width, h = img.height, soft = softMaps(img);
    const out = new ImageData(new Uint8ClampedArray(img.data), w, h), d = out.data;
    for (const a of active) {
      const scaled = make(w, h);
      context(scaled).drawImage(a.mask, 0, 0, w, h);
      const mask = context(scaled).getImageData(0, 0, w, h).data;
      const v = a.values;
      const gain = Math.pow(2, v.exposure / 2.2);
      for (let i = 0; i < d.length; i += 4) {
        const m = mask[i + 3] / 255;
        if (!m) continue;
        let r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        if (v.dehaze) {
          const veil = v.dehaze * 0.8 * soft[i] / 255, k = 1 / (1 - veil);
          r = (r - veil) * k; g = (g - veil) * k; b = (b - veil) * k;
          const lift = veil * 0.12; // keep it from going muddy
          r += lift; g += lift; b += lift;
          const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b, calm = veil * 0.45; // haze recovery turns blue otherwise
          r += (grey - r) * calm; g += (grey - g) * calm; b += (grey - b) * calm;
        }
        if (v.clarity) {
          const detail = (0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2] - soft[i + 1]) / 255 * v.clarity;
          r += detail; g += detail; b += detail;
        }
        r *= gain * (1 + 0.12 * v.warmth); g *= gain; b *= gain * (1 - 0.12 * v.warmth);
        let y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (v.highlights) {
          const t = Math.min(1, Math.max(0, (y - 0.35) / 0.65));
          const shift = v.highlights * 0.3 * t * t * (3 - 2 * t);
          r += shift; g += shift; b += shift; y += shift;
        }
        if (v.contrast) {
          const c = 1 + v.contrast * 0.6;
          r = (r - 0.55) * c + 0.55; g = (g - 0.55) * c + 0.55; b = (b - 0.55) * c + 0.55;
          y = (y - 0.55) * c + 0.55;
        }
        if (v.saturation) {
          const s = 1 + v.saturation;
          r = y + (r - y) * s; g = y + (g - y) * s; b = y + (b - y) * s;
        }
        d[i] += (r * 255 - d[i]) * m;
        d[i + 1] += (g * 255 - d[i + 1]) * m;
        d[i + 2] += (b * 255 - d[i + 2]) * m;
      }
    }
    return out;
  }

  function dab(x, y) {
    const g = context(current.mask), radius = +el('brushSize').value / 100 * view.width / 2;
    const fill = g.createRadialGradient(x, y, radius * 0.4, x, y, radius);
    fill.addColorStop(0, 'rgba(255,255,255,1)');
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalCompositeOperation = el('erase').checked ? 'destination-out' : 'source-over';
    g.fillStyle = fill;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    g.globalCompositeOperation = 'source-over';
  }

  // Select the connected region that looks like the clicked spot
  function magic(x, y) {
    const w = source.width, h = source.height, d = source.data;
    const start = (Math.round(y) * w + Math.round(x));
    const seed = [d[start * 4], d[start * 4 + 1], d[start * 4 + 2]];
    const limit = (+el('tolerance').value) ** 2 * 3;
    const found = new ImageData(w, h), seen = new Uint8Array(w * h), stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop(), i = p * 4;
      if ((d[i] - seed[0]) ** 2 + (d[i + 1] - seed[1]) ** 2 + (d[i + 2] - seed[2]) ** 2 > limit) continue;
      found.data.fill(255, i, i + 4);
      const px = p % w;
      for (const n of [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, p - w, p + w])
        if (n >= 0 && n < w * h && !seen[n]) { seen[n] = 1; stack.push(n); }
    }
    const hard = make(w, h);
    context(hard).putImageData(found, 0, 0);
    const g = context(current.mask);
    g.globalCompositeOperation = el('erase').checked ? 'destination-out' : 'source-over';
    g.filter = 'blur(2px)';
    g.drawImage(hard, 0, 0);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-over';
  }

  // Full strength where the drag starts, fading out to where it ends
  function gradient(from, to) {
    const g = context(current.mask);
    g.clearRect(0, 0, view.width, view.height);
    const fill = g.createLinearGradient(from.x, from.y, to.x, to.y);
    fill.addColorStop(0, 'rgba(255,255,255,1)');
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fill;
    g.fillRect(0, 0, view.width, view.height);
  }

  function overlay() {
    if (!tool || !current || !el('showMask').checked) return;
    const red = make(view.width, view.height), g = context(red);
    g.drawImage(current.mask, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = 'rgba(255,40,60,0.45)';
    g.fillRect(0, 0, view.width, view.height);
    ctx.drawImage(red, 0, 0);
  }

  function refresh() {
    const select = el('areaList');
    select.length = 0;
    list.forEach((a, i) => select.add(new Option('Area ' + (i + 1), i)));
    if (current) select.value = list.indexOf(current);
    el('areaPanel').hidden = !current;
    if (current) for (const s of SLIDERS) el('a_' + s[0]).value = current.values[s[0]];
  }

  function setTool(name) {
    tool = tool === name ? null : name;
    for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === tool);
    view.style.cursor = tool ? 'crosshair' : '';
    view.style.touchAction = tool ? 'none' : '';
    el('brushRow').hidden = tool !== 'brush';
    el('magicRow').hidden = tool !== 'magic';
    el('hint').textContent = {
      brush: 'Paint over the part you want to change.',
      magic: 'Click the thing you want. Click again nearby to add more.',
      gradient: 'Drag from where the effect should be strongest to where it should stop.'
    }[tool] || 'Pick a tool to edit just one part of your photo.';
    if (tool) {
      el('split').value = 0;
      el('showMask').checked = true;
      if (!current) newArea();
    }
    if (graded) draw();
  }

  function reset() {
    list = []; current = null; maps = new WeakMap();
    if (tool) setTool(tool);
    refresh();
  }

  function init() {
    for (const [key, label, min, max] of SLIDERS) {
      el('areaSliders').insertAdjacentHTML('beforeend',
        `<div><label>${label}</label><input type="range" id="a_${key}" min="${min}" max="${max}" step="0.01" value="0"></div>`);
      el('a_' + key).oninput = e => {
        current.values[key] = +e.target.value;
        el('showMask').checked = false;
        update();
      };
    }
    for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
    el('newArea').onclick = () => { newArea(); el('showMask').checked = true; if (graded) draw(); };
    el('deleteArea').onclick = () => {
      list.splice(list.indexOf(current), 1);
      current = list[list.length - 1] || null;
      if (!current && tool) setTool(tool);
      refresh();
      update();
    };
    el('areaList').onchange = e => { current = list[+e.target.value]; refresh(); draw(); };
    el('showMask').onchange = () => draw();

    const point = e => {
      const box = view.getBoundingClientRect();
      return {
        x: Math.min(view.width - 1, Math.max(0, (e.clientX - box.left) * view.width / box.width)),
        y: Math.min(view.height - 1, Math.max(0, (e.clientY - box.top) * view.height / box.height))
      };
    };
    view.onpointerdown = e => {
      if (!tool || !current) return;
      view.setPointerCapture(e.pointerId);
      el('showMask').checked = true;
      const p = point(e);
      if (tool === 'magic') { magic(p.x, p.y); update(); return; }
      drag = p;
      if (tool === 'brush') { dab(p.x, p.y); draw(); }
    };
    view.onpointermove = e => {
      if (!drag) return;
      const p = point(e);
      if (tool === 'gradient') gradient(drag, p);
      else {
        const gap = Math.max(1, +el('brushSize').value / 100 * view.width / 10);
        const steps = Math.ceil(Math.hypot(p.x - drag.x, p.y - drag.y) / gap);
        for (let i = 1; i <= steps; i++) dab(drag.x + (p.x - drag.x) * i / steps, drag.y + (p.y - drag.y) * i / steps);
        drag = p;
      }
      draw();
    };
    view.onpointerup = view.onpointercancel = () => { if (drag) { drag = null; update(); } };
  }

  return { init, apply, overlay, reset };
})();
