"""Check the actual installer without installing the app or modifying the registry."""
from pathlib import Path
import struct, hashlib, sys

p = Path(sys.argv[1])
def sha(data):
    return hashlib.sha256(data).hexdigest()

def check_x64(data):
    assert data[:2] == b'MZ'
    pe = struct.unpack_from('<I', data, 0x3c)[0]
    assert data[pe:pe+4] == b'PE\0\0'
    assert struct.unpack_from('<H', data, pe+4)[0] == 0x8664

setup = (p/'Noesis-0.10.0-Windows-x64-Setup.exe').read_bytes()
uninst = (p/'build-setup'/'Uninstall.exe').read_bytes()
check_x64(setup)
check_x64(uninst)
for name in ['Noesis.exe', 'WebView2Loader.dll', 'THIRD-PARTY-NOTICES.txt', 'README.txt', 'Uninstall.exe']:
    data = uninst if name == 'Uninstall.exe' else (p/name).read_bytes()
    if name.endswith(('.exe', '.dll')):
        check_x64(data)
    offset = setup.index(struct.pack('<I',len(data))+data)
    assert sha(data).encode('utf-16le') in setup, name
    if name != 'Uninstall.exe':
        assert sha(data).encode('utf-16le') in uninst, name
    print('OK packed', name, len(data), offset)
print('OK x64 setup', sha(setup))

