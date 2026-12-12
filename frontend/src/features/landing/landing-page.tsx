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
      <section className="grid items-center gap-8 py-10 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] lg:gap-12">
        <div>
          <p className={EYEBROW}>Powers of Exponent 2</p>
          <h1 className={HERO}>
            Place a piece.
            <br />
            Grow a line.
            <br />
            Double its worth.
          </h1>
          <p className={LEDE}>
            Every straight run of your pieces is worth <span className="num">2ⁿ⁻¹</span>, in four
            directions at once, and pieces never move.
          </p>
          <div className="mt-8 flex min-h-[42px] flex-wrap items-center gap-3">
            {!resolved ? null : signedIn ? (
              <>
                <LinkButton to={LOBBY_PATH} variant="primary">
                  Enter the lobby
                </LinkButton>
                <LinkButton to={BOT_PATH}>Play the bot</LinkButton>
              </>
            ) : (
              <>
                <LinkButton to={SIGN_IN_PATH} variant="primary">
                  Sign in to play
                </LinkButton>
                <LinkButton to={`${SIGN_IN_PATH}?mode=register`}>Create an account</LinkButton>
                <LinkButton to={BOT_PATH}>Play the bot</LinkButton>
              </>
            )}
            <Button
              variant="quiet"
              onClick={() => {
                setRulesOpen(true);
              }}
            >
              Read the rules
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
