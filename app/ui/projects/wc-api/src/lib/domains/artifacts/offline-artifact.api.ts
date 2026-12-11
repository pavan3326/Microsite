import { HttpClient, HttpEvent } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import type { OfflineArtifact, OfflineScopeType } from './offline-artifact.models';

@Injectable({ providedIn: 'root' })
export class OfflineArtifactApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('artifacts');

  list(scopeType: OfflineScopeType, scopeRef: string): Observable<readonly OfflineArtifact[]> {
    return this.http.get<readonly OfflineArtifact[]>(
      this.url(`${encodeURIComponent(scopeType)}/${encodeURIComponent(scopeRef)}`),
    );
  }

  upload(
    scopeType: OfflineScopeType,
    scopeRef: string,
    file: File,
    meta: { category?: string; title?: string; offlineNotes?: string },
  ): Observable<OfflineArtifact> {
    const form = new FormData();
    form.append('file', file, file.name);
    if (meta.category) form.append('category', meta.category);
    if (meta.title) form.append('title', meta.title);
    if (meta.offlineNotes) form.append('offlineNotes', meta.offlineNotes);
    return this.http.post<OfflineArtifact>(
      this.url(`${encodeURIComponent(scopeType)}/${encodeURIComponent(scopeRef)}/upload`),
      form,
    );
  }

  uploadWithProgress(
    scopeType: OfflineScopeType,
    scopeRef: string,
    file: File,
    meta: { category?: string; title?: string; offlineNotes?: string },
  ): Observable<HttpEvent<OfflineArtifact>> {
    const form = new FormData();
    form.append('file', file, file.name);
    if (meta.category) form.append('category', meta.category);
    if (meta.title) form.append('title', meta.title);
    if (meta.offlineNotes) form.append('offlineNotes', meta.offlineNotes);
    return this.http.post<OfflineArtifact>(
      this.url(`${encodeURIComponent(scopeType)}/${encodeURIComponent(scopeRef)}/upload`),
      form,
      { reportProgress: true, observe: 'events' },
    );
  }

  download(artifactId: number): Observable<Blob> {
    return this.http.get(this.url(`download/${artifactId}`), { responseType: 'blob' });
  }

  delete(artifactId: number): Observable<void> {
    return this.http.delete<void>(this.url(`${artifactId}`));
  }
}
