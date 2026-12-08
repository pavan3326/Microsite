import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, convertToParamMap, provideRouter } from '@angular/router';
import { injectListQuery, parseListQuery, serializeListQuery, toApiParams } from './list-query';

const defaults = { sort: ['bucket', '-severity'], filterKeys: ['severity', 'bucket'] };

@Component({ selector: 'wc-spec-list-host', template: '' })
class ListHost {
  readonly list = injectListQuery(defaults);
}

describe('list query state (URL restoration)', () => {
  it('parses the URL, falling back to defaults for bad values', () => {
    const q = parseListQuery(convertToParamMap({ q: 'hart', page: '3', size: '50', severity: 'High,Critical', sort: '-dueOn' }), defaults);
    expect(q).toEqual({ q: 'hart', sort: ['-dueOn'], page: 3, size: 50, filters: { severity: ['High', 'Critical'] }, view: null });
    const bad = parseListQuery(convertToParamMap({ page: '-1', size: '33' }), defaults);
    expect([bad.page, bad.size, bad.sort]).toEqual([1, 25, ['bucket', '-severity']]);
  });

  it('serialises only what differs from the defaults (round trip)', () => {
    const q = parseListQuery(convertToParamMap({ q: 'nair', severity: 'High' }), defaults);
    const params = serializeListQuery(q, defaults);
    expect(params).toEqual({ q: 'nair', sort: null, page: null, size: null, view: null, severity: 'High', bucket: null });
    expect(toApiParams(q)).toEqual({ page: '1', size: '25', q: 'nair', sort: 'bucket,-severity', severity: 'High' });
  });

  it('CR-F1-12: an emptied default filter is written as an empty parameter and parses back as cleared', () => {
    const withDefault = { ...defaults, filters: { bucket: ['Overdue', 'Due now'] } };
    const cleared = { ...parseListQuery(convertToParamMap({}), withDefault), filters: { bucket: [] } };
    const params = serializeListQuery(cleared, withDefault);
    expect(params['bucket']).toBe('');
    expect(params['severity']).toBeNull(); // a filter without a default is still removed when empty
    expect(parseListQuery(convertToParamMap({ bucket: '' }), withDefault).filters['bucket']).toEqual([]);
    expect(serializeListQuery(parseListQuery(convertToParamMap({}), withDefault), withDefault)['bucket']).toBeNull();
  });

  it('writes changes to the URL, resets the page, and restores from it', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([{ path: 'list', component: ListHost }])],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/list?page=4');
    const host = TestBed.createComponent(ListHost).componentInstance;
    await host.list.update({ filters: { severity: ['High'] } });
    expect(router.url).toBe('/list?severity=High');
    await host.list.update({ page: 2 });
    expect(router.url).toBe('/list?severity=High&page=2');

    await router.navigateByUrl('/list?q=okonkwo&bucket=Overdue&size=100');
    const restored = TestBed.createComponent(ListHost).componentInstance;
    expect(restored.list.query()).toMatchObject({ q: 'okonkwo', size: 100, filters: { bucket: ['Overdue'] } });
  });
});
