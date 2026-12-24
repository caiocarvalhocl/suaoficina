import { TestBed } from "@angular/core/testing";
import { ThemeService } from "./theme.service";

describe("ThemeService", () => {
  afterEach(() => {
    delete document.documentElement.dataset["theme"];
    localStorage.removeItem("suaoficina_theme");
  });

  it("should toggle between light and dark and remember the choice", () => {
    const service = TestBed.inject(ThemeService);

    service.toggle();
    expect(service.dark()).toBeTrue();
    expect(document.documentElement.dataset["theme"]).toBe("dark");
    expect(localStorage.getItem("suaoficina_theme")).toBe("dark");

    service.toggle();
    expect(service.dark()).toBeFalse();
    expect(localStorage.getItem("suaoficina_theme")).toBe("light");
  });
});
