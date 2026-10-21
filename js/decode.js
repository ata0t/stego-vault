document.getElementById('decFile').addEventListener('change', e => loadDecodeFile(e.target.files[0]));
document.getElementById('decBtn').addEventListener('click', decodeImage);
setupDrop('decZone', loadDecodeFile);


function loadDecodeFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    decImgEl = img;
    document.getElementById('decImg').src = url;
    document.getElementById('decPreview').classList.add('has-image');
    document.getElementById('decInfo').textContent = `${file.name} · ${img.width}×${img.height}`;
    document.getElementById('decBtn').disabled = false;
    document.getElementById('revealed').className = 'revealed';
    log('decLog', `Loaded ${file.name} (${img.width}×${img.height}). Enter the key to decrypt.`, 'nfo');
    log('decLog', `${(img.width * img.height).toLocaleString()} pixels`, '');
  };
  img.src = url;
}


function readBytes(px, slots, count) {
  const bytes = new Uint8Array(count);
  for (let i = 0; i < count * 8; i++)
    bytes[i >> 3] = (bytes[i >> 3] << 1) | (px[slotToIndex(slots[i])] & 1);
  return bytes;
}


async function decodeImage() {
  if (!decImgEl) return;
  if (!crypto.subtle)
    return log('decLog', 'Web Crypto unavailable. Open the site over https:// or localhost.', 'er');

  const keyBytes = parseKey(document.getElementById('decKey').value);
  if (!keyBytes) return log('decLog', 'Invalid key. Paste the 43-character key you were given.', 'er');

  document.getElementById('revealed').className = 'revealed';
  log('decLog', 'Decrypting…', 'nfo');
  log('decLog', 'HKDF-SHA-256 → AES-256 key + 128-bit pattern seed', '');

  const { aesKey, seed } = await deriveVault(keyBytes);

  const canvas  = document.getElementById('decCanvas');
  canvas.width  = decImgEl.width;
  canvas.height = decImgEl.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(decImgEl, 0, 0);

  // Flat pixel array: [R, G, B, A,  R, G, B, A, ...]
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const total    = canvas.width * canvas.height * 3;
  const maxBytes = Math.floor(total / 8);

  log('decLog', `${total.toLocaleString()} RGB channels`, '');

  if (maxBytes < OVERHEAD) return log('decLog', 'Image is too small to hold a message.', 'er');

  const headSlots = pickSlots(seed, total, LEN_BYTES * 8);
  const cipherLen = new DataView(readBytes(px, headSlots, LEN_BYTES).buffer).getUint32(0);

  log('decLog', `Header bits ${Array.from(headSlots, s => px[slotToIndex(s)] & 1).join('')}`, 'bin');

  if (cipherLen < TAG_BYTES || LEN_BYTES + IV_BYTES + cipherLen > maxBytes) {
    log('decLog', 'Wrong key, or this image has no hidden message.', 'er');
    return;
  }

  const payloadLen = LEN_BYTES + IV_BYTES + cipherLen;
  const payload    = readBytes(px, pickSlots(seed, total, payloadLen * 8), payloadLen);

  log('decLog', `${(payloadLen * 8).toLocaleString()} scattered bits gathered`, '');

  let message;
  try {
    message = await openMessage(aesKey, payload.slice(LEN_BYTES, LEN_BYTES + IV_BYTES), payload.slice(LEN_BYTES + IV_BYTES));
  } catch {
    log('decLog', 'Wrong key, or this image was modified or recompressed.', 'er');
    return;
  }

  log('decLog', `AES-256-GCM tag verified · ${(cipherLen - TAG_BYTES).toLocaleString()} B`, '');
  log('decLog', 'Message decrypted and verified.', 'ok');

  document.getElementById('revContent').textContent = message;
  document.getElementById('revealed').className = 'revealed show';
}
