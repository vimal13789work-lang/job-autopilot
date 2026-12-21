// Builds an editable Word (.docx) file from a CV document, in the browser, with no library:
// a minimal Office Open XML package inside a stored (uncompressed) ZIP. Word, Google Docs and
// LibreOffice open it. The layout is one column (the most ATS-friendly), with the template's
// section order, headings and accent colour.

// ---------- ZIP (store method) ----------
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const u16 = (v) => [v & 0xff, (v >>> 8) & 0xff];
  const u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
  for (const [name, content] of files) {
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const nameBytes = enc.encode(name);
    const crc = crc32(data);
    const local = [0x50, 0x4b, 0x03, 0x04, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0)];
    parts.push(Uint8Array.from(local), nameBytes, data);
    central.push(Uint8Array.from([0x50, 0x4b, 0x01, 0x02, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = Uint8Array.from([0x50, 0x4b, 0x05, 0x06, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), ...u16(0)]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

// ---------- WordprocessingML ----------
const esc = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hex = (c) => (/^#?[0-9a-f]{6}$/i.test(c || '') ? c.replace('#', '').toUpperCase() : '1F4E8C');
const run = (text, { b, i, sz, color, caps } = {}) => `<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${caps ? '<w:caps/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const para = (runs, { align, before = 0, after = 60, border, indent, tabRight, keepNext } = {}) => `<w:p><w:pPr>${keepNext ? '<w:keepNext/>' : ''}${border ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${border}"/></w:pBdr>` : ''}${tabRight ? '<w:tabs><w:tab w:val="right" w:pos="9638"/></w:tabs>' : ''}<w:spacing w:before="${before}" w:after="${after}"/>${indent ? `<w:ind w:left="${indent}" w:hanging="200"/>` : ''}${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${runs}</w:p>`;
const bullet = (text) => para(run(`•\u00a0\u00a0${text}`), { indent: 360, after: 30 });

const DEFAULT_TITLES = { summary: 'Summary', skills: 'Skills', experience: 'Experience', projects: 'Projects', education: 'Education', certifications: 'Certifications', achievements: 'Achievements', languages: 'Languages' };

export function cvDocumentXml(d, { order, titles = {}, accent = '#1f4e8c' } = {}) {
  const A = hex(accent);
  const head = (key) => para(run(titles[key] || DEFAULT_TITLES[key], { b: true, caps: true, sz: 21, color: A }), { before: 200, after: 60, border: A, keepNext: true });
  const out = [];
  out.push(para(run(d.name, { b: true, sz: 40 }), { after: 20 }));
  if (d.headline) out.push(para(run(d.headline, { sz: 23 }), { after: 20 }));
  if (d.contact?.length) out.push(para(run(d.contact.join('  |  '), { sz: 19, color: '444444' }), { after: 120, border: '111111' }));
  const sections = {
    summary: () => d.summary && [para(run(d.summary))],
    skills: () => (d.skillGroups?.length ? d.skillGroups.map((g) => para(run(`${g.label}: `, { b: true }) + run(g.items), { after: 30 }))
      : d.skills?.length ? [para(run(d.skills.join(' · ')))] : null),
    experience: () => d.experience?.length && [
      ...d.experience.flatMap((e) => [
        para(run(e.heading, { b: true }) + (e.period ? `<w:r><w:tab/></w:r>${run(e.period, { color: '444444' })}` : ''), { before: 100, after: 20, tabRight: true, keepNext: true }),
        ...(e.sub ? [para(run(e.sub, { i: true }), { after: 20 })] : []),
        ...e.lines.map(bullet),
      ]),
      ...(d.earlier?.length ? [para(run('Earlier: ', { b: true }) + run(d.earlier.join('; ')), { before: 60 })] : []),
    ],
    projects: () => d.projects?.length && d.projects.map(bullet),
    education: () => d.education?.length && d.education.map(bullet),
    certifications: () => d.certifications?.length && d.certifications.map(bullet),
    achievements: () => d.achievements?.length && d.achievements.map(bullet),
    languages: () => d.languages?.length && [para(run(d.languages.join(', ')))],
  };
  for (const key of order || Object.keys(DEFAULT_TITLES)) {
    const body = sections[key]?.();
    if (body && body.length) out.push(head(key), ...body);
  }
  if (d.notice) out.push(para(run(d.notice, { sz: 19, color: '444444' }), { before: 160 }));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${out.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;

export function buildDocx(d, opts = {}) {
  return zipStore([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
    ['word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['word/document.xml', cvDocumentXml(d, opts)],
    ['word/styles.xml', STYLES],
    ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(`${d.name} CV`)}</dc:title><dc:creator>${esc(d.name)}</dc:creator></cp:coreProperties>`],
  ]);
}
