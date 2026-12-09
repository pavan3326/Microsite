import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { idempotencyKey, ifMatch, injectApiUrl, newIdempotencyKey } from '../../common/api-base';
import type {
  CommercialProposal, CommercialProposalList, DiscountRequestInput, ProposalBuild,
  ProposalUpdate, RedlineInput,
} from './commercial.models';

@Injectable({ providedIn: 'root' })
export class CommercialApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('commercial');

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
