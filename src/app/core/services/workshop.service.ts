import { Injectable, inject, signal } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable, of, tap } from "rxjs";
import { environment } from "@env/environment";
import { WorkshopSettings } from "@core/config/workshop";

@Injectable({ providedIn: "root" })
export class WorkshopService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/workshop`;
  private readonly cached = signal<WorkshopSettings | null>(null);
  readonly settings = this.cached.asReadonly();
  private generation = 0;

  get(): Observable<WorkshopSettings> {
    const cached = this.cached();
    if (cached) return of(cached);
    const generation = this.generation;
    return this.http.get<WorkshopSettings>(this.url).pipe(
      tap((settings) => {
        if (generation === this.generation) this.cached.set(settings);
      }),
    );
  }

  update(settings: WorkshopSettings): Observable<WorkshopSettings> {
    return this.http.put<WorkshopSettings>(this.url, settings).pipe(
      tap(() => {
        this.generation++;
        this.cached.set(null);
      }),
    );
  }
}

