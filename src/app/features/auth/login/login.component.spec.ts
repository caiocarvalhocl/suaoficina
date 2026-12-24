import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/services/auth.service';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { environment } from '@env/environment';
import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let authService: jasmine.SpyObj<AuthService>;
  let router: jasmine.SpyObj<Router>;

  beforeEach(async () => {
    authService = jasmine.createSpyObj('AuthService', ['login', 'completeTwoFactorLogin']);


    await TestBed.configureTestingModule({
      imports: [LoginComponent, FormsModule],
      providers: [
        { provide: AuthService, useValue: authService },
        provideRouter([])
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
    spyOn(router, "navigate").and.resolveTo(true);
    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
  });

  it("shows a challenge and completes recovery login", () => {
    authService.login.and.returnValue(of({ twoFactorRequired: true, challengeToken: "challenge" }));
    authService.completeTwoFactorLogin.and.returnValue(of({ token: "t", type: "Bearer", expiresIn: 3600, mustChangePassword: true, user: { id: 1, name: "Ana", email: "ana@example.com", role: "ADMIN", canReversePayments: false, active: true } }));
    component.onSubmit();
    expect(component.challengeToken()).toBe("challenge");
    expect(router.navigate).not.toHaveBeenCalled();
    component.toggleRecovery();
    component.code.setValue("abcde-fghij");
    component.onSubmit();
    expect(authService.completeTwoFactorLogin).toHaveBeenCalledWith("challenge", "ABCDE-FGHIJ");
    expect(router.navigate).toHaveBeenCalledWith(["/change-password"]);
  });

  it("handles invalid challenge codes and retry limits", fakeAsync(() => {
    component.challengeToken.set("challenge");
    component.code.setValue("123456");
    authService.completeTwoFactorLogin.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401, error: { message: "Código inválido" } })));
    component.onSubmit();
    expect(component.error()).toBe("Código inválido");
    authService.completeTwoFactorLogin.and.returnValue(throwError(() => new HttpErrorResponse({ status: 429, headers: new HttpHeaders({ "Retry-After": "2" }) })));
    component.onSubmit();
    expect(component.retrySeconds()).toBe(2);
    tick(2000);
    expect(component.retrySeconds()).toBe(0);
  }));

  it("returns from the challenge and clears the code", () => {
    component.challengeToken.set("challenge");
    component.toggleRecovery();
    component.code.setValue("ABCDE-FGHIJ");
    component.back();
    expect(component.challengeToken()).toBeNull();
    expect(component.code.value).toBe("");
    expect(component.recoveryMode()).toBeFalse();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render the brand and login form in the shared shell', () => {
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-auth-shell .login-brand img')?.getAttribute('src')).toBe('assets/images/login.webp');
    expect(element.querySelector('app-auth-shell .login-brand .brand-name')?.textContent?.trim()).toBe('SuaOficina');
    expect(element.querySelector('app-auth-shell main.login-panel form.login-form')).not.toBeNull();
    const brand = element.querySelector<HTMLElement>('app-auth-shell .login-brand')!;
    expect(getComputedStyle(brand).display).toBe(window.matchMedia('(max-width: 600px)').matches ? 'none' : 'flex');
  });

  it('should identify login credentials for password managers', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('input#email')?.getAttribute('autocomplete')).toBe('username');
    expect(element.querySelector('input#password')?.getAttribute('autocomplete')).toBe('current-password');
    expect(element.querySelector('input#password')?.getAttribute('maxlength')).toBe('128');
    expect(element.querySelector('input#password')?.getAttribute('minlength')).toBeNull();
  });

  it('does not submit a login password above 128 characters', () => {
    component.credentials.password = 'a'.repeat(129);
    component.onSubmit();
    expect(authService.login).not.toHaveBeenCalled();
  });

  it('should initialize with empty credentials', () => {
    expect(component.credentials.email).toBe('');
    expect(component.credentials.password).toBe('');
  });

  it('should initialize with loading false and no error', () => {
    expect(component.loading()).toBeFalse();
    expect(component.error()).toBeNull();
  });

  it('should navigate to dashboard on successful login', () => {
    authService.login.and.returnValue(of({ token: 't', type: 'Bearer', expiresIn: 3600, mustChangePassword: false, user: { id: 1, name: 'Ana', email: 'ana@example.com', role: 'ADMIN', canReversePayments: false, active: true } }));

    component.credentials = { email: 'test@test.com', password: '123456' };
    component.onSubmit();

    expect(authService.login).toHaveBeenCalledWith({ email: 'test@test.com', password: '123456' });
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('redirects a temporary password session to the change screen', () => {
    authService.login.and.returnValue(of({ token: 't', type: 'Bearer', expiresIn: 3600, mustChangePassword: true, user: { id: 1, name: 'Ana', email: 'ana@example.com', role: 'ADMIN', canReversePayments: false, active: true } }));
    component.onSubmit();
    expect(router.navigate).toHaveBeenCalledWith(['/change-password']);
  });

  it('should set loading true during login', () => {
    authService.login.and.returnValue(of({ token: 't', type: 'Bearer', expiresIn: 3600, mustChangePassword: false, user: { id: 1, name: 'Ana', email: 'ana@example.com', role: 'ADMIN', canReversePayments: false, active: true } }));

    component.onSubmit();

    expect(authService.login).toHaveBeenCalled();
  });

  it('should set error on login failure', () => {
    authService.login.and.returnValue(throwError(() => ({ error: { message: 'Credenciais inválidas' } })));

    component.onSubmit();

    expect(component.loading()).toBeFalse();
    expect(component.error()).toBe('Credenciais inválidas');
  });

  it('should set default error message when no message in error', () => {
    authService.login.and.returnValue(throwError(() => ({ error: {} })));

    component.onSubmit();

    expect(component.error()).toBe('E-mail ou senha incorretos');
  });

  it('blocks submission for Retry-After and updates the alert', fakeAsync(() => {
    authService.login.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 429,
      headers: new HttpHeaders({ "Retry-After": "61" }),
      error: { message: "Muitas tentativas. Tente novamente em alguns minutos." },
    })));
    fixture.detectChanges();
    tick();
    component.onSubmit();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(button.disabled).toBeTrue();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain("Tente novamente em 2 minuto(s).");
    component.onSubmit();
    expect(authService.login).toHaveBeenCalledTimes(1);
    tick(1000);
    expect(component.alertMessage()).toContain("Tente novamente em 1 minuto(s).");
    tick(60000);
    fixture.detectChanges();
    expect(button.disabled).toBeFalse();
  }));

  it('shows the rate limit message without a Retry-After header', () => {
    authService.login.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 429, error: { message: "Muitas tentativas. Tente novamente em alguns minutos." },
    })));
    component.onSubmit();
    expect(component.alertMessage()).toBe("Muitas tentativas. Tente novamente em alguns minutos.");
    expect(component.retrySeconds()).toBe(0);
  });

  it('clears the countdown timer when destroyed', fakeAsync(() => {
    authService.login.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 429, headers: new HttpHeaders({ "Retry-After": "120" }),
    })));
    component.onSubmit();
    component.ngOnDestroy();
    tick(1000);
    expect(component.retrySeconds()).toBe(120);
  }));

  describe('field validation errors', () => {
    const validationError = (errors: Record<string, string>) =>
      new HttpErrorResponse({ status: 400, error: { message: 'Campos inválidos', errors } });

    const fieldMessages = (): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll('small.field-error'))
        .map((element) => (element as HTMLElement).textContent?.trim() ?? '');

    beforeEach(async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('should show each API message below its field', () => {
      authService.login.and.returnValue(throwError(() => validationError({
        email: 'E-mail inválido',
        password: 'Senha é obrigatória'
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(['E-mail inválido', 'Senha é obrigatória']);
      expect(component.error()).toBe('Campos inválidos');
      expect(component.loading()).toBeFalse();
    });

    it('should list in the banner the messages of fields without a control', () => {
      authService.login.and.returnValue(throwError(() => validationError({
        email: 'E-mail inválido',
        captcha: 'Captcha inválido'
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(['E-mail inválido']);
      expect(component.error()).toBe('Captcha inválido');
    });

    it('should clear the field message when the user edits the field', () => {
      authService.login.and.returnValue(throwError(() => validationError({ email: 'E-mail inválido' })));
      component.onSubmit();
      fixture.detectChanges();

      component['form']?.controls['email'].setValue('ana@example.com');
      fixture.detectChanges();

      expect(fieldMessages()).toEqual([]);
    });
  });

  it('should leave demo accounts unloaded outside demo mode', async () => {
    await component.ngOnInit();
    expect(component.demoAccounts()).toEqual([]);
  });

  it('should list the admin, operator and mechanic demo accounts', async () => {
    const previous = environment.demo;
    environment.demo = true;
    try {
      await component.ngOnInit();
    } finally {
      environment.demo = previous;
    }
    expect(component.demoAccounts().map((account) => account.label)).toEqual([
      'Administrador',
      'Operador',
      'Mecânico',
    ]);
  });

  it('should fill the credentials of the chosen demo account', () => {
    const mechanic = { label: 'Mecânico', email: 'mecanico@suaoficina.example', password: 'demo123' };

    component.useDemoAccount(mechanic);

    expect(component.credentials).toEqual({ email: 'mecanico@suaoficina.example', password: 'demo123' });
  });
});
