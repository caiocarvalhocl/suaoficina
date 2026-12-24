import { ApplicationRef, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FocusOnCreateDirective } from "./focus-on-create.directive";

@Component({
  standalone: true,
  imports: [FocusOnCreateDirective],
  template: `
    <input id="always" />
    @if (visible) {
      <input id="late" appFocusOnCreate />
    }
  `,
})
class HostComponent {
  visible = false;
}

describe("FocusOnCreateDirective", () => {
  it("should focus the element once it is created and rendered", () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(document.activeElement?.id).not.toBe("late");

    fixture.componentInstance.visible = true;
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();

    expect(document.activeElement?.id).toBe("late");
  });
});
