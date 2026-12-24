import { DOCUMENT } from "@angular/common";
import { Injectable, inject, signal } from "@angular/core";

@Injectable({ providedIn: "root" })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly dark = signal(
    this.document.documentElement.dataset["theme"] === "dark",
  );

  toggle(): void {
    const dark = !this.dark();
    const theme = dark ? "dark" : "light";
    this.dark.set(dark);
    this.document.documentElement.dataset["theme"] = theme;
    this.document
      .getElementById("app-theme")
      ?.setAttribute("href", `themes/lara-${theme}-green/theme.css`);
    localStorage.setItem("suaoficina_theme", theme);
  }
}
