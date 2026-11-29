/**
 * Fixed Loại vàng/bạc — products.metal_class (P5-01).
 * Shared by Website /admin catalog; independent of category / gold_price_rows.metal.
 */
(function (global) {
  "use strict";

  var VALUES = ["GOLD_INVESTMENT", "GOLD_JEWELRY", "SILVER_INVESTMENT", "SILVER_JEWELRY"];

  var LABELS = {
    GOLD_INVESTMENT: "Vàng tích trữ",
    GOLD_JEWELRY: "Vàng trang sức",
    SILVER_INVESTMENT: "Bạc tích trữ",
    SILVER_JEWELRY: "Bạc trang sức",
  };

  var OPTIONS = VALUES.map(function (value) {
    return { value: value, label: LABELS[value] };
  });

  function isMetalClass(value) {
    var raw = String(value == null ? "" : value).trim().toUpperCase();
    return VALUES.indexOf(raw) >= 0;
  }

  function parseMetalClass(value) {
    var raw = String(value == null ? "" : value).trim().toUpperCase();
    return isMetalClass(raw) ? raw : null;
  }

  function metalClassLabel(value) {
    var parsed = parseMetalClass(value);
    return parsed ? LABELS[parsed] : "—";
  }

  function fillSelect(selectEl, selected) {
    if (!selectEl) return;
    var keep = parseMetalClass(selected) || "";
    selectEl.innerHTML = "";
    var empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "Chọn loại";
    selectEl.appendChild(empty);
    OPTIONS.forEach(function (opt) {
      var o = document.createElement("option");
      o.value = opt.value;
      o.textContent = opt.label;
      selectEl.appendChild(o);
    });
    selectEl.value = keep;
  }

  global.TLKVMetalClass = Object.freeze({
    VALUES: VALUES,
    LABELS: LABELS,
    OPTIONS: OPTIONS,
    isMetalClass: isMetalClass,
    parseMetalClass: parseMetalClass,
    metalClassLabel: metalClassLabel,
    fillSelect: fillSelect,
  });
})(typeof window !== "undefined" ? window : globalThis);
