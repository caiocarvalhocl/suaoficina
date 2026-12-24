import { Injectable, OnDestroy, signal, computed } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Router } from "@angular/router";
import {
  Observable,
  catchError,
  defer,
  firstValueFrom,
  from,
  finalize,
  map,
  of,
  shareReplay,
  tap,
  throwError,
} from "rxjs";
import { environment } from "@env/environment";

export type UserRole = "ADMIN" | "OPERADOR" | "MECANICO";

export interface LoginRequest {
  email: string;
  password: string;
}
export interface User {
  id: number;
  name: string;
  email: string;
  canReversePayments: boolean;
  commissionPercent?: number | null;
  twoFactorEnabled?: boolean;
  role: UserRole;
  active: boolean;
  mustChangePassword?: boolean;
}
export interface TwoFactorChallenge {
  twoFactorRequired: true;
  challengeToken: string;
}

export interface TwoFactorSetup {
  secret: string;
  otpauthUri: string;
}

export interface AuthResponse {
  token: string;
  type: string;
  expiresIn: number;
  user: User;
  mustChangePassword: boolean;
}

type AuthMessage =
  | { kind: "logout" }
  | { kind: "session"; token: string; expiresAt: number; user: User };

@Injectable({ providedIn: "root" })
export class AuthService implements OnDestroy {
  private readonly USER_KEY = "suaoficina_user";
  private readonly cookieOptions = {
    withCredentials: true,
    headers: { "X-Requested-With": "XMLHttpRequest" },
  };
  private readonly currentUserSignal = signal<User | null>(this.getStoredUser());
  private readonly accessToken = signal<string | null>(null);
  private expiresAt = 0;
  private sessionEnded = false;
  private initializing = false;
  private sessionVersion = 0;
  private renewal$: Observable<string> | null = null;
  private readonly channel = typeof BroadcastChannel === "function"
    ? new BroadcastChannel("suaoficina-auth")
    : null;

  private readonly storageListener = (event: StorageEvent): void => {
    if (event.storageArea !== localStorage || (event.key !== null && event.key !== this.USER_KEY)) return;
    const user = this.getStoredUser();
    if (!user) {
      this.endSession(false);
    } else if (user.id === this.currentUserSignal()?.id) {
      this.currentUserSignal.set({ ...user, mustChangePassword: this.mustChangePassword() });
    } else {
      this.sessionVersion++;
      this.renewal$ = null;
      this.accessToken.set(null);
      this.expiresAt = 0;
      this.currentUserSignal.set(user);
    }
  };

  private readonly messageListener = (event: MessageEvent<AuthMessage>): void => {
    const message = event.data;
    if (message.kind === "logout") {
      if (!localStorage.getItem(this.USER_KEY)) this.endSession(false);
      return;
    }
    const storedUser = this.getStoredUser();
    if (storedUser?.id === message.user.id && message.expiresAt > Date.now()) {
      if (this.currentUserSignal()?.id !== message.user.id) {
        this.sessionVersion++;
        this.renewal$ = null;
      }
      this.sessionEnded = false;
      this.accessToken.set(message.token);
      this.expiresAt = message.expiresAt;
      this.currentUserSignal.set(message.user);
    }
  };

  currentUser = computed(() => this.currentUserSignal());
  isAuthenticated = computed(
    () => !!this.currentUserSignal() && !!this.getToken(),
  );
  mustChangePassword = computed(() => !!this.currentUserSignal()?.mustChangePassword);
  isAdmin = computed(() => this.currentUserSignal()?.role === "ADMIN");

  constructor(
    private http: HttpClient,
    private router: Router,
  ) {
    localStorage.removeItem("suaoficina_token");
    localStorage.removeItem("suaoficina_refresh_token");
    window.addEventListener("storage", this.storageListener);
    this.channel?.addEventListener("message", this.messageListener);
  }

  ngOnDestroy(): void {
    window.removeEventListener("storage", this.storageListener);
    this.channel?.removeEventListener("message", this.messageListener);
    this.channel?.close();
  }

  login(credentials: LoginRequest): Observable<AuthResponse | TwoFactorChallenge> {
    return this.http
      .post<AuthResponse | TwoFactorChallenge>(`${environment.apiUrl}/auth/login`, credentials, { withCredentials: true })
      .pipe(tap(response => {
        if (!("twoFactorRequired" in response)) this.storeSession(response);
      }));
  }

