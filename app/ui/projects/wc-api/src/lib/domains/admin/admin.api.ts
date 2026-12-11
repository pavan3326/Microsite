import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import {
  AccessOptions, ConfigList, GrantRequest, GrantRequestPage, Line, LineChange, LinePage, ListDetail, ListSummary, ListValue, ListValueChange, NewGrantRequest, NewLine,
  NewListValue, NewPerson, OwnerGroup, PeoplePage, Person, PersonChange, Review, ReviewState,
} from './admin.models';

const ifMatch = (version: number) => new HttpHeaders({ 'If-Match': `"${version}"` });
/** A fresh key per create; a retry of the same click reuses it (the caller keeps it until the answer arrives). */
export const newIdempotencyKey = (): string => `adm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const idem = (key: string) => new HttpHeaders({ 'Idempotency-Key': key });

/** `contracts/admin.yaml` (27 operations), as served by app/api AdminController. */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('admin');
  private readonly listsUrl = injectApiUrl('lists');

  people(): Observable<PeoplePage> { return this.http.get<PeoplePage>(this.url('people')); }
  person(login: string): Observable<Person> { return this.http.get<Person>(this.url(`people/${encodeURIComponent(login)}`)); }
  addPerson(body: NewPerson, key: string): Observable<Person> { return this.http.post<Person>(this.url('people'), body, { headers: idem(key) }); }
  updatePerson(login: string, version: number, body: PersonChange): Observable<Person> {
    return this.http.put<Person>(this.url(`people/${encodeURIComponent(login)}`), body, { headers: ifMatch(version) });
  }
  options(): Observable<AccessOptions> { return this.http.get<AccessOptions>(this.url('access-options')); }
  requestRole(login: string, body: NewGrantRequest, key: string): Observable<GrantRequest> {
    return this.http.post<GrantRequest>(this.url(`people/${encodeURIComponent(login)}/grant-requests`), body, { headers: idem(key) });
  }
  requests(status = 'pending'): Observable<GrantRequestPage> { return this.http.get<GrantRequestPage>(this.url('grant-requests'), { params: { status } }); }
  decide(id: number, action: 'approve' | 'reject' | 'withdraw', version: number, note?: string): Observable<GrantRequest> {
    return this.http.post<GrantRequest>(this.url(`grant-requests/${id}/actions/${action}`), action === 'withdraw' ? null : { note: note ?? null }, { headers: ifMatch(version) });
  }
  revoke(grantId: number, version: number, reason: string): Observable<Person> {
    return this.http.post<Person>(this.url(`grants/${grantId}/actions/revoke`), { reason }, { headers: ifMatch(version) });
  }
  currentReview(): Observable<ReviewState> { return this.http.get<ReviewState>(this.url('access-reviews/current')); }
  startReview(key: string): Observable<Review> { return this.http.post<Review>(this.url('access-reviews'), {}, { headers: idem(key) }); }
  decideItem(reviewId: number, itemId: number, version: number, decision: 'KEEP' | 'REMOVE', note?: string): Observable<Review> {
    return this.http.put<Review>(this.url(`access-reviews/${reviewId}/items/${itemId}`), { decision, note: note ?? null }, { headers: ifMatch(version) });
  }
  reviewAction(reviewId: number, action: 'submit' | 'confirm' | 'return', version: number, note?: string): Observable<Review> {
    return this.http.post<Review>(this.url(`access-reviews/${reviewId}/actions/${action}`), action === 'submit' ? null : { note: note ?? null }, { headers: ifMatch(version) });
  }
  lists(): Observable<{ items: ListSummary[] }> { return this.http.get<{ items: ListSummary[] }>(this.url('lists')); }
  list(code: string): Observable<ListDetail> { return this.http.get<ListDetail>(this.url(`lists/${encodeURIComponent(code)}`)); }
  addValue(code: string, body: NewListValue, key: string): Observable<ListValue> {
    return this.http.post<ListValue>(this.url(`lists/${encodeURIComponent(code)}/values`), body, { headers: idem(key) });
  }
  updateValue(code: string, id: number, version: number, body: ListValueChange): Observable<ListValue> {
    return this.http.put<ListValue>(this.url(`lists/${encodeURIComponent(code)}/values/${id}`), body, { headers: ifMatch(version) });
  }
  retireValue(code: string, id: number, version: number, retire: boolean): Observable<ListValue> {
    return this.http.post<ListValue>(this.url(`lists/${encodeURIComponent(code)}/values/${id}/actions/${retire ? 'retire' : 'restore'}`), null, { headers: ifMatch(version) });
  }
  /** GET /lists/{code}: the active values every screen offers (config ListController). */
  configList(code: string): Observable<ConfigList> { return this.http.get<ConfigList>(this.listsUrl(encodeURIComponent(code))); }
  lines(): Observable<LinePage> { return this.http.get<LinePage>(this.url('product-lines')); }
  line(code: string): Observable<Line> { return this.http.get<Line>(this.url(`product-lines/${encodeURIComponent(code)}`)); }
  registerLine(body: NewLine, key: string): Observable<Line> { return this.http.post<Line>(this.url('product-lines'), body, { headers: idem(key) }); }
  updateLine(code: string, version: number, body: LineChange): Observable<Line> {
    return this.http.put<Line>(this.url(`product-lines/${encodeURIComponent(code)}`), body, { headers: ifMatch(version) });
  }
  group(code: string): Observable<OwnerGroup> { return this.http.get<OwnerGroup>(this.url(`product-lines/${encodeURIComponent(code)}/owner-group`)); }
  renameGroup(code: string, version: number, name: string): Observable<OwnerGroup> {
    return this.http.put<OwnerGroup>(this.url(`product-lines/${encodeURIComponent(code)}/owner-group`), { name }, { headers: ifMatch(version) });
  }
}
