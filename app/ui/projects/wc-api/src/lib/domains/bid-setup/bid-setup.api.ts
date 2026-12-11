import { HttpClient, HttpEvent, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import {
  BidSetup, BidSetupChange, BidSetupOptions, BidSetupPeople, ColumnMapping, NewBid, RfpImport, ScaleMapping, ScaleMappingChange, SplitPart,
} from './bid-setup.models';

/** The record's version as the API takes it: `If-Match: "3"` (its ETag). */
const ifMatch = (version: number) => new HttpHeaders({ 'If-Match': `"${version}"` });

/** `contracts/bid-setup.yaml` (13 operations), as served by app/api BidSetupController. */
@Injectable({ providedIn: 'root' })
export class BidSetupApi {
  private readonly http = inject(HttpClient);
  private readonly setupUrl = injectApiUrl('bid-setup');
  private readonly bidsUrl = injectApiUrl('bids');

  /** operationId getBidSetupOptions - GET /bid-setup/options */
  options(): Observable<BidSetupOptions> {
    return this.http.get<BidSetupOptions>(this.setupUrl('options'));
  }

  /** operationId getOpportunityPeople - GET /bid-setup/opportunities/{oppRef}/people */
  people(oppRef: string): Observable<BidSetupPeople> {
    return this.http.get<BidSetupPeople>(this.setupUrl(`opportunities/${encodeURIComponent(oppRef)}/people`));
  }

  /** operationId createBid - POST /bids */
  createBid(body: NewBid): Observable<BidSetup> {
    return this.http.post<BidSetup>(this.bidsUrl(), body);
  }

  /** operationId getBidSetup - GET /bids/{bidRef}/setup */
  setup(bidRef: string): Observable<BidSetup> {
    return this.http.get<BidSetup>(this.bid(bidRef, 'setup'));
  }

  /** operationId updateBidSetup - PUT /bids/{bidRef}/setup (If-Match: the bid's version) */
  updateSetup(bidRef: string, version: number, body: BidSetupChange): Observable<BidSetup> {
    return this.http.put<BidSetup>(this.bid(bidRef, 'setup'), body, { headers: ifMatch(version) });
  }

  /** operationId getScaleMapping - GET /bids/{bidRef}/scale-mapping */
  scaleMapping(bidRef: string): Observable<ScaleMapping> {
    return this.http.get<ScaleMapping>(this.bid(bidRef, 'scale-mapping'));
  }

  /** operationId updateScaleMapping - PUT /bids/{bidRef}/scale-mapping (If-Match: the scale's version) */
  updateScaleMapping(bidRef: string, version: number, body: ScaleMappingChange): Observable<ScaleMapping> {
    return this.http.put<ScaleMapping>(this.bid(bidRef, 'scale-mapping'), body, { headers: ifMatch(version) });
  }

  /** operationId uploadRfp - POST /bids/{bidRef}/imports (multipart, form field "file") */
  upload(bidRef: string, file: File): Observable<HttpEvent<RfpImport>> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<RfpImport>(this.bid(bidRef, 'imports'), form, {
      reportProgress: true,
      observe: 'events',
    });
  }

  /** operationId getCurrentImport - GET /bids/{bidRef}/imports/current (404 before any upload) */
  currentImport(bidRef: string): Observable<RfpImport> {
    return this.http.get<RfpImport>(this.bid(bidRef, 'imports/current'));
  }

  /** operationId mapImportColumns - PUT /bids/{bidRef}/imports/{importId}/mapping */
  mapColumns(bidRef: string, imp: RfpImport, mapping: ColumnMapping): Observable<RfpImport> {
    return this.http.put<RfpImport>(this.imp(bidRef, imp.id, 'mapping'), mapping, { headers: ifMatch(imp.version) });
  }

  /** operationId setImportCounts - PUT /bids/{bidRef}/imports/{importId}/counts: the RFP's own count per section. */
  setCounts(bidRef: string, imp: RfpImport, counts: Readonly<Record<string, number | null>>): Observable<RfpImport> {
    return this.http.put<RfpImport>(this.imp(bidRef, imp.id, 'counts'), { counts }, { headers: ifMatch(imp.version) });
  }

  /** operationId mergeImportRows - POST /bids/{bidRef}/imports/{importId}/rows/actions/merge */
  merge(bidRef: string, imp: RfpImport, rows: readonly number[]): Observable<RfpImport> {
    return this.http.post<RfpImport>(this.imp(bidRef, imp.id, 'rows/actions/merge'), { rows }, { headers: ifMatch(imp.version) });
  }

  /** operationId splitImportRow - POST /bids/{bidRef}/imports/{importId}/rows/{rowId}/actions/split */
  split(bidRef: string, imp: RfpImport, rowId: number, parts: readonly SplitPart[]): Observable<RfpImport> {
    return this.http.post<RfpImport>(this.imp(bidRef, imp.id, `rows/${rowId}/actions/split`), { parts }, { headers: ifMatch(imp.version) });
  }

  /** operationId commitImport - POST /bids/{bidRef}/imports/{importId}/actions/commit */
  commit(bidRef: string, imp: RfpImport, acceptCountDifferences = false): Observable<RfpImport> {
    return this.http.post<RfpImport>(this.imp(bidRef, imp.id, 'actions/commit'), { acceptCountDifferences }, { headers: ifMatch(imp.version) });
  }

  private bid(bidRef: string, tail: string): string {
    return this.bidsUrl(`${encodeURIComponent(bidRef)}/${tail}`);
  }

  private imp(bidRef: string, id: number, tail: string): string {
    return this.bid(bidRef, `imports/${id}/${tail}`);
  }
}
