#!/usr/bin/env python3
"""Install pinned, same-origin assets for the optional Orbit OJ C++17 Worker."""
import argparse
import base64
import hashlib
import shutil
import tarfile
import tempfile
import urllib.request
from pathlib import Path


CLANG = '22.0.0-git20695-13'
SHIM = '0.4.2'
ARCHIVES = {
    f'clang-{CLANG}.tgz': (
        f'https://registry.npmjs.org/@yowasp/clang/-/clang-{CLANG}.tgz',
        'nNIUdoQKrttdSEvO7gpkgczB1fhRtiWEqxYNJHloD9EBf0HBu1bvcYnkTYTmUacXDItRGTFWnogWKnfSe+04Cg==',
    ),
    f'browser_wasi_shim-{SHIM}.tgz': (
        f'https://registry.npmjs.org/@bjorn3/browser_wasi_shim/-/browser_wasi_shim-{SHIM}.tgz',
        '/iHkCVUG3VbcbmEHn5iIUpIrh7a7WPiwZ3sHy4HZKZzBdSadwdddYDZAII2zBvQYV0Lfi8naZngPCN7WPHI/hA==',
    ),
}
NOTICES = {
    'YoWASP-clang.txt': (
        'https://raw.githubusercontent.com/YoWASP/clang/944dd7c774954180e621cc8e12984023a7f8bcbe/LICENSE.txt',
        '65c6633c2c9effa87f95bfe794d5da07bd3faab2814e4a0a15883e28ec4e543f',
    ),
    'LLVM.txt': (
        'https://raw.githubusercontent.com/llvm/llvm-project/97196c8eeb1d495fa43bb8af2fb26af5ef5b89fb/LICENSE.TXT',
        '8d85c1057d742e597985c7d4e6320b015a9139385cff4cbae06ffc0ebe89afee',
    ),
    'YoWASP-runtime.txt': (
        'https://raw.githubusercontent.com/YoWASP/runtime-js/5fc0aad826ed31792632ec2d70ba66bda5c21db9/LICENSE.txt',
        'dfc801f3db426280b60a2808c56b944e48f66025a2fcdd60826ae43084351800',
    ),
    'bytecodealliance-jco.txt': (
        'https://raw.githubusercontent.com/bytecodealliance/jco/50857675a5a6314a30a150fa704ef524a3e70f7b/LICENSE',
        '268872b9816f90fd8e85db5a28d33f8150ebb8dd016653fb39ef1f94f2686bc5',
    ),
    'wasi-libc.txt': (
        'https://raw.githubusercontent.com/WebAssembly/wasi-libc/ac020b86fd44bafe60aa4fa12f407d16e3731329/LICENSE',
        '2711a8b5a5cdfef0e639f96c1aca12ae23d7d64a02d0507f1bdf14d2b27bbc3a',
    ),
}
CLANG_FILES = [
    'bundle.js', 'llvm-resources.tar', 'llvm.core.wasm', 'llvm.core2.wasm',
    'llvm.core3.wasm', 'llvm.core4.wasm',
]
SHIM_FILES = ['debug.js', 'fd.js', 'fs_mem.js', 'wasi.js', 'wasi_defs.js']


def download(url, target, limit):
    request = urllib.request.Request(url, headers={'User-Agent': 'Orbit-OJ runtime builder/1'})
    with urllib.request.urlopen(request, timeout=45) as source, target.open('wb') as dest:
        size = 0
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            size += len(chunk)
            if size > limit:
                raise ValueError('Runtime asset download exceeded the size limit')
            dest.write(chunk)


def unpack(archive, source, dest):
    item = archive.getmember(source)
    if not item.isfile() or not 0 < item.size < 85 * 1024**2:
        raise ValueError(f'Invalid runtime asset: {source}')
    dest.parent.mkdir(parents=True, exist_ok=True)
    with archive.extractfile(item) as original, dest.open('wb') as dest_file:
        shutil.copyfileobj(original, dest_file)
    if dest.stat().st_size != item.size:
        raise ValueError(f'Truncated runtime asset: {source}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'vendor' / 'oj-cpp')
    parser.add_argument('--archives', type=Path, help='Use exact-name pinned npm tarballs from this local directory')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        temp = Path(temp)
        ready = temp / 'ready'
        notices = ready / 'licenses'
        notices.mkdir(parents=True)
        for name, (url, want) in ARCHIVES.items():
            cached = args.archives / name if args.archives else None
            package = cached if cached is not None else temp / name
            if cached is None:
                print('Downloading', name, flush=True)
                download(url, package, 64 * 1024**2)
            with package.open('rb') as data:
                digest = base64.b64encode(hashlib.file_digest(data, 'sha512').digest()).decode()
            if digest != want:
                raise ValueError(f'SHA-512 mismatch: {name}')
            with tarfile.open(package, mode='r:gz') as archive:
                if name.startswith('clang-'):
                    dest = ready / f'clang-{CLANG}'
                    for file in CLANG_FILES:
                        unpack(archive, 'package/gen/' + file, dest / file)
                    unpack(archive, 'package/README.md', notices / 'YoWASP-package-readme.md')
                else:
                    dest = ready / f'wasi-{SHIM}'
                    for file in SHIM_FILES:
                        unpack(archive, 'package/dist/' + file, dest / file)
                    for license_name in ('LICENSE-MIT', 'LICENSE-APACHE'):
                        unpack(archive, 'package/' + license_name, notices / ('browser_wasi_shim-' + license_name + '.txt'))
        for name, (url, expected) in NOTICES.items():
            path = notices / name
            download(url, path, 1024 * 1024)
            if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
                raise ValueError(f'SHA-256 mismatch: {name}')
        print('Both compiler/runtime archives verified; copying static assets.', flush=True)
        shutil.copytree(ready, args.output, dirs_exist_ok=True)


if __name__ == '__main__':
    main()

