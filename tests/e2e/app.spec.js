const { test, expect } = require('@playwright/test');
const fs   = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const INDEX = pathToFileURL(path.join(__dirname, '../../index.html')).href;

const encStatus = page => page.locator('#panel-encode .status');
const decStatus = page => page.locator('#panel-decode .status');

// A noisy gradient, made in the browser so that no binary fixtures are needed
async function picture(page, width = 300, height = 200, type = 'image/png') {
  const base64 = await page.evaluate(([width, height, type]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(width, height);
    for (let i = 0; i < img.data.length; i++)
      img.data[i] = i % 4 === 3 ? 255 : 60 + (i / img.data.length) * 120 + Math.random() * 12;
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL(type).split(',')[1];
  }, [width, height, type]);
  return { name: 'cover.png', mimeType: type, buffer: Buffer.from(base64, 'base64') };
}

async function encode(page, { text = '', file, cover } = {}) {
  await page.setInputFiles('#encFile', cover || await picture(page));
  await expect(page.locator('#encBtn')).toBeEnabled();
  await page.fill('#msgInput', text);
  if (file) {
    await page.setInputFiles('#attachFile', file);
    await expect(page.locator('#fileChip')).toBeVisible();
  }
  await page.click('#encBtn');
  await expect(encStatus(page)).toContainText('Message hidden');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#dlBtn')]);
  return {
    key: await page.inputValue('#encKey'),
    png: { name: download.suggestedFilename(), mimeType: 'image/png', buffer: fs.readFileSync(await download.path()) },
  };
}

async function decode(page, png, key) {
  await page.click('#tab-decode');
  await page.setInputFiles('#decFile', png);
  await expect(page.locator('#decBtn')).toBeEnabled();
  await page.fill('#decKey', key);
  await page.click('#decBtn');
}


for (const [name, url] of [['served', '/'], ['opened from disk', INDEX]]) {
  test(`text and file round trip, ${name}`, async ({ page }) => {
    await page.goto(url);
    const bytes = Buffer.from(Array.from({ length: 5000 }, (_, i) => i * 7 % 256));
    const { png, key } = await encode(page, {
      text: 'Grüße 🔐 مرحبا',
      file: { name: 'notes.zip', mimeType: 'application/zip', buffer: bytes },
    });
    await decode(page, png, key);
    await expect(decStatus(page)).toHaveText('Message and file decrypted and verified.');
    await expect(page.locator('#revContent')).toHaveText('Grüße 🔐 مرحبا');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#revFileLink')]);
    expect(download.suggestedFilename()).toBe('notes.zip');
    expect(fs.readFileSync(await download.path()).equals(bytes)).toBe(true);
  });
}

test('makes no request to another host and breaks no content policy', async ({ page }) => {
  const outside = [], errors = [];
  page.on('request', r => { if (!/^(http:\/\/localhost:8000\/|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  const { png, key } = await encode(page, { text: 'hello' });
  await decode(page, png, key);
  await expect(decStatus(page)).toHaveText('Message decrypted and verified.');
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.fonts.check('15px "IBM Plex Sans"', 'StegoVault'))).toBe(true);
  expect(await page.evaluate(() => fetch('/').then(() => 'sent', () => 'blocked'))).toBe('blocked');
});

test('wrong key and recompressed picture are rejected', async ({ page }) => {
  await page.goto('/');
  const { png, key } = await encode(page, { text: 'hello' });
  await decode(page, png, 'A'.repeat(43));
  await expect(decStatus(page)).toContainText('Wrong key');
  const jpeg = await page.evaluate(() => {
    const canvas = document.getElementById('decCanvas');
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
  });
  await decode(page, { name: 'sent.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') }, key);
  await expect(decStatus(page)).toContainText('Wrong key');
  await expect(page.locator('#revealed')).toBeHidden();
});

test('capacity limit is exact', async ({ page }) => {
  await page.goto('/');
  const cover = await picture(page, 100, 100);
  const limit = Math.floor(100 * 100 * 3 / 8) - 32 - 9;
  const { png, key } = await encode(page, { cover, text: 'x'.repeat(limit) });
  await page.fill('#msgInput', 'x'.repeat(limit + 1));
  await page.click('#encBtn');
  await expect(encStatus(page)).toContainText('Use a bigger picture');
  await decode(page, png, key);
  await expect(page.locator('#revContent')).toHaveText('x'.repeat(limit));
});

test('unreadable picture shows an error on both tabs', async ({ page }) => {
  await page.goto('/');
  const broken = { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') };
  await page.setInputFiles('#encFile', broken);
  await expect(encStatus(page)).toContainText('Could not open broken.png');
  await expect(page.locator('#encBtn')).toBeDisabled();
  await page.click('#tab-decode');
  await page.setInputFiles('#decFile', broken);
  await expect(decStatus(page)).toContainText('Could not open broken.png');
});

test('failed PNG export and oversized canvas show an error and allow a retry', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#encFile', await picture(page));
  await page.fill('#msgInput', 'hello');
  await page.evaluate(() => {
    window.realToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = done => done(null);
  });
  await page.click('#encBtn');
  await expect(encStatus(page)).toContainText('could not process the picture');
  await expect(page.locator('#outActions')).toBeHidden();

  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = window.realToBlob;
    window.realRead = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = (x, y, w, h) => new ImageData(w, h);
  });
  await page.click('#newKeyBtn');
  await page.click('#encBtn');
  await expect(encStatus(page)).toContainText('could not process the picture');

  await page.evaluate(() => { CanvasRenderingContext2D.prototype.getImageData = window.realRead; });
  await page.click('#encBtn');
  await expect(encStatus(page)).toContainText('Message hidden');
});

test('a hidden HTML file is only offered as a download', async ({ page }) => {
  await page.goto('/');
  const { png, key } = await encode(page, { file: { name: 'x.html', mimeType: 'text/html', buffer: Buffer.from('<b>x') } });
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    window.blobTypes = {};
    URL.createObjectURL = blob => { const url = create(blob); window.blobTypes[url] = blob.type; return url; };
  });
  await decode(page, png, key);
  await expect(page.locator('#revFileLink')).toHaveAttribute('download', 'x.html');
  expect(await page.evaluate(() => window.blobTypes[document.getElementById('revFileLink').href])).toBe('application/octet-stream');
  await expect(page.locator('#revFileImg')).toBeHidden();
  await expect(page.locator('#revContent')).toBeHidden();
});

test('Reply reuses the key, and tabs work from the keyboard', async ({ page }) => {
  await page.goto('/');
  const { png, key } = await encode(page, { text: 'hello' });
  await page.click('#newKeyBtn');
  await decode(page, png, key);
  await page.click('#replyBtn');
  await expect(page.locator('#encKey')).toHaveValue(key);
  await expect(page.locator('#msgInput')).toBeFocused();

  await page.focus('#tab-encode');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab-decode')).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Decode' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Decode' })).toBeVisible();
  await expect(page.locator('#panel-encode')).toBeHidden();
});
