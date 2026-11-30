/**
 * The two-factor and password-reset part of the mock API: login challenge,
 * code step, MFA enrolment (django-trench shapes) and password reset.
 * Used by MockApi; tests reach it through MockApi's helpers.
 */
import type { BackendUser } from './mock-data';
import type { Account, Handler, JsonResponse } from './mock-api';

/** The code the mock accepts for the email MFA method (login and enrolment). */
export const MOCK_EMAIL_CODE = '246810';
/** The code the mock accepts for the authenticator-app method. */
export const MOCK_APP_CODE = '135790';
export const MOCK_APP_SECRET = 'JBSWY3DPEHPK3PXP';
export const MOCK_OTPAUTH_URI =
  `otpauth://totp/Food%20App:e2e%40example.com?secret=${MOCK_APP_SECRET}&issuer=Food%20App`;
const MOCK_BACKUP_CODE_COUNT = 4;

export type MfaMethodName = 'email' | 'app';

export interface MfaMethodState {
  name: MfaMethodName;
  isPrimary: boolean;
}


type MfaAccount = Account & { mfaMethods: MfaMethodState[]; backupCodes: string[] };

export interface MfaPolicy {
  confirm_disable_with_code: boolean;
  confirm_regeneration_with_code: boolean;
  allow_backup_codes_regeneration: boolean;
}

/** What MockSecurity needs from the MockApi that owns it. */
export interface SecurityHost {
  accounts: Map<string, Account>;
  currentUser(): BackendUser;
  newId(): number;
  loginResponse(account: Account): JsonResponse;
  /** Like the backend deleting every login token of the user. */
  invalidateToken(): void;
}

export class MockSecurity {
  emailedMfaCodes = 0;
  lastResetLink: { uid: string; token: string } | null = null;
  resetEmailsSent = 0;
  mfaPolicy: MfaPolicy = {
    confirm_disable_with_code: false,
    confirm_regeneration_with_code: false,
    allow_backup_codes_regeneration: true,
  };
  private ephemeralTokens = new Map<string, string>();
  private usedResetTokens = new Set<string>();
  private pendingEnrolments = new Set<MfaMethodName>();
  private backupCodeCounter = 0;

  private readonly host: SecurityHost;

  constructor(host: SecurityHost) {
    this.host = host;
  }

  enableMfa(methods: MfaMethodName[], email: string): string[] {
    const found = this.host.accounts.get(email);
    if (found === undefined) {
      throw new Error(`No mock account ${email}`);
    }
    const account = this.withMfa(found);
    account.mfaMethods = methods.map((name, index) => ({ name, isPrimary: index === 0 }));
    account.backupCodes = this.newBackupCodes();
    return account.backupCodes;
  }

  expireEphemeralTokens(): void {
    this.ephemeralTokens.clear();
  }

  activeMfaMethods(email: string): MfaMethodName[] {
    return (this.host.accounts.get(email)?.mfaMethods ?? []).map((method) => method.name);
  }

  /** The 200 `mfa_required` answer for an account with MFA, else null. */
  challengeFor(email: string, account: Account): JsonResponse | null {
    const mfaAccount = this.withMfa(account);
    if (mfaAccount.mfaMethods.length === 0) {
      return null;
    }
    const primary = mfaAccount.mfaMethods.find((method) => method.isPrimary) ?? mfaAccount.mfaMethods[0];
    const ephemeral = `eph-${this.host.newId()}`;
    this.ephemeralTokens.set(ephemeral, email);
    if (primary.name === 'email') {
      this.emailedMfaCodes += 1;
    }
    return { status: 200, body: { mfa_required: true, ephemeral_token: ephemeral, method: primary.name } };
  }

  private newBackupCodes(): string[] {
    this.backupCodeCounter += 1;
    return Array.from({ length: MOCK_BACKUP_CODE_COUNT }, (_unused, index) =>
      String(100000 + this.backupCodeCounter * 1000 + index));
  }

