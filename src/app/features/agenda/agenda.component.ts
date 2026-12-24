import { CommonModule } from "@angular/common";
import { Component, DestroyRef, OnInit, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { SkeletonModule } from "primeng/skeleton";
import { Subject, catchError, of, startWith, switchMap } from "rxjs";
import { AgendaResponse, AgendaService } from "@core/services/agenda.service";
import { ServiceOrderStatusTagComponent } from "@shared/components/service-order-status-tag/service-order-status-tag.component";
import { parseIsoDate, todayInBrasilia, toIsoDate } from "@shared/utils/revenue-period.util";

type AgendaView = "week" | "day";

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

@Component({
  selector: "app-agenda",
  standalone: true,
  imports: [CommonModule, RouterLink, ButtonModule, SkeletonModule, ServiceOrderStatusTagComponent],
  templateUrl: "./agenda.component.html",
  styleUrl: "./agenda.component.scss",
})
export class AgendaComponent implements OnInit {
  private readonly service = inject(AgendaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new Subject<void>();
  private readonly selected = signal(todayInBrasilia());

  readonly view = signal<AgendaView>("week");
  readonly today = signal(toIsoDate(todayInBrasilia()));
  readonly selectedDate = computed(() => toIsoDate(this.selected()));
  readonly period = computed(() => {
    const date = this.selected();
    const start = this.view() === "week" ? addDays(date, -((date.getDay() + 6) % 7)) : date;
    return { from: toIsoDate(start), to: toIsoDate(addDays(start, this.view() === "week" ? 6 : 0)) };
  });
  readonly data = signal<AgendaResponse | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly empty = computed(() => this.data()?.days.every(day => day.orders.length === 0));
  readonly skeletonDays = computed(() => this.view() === "week" ? Array.from({ length: 7 }, (_, index) => index) : [0]);

  ngOnInit(): void {
    this.requests.pipe(
      startWith(undefined),
      switchMap(() => {
        this.loading.set(true);
        this.error.set(false);
        this.data.set(null);
        const { from, to } = this.period();
        return this.service.find(from, to).pipe(
          catchError(() => {
            this.error.set(true);
            return of(null);
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(data => {
      this.data.set(data);
      this.loading.set(false);
    });
  }

  setView(view: AgendaView): void {
    if (view === this.view()) return;
    this.view.set(view);
    this.reload();
  }

  move(direction: number): void {
    this.selectDate(toIsoDate(addDays(this.selected(), direction * (this.view() === "week" ? 7 : 1))));
  }

  goToday(): void {
    this.today.set(toIsoDate(todayInBrasilia()));
    this.selectDate(toIsoDate(todayInBrasilia()));
  }

  selectDate(value: string): void {
    const date = parseIsoDate(value);
    if (!date) return;
    const previous = this.period().from;
    this.selected.set(date);
    if (previous !== this.period().from) this.reload();
  }

  reload(): void {
    this.today.set(toIsoDate(todayInBrasilia()));
    this.requests.next();
  }
}
