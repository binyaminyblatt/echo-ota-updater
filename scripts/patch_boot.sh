#!/usr/bin/env bash
set -euo pipefail

# Usage: patch_boot.sh <boot.img> <Magisk.apk> <out_boot.img>
BOOT_IMG="$1"
MAGISK_APK="$2"
OUT_BOOT="$3"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

unzip -q -o "$MAGISK_APK" -d "$WORK_DIR/magisk"

# Copy all armeabi-v7a binaries stripping lib*.so -> * (handles Magisk v28+ libmagisk.so and legacy libmagisk32.so)
for f in "$WORK_DIR/magisk/lib/armeabi-v7a"/lib*.so; do
  [ -e "$f" ] || continue
  name="$(basename "$f")"
  name="${name#lib}"
  name="${name%.so}"
  cp "$f" "$WORK_DIR/$name"
done

# Override magiskboot with x86_64 host binary for Linux CI
cp "$WORK_DIR/magisk/lib/x86_64/libmagiskboot.so" "$WORK_DIR/magiskboot"
chmod +x "$WORK_DIR/magiskboot"

cp "$WORK_DIR/magisk/assets/"* "$WORK_DIR/" 2>/dev/null || true
cp "$BOOT_IMG" "$WORK_DIR/boot.img"

pushd "$WORK_DIR" >/dev/null
export KEEPVERITY=true
export KEEPFORCEENCRYPT=false
export PATCHVBMETAFLAG=false
export RECOVERYMODE=false
export LEGACYSAR=false

# Stub ui_print/abort/getprop so boot_patch.sh + util_functions.sh run cleanly on Linux
cat > "$WORK_DIR/run_patch.sh" <<'EOF'
#!/usr/bin/env bash
set -eo pipefail
ui_print() { echo "[magisk] $*"; }
abort() { echo "[magisk ERROR] $*" >&2; exit 1; }
getprop() { echo ""; }
export -f ui_print abort getprop
export BOOTMODE=false
bash ./boot_patch.sh ./boot.img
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
