const { test } = require("node:test");
const assert = require("node:assert/strict");
const { inflateSync } = require("node:zlib");
const { write } = require("../modules/png-stream");

function job(overrides) {
  return {
    width: 20, height: 10, channels: 3,
    signal: new AbortController().signal,
    renderBand: (_, count) => new Uint8Array(61 * count),
    onProgress() {},
    onFinalizing() {},
    ...overrides,
  };
}

function destination() {
  const events = [];
  const fileHandle = {
    async createWritable() {
      return {
        async write(bytes) { events.push(Buffer.from(bytes)); },
        async close() { events.push("close"); },
        async abort() { events.push("abort"); },
      };
    },
  };
  return { fileHandle, events };
}

function decode(bytes, width, height, channels) {
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const chunks = [];
  for (let start = 8; start < bytes.length;) {
    const length = bytes.readUInt32BE(start);
    const end = start + length + 8;
    let crc = 0xffffffff;
    for (const byte of bytes.subarray(start + 4, end)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) && 0xedb88320);
    }
    assert.equal(bytes.readUInt32BE(end), ~crc >>> 0);
    chunks.push({ type: bytes.toString("ascii", start + 4, start + 8), data: bytes.subarray(start + 8, end) });
    start = end + 4;
  }
  const header = chunks.shift();
  assert.equal(header.type, "IHDR");
  assert.equal(header.data.readUInt32BE(0), width);
  assert.equal(header.data.readUInt32BE(4), height);
  assert.equal(header.data[9], channels === 4 ? 6 : 2);
  assert.equal(chunks.pop().type, "IEND");
  assert.ok(chunks.length > 1 && chunks.every(chunk => chunk.type === "IDAT"));
  return inflateSync(Buffer.concat(chunks.map(chunk => chunk.data)));
}

for (const channels of [3, 4]) {
  test(`PNG disk and download match across bands and IDAT chunks (${channels} channels)`, async () => {
    const width = 48, height = 9000, stride = width * channels + 1;
    const pixels = Buffer.alloc(stride * height);
    let seed = 1234;
    for (let i = 0; i < pixels.length; i++) {
      seed = Math.imul(seed, 1664525) + 1013904223;
      pixels[i] = i % stride ? seed >>> 24 : 0;
    }
    const { events, fileHandle } = destination();
    const options = job({
      width, height, channels,
      renderBand: (y, count) => pixels.subarray(y * stride, (y + count) * stride),
    });
    let lastRows = 0, lastSize = 0, finalBytes;
    const disk = await write({
      ...options, fileHandle,
      onProgress(rows, bytes) {
        assert.ok(rows >= lastRows && bytes >= lastSize);
        lastRows = rows;
        lastSize = bytes;
      },
      onFinalizing(bytes) { finalBytes = bytes; },
    });
    assert.equal(lastRows, height);
    assert.equal(events.pop(), "close");
    assert.ok(events.every(part => part.length <= 1024 * 1024 + 12));
    const bytes = Buffer.concat(events);
    assert.equal(finalBytes, bytes.length);
    assert.deepEqual(disk, { bytes: bytes.length });
    assert.deepEqual(decode(bytes, width, height, channels), pixels);
    const fallback = await write(options);
    assert.equal(fallback.blob.type, "image/png");
    assert.deepEqual(Buffer.from(await fallback.blob.arrayBuffer()), bytes);
  });
}

test("cancelling a PNG aborts the file and never commits or downloads it", async () => {
  const { fileHandle, events } = destination();
  const controller = new AbortController();
  await assert.rejects(write(job({
    fileHandle, signal: controller.signal, height: 20000,
    onProgress() { controller.abort(); },
  })), { name: "AbortError" });
  assert.equal(events.at(-1), "abort");
  assert.ok(!events.includes("close"));
});

test("write and render failures abort the pending file and preserve the original error", async () => {
  for (const stage of ["write", "render", "close"]) {
    const failure = new Error(stage);
    const fail = () => { throw failure; };
    const { fileHandle, events } = destination();
    const file = await fileHandle.createWritable();
    const options = job({ fileHandle: { createWritable: async () => file } });
    if (stage === "render") options.renderBand = fail;
    else file[stage] = fail;
    await assert.rejects(write(options), error => error === failure);
    assert.equal(events.at(-1), "abort");
    assert.ok(!events.includes("close"));
  }
});

test("invalid dimensions are rejected before opening a destination", async () => {
  for (const width of [0, NaN, 1.5, 2 ** 31]) {
    await assert.rejects(write(job({ width, fileHandle: { createWritable: assert.fail } })),
      /PNG_DIMENSIONS_TOO_LARGE/);
  }
});
