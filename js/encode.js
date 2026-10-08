document.getElementById('encFile').addEventListener('change', e => loadEncodeFile(e.target.files[0]));
document.getElementById('encBtn').addEventListener('click', encodeImage);
document.getElementById('dlBtn').addEventListener('click', downloadPNG);
document.getElementById('msgInput').addEventListener('input', updateCap);
setupDrop('encZone', loadEncodeFile);


function loadEncodeFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    encImg  = img;
    encBlob = null;
    document.getElementById('encImg').src = url;
    document.getElementById('encPreview').style.display = 'block';
    document.getElementById('encInfo').textContent =
      `${file.name} · ${img.width}×${img.height} · ${(file.size / 1024).toFixed(1)} KB`;
    document.getElementById('encBtn').disabled = false;
    document.getElementById('dlBtn').style.display = 'none';
    updateCap();
    log('encLog', `Loaded: ${file.name} (${img.width}×${img.height})`, 'nfo');
    log('encLog', `Capacity: ${capBytes(img).toLocaleString()} bytes available`, '');
  };
  img.src = url;
}


// floor(w × h × 4 channels ÷ 8 bits) − 3 delimiter bytes
function capBytes(img) {
  return Math.floor((img.width * img.height * 4) / 8) - 3;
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


function encodeImage() {
  if (!encImg) return;

  const msg      = document.getElementById('msgInput').value;
  if (!msg.trim()) return log('encLog', 'Message is empty.', 'er');

  const msgBytes = new TextEncoder().encode(msg);
  const cap      = capBytes(encImg);
  if (msgBytes.length > cap)
    return log('encLog', `Message too long: ${msgBytes.length} bytes vs ${cap} byte capacity.`, 'er');

  // Append 3 null bytes as the end-of-message marker
  const payload = new Uint8Array(msgBytes.length + 3);
  payload.set(msgBytes);

  // Flatten bytes to bits, MSB first
  const bits = [];
  for (const byte of payload)
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);

  log('encLog', '---', '');
  log('encLog', `${msgBytes.length} bytes → ${bits.length} bits to inject`, 'nfo');
  log('encLog', `Sample: ${bits.slice(0, 32).join('')}...`, 'bin');

  const canvas = document.getElementById('encCanvas');
  canvas.width  = encImg.width;
  canvas.height = encImg.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(encImg, 0, 0);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = imageData.data;

  log('encLog', `Writing into ${(canvas.width * canvas.height).toLocaleString()} pixels...`, '');

  // Chunked to keep the browser responsive on large images
  const CHUNK_SIZE = 8000;
  let channelIndex = 0;
  let lastLoggedPct = -1;

  function processChunk() {
    const end = Math.min(channelIndex + CHUNK_SIZE, bits.length);
    for (; channelIndex < end; channelIndex++)
      px[channelIndex] = (px[channelIndex] & 0xFE) | bits[channelIndex]; // 0xFE clears LSB

    const pct = Math.floor((channelIndex / bits.length) * 100);
    if (pct !== lastLoggedPct && pct % 25 === 0) {
      lastLoggedPct = pct;
      const noise = Array.from({ length: 16 }, () => (Math.random() > 0.5 ? '1' : '0')).join('');
      log('encLog', `[${pct}%] ${noise}`, 'bin');
    }

    if (channelIndex < bits.length) {
      setTimeout(processChunk, 0);
    } else {
      ctx.putImageData(imageData, 0, 0);
      canvas.toBlob(blob => {
        encBlob = blob;
        log('encLog', `${bits.length} bits written. Null delimiter appended.`, 'ok');
        log('encLog', 'Output PNG ready.', 'ok');
        document.getElementById('dlBtn').style.display = '';
        document.getElementById('encImg').src = canvas.toDataURL('image/png');
      }, 'image/png');
    }
  }

  processChunk();
}


function downloadPNG() {
  if (!encBlob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(encBlob);
  a.download = `stego_${Date.now()}.png`;
  a.click();
  log('encLog', 'Download started.', 'nfo');
}
