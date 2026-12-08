import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { idempotencyKey, injectApiUrl, newIdempotencyKey, toHttpParams } from '../../common/api-base';
import { FeatureBoard, JourneyList, Plan, QuestionList, QuestionTopic, RequirementList, RequirementQuery, Room, RoomQuestion } from './room.models';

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
}
