import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';

const ifMatch = (v?: number) => v === undefined ? new HttpHeaders() : new HttpHeaders({ 'If-Match': `"${v}"` });

export interface SandboxMappingItem {
  readonly id: string;
  readonly version: number;
  readonly productLine: string;
  readonly featureName: string;
  readonly featureFlag: string;
  readonly demoPersona: string;
  readonly dataPack: string;
  readonly maxDays: number;
  readonly dailyCostCapGbp: number;
  readonly updatedBy: string;
}

export interface DeveloperKitView {
  readonly keys: readonly { id: string; label: string; prefix: string; scope: string; status: string; issuedBy: string; expiresAt: string }[];
  readonly collections: readonly { name: string; format: string; version: string }[];
  readonly access: { readonly issue: boolean };
}

export interface PlaybookItem {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly kind: string;
  readonly productLine: string;
  readonly summary: string;
  readonly publishedBy: string;
  readonly publishedAt: string;
}

export interface PracticeRoomItem {
  readonly id: string;
  readonly scenario: string;
  readonly focus: string;
  readonly prospectVisible: boolean;
  readonly owner: string;
  readonly status: string;
  readonly createdAt: string;
}

export interface PartnerDealItem {
  readonly id: string;
  readonly version: number;
  readonly bankName: string;
  readonly partnerName: string;
  readonly productLine: string;
  readonly estimatedValueGbp: number;
  readonly status: 'pending_approval' | 'approved';
  readonly coBrandedRoom: string;
  readonly registeredAt: string;
  readonly approvedBy?: string;
}

@Injectable({ providedIn: 'root' })
export class EnablementPartnerApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('studio-ext');

  getSandboxMappings(): Observable<{ items: readonly SandboxMappingItem[]; access: { edit: boolean } }> {
    return this.http.get<{ items: readonly SandboxMappingItem[]; access: { edit: boolean } }>(this.url('sandbox-mapping'));
  }
  updateSandboxMapping(id: string, version: number, body: { featureFlag: string; demoPersona: string; dataPack: string; maxDays: number; dailyCostCapGbp: number }): Observable<SandboxMappingItem> {
    return this.http.put<SandboxMappingItem>(this.url(`sandbox-mapping/${encodeURIComponent(id)}`), body, { headers: ifMatch(version) });
  }

  getDeveloperKit(): Observable<DeveloperKitView> {
    return this.http.get<DeveloperKitView>(this.url('developer-kit'));
  }
  issueDeveloperKey(body: { label: string; scope: string }): Observable<unknown> {
    return this.http.post(this.url('developer-kit/keys'), body);
  }

  getEnablementHub(): Observable<{ items: readonly PlaybookItem[]; access: { publish: boolean } }> {
    return this.http.get<{ items: readonly PlaybookItem[]; access: { publish: boolean } }>(this.url('enablement/hub'));
  }
  addPlaybook(body: { title: string; kind: string; productLine: string; summary: string }): Observable<PlaybookItem> {
    return this.http.post<PlaybookItem>(this.url('enablement/hub'), body);
  }

  getPracticeRooms(): Observable<{ items: readonly PracticeRoomItem[]; access: { create: boolean } }> {
    return this.http.get<{ items: readonly PracticeRoomItem[]; access: { create: boolean } }>(this.url('enablement/practice-rooms'));
  }
  createPracticeRoom(body: { scenario: string; focus: string }): Observable<PracticeRoomItem> {
    return this.http.post<PracticeRoomItem>(this.url('enablement/practice-rooms'), body);
  }

  getPartnerDeals(): Observable<{ items: readonly PartnerDealItem[]; access: { register: boolean; approve: boolean } }> {
    return this.http.get<{ items: readonly PartnerDealItem[]; access: { register: boolean; approve: boolean } }>(this.url('partner/deals'));
  }
  registerPartnerDeal(body: { bankName: string; partnerName: string; productLine: string; estimatedValueGbp: number }): Observable<PartnerDealItem> {
    return this.http.post<PartnerDealItem>(this.url('partner/deals'), body);
  }
  approvePartnerDeal(dealId: string, version: number): Observable<PartnerDealItem> {
    return this.http.post<PartnerDealItem>(this.url(`partner/deals/${encodeURIComponent(dealId)}/actions/approve`), {}, { headers: ifMatch(version) });
  }
}
