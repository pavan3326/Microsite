import { buildXlsxBytes, xlsxColumn } from './xlsx';

/** RS6: the dependency-free .xlsx writer produces a ZIP package with the sheet, numbers kept as numbers. */
describe('buildXlsx', () => {
  it('writes a ZIP (PK) with the workbook parts, text inline and numbers raw', () => {
    const bytes = buildXlsxBytes({ name: 'AUM by branch', header: ['Branch', 'AUM', 'Currency'], rows: [['Delhi & NCR', 12345678.5, 'INR'], ['Pune', null, 'INR']] });
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('PK');
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('xl/worksheets/sheet1.xml');
    expect(text).toContain('<v>12345678.5</v>');
    expect(text).toContain('Delhi &amp; NCR');
    expect(text).toContain('name="AUM by branch"');
  });

  it('names columns A..Z, AA..', () => {
    expect([xlsxColumn(0), xlsxColumn(25), xlsxColumn(26), xlsxColumn(51), xlsxColumn(52)]).toEqual(['A', 'Z', 'AA', 'AZ', 'BA']);
  });
});