  /** Accounts built by tests may lack the MFA fields; add them on first use. */
  private withMfa(account: Account): MfaAccount {
    account.mfaMethods ??= [];
    account.backupCodes ??= [];
    return account as MfaAccount;
  }

  private currentAccount(): MfaAccount {
    const user = this.host.currentUser();
    const account = this.host.accounts.get(user.email);
    if (account === undefined) {
      throw new Error(`No mock account ${user.email}`);
    }
    return this.withMfa(account);
  }

  private mfaCode(method: MfaMethodName): string {
    return method === 'email' ? MOCK_EMAIL_CODE : MOCK_APP_CODE;
  }

  handlers(): [string, RegExp, Handler][] {
    return [
      ['POST', /^\/auth\/login\/code\/$/, ({ body }) => {
        const { ephemeral_token: ephemeral, code } = body as { ephemeral_token?: string; code?: string };
        if (ephemeral === undefined || code === undefined || code === '') {
          return { status: 400, body: { code: ['This field is required.'] } };
        }
        const email = this.ephemeralTokens.get(ephemeral);
        const found = email === undefined ? undefined : this.host.accounts.get(email);
        if (found === undefined) {
          return { status: 401, body: { detail: 'Invalid or expired ephemeral token. Log in again.' } };
        }
        const account = this.withMfa(found);
        const isMethodCode = account.mfaMethods.some((method) => this.mfaCode(method.name) === code);
        const isBackupCode = account.backupCodes.includes(code);
        if (!isMethodCode && !isBackupCode) {
          return { status: 401, body: { detail: 'Invalid or expired code.' } };
        }
        if (isBackupCode) {
          account.backupCodes = account.backupCodes.filter((entry) => entry !== code);
        }
        this.ephemeralTokens.delete(ephemeral);
        return this.host.loginResponse(account);
      }],
      ['POST', /^\/auth\/login\/code\/resend\/$/, ({ body }) => {
        const ephemeral = (body as { ephemeral_token?: string }).ephemeral_token ?? '';
        if (!this.ephemeralTokens.has(ephemeral)) {
          return { status: 401, body: { detail: 'Invalid or expired ephemeral token. Log in again.' } };
        }
        this.emailedMfaCodes += 1;
        return { status: 200, body: { detail: 'Verification code sent.' } };
      }],
      // ===== password reset =====
      ['POST', /^\/auth\/password\/reset\/$/, ({ body }) => {
        const email = String((body as { email?: string }).email ?? '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return { status: 400, body: { email: ['Enter a valid email address.'] } };
        }
        // Same answer for unknown addresses; only real accounts get a link.
        const account = this.host.accounts.get(email);
        if (account !== undefined) {
          this.resetEmailsSent += 1;
          this.lastResetLink = {
            uid: account.user.id.toString(36),
            token: `cx${this.resetEmailsSent}f2q-0123456789abcdef0123456789abcdef`,
          };
        }
        return { status: 200, body: { detail: 'Password reset e-mail has been sent.' } };
      }],
      ['POST', /^\/auth\/password\/reset\/confirm\/$/, ({ body }) => {
        const data = body as { uid: string; token: string; new_password1: string; new_password2: string };
        const link = this.lastResetLink;
        const account = [...this.host.accounts.values()].find((entry) => entry.user.id.toString(36) === data.uid);
        if (account === undefined) {
          return { status: 400, body: { uid: ['Invalid value'] } };
        }
        if (link === null || link.token !== data.token || this.usedResetTokens.has(data.token)) {
          return { status: 400, body: { token: ['Invalid value'] } };
        }
        if (data.new_password1 !== data.new_password2) {
          return { status: 400, body: { new_password2: ["The two password fields didn't match."] } };
        }
        if (data.new_password1.length < 8) {
          return {
            status: 400,
            body: { new_password2: ['This password is too short. It must contain at least 8 characters.'] },
          };
        }
        this.usedResetTokens.add(data.token);
        account.password = data.new_password1;
        // Like the backend: every login token of the user is deleted.
        this.host.invalidateToken();
        return { status: 200, body: { detail: 'Password has been reset with the new password.' } };
      }],

      // ===== MFA enrolment (django-trench) =====
      ['GET', /^\/auth\/mfa\/mfa\/config\/$/, () => ({
        status: 200,
        body: { methods: ['email', 'app'], ...this.mfaPolicy },
      })],
      ['GET', /^\/auth\/mfa\/mfa\/user-active-methods\/$/, () => ({
        status: 200,
        body: this.currentAccount().mfaMethods.map((method) => ({ name: method.name, is_primary: method.isPrimary })),
      })],
      ['POST', /^\/auth\/mfa\/(email|app)\/activate\/$/, (_request, match) => {
        const method = match[1] as MfaMethodName;
        if (this.currentAccount().mfaMethods.some((entry) => entry.name === method)) {
          return { status: 400, body: { error: 'MFA method already active.' } };
        }
        this.pendingEnrolments.add(method);
        if (method === 'email') {
          this.emailedMfaCodes += 1;
          return { status: 200, body: { details: 'Email message with MFA code has been sent.' } };
        }
        return { status: 200, body: { details: MOCK_OTPAUTH_URI } };
      }],
      ['POST', /^\/auth\/mfa\/(email|app)\/activate\/confirm\/$/, ({ body }, match) => {
        const method = match[1] as MfaMethodName;
        const code = (body as { code?: string }).code;
        if (code === undefined || code === '') {
          return { status: 400, body: { code: ['This field is required.'] } };
        }
        if (!this.pendingEnrolments.has(method) || code !== this.mfaCode(method)) {
          return { status: 400, body: { code: ['Code invalid or expired.'] } };
        }
        const account = this.currentAccount();
        this.pendingEnrolments.delete(method);
        account.mfaMethods.push({ name: method, isPrimary: account.mfaMethods.length === 0 });
        account.backupCodes = this.newBackupCodes();
        return { status: 200, body: { backup_codes: account.backupCodes } };
      }],
      ['POST', /^\/auth\/mfa\/(email|app)\/deactivate\/$/, ({ body }, match) => {
        const method = match[1] as MfaMethodName;
        const account = this.currentAccount();
        const entry = account.mfaMethods.find((candidate) => candidate.name === method);
        if (entry === undefined) {
          return { status: 400, body: { error: 'Requested MFA method does not exist.' } };
        }
        if (entry.isPrimary && account.mfaMethods.length > 1) {
          return { status: 400, body: { error: 'Deactivation of MFA method that is set as primary is not allowed.' } };
        }
        if (this.mfaPolicy.confirm_disable_with_code && (body as { code?: string }).code !== this.mfaCode(method)) {
          return { status: 400, body: { code: ['Code invalid or expired.'] } };
        }
        account.mfaMethods = account.mfaMethods.filter((candidate) => candidate.name !== method);
        if (account.mfaMethods.length === 0) {
          account.backupCodes = [];
        }
        return { status: 204 };
      }],
      ['POST', /^\/auth\/mfa\/(email|app)\/codes\/regenerate\/$/, ({ body }, match) => {
        const method = match[1] as MfaMethodName;
        const account = this.currentAccount();
        if (!account.mfaMethods.some((candidate) => candidate.name === method)) {
          return { status: 400, body: { error: 'Requested MFA method does not exist.' } };
        }
        if (this.mfaPolicy.confirm_regeneration_with_code && (body as { code?: string }).code !== this.mfaCode(method)) {
          return { status: 400, body: { code: ['Code invalid or expired.'] } };
        }
        account.backupCodes = this.newBackupCodes();
        return { status: 200, body: { backup_codes: account.backupCodes } };
      }],
      ['POST', /^\/auth\/mfa\/code\/request\/$/, () => {
        this.emailedMfaCodes += 1;
        return { status: 200, body: { details: 'Email message with MFA code has been sent.' } };
      }],

    ];
  }
}
