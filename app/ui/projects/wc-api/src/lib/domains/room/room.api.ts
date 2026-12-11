import { HttpClient, HttpHeaders, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { idempotencyKey, injectApiUrl, newIdempotencyKey, toHttpParams } from '../../common/api-base';
import { fileNameOf } from '../submission/submission.api';
import {
  BrandProfile, BrandUpdate, CapabilityMap, DocumentDownload, DocumentRoom, FeatureBoard, GuestList, InfrastructureChoices, InfrastructurePlan, InviteDraft, InviteIssued, InvitePreview, JourneyList, Plan, QuestionList, QuestionTopic, RequirementList, RequirementQuery, Room, RoomGuest, RoomProposal, RoomQuestion, RoomSandbox, RoomSnapshot, SellerQuestion, SellerQuestionList, SellerRoomList,
} from './room.models';

const ifMatch = (version: number) => new HttpHeaders({ 'If-Match': `"${version}"` });

/** `contracts/deal-room.yaml`, the guest's ten room operations. Served by the stand-in, or by the Room API (app/api, package room) live. */
@Injectable({ providedIn: 'root' })
export class RoomApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('rooms');

  private room(roomId: string, path = ''): string {
    return this.url(`${encodeURIComponent(roomId)}${path ? `/${path}` : ''}`);
  }

  /** operationId getRoom - GET /rooms/{roomId} */
  getRoom(roomId: string): Observable<Room> {
    return this.http.get<Room>(this.room(roomId));
  }

  /** operationId listRoomRequirements - GET /rooms/{roomId}/requirements */
  listRequirements(roomId: string, query: RequirementQuery = {}): Observable<RequirementList> {
    return this.http.get<RequirementList>(this.room(roomId, 'requirements'), { params: toHttpParams({ ...query }) });
  }

  /** operationId listRoomJourneys - GET /rooms/{roomId}/journeys */
  listJourneys(roomId: string): Observable<JourneyList> {
    return this.http.get<JourneyList>(this.room(roomId, 'journeys'));
  }

  /** operationId getRoomFeatures - GET /rooms/{roomId}/features */
  getFeatures(roomId: string): Observable<FeatureBoard> {
    return this.http.get<FeatureBoard>(this.room(roomId, 'features'));
  }

  /** operationId updateRoomSelection - PUT /rooms/{roomId}/features/selection (If-Match: the selection's version) */
  updateSelection(roomId: string, version: number, featureIds: readonly string[]): Observable<FeatureBoard> {
    return this.http.put<FeatureBoard>(this.room(roomId, 'features/selection'), { featureIds }, { headers: ifMatch(version) });
  }

  /** operationId listRoomQuestions - GET /rooms/{roomId}/questions */
  listQuestions(roomId: string): Observable<QuestionList> {
    return this.http.get<QuestionList>(this.room(roomId, 'questions'));
  }

  /** operationId askRoomQuestion - POST /rooms/{roomId}/questions (Idempotency-Key: one per press of Send) */
  askQuestion(roomId: string, body: { text: string; topic: QuestionTopic }, key = newIdempotencyKey()): Observable<RoomQuestion> {
    return this.http.post<RoomQuestion>(this.room(roomId, 'questions'), body, { headers: idempotencyKey(key) });
  }

  /** operationId getRoomPlan - GET /rooms/{roomId}/plan */
  getPlan(roomId: string): Observable<Plan> {
    return this.http.get<Plan>(this.room(roomId, 'plan'));
  }

  /** operationId completePlanStep / reopenPlanStep - POST /rooms/{roomId}/plan/steps/{stepId}/actions/{complete|reopen} */
  tickStep(roomId: string, stepId: string, done: boolean, planVersion: number): Observable<Plan> {
    const verb = done ? 'complete' : 'reopen';
    return this.http.post<Plan>(this.room(roomId, `plan/steps/${encodeURIComponent(stepId)}/actions/${verb}`), null, { headers: ifMatch(planVersion) });
  }

  /** operationId getRoomCapabilities - GET /rooms/{roomId}/capabilities */
  getCapabilities(roomId: string): Observable<CapabilityMap> {
    return this.http.get<CapabilityMap>(this.room(roomId, 'capabilities'));
  }

  /** operationId getRoomBrand - GET /rooms/{roomId}/brand */
  getBrand(roomId: string): Observable<BrandProfile> {
    return this.http.get<BrandProfile>(this.room(roomId, 'brand'));
  }

  /** operationId updateRoomBrand - PUT /rooms/{roomId}/brand */
  updateBrand(roomId: string, version: number, body: BrandUpdate): Observable<BrandProfile> {
    return this.http.put<BrandProfile>(this.room(roomId, 'brand'), body, { headers: ifMatch(version) });
  }

  /** operationId getRoomInfrastructure - GET /rooms/{roomId}/infrastructure */
  getInfrastructure(roomId: string): Observable<InfrastructurePlan> {
    return this.http.get<InfrastructurePlan>(this.room(roomId, 'infrastructure'));
  }

  /** operationId updateRoomInfrastructure - PUT /rooms/{roomId}/infrastructure */
  updateInfrastructure(roomId: string, version: number, body: InfrastructureChoices): Observable<InfrastructurePlan> {
    return this.http.put<InfrastructurePlan>(this.room(roomId, 'infrastructure'), body, { headers: ifMatch(version) });
  }

  /** operationId getRoomDocuments - GET /rooms/{roomId}/documents */
  getDocuments(roomId: string): Observable<DocumentRoom> {
    return this.http.get<DocumentRoom>(this.room(roomId, 'documents'));
  }

  /** operationId acceptRoomNda - POST /rooms/{roomId}/documents/nda/actions/accept */
  acceptNda(roomId: string, version: number, signerName: string): Observable<DocumentRoom> {
    return this.http.post<DocumentRoom>(this.room(roomId, 'documents/nda/actions/accept'), { signerName }, { headers: ifMatch(version) });
  }

  /** operationId downloadRoomDocument - POST /rooms/{roomId}/documents/{docId}/actions/download */
  downloadDocument(roomId: string, docId: string): Observable<DocumentDownload> {
    return this.http.post<DocumentDownload>(this.room(roomId, `documents/${encodeURIComponent(docId)}/actions/download`), null);
  }

  /** Streams the stored document binary with its original MIME type after NDA checks. */
  downloadDocumentStream(roomId: string, docId: string): Observable<{ readonly blob: Blob; readonly fileName: string | null; readonly mimeType: string | null }> {
    return this.http
      .get(this.room(roomId, `documents/${encodeURIComponent(docId)}/content`), { observe: 'response', responseType: 'blob' })
      .pipe(
        map((r: HttpResponse<Blob>) => ({
          blob: r.body ?? new Blob(),
          fileName: fileNameOf(r.headers.get('Content-Disposition')),
          mimeType: r.headers.get('Content-Type'),
        })),
      );
  }

  /** operationId getRoomProposal - GET /rooms/{roomId}/proposal */
  getProposal(roomId: string): Observable<RoomProposal> {
    return this.http.get<RoomProposal>(this.room(roomId, 'proposal'));
  }

  /** operationId requestProposalChange - POST /rooms/{roomId}/proposal/actions/request-change */
  requestProposalChange(roomId: string, version: number, note: string): Observable<RoomProposal> {
    return this.http.post<RoomProposal>(this.room(roomId, 'proposal/actions/request-change'), { note }, { headers: ifMatch(version) });
  }

  /** operationId acceptProposal - POST /rooms/{roomId}/proposal/actions/accept */
  acceptProposal(roomId: string, version: number, note?: string): Observable<RoomProposal> {
    return this.http.post<RoomProposal>(this.room(roomId, 'proposal/actions/accept'), note ? { note } : {}, { headers: ifMatch(version) });
  }

  /** operationId getRoomSandbox - GET /rooms/{roomId}/sandbox */
  getSandbox(roomId: string): Observable<RoomSandbox> {
    return this.http.get<RoomSandbox>(this.room(roomId, 'sandbox'));
  }

  /** operationId launchRoomSandbox - POST /rooms/{roomId}/sandbox/actions/launch */
  launchSandbox(roomId: string, roleId: string): Observable<RoomSandbox> {
    return this.http.post<RoomSandbox>(this.room(roomId, 'sandbox/actions/launch'), { roleId });
  }
}

