#!/usr/bin/env python3
"""APK-ға қол қойған сертификаттың SHA-1 саусақ ізін шығарады (AA:BB:…).
APK Signature Scheme v3/v2 блогын оқиды (minSdk 24+ жинауларда v1 қолтаңба болмауы мүмкін)."""
import hashlib, struct, sys, zipfile

def u32(b, o): return struct.unpack_from('<I', b, o)[0]
def u64(b, o): return struct.unpack_from('<Q', b, o)[0]

def from_sig_block(data: bytes):
    eocd = data.rfind(b'PK\x05\x06')
    if eocd < 0: return None
    cd = u32(data, eocd + 16)
    if data[cd - 16:cd] != b'APK Sig Block 42': return None
    size = u64(data, cd - 24)
    p, end = cd - size - 8 + 8, cd - 24
    pairs = {}
    while p < end:
        ln = u64(data, p); pid = u32(data, p + 8)
        pairs[pid] = data[p + 12:p + 8 + ln]; p += 8 + ln
    for pid in (0xf05368c0, 0x7109871a):  # v3, v2
        v = pairs.get(pid)
        if not v: continue
        signer = v[8:8 + u32(v, 4)]
        sd = signer[4:4 + u32(signer, 0)]
        co = 4 + u32(sd, 0)
        clen = u32(sd, co + 4)
        return sd[co + 8:co + 8 + clen]
    return None

def from_v1(path):
    import subprocess
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            if n.startswith('META-INF/') and n.upper().endswith(('.RSA', '.DSA', '.EC')):
                pem = subprocess.run(['openssl', 'pkcs7', '-inform', 'DER', '-print_certs'], input=z.read(n), capture_output=True).stdout
                der = subprocess.run(['openssl', 'x509', '-outform', 'DER'], input=pem, capture_output=True).stdout
                return der or None
    return None

def main(path):
    data = open(path, 'rb').read()
    der = from_sig_block(data) or from_v1(path)
    if not der: sys.exit('APK қолтаңбасы табылмады')
    h = hashlib.sha1(der).hexdigest().upper()
    print(':'.join(h[i:i + 2] for i in range(0, 40, 2)))

if __name__ == '__main__': main(sys.argv[1])
