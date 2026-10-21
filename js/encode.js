document.getElementById('encFile').addEventListener('change', e => loadEncodeFile(e.target.files[0]));
document.getElementById('encBtn').addEventListener('click', encodeImage);
document.getElementById('dlBtn').addEventListener('click', downloadPNG);
document.getElementById('shareBtn').addEventListener('click', sharePNG);
document.getElementById('msgInput').addEventListener('input', updateCap);
document.getElementById('newKeyBtn').addEventListener('click', newKey);
document.getElementById('copyKeyBtn').addEventListener('click', copyKey);
document.getElementById('attachBtn').addEventListener('click', () => document.getElementById('attachFile').click());
document.getElementById('attachFile').addEventListener('change', e => attachFile(e.target.files[0]));
document.getElementById('fileChipX').addEventListener('click', clearAttachment);
document.getElementById('encKey').value = generateKey();
setupDrop('encZone', loadEncodeFile);

let attachment = null;
let encName    = '';


function loadEncodeFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    encImg  = img;
    encBlob = null;
    document.getElementById('encImg').src = url;
    document.getElementById('encPreview').classList.add('has-image');
    document.getElementById('encInfo').textContent =
      `${file.name} · ${img.width}×${img.height} · ${formatBytes(file.size)}`;
    document.getElementById('encBtn').disabled = false;
    document.getElementById('outActions').style.display = 'none';
    updateCap();
    log('encLog', `Loaded ${file.name} (${img.width}×${img.height}).`, 'nfo');
    log('encLog', `Capacity ${formatBytes(capBytes(img))}`, '');
  };
  img.src = url;
}


async function attachFile(file) {
  if (!file) return;
  attachment = {
    name:  Array.from(file.name).slice(-120).join(''),
    type:  file.type.length < 128 && /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream',
    bytes: new Uint8Array(await file.arrayBuffer()),
  };
  document.getElementById('attachFile').value = '';
  document.getElementById('fileChipName').textContent = attachment.name;
  document.getElementById('fileChipSize').textContent = formatBytes(attachment.bytes.length);
  document.getElementById('fileChip').hidden = false;
  updateCap();
  log('encLog', `Attached ${attachment.name} (${formatBytes(attachment.bytes.length)}).`, 'nfo');
}

function clearAttachment() {
  if (!attachment) return;
  attachment = null;
  document.getElementById('fileChip').hidden = true;
  updateCap();
  log('encLog', 'Attachment removed.', 'nfo');
}


function newKey() {
  document.getElementById('encKey').value = generateKey();
  log('encLog', 'New 256-bit key generated.', 'nfo');
}

function copyKey() {
  const input    = document.getElementById('encKey');
  const fallback = () => {
    input.select();
    log('encLog', 'Clipboard blocked. Key selected, press Ctrl+C to copy.', 'nfo');
  };
  if (!navigator.clipboard) return fallback();
  navigator.clipboard.writeText(input.value)
    .then(() => log('encLog', 'Key copied to clipboard.', 'ok'), fallback);
}


function capBytes(img) {
  return Math.floor((img.width * img.height * 3) / 8) - OVERHEAD - PACK_BYTES;
}

function updateCap() {
  if (!encImg) return;
  const used = contentSize(document.getElementById('msgInput').value, attachment);
  const cap  = Math.max(capBytes(encImg), 0);
  const pct  = cap ? Math.min((used / cap) * 100, 100) : 100;
  document.getElementById('capFill').style.width = pct + '%';
  document.getElementById('capFill').className =
    'cap-fill' + (pct > 90 ? ' crit' : pct > 70 ? ' warn' : '');
  document.getElementById('capTxt').textContent =
    `${formatBytes(used)} / ${formatBytes(cap)} (${pct.toFixed(1)}%)`;
}


