import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import type { BaselineCommitment, SolutionBaseline } from './handover.models';

@Injectable({ providedIn: 'root' })
export class HandoverApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('handover');

  baselines(oppRef: string): Observable<readonly SolutionBaseline[]> {
    return this.http.get<readonly SolutionBaseline[]>(this.url(`opportunities/${encodeURIComponent(oppRef)}/baselines`));
  }

  freezeBaseline(
    oppRef: string,
    body: {
      deliveryLead: string;
      kickoffDate?: string;
      handoverNotes?: string;
      overrideReason?: string;
      commitments?: readonly BaselineCommitment[];
    },
  ): Observable<SolutionBaseline> {
    return this.http.post<SolutionBaseline>(this.url(`opportunities/${encodeURIComponent(oppRef)}/baselines/freeze`), body);
  }

  acceptBaseline(oppRef: string, baselineId: number, acceptanceNote?: string): Observable<SolutionBaseline> {
    return this.http.post<SolutionBaseline>(
      this.url(`opportunities/${encodeURIComponent(oppRef)}/baselines/${baselineId}/accept`),
      { acceptanceNote: acceptanceNote ?? '' },
    );
  }
}
