import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';

const ifMatch = (v?: number) => v === undefined ? new HttpHeaders() : new HttpHeaders({ 'If-Match': `"${v}"` });

export interface AdminOverview {
  readonly screenId: string;
  readonly users: readonly { id: string; version: number; login: string; displayName: string; roleCode: string; scope: string; status: string; lastReviewedBy?: string; lastReviewedAt?: string }[];
  readonly ownerGroups: readonly { id: string; version: number; productLine: string; pla: string; ced: string; plp: string; cmo: string; sbo: string }[];
  readonly metadataLists: readonly { id: string; version: number; listCode: string; scope: string; value: string; status: string; updatedBy: string }[];
  readonly approvalChains: readonly { id: string; version: number; name: string; triggerRule: string; steps: string; sodChecked: boolean; updatedBy: string }[];
  readonly terminology: readonly { id: string; version: number; language: string; key: string; term: string; productLine: string }[];
  readonly templates: readonly { id: string; version: number; name: string; channel: string; subject: string; body: string; updatedBy: string }[];
  readonly integrations: readonly { id: string; version: number; system: string; direction: string; status: string; lastSyncAt: string; errorCount: number }[];
  readonly releases: readonly { id: string; version: number; tag: string; summary: string; impactedAreas: string; status: 'draft' | 'approved' | 'promoted' | 'rolled_back'; approvedBy?: string; promotedBy?: string }[];
  readonly scales: readonly { id: string; version: number; bankName: string; codes: string; commercialRule: string; moneyConfirmed: boolean; confirmedBy?: string }[];
  readonly auditEntries: readonly { id: number; occurredAt: string; actorLogin: string; actorKind: string; action: string; entityType: string; entityId: string; detailJson: string }[];
  readonly productLines: readonly { id: string; version: number; code: string; name: string; regions: string; opportunityTypes: string; status: string }[];
  readonly access: { adm: boolean; sec: boolean; pla: boolean; sop: boolean; mkt: boolean; plp: boolean; com: boolean };
}

@Injectable({ providedIn: 'root' })
export class AdminGovernanceApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('admin');

  overview(screenId: string, query?: string): Observable<AdminOverview> {
    let params = new HttpParams().set('screenId', screenId);
    if (query && query.trim()) params = params.set('q', query.trim());
    return this.http.get<AdminOverview>(this.url('overview'), { params });
  }
  grantRole(body: { login: string; displayName: string; roleCode: string; scope: string }): Observable<unknown> {
    return this.http.post(this.url('users/grants'), body);
  }
  confirmAccessReview(grantId: string, version: number): Observable<unknown> {
    return this.http.post(this.url(`users/grants/${encodeURIComponent(grantId)}/actions/confirm-review`), {}, { headers: ifMatch(version) });
  }
  saveOwnerGroup(body: { productLine: string; pla: string; ced: string; plp: string; cmo: string; sbo: string }): Observable<unknown> {
    return this.http.post(this.url('owner-groups'), body);
  }
  addMetadataValue(body: { listCode: string; scope: string; value: string }): Observable<unknown> {
    return this.http.post(this.url('metadata'), body);
  }
  addApprovalChain(body: { name: string; triggerRule: string; steps: string }): Observable<unknown> {
    return this.http.post(this.url('approval-chains'), body);
  }
  addTerminology(body: { language: string; key: string; term: string; productLine: string }): Observable<unknown> {
    return this.http.post(this.url('terminology'), body);
  }
  addTemplate(body: { name: string; channel: string; subject: string; body: string }): Observable<unknown> {
    return this.http.post(this.url('templates'), body);
  }
  addIntegration(body: { system: string; direction: string }): Observable<unknown> {
    return this.http.post(this.url('integrations'), body);
  }
  createRelease(body: { tag: string; summary: string; impactedAreas: string }): Observable<unknown> {
    return this.http.post(this.url('releases'), body);
  }
  releaseAction(releaseId: string, action: 'approve' | 'promote' | 'rollback', version: number): Observable<unknown> {
    return this.http.post(this.url(`releases/${encodeURIComponent(releaseId)}/actions/${action}`), {}, { headers: ifMatch(version) });
  }
  addScale(body: { bankName: string; codes: string; commercialRule: string }): Observable<unknown> {
    return this.http.post(this.url('scales'), body);
  }
  confirmScaleMoney(scaleId: string, version: number): Observable<unknown> {
    return this.http.post(this.url(`scales/${encodeURIComponent(scaleId)}/actions/confirm-money`), {}, { headers: ifMatch(version) });
  }
  registerProductLine(body: { code: string; name: string; regions: string; opportunityTypes: string }): Observable<unknown> {
    return this.http.post(this.url('product-lines'), body);
  }
}
