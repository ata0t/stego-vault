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
