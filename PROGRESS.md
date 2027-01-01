# Progress

## Current state

Version 2.1. Encoding and decoding work for text and files. Pictures made with 2.0 can be read by 2.1 and the other way round.

Verified on 2027-01-01 in Chromium: 8 unit tests and 9 browser tests pass, and a 12 MP picture filled with 4.4 MB round trips.

Not verified: Firefox, Safari, real phones, the Share button, and `vercel.json` on a live deployment.

## Next steps

1. Deploy from this repository and check the response headers and the link preview image.
2. Test in Firefox and Safari, and on a phone with a large photo.
3. Give every picture its own scatter pattern, so that reusing a key does not reuse positions. This needs a new format version.

## Log

- **2027-01-01** Moved to the `stego-vault-public` repository and updated the README badge.
- **2027-01-01** Version 2.1. Fonts moved from Google Fonts into the repository. Added a content policy, error messages for pictures that cannot be opened or exported, tab semantics with arrow keys, a favicon and link preview. Hidden files other than pictures are now offered with a neutral type. Corrected the README claim that bit positions can never be found. Added tests, CI and the MIT license.
