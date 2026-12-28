/**
 * Lightweight, zero-dependency ZIP reader using native DecompressionStream('deflate-raw').
 * Parses only the Central Directory up front so large .3mf files (which often contain
 * huge meshes or gcode) only decompress the specific entries requested.
 */

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const ZIP64_EOCD_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;

const utf8Decoder = new TextDecoder('utf-8');

const readUint64AsNumber = (view, offset) => {
  const low = view.getUint32(offset, true);
  const high = view.getUint32(offset + 4, true);
  return high * 0x100000000 + low;
};

const findEocdOffset = (bytes, view) => {
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen === bytes.length) {
        return i;
      }
    }
  }
  return -1;
};

const inflateRaw = async (compressedBytes) => {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Your browser does not support native ZIP decompression (DecompressionStream).');
  }
  const stream = new Blob([compressedBytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
};

/**
 * Parse the Central Directory of a ZIP archive and return an entry lookup helper.
 * @param {ArrayBuffer|Uint8Array} input
 */
export const openZip = (input) => {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const eocdOffset = findEocdOffset(bytes, view);
  if (eocdOffset === -1) {
    throw new Error('Invalid .3mf file: not a valid ZIP archive.');
  }

  let entryCount = view.getUint16(eocdOffset + 10, true);
  let cdSize = view.getUint32(eocdOffset + 12, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  // Handle ZIP64 archives if needed
  if (entryCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const locatorOffset = eocdOffset - 20;
    if (locatorOffset >= 0 && view.getUint32(locatorOffset, true) === ZIP64_EOCD_LOCATOR_SIGNATURE) {
      const zip64EocdOffset = readUint64AsNumber(view, locatorOffset + 8);
      if (zip64EocdOffset + 56 <= bytes.length && view.getUint32(zip64EocdOffset, true) === ZIP64_EOCD_SIGNATURE) {
        entryCount = readUint64AsNumber(view, zip64EocdOffset + 32);
        cdSize = readUint64AsNumber(view, zip64EocdOffset + 40);
        cdOffset = readUint64AsNumber(view, zip64EocdOffset + 48);
      }
    }
  }

  const entries = new Map();
  const entriesLower = new Map();
  let cursor = cdOffset;
  const cdEnd = Math.min(bytes.length, cdOffset + cdSize);

  for (let i = 0; i < entryCount && cursor + 46 <= cdEnd; i++) {
    if (view.getUint32(cursor, true) !== CD_SIGNATURE) {
      break;
    }

    const compressionMethod = view.getUint16(cursor + 10, true);
    let compressedSize = view.getUint32(cursor + 20, true);
    let uncompressedSize = view.getUint32(cursor + 24, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    let localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const rawName = utf8Decoder.decode(bytes.subarray(nameStart, nameStart + fileNameLen));
    const normalizedName = rawName.replace(/\\/g, '/').replace(/^\/+/, '');

    // Parse ZIP64 extra field if any size/offset overflowed 32 bits
    if (
      uncompressedSize === 0xffffffff ||
      compressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      let ex = nameStart + fileNameLen;
      const exEnd = ex + extraLen;
      while (ex + 4 <= exEnd) {
        const headerId = view.getUint16(ex, true);
        const dataSize = view.getUint16(ex + 2, true);
        ex += 4;
        if (headerId === 0x0001) {
          let fieldPos = ex;
          if (uncompressedSize === 0xffffffff && fieldPos + 8 <= ex + dataSize) {
            uncompressedSize = readUint64AsNumber(view, fieldPos);
            fieldPos += 8;
          }
          if (compressedSize === 0xffffffff && fieldPos + 8 <= ex + dataSize) {
            compressedSize = readUint64AsNumber(view, fieldPos);
            fieldPos += 8;
          }
          if (localHeaderOffset === 0xffffffff && fieldPos + 8 <= ex + dataSize) {
            localHeaderOffset = readUint64AsNumber(view, fieldPos);
          }
          break;
        }
        ex += dataSize;
      }
    }

    const entry = {
      name: normalizedName,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    };

    entries.set(normalizedName, entry);
    entriesLower.set(normalizedName.toLowerCase(), entry);

    cursor = nameStart + fileNameLen + extraLen + commentLen;
  }

  const getEntry = (name) => {
    const clean = String(name || '').replace(/\\/g, '/').replace(/^\/+/, '');
    return entries.get(clean) || entriesLower.get(clean.toLowerCase()) || null;
  };

  const getBytes = async (name) => {
    const entry = typeof name === 'string' ? getEntry(name) : name;
    if (!entry) return null;

    const lh = entry.localHeaderOffset;
    if (lh + 30 > bytes.length || view.getUint32(lh, true) !== LOCAL_HEADER_SIGNATURE) {
      throw new Error(`Corrupted ZIP entry: ${entry.name}`);
    }

    const localNameLen = view.getUint16(lh + 26, true);
    const localExtraLen = view.getUint16(lh + 28, true);
    const dataStart = lh + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;
    const payload = bytes.subarray(dataStart, dataEnd);

    if (entry.compressionMethod === 0) {
      return payload;
    }
    if (entry.compressionMethod === 8) {
      return inflateRaw(payload);
    }
    throw new Error(`Unsupported ZIP compression method (${entry.compressionMethod}) for ${entry.name}`);
  };

  const getText = async (name) => {
    const data = await getBytes(name);
    if (!data) return null;
    return utf8Decoder.decode(data);
  };

  const getDataUrl = async (name, mimeType = 'image/png') => {
    const data = await getBytes(name);
    if (!data || data.length === 0) return null;
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < data.length; i += chunkSize) {
      binary += String.fromCharCode(...data.subarray(i, i + chunkSize));
    }
    return `data:${mimeType};base64,${btoa(binary)}`;
  };

  const listEntries = () => Array.from(entries.values());

  return {
    entries,
    getEntry,
    getBytes,
    getText,
    getDataUrl,
    listEntries,
  };
};
