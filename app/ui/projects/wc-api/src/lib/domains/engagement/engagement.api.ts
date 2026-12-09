import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ifMatch, injectApiUrl } from '../../common/api-base';
import type {
  LeadershipPipeline,
  LearningLesson,
  ProspectIntelligence,
  RecordLearningActionRequest,
  SellerWorkspace,
  WinLossLearning,
} from './engagement.models';

export interface PilotMeasureItem {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly unit: string;
  readonly baseline: number;
  readonly target: number;
  readonly actual: number;
  readonly direction: 'lower_is_better' | 'higher_is_better';
  readonly notes: string;
  readonly updatedBy: string;
  readonly updatedAt: string;
  readonly access: { readonly edit: boolean };
}

export interface PilotMeasureList {
  readonly items: readonly PilotMeasureItem[];
  readonly access: { readonly edit: boolean };
}

@Injectable({ providedIn: 'root' })
export class EngagementApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('engagement');

  getSellerWorkspace(): Observable<SellerWorkspace> {
    return this.http.get<SellerWorkspace>(this.url('workspace'));
  }

  getProspectIntelligence(opportunityRef: string): Observable<ProspectIntelligence> {
    return this.http.get<ProspectIntelligence>(this.url(`prospects/${encodeURIComponent(opportunityRef)}`));
  }

  getLeadershipPipeline(): Observable<LeadershipPipeline> {
    return this.http.get<LeadershipPipeline>(this.url('leadership/pipeline'));
  }

  getWinLossLearning(): Observable<WinLossLearning> {
    return this.http.get<WinLossLearning>(this.url('learning'));
  }

  recordLearningAction(lessonId: string, version: number, body: RecordLearningActionRequest): Observable<LearningLesson> {
    return this.http.post<LearningLesson>(
      this.url(`learning/${encodeURIComponent(lessonId)}/actions/record`),
      body,
      { headers: ifMatch(version) },
    );
  }

  getPilotMeasures(): Observable<PilotMeasureList> {
    return this.http.get<PilotMeasureList>(this.url('pilot-measures'));
  }

  updatePilotMeasure(measureId: string, version: number, body: { baseline: number; target: number; actual: number; notes: string }): Observable<PilotMeasureItem> {
    return this.http.put<PilotMeasureItem>(this.url(`pilot-measures/${encodeURIComponent(measureId)}`), body, { headers: ifMatch(version) });
  }
}
