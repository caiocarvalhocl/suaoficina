import { Component, ViewContainerRef, AfterViewInit, inject } from '@angular/core';
import { environment } from '@env/environment';
import { RouterOutlet } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ToastModule],
  providers: [MessageService],
  template: `
    <p-toast position="top-right"></p-toast>
    <router-outlet></router-outlet>
  `,
  styles: []
})
export class AppComponent implements AfterViewInit {
  private readonly container = inject(ViewContainerRef);

  async ngAfterViewInit(): Promise<void> {
    if (environment.demo) {
      const { SimulatedMailComponent } = await import("./core/demo/simulated-mail.component");
      this.container.createComponent(SimulatedMailComponent);
    }
  }

  title = 'SuaOficina';
}