/**
 * The seller's side of a deal room (`contracts/deal-room.yaml`, /deal-rooms): buying-team access (DS-SEL-01), answering
 * the room's questions (DR-ROOM-09), our side of the plan (DR-ROOM-10) and publishing a new version. Staff only.
 */
@Injectable({ providedIn: 'root' })
export class RoomAccessApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('deal-rooms');

  private room(roomId: string, path = ''): string {
    return this.url(`${encodeURIComponent(roomId)}${path ? `/${path}` : ''}`);
  }

  /** operationId listSellerRooms - GET /deal-rooms */
  listRooms(): Observable<SellerRoomList> {
    return this.http.get<SellerRoomList>(this.url());
  }

  /** operationId listRoomGuests - GET /deal-rooms/{roomId}/guests */
  listGuests(roomId: string): Observable<GuestList> {
    return this.http.get<GuestList>(this.room(roomId, 'guests'));
  }

  /** operationId previewRoomInvite - POST /deal-rooms/{roomId}/guests/actions/preview (no side effects) */
  previewInvite(roomId: string, draft: InviteDraft): Observable<InvitePreview> {
    return this.http.post<InvitePreview>(this.room(roomId, 'guests/actions/preview'), draft);
  }

  /** operationId inviteRoomGuest - POST /deal-rooms/{roomId}/guests (Idempotency-Key: one per press of Send) */
  invite(roomId: string, draft: InviteDraft, key = newIdempotencyKey()): Observable<InviteIssued> {
    return this.http.post<InviteIssued>(this.room(roomId, 'guests'), draft, { headers: idempotencyKey(key) });
  }

  /** operationId extendRoomGuest - POST .../guests/{guestId}/actions/extend */
  extend(roomId: string, g: Pick<RoomGuest, 'id' | 'version'>, days: number): Observable<RoomGuest> {
    return this.http.post<RoomGuest>(this.room(roomId, `guests/${g.id}/actions/extend`), { days }, { headers: ifMatch(g.version) });
  }

  /** operationId expireRoomGuest - POST .../guests/{guestId}/actions/expire */
  expire(roomId: string, g: Pick<RoomGuest, 'id' | 'version'>): Observable<RoomGuest> {
    return this.http.post<RoomGuest>(this.room(roomId, `guests/${g.id}/actions/expire`), {}, { headers: ifMatch(g.version) });
  }

  /** operationId reissueRoomGuest - POST .../guests/{guestId}/actions/reissue */
  reissue(roomId: string, g: Pick<RoomGuest, 'id' | 'version'>, days: number): Observable<InviteIssued> {
    return this.http.post<InviteIssued>(this.room(roomId, `guests/${g.id}/actions/reissue`), { days }, { headers: ifMatch(g.version) });
  }

  /** operationId removeRoomGuest - POST .../guests/{guestId}/actions/remove */
  remove(roomId: string, g: Pick<RoomGuest, 'id' | 'version'>): Observable<RoomGuest> {
    return this.http.post<RoomGuest>(this.room(roomId, `guests/${g.id}/actions/remove`), {}, { headers: ifMatch(g.version) });
  }

  /** operationId listSellerQuestions - GET /deal-rooms/{roomId}/questions */
  listQuestions(roomId: string): Observable<SellerQuestionList> {
    return this.http.get<SellerQuestionList>(this.room(roomId, 'questions'));
  }

  /** operationId answerRoomQuestion - POST .../questions/{questionId}/actions/answer */
  answer(roomId: string, q: Pick<SellerQuestion, 'id' | 'version'>, text: string): Observable<SellerQuestion> {
    return this.http.post<SellerQuestion>(this.room(roomId, `questions/${q.id}/actions/answer`), { text }, { headers: ifMatch(q.version) });
  }

  /** operationId getSellerPlan - GET /deal-rooms/{roomId}/plan */
  getPlan(roomId: string): Observable<Plan> {
    return this.http.get<Plan>(this.room(roomId, 'plan'));
  }

  /** operationId completeOurPlanStep / reopenOurPlanStep */
  tickStep(roomId: string, stepId: string, done: boolean, planVersion: number): Observable<Plan> {
    const verb = done ? 'complete' : 'reopen';
    return this.http.post<Plan>(this.room(roomId, `plan/steps/${encodeURIComponent(stepId)}/actions/${verb}`), null, { headers: ifMatch(planVersion) });
  }

  /** operationId publishRoom - POST /deal-rooms/{roomId}/actions/publish */
  publish(roomId: string): Observable<{ snapshot: RoomSnapshot }> {
    return this.http.post<{ snapshot: RoomSnapshot }>(this.room(roomId, 'actions/publish'), {});
  }
}
