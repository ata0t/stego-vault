const KEY_BYTES = 32;
const LEN_BYTES = 4;
const IV_BYTES  = 12;
const TAG_BYTES = 16;
const OVERHEAD  = LEN_BYTES + IV_BYTES + TAG_BYTES;
const PACK_BYTES = 9;


function toB64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - b64.length % 4) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

function generateKey() {
  return toB64url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));
}

function parseKey(str) {
  const clean = (str || '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(clean)) return null;
  const bytes = fromB64url(clean);
  return bytes.length === KEY_BYTES ? bytes : null;
}


async function deriveVault(keyBytes) {
  const text   = new TextEncoder();
  const master = await crypto.subtle.importKey('raw', keyBytes, 'HKDF', false, ['deriveKey', 'deriveBits']);
  const params = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: text.encode(info) });

  const aesKey = await crypto.subtle.deriveKey(
    params('stegovault-aes'), master, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  const view = new DataView(await crypto.subtle.deriveBits(params('stegovault-pattern'), master, 128));
  const seed = [0, 4, 8, 12].map(i => view.getUint32(i));

  return { aesKey, seed };
}


function sfc32(seed) {
  let [a, b, c, d] = seed;
  return () => {
    const t = (a + b | 0) + d | 0;
    d = d + 1 | 0;
    a = b ^ b >>> 9;
    b = c + (c << 3) | 0;
    c = (c << 21 | c >>> 11) + t | 0;
    return (t >>> 0) / 4294967296;
  };
}

function pickSlots(seed, total, count) {
  const rand  = sfc32(seed);
  const slots = new Uint32Array(count);

  if (count * 16 > total) {
    const pool = new Uint32Array(total);
    for (let i = 0; i < total; i++) pool[i] = i;
    for (let i = 0; i < count; i++) {
      const j  = i + Math.floor(rand() * (total - i));
      slots[i] = pool[j];
      pool[j]  = pool[i];
    }
    return slots;
  }

  const swaps = new Map();
  for (let i = 0; i < count; i++) {
    const j  = i + Math.floor(rand() * (total - i));
    slots[i] = swaps.has(j) ? swaps.get(j) : j;
    swaps.set(j, swaps.has(i) ? swaps.get(i) : i);
    swaps.delete(i);
  }
  return slots;
}

// Slots count R, G and B only. Canvas pixel data also holds alpha, which is never touched.
function slotToIndex(slot) {
  return Math.floor(slot / 3) * 4 + slot % 3;
}

// Most significant bit first
function toBits(bytes) {
  const bits = new Uint8Array(bytes.length * 8);
  for (let i = 0; i < bits.length; i++) bits[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
  return bits;
}

// LSB matching: a channel whose low bit is wrong moves by 1 in a random direction
function embedBits(px, slots, bits, from = 0, to = bits.length) {
  for (let b = from; b < to; b++) {
    const i = slotToIndex(slots[b]);
    const v = px[i];
    if ((v & 1) !== bits[b])
      px[i] = v === 0 ? 1 : v === 255 ? 254 : v + (Math.random() < 0.5 ? 1 : -1);
  }
}

function readBytes(px, slots, count) {
  const bytes = new Uint8Array(count);
  for (let i = 0; i < count * 8; i++)
    bytes[i >> 3] = (bytes[i >> 3] << 1) | (px[slotToIndex(slots[i])] & 1);
  return bytes;
}


function contentSize(text, file) {
  const enc = new TextEncoder();
  return enc.encode(text).length +
    (file ? enc.encode(file.name).length + enc.encode(file.type).length + file.bytes.length : 0);
}

function packMessage(text, file) {
  const enc  = new TextEncoder();
  const body = enc.encode(text);
  const name = enc.encode(file ? file.name : '');
  const type = enc.encode(file ? file.type : '');
  const data = file ? file.bytes : new Uint8Array(0);

  const out  = new Uint8Array(PACK_BYTES + body.length + name.length + type.length + data.length);
  const view = new DataView(out.buffer);
  let at = 0;
  out[at++] = 0;
  out[at++] = 1;
  view.setUint32(at, body.length);  at += 4;
  out.set(body, at);                at += body.length;
  view.setUint16(at, name.length);  at += 2;
  out.set(name, at);                at += name.length;
  out[at++] = type.length;
  out.set(type, at);                at += type.length;
  out.set(data, at);
  return out;
}

function unpackMessage(bytes) {
  const strict = new TextDecoder('utf-8', { fatal: true });
  if (bytes[0] !== 0) return { text: strict.decode(bytes), file: null };
  if (bytes[1] !== 1) throw new Error('Unsupported message format');

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  const textLen = view.getUint32(at);                                at += 4;
  const text    = strict.decode(bytes.subarray(at, at + textLen));   at += textLen;
  const nameLen = view.getUint16(at);                                at += 2;
  const name    = strict.decode(bytes.subarray(at, at + nameLen));   at += nameLen;
  const typeLen = bytes[at++];
  const type    = strict.decode(bytes.subarray(at, at + typeLen));   at += typeLen;

  return { text, file: nameLen ? { name, type, bytes: bytes.slice(at) } : null };
}


async function sealBytes(aesKey, bytes) {
  const iv     = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, bytes));

  const payload = new Uint8Array(LEN_BYTES + IV_BYTES + cipher.length);
  new DataView(payload.buffer).setUint32(0, cipher.length);
  payload.set(iv, LEN_BYTES);
  payload.set(cipher, LEN_BYTES + IV_BYTES);
  return payload;
}

async function openBytes(aesKey, iv, cipher) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipher));
}
