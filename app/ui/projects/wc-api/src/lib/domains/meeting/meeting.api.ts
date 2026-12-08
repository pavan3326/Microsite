import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import {
  ConfigList, DealTeamMember, Meeting, MeetingAction, MeetingActionUpdate, MeetingCreate, MeetingDecision, MeetingList, MinutesDraft, MinutesDraftEdit,
} from './meeting.models';

/** A record's version as the service takes it: `If-Match: "3"`. */
const ifMatch = (version: number) => new HttpHeaders({ 'If-Match': `"${version}"` });

/** `contracts/meetings.yaml` (12 operations), as served by app/api MeetingController. Staff only: never the deal room. */
@Injectable({ providedIn: 'root' })
export class MeetingApi {
  private readonly http = inject(HttpClient);
  private readonly bids = injectApiUrl('bids');
  private readonly meetings = injectApiUrl('meetings');
  private readonly actions = injectApiUrl('actions');
  private readonly lists = injectApiUrl('lists');

  /** One base per resource, so no address carries a doubled slash. */
  private url(path: string): string {
    const [head, ...rest] = path.split('/');
    const base = head === 'bids' ? this.bids : head === 'meetings' ? this.meetings : head === 'lists' ? this.lists : this.actions;
    return base(rest.join('/'));
  }

  /** operationId listMeetings - GET /bids/{bidRef}/meetings */
  listMeetings(bidRef: string): Observable<MeetingList<Meeting>> {
    return this.http.get<MeetingList<Meeting>>(this.url(`bids/${encodeURIComponent(bidRef)}/meetings`));
  }

  /** operationId createMeeting - POST /bids/{bidRef}/meetings */
  createMeeting(bidRef: string, body: MeetingCreate): Observable<Meeting> {
    return this.http.post<Meeting>(this.url(`bids/${encodeURIComponent(bidRef)}/meetings`), body);
  }

  /** operationId getMeeting - GET /meetings/{id} */
  getMeeting(id: number): Observable<Meeting> {
    return this.http.get<Meeting>(this.url(`meetings/${id}`));
  }

  /** operationId uploadMinutes - POST /meetings/{id}/minutes, multipart field "document" (docx, pdf, txt, vtt; 10 MB). */
  uploadMinutes(id: number, file: File): Observable<MinutesDraft> {
    const form = new FormData();
    form.append('document', file, file.name);
    return this.http.post<MinutesDraft>(this.url(`meetings/${id}/minutes`), form);
  }

  /** operationId uploadMinutes (typed) - POST /meetings/{id}/minutes with { text } */
  typeMinutes(id: number, text: string): Observable<MinutesDraft> {
    return this.http.post<MinutesDraft>(this.url(`meetings/${id}/minutes`), { text });
  }

  /** operationId getDraft - GET /meetings/{id}/draft */
  getDraft(id: number): Observable<MinutesDraft> {
    return this.http.get<MinutesDraft>(this.url(`meetings/${id}/draft`));
  }

  /** operationId editDraft - PUT /meetings/{id}/draft (If-Match: the draft's version) */
  editDraft(id: number, version: number, body: MinutesDraftEdit): Observable<MinutesDraft> {
    return this.http.put<MinutesDraft>(this.url(`meetings/${id}/draft`), body, { headers: ifMatch(version) });
  }

  /** operationId confirmMinutes - POST /meetings/{id}/minutes/actions/confirm (If-Match: the draft's version) */
  confirmMinutes(id: number, draftVersion: number): Observable<Meeting> {
    return this.http.post<Meeting>(this.url(`meetings/${id}/minutes/actions/confirm`), null, { headers: ifMatch(draftVersion) });
  }

  /** operationId myActions - GET /actions/mine */
  myActions(): Observable<MeetingList<MeetingAction>> {
    return this.http.get<MeetingList<MeetingAction>>(this.url('actions/mine'));
  }

  /** operationId listDealActions - GET /bids/{bidRef}/actions */
  dealActions(bidRef: string): Observable<MeetingList<MeetingAction>> {
    return this.http.get<MeetingList<MeetingAction>>(this.url(`bids/${encodeURIComponent(bidRef)}/actions`));
  }

  /** operationId updateAction - PUT /actions/{id} (If-Match) */
  updateAction(id: number, version: number, body: MeetingActionUpdate): Observable<MeetingAction> {
    return this.http.put<MeetingAction>(this.url(`actions/${id}`), body, { headers: ifMatch(version) });
  }

  /** operationId closeAction - POST /actions/{id}/actions/close (If-Match). The note is required. */
  closeAction(id: number, version: number, note: string, status: 'DONE' | 'DROPPED' = 'DONE'): Observable<MeetingAction> {
    return this.http.post<MeetingAction>(this.url(`actions/${id}/actions/close`), { note, status }, { headers: ifMatch(version) });
  }

  /** GET /bids/{bidRef}/team: the deal team, by name, with each person's role on the bid. */
  team(bidRef: string): Observable<MeetingList<DealTeamMember>> {
    return this.http.get<MeetingList<DealTeamMember>>(this.url(`bids/${encodeURIComponent(bidRef)}/team`));
  }

  /** GET /lists/{listCode}: one configuration list's active values (MEETING_TYPE, ACTION_STATUS, ...). */
  list(listCode: string): Observable<ConfigList> {
    return this.http.get<ConfigList>(this.url(`lists/${encodeURIComponent(listCode)}`));
  }

  /** operationId decisionLog - GET /bids/{bidRef}/decisions */
  decisions(bidRef: string): Observable<MeetingList<MeetingDecision>> {
    return this.http.get<MeetingList<MeetingDecision>>(this.url(`bids/${encodeURIComponent(bidRef)}/decisions`));
  }
}
