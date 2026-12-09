import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { idempotencyKey, injectApiUrl, newIdempotencyKey, toHttpParams } from '../../common/api-base';
import {
  BrandProfile, BrandUpdate, CapabilityMap, DocumentDownload, DocumentRoom, FeatureBoard, InfrastructureChoices,
  InfrastructurePlan, JourneyList, Plan, QuestionList, QuestionTopic, RequirementList, RequirementQuery, Room,
  RoomProposal, RoomQuestion, RoomSandbox,
} from './room.models';

const ifMatch = (version: number) => new HttpHeaders({ 'If-Match': `"${version}"` });

/** `contracts/deal-room.yaml` (10 operations). Guests only; served by the in-browser stand-in until the Room API exists. */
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
