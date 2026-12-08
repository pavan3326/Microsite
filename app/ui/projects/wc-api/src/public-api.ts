/*
 * @wc/api — contract conventions, shared models, the mock engine and the reference-data mechanism.
 *
 * eMACH PMS, 6 Oct 2026: the 29 WealthConnect UK business domains were removed (docs/fixes/2026-10-06_remove_uk_wealth_layer.md).
 * What stays is product-neutral: `common/` (shared models, URL and If-Match helpers), the mock engine
 * (`lib/mock/mock-engine`), and the reference-data mechanism (`WcReferenceData`, `refLabel`) with no UK lists.
 * PMS domains are added under `lib/domains/<domain>/` and imported by path:
 *   import { DeskApi } from '@wc/api/lib/domains/desk/desk.api';
 *
 * The mock engine is NOT exported here (CR-B04): production code must never reach seed data or the mock
 * store. An application wires it by path, only when `useMockApi` is on, with its own runtime:
 *   import { mockBackendInterceptor, provideMockEngine } from '@wc/api/lib/mock/mock-engine';
 */
export * from './lib/common/common.models';
export * from './lib/common/api-base';
