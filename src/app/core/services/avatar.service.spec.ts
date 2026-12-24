import { TestBed } from "@angular/core/testing";
import { signal } from "@angular/core";
import { AuthService } from "./auth.service";
import { AvatarService } from "./avatar.service";

describe("AvatarService", () => {
  let service: AvatarService;

  function imageFile(): Promise<File> {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 400;
    return new Promise((resolve) =>
      canvas.toBlob((blob) => resolve(new File([blob!], "photo.png"))),
    );
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: signal({ id: 99 }) } },
      ],
    });
    service = TestBed.inject(AvatarService);
  });

  afterEach(() => localStorage.removeItem("suaoficina_avatar_99"));

  it("should start without a photo", () => {
    expect(service.photo()).toBeUndefined();
  });

  it("should save a square thumbnail and remove it", async () => {
    await service.save(await imageFile());

    const image = new Image();
    image.src = service.photo()!;
    await image.decode();
    expect([image.width, image.height]).toEqual([256, 256]);

    service.remove();
    expect(service.photo()).toBeUndefined();
  });
});
