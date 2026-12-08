import { HttpClient, HttpHeaders, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import { Bid, BidLine, BidLineReopen, BidLineReturn, BidLineUpdate, BidList, BidScale, BidSummary, BulkApproveRequest, BulkApproveResult } from './bid.models';

/** The line's version as the API takes it: `If-Match: "3"` (its ETag). */
const ifMatch = (version: number) => new HttpHeaders({ 'If-Match': `"${version}"` });

/** `contracts/deal-studio.yaml`, the bid domain (9 operations), as served by app/api BidController. */
@Injectable({ providedIn: 'root' })
export class BidApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('bids');

  /** operationId listBids - GET /bids */
  listBids(): Observable<BidList<BidSummary>> {
    return this.http.get<BidList<BidSummary>>(this.url());
  }

  /** operationId getBid - GET /bids/{bidRef} */
  getBid(bidRef: string): Observable<Bid> {
    return this.http.get<Bid>(this.url(encodeURIComponent(bidRef)));
  }

  /** operationId getScale - GET /bids/{bidRef}/scale */
  getScale(bidRef: string): Observable<BidScale> {
    return this.http.get<BidScale>(this.url(`${encodeURIComponent(bidRef)}/scale`));
  }

  /** operationId listLines - GET /bids/{bidRef}/lines */
  listLines(bidRef: string): Observable<BidList<BidLine>> {
    return this.http.get<BidList<BidLine>>(this.url(`${encodeURIComponent(bidRef)}/lines`));
  }

  /** operationId getLine - GET /bids/{bidRef}/lines/{lineRef} (ETag: the line's version) */
  getLine(bidRef: string, lineRef: string): Observable<HttpResponse<BidLine>> {
    return this.http.get<BidLine>(this.lineUrl(bidRef, lineRef), { observe: 'response' });
  }

  /** operationId updateLine - PUT /bids/{bidRef}/lines/{lineRef} (If-Match: the line's version) */
  updateLine(bidRef: string, lineRef: string, version: number, changes: BidLineUpdate): Observable<BidLine> {
    return this.http.put<BidLine>(this.lineUrl(bidRef, lineRef), changes, { headers: ifMatch(version) });
  }

  /** operationId approveLine - POST /bids/{bidRef}/lines/{lineRef}/actions/approve */
  approveLine(bidRef: string, lineRef: string, version: number): Observable<BidLine> {
    return this.http.post<BidLine>(this.lineUrl(bidRef, lineRef, 'actions/approve'), null, { headers: ifMatch(version) });
  }

  /** operationId sendForSignoff - POST /bids/{bidRef}/lines/{lineRef}/actions/send-for-signoff */
  sendForSignoff(bidRef: string, lineRef: string, version: number): Observable<BidLine> {
    return this.http.post<BidLine>(this.lineUrl(bidRef, lineRef, 'actions/send-for-signoff'), null, { headers: ifMatch(version) });
  }

  /** operationId returnLine - POST /bids/{bidRef}/lines/{lineRef}/actions/return */
  returnLine(bidRef: string, lineRef: string, version: number, body: BidLineReturn): Observable<BidLine> {
    return this.http.post<BidLine>(this.lineUrl(bidRef, lineRef, 'actions/return'), body, { headers: ifMatch(version) });
  }

  /** operationId bulkApproveLines - POST /bids/{bidRef}/lines/actions/bulk-approve: the same rule per line, a result per line. */
  bulkApprove(bidRef: string, body: BulkApproveRequest): Observable<BulkApproveResult> {
    return this.http.post<BulkApproveResult>(this.url(`${encodeURIComponent(bidRef)}/lines/actions/bulk-approve`), body);
  }

  /** operationId reopenLine - POST /bids/{bidRef}/lines/{lineRef}/actions/reopen (If-Match: the line's version) */
  reopenLine(bidRef: string, lineRef: string, version: number, body: BidLineReopen = {}): Observable<BidLine> {
    return this.http.post<BidLine>(this.lineUrl(bidRef, lineRef, 'actions/reopen'), body, { headers: ifMatch(version) });
  }

  private lineUrl(bidRef: string, lineRef: string, tail = ''): string {
    return this.url(`${encodeURIComponent(bidRef)}/lines/${encodeURIComponent(lineRef)}${tail ? '/' + tail : ''}`);
  }
}
