"""Extract the largest PNG already embedded in PiWire's ICNS icon."""
from pathlib import Path
import struct
import sys


def extract(source,destination):
    data=Path(source).read_bytes();images=[];offset=8
    while offset<len(data):
        length=struct.unpack('>I',data[offset+4:offset+8])[0]
        if length<8:raise ValueError('Invalid icon chunk')
        payload=data[offset+8:offset+length]
        if payload.startswith(b'\x89PNG\r\n\x1a\n'):images.append(payload)
        offset+=length
    if not images:raise ValueError('No PNG in application icon')
    result=max(images,key=lambda item:struct.unpack('>I',item[16:20])[0])
    Path(destination).write_bytes(result)


if __name__=='__main__':extract(sys.argv[1],sys.argv[2])
