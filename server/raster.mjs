function jpegSize(bytes) {
  const frames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  for (let offset=2;offset+4<=bytes.length;) {
    if (bytes[offset++]!==0xff) break;
    while (bytes[offset]===0xff) offset++;
    const marker=bytes[offset++];
    if (offset+2>bytes.length || marker===0xda || marker===0xd9) break;
    const size=bytes.readUInt16BE(offset);
    if (size<2 || offset+size>bytes.length) break;
    if (frames.has(marker) && size>=8) {
      return ['image/jpeg',bytes.readUInt16BE(offset+5),bytes.readUInt16BE(offset+3)];
    }
    offset+=size;
  }
}

function webpSize(bytes) {
  if (bytes.length<30) return undefined;
  switch (bytes.toString('ascii',12,16)) {
    case 'VP8X':
      return ['image/webp',1+bytes.readUIntLE(24,3),1+bytes.readUIntLE(27,3)];
    case 'VP8L': {
      if (bytes[20]!==0x2f) return undefined;
      const size=bytes.readUInt32LE(21);
      return ['image/webp',1+(size&0x3fff),1+((size>>>14)&0x3fff)];
    }
    case 'VP8 ':
      if (bytes[23]!==0x9d || bytes[24]!==1 || bytes[25]!==0x2a) return undefined;
      return ['image/webp',bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];
  }
}

function avifSize(bytes) {
  if (bytes.toString('ascii',4,8)!=='ftyp' || bytes.length<28) return undefined;
  const end=bytes.readUInt32BE(0);
  if (end<16 || end>bytes.length) return undefined;
  let avif=false;
  for (let offset=8;offset+4<=end;offset+=4) {
    if (offset!==12 && /^avi[fs]$/.test(bytes.toString('ascii',offset,offset+4))) avif=true;
  }
  if (!avif) return undefined;
  const offset=bytes.indexOf('ispe',end);
  if (offset>=end+4 && offset+16<=bytes.length && bytes.readUInt32BE(offset-4)===20) {
    return ['image/avif',bytes.readUInt32BE(offset+8),bytes.readUInt32BE(offset+12)];
  }
}

function dimensions(bytes) {
  if (bytes.length>=33 && bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))
    && bytes.toString('ascii',12,16)==='IHDR') {
    return ['image/png',bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
  }
  if (bytes[0]===0xff && bytes[1]===0xd8) return jpegSize(bytes);
  if (bytes.length>=13 && /^GIF8[79]a$/.test(bytes.toString('ascii',0,6))) {
    return ['image/gif',bytes.readUInt16LE(6),bytes.readUInt16LE(8)];
  }
  if (bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP') return webpSize(bytes);
  return avifSize(bytes);
}

export function rasterInfo(bytes) {
  const [mime,width,height]=dimensions(bytes) ?? [];
  if (!mime || !width || !height || width>32768 || height>32768 || width*height>80_000_000) return null;
  return {mime,width,height};
}
