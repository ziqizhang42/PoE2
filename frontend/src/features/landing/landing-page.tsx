import { useState } from "react";

import { HOME_TITLE, useDocumentTitle } from "../../app/document-title.ts";
import { BOT_PATH, LOBBY_PATH, SIGN_IN_PATH } from "../../app/routes.ts";
import { useSession } from "../../auth/queries.ts";
import { Button, LinkButton } from "../../ui/button.tsx";
import { HERO, EYEBROW, LEDE } from "../../ui/classes.ts";
import { Demonstration } from "./demonstration.tsx";
import { RulesDialog } from "./rules-dialog.tsx";

export function LandingPage() {
  useDocumentTitle(HOME_TITLE);
  const session = useSession();
  // Hold account actions until a restored session can choose their destination.
  const resolved = session.data !== undefined || session.isError;
  const signedIn = session.data !== undefined && session.data !== null;
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <div>
      <section className="mx-auto grid max-w-[1180px] items-center gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-x-12">
        <div>
          <p className={`${EYEBROW} tracking-[0.12em] uppercase`}>Powers of Exponent 2</p>
          <h1 className={HERO}>
            Place a piece.
            <br />
            Grow a line.
            <br />
            <span className="text-pen-1">Double its worth.</span>
          </h1>
          <p className={LEDE}>
            A line of 3 scores 4 points. Extend it to 4 and it scores 8. Each straight line of
            <em> n</em> pieces is worth 2<sup>n−1</sup> points.
          </p>
          <p className={LEDE}>
            One piece can score in four directions at once. Choose carefully, because pieces never
            move.
          </p>
          <div className="mt-8 flex min-h-[42px] flex-wrap items-center gap-3">
            {!resolved ? null : signedIn ? (
              <>
                <LinkButton to={LOBBY_PATH} variant="primary">
                  Play online
                </LinkButton>
                <LinkButton to={BOT_PATH}>Play the bot</LinkButton>
              </>
            ) : (
              <>
                <LinkButton to={SIGN_IN_PATH} variant="primary">
                  Sign in to play
                </LinkButton>
                <LinkButton to={BOT_PATH}>Play the bot</LinkButton>
              </>
            )}
            <Button
              variant="quiet"
              onClick={() => {
                setRulesOpen(true);
              }}
            >
              Rules
            </Button>
          </div>
        </div>

        <Demonstration />
      </section>
      {rulesOpen ? (
        <RulesDialog
          onDismiss={() => {
            setRulesOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
