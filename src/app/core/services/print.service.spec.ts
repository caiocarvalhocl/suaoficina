import { DOCUMENT } from "@angular/common";
import { Injector } from "@angular/core";
import { PrintService } from "./print.service";

describe("PrintService", () => {
  const createWith = (document: unknown): PrintService =>
    Injector.create({
      providers: [
        { provide: DOCUMENT, useValue: document },
        { provide: PrintService, useClass: PrintService },
      ],
    }).get(PrintService);

  it("opens the print dialog of the document window", () => {
    const view = jasmine.createSpyObj<Pick<Window, "print">>("Window", ["print"]);

    createWith({ defaultView: view }).print();

    expect(view.print).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the document has no window", () => {
    expect(() => createWith({ defaultView: null }).print()).not.toThrow();
  });
});
