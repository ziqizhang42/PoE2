import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";

import { browserMoveTreeStorage, type MoveTreeStorage } from "../move-tree/move-tree-storage.ts";
import { positionKey } from "../move-tree/move-tree.ts";
import { useMoveTree, type MoveTreeControl } from "../move-tree/use-move-tree.ts";
import { analysisPath, readAnalysisUrl } from "./analysis-url.ts";

export interface AnalysisTreeControl extends MoveTreeControl {
  readonly urlError: string | null;
}

const ANALYSIS_NAVIGATION_SOURCE = "analysisLineSource";

function isInternalAnalysisNavigation(state: unknown, source: string): boolean {
  if (typeof state !== "object" || state === null) return false;

  return (state as Record<string, unknown>)[ANALYSIS_NAVIGATION_SOURCE] === source;
}

function searchOf(path: string): string {
  const queryStart = path.indexOf("?");
  return queryStart === -1 ? "" : path.slice(queryStart);
}

/**
 * The analysis board's explored tree, kept in this browser, with the current
 * position mirrored into the address bar so it can be shared.
 */
export function useAnalysisTree(storage?: MoveTreeStorage | null): AnalysisTreeControl {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [initial] = useState(() => readAnalysisUrl(location.search));
  const [treeStorage] = useState(() =>
    storage === undefined ? browserMoveTreeStorage({ kind: "analysis" }) : storage,
  );
  const control = useMoveTree({
    storage: treeStorage,
    start: initial.ok ? initial.moves : [],
  });
  const [urlError, setUrlError] = useState<string | null>(() =>
    initial.ok ? null : initial.message,
  );
  const [navigationSource] = useState(() => crypto.randomUUID());
  const handledSearch = useRef(location.search);
  const mirroredPosition = useRef(positionKey(control.path));
  const { goTo, path } = control;

  // Handle links to another analysis position while this route remains mounted.
  useEffect(() => {
    // Router location updates may be delivered after a newer move has already
    // been mirrored. Those replacements only echo the board into the URL;
    // following one would move the board back to an older position.
    if (
      navigationType === "REPLACE" &&
      isInternalAnalysisNavigation(location.state, navigationSource)
    ) {
      return;
    }
    if (handledSearch.current === location.search) {
      return;
    }

    handledSearch.current = location.search;
    const decoded = readAnalysisUrl(location.search);
    const moves = decoded.ok ? decoded.moves : [];
    mirroredPosition.current = positionKey(moves);
    goTo(moves);
    setUrlError(decoded.ok ? null : decoded.message);
  }, [goTo, location.search, location.state, navigationSource, navigationType]);

  // Mirror each move on the board into the address bar.
  const key = positionKey(path);
  const target = analysisPath(path);
  useEffect(() => {
    if (mirroredPosition.current === key) {
      return;
    }
    mirroredPosition.current = key;
    handledSearch.current = searchOf(target);
    setUrlError(null);
    void navigate(target, {
      replace: true,
      state: { [ANALYSIS_NAVIGATION_SOURCE]: navigationSource },
    });
  }, [key, navigate, navigationSource, target]);

  return { ...control, urlError };
}
