import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { VehicleFormComponent } from './vehicle-form.component';
import { VehicleService } from '../../../core/services/vehicle.service';
import { ClientService } from '../../../core/services/client.service';
import { MessageService } from 'primeng/api';
import { ActivatedRoute, Router } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

describe('VehicleFormComponent', () => {
  let component: VehicleFormComponent;
  let fixture: ComponentFixture<VehicleFormComponent>;
  let vehicleService: jasmine.SpyObj<VehicleService>;
  let clientService: jasmine.SpyObj<ClientService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let router: jasmine.SpyObj<Router>;

  const mockClients = [{ id: 1, name: 'João' }, { id: 2, name: 'Maria' }];

  function setup(paramId: string | null = null) {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { snapshot: { paramMap: { get: () => paramId } } }
    });
    fixture = TestBed.createComponent(VehicleFormComponent);
    component = fixture.componentInstance;
  }

  beforeEach(async () => {
    vehicleService = jasmine.createSpyObj('VehicleService', ['findById', 'create', 'update']);
    clientService = jasmine.createSpyObj('ClientService', ['search', 'findById']);
    messageService = jasmine.createSpyObj('MessageService', ['add']);
    router = jasmine.createSpyObj('Router', ['navigate']);

    clientService.search.and.returnValue(of(mockClients));
    clientService.findById.and.returnValue(of(mockClients[0]));

    await TestBed.configureTestingModule({
      imports: [VehicleFormComponent],
      providers: [
        { provide: VehicleService, useValue: vehicleService },
        { provide: ClientService, useValue: clientService },
        { provide: MessageService, useValue: messageService },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
    .overrideComponent(VehicleFormComponent, { set: { providers: [] } })
    .compileComponents();
  });

  describe('create mode', () => {
    beforeEach(() => setup());

    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('should not be editing', () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeFalse();
    });

    it('should not load any client on init', () => {
      component.ngOnInit();
      expect(clientService.search).not.toHaveBeenCalled();
      expect(clientService.findById).not.toHaveBeenCalled();
      expect(component.selectedClient).toBeNull();
    });

    it('should warn if no client selected on submit', () => {
      component.vehicle.clientId = 0;
      component.onSubmit();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should create vehicle on submit', fakeAsync(() => {
      vehicleService.create.and.returnValue(of({ id: 1, clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160' }));
      component.vehicle = { clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160', year: '2023', color: '', chassisNumber: '', notes: '' };
      component.onSubmit();

      expect(vehicleService.create).toHaveBeenCalled();
      tick(1500);
      expect(router.navigate).toHaveBeenCalledWith(['/vehicles']);
    }));

    it('should handle create error', fakeAsync(() => {
      vehicleService.create.and.returnValue(throwError(() => ({ error: { message: 'Placa duplicada' } })));
      component.vehicle = { clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160', year: '', color: '', chassisNumber: '', notes: '' };
      component.onSubmit();
      tick();
      expect(component.saving()).toBeFalse();
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    }));
  });

  describe('edit mode', () => {
    const mockVehicle = { id: 1, clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160', year: '2023', color: 'Vermelha', chassisNumber: '', notes: '' };

    beforeEach(() => {
      vehicleService.findById.and.returnValue(of(mockVehicle));
      setup('1');
    });

    it('should be editing', () => {
      component.ngOnInit();
      expect(component.isEditing()).toBeTrue();
    });

    it('should load vehicle', () => {
      component.ngOnInit();
      expect(vehicleService.findById).toHaveBeenCalledWith(1);
      expect(component.vehicle.licensePlate).toBe('ABC-1234');
    });

    it('should handle load error', () => {
      vehicleService.findById.and.returnValue(throwError(() => new Error('not found')));
      component.ngOnInit();
      expect(router.navigate).toHaveBeenCalledWith(['/vehicles']);
    });

    it('should show the vehicle client fetched by id, wherever it is in the client list', () => {
      vehicleService.findById.and.returnValue(of({ ...mockVehicle, clientId: 150 }));
      clientService.findById.and.returnValue(of({ id: 150, name: 'Zélia' }));

      component.ngOnInit();

      expect(clientService.findById).toHaveBeenCalledWith(150);
      expect(component.selectedClient?.name).toBe('Zélia');
      expect(clientService.search).not.toHaveBeenCalled();
    });

    it('should update vehicle on submit', fakeAsync(() => {
      vehicleService.update.and.returnValue(of(mockVehicle));
      component.ngOnInit();
      component.onSubmit();
      expect(vehicleService.update).toHaveBeenCalledWith(1, jasmine.objectContaining({ licensePlate: 'ABC-1234' }));
      tick(1500);
      expect(router.navigate).toHaveBeenCalledWith(['/vehicles']);
    }));
  });

  describe('searchClients', () => {
    beforeEach(() => setup());

    it('should search the API with the typed text after the debounce', fakeAsync(() => {
      component.searchClients({ query: 'jo' });
      expect(clientService.search).not.toHaveBeenCalled();

      tick(300);

      expect(clientService.search).toHaveBeenCalledOnceWith('jo');
      expect(component.clientLookup.suggestions()).toEqual(mockClients);
    }));

    it('should search only once while the user keeps typing', fakeAsync(() => {
      component.searchClients({ query: 'j' });
      tick(100);
      component.searchClients({ query: 'jo' });
      tick(300);

      expect(clientService.search).toHaveBeenCalledOnceWith('jo');
    }));
  });

  describe('onClientSelect', () => {
    beforeEach(() => setup());

    it('should set clientId on select', () => {
      component.onClientSelect({ value: { id: 2, name: 'Maria' } });
      expect(component.vehicle.clientId).toBe(2);
    });
  });

  describe('onLicensePlateChange', () => {
    beforeEach(() => setup());

    it('should normalize to uppercase', () => {
      component.onLicensePlateChange('abc-1234');
      expect(component.vehicle.licensePlate).toBe('ABC-1234');
    });

    it('should accept the Mercosul format', () => {
      component.onLicensePlateChange('abc1d23');
      expect(component.vehicle.licensePlate).toBe('ABC1D23');
    });

    it('should strip whitespace', () => {
      component.onLicensePlateChange(' abc 1234 ');
      expect(component.vehicle.licensePlate).toBe('ABC1234');
    });
  });

  describe('revision intervals', () => {
    const intervalInput = (id: string): HTMLInputElement =>
      fixture.nativeElement.querySelector(`input#${id}`) as HTMLInputElement;

    const labelsText = (): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll('label'))
        .map((element) => (element as HTMLElement).textContent?.trim() ?? '');

    const type = async (id: string, value: string): Promise<void> => {
      const input = intervalInput(id);
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      await fixture.whenStable();
    };

    beforeEach(async () => {
      Object.assign(messageService, { messageObserver: NEVER, clearObserver: NEVER });
    });

    it('should show both optional fields with Portuguese labels, empty by default', async () => {
      setup();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(labelsText()).toContain('Revisar a cada (meses)');
      expect(labelsText()).toContain('Revisar a cada (km)');
      expect(intervalInput('revisionIntervalMonths').value).toBe('');
      expect(intervalInput('revisionIntervalKm').value).toBe('');
      expect(component.vehicle.revisionIntervalMonths).toBeNull();
      expect(component.vehicle.revisionIntervalKm).toBeNull();
    });

    it('should not require the intervals to enable saving', async () => {
      setup();
      fixture.detectChanges();
      await fixture.whenStable();

      const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
      const requiredControls = Array.from(form.querySelectorAll('[required]'));

      expect(requiredControls.some((element) => element.id.startsWith('revisionInterval'))).toBeFalse();
    });

    it('should send the typed intervals when creating', async () => {
      vehicleService.create.and.returnValue(of({ id: 1, clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160' }));
      setup();
      component.vehicle.clientId = 1;
      fixture.detectChanges();
      await fixture.whenStable();

      await type('revisionIntervalMonths', '6');
      await type('revisionIntervalKm', '3000');
      component.onSubmit();

      expect(vehicleService.create).toHaveBeenCalledWith(jasmine.objectContaining({
        revisionIntervalMonths: 6,
        revisionIntervalKm: 3000
      }));
    });

    it('should show the intervals of the vehicle being edited', async () => {
      vehicleService.findById.and.returnValue(of({
        id: 1, clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160',
        revisionIntervalMonths: 12, revisionIntervalKm: 5000
      }));
      setup('1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(intervalInput('revisionIntervalMonths').value).toBe('12');
      expect(intervalInput('revisionIntervalKm').value).toBe('5.000');
    });

    it('should send null when an interval is cleared while editing', async () => {
      vehicleService.findById.and.returnValue(of({
        id: 1, clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160',
        revisionIntervalMonths: 12, revisionIntervalKm: 5000
      }));
      vehicleService.update.and.returnValue(of({ id: 1, clientId: 1, licensePlate: 'ABC-1234', brand: 'Honda', model: 'CG 160' }));
      setup('1');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      await type('revisionIntervalMonths', '');
      component.onSubmit();

      const sent = vehicleService.update.calls.mostRecent().args[1];
      expect(sent.revisionIntervalMonths).toBeNull();
      expect(sent.revisionIntervalKm).toBe(5000);
    });

    it('should show the API messages below each interval field', async () => {
      vehicleService.create.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 400,
        error: {
          message: 'Campos inválidos',
          errors: {
            revisionIntervalMonths: 'O intervalo de revisão em meses deve ser maior que zero',
            revisionIntervalKm: 'O intervalo de revisão em quilômetros deve ser maior que zero'
          }
        }
      })));
      setup();
      component.vehicle.clientId = 1;
      fixture.detectChanges();
      await fixture.whenStable();

      component.onSubmit();
      fixture.detectChanges();

      const messages = Array.from(fixture.nativeElement.querySelectorAll('small.text-red-500'))
        .map((element) => (element as HTMLElement).textContent?.trim());
      expect(messages).toEqual([
        'O intervalo de revisão em meses deve ser maior que zero',
        'O intervalo de revisão em quilômetros deve ser maior que zero'
      ]);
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
      component.vehicle.clientId = 1;
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('should show the client message below the client field', () => {
      vehicleService.create.and.returnValue(throwError(() => validationError({
        clientId: 'Cliente é obrigatório'
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(['Cliente é obrigatório']);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Campos inválidos' }));
    });

    it('should show each API message below its field', () => {
      vehicleService.create.and.returnValue(throwError(() => validationError({
        licensePlate: 'Formato de placa inválido. Use ABC-1234 ou ABC1D23',
        brand: 'Marca é obrigatória'
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(['Formato de placa inválido. Use ABC-1234 ou ABC1D23', 'Marca é obrigatória']);
      expect(component.saving()).toBeFalse();
    });

    it('should keep the generic message in the toast when every field has a control', () => {
      vehicleService.create.and.returnValue(throwError(() => validationError({ brand: 'Marca é obrigatória' })));

      component.onSubmit();

      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: 'error',
        detail: 'Campos inválidos'
      }));
    });

    it('should list in the toast the messages of fields without a control', () => {
      vehicleService.create.and.returnValue(throwError(() => validationError({
        brand: 'Marca é obrigatória',
        unknownField: 'Campo desconhecido inválido'
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual(['Marca é obrigatória']);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({
        detail: 'Campo desconhecido inválido'
      }));
    });

    it('should keep the generic message when the response has no errors map', () => {
      vehicleService.create.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 400,
        error: { message: 'Placa já cadastrada' }
      })));

      component.onSubmit();
      fixture.detectChanges();

      expect(fieldMessages()).toEqual([]);
      expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Placa já cadastrada' }));
    });
  });
});
