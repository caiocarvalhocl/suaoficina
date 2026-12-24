import { Component, OnInit, OnDestroy, ViewChild, signal, computed, DestroyRef, inject } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { HttpErrorResponse } from "@angular/common/http";
import { CommonModule } from "@angular/common";
import { AbstractControl, FormsModule, NgForm, FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { FocusOnCreateDirective } from "@shared/directives/focus-on-create.directive";
import { Router, RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { ButtonModule } from "primeng/button";
import { MessageModule } from "primeng/message";
import { AuthService, LoginRequest } from "../../../core/services/auth.service";
import { environment } from "@env/environment";
import type { DemoAccount } from "../../../core/demo/demo-data";
import {
  apiFieldError,
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

import { AuthShellComponent } from "../auth-shell/auth-shell.component";

@Component({
  selector: "app-login",
  standalone: true,
  imports: [
    CommonModule,
    AuthShellComponent,
    RouterLink,
    FocusOnCreateDirective,
    FormsModule,
    ReactiveFormsModule,
    InputTextModule,
    ButtonModule,
    MessageModule,
  ],
  templateUrl: "./login.component.html",
  styleUrls: ["./login.component.scss"],
})
export class LoginComponent implements OnInit, OnDestroy {
  @ViewChild(NgForm) private form?: NgForm;

  credentials: LoginRequest = {
    email: "",
    password: "",
  };

  challengeToken = signal<string | null>(null);
  recoveryMode = signal(false);
  code = new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[0-9]{6}$/)] });

  toggleRecovery(): void {
    this.recoveryMode.update(value => !value);
    this.code.reset();
    this.code.setValidators([Validators.required, Validators.pattern(this.recoveryMode() ? /^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/ : /^[0-9]{6}$/)]);
    this.code.updateValueAndValidity();
    this.error.set(null);
  }

  back(): void {
    this.challengeToken.set(null);
    if (this.recoveryMode()) this.toggleRecovery();
    this.code.reset();
    this.error.set(null);
  }

  passwordVisible = signal(false);
  loading = signal(false);
  error = signal<string | null>(null);
  retrySeconds = signal(0);
  readonly alertMessage = computed(() => {
    const error = this.error();
    const minutes = Math.ceil(this.retrySeconds() / 60);
    return minutes > 0 ? `${error} Tente novamente em ${minutes} minuto(s).` : error;
  });
  private readonly destroyRef = inject(DestroyRef);
  private retryTimer?: ReturnType<typeof setInterval>;
  year = new Date().getFullYear();
  readonly isDemo = environment.demo;
  readonly demoAccounts = signal<DemoAccount[]>([]);
  readonly fieldError = (control: AbstractControl | null) =>
    apiFieldError(control);

  constructor(
    private authService: AuthService,
    private router: Router,
  ) {}

  async ngOnInit(): Promise<void> {
    if (environment.demo) {
      const { DEMO_ACCOUNTS } = await import("../../../core/demo/demo-data");
      this.demoAccounts.set(DEMO_ACCOUNTS);
    }
  }

  useDemoAccount(account: DemoAccount): void {
    this.credentials = { email: account.email, password: account.password };
  }

  ngOnDestroy(): void {
    clearInterval(this.retryTimer);
  }

  private startRetryCountdown(error: HttpErrorResponse): void {
    const seconds = Number(error.headers.get("Retry-After"));
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    clearInterval(this.retryTimer);
    const deadline = Date.now() + seconds * 1000;
    this.retrySeconds.set(Math.ceil(seconds));
    this.retryTimer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      this.retrySeconds.set(remaining);
      if (!remaining) clearInterval(this.retryTimer);
    }, 1000);
  }

  onSubmit(): void {
    if (this.retrySeconds() > 0 || this.loading() || this.credentials.password.length > 128) return;
    this.loading.set(true);
    this.error.set(null);

    const challenge = this.challengeToken();
    if (challenge && this.code.invalid) {
      this.loading.set(false);
      return;
    }
    const request = challenge
      ? this.authService.completeTwoFactorLogin(challenge, this.code.value.trim().toUpperCase())
      : this.authService.login(this.credentials);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        if ("twoFactorRequired" in response) {
          this.challengeToken.set(response.challengeToken);
          this.credentials.password = "";
          this.loading.set(false);
          return;
        }
        this.challengeToken.set(null);
        this.router.navigate([response.mustChangePassword ? "/change-password" : "/dashboard"]);
      },
      error: (err) => {
        this.loading.set(false);
        if (err instanceof HttpErrorResponse && err.status === 429) {
          this.startRetryCountdown(err);
        }
        const unmatched = applyFieldErrors(this.form, err);
        this.error.set(
          describeApiError(err, challenge ? "Código inválido" : "E-mail ou senha incorretos", unmatched),
        );
      },
    });
  }
}
