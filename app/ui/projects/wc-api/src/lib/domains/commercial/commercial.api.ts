import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { idempotencyKey, ifMatch, injectApiUrl, newIdempotencyKey } from '../../common/api-base';
import type {
  CommercialProposal, CommercialProposalList, DiscountRequestInput, ProposalBuild,
  ProposalUpdate, RedlineInput,
} from './commercial.models';
import type { FeatureBoard, InfrastructurePlan, Room } from '../room/room.models';

export interface StaffRoomScope {
  readonly room: Room;
  readonly board: FeatureBoard;
  readonly infrastructure: InfrastructurePlan;
}

export interface AssistedRoomUpdate {
  readonly featureIds?: readonly string[];
  readonly infrastructure?: {
    readonly hosting?: string;
    readonly region?: string;
    readonly database?: string;
    readonly advisers?: number;
    readonly clients?: number;
    readonly resilience?: string;
    readonly environments?: string;
  };
  readonly note?: string;
}

export interface PriceBookTier {
  readonly tier: string;
  readonly multiplier: number;
}

export interface PriceBookRecord {
  readonly id: string;
  readonly version: number;
  readonly productLine: string;
  readonly currency: string;
  readonly pricingModel: string;
  readonly basePlatformAnnual: number;
  readonly optionalFeatureAnnual: number;
  readonly standardLimitPct: number;
  readonly businessUnitLimitPct: number;
  readonly executiveLimitPct: number;
  readonly marginFloorPct: number;
  readonly limitsStatus: 'approved' | 'pending_buh_approval';
  readonly updatedBy: string;
  readonly updatedAt: string;
  readonly approvedBy?: string;
  readonly approvedAt?: string;
  readonly approvalNote?: string;
  readonly tiers: readonly PriceBookTier[];
  readonly access: { readonly edit: boolean; readonly approveLimits: boolean };
}

export interface PriceBookList {
  readonly items: readonly PriceBookRecord[];
}

export interface PriceBookUpdate {
  readonly pricingModel: string;
  readonly basePlatformAnnual: number;
  readonly optionalFeatureAnnual: number;
  readonly standardLimitPct: number;
  readonly businessUnitLimitPct: number;
  readonly executiveLimitPct: number;
  readonly marginFloorPct: number;
}

export interface CommercialRoomSummary {
  readonly roomId: string;
  readonly accountName: string;
  readonly status: string;
  readonly guestRoomRef?: string;
  readonly opportunityRef?: string;
  readonly stage?: string;
  readonly estRevenue?: number;
  readonly currency?: string;
}

export interface CommercialRoomList {
  readonly items: readonly CommercialRoomSummary[];
}

@Injectable({ providedIn: 'root' })
export class CommercialApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('commercial');

  listRooms(): Observable<CommercialRoomList> {
    return this.http.get<CommercialRoomList>(this.url('rooms'));
  }

  listPriceBooks(): Observable<PriceBookList> {
    return this.http.get<PriceBookList>(this.url('price-books'));
  }
  updatePriceBook(bookId: string, version: number, body: PriceBookUpdate): Observable<PriceBookRecord> {
    return this.http.put<PriceBookRecord>(this.url(`price-books/${encodeURIComponent(bookId)}`), body, { headers: ifMatch(version) });
  }
  approvePriceBookLimits(bookId: string, version: number, note: string): Observable<PriceBookRecord> {
    return this.http.post<PriceBookRecord>(this.url(`price-books/${encodeURIComponent(bookId)}/actions/approve-limits`), { note }, { headers: ifMatch(version) });
  }

  roomScope(roomId: string): Observable<StaffRoomScope> {
    return this.http.get<StaffRoomScope>(this.url(`room-scope/${encodeURIComponent(roomId)}`));
  }
  assistedUpdate(roomId: string, body: AssistedRoomUpdate): Observable<StaffRoomScope> {
    return this.http.put<StaffRoomScope>(this.url(`room-scope/${encodeURIComponent(roomId)}/assisted`), body);
  }

  listProposals(): Observable<CommercialProposalList> {
    return this.http.get<CommercialProposalList>(this.url('proposals'));
  }
  createProposal(body: ProposalBuild, key = newIdempotencyKey()): Observable<CommercialProposal> {
    return this.http.post<CommercialProposal>(this.url('proposals'), body, { headers: idempotencyKey(key) });
  }
  updateProposal(id: string, version: number, body: ProposalUpdate): Observable<CommercialProposal> {
    return this.http.put<CommercialProposal>(this.url(`proposals/${encodeURIComponent(id)}`), body, { headers: ifMatch(version) });
  }
  requestDiscount(id: string, version: number, body: DiscountRequestInput, key = newIdempotencyKey()): Observable<CommercialProposal> {
    return this.http.post<CommercialProposal>(this.url(`proposals/${encodeURIComponent(id)}/discount-requests`), body, { headers: idempotencyKey(key, ifMatch(version)) });
  }
  decideDiscount(id: string, requestId: string, version: number, decision: 'approve' | 'reject', note: string): Observable<CommercialProposal> {
    return this.http.post<CommercialProposal>(this.url(`proposals/${encodeURIComponent(id)}/discount-requests/${encodeURIComponent(requestId)}/actions/${decision}`), { note }, { headers: ifMatch(version) });
  }
  addRedline(id: string, version: number, body: RedlineInput): Observable<CommercialProposal> {
    return this.http.post<CommercialProposal>(this.url(`proposals/${encodeURIComponent(id)}/redlines`), body, { headers: ifMatch(version) });
  }
  resolveRedline(id: string, redlineId: string, version: number, decision: 'accept' | 'reject', note?: string): Observable<CommercialProposal> {
    return this.http.post<CommercialProposal>(
      this.url(`proposals/${encodeURIComponent(id)}/redlines/${encodeURIComponent(redlineId)}/actions/${decision}`),
      note ? { note } : {},
      { headers: ifMatch(version) },
    );
  }
}
