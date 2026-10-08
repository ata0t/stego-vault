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


// Terminal logger — cls: 'ok' | 'er' | 'nfo' | 'bin' | ''
function log(id, msg, cls) {
  const body = document.getElementById(id);
  const oldCursor = body.querySelector('.cursor');
  if (oldCursor) oldCursor.remove();

  const line = document.createElement('div');
  line.className = 'll';
  line.innerHTML = `<span class="lp">$</span><span class="lm ${cls}">${escHtml(msg)}</span>`;
  body.appendChild(line);

  const cursor = document.createElement('span');
  cursor.className = 'cursor';
  body.appendChild(cursor);
  body.scrollTop = body.scrollHeight;
}

function escHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}


// Bit-stream pulse animation on the How It Works tab
function animateBits() {
  const el = document.getElementById('bitStreamEl');
  if (!el) return;
  el.querySelectorAll('span.b1, span.b0').forEach((span, i) => {
    setTimeout(() => {
      const orig = span.classList.contains('b1') ? 'var(--ac)' : 'var(--t3)';
      span.style.color = 'var(--t1)';
      setTimeout(() => { span.style.color = orig; }, 260);
    }, i * 52);
  });
}
animateBits();
setInterval(animateBits, 5500);


// Pixel visualisation canvas — appended below the encode terminal
(function buildPixelVis() {
  const canvas = document.createElement('canvas');
  canvas.id = 'visCanvas';
  canvas.width = 200;
  canvas.height = 36;

  const encodeTerm = document.querySelector('#panel-encode .term');
  if (encodeTerm) encodeTerm.appendChild(canvas);

  const ctx = canvas.getContext('2d');

  function drawFrame() {
    ctx.fillStyle = 'oklch(10% 0.006 252)';
    ctx.fillRect(0, 0, 200, 36);
    for (let x = 0; x < 50; x++) {
      const active = Math.random() > 0.6;
      const l = active ? 0.28 + Math.random() * 0.22 : 0.04 + Math.random() * 0.06;
      const g = Math.min(255, Math.floor(l * 255 * (active ? 1.3 : 0.6)));
      const r = Math.min(255, Math.floor(l * 255 * 0.4));
      const b = Math.min(255, Math.floor(l * 255 * 0.6));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x * 4, 0, 3, 35);
    }
    requestAnimationFrame(drawFrame);
  }
  drawFrame();
})();


setTimeout(() => {
  log('encLog', 'System ready.', '');
  log('decLog', 'System ready.', '');
}, 350);
