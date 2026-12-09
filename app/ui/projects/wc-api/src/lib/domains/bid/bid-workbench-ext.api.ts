import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';

const ifMatch = (v?: number) => v === undefined ? new HttpHeaders() : new HttpHeaders({ 'If-Match': `"${v}"` });

export interface ExpertQueryItem {
  readonly id: string;
  readonly version: number;
  readonly lineRef: string;
  readonly expertName: string;
  readonly question: string;
  readonly askedBy: string;
  readonly askedAt: string;
  readonly status: 'open' | 'answered';
  readonly answer: string;
  readonly answeredBy?: string;
  readonly answeredAt?: string;
  readonly promoteToLibrary: boolean;
}

export interface ExpertQueryList {
  readonly bidRef: string;
  readonly items: readonly ExpertQueryItem[];
  readonly access: { readonly ask: boolean; readonly answer: boolean };
}

export interface CockpitSection {
  readonly code: string;
  readonly name: string;
  readonly owner: string;
  readonly totalLines: number;
  readonly approvedLines: number;
  readonly flaggedLines: number;
}

export interface CockpitChase {
  readonly id: string;
  readonly sectionCode: string;
  readonly note: string;
  readonly sentBy: string;
  readonly sentAt: string;
}

export interface BidCockpitView {
  readonly bidRef: string;
  readonly title: string;
  readonly dueAt: string;
  readonly readinessPct: number;
  readonly approvedLines: number;
  readonly totalLines: number;
  readonly openExpertQueries: number;
  readonly openPrebidQuestions: number;
  readonly kitPartsReady: number;
  readonly kitPartsTotal: number;
  readonly sections: readonly CockpitSection[];
  readonly chases: readonly CockpitChase[];
  readonly access: { readonly chase: boolean };
}

export interface BidDeliverablesView {
  readonly bidRef: string;
  readonly technical: {
    readonly version: number;
    readonly architectureSummary: string;
    readonly securityPosture: string;
    readonly status: string;
    readonly updatedBy: string;
    readonly updatedAt: string;
  };
  readonly sizing: {
    readonly version: number;
    readonly concurrentUsers: number;
    readonly peakTps: number;
    readonly storageTb: number;
    readonly recommendedTier: string;
    readonly estimatedMonthlyInfraGbp: number;
    readonly status: string;
    readonly updatedBy: string;
    readonly updatedAt: string;
  };
  readonly deviations: readonly {
    readonly id: string;
    readonly clause: string;
    readonly position: string;
    readonly risk: string;
    readonly status: string;
    readonly author: string;
    readonly loggedAt: string;
  }[];
  readonly access: { readonly editTechnical: boolean; readonly editSizing: boolean; readonly editDeviations: boolean };
}

export interface PrebidQuestionItem {
  readonly id: string;
  readonly version: number;
  readonly section: string;
  readonly question: string;
  readonly raisedBy: string;
  readonly raisedAt: string;
  readonly status: 'submitted' | 'answered';
  readonly bankAnswer: string;
  readonly answeredAt?: string;
}

export interface PrebidQuestionList {
  readonly bidRef: string;
  readonly items: readonly PrebidQuestionItem[];
  readonly access: { readonly suggest: boolean; readonly logAnswer: boolean };
}

export interface KitPartItem {
  readonly id: string;
  readonly version: number;
  readonly number: number;
  readonly title: string;
  readonly owner: string;
  readonly status: 'pending' | 'in_review' | 'ready';
  readonly fileName: string;
  readonly updatedBy?: string;
  readonly updatedAt?: string;
}

export interface BidKitView {
  readonly bidRef: string;
  readonly parts: readonly KitPartItem[];
  readonly access: { readonly assemble: boolean };
}

export interface ClarificationItem {
  readonly id: string;
  readonly version: number;
  readonly lineRef: string;
  readonly question: string;
  readonly changesPromise: boolean;
  readonly answer: string;
  readonly answeredBy?: string;
  readonly answeredAt?: string;
  readonly signedOffBy?: string;
  readonly signedOffAt?: string;
  readonly status: 'open' | 'awaiting_signoff' | 'answered' | 'signed_off';
  readonly loggedBy: string;
  readonly loggedAt: string;
}

export interface ClarificationList {
  readonly bidRef: string;
  readonly items: readonly ClarificationItem[];
  readonly access: { readonly log: boolean; readonly answer: boolean; readonly signoff: boolean };
}

