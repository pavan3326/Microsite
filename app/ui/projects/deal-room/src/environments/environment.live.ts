import { WcEnvironment } from '@wc/core';

/** Live deal room API. Invitation links exchange once for an opaque, revocable guest bearer session. */
export const environment: WcEnvironment & { readonly liveService: true } = {
  production: false,
  useMockApi: false,
  liveService: true,
  apiBaseUrl: '',
};
