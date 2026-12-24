import {
  EnvironmentInjector,
  createEnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed, fakeAsync, tick } from "@angular/core/testing";
import { Observable, Subject, of, throwError } from "rxjs";
import { RemoteLookup } from "./remote-lookup";

describe("RemoteLookup", () => {
  function create<T>(
    fetch: (term: string) => Observable<T[]>,
    debounceMs?: number,
  ): RemoteLookup<T> {
    return TestBed.runInInjectionContext(
      () => new RemoteLookup<T>(fetch, debounceMs),
    );
  }

  it("should start with no suggestions and not call the API", () => {
    const fetch = jasmine.createSpy("fetch").and.returnValue(of([]));

    const lookup = create(fetch);

    expect(lookup.suggestions()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("should fetch only after the debounce time and publish the result", fakeAsync(() => {
    const fetch = jasmine.createSpy("fetch").and.returnValue(of(["Maria"]));
    const lookup = create<string>(fetch, 300);

    lookup.search("mar");
    tick(299);
    expect(fetch).not.toHaveBeenCalled();

    tick(1);
    expect(fetch).toHaveBeenCalledOnceWith("mar");
    expect(lookup.suggestions()).toEqual(["Maria"]);
  }));

  it("should send only the last term typed within the debounce window", fakeAsync(() => {
    const fetch = jasmine.createSpy("fetch").and.returnValue(of([]));
    const lookup = create<string>(fetch, 300);

    lookup.search("m");
    tick(100);
    lookup.search("ma");
    tick(100);
    lookup.search("mar");
    tick(300);

    expect(fetch).toHaveBeenCalledOnceWith("mar");
  }));

  it("should trim the term", fakeAsync(() => {
    const fetch = jasmine.createSpy("fetch").and.returnValue(of([]));
    const lookup = create<string>(fetch, 300);

    lookup.search("  mar ");
    tick(300);

    expect(fetch).toHaveBeenCalledOnceWith("mar");
  }));

  it("should fetch again for the same term typed twice", fakeAsync(() => {
    const fetch = jasmine.createSpy("fetch").and.returnValue(of([]));
    const lookup = create<string>(fetch, 300);

    lookup.search("mar");
    tick(300);
    lookup.search("mar");
    tick(300);

    expect(fetch).toHaveBeenCalledTimes(2);
  }));

  it("should discard the response of a request that was superseded", fakeAsync(() => {
    const first = new Subject<string[]>();
    const second = new Subject<string[]>();
    const fetch = jasmine
      .createSpy("fetch")
      .and.returnValues(first.asObservable(), second.asObservable());
    const lookup = create<string>(fetch, 300);

    lookup.search("a");
    tick(300);
    lookup.search("ab");
    tick(300);

    second.next(["ab result"]);
    first.next(["a result"]);

    expect(first.observed).toBeFalse();
    expect(lookup.suggestions()).toEqual(["ab result"]);
  }));

  it("should clear the suggestions and keep working after a failed request", fakeAsync(() => {
    const fetch = jasmine
      .createSpy("fetch")
      .and.returnValues(of(["x"]), throwError(() => new Error("500")), of(["y"]));
    const lookup = create<string>(fetch, 300);

    lookup.search("a");
    tick(300);
    expect(lookup.suggestions()).toEqual(["x"]);

    lookup.search("b");
    tick(300);
    expect(lookup.suggestions()).toEqual([]);

    lookup.search("c");
    tick(300);
    expect(lookup.suggestions()).toEqual(["y"]);
  }));

  it("should stop listening when its injection context is destroyed", fakeAsync(() => {
    const fetch = jasmine.createSpy("fetch").and.returnValue(of(["x"]));
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const lookup = runInInjectionContext(injector, () => new RemoteLookup<string>(fetch, 300));

    lookup.search("a");
    tick(300);
    expect(fetch).toHaveBeenCalledTimes(1);

    injector.destroy();
    lookup.search("b");
    tick(300);

    expect(fetch).toHaveBeenCalledTimes(1);
  }));
});
