import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MyProfileComponent } from './my-profile.component';
import { UserService } from '../../../core/services/user.service';
import { AuthResponse, AuthService } from '../../../core/services/auth.service';
import { MessageService } from 'primeng/api';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { signal, NO_ERRORS_SCHEMA } from '@angular/core';

describe('MyProfileComponent', () => {
  let component: MyProfileComponent;
  let fixture: ComponentFixture<MyProfileComponent>;
  let userService: jasmine.SpyObj<UserService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let authServiceMock: { currentUser: jasmine.Spy; isAdmin: ReturnType<typeof signal<boolean>>; isAuthenticated: ReturnType<typeof signal<boolean>>; logout: jasmine.Spy; logoutLocally: jasmine.Spy; updateCurrentUser: jasmine.Spy };
  let router: jasmine.SpyObj<Router>;

  const mockUser = {
    id: 1, name: 'João Silva', email: 'joao@test.com', role: 'ADMIN' as const, canReversePayments: false, active: true,
  };

  const newSession: AuthResponse = {
    token: 'new-token',
    type: 'Bearer',
    expiresIn: 3600000,
    mustChangePassword: false,
    user: { ...mockUser },
  };

  beforeEach(async () => {
    userService = jasmine.createSpyObj('UserService', ['getMyProfile', 'updateMyProfile', 'changeMyPassword']);
    messageService = jasmine.createSpyObj('MessageService', ['add']);
    authServiceMock = {
      currentUser: jasmine.createSpy('currentUser').and.returnValue({ ...mockUser }),
      isAdmin: signal(true),
      isAuthenticated: signal(true),
      logout: jasmine.createSpy('logout'),
      logoutLocally: jasmine.createSpy('logoutLocally'),
      updateCurrentUser: jasmine.createSpy('updateCurrentUser'),
    };
    router = jasmine.createSpyObj('Router', ['navigate']);

    userService.getMyProfile.and.returnValue(of({ ...mockUser }));

    await TestBed.configureTestingModule({
      imports: [MyProfileComponent],
      providers: [
        { provide: UserService, useValue: userService },
        { provide: AuthService, useValue: authServiceMock },
        { provide: MessageService, useValue: messageService },
        { provide: Router, useValue: router },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
    .overrideComponent(MyProfileComponent, {
      set: {
        providers: [],
        template: '<div></div>'
      }
    })
    .compileComponents();

    fixture = TestBed.createComponent(MyProfileComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => expect(component).toBeTruthy());

  it('should load profile on init', () => {
    component.ngOnInit();
    expect(userService.getMyProfile).toHaveBeenCalled();
    expect(component.user.name).toBe('João Silva');
    expect(component.loading()).toBeFalse();
  });

  it('should handle profile load error', () => {
    userService.getMyProfile.and.returnValue(throwError(() => new Error('err')));
    component.ngOnInit();
    expect(component.loading()).toBeFalse();
    expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
  });

  describe('onSaveProfile', () => {
    beforeEach(() => component.ngOnInit());

    it('should warn if name or email empty', () => {
      component.user.name = '';
      component.onSaveProfile();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'warn' }));
    });

    it('should update profile', () => {
      const updatedUser = { ...mockUser, name: 'João Souza' };
      userService.updateMyProfile.and.returnValue(of(updatedUser));
      component.user = { name: updatedUser.name, email: 'joao@test.com', role: 'ADMIN', canReversePayments: false };
      component.onSaveProfile();
      expect(userService.updateMyProfile).toHaveBeenCalledWith({ name: updatedUser.name, email: 'joao@test.com' });
      expect(authServiceMock.updateCurrentUser).toHaveBeenCalledWith({ name: updatedUser.name, email: updatedUser.email });
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
      expect(component.savingProfile()).toBeFalse();
    });

    it('requires the current password when the email changes', () => {
      component.user.email = 'new@example.com';
      component.onSaveProfile();
      expect(component.emailPasswordError()).toBe('Informe a senha atual para alterar o e-mail');
      expect(userService.updateMyProfile).not.toHaveBeenCalled();
    });

    it('logs out locally after changing email successfully', () => {
      component.user.email = 'new@example.com';
      component.emailPassword = 'current-password';
      userService.updateMyProfile.and.returnValue(of({ ...mockUser, email: component.user.email }));
      component.onSaveProfile();
      expect(userService.updateMyProfile).toHaveBeenCalledWith({
        name: mockUser.name, email: 'new@example.com', currentPassword: 'current-password',
      });
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'E-mail alterado. Entre novamente.' }));
      expect(authServiceMock.logoutLocally).toHaveBeenCalledTimes(1);
      expect(authServiceMock.logout).not.toHaveBeenCalled();
    });

    for (const message of ['Informe a senha atual para alterar o e-mail', 'Senha atual incorreta']) {
      it('displays the API password error on the email password field: ' + message, () => {
        component.user.email = 'new@example.com';
        component.emailPassword = 'wrong';
        userService.updateMyProfile.and.returnValue(throwError(() => ({ status: 400, error: { message } })));
        component.onSaveProfile();
        expect(component.emailPasswordError()).toBe(message);
        expect(component.savingProfile()).toBeFalse();
        expect(authServiceMock.logoutLocally).not.toHaveBeenCalled();
      });
    }

    it('should handle update error', () => {
      userService.updateMyProfile.and.returnValue(throwError(() => ({ error: { message: 'Email duplicado' } })));
      component.user = { name: 'João Silva', email: 'joao@test.com', role: 'ADMIN', canReversePayments: false };
      component.onSaveProfile();
      expect(component.savingProfile()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });
  });

  describe('onChangePassword', () => {
    beforeEach(() => component.ngOnInit());

    it('should warn if fields empty', () => {
      component.onChangePassword();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'warn' }));
    });

    it('should warn if password too short', () => {
      component.currentPassword = 'old';
      component.newPassword = '123';
      component.confirmPassword = '123';
      component.onChangePassword();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'A nova senha deve ter entre 10 e 72 caracteres' }));
    });

    it('should warn if passwords do not match', () => {
      component.currentPassword = 'old123';
      component.newPassword = 'new-password-123';
      component.confirmPassword = 'different';
      component.onChangePassword();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'A nova senha e a confirmação não coincidem' }));
    });

    it('rejects a password exceeding the UTF-8 limit', () => {
      component.currentPassword = 'old-password';
      component.newPassword = 'é'.repeat(40);
      component.confirmPassword = component.newPassword;
      component.onChangePassword();
      expect(userService.changeMyPassword).not.toHaveBeenCalled();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: "A nova senha deve ter no máximo 72 bytes" }));
    });

    it('should change password successfully', () => {
      userService.changeMyPassword.and.returnValue(of(newSession));
      component.currentPassword = 'old123';
      component.newPassword = 'new-password-123';
      component.confirmPassword = 'new-password-123';
      component.onChangePassword();
      expect(userService.changeMyPassword).toHaveBeenCalledWith({ currentPassword: 'old123', newPassword: 'new-password-123' });
      expect(component.currentPassword).toBe('');
      expect(component.newPassword).toBe('');
      expect(component.confirmPassword).toBe('');
      expect(component.savingPassword()).toBeFalse();
    });

    it('should confirm the change with a toast and keep the user logged in', () => {
      userService.changeMyPassword.and.returnValue(of(newSession));
      component.currentPassword = 'old123';
      component.newPassword = 'new-password-123';
      component.confirmPassword = 'new-password-123';
      component.onChangePassword();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: 'success',
        detail: 'Senha alterada com sucesso',
      }));
      expect(authServiceMock.logout).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not call the API when the validations fail', () => {
      component.currentPassword = 'old123';
      component.newPassword = 'new-password-123';
      component.confirmPassword = 'different';
      component.onChangePassword();
      expect(userService.changeMyPassword).not.toHaveBeenCalled();
    });

    it('should handle change password error', () => {
      userService.changeMyPassword.and.returnValue(throwError(() => ({ error: { message: 'Senha atual incorreta' } })));
      component.currentPassword = 'wrong';
      component.newPassword = 'new-password-123';
      component.confirmPassword = 'new-password-123';
      component.onChangePassword();
      expect(component.savingPassword()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
      expect(authServiceMock.logout).not.toHaveBeenCalled();
      expect(component.currentPassword).toBe('wrong');
    });
  });

  describe('helper methods', () => {
    it('should return correct role label', () => {
      expect(component.getRoleLabel('ADMIN')).toBe('Administrador');
      expect(component.getRoleLabel('OPERADOR')).toBe('Operador');
      expect(component.getRoleLabel('MECANICO')).toBe('Mecânico');
    });

    it('should return correct role severity', () => {
      expect(component.getRoleSeverity('ADMIN')).toBe('danger');
      expect(component.getRoleSeverity('OPERADOR')).toBe('info');
      expect(component.getRoleSeverity('MECANICO')).toBe('warning');
    });

    it('should return initials for single name', () => {
      component.user = { name: 'João', email: '', role: 'OPERADOR', canReversePayments: false };
      expect(component.getUserInitials()).toBe('JO');
    });

    it('should return initials for full name', () => {
      component.user = { name: 'João Silva', email: '', role: 'OPERADOR', canReversePayments: false };
      expect(component.getUserInitials()).toBe('JS');
    });
  });
});

