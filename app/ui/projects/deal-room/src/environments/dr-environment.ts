import type { WcEnvironment } from '@wc/core';

/**
 * The deal room's environment: the house one plus the switch between the in-browser stand-in (the default, for demos)
 * and the real Room API (app/api, package room).
 */
export interface DrEnvironment extends WcEnvironment {
  /**
   * True: guests sign in through the Room API (demo sign-in by login, or a personal link), the guest session is read
   * from it, and every room call goes to it (the session and room are left out of `mockDomains`). False or absent: the
   * stand-in answers.
   */
  readonly liveService?: boolean;
}
