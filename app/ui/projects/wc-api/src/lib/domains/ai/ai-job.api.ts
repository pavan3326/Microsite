import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import type {
  AiConnectorReadinessResponse,
  AiDerivedArtifact,
  AiFitmentRecord,
  AiJobListResponse,
  AiJobRecord,
  AiJobType,
  AiOpsOverviewResponse,
  AiReviewQueueResponse,
  AiReviewTask,
} from './ai-job.models';

@Injectable({ providedIn: 'root' })
export class AiJobApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('ai');

  submit(
    body: {
      jobType: AiJobType;
      scopeType: 'ORGANISATION' | 'OPPORTUNITY' | 'BID' | 'ROOM';
      scopeRef: string;
      oppRef?: string;
      productCode?: string;
      title?: string;
      unknownLength?: boolean;
      budgetMaxUnits?: number;
    },
    idempotencyKey?: string,
  ): Observable<AiJobRecord> {
    let headers = new HttpHeaders();
    if (idempotencyKey) headers = headers.set('Idempotency-Key', idempotencyKey);
    return this.http.post<AiJobRecord>(this.url('jobs'), body, { headers });
  }

  list(filter?: { scopeType?: string; scopeRef?: string; status?: string; mineOnly?: boolean }): Observable<AiJobListResponse> {
    let params = new HttpParams();
    if (filter?.scopeType) params = params.set('scopeType', filter.scopeType);
    if (filter?.scopeRef) params = params.set('scopeRef', filter.scopeRef);
    if (filter?.status) params = params.set('status', filter.status);
    if (filter?.mineOnly) params = params.set('mineOnly', 'true');
    return this.http.get<AiJobListResponse>(this.url('jobs'), { params });
  }

  detail(jobId: number): Observable<AiJobRecord> {
    return this.http.get<AiJobRecord>(this.url(`jobs/${jobId}`));
  }

  cancel(jobId: number): Observable<AiJobRecord> {
    return this.http.post<AiJobRecord>(this.url(`jobs/${jobId}/cancel`), {});
  }

  retry(jobId: number): Observable<AiJobRecord> {
    return this.http.post<AiJobRecord>(this.url(`jobs/${jobId}/retry`), {});
  }

  connectors(): Observable<AiConnectorReadinessResponse> {
    return this.http.get<AiConnectorReadinessResponse>(this.url('connectors'));
  }

  reviewQueue(filter?: { oppRef?: string; status?: string }): Observable<AiReviewQueueResponse> {
    let params = new HttpParams();
    if (filter?.oppRef) params = params.set('oppRef', filter.oppRef);
    if (filter?.status) params = params.set('status', filter.status);
    return this.http.get<AiReviewQueueResponse>(this.url('review-queue'), { params });
  }

  decideReview(
    taskId: number,
    decision: 'APPROVE' | 'REJECT' | 'SUPERSEDE',
    expectedVersion: number,
    notes?: string,
  ): Observable<AiReviewTask> {
    return this.http.post<AiReviewTask>(this.url(`review-queue/${taskId}/decide`), {
      decision,
      expectedVersion,
      notes,
    });
  }

  fitment(oppRef?: string): Observable<{ items: readonly AiFitmentRecord[]; staleCount: number; unknownCount: number }> {
    let params = new HttpParams();
    if (oppRef) params = params.set('oppRef', oppRef);
    return this.http.get<{ items: readonly AiFitmentRecord[]; staleCount: number; unknownCount: number }>(this.url('fitment'), { params });
  }

  artifacts(oppRef?: string): Observable<{ items: readonly AiDerivedArtifact[] }> {
    let params = new HttpParams();
    if (oppRef) params = params.set('oppRef', oppRef);
    return this.http.get<{ items: readonly AiDerivedArtifact[] }>(this.url('artifacts'), { params });
  }

  approveArtifact(artifactId: number): Observable<AiDerivedArtifact> {
    return this.http.post<AiDerivedArtifact>(this.url(`artifacts/${artifactId}/approve`), {});
  }

  publishArtifact(artifactId: number): Observable<AiDerivedArtifact> {
    return this.http.post<AiDerivedArtifact>(this.url(`artifacts/${artifactId}/publish`), {});
  }

  opsOverview(): Observable<AiOpsOverviewResponse> {
    return this.http.get<AiOpsOverviewResponse>(this.url('ops/overview'));
  }

  togglePolicy(policyCode: string, enabled: boolean): Observable<unknown> {
    return this.http.post(this.url(`ops/policies/${policyCode}/toggle`), { enabled });
  }
}
