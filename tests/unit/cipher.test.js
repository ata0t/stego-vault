const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const vm     = require('node:vm');

// cipher.js is a plain browser script, so it is loaded the way a page would load it
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../../js/cipher.js'), 'utf8'));

function picture(width, height, value = () => Math.floor(Math.random() * 256)) {
  const px = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : value();
  return px;
}

async function hide(px, key, text, file = null) {
  const { aesKey, seed } = await deriveVault(parseKey(key));
  const payload = await sealBytes(aesKey, packMessage(text, file));
  embedBits(px, pickSlots(seed, px.length / 4 * 3, payload.length * 8), toBits(payload));
  return payload.length;
}

async function reveal(px, key, length) {
  const { aesKey, seed } = await deriveVault(parseKey(key));
  const payload = readBytes(px, pickSlots(seed, px.length / 4 * 3, length * 8), length);
  const body    = LEN_BYTES + IV_BYTES;
  return unpackMessage(await openBytes(aesKey, payload.slice(LEN_BYTES, body), payload.slice(body)));
}


test('keys are 43 characters, random, and survive pasted whitespace', () => {
  const key = generateKey();
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(key, generateKey());
  assert.deepEqual(parseKey(` ${key.slice(0, 20)}\n${key.slice(20)} `), parseKey(key));
  for (const bad of ['', null, key.slice(1), key + 'A', '!'.repeat(43)]) assert.equal(parseKey(bad), null);
});

test('text and file come back unchanged', async () => {
  const key  = generateKey();
  const px   = picture(120, 80);
  const file = { name: 'Grüße.bin', type: 'application/zip', bytes: crypto.getRandomValues(new Uint8Array(900)) };
  const len  = await hide(px, key, 'Hallo 🔐 مرحبا', file);
  const out  = await reveal(px, key, len);
  assert.equal(out.text, 'Hallo 🔐 مرحبا');
  assert.deepEqual(out.file, file);
});

test('a different key cannot open the message', async () => {
  const px  = picture(120, 80);
  const len = await hide(px, generateKey(), 'secret');
  await assert.rejects(reveal(px, generateKey(), len));
});

test('one changed bit is detected', async () => {
  const key = generateKey();
  const px  = picture(120, 80);
  const len = await hide(px, key, 'secret');
  const { seed } = await deriveVault(parseKey(key));
  px[slotToIndex(pickSlots(seed, 120 * 80 * 3, len * 8).at(-1))] ^= 1;
  await assert.rejects(reveal(px, key, len));
});

test('the same message encrypts differently every time', async () => {
  const { aesKey } = await deriveVault(parseKey(generateKey()));
  const text = packMessage('secret', null);
  assert.notDeepEqual(await sealBytes(aesKey, text), await sealBytes(aesKey, text));
});

test('a channel never changes by more than 1, and alpha never changes', async () => {
  for (const value of [() => 0, () => 255, undefined]) {
    const before = picture(60, 60, value);
    const after  = before.slice();
    await hide(after, generateKey(), 'x'.repeat(1200));
    for (let i = 0; i < before.length; i++)
      assert.ok(Math.abs(before[i] - after[i]) <= (i % 4 === 3 ? 0 : 1));
  }
});

test('slots are unique, in range, and a short read is a prefix of a long one', () => {
  const total = 30000;
  for (const count of [32, 1000, 1875, 1876, total]) {
    const slots = pickSlots([1, 2, 3, 4], total, count);
    assert.equal(new Set(slots).size, count);
    assert.ok(slots.every(s => s < total));
    assert.deepEqual(slots.slice(0, 32), pickSlots([1, 2, 3, 4], total, 32));
  }
});

test('LSB matching leaves a weaker pairs-of-values trace than LSB replacement', () => {
  // Mean relative gap inside each pair (2k, 2k+1) of the histogram. Replacement drives it to 0.
  const gap = px => {
    const hist = new Float64Array(256);
    for (let i = 0; i < px.length; i++) if (i % 4 < 3) hist[px[i]]++;
    let sum = 0, pairs = 0;
    for (let k = 0; k < 256; k += 2) {
      const n = hist[k] + hist[k + 1];
      if (n > 50) { sum += Math.abs(hist[k] - hist[k + 1]) / n; pairs++; }
    }
    return sum / pairs;
  };

  // Values around a dark tone, so the histogram has a slope like a real photo
  const cover = picture(400, 300, () => Math.min(255, Math.floor(-12 * Math.log(1 - Math.random()))));
  const total = 400 * 300 * 3;
  const slots = pickSlots([1, 2, 3, 4], total, total);
  const bits  = Uint8Array.from({ length: total }, () => Math.random() < 0.5);

  const matched  = cover.slice();
  const replaced = cover.slice();
  embedBits(matched, slots, bits);
  slots.forEach((slot, b) => { const i = slotToIndex(slot); replaced[i] = (replaced[i] & 0xFE) | bits[b]; });

  assert.ok(gap(matched) > 1.5 * gap(replaced), `matched ${gap(matched)}, replaced ${gap(replaced)}`);
});
