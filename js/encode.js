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
setupDrop('encZone', 'encLog', loadEncodeFile);

let attachment = null;
let encName    = '';
let encUrl     = null;
let encoding   = false;


function showEncodePreview(url) {
  if (encUrl) URL.revokeObjectURL(encUrl);
  encUrl = url;
  document.getElementById('encImg').src = url;
}

function loadEncodeFile(file) {
  if (!file) return;
  openImage(file, 'encLog', (img, url) => {
    encImg  = img;
    encBlob = null;
    showEncodePreview(url);
    document.getElementById('encPreview').classList.add('has-image');
    document.getElementById('encInfo').textContent =
      `${file.name} · ${img.width}×${img.height} · ${formatBytes(file.size)}`;
    document.getElementById('encBtn').disabled = encoding;
    document.getElementById('outActions').hidden = true;
    updateCap();
    log('encLog', `Loaded ${file.name} (${img.width}×${img.height}).`, 'nfo');
    log('encLog', `Capacity ${formatBytes(capBytes(img))}`, '');
  });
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
  if (!encImg || encoding) return;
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
  encoding = true;
  encBtn.disabled = true;
  try {
    await hideMessage(encImg, keyBytes, msg, attachment);
  } catch {
    log('encLog', 'This browser could not process the picture. Try a smaller one.', 'er');
  } finally {
    encoding = false;
    encBtn.disabled = false;
  }
}

async function hideMessage(img, keyBytes, msg, file) {
  log('encLog', 'Encrypting and hiding message…', 'nfo');
  log('encLog', 'HKDF-SHA-256 → AES-256 key + 128-bit pattern seed', '');
  if (file) log('encLog', `File ${file.name} · ${file.type} · ${formatBytes(file.bytes.length)}`, '');

  const { aesKey, seed } = await deriveVault(keyBytes);
  const packed  = packMessage(msg, file);
  const payload = await sealBytes(aesKey, packed);
  const bits    = toBits(payload);

  log('encLog', `${formatBytes(packed.length)} content → ${formatBytes(payload.length - LEN_BYTES - IV_BYTES)} AES-256-GCM ciphertext`, '');
  log('encLog', `${payload.length.toLocaleString()} B payload → ${bits.length.toLocaleString()} bits`, '');
  log('encLog', `Header bits ${bits.slice(0, 32).join('')}`, 'bin');

  const canvas = document.getElementById('encCanvas');
  const { ctx, imageData } = drawPixels(canvas, img);
  const total = canvas.width * canvas.height * 3;
  const slots = pickSlots(seed, total, bits.length);

  log('encLog', `Scattering across ${total.toLocaleString()} RGB channels`, '');

  // Chunked to keep the browser responsive on large images
  const CHUNK_SIZE = 262144;
  for (let at = 0; at < bits.length; at += CHUNK_SIZE) {
    embedBits(imageData.data, slots, bits, at, Math.min(at + CHUNK_SIZE, bits.length));
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  ctx.putImageData(imageData, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG export failed');
  if (img !== encImg) return;  // another picture was loaded in the meantime

  encBlob = blob;
  encName = outputName();
  showEncodePreview(URL.createObjectURL(blob));
  log('encLog', `${bits.length.toLocaleString()} bits written (LSB matching)`, '');
  log('encLog', 'Message hidden. Download or share the PNG as a file.', 'ok');
  document.getElementById('shareBtn').hidden = !canShareFiles();
  document.getElementById('outActions').hidden = false;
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
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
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
