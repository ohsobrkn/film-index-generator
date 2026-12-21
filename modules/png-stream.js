(function (root) {
  "use strict";

  const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const BAND_BYTES = 24 * 1024 * 1024;
  const IDAT_BYTES = 1024 * 1024;
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    return value;
  });

  function chunk(type, data = new Uint8Array()) {
    const bytes = new Uint8Array(12 + data.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, data.length);
    bytes.set(new TextEncoder().encode(type), 4);
    bytes.set(data, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < bytes.length - 4; i++) {
      crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    view.setUint32(bytes.length - 4, crc ^ 0xffffffff);
    return bytes;
  }

  function header(width, height, channels) {
    const data = new Uint8Array(13);
    const view = new DataView(data.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    data.set([8, channels === 4 ? 6 : 2], 8);
    return chunk("IHDR", data);
  }

  async function write({ width, height, channels, renderBand, fileHandle, signal, onProgress, onFinalizing }) {
    if (typeof CompressionStream !== "function") throw new Error("PNG_STREAM_UNSUPPORTED");
    if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 0x7fffffff) ||
        !Number.isSafeInteger(width * height)) {
      throw new Error("PNG_DIMENSIONS_TOO_LARGE");
    }
    const rowBytes = width * channels + 1;
    const rowsPerBand = Math.max(1, Math.min(8192, Math.floor(BAND_BYTES / rowBytes)));
    const buffer = new Uint8Array(IDAT_BYTES);
    const parts = fileHandle ? null : [];
    let file, reader, rows = 0, bytes = 0, used = 0;

    async function save(data) {
      signal.throwIfAborted();
      if (file) {
        await file.write(data);
      } else {
        // Keep the download fallback out of the JS heap as far as the browser allows.
        parts.push(new Blob([data]));
      }
      bytes += data.byteLength;
    }

    try {
      signal.throwIfAborted();
      if (fileHandle) file = await fileHandle.createWritable();
      await save(SIGNATURE);
      await save(header(width, height, channels));

      // Pull only when the compressor has capacity. Slow writes stall the next read.
      const source = new ReadableStream({
        async pull(controller) {
          await new Promise(resolve => setTimeout(resolve, 0));
          signal.throwIfAborted();
          const count = Math.min(rowsPerBand, height - rows);
          controller.enqueue(renderBand(rows, count));
          rows += count;
          if (rows === height) controller.close();
          onProgress(rows, bytes + used);
        },
      }, { highWaterMark: 0 });
      reader = source.pipeThrough(new CompressionStream("deflate"), { signal }).getReader();
      while (true) {
        signal.throwIfAborted();
        const { done, value } = await reader.read();
        if (done) break;
        // Coalesce the compressor's small chunks into bounded, sequential writes.
        for (let pos = 0; pos < value.length;) {
          const count = Math.min(buffer.length - used, value.length - pos);
          buffer.set(value.subarray(pos, pos + count), used);
          pos += count;
          used += count;
          if (used === buffer.length) {
            await save(chunk("IDAT", buffer));
            used = 0;
            onProgress(rows, bytes);
          }
        }
      }
      if (used) await save(chunk("IDAT", buffer.subarray(0, used)));
      await save(chunk("IEND"));
      signal.throwIfAborted();
      onFinalizing(bytes);
      if (file) {
        await file.close();
        return { bytes };
      }
      const blob = new Blob(parts, { type: "image/png" });
      if (blob.size !== bytes) throw new Error("PNG_BLOB_FAILED");
      return { bytes, blob };
    } catch (error) {
      const cleanup = await Promise.allSettled([reader?.cancel(error), file?.abort(error)]);
      for (const result of cleanup) {
        // An already errored reader rejects cancellation with its original error.
        if (result.status === "rejected" && result.reason !== error && result.reason !== signal.reason) {
          console.warn("PNG 流清理失败", result.reason);
        }
      }
      throw error;
    } finally {
      reader?.releaseLock();
    }
  }

  const api = { write };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FilmPngStream = api;
})(globalThis);
