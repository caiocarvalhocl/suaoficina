import { Component, DestroyRef, Input, OnInit, inject } from "@angular/core";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { AutoCompleteModule, AutoCompleteSelectEvent } from "primeng/autocomplete";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Observable, map, of } from "rxjs";
import { FiscalService, Municipality } from "@core/services/fiscal.service";
import { RemoteLookup } from "@shared/utils/remote-lookup";
import { FormFieldComponent } from "../form-field/form-field.component";

@Component({
  selector: "app-municipality-lookup",
  standalone: true,
  imports: [ReactiveFormsModule, AutoCompleteModule, FormFieldComponent],
  template: `
    <app-form-field label="Município" inputId="municipality" colClass="col-12 p-0">
      <p-autoComplete inputId="municipality" [formControl]="selection"
        [suggestions]="lookup.suggestions()" field="name" [forceSelection]="true"
        [placeholder]="state.value ? 'Selecione o município' : 'Selecione a UF'" styleClass="w-full"
        [disabled]="!state.value || state.disabled" (completeMethod)="lookup.search($event.query)"
        (onSelect)="select($event)" (onClear)="clear()"></p-autoComplete>
      @if (code.value) {
        <small class="text-muted">Código IBGE: {{ code.value }}</small>
      }
    </app-form-field>
  `,
})
export class MunicipalityLookupComponent implements OnInit {
  @Input({ required: true }) state!: FormControl<string | null> | FormControl<string>;
  @Input({ required: true }) city!: FormControl<string | null> | FormControl<string>;
  @Input({ required: true }) code!: FormControl<string | null>;

  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(FiscalService);
  readonly selection = new FormControl<Municipality | null>(null);
  readonly lookup = new RemoteLookup<Municipality>(term =>
    this.state.value ? this.service.municipalities(this.state.value, term).pipe(
      map(items => items.filter(item => item.state === this.state.value))) : of([]));

  ngOnInit(): void {
    this.syncSelection();
    const stateChanges: Observable<string | null> = this.state.valueChanges;
    stateChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.selection.reset();
      this.lookup.suggestions.set([]);
    });
    this.code.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.syncSelection());
  }

  private syncSelection(): void {
    const code = this.code.value;
    const name = this.city.value;
    const state = this.state.value;
    this.selection.setValue(code && name && state ? { code, name, state } : null, { emitEvent: false });
  }

  select(event: AutoCompleteSelectEvent): void {
    const item = event.value as Municipality;
    if (item.state !== this.state.value) {
      this.selection.reset();
      return;
    }
    this.city.setValue(item.name);
    this.code.setValue(item.code);
  }

  clear(): void {
    this.city.setValue("");
    this.code.setValue(null);
  }
}
