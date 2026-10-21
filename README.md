# StegoVault

StegoVault hides encrypted messages inside ordinary pictures. To anyone else it looks like you and a friend are just sending each other photos, but each picture carries a secret message that only someone with the right key can read.

Everything runs in your browser. Nothing is uploaded anywhere.

## Running it

Open `index.html` in Chrome, Edge or Firefox, or host the folder on any static host such as GitHub Pages.

The encryption uses the browser's Web Crypto API, which only works on `https://`, `localhost` or a page opened from your own computer. If the site says *Web Crypto unavailable*, serve the folder locally:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Sending a secret message

1. Open the **Encode** tab.
2. **Cover image:** drop in a picture, paste one with `Ctrl+V`, or click *browse*. Any PNG, JPG or WebP works. The bigger the picture, the more it can hold.
3. **Secret message:** type your message. You can also click **Attach file** to hide a photo, PDF or zip along with it, or on its own.
4. **Encryption key:** a new random key is filled in for you. Click **Copy** and give it to your friend through a *different* app than the one you'll send the picture with, or tell them in person. If you already share a key with this friend, paste it here instead.
5. Click **Encrypt & hide** (or press `Ctrl+Enter`).
6. Click **Download PNG** or **Share**, then send the picture to your friend **as a file**.

> **Send the picture as a file, not as a photo.** WhatsApp, Instagram, iMessage and most chat apps shrink photos before sending them, which destroys the hidden message. In WhatsApp use *Document*, in Telegram use *Send as file*, or attach it to an email.

## Reading a secret message

1. Open the **Decode** tab.
2. Drop in the PNG you received, or paste it.
3. Paste the key your friend gave you.
4. Click **Decrypt** (or press `Ctrl+Enter`).

The message appears on the right. If a file was hidden too, it shows up with a **Download** button, and pictures are previewed right there.

To answer, click **Reply**. It switches to the Encode tab with the same key already filled in, so you only need to pick a new picture and type.

## The key

- A key is 43 characters long. Anyone who has the key and the picture can read the message, so keep it private.
- Never send the key in the same chat as the pictures.
- You can keep using one key for a whole conversation. Click **New key** whenever you want a fresh one, and send the new key to your friend the same careful way.
- A wrong key, or a picture that was edited or compressed, shows an error instead of the message.

## How much fits

Capacity depends on the picture size:

| Picture | Holds about |
|---|---|
| 1200 × 800 | 350 KB |
| 1920 × 1080 | 760 KB |
| 4000 × 3000 (12 MP phone photo) | 4.3 MB |

The bar under the message box shows how much space you're using.

## How it works

1. **Key → two secrets.** The key is stretched with HKDF-SHA-256 into an AES-256 encryption key and a separate seed for the hiding pattern.
2. **Encryption.** The message (and any file) is encrypted with AES-256-GCM, using a fresh random IV every time. GCM also adds an authentication tag, so a wrong key or a single changed bit is detected.
3. **Scatter pattern.** The seed drives a shuffle that picks which red, green and blue channels in the picture receive each bit. Each chosen channel changes by at most 1 out of 255, which the eye can't see. Without the key, there's no way to know where the bits are.
4. **LSB matching.** When a chosen channel's low bit needs to change, its value is nudged up or down by 1 at random, rather than the low bit being forced. This avoids the statistical fingerprint that the classic chi-square (pairs-of-values) attack looks for, so that attack doesn't flag the picture.
5. **Lossless output.** The result is saved as a PNG, which keeps every pixel exactly as written.

**Detectability meter.** Both tabs show a 0–100 "detectability" score for the picture, measured by running that chi-square attack right in your browser. You can also drop any PNG into the Decode tab to test it. Note that this attack targets classic LSB hiding; detecting LSB matching needs much more advanced tools, so a low score here is reassuring but not a guarantee.

Someone with advanced forensic tools might still suspect a picture contains hidden data, but they can't read it without the key.

## Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+V` / `⌘V` | Paste an image into the open tab |
| `Ctrl+Enter` / `⌘Enter` | Encrypt & hide, or Decrypt |

## Good to know

- Pictures made with the first version of StegoVault (no key) can't be read by this version.
- Browsers that add noise to images for privacy, such as Brave or Firefox with *resistFingerprinting*, can break decoding. Use Chrome, Edge or regular Firefox.
- The **Share** button only appears in browsers that support sharing files, mainly on phones and on Windows.

## Project structure

```
index.html     page layout
style.css      styles (light and dark theme)
js/ui.js       tabs, drag and drop, paste, shortcuts, activity log
js/cipher.js   key handling, encryption, scatter pattern, message format
js/encode.js   Encode tab
js/decode.js   Decode tab
```
