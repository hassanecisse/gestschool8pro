/* ======================================================================
   COMPTABILITÉ (Lot 18) — Exports et impressions : Excel (.xlsx), CSV, PDF (impression), JSON
   Chaque état est décrit par un « modèle de tableau » unique, converti en HTML (écran / impression), CSV et XLSX :
   { titre, sous, cols:[{k, l, t:"n"|"d"|"s", w}], rows:[{…, _c:"tot"|"grp"|"sub"}], note }
   ====================================================================== */
/* --- Écriture d'un classeur .xlsx sans bibliothèque (ZIP « stockage » + XML) --- */
const CPT_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const cptCrc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CPT_CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function cptZip(files) {   // files: [{name, data:Uint8Array}] → Uint8Array (méthode 0, sans compression)
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0; const w16 = (a, v) => { a.push(v & 255, (v >> 8) & 255); }, w32 = (a, v) => { a.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255); };
  files.forEach((f) => { const nb = enc.encode(f.name), crc = cptCrc32(f.data), h = []; w32(h, 0x04034b50); w16(h, 20); w16(h, 0x0800); w16(h, 0); w16(h, 0); w16(h, 0x21); w32(h, crc); w32(h, f.data.length); w32(h, f.data.length); w16(h, nb.length); w16(h, 0);
    parts.push(new Uint8Array(h), nb, f.data); const c = []; w32(c, 0x02014b50); w16(c, 20); w16(c, 20); w16(c, 0x0800); w16(c, 0); w16(c, 0); w16(c, 0x21); w32(c, crc); w32(c, f.data.length); w32(c, f.data.length); w16(c, nb.length); w16(c, 0); w16(c, 0); w16(c, 0); w16(c, 0); w32(c, 0); w32(c, off); cen.push(new Uint8Array(c), nb); off += h.length + nb.length + f.data.length; });
  const cs = cen.reduce((a, x) => a + x.length, 0), end = []; w32(end, 0x06054b50); w16(end, 0); w16(end, 0); w16(end, files.length); w16(end, files.length); w32(end, cs); w32(end, off); w16(end, 0);
  const all = parts.concat(cen, [new Uint8Array(end)]), out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let p = 0; all.forEach((x) => { out.set(x, p); p += x.length; }); return out;
}
const cptXml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const cptCol = (i) => { let s = ""; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
/* sheets: [{ name, rows:[[cellule…]], widths:[…], bold:[index de lignes en gras], titleRows:n }] ; cellule = nombre | texte | {v, s:"b"|"n"|"nb"|"t"} */
function cptXlsxBytes(sheets) {
  const enc = new TextEncoder(), used = new Set();
  const names = sheets.map((s, i) => { let n = String(s.name || "Feuille" + (i + 1)).replace(/[\[\]:*?\/\\]/g, " ").slice(0, 31).trim() || "Feuille" + (i + 1); let b = n, k = 2; while (used.has(n.toLowerCase())) { n = b.slice(0, 28) + " " + k++; } used.add(n.toLowerCase()); return n; });
  const sx = sheets.map((s) => { const bold = new Set(s.bold || []); let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">' + (s.freeze ? `<pane ySplit="${s.freeze}" topLeftCell="A${s.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : "") + "</sheetView></sheetViews>";
    if (s.widths) x += "<cols>" + s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("") + "</cols>"; x += "<sheetData>";
    s.rows.forEach((r, ri) => { x += `<row r="${ri + 1}">`; (r || []).forEach((c, ci) => { if (c === null || c === undefined || c === "") return; const ref = cptCol(ci) + (ri + 1); const o = typeof c === "object" ? c : { v: c }; const isN = typeof o.v === "number" && isFinite(o.v), st = o.s || (bold.has(ri) ? (isN ? "nb" : "b") : isN ? "n" : "t"), si = { t: 0, b: 1, n: 2, nb: 3, d: 4 }[st] || 0;
      x += isN ? `<c r="${ref}" s="${si}"><v>${o.v}</v></c>` : `<c r="${ref}" s="${si}" t="inlineStr"><is><t xml:space="preserve">${cptXml(o.v)}</t></is></c>`; }); x += "</row>"; });
    return x + "</sheetData><pageMargins left=\"0.5\" right=\"0.5\" top=\"0.6\" bottom=\"0.6\" header=\"0.3\" footer=\"0.3\"/><pageSetup orientation=\"landscape\" fitToHeight=\"0\"/></worksheet>"; });
  const files = [{ name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") + "</Types>") },
    { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: "xl/workbook.xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => `<sheet name="${cptXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + "</sheets></workbook>") },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: "xl/styles.xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]\\-#,##0.00"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3E3B0"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>') }]
    .concat(sx.map((x, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(x) })));
  return cptZip(files);
}
function cptTelecharger(nom, data, mime) { const b = new Blob([data], { type: mime }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = nom; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); }
const cptNomFichier = (s) => String(s || "export").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "export";

/* --- Modèle de tableau → formats --- */
const cptCellVal = (c, r) => (r[c.k] == null ? "" : r[c.k]);
function cptTblRows(M) { return M.rows.map((r) => M.cols.map((c) => { const v = cptCellVal(c, r); return c.t === "n" ? (v === "" ? "" : Number(v)) : v; })); }
function cptTblXlsx(M, nom) {
  const rows = [[{ v: M.titre, s: "b" }]]; if (M.sous) rows.push([M.sous]); rows.push([]); const h = rows.length; rows.push(M.cols.map((c) => ({ v: c.l, s: "b" })));
  const bold = []; M.rows.forEach((r, i) => { if (r._c) bold.push(rows.length); rows.push(M.cols.map((c) => { const v = cptCellVal(c, r); return c.t === "n" ? (v === "" ? "" : Number(v)) : v; })); });
  if (M.note) { rows.push([]); rows.push([M.note]); }
  const widths = M.cols.map((c) => c.w || (c.t === "n" ? 16 : c.k === "lib" ? 46 : 14));
  const sh = { name: M.feuille || M.titre, rows, widths, bold: [h, ...bold], freeze: h + 1 }; cptTelecharger(cptNomFichier(nom || M.titre) + ".xlsx", cptXlsxBytes([sh]), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
function cptTblXlsxMulti(feuilles, nom) { cptTelecharger(cptNomFichier(nom) + ".xlsx", cptXlsxBytes(feuilles.map((M) => { const rows = [[{ v: M.titre, s: "b" }]]; if (M.sous) rows.push([M.sous]); rows.push([]); const h = rows.length; rows.push(M.cols.map((c) => ({ v: c.l, s: "b" }))); const bold = [h]; M.rows.forEach((r) => { if (r._c) bold.push(rows.length); rows.push(M.cols.map((c) => { const v = cptCellVal(c, r); return c.t === "n" ? (v === "" ? "" : Number(v)) : v; })); }); return { name: M.feuille || M.titre, rows, widths: M.cols.map((c) => c.w || (c.t === "n" ? 16 : c.k === "lib" ? 46 : 14)), bold, freeze: h + 1 }; })), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); }
function cptTblCsv(M, nom) { const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"'; const lines = [[M.titre], M.sous ? [M.sous] : null, [], M.cols.map((c) => c.l), ...cptTblRows(M)].filter(Boolean); cptTelecharger(cptNomFichier(nom || M.titre) + ".csv", "\ufeff" + lines.map((r) => r.map((v, i) => (typeof v === "number" ? String(v).replace(".", ",") : q(v))).join(";")).join("\r\n"), "text/csv;charset=utf-8"); }
function cptTblHtml(M, K, o = {}) {
  const th = M.cols.map((c) => `<th${c.t === "n" ? ' class="r"' : ""}>${esc(c.l)}</th>`).join("");
  const body = M.rows.map((r) => `<tr class="${r._c ? "cp-" + r._c : ""}">${M.cols.map((c) => { const v = cptCellVal(c, r); return `<td${c.t === "n" ? ' class="r"' : ""}>${c.t === "n" ? (v === "" ? "" : esc(cptFmt(v, K, c.vide !== false))) : c.t === "d" ? esc(cptDate(v)) : esc(v)}</td>`; }).join("")}</tr>`).join("");
  return `<div class="tw"><table class="t cp-t"><thead><tr>${th}</tr></thead><tbody>${body || `<tr><td colspan="${M.cols.length}" class="mut">Aucune donnée pour cette période.</td></tr>`}</tbody></table></div>`;
}
/* Impression / PDF : en-tête de l'école, titre, période, tableau — A4 paysage par défaut */
async function cptImprimer(e, M, K, o = {}) {
  const s = e.ecole; await precharge(s);
  const corps = `<h2>${esc(M.titre)}</h2>${M.sous ? `<p class="mut" style="margin:0 0 6px">${esc(M.sous)}</p>` : ""}${cptTblHtml(M, K)}${M.note ? `<p class="mut sm">${esc(M.note)}</p>` : ""}<p class="mut sm" style="margin-top:8px">Référentiel : ${esc(K.zone.nom)} · Devise : ${esc(K.zone.symbole)} · Édité par GestSchool Pro</p>`;
  printHTML(`<div class="sprint cpprint"><div class="pgfit">${entete(s)}${corps}${pied(s)}</div></div>`, { size: o.size || "A4", orient: o.orient || "landscape", margin: "10mm" });
}
/* Barre d'export standard : Imprimer · PDF · Excel · CSV (les actions ACT sont rattachées à l'état courant) */
let CPT_EXP = null;
function cptBarreExport(M, K, o = {}) {
  CPT_EXP = { M, K, o };
  const p = cptP(o.perm || "cpt_livres");
  return `<div class="cp-exp"><button class="btn line sm" data-act="cp-print">${ic("print")} Imprimer</button><button class="btn line sm" data-act="cp-pdf">${ic("file")} PDF</button><button class="btn line sm" data-act="cp-xlsx">${ic("download")} Excel</button><button class="btn line sm" data-act="cp-csv">${ic("download")} CSV</button></div>`;
}
ACT["cp-print"] = () => { if (CPT_EXP) cptImprimer(CPT_EXP.K.e, CPT_EXP.M, CPT_EXP.K, CPT_EXP.o); };
ACT["cp-pdf"] = () => { if (!CPT_EXP) return; toast("Dans la fenêtre d'impression, choisissez « Enregistrer au format PDF ».", "ok"); setTimeout(() => cptImprimer(CPT_EXP.K.e, CPT_EXP.M, CPT_EXP.K, CPT_EXP.o), 400); };
ACT["cp-xlsx"] = () => { if (CPT_EXP) cptTblXlsx(CPT_EXP.M, CPT_EXP.M.fichier); };
ACT["cp-csv"] = () => { if (CPT_EXP) cptTblCsv(CPT_EXP.M, CPT_EXP.M.fichier); };
