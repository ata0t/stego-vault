// Shared state — read and written by encode.js and decode.js
let encImg  = null;
let encBlob = null;
let decImgEl = null;


// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('panel-' + btn.dataset.tab).classList.add('active');
  });
});


// Drag-and-drop — called by encode.js and decode.js with their own handlers
function setupDrop(zoneId, handler) {
  const zone = document.getElementById(zoneId);
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('over');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) handler(file);
  });
}


function log(id, msg, cls) {
  const list = document.getElementById(id);
  const row  = document.createElement('li');
  const time = document.createElement('time');
  const text = document.createElement('span');

  row.className    = `log-row ${cls}`;
  time.textContent = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  text.textContent = msg;
  row.append(time, text);
  list.appendChild(row);
  list.scrollTop = list.scrollHeight;

  if (cls === 'ok' || cls === 'er' || cls === 'nfo') {
    const status = list.closest('.output').querySelector('.status');
    status.textContent  = msg;
    status.dataset.kind = cls;
  }
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}


function gammln(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5;
  t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015;
  for (let j = 0; j < 6; j++) s += c[j] / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}

function gammp(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 200; n++) {
      ap++;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - gammln(a));
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - gammln(a)) * h;
}

function suspicion(px) {
  const hist = new Float64Array(256);
  for (let i = 0; i < px.length; i += 4) { hist[px[i]]++; hist[px[i + 1]]++; hist[px[i + 2]]++; }

  let chi2 = 0, df = 0;
  for (let k = 0; k < 128; k++) {
    const expected = (hist[2 * k] + hist[2 * k + 1]) / 2;
    if (expected < 4) continue;
    chi2 += (hist[2 * k] - expected) ** 2 / expected;
    df++;
  }
  df -= 1;
  if (df < 1) return { score: 0, df: 0 };
  return { score: Math.round((1 - gammp(df / 2, chi2 / 2)) * 100), df };
}

function detectVerdict(score, df) {
  if (df < 1) return 'Not enough tonal variety to judge — try a real photo.';
  if (score < 25) return 'Clean — no classic LSB-replacement signature.';
  if (score < 60) return 'Minor statistical anomaly.';
  return 'Strong hidden-data signature (classic LSB replacement).';
}

function runDetect(prefix, px) {
  const { score, df } = suspicion(px);
  const fill = document.getElementById(prefix + 'DetectFill');
  fill.style.width = score + '%';
  fill.className = 'detect-fill' + (score >= 60 ? ' crit' : score >= 25 ? ' warn' : '');
  document.getElementById(prefix + 'DetectScore').textContent = df < 1 ? '—' : `${score} / 100`;
  document.getElementById(prefix + 'DetectNote').textContent =
    `${detectVerdict(score, df)} Chi-square attack detects classic LSB; modern ML detectors are harder.`;
  document.getElementById(prefix + 'Detect').hidden = false;
}


let scrambleRun = 0;

function scrambleIn(el, text) {
  const chars = Array.from(text);
  const run   = ++scrambleRun;
  if (chars.length > 2000 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = text;
    return;
  }

  const glyphs   = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789#%&*+=?';
  const duration = Math.min(900, 360 + chars.length * 6);
  const start    = performance.now();
  const solid    = document.createElement('span');
  const noise    = document.createElement('span');
  noise.className = 'scramble';
  el.replaceChildren(solid, noise);
  el.setAttribute('aria-busy', 'true');

  function frame(now) {
    if (run !== scrambleRun) return;
    const t     = Math.min((now - start) / duration, 1);
    const front = Math.round((1 - Math.pow(1 - t, 3)) * chars.length);
    solid.textContent = chars.slice(0, front).join('');
    noise.textContent = chars.slice(front)
      .map(c => (/\s/.test(c) ? c : glyphs[Math.random() * glyphs.length | 0])).join('');
    if (t < 1) return requestAnimationFrame(frame);
    el.textContent = text;
    el.removeAttribute('aria-busy');
  }
  requestAnimationFrame(frame);
}


const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent);
document.querySelectorAll('.kbd').forEach(k => { k.textContent = IS_MAC ? '⌘ ↵' : 'Ctrl ↵'; });

function activeTab() {
  return document.querySelector('.tab-panel.active').id === 'panel-decode' ? 'decode' : 'encode';
}

document.addEventListener('paste', e => {
  const file = Array.from(e.clipboardData?.files || []).find(f => f.type.startsWith('image/'));
  if (!file) return;
  if (e.target.closest?.('textarea, input') && e.clipboardData.getData('text/plain')) return;
  e.preventDefault();
  (activeTab() === 'decode' ? loadDecodeFile : loadEncodeFile)(file);
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
  const btn = document.getElementById(activeTab() === 'decode' ? 'decBtn' : 'encBtn');
  if (btn.disabled) return;
  e.preventDefault();
  btn.click();
});
