import { HttpClient, HttpEvent, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { idempotencyKey, injectApiUrl, newIdempotencyKey } from '../../common/api-base';
import type {
  AddMicrositeDocumentRequest, BidDecisionUpdate, BrandExtraction, CampaignRoomList, CampaignRoomRecord, CloseOpportunityRequest,
  HandoverList, HandoverRecord, InviteGuestRequest, MicrositeList, MicrositeRecord, NewCampaignRoomRequest,
  NewMicrositeRequest, NewOpportunityRequest, OpportunityList, OpportunityRecord, UpdateMicrositeRequest,
} from './pursuit.models';

const ifMatch = (version?: number) => version === undefined ? new HttpHeaders() : new HttpHeaders({ 'If-Match': `"${version}"` });

/** Client for Deal Studio Quick Room Intake, Review, Versions, Buying-Team Access & P0-P5 Lifecycle (`contracts/pursuit.yaml`). */
@Injectable({ providedIn: 'root' })
export class PursuitApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('pursuit');

  extractBrand(accountName: string, websiteUrl: string): Observable<BrandExtraction> {
    return this.http.post<BrandExtraction>(this.url('brand-extract'), { accountName, websiteUrl });
  }

  listMicrosites(): Observable<MicrositeList> {
    return this.http.get<MicrositeList>(this.url('rooms'));
  }

  createMicrosite(body: NewMicrositeRequest, key = newIdempotencyKey()): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url('rooms'), body, { headers: idempotencyKey(key) });
  }

  updateMicrosite(roomId: string, version: number, body: UpdateMicrositeRequest): Observable<MicrositeRecord> {
    return this.http.put<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}`), body, { headers: ifMatch(version) });
  }

  addMicrositeDocument(roomId: string, version: number, body: AddMicrositeDocumentRequest): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/documents`), body, { headers: ifMatch(version) });
  }

  uploadMicrositeDocument(
    roomId: string,
    version: number,
    file: File,
    meta: { title: string; category: 'submission' | 'technical' | 'security'; summary?: string; requiresNda: boolean },
  ): Observable<HttpEvent<MicrositeRecord>> {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('title', meta.title);
    form.append('category', meta.category);
    if (meta.summary) form.append('summary', meta.summary);
    form.append('requiresNda', String(meta.requiresNda));
    form.append('fileName', file.name);
    if (file.type) form.append('mimeType', file.type);
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/documents`), form, {
      headers: ifMatch(version),
      reportProgress: true,
      observe: 'events',
    });
  }

  deleteMicrositeDocument(roomId: string, docId: string, version: number): Observable<MicrositeRecord> {
    return this.http.delete<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/documents/${encodeURIComponent(docId)}`), { headers: ifMatch(version) });
  }

  resolveGuard(roomId: string, guardId: string, version: number): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/guards/${encodeURIComponent(guardId)}/actions/resolve`), {}, { headers: ifMatch(version) });
  }

  submitMicrositeForApproval(roomId: string, version: number): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/actions/submit-approval`), {}, { headers: ifMatch(version) });
  }

  approveMicrosite(roomId: string, version: number): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/actions/approve`), {}, { headers: ifMatch(version) });
  }

  returnMicrosite(roomId: string, version: number, note: string): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/actions/return`), { note }, { headers: ifMatch(version) });
  }

  createRoomVersion(roomId: string, version: number, summary: string): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/versions`), { summary }, { headers: ifMatch(version) });
  }

  approveRoomVersion(roomId: string, versionNumber: number, version: number): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/versions/${versionNumber}/actions/approve`), {}, { headers: ifMatch(version) });
  }

  inviteGuest(roomId: string, body: InviteGuestRequest, key = newIdempotencyKey()): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(this.url(`rooms/${encodeURIComponent(roomId)}/guests`), body, { headers: idempotencyKey(key) });
  }

  updateGuestAccess(roomId: string, guestId: string, action: 'extend' | 'reissue' | 'expire', version?: number): Observable<MicrositeRecord> {
    return this.http.post<MicrositeRecord>(
      this.url(`rooms/${encodeURIComponent(roomId)}/guests/${encodeURIComponent(guestId)}/actions/${action}`),
      {},
      { headers: ifMatch(version) },
    );
  }

  listOpportunities(): Observable<OpportunityList> {
    return this.http.get<OpportunityList>(this.url('opportunities'));
  }

  createOpportunity(body: NewOpportunityRequest, key = newIdempotencyKey()): Observable<OpportunityRecord> {
    return this.http.post<OpportunityRecord>(this.url('opportunities'), body, { headers: idempotencyKey(key) });
  }

  updateOpportunity(oppRef: string, version: number, patch: Partial<OpportunityRecord>): Observable<OpportunityRecord> {
    return this.http.put<OpportunityRecord>(this.url(`opportunities/${encodeURIComponent(oppRef)}`), patch, { headers: ifMatch(version) });
  }

  advanceStage(oppRef: string, version: number): Observable<OpportunityRecord> {
    return this.http.post<OpportunityRecord>(this.url(`opportunities/${encodeURIComponent(oppRef)}/actions/advance`), {}, { headers: ifMatch(version) });
  }

  recordBidDecision(oppRef: string, version: number, body: BidDecisionUpdate): Observable<OpportunityRecord> {
    return this.http.post<OpportunityRecord>(this.url(`opportunities/${encodeURIComponent(oppRef)}/actions/bid-decision`), body, { headers: ifMatch(version) });
  }

  closeOpportunity(oppRef: string, version: number, body: CloseOpportunityRequest): Observable<OpportunityRecord> {
    return this.http.post<OpportunityRecord>(this.url(`opportunities/${encodeURIComponent(oppRef)}/actions/close`), body, { headers: ifMatch(version) });
  }

  listHandovers(): Observable<HandoverList> {
    return this.http.get<HandoverList>(this.url('handovers'));
  }

  updateHandover(oppRef: string, version: number, patch: Partial<HandoverRecord>): Observable<HandoverRecord> {
    return this.http.put<HandoverRecord>(this.url(`handovers/${encodeURIComponent(oppRef)}`), patch, { headers: ifMatch(version) });
  }

  baselineHandover(oppRef: string, version: number): Observable<HandoverRecord> {
    return this.http.post<HandoverRecord>(this.url(`handovers/${encodeURIComponent(oppRef)}/actions/baseline`), {}, { headers: ifMatch(version) });
  }

  listCampaigns(): Observable<CampaignRoomList> {
    return this.http.get<CampaignRoomList>(this.url('campaigns'));
  }

  createCampaign(body: NewCampaignRoomRequest, key = newIdempotencyKey()): Observable<CampaignRoomRecord> {
    return this.http.post<CampaignRoomRecord>(this.url('campaigns'), body, { headers: idempotencyKey(key) });
  }

  inviteCampaign(campaignId: string, version: number, emails: readonly string[]): Observable<CampaignRoomRecord> {
    return this.http.post<CampaignRoomRecord>(this.url(`campaigns/${encodeURIComponent(campaignId)}/invites`), { emails }, { headers: ifMatch(version) });
  }
}
