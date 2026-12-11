import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ifMatch, injectApiUrl } from '../../common/api-base';
import type {
  SpineKnowledgeFact,
  SpineOpportunityContext,
  SpineProductMapping,
  SpineStakeholder,
} from './spine.models';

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

  updateOpportunityProduct(
    oppRef: string,
    oppProductId: number,
    version: number,
    body: {
      assocRole?: SpineProductMapping['assocRole'];
      scopeStatus?: SpineProductMapping['scopeStatus'];
      candidateVersion?: string | null;
      justification?: string | null;
    },
  ): Observable<SpineProductMapping> {
    return this.http.patch<SpineProductMapping>(
      this.url(`opportunities/${encodeURIComponent(oppRef)}/products/${oppProductId}`),
      body,
      { headers: ifMatch(version) },
    );
  }

  listOrganisationContacts(orgId: number): Observable<readonly { id: number; fullName: string; jobTitle?: string | null; email?: string | null }[]> {
    return this.http.get<readonly { id: number; fullName: string; jobTitle?: string | null; email?: string | null }[]>(
      this.url(`organisations/${orgId}/contacts`),
    );
  }

  addStakeholder(
    oppRef: string,
    body: { contactId: number; pursuitRole: string; authorityStatus?: SpineStakeholder['authorityStatus'] },
  ): Observable<SpineStakeholder> {
    return this.http.post<SpineStakeholder>(this.url(`opportunities/${encodeURIComponent(oppRef)}/stakeholders`), body);
  }

  updateStakeholder(
    oppRef: string,
    stakeholderId: number,
    version: number,
    body: {
      pursuitRole?: string;
      authorityStatus?: SpineStakeholder['authorityStatus'];
      authorityType?: string | null;
      influence?: string | null;
      sentiment?: string | null;
      notesInternal?: string | null;
    },
  ): Observable<SpineStakeholder> {
    return this.http.patch<SpineStakeholder>(
      this.url(`opportunities/${encodeURIComponent(oppRef)}/stakeholders/${stakeholderId}`),
      body,
      { headers: ifMatch(version) },
    );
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
