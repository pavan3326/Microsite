import { TestBed } from '@angular/core/testing';
import { formatDate, formatMoneyShort, formatNumber } from '@wc/ui/lib/format/format';
import { formatHijri, resetWcDisplayLocale, setWcDisplayLocale, wcDirOf } from '@wc/ui/lib/format/display-locale';
import { resetWcMarket, setWcMarket, wcIndiaMarket, wcUaeMarket } from '@wc/ui/lib/format/market';
import { wcChartValue, wcRtlOptions } from '@wc/ui/lib/domain/chart-options';
import { WcLocaleService, initialLocale } from './locale';

const memory = (v: string | null = null) => {
  let value = v;
  return { get: () => value, set: (x: string) => (value = x) };
};

/** eMACH Insights, 26 Nov 2026: Arabic and right-to-left, numerals, the Hijri date, display-currency formatting. */
describe('UI language and direction (WcLocaleService)', () => {
  afterEach(() => {
    resetWcDisplayLocale();
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = 'en-GB';
  });

  it('starts from ?lang=, else the saved choice, else English, and repairs a damaged value', () => {
    expect(initialLocale(null, null)).toEqual({ lang: 'en-GB', numerals: 'latn', hijri: false });
    expect(initialLocale(JSON.stringify({ lang: 'ar', hijri: true }), null)).toEqual({ lang: 'ar', numerals: 'latn', hijri: true });
    expect(initialLocale(JSON.stringify({ lang: 'ar' }), 'en').lang).toBe('en-GB');
    expect(initialLocale('{not json', 'ar').lang).toBe('ar');
    expect(initialLocale(JSON.stringify({ lang: 'fr' }), null).lang).toBe('en-GB');
  });

  it('sets dir="rtl" and lang="ar" on html for Arabic, and back for English', () => {
    const svc = TestBed.inject(WcLocaleService);
    const store = memory(JSON.stringify({ lang: 'ar' }));
    svc.useStorage(store);
    expect(svc.dir()).toBe('rtl');
    expect(svc.rtl()).toBe(true);
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    svc.setLang('en-GB', false);
    expect(document.documentElement.dir).toBe('ltr');
    expect(JSON.parse(store.get()!).lang).toBe('en-GB');
  });

  it('knows the right-to-left languages', () => {
    expect(wcDirOf('ar')).toBe('rtl');
    expect(wcDirOf('ar-AE')).toBe('rtl');
    expect(wcDirOf('en-GB')).toBe('ltr');
  });
});

describe('Numbers and dates in Arabic', () => {
  afterEach(() => {
    resetWcDisplayLocale();
    resetWcMarket();
  });

  it('keeps Western digits by default and switches to Arabic-Indic digits when chosen', () => {
    setWcMarket(wcUaeMarket({ apiBasePath: '/x', recordNoun: 'client' }));
    setWcDisplayLocale({ lang: 'ar' });
    const bare = (t: string) => t.replace(/[\u2066-\u2069]/g, '');
    expect(formatNumber(1234567)).toBe('\u20661,234,567\u2069');
    expect(bare(formatNumber(1234567))).toBe('1,234,567');
    setWcDisplayLocale({ numerals: 'arab' });
    expect(bare(formatNumber(12))).toBe('١٢');
  });

  it('writes month names in the UI language', () => {
    setWcDisplayLocale({ lang: 'ar' });
    expect(formatDate('2026-11-25')).toMatch(/^25 .+ 2026$/);
    expect(formatDate('2026-11-25')).not.toContain('Nov');
    resetWcDisplayLocale();
    expect(formatDate('2026-11-25')).toBe('25 Nov 2026');
  });

  it('formats the Hijri (Umm al-Qura) date as secondary text, Western digits by default', () => {
    expect(formatHijri('2026-11-25', 'en-GB')).toMatch(/1448/);
    expect(formatHijri('2026-11-25', 'ar')).toMatch(/1448/);
    expect(formatHijri('2026-11-25', 'ar')).not.toMatch(/[٠-٩]/);
    expect(formatHijri('not a date')).toBe('—');
    expect(formatHijri(null)).toBe('—');
  });
});

describe('Display-currency formatting', () => {
  afterEach(() => resetWcMarket());

  it('reads a foreign display currency in K / M / B even in a lakh / crore market', () => {
    setWcMarket(wcIndiaMarket({ apiBasePath: '/x', recordNoun: 'client' }));
    expect(formatMoneyShort(45_200_000)).toMatch(/^₹4\.52\sCr$/);
    expect(formatMoneyShort(1_234_000, 'USD')).toBe('USD 1.2M');
    expect(formatMoneyShort(2_100_000_000, 'USD')).toBe('USD 2.1B');
  });

  it('names the display currency on chart axes and tooltips (money:<ISO>)', () => {
    setWcMarket(wcUaeMarket({ apiBasePath: '/x', recordNoun: 'client' }));
    expect(wcChartValue(48_200_000, 'money', 'axis')).toBe('AED 48.2M');
    expect(wcChartValue(48_200_000, 'money:USD', 'axis')).toBe('USD 48.2M');
    expect(wcChartValue(1234.5, 'money:USD', 'full')).toContain('USD');
  });
});

describe('Right-to-left charts (wcRtlOptions)', () => {
  it('mirrors a column chart: categories run right to left, values on the right', () => {
    const o = wcRtlOptions({ chart: { type: 'column' }, xAxis: { categories: ['A', 'B'] }, yAxis: {} }, true);
    expect((o.xAxis as { reversed?: boolean }).reversed).toBe(true);
    expect((o.yAxis as { opposite?: boolean }).opposite).toBe(true);
    expect((o.legend as { rtl?: boolean }).rtl).toBe(true);
  });

  it('mirrors a horizontal bar chart: bars grow from the right, labels on the right', () => {
    const o = wcRtlOptions({ chart: { type: 'bar', inverted: true }, xAxis: {}, yAxis: [{}] }, true);
    expect((o.xAxis as { opposite?: boolean }).opposite).toBe(true);
    expect((o.yAxis as { reversed?: boolean }[])[0].reversed).toBe(true);
  });

  it('leaves a pie alone apart from text direction, and does nothing left to right', () => {
    const pie = wcRtlOptions({ chart: { type: 'pie' }, series: [{ type: 'pie', data: [1] }] }, true);
    expect(pie.xAxis).toBeUndefined();
    const ltr = { chart: { type: 'column' }, xAxis: {} };
    expect(wcRtlOptions(ltr, false)).toBe(ltr);
  });
});
