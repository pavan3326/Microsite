import { Signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { distinctUntilChanged, map } from 'rxjs';

/**
 * One query parameter as a signal that changes only when THAT parameter changes.
 *
 * The rule (13 Oct 2026, "the whole screen refreshes when a row is selected"): a page or store never holds the whole
 * `queryParamMap` (or the router URL, or the whole route `data`) as a signal. The map is a new object on every
 * navigation, so an effect, a computed returning an object or a list's fetch keyed on it re-runs when an unrelated
 * parameter moves — a selection (`sel`), a drawer's search (`dq`), the shell's `panel`. Each dependency is read through
 * this helper instead, so writing `?sel=` can only wake what reads `sel`. `desk-guard.spec.ts` fails the build on a
 * whole-map signal under `features/` or the shell.
 *
 * Call in an injection context (a field initialiser or a constructor).
 */
export function injectQueryParam(name: string, route: ActivatedRoute = inject(ActivatedRoute)): Signal<string | null> {
  return toSignal(route.queryParamMap.pipe(map((m) => m.get(name)), distinctUntilChanged()), { initialValue: route.snapshot.queryParamMap.get(name) });
}

/** One path parameter (`:iaId`) as a signal that changes only when that parameter changes. */
export function injectRouteParam(name: string, route: ActivatedRoute = inject(ActivatedRoute)): Signal<string | null> {
  return toSignal(route.paramMap.pipe(map((m) => m.get(name)), distinctUntilChanged()), { initialValue: route.snapshot.paramMap.get(name) });
}

/** True while the query carries the parameter at all (`?sort=` present), changing only when that flips. */
export function injectHasQueryParam(name: string, route: ActivatedRoute = inject(ActivatedRoute)): Signal<boolean> {
  return toSignal(route.queryParamMap.pipe(map((m) => m.has(name)), distinctUntilChanged()), { initialValue: route.snapshot.queryParamMap.has(name) });
}
