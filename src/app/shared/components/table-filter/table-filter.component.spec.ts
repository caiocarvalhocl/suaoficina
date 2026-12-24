import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { TableFilterComponent } from './table-filter.component';
import { FormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA, SimpleChange } from '@angular/core';

describe('TableFilterComponent', () => {
  let component: TableFilterComponent;
  let fixture: ComponentFixture<TableFilterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TableFilterComponent, FormsModule],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(TableFilterComponent<boolean>);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should have default placeholder', () => {
    expect(component.placeholder).toBe('Pesquisar...');
  });

  it('should show status by default', () => {
    expect(component.showStatus).toBeTrue();
  });

  it('should retain the overlay when there are no advanced filters', () => {
    fixture.detectChanges();
    const funnel = fixture.nativeElement.querySelector('.filter-button') as HTMLButtonElement;
    expect(funnel.getAttribute('aria-haspopup')).toBe('dialog');
    expect(fixture.nativeElement.querySelector('p-overlaypanel')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-filter-panel')).toBeNull();
  });

  it('should omit rows without projected filters in the inline panel', () => {
    component.advancedCount = 0;
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('.panel-body') as HTMLElement;
    expect(panel.querySelector('.situation-row')).not.toBeNull();
    expect(panel.querySelector('.entity-row')).toBeNull();
    expect(panel.querySelector('.date-row')).toBeNull();
  });

  it('should have status options', () => {
    expect(component.statusOptions.length).toBe(3);
  });

  it('should emit filter on search with debounce', fakeAsync(() => {
    spyOn(component.filterChange, 'emit');
    component.searchTerm = 'test';
    component.onSearchChange('test');
    tick(500);
    expect(component.filterChange.emit).toHaveBeenCalledWith({ search: 'test', active: null });
  }));

  it('should not emit before debounce', fakeAsync(() => {
    spyOn(component.filterChange, 'emit');
    component.onSearchChange('test');
    tick(200);
    expect(component.filterChange.emit).not.toHaveBeenCalled();
    tick(300);
    expect(component.filterChange.emit).toHaveBeenCalled();
  }));

  it('should emit filter immediately on emitFilter call', () => {
    spyOn(component.filterChange, 'emit');
    component.searchTerm = 'abc';
    component.selectedStatus = true;
    component.emitFilter();
    expect(component.filterChange.emit).toHaveBeenCalledWith({ search: 'abc', active: true });
  });

  it('should clear the status filter and emit', () => {
    spyOn(component.filterChange, 'emit');
    component.searchTerm = 'abc';
    component.selectedStatus = false;
    component.clearFilters();
    expect(component.selectedStatus).toBeNull();
    expect(component.filterChange.emit).toHaveBeenCalledWith({ search: 'abc', active: null });
  });

  describe('secondary filter', () => {
    const options = [
      { label: 'Todos', value: null },
      { label: 'Pagas', value: 'PAID' },
    ];

    beforeEach(() => {
      component.secondaryLabel = 'Pagamento';
      component.secondaryOptions = options;
    });

    it('should not emit the secondary value without options', () => {
      component.secondaryOptions = [];
      spyOn(component.filterChange, 'emit');
      component.emitFilter();
      expect(component.filterChange.emit).toHaveBeenCalledWith({ search: '', active: null });
    });

    it('should emit the secondary value with the options', () => {
      spyOn(component.filterChange, 'emit');
      component.selectedSecondary = 'PAID';
      component.emitFilter();
      expect(component.filterChange.emit).toHaveBeenCalledWith({
        search: '',
        active: null,
        secondary: 'PAID',
      });
    });

    it('should count the active filters', () => {
      expect(component.activeFilterCount).toBe(0);
      component.selectedSecondary = 'PAID';
      expect(component.activeFilterCount).toBe(1);
      component.selectedStatus = true;
      expect(component.activeFilterCount).toBe(2);
    });

    it('should ignore a stale secondary value without options', () => {
      component.selectedSecondary = 'PAID';
      component.secondaryOptions = [];
      expect(component.activeFilterCount).toBe(0);
    });

    it('should clear both filters and emit', () => {
      spyOn(component.filterChange, 'emit');
      component.selectedStatus = true;
      component.selectedSecondary = 'PAID';
      component.clearFilters();
      expect(component.selectedSecondary).toBeNull();
      expect(component.filterChange.emit).toHaveBeenCalledWith({
        search: '',
        active: null,
        secondary: null,
      });
    });

    it('should render the secondary dropdown in the filter panel', () => {
      fixture.detectChanges();
      const funnel = fixture.nativeElement.querySelector('.filter-button') as HTMLButtonElement;
      expect(funnel.getAttribute('aria-label')).toBe('Filtros');
      component.selectedSecondary = 'PAID';
      fixture.detectChanges();
      expect(funnel.getAttribute('aria-label')).toBe('Filtros (1 ativo)');
      component.selectedStatus = true;
      fixture.detectChanges();
      expect(funnel.getAttribute('aria-label')).toBe('Filtros (2 ativos)');
    });
  });

  describe('values driven from outside', () => {
    const change = (name: string, value: unknown): void => {
      (component as unknown as Record<string, unknown>)[name] = value;
      component.ngOnChanges({ [name]: new SimpleChange(null, value, false) });
    };

    it('should show the search, status and secondary values it receives', () => {
      change('searchValue', 'honda');
      change('statusValue', true);
      change('secondaryValue', 'PAID');
      expect(component.searchTerm).toBe('honda');
      expect(component.selectedStatus).toBeTrue();
      expect(component.selectedSecondary).toBe('PAID');
    });

    it('should not emit when it only receives values', fakeAsync(() => {
      spyOn(component.filterChange, 'emit');
      change('searchValue', 'honda');
      tick(600);
      expect(component.filterChange.emit).not.toHaveBeenCalled();
    }));

    it('should ignore the echo of the search it just emitted', () => {
      component.searchTerm = 'abc';
      component.emitFilter();
      component.searchTerm = 'abcd';
      change('searchValue', 'abc');
      expect(component.searchTerm).toBe('abcd');
    });

    it('should clear the search when the outside value is emptied', () => {
      component.searchTerm = 'abc';
      component.emitFilter();
      change('searchValue', '');
      expect(component.searchTerm).toBe('');
    });

    it('should emit again a search that was typed before and cleared from outside', fakeAsync(() => {
      spyOn(component.filterChange, 'emit');
      component.searchTerm = 'abc';
      component.emitFilter();
      change('searchValue', '');
      (component.filterChange.emit as jasmine.Spy).calls.reset();
      component.searchTerm = 'abc';
      component.onSearchChange('abc');
      tick(500);
      expect(component.filterChange.emit).toHaveBeenCalledWith({ search: 'abc', active: null });
    }));

    it('should not emit the same search twice', fakeAsync(() => {
      spyOn(component.filterChange, 'emit');
      component.searchTerm = 'abc';
      component.onSearchChange('abc');
      tick(500);
      component.onSearchChange('abc');
      tick(500);
      expect(component.filterChange.emit).toHaveBeenCalledTimes(1);
    }));
  });

  it('should unsubscribe on destroy', () => {
    expect(() => component.ngOnDestroy()).not.toThrow();
  });
});
