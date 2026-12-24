import { provideHttpClient } from "@angular/common/http";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ClientFormComponent } from './client-form.component';
import { ClientService, Client } from '../../../core/services/client.service';
import { MessageService } from 'primeng/api';
import { ActivatedRoute, Router } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

describe('ClientFormComponent', () => {
  let component: ClientFormComponent;
  let fixture: ComponentFixture<ClientFormComponent>;
  let clientService: jasmine.SpyObj<ClientService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let router: jasmine.SpyObj<Router>;

  function setup(paramMap: { get: (key: string) => string | null } = { get: () => null }) {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { snapshot: { paramMap } }
    });
    fixture = TestBed.createComponent(ClientFormComponent);
    component = fixture.componentInstance;
  }

  beforeEach(async () => {
    clientService = jasmine.createSpyObj('ClientService', ['findById', 'create', 'update']);
    messageService = jasmine.createSpyObj('MessageService', ['add']);
    router = jasmine.createSpyObj('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [ClientFormComponent],
      providers: [
        provideHttpClient(),
        provideNoopAnimations(),
        { provide: ClientService, useValue: clientService },
        { provide: MessageService, useValue: messageService },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
    .overrideComponent(ClientFormComponent, {
      set: { providers: [] }
    })
    .compileComponents();
  });

  describe('create mode', () => {
    beforeEach(() => setup());

    it('validates fiscal formats and clears municipality on UF change', () => {
      component.form.patchValue({ state: 'RS', city: 'Porto Alegre', cityCode: '4314902', stateRegistration: '123' });
      expect(component.form.controls.cityCode.value).toBe('4314902');
      component.form.controls.state.setValue('SP');
      expect(component.form.controls.cityCode.value).toBeNull();
      expect(component.form.controls.city.value).toBe('');
      component.form.controls.stateRegistration.setValue('invalid');
      expect(component.form.controls.stateRegistration.invalid).toBeTrue();
      component.form.controls.stateRegistration.setValue('ISENTO');
      expect(component.form.controls.stateRegistration.valid).toBeTrue();
    });

    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('should not be editing', () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeFalse();
    });

    it('should create client on submit', fakeAsync(() => {
      clientService.create.and.returnValue(of({ id: 1, name: 'João' }));
      component.form.controls.name.setValue('João');
      component.onSubmit();

      expect(clientService.create).toHaveBeenCalledWith(jasmine.objectContaining({ emailNotifications: true }));
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
      tick(1500);
      expect(router.navigate).toHaveBeenCalledWith(['/clients']);
    }));

    it('should handle create error', fakeAsync(() => {
      clientService.create.and.returnValue(throwError(() => ({ error: { message: 'CPF duplicado' } })));
      component.form.controls.name.setValue('João');
      component.onSubmit();
      tick();
      expect(component.saving()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    }));
  });

  describe('edit mode', () => {
    const mockClient: Client = { id: 1, name: 'João', documentNumber: '123.456.789-00', phone: '', email: '', address: '', city: '', state: '', zipCode: '', notes: '' };

    beforeEach(() => {
      clientService.findById.and.returnValue(of(mockClient));
      setup({ get: (key: string) => key === 'id' ? '1' : null });
    });

    it('should be editing', () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeTrue();
    });

    it('should load client', () => {
      component.ngOnInit();
      expect(clientService.findById).toHaveBeenCalledWith(1);
      expect(component.client.name).toBe('João');
    });

    it('should handle load error', () => {
      clientService.findById.and.returnValue(throwError(() => new Error('not found')));
      component.ngOnInit();
      expect(router.navigate).toHaveBeenCalledWith(['/clients']);
    });

    it('should update client with unchanged invalid document', fakeAsync(() => {
      clientService.update.and.returnValue(of(mockClient));
      component.ngOnInit();
      component.form.controls.emailNotifications.setValue(false);
      component.form.controls.name.setValue('João');
      expect(component.form.valid).toBeTrue();
      component.onSubmit();
      expect(clientService.update).toHaveBeenCalledWith(1, jasmine.objectContaining({ name: 'João', emailNotifications: false }));
      tick(1500);
      expect(router.navigate).toHaveBeenCalledWith(['/clients']);
    }));

    it('blocks edits with a changed invalid document', () => {
      component.ngOnInit();
      component.form.controls.documentNumber.setValue('12345678901');
      component.onSubmit();
      expect(component.form.invalid).toBeTrue();
      expect(clientService.update).not.toHaveBeenCalled();
    });
  });

  describe('document validation', () => {
    beforeEach(() => {
      setup();
      component.form.controls.name.setValue('Ana');
    });

    it('blocks a new client with invalid check digits', () => {
      component.form.controls.documentNumber.setValue('529.982.247-26');
      component.onSubmit();
      expect(component.form.controls.documentNumber.hasError('documentInvalid')).toBeTrue();
      expect(clientService.create).not.toHaveBeenCalled();
    });

    it('validates the selected document type', () => {
      component.form.controls.documentNumber.setValue('11222333000181');
      expect(component.form.invalid).toBeTrue();
      component.documentType.setValue('CNPJ');
      expect(component.form.valid).toBeTrue();
      component.form.controls.documentNumber.setValue('11222333000182');
      expect(component.form.invalid).toBeTrue();
    });

    it('formats typed documents', () => {
      const input = document.createElement('input');
      input.value = '52998224725';
      component.formatDocumentInput({ target: input } as unknown as Event);
      expect(component.form.controls.documentNumber.value).toBe('529.982.247-25');
      input.value = '123ABC';
      component.formatDocumentInput({ target: input } as unknown as Event);
      expect(input.value).toBe('12.3AB.C');
      component.documentType.setValue('CNPJ');
      input.value = '12abc34501de35';
      component.formatDocumentInput({ target: input } as unknown as Event);
      expect(input.value).toBe('12.ABC.345/01DE-35');
      expect(component.form.valid).toBeTrue();
      input.value = '12abc34501de3a';
      component.formatDocumentInput({ target: input } as unknown as Event);
      expect(component.form.invalid).toBeTrue();
    });
  });

  describe('field validation errors', () => {
    const validationError = (errors: Record<string, string>) =>
      new HttpErrorResponse({ status: 400, error: { message: 'Campos inválidos', errors } });

    const fieldMessages = (): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll('small.text-red-500'))
        .map((element) => (element as HTMLElement).textContent?.trim() ?? '');

    beforeEach(async () => {
      Object.assign(messageService, { messageObserver: NEVER, clearObserver: NEVER });
      setup();
      fixture.detectChanges();
      await fixture.whenStable();
      component.form.controls.name.setValue('Ana');
    });

    it('shows the invalid document message and disables saving', () => {
      component.form.controls.documentNumber.setValue('52998224726');
      component.form.controls.documentNumber.markAsTouched();
      fixture.detectChanges();
      expect(fieldMessages()).toContain('CPF ou CNPJ inválido');
      expect((fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBeTrue();
    });

    it('should show each API message below its field', () => {
      clientService.create.and.returnValue(throwError(() => validationError({
        name: 'Nome é obrigatório',
        email: 'E-mail inválido'
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(['Nome é obrigatório', 'E-mail inválido']);
      expect(component.saving()).toBeFalse();
    });

    it('should keep the generic message in the toast when every field has a control', () => {
      clientService.create.and.returnValue(throwError(() => validationError({ name: 'Nome é obrigatório' })));

      component.onSubmit();

      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: 'error',
        detail: 'Campos inválidos'
      }));
    });

    it('should list in the toast the messages of fields without a control', () => {
      clientService.create.and.returnValue(throwError(() => validationError({
        name: 'Nome é obrigatório',
        unknownField: 'Campo desconhecido inválido'
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(['Nome é obrigatório']);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        detail: 'Campo desconhecido inválido'
      }));
    });

    it('should keep the generic message when the response has no errors map', () => {
      clientService.create.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 400,
        error: { message: 'CPF duplicado' }
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual([]);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'CPF duplicado' }));
    });
  });
});
