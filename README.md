# StegoVault

[![test](https://github.com/ata0t/stego-vault-public/actions/workflows/test.yml/badge.svg)](https://github.com/ata0t/stego-vault-public/actions/workflows/test.yml)

StegoVault hides an encrypted message or file inside an ordinary picture. The picture looks the same, and only someone with the key can read what is in it. Everything runs in the browser, in plain JavaScript with no runtime dependencies.

**[Try the live demo](https://encryption-site-rho.vercel.app)**

![The Encode tab after hiding a message and a PDF in a landscape picture](docs/encode.png)

<details>
<summary>The Decode tab</summary>

![The Decode tab showing the decrypted message and the attached file](docs/decode.png)

</details>

## Why I built it

It started as a school project to show how least significant bit (LSB) steganography works. The first version wrote plain text into the low bits of the pixels in order, so anyone who knew the method could read it. I rebuilt it around one question: what does it take for the message to stay private when someone knows exactly how the tool works? The answer became the current design, with real encryption, a key-dependent pattern and LSB matching.

## How it works

1. **One key, two secrets.** HKDF-SHA-256 turns the random 256-bit key into an AES-256 key and a separate 128-bit seed for the hiding pattern.
2. **Encryption.** The message and file are encrypted with AES-256-GCM under a fresh random IV. The authentication tag exposes a wrong key or a changed bit.
3. **Scattering.** The seed drives a shuffle that picks which red, green and blue values carry the bits.
4. **LSB matching.** If the low bit of a value has to change, the value moves up or down by 1 at random. Overwriting the low bit would even out neighbouring histogram values, which is the trace the classic chi-square attack looks for. Matching leaves much less of it.
5. **Lossless output.** The result is saved as a PNG, which keeps every pixel exactly as written.

The content policy of the page includes `connect-src 'none'`, so the browser itself stops its scripts from sending your message, key or picture over the network. Fonts are served from this repository.

## What it protects, and what it does not

| Situation | Protected |
|---|---|
| Someone has the picture but not the key | Yes. The content is encrypted with AES-256-GCM |
| Someone edits the picture to alter the message | Yes. Decryption fails instead of showing a changed message |
| Someone has the picture and the key | No. Use a separate channel for the key |
| Someone has both the original and the encoded picture | Partly. They can see that it was changed, but not read it |
| Forensic tools look for hidden data | No guarantee. LSB matching is harder to spot than plain LSB, not invisible |
| One key is used for many pictures of the same size | Partly. The same positions are used each time, so comparing many pictures can reveal where the data sits. The content stays encrypted |
| A key leaks later | No. Every picture made with that key can then be read |

Nobody has audited this code. It is a learning project, so do not rely on it where your safety depends on it.

## Using it

**To send:** open **Encode**, add a picture, type a message or attach a file, and click **Encrypt & hide**. Send the PNG to your friend, and the key through a different app or in person.

**To read:** open **Decode**, add the PNG, paste the key and click **Decrypt**. **Reply** keeps the same key for your answer.

> **Send the picture as a file, not as a photo.** Most chat apps compress photos, which destroys the hidden message. Use *Document* in WhatsApp, *Send as file* in Telegram, or an email attachment.

| Picture | Holds about |
|---|---|
| 1200 × 800 | 350 KB |
| 1920 × 1080 | 760 KB |
| 4000 × 3000 | 4.3 MB |

`Ctrl+V` or `⌘V` pastes a picture into the open tab. `Ctrl+Enter` or `⌘Enter` runs it.

Browsers that add noise to canvas data for privacy, such as Brave or Firefox with *resistFingerprinting*, can break decoding.

## Running it locally

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Web Crypto needs `https://`, `localhost` or a page opened from disk.

## Tests

The app has no dependencies. The browser tests use Playwright.

```bash
npm ci
```

```bash
npm test
```

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

The unit tests cover keys, encryption, tamper detection and the embedding. The browser tests run full round trips and check the error cases, the capacity limit and that no request leaves the page. GitHub Actions runs both on every push.

## Project structure

```
index.html     page layout
style.css      styles, light and dark
js/ui.js       tabs, drag and drop, picture loading, shortcuts, log
js/cipher.js   keys, encryption, scatter pattern, embedding, message format
js/encode.js   Encode tab
js/decode.js   Decode tab
fonts/         IBM Plex
tests/         unit and browser tests
```

## License

[MIT](LICENSE). IBM Plex is licensed under the [SIL Open Font License](fonts/OFL.txt).
