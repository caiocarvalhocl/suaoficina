import { Directive, ElementRef, afterNextRender, inject } from "@angular/core";

@Directive({
  selector: "[appFocusOnCreate]",
  standalone: true,
})
export class FocusOnCreateDirective {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => host.nativeElement.focus());
  }
}
