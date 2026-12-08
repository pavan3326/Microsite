import type { WcEnvironment } from '@wc/core';

/**
 * Deal Studio's environment: the house one plus the switch between the in-browser stand-in (the default, for demos)
 * and the real Studio service.
 */
export interface DsEnvironment extends WcEnvironment {
  /**
   * True: sign in through the service's demo sign-in, read the service's session shape, and send the bid, meeting and
   * action calls to the service (they are left out of `mockDomains`). False or absent: the stand-in answers.
   */
  readonly liveService?: boolean;
}
