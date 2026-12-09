import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { idempotencyKey, ifMatch, injectApiUrl, newIdempotencyKey } from '../../common/api-base';
import type { SandboxLifecycleAction, SandboxLifecycleInput, SandboxRequest, SandboxRequestInput, SandboxRequestList } from './sandbox.models';

@Injectable({ providedIn: 'root' })
export class SandboxApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('sandbox');
  listRequests(): Observable<SandboxRequestList> {
    return this.http.get<SandboxRequestList>(this.url('requests'));
  }
  createRequest(body: SandboxRequestInput, key = newIdempotencyKey()): Observable<SandboxRequest> {
    return this.http.post<SandboxRequest>(this.url('requests'), body, { headers: idempotencyKey(key) });
  }
  updateLifecycle(id: string, version: number, action: SandboxLifecycleAction, body: SandboxLifecycleInput = {}): Observable<SandboxRequest> {
    return this.http.post<SandboxRequest>(this.url(`requests/${encodeURIComponent(id)}/actions/${action}`), body, { headers: ifMatch(version) });
  }
}
