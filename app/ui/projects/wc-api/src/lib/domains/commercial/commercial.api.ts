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

@Injectable({ providedIn: 'root' })
export class CommercialApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('commercial');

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
}
