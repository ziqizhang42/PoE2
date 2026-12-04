import { act, renderHook } from "@testing-library/react";
import { useMemo, useState, type ReactNode } from "react";
import {
  NavigationType,
  Router,
  parsePath,
  type Location,
  type Navigator,
  type To,
} from "react-router";
import { describe, expect, it } from "vitest";

import { allSquares, STANDARD_VARIANT } from "@poe2/rules";

import { RuntimeContext } from "../../runtime/context.ts";
import { createTestRuntime } from "../../test/fakes.ts";
import { analysisPath } from "./analysis-url.ts";
import { useAnalysisTree } from "./use-analysis-tree.ts";

interface DelayedRoute {
  readonly location: Location;
  readonly navigationType: NavigationType;
}

function routeLocation(to: To, state: unknown): Location {
  const path = typeof to === "string" ? parsePath(to) : to;

  return {
    pathname: path.pathname ?? "/analysis",
    search: path.search ?? "",
    hash: path.hash ?? "",
    state,
    key: crypto.randomUUID(),
  };
}

function delayedRouter(initialPath: string): {
  readonly Wrapper: ({ children }: { children: ReactNode }) => ReactNode;
  readonly routeUpdates: Array<() => void>;
} {
  const routeUpdates: Array<() => void> = [];
  const runtime = createTestRuntime();

  function Wrapper({ children }: { children: ReactNode }): ReactNode {
    const [route, setRoute] = useState<DelayedRoute>(() => ({
      location: routeLocation(initialPath, null),
      navigationType: NavigationType.Pop,
    }));
    const navigator = useMemo<Navigator>(
      () => ({
        createHref: (to) =>
          typeof to === "string" ? to : `${to.pathname ?? ""}${to.search ?? ""}${to.hash ?? ""}`,
        encodeLocation: (to) => {
          const path = typeof to === "string" ? parsePath(to) : to;
          return {
            pathname: path.pathname ?? "",
            search: path.search ?? "",
            hash: path.hash ?? "",
          };
        },
        go: () => undefined,
        push: (to, state) => {
          routeUpdates.push(() => {
            setRoute({
              location: routeLocation(to, state),
              navigationType: NavigationType.Push,
            });
          });
        },
        replace: (to, state) => {
          routeUpdates.push(() => {
            setRoute({
              location: routeLocation(to, state),
              navigationType: NavigationType.Replace,
            });
          });
        },
      }),
      [],
    );

    return (
      <RuntimeContext value={runtime}>
        <Router
          location={route.location}
          navigationType={route.navigationType}
          navigator={navigator}
        >
          {children}
        </Router>
      </RuntimeContext>
    );
  }

  return { Wrapper, routeUpdates };
}

describe("useAnalysisTree", () => {
  it("does not discard future moves when older scrub URLs arrive late", () => {
    const moves = allSquares().slice(0, 30);
    const { Wrapper, routeUpdates } = delayedRouter(analysisPath(STANDARD_VARIANT, moves));
    const { result } = renderHook(() => useAnalysisTree(STANDARD_VARIANT, null), {
      wrapper: Wrapper,
    });

    act(() => result.current.seek(23));
    act(() => result.current.seek(30));
    expect(routeUpdates).toHaveLength(2);

    act(() => routeUpdates[0]?.());
    expect(result.current.cursor.line).toHaveLength(30);

    // This is the next native range event. Before the fix, the stale route above
    // lowered the range maximum to 23, so this event was clamped and queued 23.
    const nextPly = Math.min(30, result.current.cursor.line.length);
    act(() => result.current.seek(nextPly));

    act(() => routeUpdates[1]?.());
    act(() => routeUpdates[2]?.());

    expect(result.current.path).toHaveLength(30);
    expect(result.current.cursor.line).toHaveLength(30);
  });
});
