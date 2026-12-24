import { DOCUMENT } from "@angular/common";
import { Injectable, inject } from "@angular/core";

@Injectable({ providedIn: "root" })
export class PrintService {
  private readonly document = inject(DOCUMENT);

  print(): void {
    this.document.defaultView?.print();
  }
}
