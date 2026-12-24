import { Injectable, computed, inject, signal } from "@angular/core";
import { AuthService } from "./auth.service";

const SIZE = 256;

@Injectable({ providedIn: "root" })
export class AvatarService {
  private readonly authService = inject(AuthService);
  private readonly version = signal(0);

  readonly photo = computed(() => {
    this.version();
    const key = this.key();
    return (key && localStorage.getItem(key)) || undefined;
  });

  async save(file: File): Promise<void> {
    const image = await createImageBitmap(file);
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    canvas
      .getContext("2d")!
      .drawImage(
        image,
        (image.width - side) / 2,
        (image.height - side) / 2,
        side,
        side,
        0,
        0,
        SIZE,
        SIZE,
      );
    const key = this.key();
    if (key) {
      localStorage.setItem(key, canvas.toDataURL("image/jpeg", 0.85));
      this.version.update((v) => v + 1);
    }
  }

  remove(): void {
    const key = this.key();
    if (key) {
      localStorage.removeItem(key);
      this.version.update((v) => v + 1);
    }
  }

  private key(): string | null {
    const id = this.authService.currentUser()?.id;
    return id ? `suaoficina_avatar_${id}` : null;
  }
}
