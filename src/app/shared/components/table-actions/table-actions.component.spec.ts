import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TableActionsComponent } from './table-actions.component';
import { NO_ERRORS_SCHEMA } from '@angular/core';

describe('TableActionsComponent', () => {
  let component: TableActionsComponent;
  let fixture: ComponentFixture<TableActionsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TableActionsComponent],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(TableActionsComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('actionIcon', () => {
    it('should return trash icon when isActive is undefined', () => {
      component.isActive = undefined;
      expect(component.actionIcon).toBe('pi pi-trash');
    });

    it('should return ban icon when active', () => {
      component.isActive = true;
      expect(component.actionIcon).toBe('pi pi-ban');
    });

    it('should return check icon when inactive', () => {
      component.isActive = false;
      expect(component.actionIcon).toBe('pi pi-check-circle');
    });
  });

  describe('actionClass', () => {
    it('should contain btn-danger for undefined (delete)', () => {
      component.isActive = undefined;
      expect(component.actionClass).toContain('btn-danger');
    });

    it('should contain btn-danger for active (deactivate)', () => {
      component.isActive = true;
      expect(component.actionClass).toContain('btn-danger');
    });

    it('should contain btn-success for inactive (activate)', () => {
      component.isActive = false;
      expect(component.actionClass).toContain('btn-success');
    });
  });

  describe('actionTooltip', () => {
    it('should return Excluir when undefined', () => {
      component.isActive = undefined;
      expect(component.actionTooltip).toBe('Excluir');
    });

    it('should return Desativar when active', () => {
      component.isActive = true;
      expect(component.actionTooltip).toBe('Desativar');
    });

    it('should return Ativar when inactive', () => {
      component.isActive = false;
      expect(component.actionTooltip).toBe('Ativar');
    });
  });

  it('should emit action', () => {
    spyOn(component.action, 'emit');
    component.emitAction();
    expect(component.action.emit).toHaveBeenCalled();
  });

  it('should have default editTooltip', () => {
    expect(component.editTooltip).toBe('Editar');
  });

  describe('rendering', () => {
    const buttons = (): HTMLElement[] =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));

    it('should render the action button by default', () => {
      component.isActive = true;
      fixture.detectChanges();
      expect(buttons().length).toBe(1);
    });

    it('should hide the action button when showAction is false', () => {
      component.isActive = true;
      component.showAction = false;
      fixture.detectChanges();
      expect(buttons().length).toBe(0);
    });
  });

  it("renders and emits the optional delete action", () => {
    component.isActive = true;
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.querySelector('button[aria-label="Excluir"]')).toBeNull();
    component.showDelete = true;
    spyOn(component.delete, "emit");
    fixture.detectChanges();
    const button = view.querySelector<HTMLButtonElement>('button[aria-label="Excluir"]')!;
    expect(button.classList.contains("btn-danger")).toBeTrue();
    expect(button.querySelector(".pi-trash")).not.toBeNull();
    button.click();
    expect(component.delete.emit).toHaveBeenCalledTimes(1);
    component.deleteDisabled = true;
    fixture.detectChanges();
    expect(button.disabled).toBeTrue();
    button.click();
    expect(component.delete.emit).toHaveBeenCalledTimes(1);
  });

});
