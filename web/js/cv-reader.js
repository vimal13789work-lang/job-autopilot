// Reads a CV entirely inside the browser. The file never leaves the device.
import { sniffType } from './core/profile.js';

export const MAX_CV_BYTES = 5 * 1024 * 1024;

export async function extractText(bytes) {
  const type = sniffType(bytes);
  if (type === 'pdf') {
    const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
    const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true }).promise;
    const parts = [];
    for (let p = 1; p <= Math.min(doc.numPages, 15); p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      let line = '';
      let lastY = null;
      for (const it of content.items) {
        const y = it.transform?.[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) { parts.push(line); line = ''; }
        line += it.str + (it.hasEOL ? '\n' : ' ');
        lastY = y;
      }
      parts.push(line);
    }
    return { type, text: parts.join('\n') };
  }
  if (type === 'docx') {
    if (!globalThis.mammoth) await loadScript(new URL('../vendor/mammoth.browser.min.js', import.meta.url).href);
    const r = await globalThis.mammoth.extractRawText({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
    return { type, text: r.value };
  }
  if (type === 'txt') return { type, text: new TextDecoder().decode(bytes) };
  throw new Error('Please upload a PDF, Word (DOCX) or plain-text CV.');
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load the Word reader'));
    document.head.append(s);
  });
}
