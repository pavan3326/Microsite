import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ifMatch, injectApiUrl } from '../../common/api-base';
import type { SpineKnowledgeFact, SpineOpportunityContext, SpineProductMapping } from './spine.models';

@Injectable({ providedIn: 'root' })
export class SpineApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('spine');

  getOpportunityContext(oppRef: string): Observable<SpineOpportunityContext> {
    return this.http.get<SpineOpportunityContext>(this.url(`opportunities/${encodeURIComponent(oppRef)}/context`));
  }

  addOpportunityProduct(
    oppRef: string,
    body: {
      productCode: string;
      productName: string;
      assocRole: 'PRIMARY' | 'SECONDARY' | 'CANDIDATE' | 'DISCOVERY';
      scopeStatus?: 'CANDIDATE' | 'CONFIRMED';
      justification?: string;
    },
  ): Observable<SpineProductMapping> {
    return this.http.post<SpineProductMapping>(this.url(`opportunities/${encodeURIComponent(oppRef)}/products`), body);
  }

  addFact(
    oppRef: string,
    body: {
      scope?: 'ORGANISATION' | 'OPPORTUNITY';
      category: string;
      statement: string;
      sourceRef: string;
      sourceLocator?: string;
    },
  ): Observable<SpineKnowledgeFact> {
    return this.http.post<SpineKnowledgeFact>(this.url(`opportunities/${encodeURIComponent(oppRef)}/facts`), body);
  }

  reviewFact(
    oppRef: string,
    factId: number,
    version: number,
    body: {
      status?: SpineKnowledgeFact['status'];
      visibility?: string;
    },
  ): Observable<SpineKnowledgeFact> {
    return this.http.patch<SpineKnowledgeFact>(
      this.url(`opportunities/${encodeURIComponent(oppRef)}/facts/${factId}`),
      body,
      { headers: ifMatch(version) },
    );
  }

  resolveImpact(oppRef: string, impactId: number, status: 'REVIEWED' | 'RESOLVED' = 'RESOLVED'): Observable<unknown> {
    return this.http.post(this.url(`opportunities/${encodeURIComponent(oppRef)}/impacts/${impactId}/actions/resolve`), {
      status,
    });
  }
}