describe('MyProfileComponent credential autocomplete', () => {
  it('identifies the current and new password inputs and email', async () => {
    const user = { id: 1, name: 'Ana', email: 'ana@example.com', role: 'MECANICO' as const, canReversePayments: false, active: true, commissionPercent: 15 };
    await TestBed.configureTestingModule({
      imports: [MyProfileComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        MessageService,
        { provide: UserService, useValue: { getMyProfile: () => of(user) } },
        { provide: AuthService, useValue: { currentUser: signal(user) } }
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(MyProfileComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).not.toContain("Sua comissão");
    expect(element.querySelector('input#email')?.getAttribute('autocomplete')).toBe('email');
    expect(element.querySelector('input#currentPassword')?.getAttribute('autocomplete')).toBe('current-password');
    expect(element.querySelector('input#newPassword')?.getAttribute('autocomplete')).toBe('new-password');
    expect(element.querySelector('input#confirmPassword')?.getAttribute('autocomplete')).toBe('new-password');
    expect(element.querySelector('input#emailPassword')).toBeNull();
    fixture.componentInstance.user.email = 'different@example.com';
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('input#emailPassword')?.getAttribute('autocomplete')).toBe('current-password');
    expect(element.textContent).toContain('Informe sua senha atual para alterar o e-mail.');
  });
});
