// Shared state — read and written by encode.js and decode.js
let encImg  = null;
let encBlob = null;
let decImgEl = null;


const tabs = Array.from(document.querySelectorAll('.tab-btn'));

function selectTab(btn) {
  for (const tab of tabs) {
    const on = tab === btn;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    document.getElementById('panel-' + tab.dataset.tab).classList.toggle('active', on);
  }
}

tabs.forEach((btn, i) => {
  btn.addEventListener('click', () => selectTab(btn));
  btn.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next);
    next.focus();
  });
});


// Drag-and-drop — called by encode.js and decode.js with their own handlers
function setupDrop(zoneId, logId, handler) {
  const zone = document.getElementById(zoneId);
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('over');
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (file.type.startsWith('image/')) handler(file);
    else log(logId, `${file.name} is not a picture.`, 'er');
  });
}


// Loads a picture, or reports why it could not be opened
function openImage(file, logId, onLoad) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload  = () => onLoad(img, url);
  img.onerror = () => {
    URL.revokeObjectURL(url);
    log(logId, `Could not open ${file.name}. Use a PNG, JPG or WebP picture.`, 'er');
  };
  img.src = url;
}

// Draws the picture on white and returns its pixels: [R, G, B, A,  R, G, B, A, ...]
function drawPixels(canvas, img) {
  canvas.width  = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  // Browsers leave the canvas blank instead of failing when a picture is over their size limit
  if (imageData.data[3] !== 255) throw new Error('Canvas too large');
  return { ctx, imageData };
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
