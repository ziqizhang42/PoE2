import { Navigate, Route, Routes } from "react-router";

import { AuthPage } from "../features/auth/auth-page.tsx";
import { useHalfPointStyle } from "../features/display-settings/display-settings-context.ts";
import { LandingPage } from "../features/landing/landing-page.tsx";
import { AppShell } from "../shell/app-shell.tsx";
import { RequireSession } from "../shell/require-session.tsx";
import {
  AnalysisPage,
  BotGamePage,
  BotPage,
  BotReviewPage,
  GamePage,
  LobbyPage,
  PlayerPage,
  ReplayPage,
} from "./lazy-routes.ts";
import {
  ANALYSIS_PATH,
  BOT_GAME_ROUTE,
  BOT_PATH,
  BOT_REVIEW_ROUTE,
  GAME_ROUTE,
  HOME_PATH,
  LOBBY_PATH,
  PLAYER_ROUTE,
  REPLAY_ROUTE,
  SIGN_IN_PATH,
} from "./routes.ts";

/** Keep the landing and sign-in routes eager; defer the larger application screens. */
export function App() {
  // Every page renders again when half points change how they are written.
  useHalfPointStyle();

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path={HOME_PATH} element={<LandingPage />} />
        <Route path={SIGN_IN_PATH} element={<AuthPage />} />
        <Route path={ANALYSIS_PATH} element={<AnalysisPage />} />
        <Route path={PLAYER_ROUTE} element={<PlayerPage />} />
        <Route path={REPLAY_ROUTE} element={<ReplayPage />} />
        <Route path={BOT_PATH} element={<BotPage />} />
        <Route path={BOT_GAME_ROUTE} element={<BotGamePage />} />
        <Route path={BOT_REVIEW_ROUTE} element={<BotReviewPage />} />
        <Route element={<RequireSession />}>
          <Route path={LOBBY_PATH} element={<LobbyPage />} />
          <Route path={GAME_ROUTE} element={<GamePage />} />
        </Route>
        <Route path="*" element={<Navigate to={HOME_PATH} replace />} />
      </Route>
    </Routes>
  );
}