  completeTwoFactorLogin(challengeToken: string, code: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${environment.apiUrl}/auth/login/2fa`, { challengeToken, code }, { withCredentials: true })
      .pipe(tap(response => this.storeSession(response)));
  }

  setupTwoFactor(): Observable<TwoFactorSetup> {
    return this.http.post<TwoFactorSetup>(`${environment.apiUrl}/auth/2fa/setup`, {});
  }

  enableTwoFactor(code: string): Observable<{ recoveryCodes: string[] }> {
    return this.http.post<{ recoveryCodes: string[] }>(`${environment.apiUrl}/auth/2fa/enable`, { code });
  }

  disableTwoFactor(password: string, code: string): Observable<void> {
    return this.http.post<void>(`${environment.apiUrl}/auth/2fa/disable`, { password, code });
  }

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${environment.apiUrl}/auth/forgot-password`, { email });
  }

  resetPassword(token: string, newPassword: string): Observable<void> {
    return this.http.post<void>(`${environment.apiUrl}/auth/reset-password`, { token, newPassword });
  }

  changePassword(currentPassword: string, newPassword: string): Observable<AuthResponse> {
    return this.http.patch<AuthResponse>(`${environment.apiUrl}/users/me/password`, { currentPassword, newPassword })
      .pipe(tap(response => this.storeSession(response)));
  }

  requirePasswordChange(): void {
    this.updateCurrentUser({ mustChangePassword: true });
  }

  updateCurrentUser(patch: Partial<User>): void {
    const current = this.currentUserSignal();
    if (current) {
      const user = { ...current, ...patch };
      this.currentUserSignal.set(user);
      this.persistUser(user);
    }
  }

  async initialize(): Promise<void> {
    if (!this.currentUserSignal() || this.getToken()) return;
    this.initializing = true;
    try {
      await firstValueFrom(this.renewAccessToken().pipe(catchError(() => of(null))));
    } finally {
      this.initializing = false;
    }
  }

  logout(): void {
    const renewal = this.renewal$;
    this.logoutLocally();
    const request = () => firstValueFrom(this.http.post<void>(`${environment.apiUrl}/auth/logout`, null, this.cookieOptions));
    const logout = typeof navigator.locks?.request === "function"
      ? navigator.locks.request("suaoficina-refresh", request)
      : renewal
        ? firstValueFrom(renewal).catch(() => undefined).then(request)
        : request();
    void logout.catch(() => undefined);
  }

  logoutLocally(): void {
    this.endSession(true);
  }

  private endSession(broadcast: boolean): void {
    if (this.sessionEnded) return;
    const hadSession = !!this.currentUserSignal();
    this.sessionEnded = true;
    this.sessionVersion++;
    this.renewal$ = null;
    this.accessToken.set(null);
    this.expiresAt = 0;
    this.currentUserSignal.set(null);
    this.clearStoredSession();
    if (broadcast) this.channel?.postMessage({ kind: "logout" } satisfies AuthMessage);
    if (hadSession && !this.initializing) this.router.navigate(["/login"]);
  }

  getToken(): string | null {
    return this.accessToken();
  }

  renewAccessToken(accessToken = this.getToken()): Observable<string> {
    const storedUser = this.getStoredUser();
    if (!this.currentUserSignal() || this.sessionEnded || !storedUser) {
      this.logoutLocally();
      return throwError(() => new Error("Session ended"));
    }
    if (storedUser.id !== this.currentUserSignal()?.id) {
      return throwError(() => new Error("Session changed"));
    }
    if (!this.renewal$) {
      const version = this.sessionVersion;
      const userId = this.currentUserSignal()?.id;
      const renew = (): Observable<string> => {
        if (version !== this.sessionVersion || this.getStoredUser()?.id !== userId) {
          return throwError(() => new Error("Session ended"));
        }
        const token = this.getToken();
        if (token && token !== accessToken && this.expiresAt > Date.now()) return of(token);
        return this.http.post<AuthResponse>(`${environment.apiUrl}/auth/refresh`, null, this.cookieOptions).pipe(
          tap(response => {
            if (version !== this.sessionVersion || this.getStoredUser()?.id !== userId) {
              throw new Error("Session ended");
            }
            if (accessToken && response.user.id !== userId) {
              throw new Error("Session changed");
            }
            this.applySession(response);
          }),
          map(response => response.token),
        );
      };
      this.renewal$ = defer(() => typeof navigator.locks?.request === "function"
        ? from(navigator.locks.request("suaoficina-refresh", () => firstValueFrom(renew())))
        : renew()).pipe(
        catchError(error => {
          if (version === this.sessionVersion && this.getStoredUser()?.id === userId) this.logoutLocally();
          return throwError(() => error);
        }),
        finalize(() => {
          if (version === this.sessionVersion) this.renewal$ = null;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.renewal$;
  }

  storeSession(response: AuthResponse): void {
    this.sessionVersion++;
    this.renewal$ = null;
    this.applySession(response);
  }

  private applySession(response: AuthResponse): void {
    this.sessionEnded = false;
    this.accessToken.set(response.token);
    this.expiresAt = Date.now() + response.expiresIn;
    const profile = { ...response.user, canReversePayments: response.user.role === "OPERADOR" && response.user.canReversePayments === true };
    this.persistUser(profile);
    const user = { ...profile, mustChangePassword: response.mustChangePassword };
    this.currentUserSignal.set(user);
    this.channel?.postMessage({ kind: "session", token: response.token, expiresAt: this.expiresAt, user } satisfies AuthMessage);
  }

  private persistUser(user: User): void {
    localStorage.setItem(this.USER_KEY, JSON.stringify({ ...user, mustChangePassword: undefined }));
  }

  private getStoredUser(): User | null {
    const userJson = localStorage.getItem(this.USER_KEY);
    if (userJson !== null) {
      try {
        const user: unknown = JSON.parse(userJson);
        if (this.isValidUser(user)) return { ...user, canReversePayments: user.role === "OPERADOR" && user.canReversePayments === true };
      } catch {
        this.clearStoredSession();
        return null;
      }
    }
    this.clearStoredSession();
    return null;
  }

  private isValidUser(value: unknown): value is User {
    if (typeof value !== "object" || value === null) return false;
    const user = value as Partial<User>;
    return typeof user.id === "number" && Number.isSafeInteger(user.id) && user.id > 0 &&
      typeof user.name === "string" && typeof user.email === "string" &&
      typeof user.active === "boolean" &&
      (user.role === "ADMIN" || user.role === "OPERADOR" || user.role === "MECANICO");
  }

  private clearStoredSession(): void {
    localStorage.removeItem(this.USER_KEY);
  }
}
