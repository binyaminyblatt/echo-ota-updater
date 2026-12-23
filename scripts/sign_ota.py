#!/usr/bin/env python3
"""Whole-file AOSP OTA ZIP signer (compatible with RecoverySystem.verifyPackage)."""

import argparse
import os
import struct
import zipfile
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.serialization import pkcs7


def sign_whole_file(input_zip: str, output_zip: str, cert_pem: str, key_pk8: str) -> None:
    with open(cert_pem, "rb") as f:
        cert = x509.load_pem_x509_certificate(f.read())
    with open(key_pk8, "rb") as f:
        key = serialization.load_der_private_key(f.read(), password=None)

    with open(input_zip, "rb") as f:
        data = f.read()

    # Verify input zip has a valid EOCD with empty comment (last 2 bytes == 0x0000)
    if len(data) < 22:
        raise ValueError("Input file too small to be a ZIP")
    eocd_offset = data.rfind(b"\x50\x4b\x05\x06")
    if eocd_offset == -1 or eocd_offset != len(data) - 22:
        # Strip any existing zip comment so EOCD sits cleanly at the end
        if eocd_offset == -1:
            raise ValueError("EOCD signature not found in input ZIP")
        data = data[: eocd_offset + 20] + b"\x00\x00"

    # AOSP RecoverySystem hashes the ZIP with comment_len=0 (last 2 bytes = 0x0000)
    signed_data = (
        pkcs7.PKCS7SignatureBuilder()
        .set_data(data)
        .add_signer(cert, key, hashes.SHA256())
        .sign(serialization.Encoding.DER, [pkcs7.PKCS7Options.DetachedSignature])
    )

    comment_size = len(signed_data) + 6
    if comment_size > 0xFFFF:
        raise ValueError(f"Signature too large for ZIP comment: {comment_size}")

    footer = struct.pack("<HHH", comment_size, 0xFFFF, comment_size)
    out_bytes = data[:-2] + struct.pack("<H", comment_size) + signed_data + footer

    with open(output_zip, "wb") as f:
        f.write(out_bytes)

    # Sanity check that Python zipfile can still open it cleanly
    with zipfile.ZipFile(output_zip, "r") as zf:
        bad = zf.testzip()
        if bad is not None:
            raise RuntimeError(f"Corrupt zip entry after signing: {bad}")

    print(f"Signed OTA zip written to {output_zip} ({len(out_bytes)} bytes, sig={len(signed_data)} bytes)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Sign an Android OTA zip (whole-file).")
    parser.add_argument("input_zip")
    parser.add_argument("output_zip")
    parser.add_argument("--cert", required=True, help="Path to X.509 PEM certificate")
    parser.add_argument("--key", required=True, help="Path to DER PKCS#8 private key")
    args = parser.parse_args()
    sign_whole_file(args.input_zip, args.output_zip, args.cert, args.key)


if __name__ == "__main__":
    main()
