import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ListParams, injectApiUrl, toHttpParams } from '../../common/api-base';
import {
  Answer, AnswerAction, AnswerChange, AnswerKind, AnswerList, AnswerMatches, AnswerUse, AnswerView, CandidateList, PromoteBody,
  PromotionList, PromotionResult, Proof, ProofAction, ProofChange, ProofKind, ProofList, ProofView,
} from './library.models';

const ifMatch = (version: number) => new HttpHeaders({ 'If-Match': `"${version}"` });
const idempotent = (key: string) => new HttpHeaders({ 'Idempotency-Key': key });

/** A fresh Idempotency-Key for one create: the same key is sent again only when the same request is retried. */
export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/** `contracts/library.yaml` (23 operations), as served by app/api LibraryController. */
@Injectable({ providedIn: 'root' })
export class LibraryApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('library');

  // ---------------------------------------------------------------- answers (DS-KNW-06)

  /** operationId listAnswers - GET /library/answers */
  listAnswers(q: { q?: string; status?: AnswerView; kind?: AnswerKind | null } = {}): Observable<AnswerList> {
    return this.http.get<AnswerList>(this.url('answers'), { params: toHttpParams(q as ListParams) });
  }

  /**
   * operationId findAnswers - GET /library/answers/search: approved answers for the workbench, best first. Give a bid
   * line (its requirement text is used) or words. Stale answers come back marked and with `usable.ok` false.
   */
  findAnswers(q: { q?: string; bidRef?: string; lineRef?: string; kind?: AnswerKind; limit?: number }): Observable<AnswerMatches> {
    return this.http.get<AnswerMatches>(this.url('answers/search'), { params: toHttpParams(q as ListParams) });
  }

  /** operationId createAnswer - POST /library/answers */
  createAnswer(body: AnswerChange, key: string): Observable<Answer> {
    return this.http.post<Answer>(this.url('answers'), body, { headers: idempotent(key) });
  }

  /** operationId getAnswer - GET /library/answers/{ref} */
  getAnswer(ref: string): Observable<Answer> {
    return this.http.get<Answer>(this.url(`answers/${encodeURIComponent(ref)}`));
  }

  /** operationId updateAnswer - PUT /library/answers/{ref} */
  updateAnswer(a: Pick<Answer, 'ref' | 'version'>, body: AnswerChange): Observable<Answer> {
    return this.http.put<Answer>(this.url(`answers/${encodeURIComponent(a.ref)}`), body, { headers: ifMatch(a.version) });
  }

  /** submitAnswer, approveAnswer, returnAnswer, reviewAnswer, retireAnswer - POST /library/answers/{ref}/actions/{action} */
  answerAction(a: Pick<Answer, 'ref' | 'version'>, action: AnswerAction, body: { note?: string; reason?: string; reviewDate?: string } = {}): Observable<Answer> {
    return this.http.post<Answer>(this.url(`answers/${encodeURIComponent(a.ref)}/actions/${action}`), body, { headers: ifMatch(a.version) });
  }

  /** operationId useAnswer - POST /library/answers/{ref}/actions/use: the workbench takes the wording into a line. */
  useAnswer(ref: string, body: { bidRef?: string; lineRef?: string } = {}): Observable<AnswerUse> {
    return this.http.post<AnswerUse>(this.url(`answers/${encodeURIComponent(ref)}/actions/use`), body);
  }

  // ---------------------------------------------------------------- promotions (DS-KNW-13)

  /** operationId listPromotionCandidates - GET /library/promotions/candidates */
  candidates(bidRef?: string): Observable<CandidateList> {
    return this.http.get<CandidateList>(this.url('promotions/candidates'), { params: toHttpParams({ bidRef }) });
  }

  /** operationId listPromotions - GET /library/promotions */
  promotions(): Observable<PromotionList> {
    return this.http.get<PromotionList>(this.url('promotions'));
  }

  /** operationId promoteAnswer - POST /library/promotions */
  promote(body: PromoteBody, key: string): Observable<PromotionResult> {
    return this.http.post<PromotionResult>(this.url('promotions'), body, { headers: idempotent(key) });
  }

  // ---------------------------------------------------------------- proof (DS-KNW-07)

  /** operationId listProof - GET /library/proof */
  listProof(q: { q?: string; state?: ProofView; kind?: ProofKind | null } = {}): Observable<ProofList> {
    return this.http.get<ProofList>(this.url('proof'), { params: toHttpParams(q as ListParams) });
  }

  /** operationId createProof - POST /library/proof */
  createProof(body: ProofChange, key: string): Observable<Proof> {
    return this.http.post<Proof>(this.url('proof'), body, { headers: idempotent(key) });
  }

  /** operationId getProof - GET /library/proof/{ref} */
  getProof(ref: string): Observable<Proof> {
    return this.http.get<Proof>(this.url(`proof/${encodeURIComponent(ref)}`));
  }

  /** operationId updateProof - PUT /library/proof/{ref} */
  updateProof(p: Pick<Proof, 'ref' | 'version'>, body: ProofChange): Observable<Proof> {
    return this.http.put<Proof>(this.url(`proof/${encodeURIComponent(p.ref)}`), body, { headers: ifMatch(p.version) });
  }

  /** sendProofToLegal, confirmProof, declineProof, retireProof - POST /library/proof/{ref}/actions/{action} */
  proofAction(p: Pick<Proof, 'ref' | 'version'>, action: ProofAction, body: { note?: string; reason?: string } = {}): Observable<Proof> {
    return this.http.post<Proof>(this.url(`proof/${encodeURIComponent(p.ref)}/actions/${action}`), body, { headers: ifMatch(p.version) });
  }

  /** operationId pickProof - POST /library/proof/{ref}/actions/pick */
  pickProof(ref: string, usedFor: string): Observable<Proof> {
    return this.http.post<Proof>(this.url(`proof/${encodeURIComponent(ref)}/actions/pick`), { usedFor });
  }
}
