#!/usr/bin/env bash
set -euo pipefail

# Usage: patch_boot.sh <boot.img> <Magisk.apk> <out_boot.img>
BOOT_IMG="$1"
MAGISK_APK="$2"
OUT_BOOT="$3"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

unzip -q -o "$MAGISK_APK" -d "$WORK_DIR/magisk"

# Setup x86_64 host magiskboot and armeabi-v7a target binaries for cronos
cp "$WORK_DIR/magisk/lib/x86_64/libmagiskboot.so" "$WORK_DIR/magiskboot"
chmod +x "$WORK_DIR/magiskboot"

cp "$WORK_DIR/magisk/lib/armeabi-v7a/libmagisk32.so" "$WORK_DIR/magisk32"
cp "$WORK_DIR/magisk/lib/armeabi-v7a/libmagiskinit.so" "$WORK_DIR/magiskinit"
cp "$WORK_DIR/magisk/assets/stub.apk" "$WORK_DIR/stub.apk"
cp "$WORK_DIR/magisk/assets/boot_patch.sh" "$WORK_DIR/boot_patch.sh"
cp "$WORK_DIR/magisk/assets/util_functions.sh" "$WORK_DIR/util_functions.sh"

# Check if 64-bit binary exists (cronos is 32-bit armeabi-v7a, so magisk64 is not used)
if [ -f "$WORK_DIR/magisk/lib/armeabi-v7a/libmagisk64.so" ]; then
  cp "$WORK_DIR/magisk/lib/armeabi-v7a/libmagisk64.so" "$WORK_DIR/magisk64"
fi

cp "$BOOT_IMG" "$WORK_DIR/boot.img"

pushd "$WORK_DIR" >/dev/null
export KEEPVERITY=true
export KEEPFORCEENCRYPT=false
export PATCHVBMETAFLAG=false
export RECOVERYMODE=false
export LEGACYSAR=false

# boot_patch.sh expects SOURCEDIR=. and OUTFD=/dev/null on non-recovery hosts
# Stub ui_print and abort so util_functions.sh works cleanly on Linux
cat > "$WORK_DIR/run_patch.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
ui_print() { echo "[magisk] $*"; }
abort() { echo "[magisk ERROR] $*" >&2; exit 1; }
getprop() { echo ""; }
export BOOTMODE=false
. ./boot_patch.sh ./boot.img
EOF
chmod +x "$WORK_DIR/run_patch.sh"
"$WORK_DIR/run_patch.sh"
popd >/dev/null

if [ ! -f "$WORK_DIR/new-boot.img" ]; then
  echo "ERROR: new-boot.img was not produced!" >&2
  exit 1
fi

BOOT_SIZE=$(stat -c%s "$WORK_DIR/new-boot.img")
MAX_SIZE=16777216
echo "Patched boot.img size: $BOOT_SIZE bytes (max: $MAX_SIZE)"
if [ "$BOOT_SIZE" -gt "$MAX_SIZE" ]; then
  echo "ERROR: Patched boot.img exceeds cronos 16MB boot partition!" >&2
  exit 1
fi

cp "$WORK_DIR/new-boot.img" "$OUT_BOOT"
echo "Successfully wrote $OUT_BOOT"
