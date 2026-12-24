import { Subject, of, throwError } from "rxjs";
import { EntitySelection } from "./entity-selection";

interface Person {
  id?: number;
  name: string;
}

describe("EntitySelection", () => {
  const ana: Person = { id: 1, name: "Ana" };
  let fetchById: jasmine.Spy;
  let selection: EntitySelection<Person>;

  beforeEach(() => {
    fetchById = jasmine.createSpy("fetchById").and.returnValue(of(ana));
    selection = new EntitySelection<Person>({ fetchById, labelOf: (person) => person.name });
  });

  it("builds an option from an entity", () => {
    expect(selection.toOption(ana)).toEqual({ id: 1, label: "Ana", data: ana });
  });

  it("exposes the chosen option, label and entity", () => {
    selection.choose(selection.toOption(ana));
    expect(selection.label()).toBe("Ana");
    expect(selection.entity()).toBe(ana);
    selection.choose(null);
    expect(selection.selected()).toBeNull();
    expect(selection.label()).toBeNull();
    expect(selection.entity()).toBeNull();
  });

  it("resolves the label of an id that came from the URL", () => {
    selection.sync(1);
    expect(fetchById).toHaveBeenCalledWith(1);
    expect(selection.label()).toBe("Ana");
    expect(selection.entity()).toBe(ana);
  });

  it("shows the id while the entity is loading", () => {
    const pending = new Subject<Person>();
    fetchById.and.returnValue(pending);
    selection.sync(1);
    expect(selection.label()).toBe("#1");
    pending.next(ana);
    expect(selection.label()).toBe("Ana");
  });

  it("keeps the id as label when the entity cannot be loaded", () => {
    fetchById.and.returnValue(throwError(() => new Error("boom")));
    selection.sync(9);
    expect(selection.label()).toBe("#9");
  });

  it("does not fetch again for the id that is already selected", () => {
    selection.choose(selection.toOption(ana));
    selection.sync(1);
    expect(fetchById).not.toHaveBeenCalled();
  });

  it("ignores a response that arrives after the selection changed", () => {
    const pending = new Subject<Person>();
    fetchById.and.returnValue(pending);
    selection.sync(1);
    selection.sync(null);
    pending.next(ana);
    expect(selection.selected()).toBeNull();
  });

  it("clears the selection when the id disappears", () => {
    selection.sync(1);
    selection.sync(null);
    expect(selection.selected()).toBeNull();
  });
});
