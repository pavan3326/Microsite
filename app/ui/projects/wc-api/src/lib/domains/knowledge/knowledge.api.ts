import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';

const ifMatch = (v?: number) => v === undefined ? new HttpHeaders() : new HttpHeaders({ 'If-Match': `"${v}"` });

/** One of the six readiness checks for a line (registration, knowledge, journeys, features, commercials, sandbox). */
export interface ReadinessCheck {
  readonly code: string; readonly label: string; readonly passed: boolean; readonly detail: string; readonly fixScreen: string;
}

export interface KnowledgeOverview {
  readonly productLine: string;
  readonly productLines: readonly string[];
  readonly annexures: readonly { id: string; version: number; title: string; category: string; validUntil: string; owner: string; status: string }[];
  readonly uploads: readonly { id: string; version: number; fileName: string; rowsAccepted: number; rowsRejected: number; status: string; uploadedBy: string; uploadedAt: string }[];
  readonly releaseDiffs: readonly { id: string; version: number; release: string; summary: string; impactedRooms: number; status: string; approvedBy?: string }[];
  readonly journeys: readonly { id: string; version: number; name: string; opportunityType: string; outcome: string; status: string; updatedBy: string }[];
  readonly features: readonly { id: string; version: number; name: string; kind: string; weeks: number; releaseTag: string; status: string; updatedBy: string }[];
  readonly answers: readonly { id: string; version: number; topic: string; category: string; fit: string; canonicalText: string; owner: string }[];
  readonly proofs: readonly { id: string; version: number; client: string; headline: string; expiresAt: string; consentStatus: string; owner: string; approvedBy?: string }[];
  readonly collateral: readonly { id: string; version: number; title: string; format: string; audience: string; updatedBy: string }[];
  readonly templates: readonly { id: string; version: number; name: string; blockType: string; status: string; updatedBy: string }[];
  readonly regionalTeams: readonly { id: string; version: number; region: string; person: string; roleTitle: string; active: boolean }[];
  readonly readiness: { version: number; publishedTag: string; status: string; checksPassed: number; checksTotal: number; note: string; publishedBy?: string; publishedAt?: string; checks?: readonly ReadinessCheck[] };
  readonly health: readonly { id: string; version: number; kind: string; item: string; severity: string; status: string; resolvedBy?: string }[];
  readonly bidPromotions: readonly { id: string; version: number; sourceBid: string; topic: string; answerText: string; suggestedBy: string; status: string }[];
  readonly performance: readonly { id: string; asset: string; roomViews: number; rfpReuses: number; winRatePct: number }[];
  readonly access: { ced: boolean; pla: boolean; plp: boolean; rgo: boolean; sbo: boolean; cmo: boolean; tec: boolean; leg: boolean };
}

@Injectable({ providedIn: 'root' })
export class KnowledgeApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('knowledge');

  overview(screenId: string, productLine?: string): Observable<KnowledgeOverview> {
    let params = new HttpParams().set('screenId', screenId);
    if (productLine) params = params.set('productLine', productLine);
    return this.http.get<KnowledgeOverview>(this.url('overview'), { params });
  }
  addAnnexure(body: { title: string; category: string; validUntil: string }): Observable<unknown> {
    return this.http.post(this.url('annexures'), body);
  }
  addUpload(productLine: string, body: { fileName: string; rowsAccepted: number; rowsRejected: number }): Observable<unknown> {
    return this.http.post(this.url('uploads'), body, { params: { productLine } });
  }
  approveDiff(productLine: string, diffId: string, version: number): Observable<unknown> {
    return this.http.post(this.url(`release-diffs/${encodeURIComponent(diffId)}/actions/approve`), {}, { params: { productLine }, headers: ifMatch(version) });
  }
  addJourney(productLine: string, body: { name: string; opportunityType: string; outcome: string }): Observable<unknown> {
    return this.http.post(this.url('journeys'), body, { params: { productLine } });
  }
  addFeature(productLine: string, body: { name: string; kind: string; weeks: number; releaseTag: string }): Observable<unknown> {
    return this.http.post(this.url('features'), body, { params: { productLine } });
  }
  addAnswer(productLine: string, body: { topic: string; category: string; fit: string; canonicalText: string }): Observable<unknown> {
    return this.http.post(this.url('answers'), body, { params: { productLine } });
  }
  addProof(productLine: string, body: { client: string; headline: string; expiresAt: string }): Observable<unknown> {
    return this.http.post(this.url('proofs'), body, { params: { productLine } });
  }
  approveProofConsent(productLine: string, proofId: string, version: number): Observable<unknown> {
    return this.http.post(this.url(`proofs/${encodeURIComponent(proofId)}/actions/approve-consent`), {}, { params: { productLine }, headers: ifMatch(version) });
  }
  addCollateral(productLine: string, body: { title: string; format: string; audience: string }): Observable<unknown> {
    return this.http.post(this.url('collateral'), body, { params: { productLine } });
  }
  addTemplate(productLine: string, body: { name: string; blockType: string }): Observable<unknown> {
    return this.http.post(this.url('templates'), body, { params: { productLine } });
  }
  addRegionalMember(productLine: string, body: { region: string; person: string; roleTitle: string }): Observable<unknown> {
    return this.http.post(this.url('regional-teams'), body, { params: { productLine } });
  }
  /** DS-KNW-11: the product line admin runs the readiness check (UJ-B13). */
  runReadinessCheck(productLine: string, version: number): Observable<unknown> {
    return this.http.post(this.url('readiness/actions/check'), {}, { params: { productLine }, headers: ifMatch(version) });
  }

  publishLineVersion(productLine: string, version: number, note: string): Observable<unknown> {
    return this.http.post(this.url('readiness/actions/publish'), { note }, { params: { productLine }, headers: ifMatch(version) });
  }
  resolveHealthIssue(productLine: string, issueId: string, version: number): Observable<unknown> {
    return this.http.post(this.url(`health/${encodeURIComponent(issueId)}/actions/resolve`), {}, { params: { productLine }, headers: ifMatch(version) });
  }
  promoteBidAnswer(productLine: string, promoId: string, version: number): Observable<unknown> {
    return this.http.post(this.url(`promotions/${encodeURIComponent(promoId)}/actions/promote`), {}, { params: { productLine }, headers: ifMatch(version) });
  }
}
