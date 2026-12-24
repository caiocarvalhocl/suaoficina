import { TestBed } from "@angular/core/testing";
import { Subject, of, throwError } from "rxjs";
import { ExportProgress } from "@core/services/export.service";
import { ExportButtonComponent } from "./export-button.component";

describe("ExportButtonComponent", () => {
  it("shows progress and cancels on destruction", () => {
    const fixture = TestBed.createComponent(ExportButtonComponent);
    const progress = new Subject<ExportProgress>();
    fixture.componentRef.setInput("request", () => progress);
    fixture.detectChanges();
    fixture.componentInstance.start();
    progress.next({ count: 100, done: false, warning: "" });
    expect(fixture.componentInstance.busy()).toBeTrue();
    expect(fixture.componentInstance.message()).toContain("100");
    fixture.destroy();
    expect(progress.observed).toBeFalse();
  });

  it("shows the warning and prevents repeated exports when disabled", () => {
    const fixture = TestBed.createComponent(ExportButtonComponent);
    const request = jasmine.createSpy("request").and.returnValue(of({ count: 5000, done: true, warning: "Limite" }));
    fixture.componentRef.setInput("request", request);
    fixture.detectChanges();
    fixture.componentInstance.start();
    expect(fixture.componentInstance.message()).toBe("Limite");
    expect(fixture.componentInstance.busy()).toBeFalse();
    fixture.componentRef.setInput("disabled", true);
    fixture.componentInstance.start();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("reports failures", () => {
    const fixture = TestBed.createComponent(ExportButtonComponent);
    fixture.componentRef.setInput("request", () => throwError(() => new Error("failure")));
    fixture.detectChanges();
    fixture.componentInstance.start();
    expect(fixture.componentInstance.message()).toContain("Não foi possível");
    expect(fixture.componentInstance.busy()).toBeFalse();
  });
});
