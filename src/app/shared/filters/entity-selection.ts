import { Signal, computed, signal } from "@angular/core";
import { Observable } from "rxjs";

export interface EntityOption<T = unknown> {
  id: number;
  label: string;
  data?: T;
}

export interface EntitySelectionConfig<T> {
  fetchById: (id: number) => Observable<T>;
  labelOf: (entity: T) => string;
}

export class EntitySelection<T extends { id?: number }> {
  private readonly option = signal<EntityOption<T> | null>(null);

  readonly selected: Signal<EntityOption<T> | null> = this.option.asReadonly();
  readonly label: Signal<string | null> = computed(() => this.option()?.label ?? null);
  readonly entity: Signal<T | null> = computed(() => this.option()?.data ?? null);

  constructor(private readonly config: EntitySelectionConfig<T>) {}

  toOption(entity: T): EntityOption<T> {
    return { id: entity.id as number, label: this.config.labelOf(entity), data: entity };
  }

  choose(option: EntityOption<T> | null): void {
    this.option.set(option);
  }

  sync(id: number | null): void {
    if (id === null) {
      this.option.set(null);
      return;
    }
    if (this.option()?.id === id) return;
    this.option.set({ id, label: `#${id}` });
    this.config.fetchById(id).subscribe({
      next: (entity) => {
        if (this.option()?.id === id) this.option.set(this.toOption(entity));
      },
      error: () => undefined,
    });
  }
}
