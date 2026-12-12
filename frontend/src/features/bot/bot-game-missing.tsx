import { BOT_PATH } from "../../app/routes.ts";
import { LinkButton } from "../../ui/button.tsx";
import { CARD, H_LG, NOTE } from "../../ui/classes.ts";

/** A bot game this browser does not have: played in another, or deleted. */
export function BotGameMissing() {
  return (
    <div className="py-12">
      <div className={`${CARD} mx-auto max-w-md`}>
        <h1 className={H_LG}>Game not found</h1>
        <p className={NOTE}>Bot games are saved only in the browser they were played in.</p>
        <LinkButton to={BOT_PATH} variant="primary" className="mt-4">
          Play the bot
        </LinkButton>
      </div>
    </div>
  );
}
