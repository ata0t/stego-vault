document.getElementById('encFile').addEventListener('change', e => loadEncodeFile(e.target.files[0]));
document.getElementById('encBtn').addEventListener('click', encodeImage);
document.getElementById('dlBtn').addEventListener('click', downloadPNG);
document.getElementById('msgInput').addEventListener('input', updateCap);
document.getElementById('newKeyBtn').addEventListener('click', newKey);
document.getElementById('copyKeyBtn').addEventListener('click', copyKey);
document.getElementById('encKey').value = generateKey();
setupDrop('encZone', loadEncodeFile);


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
      `${file.name} · ${img.width}×${img.height} · ${(file.size / 1024).toFixed(1)} KB`;
    document.getElementById('encBtn').disabled = false;
    document.getElementById('dlBtn').style.display = 'none';
    updateCap();
    log('encLog', `Loaded ${file.name} (${img.width}×${img.height}).`, 'nfo');
    log('encLog', `Capacity ${capBytes(img).toLocaleString()} bytes`, '');
  };
  img.src = url;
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
  return Math.floor((img.width * img.height * 3) / 8) - OVERHEAD;
}

function updateCap() {
  if (!encImg) return;
  const used = new TextEncoder().encode(document.getElementById('msgInput').value).length;
  const cap  = capBytes(encImg);
  const pct  = Math.min((used / cap) * 100, 100);
  document.getElementById('capFill').style.width = pct + '%';
  document.getElementById('capFill').className =
    'cap-fill' + (pct > 90 ? ' crit' : pct > 70 ? ' warn' : '');
  document.getElementById('capTxt').textContent =
    `${used.toLocaleString()} / ${cap.toLocaleString()} bytes (${pct.toFixed(1)}%)`;
}


async function encodeImage() {
  if (!encImg) return;
  if (!crypto.subtle)
    return log('encLog', 'Web Crypto unavailable. Open the site over https:// or localhost.', 'er');

  const msg      = document.getElementById('msgInput').value;
  if (!msg.trim()) return log('encLog', 'Message is empty.', 'er');

  const keyBytes = parseKey(document.getElementById('encKey').value);
  if (!keyBytes) return log('encLog', 'Invalid key. Paste a 43-character key or press New Key.', 'er');

  const msgBytes = new TextEncoder().encode(msg);
  const cap      = capBytes(encImg);
  if (msgBytes.length > cap)
    return log('encLog', `Message too long: ${msgBytes.length} bytes vs ${cap} byte capacity.`, 'er');

  const encBtn = document.getElementById('encBtn');
  encBtn.disabled = true;

  log('encLog', 'Encrypting and hiding message…', 'nfo');
  log('encLog', 'HKDF-SHA-256 → AES-256 key + 128-bit pattern seed', '');

  const { aesKey, seed } = await deriveVault(keyBytes);
  const payload = await sealMessage(aesKey, msg);

  // Flatten bytes to bits, MSB first
  const bits = [];
  for (const byte of payload)
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);

  log('encLog', `${msgBytes.length} B plaintext → ${payload.length - LEN_BYTES - IV_BYTES} B AES-256-GCM ciphertext`, '');
  log('encLog', `${payload.length} B payload → ${bits.length} bits`, '');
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
  const CHUNK_SIZE = 8000;
  let bitIndex = 0;

  function processChunk() {
    const end = Math.min(bitIndex + CHUNK_SIZE, bits.length);
    for (; bitIndex < end; bitIndex++) {
      const i = slotToIndex(slots[bitIndex]);
      px[i] = (px[i] & 0xFE) | bits[bitIndex]; // 0xFE clears LSB
    }

    if (bitIndex < bits.length) {
      setTimeout(processChunk, 0);
    } else {
      ctx.putImageData(imageData, 0, 0);
      canvas.toBlob(blob => {
        encBlob = blob;
        log('encLog', `${bits.length} bits written`, '');
        log('encLog', 'Message hidden. Download the PNG and send it as a file.', 'ok');
        document.getElementById('dlBtn').style.display = '';
        document.getElementById('encImg').src = canvas.toDataURL('image/png');
        encBtn.disabled = false;
      }, 'image/png');
    }
  }

  processChunk();
}


function downloadPNG() {
  if (!encBlob) return;
  const d   = new Date();
  const pad = n => String(n).padStart(2, '0');
  const a   = document.createElement('a');
  a.href     = URL.createObjectURL(encBlob);
  a.download = `IMG_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_` +
               `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
  a.click();
  log('encLog', `Downloading ${a.download}`, 'nfo');
}
