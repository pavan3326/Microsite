/*
 * @wc/core — platform services shared by every WealthConnect portal.
 * Session and roles, entitlement, HTTP interceptors, errors, notifications, formatting,
 * state restoration, guards, title strategy, keyboard shortcuts. No portal-specific code.
 */
export * from './lib/config/environment';
export * from './lib/config/demo-reset';
export * from './lib/session/session.models';
export * from './lib/session/session.service';
export * from './lib/entitlement/capabilities';
export * from './lib/entitlement/entitlement.service';
export * from './lib/entitlement/can.directive';
export * from './lib/entitlement/capability.guard';
export * from './lib/http/api-error';
export * from './lib/http/api-events';
export * from './lib/http/auth';
export * from './lib/auth/auth-provider';
export * from './lib/http/interceptors';
export * from './lib/errors/error-handler';
export * from './lib/notify/notification-bus';
export * from './lib/state/list-query';
export * from './lib/state/region';
export * from './lib/state/route-params';
export * from './lib/guards/unsaved-changes.guard';
export * from './lib/title/title';
export * from './lib/shortcuts/shortcut.service';
export * from './lib/market/market';
export * from './lib/format/format';
export * from './lib/format/format.pipes';
export * from './lib/format/business-date.service';
export * from './lib/preferences/preferences.service';
export * from './lib/i18n/i18n';
export * from './lib/i18n/locale';
export * from './lib/i18n/i18n.testing';
export * from './lib/providers';
export * from './lib/export/xlsx';
export * from './lib/export/pdf';
export * from './lib/policy/field-policy';
export * from './lib/policy/field-policy.scope';
