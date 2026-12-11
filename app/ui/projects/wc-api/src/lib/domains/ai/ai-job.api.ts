import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import type { AiJobListResponse, AiJobRecord, AiJobType } from './ai-job.models';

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
}