async function encodeImage() {
  if (!encImg) return;
  if (!crypto.subtle)
    return log('encLog', 'Web Crypto unavailable. Open the site over https:// or localhost.', 'er');

  const msg      = document.getElementById('msgInput').value;
  if (!msg.trim() && !attachment) return log('encLog', 'Type a message or attach a file.', 'er');

  const keyBytes = parseKey(document.getElementById('encKey').value);
  if (!keyBytes) return log('encLog', 'Invalid key. Paste a 43-character key or press New Key.', 'er');

  const size = contentSize(msg, attachment);
  const cap  = capBytes(encImg);
  if (size > cap)
    return log('encLog',
      `${attachment ? 'Message and file need' : 'Message needs'} ${formatBytes(size)}, ` +
      `this image holds ${formatBytes(Math.max(cap, 0))}. Use a bigger picture.`, 'er');

  const encBtn = document.getElementById('encBtn');
  encBtn.disabled = true;

  log('encLog', 'Encrypting and hiding message…', 'nfo');
  log('encLog', 'HKDF-SHA-256 → AES-256 key + 128-bit pattern seed', '');
  if (attachment) log('encLog', `File ${attachment.name} · ${attachment.type} · ${formatBytes(attachment.bytes.length)}`, '');

  const { aesKey, seed } = await deriveVault(keyBytes);
  const payload = await sealBytes(aesKey, packMessage(msg, attachment));

  // Flatten bytes to bits, MSB first
  const bits = new Uint8Array(payload.length * 8);
  for (let b = 0; b < payload.length; b++)
    for (let i = 7; i >= 0; i--) bits[b * 8 + 7 - i] = (payload[b] >> i) & 1;

  log('encLog', `${formatBytes(size)} content → ${formatBytes(payload.length - LEN_BYTES - IV_BYTES)} AES-256-GCM ciphertext`, '');
  log('encLog', `${payload.length.toLocaleString()} B payload → ${bits.length.toLocaleString()} bits`, '');
  log('encLog', `Header bits ${bits.slice(0, 32).join('')}`, 'bin');

  const canvas = document.getElementById('encCanvas');
  canvas.width  = encImg.width;
  canvas.height = encImg.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(encImg, 0, 0);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = imageData.data;
  const total = canvas.width * canvas.height * 3;
  const slots = pickSlots(seed, total, bits.length);

  log('encLog', `Scattering across ${total.toLocaleString()} RGB channels`, '');

  // Chunked to keep the browser responsive on large images
  const CHUNK_SIZE = 65536;
  let bitIndex = 0;

  function processChunk() {
    const end = Math.min(bitIndex + CHUNK_SIZE, bits.length);
    for (; bitIndex < end; bitIndex++) {
      const i = slotToIndex(slots[bitIndex]);
      const v = px[i];
      if ((v & 1) !== bits[bitIndex])
        px[i] = v === 0 ? 1 : v === 255 ? 254 : v + (Math.random() < 0.5 ? 1 : -1);
    }

    if (bitIndex < bits.length) {
      setTimeout(processChunk, 0);
    } else {
      ctx.putImageData(imageData, 0, 0);
      canvas.toBlob(blob => {
        encBlob = blob;
        encName = outputName();
        log('encLog', `${bits.length.toLocaleString()} bits written (LSB matching)`, '');
        log('encLog', 'Message hidden. Download or share the PNG as a file.', 'ok');
        runDetect('enc', px);
        document.getElementById('shareBtn').hidden = !canShareFiles();
        document.getElementById('outActions').style.display = '';
        document.getElementById('encImg').src = canvas.toDataURL('image/png');
        encBtn.disabled = false;
      }, 'image/png');
    }
  }

  processChunk();
}


function outputName() {
  const d   = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `IMG_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_` +
         `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
}

function canShareFiles() {
  return !!(navigator.canShare && encBlob &&
    navigator.canShare({ files: [new File([encBlob], encName, { type: 'image/png' })] }));
}

function downloadPNG() {
  if (!encBlob) return;
  const a = document.createElement('a');
  a.href     = URL.createObjectURL(encBlob);
  a.download = encName;
  a.click();
  log('encLog', `Downloading ${a.download}`, 'nfo');
}

async function sharePNG() {
  if (!encBlob) return;
  try {
    await navigator.share({ files: [new File([encBlob], encName, { type: 'image/png' })] });
    log('encLog', `Shared ${encName}`, 'ok');
  } catch (e) {
    if (e.name !== 'AbortError') log('encLog', 'Sharing failed. Use Download PNG instead.', 'er');
  }
}
