"""Checks APKs before they are published: `python3 scripts/check-apk.py <apk>...`

Android phones with 16 KB memory pages refuse a 64-bit native library whose parts are aligned to less. This looks at
every library in the app, also inside the Python packages (.imy files are zips), and prints what the APK is made of.
"""
import io
import struct
import sys
import zipfile
from collections import Counter

PAGE = 16 * 1024
# Chaquopy has no newer builds of these; `pageSizeCompat` in the manifest lets them load on such a phone all the same.
KNOWN = {'libexslt.so', 'libxml2.so', 'libxslt.so'}


def alignment(elf: bytes) -> int:
    """The smallest alignment of the loaded parts of a 64-bit library; 32-bit ones never run on such a phone."""
    if elf[:4] != b'\x7fELF' or elf[4] != 2:
        return PAGE
    table, size, count = struct.unpack_from('<Q', elf, 32)[0], *struct.unpack_from('<HH', elf, 54)
    headers = [struct.unpack_from('<I4xQQQQQQ', elf, table + i * size) for i in range(count)]
    return min((h[6] for h in headers if h[0] == 1), default=PAGE)


def misaligned(archive: zipfile.ZipFile, where: str = '') -> list[str]:
    found = []
    for name in archive.namelist():
        if name.endswith('.so') and alignment(archive.read(name)) < PAGE:
            found.append(where + name)
        elif name.endswith('.imy'):
            with zipfile.ZipFile(io.BytesIO(archive.read(name))) as inner:
                found += misaligned(inner, f'{name}: ')
    return found


def main(paths: list[str]) -> int:
    bad = 0
    for path in paths:
        with zipfile.ZipFile(path) as apk:
            parts = Counter()
            for entry in apk.infolist():
                parts['/'.join(entry.filename.split('/')[:2])] += entry.compress_size
            print(f'{path}: {sum(parts.values()) / 1e6:.1f} MB')
            for part, size in parts.most_common(6):
                print(f'  {size / 1e6:6.1f} MB  {part}')
            for name in misaligned(apk):
                known = name.split('/')[-1] in KNOWN
                bad += not known
                print(f'::{"notice" if known else "error"}::Made for 4 KB memory pages only: {name}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
