# Echo OTA Updater (`cronos`)

Automated rooted OTA pipeline for **Amazon Echo Show 5 2nd Gen (`cronos`)** running LineageOS 18.1 + Magisk.

## Components
1. **GitHub Actions (`.github/workflows/repack-ota.yml`)**:
   - Downloads an upstream `cronos` LineageOS `.zip` and pinned `Magisk.apk` (`v31.1`).
   - Patches `boot.img` offline using `magiskboot` (`x86_64` host + `armeabi-v7a` Magisk binaries).
   - Replaces `boot.img` in the `.zip`, whole-file signs the OTA package (`scripts/sign_ota.py`), and publishes it + `ota.json` to GitHub Releases.
2. **Cloudflare Worker (`worker/`, `https://echo-ota.blattfam.fun`)**:
   - Implements the LineageOS `org.lineageos.updater` JSON API at `/api/v1/{device}/{type}/{incr}`.
   - Streams the signed `.zip` from `/download/:filename` with `Range` support.
3. **Magisk Module (`magisk-module/`)**:
   - Sets `lineage.updater.uri=https://echo-ota.blattfam.fun/api/v1/{device}/{type}/{incr}` via `system.prop`.
   - Overlays `/system/etc/security/otacerts.zip` with the OTA signing certificate.
