import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import { ReferenceItem, ReferenceList, ReferenceListsResponse } from './reference-data.models';

/** `contracts/reference-data.yaml`. */
@Injectable({ providedIn: 'root' })
export class ReferenceDataApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('reference-data');
  private readonly textUrl = injectApiUrl('ui-text');

  /** operationId getReferenceLists — GET /reference-data/lists?ids= */
  getLists(ids: readonly string[]): Observable<ReferenceListsResponse> {
    return this.http.get<ReferenceListsResponse>(this.url('lists'), { params: { ids: ids.join(',') } });
  }

  /** operationId getReferenceList — GET /reference-data/lists/{listId} */
  getList(listId: string): Observable<ReferenceList> {
    return this.http.get<ReferenceList>(this.url(`lists/${encodeURIComponent(listId)}`));
  }

  /** operationId updateReferenceItem — PATCH /reference-data/lists/{listId}/items/{code} (maintenance; maker-checker in the Operations Office) */
  updateItem(listId: string, code: string, patch: Partial<Omit<ReferenceItem, 'code'>>): Observable<ReferenceList> {
    return this.http.patch<ReferenceList>(this.url(`lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(code)}`), patch);
  }

  /** operationId getUiTextOverrides — GET /ui-text/{lang}/{scope} */
  getTextOverrides(lang: string, scope: string): Observable<Record<string, string>> {
    return this.http.get<Record<string, string>>(this.textUrl(`${lang}/${scope}`));
  }
}
