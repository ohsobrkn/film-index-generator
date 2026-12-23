// Edge coordinates use hundredths of a millimetre, except for the Phoenix scan.
(() => {
  "use strict";

  const art = window.FilmEdgeArt;
  const paths = new WeakMap();
  const gold = "#f5c57c";
  const orange = "#ff8d3c";
  const rose = "#eabec3";
  const stocks = [];
  const TUNING_KEY = "haidai-film-simulation-tuning-v1";
  function customFields(stock, is120 = false) {
    const sim = stock.simulation;
    if (!sim || (is120 && !sim.medium)) return [];
    const fields = [];
    const number = (key, label, min, max) => fields.push({ key, label, type: "number", min, max });
    const toggle = (key, label) => fields.push({ key, label, type: "checkbox" });
    const color = (key, label) => fields.push({ key, label, type: "color" });
    color("inkColor", sim.family === "phoenix" ? "上轨墨色" : "边字墨色");
    if (sim.family === "phoenix") color("lowerInk", "下轨墨色");
    if (!is120 || sim.family !== "lucky") {
      number("frameStart", sim.family === "movie" ? "起始节位" : "首帧编号", 1, sim.family === "movie" ? 8 : 36);
    }
    if (sim.family === "movie") {
      number("rollNumber", "KeyKode 卷号", 0, 999999);
      number("keykodeStart", "起始英尺数", 0, 9999);
      number("year", "片边年份", 1900, 2099);
    } else if (sim.family === "kodak") {
      fields.push({ key: is120 ? "mediumCode" : "edgeCode", label: "边字型号", type: "text", maxLength: 12 });
      if (!is120) toggle("filmMark", "第 3 帧印 KODAK FILM");
    } else if (sim.family === "phoenix") {
      number("batchFrame", "批次码所在帧", 1, 36);
      toggle("batchMark", "显示批次码 4187-11");
    } else if (sim.family === "chrome") {
      if (is120) number("emulsion", "乳剂号", 0, 999);
      else toggle("halfMark", "显示半格箭头与 A 号");
    } else if (sim.family === "fuji") {
      color("redStripe", "红色识别带");
      color("greenStripe", "绿色识别带");
      if (sim.code === "100" || sim.code === "PREMIUM400") toggle("upperBars", "显示上轨光学码");
    } else if (sim.family === "modern") {
      number("speed", "FUJI 感光度标记", 1, 999);
    } else if (sim.family === "lucky") {
      toggle("brandMark", "显示乐凯厂标");
      toggle("productMark", sim.code === "C200" ? "显示 C200 图标" : "显示 400T 字样");
    }
    if (sim.dx1 && !is120) {
      number("dx1", "DX 主码", 1, 127);
      number("dx2", "DX 副码", 0, 15);
    }
    return fields;
  }

  function register(family, id, name, code, dx1 = 0, dx2 = 0, process = "C-41", medium = "") {
    const color = { movie: rose, lucky: orange, phoenix: "#b57c08" }[family] || gold;
    const rgb = color.slice(1).match(/../g).map(hex => parseInt(hex, 16)).join(", ");
    stocks.push({
      id: `sim-${id}`, name, edgeText: code, process, builtin: true,
      simulation: {
        family, code, dx1, dx2, medium, inkColor: color, frameStart: 1,
        ...(family === "movie" && { keykodeStart: 9190, rollNumber: 239243, year: 2025 }),
        ...(family === "phoenix" && { batchMark: true, batchFrame: 29, lowerInk: "#b27105" }),
        ...(family === "kodak" && { filmMark: true, edgeCode: code, mediumCode: medium, hasDX: !!dx1 }),
        ...(family === "chrome" && { halfMark: true, emulsion: 99 }),
        ...(family === "fuji" && { upperBars: true, redStripe: "#bc0011", greenStripe: "#008610" }),
        ...(family === "modern" && { speed: Number(code.slice(1)) }),
        ...(family === "lucky" && { brandMark: true, productMark: true }),
      },
      sprocketsIn120: family === "movie",
      edgeInk: { color: `rgba(${rgb}, 1)`, glow: "transparent" },
    });
  }
  register("phoenix", "phoenix-ii", "HARMAN PHOENIX II 200", "HARMAN PHOENIX II 200", 105, 3);
  stocks[0].aliases = "蓝凤凰二代 蓝凤凰2 Phoenix 2";
  register("kodak", "e100", "Kodak Ektachrome 100", "E100", 0, 0, "E-6", "E100");
  register("kodak", "e100vs", "Kodak Ektachrome 100 VS", "E100VS", 0, 0, "E-6", "E100VS");
  register("kodak", "ektar", "Kodak Ektar 100", "EKTAR 100", 95, 11, "C-41", "EKTAR 100");
  register("kodak", "image", "Kodak Image 100", "PRO 100", 96, 15);
  register("kodak", "colorplus", "Kodak Color Plus 200", "200-8", 96, 14);
  register("kodak", "gold", "Kodak Gold 200", "GB 200-7", 96, 12, "C-41", "200");
  register("kodak", "ultramax", "Kodak Ultra Max 400", "GC 400", 95, 7);
  register("kodak", "portra-160", "Kodak Portra 160", "PORTRA 160", 95, 14, "C-41", "PORTRA 160");
  register("kodak", "portra-400", "Kodak Portra 400", "PORTRA 400", 95, 13, "C-41", "PORTRA 400");
  register("kodak", "portra-800", "Kodak Portra 800", "800-3", 43, 5, "C-41", "PORTRA 800-2");
  for (const [code, speed] of [["5203", "50D"], ["5207", "250D"], ["5219", "500T"]]) {
    register("movie", code, `Kodak Vision3 ${speed} / ${code}`, code, 0, 0, "ECN-2", code);
  }
  register("chrome", "rvp50", "Fujichrome Velvia 50", "RVP50", 0, 0, "E-6", "RVP50");
  register("chrome", "rvp100", "Fujichrome Velvia 100", "RVP100", 0, 0, "E-6", "RVP100");
  register("chrome", "rdp3", "Fujichrome Provia 100F", "RDPⅢ", 0, 0, "E-6", "RDPⅢ");
  register("fuji", "fujicolor-100", "Fujicolor 100", "100", 39, 1);
  register("fuji", "fujicolor-200", "Fujicolor 200", "200", 39, 1);
  register("fuji", "xtra", "Fujifilm Superia X-TRA 400", "X-TRA400", 39, 4);
  register("fuji", "premium", "Fujifilm Superia Premium 400", "PREMIUM400", 39, 3);
  register("modern", "fuji-200", "Fujifilm 200", "F200", 96, 14);
  register("modern", "fuji-400", "Fujifilm 400", "F400", 95, 7);
  register("lucky", "c200", "Lucky C200 乐凯", "C200", 0, 0, "C-41", "C200");
  register("lucky", "c400", "Lucky C400 乐凯", "400T");

  let savedTuning;
  function readSavedTuning() {
    if (savedTuning) return savedTuning;
    try {
      const parsed = JSON.parse(localStorage.getItem(TUNING_KEY) || "{}");
      savedTuning = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      savedTuning = {};
    }
    return savedTuning;
  }

  function findSimulation(stockOrId) {
    const id = typeof stockOrId === "string" ? stockOrId : stockOrId?.id;
    return stocks.find((stock) => stock.id === id) || null;
  }

  const labelLetters = Object.keys(art.label).filter(ch => /^[A-Z]$/.test(ch)).sort().join("");
  function validLabel(text) {
    return !!text.trim() && Array.from(text.toUpperCase()).every(ch => Object.hasOwn(art.label, ch));
  }

  function normalizeTuning(stock, input) {
    const values = {};
    const allowed = [...customFields(stock), ...customFields(stock, true)];
    for (const field of allowed) {
      if (field.key in values) continue;
      values[field.key] = stock.simulation[field.key];
      const raw = input?.[field.key];
      if (field.type === "color") {
        if (typeof raw === "string" && /^#[\da-f]{6}$/i.test(raw)) values[field.key] = raw.toLowerCase();
      } else if (field.type === "checkbox") {
        if (typeof raw === "boolean") values[field.key] = raw;
      } else if (field.type === "number") {
        if (Number.isFinite(raw)) {
          values[field.key] = Math.max(field.min, Math.min(field.max, Math.round(raw)));
        }
      } else if (field.type === "text" && typeof raw === "string") {
        const text = raw.trim().toUpperCase().slice(0, field.maxLength);
        if (validLabel(text)) values[field.key] = text;
      }
    }
    return values;
  }

  function getTuning(stockOrId) {
    const stock = findSimulation(stockOrId);
    if (!stock) return null;
    const saved = readSavedTuning()[stock.id];
    return normalizeTuning(stock, saved);
  }

  function saveTuning(stockOrId, changes) {
    const stock = findSimulation(stockOrId);
    if (!stock) return false;
    const store = readSavedTuning();
    if (changes === null) delete store[stock.id];
    else store[stock.id] = normalizeTuning(stock, { ...getTuning(stock), ...changes });
    try {
      localStorage.setItem(TUNING_KEY, JSON.stringify(store));
      return true;
    } catch {
      return false;
    }
  }

  function resetTuning(stock) {
    return saveTuning(stock, null);
  }

  function resolve(stock) {
    if (!stock?.simulation) return stock;
    const values = getTuning(stock);
    const sim = stock.simulation;
    const simulation = { ...sim, ...values, customInk: values.inkColor !== findSimulation(stock).simulation.inkColor };
    return { ...stock, simulation };
  }

  function path(shape) {
    if (!paths.has(shape)) paths.set(shape, new Path2D(shape[shape.length - 1]));
    return paths.get(shape);
  }

  function print(c, face, value, x, y, size, spacing = 0, align = 0, maxWidth = Infinity) {
    const glyphs = Array.from(String(value), ch => art[face][ch]);
    const scale = size / 400;
    const width = glyphs.reduce((w, glyph) => w + glyph[0] * scale + spacing, 0);
    c.save();
    c.translate(x - align * Math.min(width, maxWidth), y);
    c.scale(scale * Math.min(1, maxWidth / width), scale);
    for (const glyph of glyphs) {
      c.fill(path(glyph), "evenodd");
      c.translate(glyph[0] + spacing / scale, 0);
    }
    c.restore();
  }

  // Clock and data tracks share the same column boundaries. The final parity bit is odd.
  function dxBits(stock, frame, suffix, numbered) {
    const bits = (n, len) => n.toString(2).padStart(len, "0").slice(-len);
    let data = "101010" + bits(stock.dx1, 7) + "0" + bits(stock.dx2, 4);
    if (numbered) data += bits(frame, 6) + (suffix ? "10" : "00");
    return data + (data.split("1").length % 2) + "0101";
  }

  function dx(c, stock, frame, suffix, x, y, unit, height, numbered = true) {
    if (!stock.dx1) return;
    const data = dxBits(stock, frame, suffix, numbered);
    c.beginPath();
    for (let i = 0; i < data.length; i++) {
      const clock = i < 5 || i >= data.length - 3 || i % 2 === 0;
      const bit = data[i] === "1";
      if (clock || bit) c.rect(x + i * unit, y + (clock ? 0 : height), unit + unit / 40, height * (clock && bit ? 2 : 1));
    }
    c.fill();
  }

  function colorNegative(c, stock, n) {
    const modern = stock.family === "modern";
    const face = modern ? "modern" : "kodak";
    c.fillStyle = stock.inkColor;
    if (modern) {
      print(c, face, n, 245, 166, 160, 0, 0.5);
      print(c, "bold", "FUJI", 1100, 166, 160, 20);
      print(c, face, stock.speed, 1640, 166, 160, -2);
    } else {
      print(c, face, n, 140, 158, 160);
      if (n === 3 && stock.filmMark) {
        print(c, "label", "KODAK    FILM", 1600, 161, 170, 5);
      } else {
        const odd = n % 2;
        const logo = stock.hasDX ? "\ue66a" : "\ue66b";
        print(c, "label", stock.edgeCode, odd ? 1980 : 2150, 161, 170, 5, odd, 1460);
        print(c, "mark", logo, odd ? 2150 : 2005, 145, 125, 0, 1 - odd);
      }
    }
    print(c, face, n, modern ? 230 : 240, modern ? 3470 : 3448, modern ? 200 : 180, modern ? 0 : 10, 0.5);
    print(c, face, `${n}A`, 2304, 3408, 125, modern ? 0 : 10, 1);
    print(c, "mark", "\ue66c", 2304, 3479, 58, 0, 1);
    dx(c, stock, n, false, 460, 3270, 40, 115);
    dx(c, stock, n, true, 2360, 3270, 40, 115);
  }

  // The upper Fuji track uses a separate 17-module code per half frame.
  const fujiMarks = [
    0x1a525,0x1a525,0x1ada5,0x1b565,0x1ad65,0x1ab65,0x1b695,0x1b595,0x1ad95,0x1b655,
    0x1b355,0x1b4d5,0x1acd5,0x1b2d5,0x1a6d5,0x1b535,0x1ad35,0x1ab35,0x1b4b5,0x1acb5,
    0x1b2b5,0x1a6b5,0x1a9b5,0x1a5b5,0x1b54d,0x1ad4d,0x1ab4d,0x1aacd,0x1b52d,0x1ad2d,
    0x1ab2d,0x1b4ad,0x1acad,0x1b2ad,0x1a6ad,0x1a9ad,0x1a5ad,0x1aa6d,0x1a96d,0x1a56d,
    0x1b525,0x1ad25,0x1ab25,0x1b4a5,0x1aca5,0x1b2a5,0x1a6a5,0x1a9a5,0x1a5a5,0x1aa65,
    0x1a965,0x1a565,0x1b495,0x1ac95,0x1b295,0x1a695,0x1a995,0x1a595,0x1b255,0x1a655,
    0x1a4d5,0x1a935,0x1a535,0x1a4b5,0x1aa4d,0x1a94d,0x1a54d,0x1a92d,0x1a52d,0x1a4ad,
    0x1b6d5,0x1b6b5,0x1b5b5,0x1adb5,
  ];

  function fuji(c, stock, n) {
    const { code } = stock;
    let ink = stock.inkColor;
    if (!stock.customInk) {
      ink = c.createLinearGradient(0, 0, 0, 3500);
      for (const [i, color] of ["#cf861d", "#efbd4e", "#d69219", "#dda72e", "#ecbd48", "#c88a1b"].entries()) {
        ink.addColorStop([0, 0.025, 0.062, 0.94, 0.966, 1][i], color);
      }
    }
    c.fillStyle = ink;
    print(c, "narrow", n, 255, 152, 165, 25, 0.5);
    if (stock.family === "chrome") {
      print(c, "fuji", "FUJI", 1730, 153, 80, 20);
      print(c, "fuji", code, 2260, 153, 80, 20);
      print(c, "narrow", n, 255, 3452, 165, 25, 0.5);
      if (stock.halfMark) {
        print(c, "half", "z", 1840, 3539, 340);
        print(c, "half", ">", 2005, 3454, 190);
        print(c, "half", `${n}A`, 2270, 3433, 125, 20);
      }
      return;
    }
    const upperCode = code === "100" || code === "PREMIUM400";
    const superia = code.endsWith("400");
    if (upperCode && stock.upperBars) {
      for (const [i, start] of [605, 2451].entries()) {
        const bars = fujiMarks[n * 2 + i] ?? 0x1aaa9;
        for (let bit = 0; bit < 17; bit++) if (bars & (1 << (16 - bit))) c.fillRect(start + bit * 46, 0, 47, 240);
      }
    }
    const labelX = upperCode ? 3519 : 1215;
    if (superia) print(c, "half", "e", labelX, 207, 270, 20, 0.5);
    else print(c, "fuji", code, labelX, upperCode ? 138 : 153, 80, 20, 0.5);
    print(c, "fuji", "FUJI", upperCode ? 1553 : 2885, 153, 80, 20);
    print(c, "half", `${n}A`, upperCode ? 1973 : 2145, 137, 115, 20, upperCode ? 0 : 0.5);
    print(c, "wide", n, 255, 3447, 165, 25, 0.5);
    const offset = upperCode ? 0 : n < 10 ? 93 : 34;
    print(c, "half", "→", (upperCode ? 1807 : 1830) + offset, 3442, 150);
    print(c, "half", `${n}A`, 2030 + offset, 3434, 125, 20);
    dx(c, stock, n, false, upperCode ? 600 : 510, 3260, upperCode ? 46 : 41, 120, !upperCode);
    dx(c, stock, n, true, upperCode ? 2500 : 2480, 3260, upperCode ? 46 : 41, 120, !upperCode);
    if (code === "200") {
      c.fillStyle = stock.redStripe;
      c.fillRect(0, 320, 3800, 40);
      c.fillStyle = stock.greenStripe;
      for (const y of [262, 398]) c.fillRect(985, y, 1830, 20);
    } else {
      for (const y of code === "X-TRA400" ? [320, 3110] : [3110]) {
        c.fillStyle = stock.redStripe;
        const start = upperCode ? 500 : 400;
        if (superia) for (const x of [start, start + 1900]) c.fillRect(x, y, 1100, 70);
        else c.fillRect(985, y, 1830, 70);
        c.fillStyle = stock.greenStripe;
        c.fillRect(0, y === 320 ? 252 : 3216, 3800, 32);
      }
    }
  }

  function lucky(c, stock, n) {
    c.fillStyle = stock.inkColor;
    print(c, "modern", n, 240, 165, 180, 0, 0.5);
    if (n % 2 === 0) {
      if (stock.brandMark) print(c, "mark", "\ue66e", 1750, 147, 130);
    } else if (stock.productMark) {
      if (stock.code === "C200") print(c, "mark", "\ue66f", 1800, 147, 130);
      else print(c, "mark", "400T", 1800, 159, 165);
    }
    print(c, "modern", `${n}A`, 2000, 3452, 170);
  }

  // Code 128-C module widths for the numeric KeyKode and checksum.
  const symbols = (
    "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 " +
    "112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 " +
    "311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 " +
    "112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 " +
    "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
    "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 " +
    "122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 " +
    "124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 " +
    "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112"
  ).split(" ");
  function keyWidths(code, count, roll = "239243") {
    const values = `02${code}${roll}${String(count).padStart(4, "0")}00`.match(/\d\d/g).map(Number);
    const check = values.reduce((sum, v, i) => sum + (i + 1) * v, 105) % 103;
    return [105, ...values, check, 106].map(i => symbols[i]).join("");
  }

  function cinema(c, stock, n) {
    c.fillStyle = stock.inkColor;
    const phase = (n - 1) % 8;
    const count = (stock.keykodeStart + Math.floor((n - 1) / 8)) % 10000;
    const footage = String(count).padStart(4, "0");
    const roll = String(stock.rollNumber).padStart(6, "0");
    const prefix = { 5203: "ER", 5207: "EN", 5219: "EJ" }[stock.code];
    const dash = x => print(c, "movie", "-", x, 3442, 140);
    if (phase === 1 || phase === 5) {
      let x = 245;
      const widths = keyWidths(stock.code, footage, roll);
      for (let i = 0; i < widths.length; i++) {
        const width = Number(widths[i]) * 17.6;
        if (i % 2 === 0) c.fillRect(x, 3327, width, 160);
        x += width;
      }
      dash(3730);
      return;
    }
    dash(-70);
    if (phase === 0 || phase === 4) {
      if ((count + phase / 4) % 2) print(c, "movie", "↑", 635, 3446, 150);
      const compact = phase === 4;
      const positions = compact ? [2282, 2482, 2684, 3016] : [1170, 1650, 2110, 2870];
      for (const [i, value] of [prefix, roll.slice(0, 2), roll.slice(2), compact ? `${footage}+32` : footage].entries()) {
        print(c, compact ? "key" : "movie", value, positions[i], compact ? 3429 : 3451, compact ? 86 : 150, compact ? -20 : 5);
      }
      print(c, "movie", "●", 3485, 3454, 158);
    } else {
      dash(3730);
      if (phase === 2 && count % 2) {
        const positions = [946, 1550, 1888, 2210, 2600, 2800, 3078];
        for (const [i, s] of ["EASTMAN", stock.code, "392", "01501", "12", "177", stock.year].entries()) {
          print(c, "key", s, positions[i], 3429, 86, -20);
        }
      } else {
        dash(1830);
        if (phase >= 6) {
          const places = [390, 862, 1340, 2290, 2768, 3240];
          print(c, "movie", "#$*>△▽◾☐"[n % 8], places[n % places.length], 3450, 170);
        }
      }
    }
  }

  function scan(c, key, x, y, w, h) {
    const shape = art.phoenix[key];
    c.save();
    c.translate(x, y);
    c.scale(w / shape[0], h / shape[1]);
    c.fill(path(shape), "evenodd");
    c.restore();
  }

  function phoenix(c, stock, n, first) {
    // 5700/5701: 924 px per eight perforations. Use the cut in 5699, one hole earlier.
    c.scale(3800 / 924, 3500 / 850);
    c.translate(115.5, 0);
    c.fillStyle = stock.inkColor;
    scan(c, "product", -108, 9, 443, 36);
    scan(c, "brand", 588, 9, 195, 36);
    if (stock.batchMark && n === stock.batchFrame) scan(c, "batch", 385, 14, 148, 27);
    c.fillStyle = stock.lowerInk;
    if (first && n > 1) dx(c, stock, n - 1, true, 534 - 924, 798, 10.25, 26);
    dx(c, stock, n, false, 72, 798, 10.25, 26);
    dx(c, stock, n, true, 534, 798, 10.25, 26);
    const digits = String(n);
    const big = Math.min(41, 118 / digits.length);
    const start = 6 - digits.length * big / 2;
    for (let i = 0; i < digits.length; i++) {
      scan(c, n === 9 ? "nine" : digits[i], start + i * big, 806, big * 0.81, 41);
    }
    if (art.phoenix[`half${n}`]) {
      scan(c, `half${n}`, 404, 815, n === 9 ? 91 : 116, 26);
      return;
    }
    scan(c, "arrow", 405, 816, 39, 24);
    const small = Math.min(26, 52 / digits.length);
    for (let i = 0; i < digits.length; i++) scan(c, digits[i], 500 - (digits.length - i) * small, 815, small * 0.8, 25);
    scan(c, "A", 500, 815, 21, 25);
  }

  function medium(c, stock, n, offset) {
    const code = stock.medium;
    if (stock.family === "movie") {
      c.translate(0, offset);
      cinema(c, stock, n);
    } else if (stock.family === "kodak") {
      c.fillStyle = stock.inkColor;
      print(c, "kodak", 41 - ((n - 1) % 41), 110, 170, 148, 5);
      print(c, "mark", "\ue66b", 1300, 157, 112);
      print(c, "label", stock.mediumCode, 1950, 172, 152, 5, 0, 1760);
      c.translate(0, offset);
      print(c, "mark", "\ue66d", 90, 3450, 105);
      print(c, "mark", "\ue66d", 2000, 3450, 105);
      print(c, "kodak", n, 2180, 3460, 138, 5);
    } else if (stock.family === "lucky") {
      c.fillStyle = stock.inkColor;
      if (stock.brandMark) print(c, "mark", "\ue66e", 1120, 148, 120);
      if (stock.productMark) print(c, "mark", "\ue66f", 1910, 148, 120);
    } else {
      c.fillStyle = stock.customInk ? stock.inkColor : "#ffb23e";
      const circled = Array.from(String(n), d => "⑩①②③④⑤⑥⑦⑧⑨"[d]).join("");
      print(c, "medium", n % 2 ? String(stock.emulsion).padStart(3, "0") : "FUJI", 820, 142, 110, -12, 1);
      print(c, "medium", circled + (/[69]$/.test(n) ? "." : ""), 1345, 142, 110, 0, 1);
      print(c, "medium", "<", 1465, 142, 110);
      print(c, "medium", code, 1955, 142, 110, -22);
    }
  }

  const painters = { phoenix, kodak: colorNegative, modern: colorNegative, fuji, chrome: fuji, movie: cinema, lucky };

  function enabled(options) {
    const stock = options.stock?.simulation;
    return !!stock && (!options.is120 || !!stock.medium);
  }

  function draw(c, x, y, stripW, stripH, row, options) {
    const stock = options.stock.simulation;
    const pitch = options.edgeMarkW + options.edgeMarkGap;
    const left = x + options.stripPadX + (row.leader ? options.leaderAdvance : 0);
    const start = left - options.edgeMarkGap / 2;
    const slots = row.trimmed ? row.count : row.capacity;
    const end = Math.min(x + stripW, left + slots * (options.slotW + options.slotGap) - options.slotGap / 2);
    const advance = row.edgeMarkStartIndex ?? row.start * (options.slotW + options.slotGap) / pitch;
    const first = Math.floor(advance + 1e-6);
    const origin = start - (advance - first) * pitch;
    const rtl = !options.is120 && options.leaderDirection === "right";
    const axis = 2 * x + stripW;
    c.save();
    c.beginPath();
    c.rect(rtl ? axis - end : start, y, end - start, stripH);
    c.clip();
    for (let i = 0; origin + i * pitch < end - 0.5; i++) {
      c.save();
      const cell = origin + i * pitch;
      const last = cell + pitch >= end - 0.5;
      if (rtl && (cell < start || cell + pitch > end)) {
        // 半格或宽幅跨越边字周期：移动可见片段，保留原有字形和条码的读取方向。
        const from = Math.max(cell, start);
        const to = Math.min(cell + pitch, end);
        c.beginPath();
        c.rect(axis - to, y, to - from, stripH);
        c.clip();
        c.translate(axis - to - (from - cell), y);
      } else {
        c.translate(rtl ? axis - cell - pitch : cell, y);
      }
      const scaleY = options.is120 ? options.textH / 210 : stripH / 3500;
      c.scale(pitch / 3800, scaleY);
      const rollIndex = first + i + 1;
      const frameNumber = stock.frameStart + rollIndex - 1;
      if (options.is120) medium(c, stock, frameNumber, stripH / scaleY - 3500);
      else painters[stock.family](c, stock, frameNumber, rtl ? last : i === 0);
      c.restore();
    }
    c.restore();
  }

  window.FilmEdges = Object.freeze({
    stocks, enabled, draw, dxBits, keyWidths, customFields, labelLetters, validLabel, getTuning, saveTuning, resetTuning, resolve,
  });
})();
