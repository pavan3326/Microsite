import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { injectApiUrl } from '../../common/api-base';
import { BankView, Submission, SubmissionDecisionBody, SubmissionExport } from './submission.models';

/** `contracts/submission.yaml` (5 operations), as served by app/api SubmissionController. */
@Injectable({ providedIn: 'root' })
export class SubmissionApi {
  private readonly http = inject(HttpClient);
  private readonly url = injectApiUrl('bids');

  /** operationId getSubmission - GET /bids/{bidRef}/submission */
  getSubmission(bidRef: string): Observable<Submission> {
    return this.http.get<Submission>(this.at(bidRef));
  }

  /** operationId getBankView - GET /bids/{bidRef}/submission/bank-view */
  getBankView(bidRef: string): Observable<BankView> {
    return this.http.get<BankView>(this.at(bidRef, 'bank-view'));
  }

  /** operationId approveSubmission - POST /bids/{bidRef}/submission/actions/approve: locks the response */
  approve(bidRef: string, body: SubmissionDecisionBody = {}): Observable<Submission> {
    return this.http.post<Submission>(this.at(bidRef, 'actions/approve'), body);
  }

  /** operationId returnSubmission - POST /bids/{bidRef}/submission/actions/return: a note is required */
  returnIt(bidRef: string, body: SubmissionDecisionBody): Observable<Submission> {
    return this.http.post<Submission>(this.at(bidRef, 'actions/return'), body);
  }

  /** operationId exportSubmission - GET /bids/{bidRef}/submission/export: the bank's spreadsheet, after approval */
  export(bidRef: string): Observable<SubmissionExport> {
    return this.http.get(this.at(bidRef, 'export'), { observe: 'response', responseType: 'blob' }).pipe(
      map((r: HttpResponse<Blob>) => ({
        blob: r.body ?? new Blob(),
        fileName: fileNameOf(r.headers.get('Content-Disposition')) ?? `${bidRef} response.xlsx`,
        bankLayout: r.headers.get('X-Response-Layout') === 'bank',
      })),
    );
  }

  private at(bidRef: string, tail = ''): string {
    return this.url(`${encodeURIComponent(bidRef)}/submission${tail ? '/' + tail : ''}`);
  }
}

/** The file name from Content-Disposition: the UTF-8 form (filename*=) first, then the plain one. */
export function fileNameOf(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* fall through to the plain name */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
}
