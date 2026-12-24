import { Component, DestroyRef, inject, input, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Observable, finalize } from "rxjs";
import { ButtonModule } from "primeng/button";
import { ExportProgress } from "@core/services/export.service";

@Component({
  selector: "app-export-button",
  standalone: true,
  imports: [ButtonModule],
  template: `
    <button pButton type="button" class="p-button-secondary p-button-outlined"
      icon="pi pi-download" label="Exportar CSV" [loading]="busy()" [disabled]="disabled() || busy()"
      (click)="start()"></button>
    <span role="status" [class.p-sr-only]="!message()">{{ message() }}</span>
  `,
  styles: [":host { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; }"],
})
export class ExportButtonComponent {
  readonly request = input.required<() => Observable<ExportProgress>>();
  readonly disabled = input(false);
  readonly busy = signal(false);
  readonly message = signal("");
  private readonly destroyRef = inject(DestroyRef);

  start(): void {
    if (this.busy() || this.disabled()) return;
    this.busy.set(true);
    this.message.set("Exportando...");
    this.request()().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: progress => this.message.set(progress.done ? progress.warning : `${progress.count} linhas exportadas...`),
      error: () => this.message.set("Não foi possível exportar os dados."),
    });
  }
}
