import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import type {
  EngagementRecord,
  EngagementTimelineResponse,
  EngagementTypeOption,
  MeetingPrepBrief,
} from './engagement-intel.models';

@Injectable({ providedIn: 'root' })
export class EngagementIntelApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('engagements');

  types(): Observable<readonly EngagementTypeOption[]> {
    return this.http.get<readonly EngagementTypeOption[]>(this.url('types'));
  }

  timeline(filter?: {
    oppRef?: string;
    orgId?: number;
    team?: string;
    status?: string;
    q?: string;
  }): Observable<EngagementTimelineResponse> {
    let params = new HttpParams();
    if (filter?.oppRef) params = params.set('oppRef', filter.oppRef);
    if (filter?.orgId) params = params.set('orgId', String(filter.orgId));
    if (filter?.team) params = params.set('team', filter.team);
    if (filter?.status) params = params.set('status', filter.status);
    if (filter?.q) params = params.set('q', filter.q);
    return this.http.get<EngagementTimelineResponse>(this.url('timeline'), { params });
  }

  create(body: Record<string, unknown>): Observable<EngagementRecord> {
    return this.http.post<EngagementRecord>(this.url(''), body);
  }

  analyze(engId: number): Observable<{ engagement: EngagementRecord }> {
    return this.http.post<{ engagement: EngagementRecord }>(this.url(`${engId}/analyze`), {});
  }

  prep(oppRef?: string): Observable<MeetingPrepBrief> {
    let params = new HttpParams();
    if (oppRef) params = params.set('oppRef', oppRef);
    return this.http.get<MeetingPrepBrief>(this.url('prep'), { params });
  }
}
