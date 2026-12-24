import { Component, OnInit, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { TableModule } from "primeng/table";
import { TagModule } from "primeng/tag";
import { finalize } from "rxjs";
import { FiscalReadiness, FiscalService } from "@core/services/fiscal.service";

@Component({
  selector: "app-fiscal-readiness",
  standalone: true,
  imports: [RouterLink, ButtonModule, TableModule, TagModule],
  templateUrl: "./fiscal-readiness.component.html",
  styleUrls: ["./fiscal-readiness.component.scss"],
})
export class FiscalReadinessComponent implements OnInit {
  private readonly service = inject(FiscalService);
  readonly data = signal<FiscalReadiness | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service.readiness().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: data => this.data.set(data),
      error: () => this.failed.set(true),
    });
  }
}
