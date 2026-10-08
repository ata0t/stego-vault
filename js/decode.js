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
    document.getElementById('decPreview').style.display = 'block';
    document.getElementById('decInfo').textContent = `${file.name} · ${img.width}×${img.height}`;
    document.getElementById('decBtn').disabled = false;
    document.getElementById('revealed').className = 'revealed';
    log('decLog', `Loaded: ${file.name} (${img.width}×${img.height})`, 'nfo');
    log('decLog', `Ready to scan ${(img.width * img.height).toLocaleString()} pixels.`, '');
  };
  img.src = url;
}


function decodeImage() {
  if (!decImgEl) return;

  log('decLog', '---', '');
  log('decLog', 'Extracting LSBs from all channels...', 'nfo');

  const canvas  = document.getElementById('decCanvas');
  canvas.width  = decImgEl.width;
  canvas.height = decImgEl.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(decImgEl, 0, 0);

  // Flat pixel array: [R, G, B, A,  R, G, B, A, ...]
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

  log('decLog', `Channels: ${px.length.toLocaleString()}`, '');
  log('decLog', `LSB sample: ${Array.from(px.slice(0, 32)).map(v => v & 1).join('')}...`, 'bin');

  const recoveredBytes = [];
  let nullByteRun  = 0;
  let delimiterFound = false;

  for (let i = 0; i + 7 < px.length; i += 8) {
    let byte = 0;
    for (let bit = 0; bit < 8; bit++) byte = (byte << 1) | (px[i + bit] & 1);

    recoveredBytes.push(byte);

    if (byte === 0) {
      if (++nullByteRun >= 3) { delimiterFound = true; break; }
    } else {
      nullByteRun = 0;
    }

    if (recoveredBytes.length > 10 * 1024 * 1024) break; // safety cap for images with no message
  }

  log('decLog', `Scanned ${recoveredBytes.length.toLocaleString()} bytes.`, '');

  if (!delimiterFound) {
    log('decLog', 'No hidden message found.', 'er');
    log('decLog', 'Ensure this PNG was encoded with StegoVault.', '');
    return;
  }

  // Strip the 3 trailing null delimiter bytes before decoding
  const messageBytes = new Uint8Array(recoveredBytes.slice(0, recoveredBytes.length - 3));
  const message      = new TextDecoder('utf-8', { fatal: false }).decode(messageBytes);

  if (!message.trim()) {
    log('decLog', 'Delimiter found but message is empty or unreadable.', 'er');
    return;
  }

  log('decLog', `Delimiter at byte ${recoveredBytes.length}. ${messageBytes.length} bytes recovered.`, 'ok');

  document.getElementById('revContent').textContent = message;
  document.getElementById('revealed').className = 'revealed show';
}
