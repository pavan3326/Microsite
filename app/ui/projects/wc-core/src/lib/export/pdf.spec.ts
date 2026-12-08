import { buildPdfBytes, pdfEncode, pdfTextWidth } from './pdf';
import { buildXlsxBytes } from './xlsx';

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

/** The dependency-free PDF writer: real PDF 1.4 whose text can be read back, with a correct cross-reference table. */
describe('buildPdf', () => {
  it('writes a PDF with the title, header and cells as text, and a valid xref', () => {
    const bytes = buildPdfBytes({ title: 'AUM by branch', subtitle: 'Bank · Q3 2026', sections: [{ header: ['Branch', 'AUM (AED)'], rows: [['Dubai Mall', '1,234.50'], ['Abu Dhabi (Corniche)', null]] }], footer: 'Data as at 25 Nov 2026' });
    const s = latin1(bytes);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('(AUM by branch) Tj');
    expect(s).toContain('(Dubai Mall) Tj');
    expect(s).toContain('(Abu Dhabi \\(Corniche\\)) Tj');
    expect(s).toContain('(Page 1 of 1) Tj');
    const xref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(xref, xref + 4)).toBe('xref');
    const first = /0000000000 65535 f \n(\d{10})/.exec(s)![1];
    expect(s.slice(Number(first), Number(first) + 7)).toBe('1 0 obj');
  });

  it('paginates long tables and repeats the header row', () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`Client ${i + 1}`, String(i)]);
    const s = latin1(buildPdfBytes({ title: 'Clients', sections: [{ header: ['Client', 'Rank'], rows }] }));
    const pages = Number(/\/Count (\d+)/.exec(s)![1]);
    expect(pages).toBeGreaterThan(2);
    expect(s.split('(Client) Tj').length - 1).toBe(pages);
  });

  it('encodes WinAnsi and replaces what it cannot show', () => {
    expect(pdfEncode('Profit – 5%')).toBe('Profit \x96 5%');
    expect(pdfEncode('₹ تكافل')).toBe('? ?????');
    expect(pdfTextWidth('ii', 10)).toBeLessThan(pdfTextWidth('MM', 10));
  });
});

describe('buildXlsx (workbook)', () => {
  it('writes one sheet per table with unique names', () => {
    const text = new TextDecoder().decode(buildXlsxBytes([{ name: 'AUM', header: ['A'], rows: [[1]] }, { name: 'AUM', header: ['B'], rows: [[2]] }]));
    expect(text).toContain('xl/worksheets/sheet2.xml');
    expect(text).toContain('name="AUM 2"');
  });
});