@Injectable({ providedIn: 'root' })
export class BidWorkbenchExtApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('bids');

  listExpertQueries(bidRef: string): Observable<ExpertQueryList> {
    return this.http.get<ExpertQueryList>(this.url(`${encodeURIComponent(bidRef)}/expert-queries`));
  }
  createExpertQuery(bidRef: string, body: { lineRef: string; expertName: string; question: string }): Observable<ExpertQueryItem> {
    return this.http.post<ExpertQueryItem>(this.url(`${encodeURIComponent(bidRef)}/expert-queries`), body);
  }
  answerExpertQuery(bidRef: string, queryId: string, version: number, body: { answer: string; promoteToLibrary: boolean }): Observable<ExpertQueryItem> {
    return this.http.post<ExpertQueryItem>(this.url(`${encodeURIComponent(bidRef)}/expert-queries/${encodeURIComponent(queryId)}/actions/answer`), body, { headers: ifMatch(version) });
  }

  getCockpit(bidRef: string): Observable<BidCockpitView> {
    return this.http.get<BidCockpitView>(this.url(`${encodeURIComponent(bidRef)}/cockpit`));
  }
  chaseSection(bidRef: string, body: { sectionCode: string; note: string }): Observable<BidCockpitView> {
    return this.http.post<BidCockpitView>(this.url(`${encodeURIComponent(bidRef)}/cockpit/actions/chase`), body);
  }

  getDeliverables(bidRef: string): Observable<BidDeliverablesView> {
    return this.http.get<BidDeliverablesView>(this.url(`${encodeURIComponent(bidRef)}/deliverables`));
  }
  updateTechnical(bidRef: string, version: number, body: { architectureSummary: string; securityPosture: string; status: string }): Observable<BidDeliverablesView> {
    return this.http.put<BidDeliverablesView>(this.url(`${encodeURIComponent(bidRef)}/deliverables/technical`), body, { headers: ifMatch(version) });
  }
  updateSizing(bidRef: string, version: number, body: { concurrentUsers: number; peakTps: number; storageTb: number; status: string }): Observable<BidDeliverablesView> {
    return this.http.put<BidDeliverablesView>(this.url(`${encodeURIComponent(bidRef)}/deliverables/sizing`), body, { headers: ifMatch(version) });
  }
  addDeviation(bidRef: string, body: { clause: string; position: string; risk: string }): Observable<BidDeliverablesView> {
    return this.http.post<BidDeliverablesView>(this.url(`${encodeURIComponent(bidRef)}/deliverables/deviations`), body);
  }

  listPrebidQuestions(bidRef: string): Observable<PrebidQuestionList> {
    return this.http.get<PrebidQuestionList>(this.url(`${encodeURIComponent(bidRef)}/prebid-questions`));
  }
  createPrebidQuestion(bidRef: string, body: { section: string; question: string }): Observable<PrebidQuestionItem> {
    return this.http.post<PrebidQuestionItem>(this.url(`${encodeURIComponent(bidRef)}/prebid-questions`), body);
  }
  logPrebidAnswer(bidRef: string, qId: string, version: number, bankAnswer: string): Observable<PrebidQuestionItem> {
    return this.http.post<PrebidQuestionItem>(this.url(`${encodeURIComponent(bidRef)}/prebid-questions/${encodeURIComponent(qId)}/actions/log-answer`), { bankAnswer }, { headers: ifMatch(version) });
  }

  getKit(bidRef: string): Observable<BidKitView> {
    return this.http.get<BidKitView>(this.url(`${encodeURIComponent(bidRef)}/kit`));
  }
  updateKitPart(bidRef: string, partId: string, version: number, body: { status: string; fileName: string }): Observable<BidKitView> {
    return this.http.put<BidKitView>(this.url(`${encodeURIComponent(bidRef)}/kit/${encodeURIComponent(partId)}`), body, { headers: ifMatch(version) });
  }

  listClarifications(bidRef: string): Observable<ClarificationList> {
    return this.http.get<ClarificationList>(this.url(`${encodeURIComponent(bidRef)}/clarifications`));
  }
  createClarification(bidRef: string, body: { lineRef: string; question: string; changesPromise: boolean }): Observable<ClarificationItem> {
    return this.http.post<ClarificationItem>(this.url(`${encodeURIComponent(bidRef)}/clarifications`), body);
  }
  answerClarification(bidRef: string, cId: string, version: number, body: { answer: string; changesPromise: boolean }): Observable<ClarificationItem> {
    return this.http.post<ClarificationItem>(this.url(`${encodeURIComponent(bidRef)}/clarifications/${encodeURIComponent(cId)}/actions/answer`), body, { headers: ifMatch(version) });
  }
  signoffClarification(bidRef: string, cId: string, version: number): Observable<ClarificationItem> {
    return this.http.post<ClarificationItem>(this.url(`${encodeURIComponent(bidRef)}/clarifications/${encodeURIComponent(cId)}/actions/signoff`), {}, { headers: ifMatch(version) });
  }
}
