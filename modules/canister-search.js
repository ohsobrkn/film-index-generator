// Shared by the standalone catalog, its editor and the offline FILM picker.
(function (root) {
  "use strict";
  const aliases = {
    kodak: "柯达", fujifilm: "富士", ilford: "伊尔福 依尔福",
    agfa: "爱克发", foma: "福马", lomography: "乐魔"
  };

  function normalize(value) {
    return String(value ?? "").normalize("NFKC").toLowerCase();
  }

  function compact(value) {
    return value.replace(/[\s'’._‐‑–—-]+/g, "");
  }

  function indexItem(item, includeSource = false) {
    const attrs = item.attrs || {};
    const brand = normalize(attrs.manufacturer);
    const name = normalize(item.name);
    const fields = [name, item.notes, ...Object.values(attrs), ...(item.tags || []),
      aliases[brand], includeSource ? item.sourceName : ""].map(normalize).filter(Boolean);
    // Keep fields separate so adjacent ISO and format values never form a model number.
    const text = fields.concat(fields.map(compact), compact(brand + name)).join("\n");
    return { text, iso: String(attrs.iso ?? ""), id: compact(normalize(item.id)) };
  }

  function compile(query) {
    const terms = normalize(query).replace(/iso\s*[:=]?\s*(\d+)/g, " iso:$1 ")
      .split(/[\s,，、;；]+/).filter(Boolean).map(compact).filter(Boolean);
    return (entry) => terms.every((term) => {
      if (/^iso:\d+$/.test(term)) return entry.iso === term.slice(4);
      return entry.text.includes(term) || entry.id === term;
    });
  }

  const api = { indexItem, compile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CanisterSearch = api;
})(globalThis);
